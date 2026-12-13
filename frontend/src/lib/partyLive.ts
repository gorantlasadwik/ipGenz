import type Hls from 'hls.js'
import type { Watch, LivePoint } from './partyTimeline'

type Fragment = { start:number; end:number; sn:number|'initSegment'; cc:number; programDateTime:number|null }
export type Window = { fragments:readonly Fragment[]; origin?:number; edge?:number|null }

// A different playlist window can give the same video frame a completely
// different currentTime. Use a common broadcast timestamp, then sequence + cc.
export function windowFor(video:HTMLVideoElement, hls?:Hls):Window {
  if (hls) {
    const details = hls.levels[hls.currentLevel]?.details ?? hls.levels[hls.loadLevel]?.details
    const date = hls.playingDate?.getTime()
    return {fragments:details?.fragments ?? [], edge:hls.liveSyncPosition,
      origin:date == null ? undefined : date - video.currentTime*1000}
  }
  const origin = (video as HTMLVideoElement & {getStartDate?:()=>Date}).getStartDate?.()?.getTime()
  return {fragments:[],origin}
}

export function pointAt(window:Window, seconds:number):LivePoint {
  const fragment = window.fragments.find(f=>f.start <= seconds && seconds < f.end)
  const origin = fragment?.programDateTime != null ? fragment.programDateTime-fragment.start*1000 : window.origin
  const point:LivePoint = {}
  if (origin !== undefined && Number.isFinite(origin) && origin + seconds*1000 > 0) point.date = origin + seconds*1000
  if (fragment && typeof fragment.sn === 'number') {
    point.segment = {sn:fragment.sn,cc:fragment.cc,offset:seconds-fragment.start}
  }
  return point
}

export function alignLive(state:Watch, position:number, window:Window, current:number) {
  if (state.program !== undefined) {
    const time = state.program + position*1000
    const f = window.fragments.find(f=>f.programDateTime != null && f.programDateTime <= time &&
      time < f.programDateTime + (f.end-f.start)*1000)
    if (f?.programDateTime != null) return {target:f.start+(time-f.programDateTime)/1000,method:'Broadcast clock'}
    const here = pointAt(window,current).date
    if (here !== undefined) return {target:current+(time-here)/1000,method:'Broadcast clock'}
  }
  const mark = state.segment
  if (mark) {
    const f = window.fragments.find(f=>f.sn === mark.sn && f.cc === mark.cc)
    if (f && mark.offset <= f.end-f.start+.1) {
      return {target:f.start+mark.offset+(position-state.seconds),method:'Segment sync'}
    }
  }
}

// Track the media time presented to the display. Ignore old callbacks after a
// seek, background throttling or stall. Avoid deriving time from decoded frames
// that have not yet been presented.
export function trackFrames(video:HTMLVideoElement) {
  let handle:number | undefined
  let last:VideoFrameCallbackMetadata | undefined
  let interval = 1/30
  const present:VideoFrameRequestCallback = (_,meta) => {
    if (last) {
      const delta = meta.mediaTime-last.mediaTime
      if (delta >= .008 && delta <= .066) interval = delta
    }
    last = meta
    handle = video.requestVideoFrameCallback(present)
  }
  if (video.requestVideoFrameCallback) handle = video.requestVideoFrameCallback(present)
  return {
    read(now:number,freeze=false) {
      const current = video.currentTime
      if (!last || video.paused || video.seeking || video.readyState < 3) return current
      const age = (now-last.expectedDisplayTime)/1000
      const projected = last.mediaTime+age*video.playbackRate
      if (age < -.04 || age > .12 || Math.abs(projected-current) > .12) return current
      // Seek into the frame, rather than to its boundary where rounding could
      // put one decoder on the preceding frame.
      return freeze ? last.mediaTime+interval/2 : projected
    },
    close() { if (handle !== undefined) video.cancelVideoFrameCallback(handle) },
  }
}
