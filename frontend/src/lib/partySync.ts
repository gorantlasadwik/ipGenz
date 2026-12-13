import type { Party } from './party'
import { correction, liveTarget, type RoomControls } from './partyTimeline'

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
      status(state.paused ? 'Paused by host' : live ? 'Following live' : 'Following room')
      return
    }
    const video = stage.querySelector('video')
    if (video !== previous) {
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
    if (live) {
      const hls = port.hls
      const start = (video as HTMLVideoElement & {getStartDate?:()=>Date}).getStartDate?.()?.getTime()
      const program = hls?.playingDate?.getTime() ?? (start === undefined ? NaN : start + video.currentTime*1000)
      if (port.host && state.program === undefined && !state.paused && !video.paused && video.readyState >= 3 &&
          Number.isFinite(program) && program > position*1000) {
        room.command(id,{type:'program',start:program-position*1000})
      }
      const ranges = video.seekable
      const i = ranges.length-1
      target = i < 0 || state.paused ? video.currentTime :
        liveTarget(state,position,video.currentTime,program,ranges.start(i),ranges.end(i),hls?.liveSyncPosition)
    } else if (Number.isFinite(video.duration)) {
      target = Math.min(video.duration,position)
    }
    const force = manual || (changed && !live) || resumed
    const plan = correction(video.currentTime,target,state.rate,state.paused,live,force)
    if (plan.seek !== undefined && (force || now-lastSeek > 1800) && Number.isFinite(plan.seek)) {
      try { video.currentTime = plan.seek; lastSeek = now } catch { /* Metadata can precede a seekable window. */ }
    }
    if (Math.abs(video.playbackRate - plan.rate) > .005) {
      try { video.playbackRate = plan.rate } catch { /* Some devices support normal speed only. */ }
    }
    lastRevision = state.revision
    wasPaused = state.paused
    status(state.paused ? 'Paused by host' : blocked ? 'Start on this device' :
      video.readyState < 3 ? 'Buffering on this device' : live ? 'Following live' : 'Following room')
  }
  const follow = () => tick()
  const catchUp = () => tick(true)
  const timer = window.setInterval(follow,450)
  stage.addEventListener('loadedmetadata',follow,true)
  stage.addEventListener('playing',follow,true)
  window.addEventListener('online',follow)
  document.addEventListener('visibilitychange',follow)
  tick()
  return {follow, catchUp, destroy(){
    closed = true
    window.clearInterval(timer)
    stage.removeEventListener('loadedmetadata',follow,true)
    stage.removeEventListener('playing',follow,true)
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
