import type { Party } from './party'
import { alignLive, pointAt, trackFrames, windowFor } from './partyLive'
import { correction, type RoomControls } from './partyTimeline'

export type Tracks = { audio:string[]; captions:string[]; levels:string[]; audioIndex:number; captionIndex:number; levelIndex:number }

// The host publishes intent only. Never infer a room action from a buffering,
// waiting, autoplay, visibility or decoder event on any device.
export function followRoom(stage:HTMLElement, room:Party, id:string, port:RoomControls,
  status:(s:string)=>void, tracks:(v?:Tracks)=>void) {
  let closed = false
  let toggling = false
  let blocked = false
  let pending = false
  let lastSeek = -Infinity
  let prev = ''
  let previous:HTMLVideoElement | null = null
  let lastReference = -Infinity
  let frames:ReturnType<typeof trackFrames> | undefined
  let locked = false
  let lastRevision = -1
  let wasPaused = false

  function updateTracks() {
    const hls = port.hls
    const options = hls && {
      audio:hls.audioTracks.map(t => t.name || t.lang || 'Audio'),
      captions:hls.subtitleTracks.map(t => t.name || t.lang || 'Subtitles'),
      levels:hls.levels.map(t => t.height ? t.height+'p' : Math.round(t.bitrate/1000)+' kbps'),
      audioIndex:hls.audioTrack, captionIndex:hls.subtitleTrack, levelIndex:hls.autoLevelEnabled ? -1 : hls.currentLevel,
    }
    const key = JSON.stringify(options) || '-'
    if (key !== prev) { prev = key; tracks(options) }
  }

  function tick(manual=false) {
    const state = room.currentWatch
    if (closed || !state || state.id !== id) return
    updateTracks()
    const live = state.media.kind === 'live' && !state.media.sample
    const changed = state.revision !== lastRevision
    const resumed = wasPaused && !state.paused
    const now = performance.now()
    const position = room.position()
    const decoder = port.decoder
    if (decoder) {
      if (!decoder.ready) return status('Loading on this device')
      if (toggling) return
      if (live && !state.paused && (manual || resumed || decoder.paused)) {
        wasPaused = false
        decoder.restart()
        return
      }
      if (decoder.paused !== state.paused) {
        toggling = true
        void decoder.toggle().finally(() => { toggling = false })
        return
      }
      if (!live && decoder.duration > 0) {
        const plan = correction(decoder.elapsed(),position,state.rate,state.paused,false,changed || manual)
        decoder.speed(plan.rate)
        if (plan.seek !== undefined && (changed || manual || now-lastSeek > 2400) && position < decoder.duration) {
          lastSeek = now
          decoder.seek(position)
        }
      }
      lastRevision = state.revision
      wasPaused = state.paused
      status(state.paused ? 'Paused by host' : live ? 'Local live edge' : 'Following room')
      return
    }
    const video = stage.querySelector('video')
    if (video !== previous) {
      frames?.close()
      frames = live && video ? trackFrames(video) : undefined
      locked = false
      previous = video
      blocked = false
      pending = false
      lastSeek = -Infinity
      lastRevision = -1
    }
    if (!video) return status('Opening source')
    if (video.error || video.dataset.sourceFailed) return status('Playback unavailable')
    if (state.paused && !video.paused) video.pause()
    if (video.ended && !live && position >= video.duration - .1) return status('Ended')
    if (video.paused && !state.paused && !pending && (manual || !blocked) && (video.readyState > 0 || manual)) {
      pending = true
      void video.play().then(() => { blocked = false }, e => {
        if (e.name === 'NotAllowedError') blocked = true
      }).finally(() => { pending = false })
    }
    if (!video.paused) blocked = false
    if (!video.readyState) return status('Opening source')
    if (video.seeking) return status('Syncing on this device')
    let target = position
    let actual = video.currentTime
    let method = ''
    let outside = false
    let force = manual || (changed && !live) || resumed
    if (live) {
      const window = windowFor(video,port.hls)
      const ranges = video.seekable
      const i = ranges.length-1
      const aligned = alignLive(state,position,window,actual)
      if (!state.paused && video.readyState >= 3) actual = frames?.read(now) ?? actual
      if (aligned && i >= 0) {
        const min = ranges.start(i)
        const max = Math.max(min,ranges.end(i)-.08)
        outside = aligned.target < min || aligned.target > max
        target = Math.max(min,Math.min(max,aligned.target))
        method = aligned.method
        if (!locked && !outside) force = true
        locked = !outside
      } else {
        locked = false
        if (i >= 0 && !state.paused) {
          const start = ranges.start(i), end = ranges.end(i)
          const edge = window.edge ?? end - Math.min(5,(end-start)/3)
          // An untimestamped sliding window moves in steps. Don't chase the
          // end of every new segment when it is our only timing information.
          target = force || Math.abs(edge-actual) > 3 ? edge : actual
        } else target = actual
      }
      if (port.host && !state.paused && !video.paused && video.readyState >= 3 &&
          !outside && now-lastReference >= 1500 && (!aligned || Math.abs(target-actual) < .075)) {
        const point = pointAt(window,actual)
        if (point.date !== undefined || point.segment) {
          // Keep the reference running independently if the host stalls. A
          // healthy host renews it using the frame actually presented.
          lastReference = now
          room.command(id,{type:'reference',point})
        }
      }
    } else if (Number.isFinite(video.duration)) {
      target = Math.min(video.duration,position)
    }
    const plan = correction(actual,target,state.rate,state.paused,live,force)
    if (plan.seek !== undefined && (force || (now-lastSeek > 1600 && !state.paused) || changed && state.paused) &&
        Number.isFinite(plan.seek)) {
      try { video.currentTime = plan.seek; lastSeek = now } catch { /* Wait for a seekable window. */ }
    }
    if (Math.abs(video.playbackRate - plan.rate) > .005) {
      try { video.playbackRate = plan.rate } catch { /* Some devices support normal speed only. */ }
    }
    lastRevision = state.revision
    wasPaused = state.paused
    status(state.paused ? 'Paused by host' : blocked ? 'Start on this device' :
      video.readyState < 3 ? 'Buffering on this device' : !live ? 'Following room' :
      outside ? 'Outside the broadcast window' : !method ? 'Local live edge' :
      Math.abs(target-actual) > .09 ? 'Aligning live video' : 'Live · '+method)
  }
  const follow = () => tick()
  const catchUp = () => tick(true)
  const freeze = () => {
    if (!previous || port.decoder || !frames || previous.readyState < 2) return
    return pointAt(windowFor(previous,port.hls),frames.read(performance.now(),true))
  }
  // A browser player may also have its own controls in fullscreen. Require
  // a gesture on that video before treating native play/pause as host intent.
  let intent = -Infinity
  const gesture = (event:Event) => {
    if (event.type === 'keydown' && ![' ','k','MediaPlayPause'].includes((event as KeyboardEvent).key)) return
    if (port.host && event.isTrusted && previous?.controls && event.target === previous) intent = performance.now()
  }
  const nativeAction = (event:Event) => {
    if (!port.host || !event.isTrusted || event.target !== previous || !previous?.controls ||
        previous.seeking || previous.ended || previous.error || previous.readyState < 2 ||
        performance.now()-intent > 350 || port.paused() === previous.paused) return
    intent = -Infinity
    port.toggle()
  }
  for (const event of ['pointerup','keydown']) stage.addEventListener(event,gesture,true)
  for (const event of ['play','pause']) stage.addEventListener(event,nativeAction,true)
  const timer = window.setInterval(follow,room.currentWatch?.media.kind === 'live' ? 150 : 450)
  stage.addEventListener('loadedmetadata',follow,true)
  stage.addEventListener('playing',follow,true)
  stage.addEventListener('canplay',follow,true)
  window.addEventListener('online',follow)
  document.addEventListener('visibilitychange',follow)
  tick()
  return {follow, catchUp, freeze, destroy(){
    frames?.close()
    closed = true
    window.clearInterval(timer)
    for (const event of ['pointerup','keydown']) stage.removeEventListener(event,gesture,true)
    for (const event of ['play','pause']) stage.removeEventListener(event,nativeAction,true)
    stage.removeEventListener('loadedmetadata',follow,true)
    stage.removeEventListener('playing',follow,true)
    stage.removeEventListener('canplay',follow,true)
    window.removeEventListener('online',follow)
    document.removeEventListener('visibilitychange',follow)
  }}
}

// Track switches are deliberately local and never issue room commands.
export function selectTrack(port:RoomControls, type:'audio'|'captions'|'quality', index:number) {
  const hls = port.hls
  if (!hls) return
  if (type === 'audio') hls.audioTrack = index
  if (type === 'quality') hls.nextLevel = index
  if (type === 'captions') {
    hls.subtitleTrack = index
    hls.subtitleDisplay = index >= 0
  }
}
