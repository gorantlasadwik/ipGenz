import { broadcast } from './partyBroadcasts'
import type { Kind } from './playlists'

// This is the entire on-wire description. URLs and account/provider IDs never
// cross the data channel. Each device selects a source it can access itself.
export type Selection = {
  kind: Kind
  title: string
  year?: number
  season?: number
  episode?: number
  feed?: string
  sample?: string
}
export type LivePoint = {
  date?: number
  segment?: { sn:number; cc:number; offset:number }
}
export type Watch = {
  id: string
  media: Selection
  revision: number
  at: number
  seconds: number
  paused: boolean
  rate: number
  program?: number
  segment?: LivePoint["segment"]
}
export type WatchCommand =
  | { type:'pause'; seconds?:number; point?:LivePoint }
  | { type:'play' }
  | { type:'seek'; seconds:number }
  | { type:'speed'; rate:number }
  | { type:'reference'; point:LivePoint }

export function safeTitle(text: string) {
  return /(?:https?:|\/\/|password=|username=|token=)/i.test(text) ? 'Private title' :
    text.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,200) || 'Private title'
}
export function publicFeed(feed?: string) {
  if (broadcast(feed)) return feed
  return feed && /^iptv-org:[\w.-]+@[\w.-]+$/.test(feed) ? feed : undefined
}

const finite = (value:unknown, max:number) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
export function validWatch(raw: unknown): raw is Watch {
  const v = raw as Watch
  const m = v?.media
  return !!m && typeof v.id === 'string' && /^[\da-f-]{36}$/i.test(v.id) && Number.isSafeInteger(v.revision) &&
    v.revision >= 0 && ['live','movies','series'].includes(m.kind) && typeof m.title === 'string' &&
    m.title.length <= 200 && safeTitle(m.title) === m.title && typeof v.paused === 'boolean' &&
    (m.year === undefined || finite(m.year,9999)) && (m.season === undefined || finite(m.season,100000)) &&
    (m.episode === undefined || finite(m.episode,1000000)) &&
    (m.feed === undefined || (typeof m.feed === 'string' && m.feed.length <= 180 && !!publicFeed(m.feed))) &&
    (m.sample === undefined || (typeof m.sample === 'string' && /^local-demo-[a-z0-9-]{1,50}$/.test(m.sample))) &&
    finite(v.seconds,1e8) && finite(v.at,1e14) && finite(v.rate,4) && v.rate >= .25 &&
    (v.segment === undefined || (!!v.segment && Number.isSafeInteger(v.segment.sn) && v.segment.sn >= 0 &&
      Number.isSafeInteger(v.segment.cc) && finite(v.segment.offset,3600))) &&
    (v.program === undefined || finite(v.program,1e14))
}

export function elapsed(watch: Watch, now: number) {
  return watch.seconds + (watch.paused ? 0 : Math.max(0,now - watch.at) * watch.rate / 1000)
}

export function advance(watch: Watch, change: WatchCommand, now: number): Watch {
  const live = watch.media.kind === 'live' && !watch.media.sample
  const next = { ...watch, at:now, seconds:elapsed(watch,now), revision:watch.revision+1 }
  if (live && (change.type === 'reference' || change.type === 'pause') && change.point) {
    if (change.point.date !== undefined) next.program = change.point.date - next.seconds*1000
    next.segment = change.point.segment
  }
  switch (change.type) {
    case 'pause':
      if (!live && change.seconds !== undefined) next.seconds = change.seconds
      next.paused = true
      break
    case 'play':
      next.paused = false
      if (live) {
        // Broadcasts keep moving during a group pause. Rejoin the current window.
        next.segment = undefined
        if (watch.paused && next.program !== undefined) next.program += now - watch.at
      }
      break
    case 'seek':
      if (live) return watch
      next.seconds = change.seconds
      break
    case 'speed':
      if (live) return watch
      next.rate = change.rate
      break
    case 'reference':
      if (!live || watch.paused) return watch
  }
  return validWatch(next) ? next : watch
}

// Estimate host time from round trips, ignoring packets delayed during sleep.
export class HostClock {
  private samples: { offset:number; delay:number }[] = []
  private offset?: number
  record(sent: number, host: number, received: number) {
    const delay = received - sent
    if (!Number.isFinite(delay) || !Number.isFinite(host) || delay < 0 || delay > 3000) return
    this.samples.push({ delay,offset:host - (sent+received)/2 })
    if (this.samples.length > 8) this.samples.shift()
    this.offset = this.samples.reduce((a,b) => a.delay <= b.delay ? a : b).offset
  }
  now(local: number) { return local + (this.offset ?? 0) }
}

export function correction(actual:number, target:number, rate:number, paused:boolean, live:boolean, force=false) {
  const delta = target - actual
  const distance = Math.abs(delta)
  if (live) {
    if (distance > (paused ? .003 : force ? .032 : .45)) return {seek:target,rate}
    if (paused || distance < .012) return {rate}
    return {rate:rate + Math.sign(delta)*Math.min(.06,distance*.8)}
  }
  if (distance > (force || paused ? .18 : 1.15)) return { seek:target, rate }
  if (distance < .14 || paused) return {rate}
  return { rate:Math.max(.25,Math.min(4,rate + Math.sign(delta) * Math.min(.05,distance * .08))) }
}

// Normal players use this optional port only inside a watch room.
export interface RoomControls {
  host: boolean
  toggle(): void
  seek(value:number): void
  speed(value:number): void
  ended(): void
  paused(): boolean
  attachDecoder(decoder?:RoomControls['decoder']):void
  attachHls(hls?:RoomControls['hls']):void
  hls?: import('hls.js').default
  decoder?: {
    ready:boolean
    paused:boolean
    duration:number
    elapsed:()=>number
    speed:(rate:number)=>void
    toggle:()=>Promise<void>
    seek:(value:number)=>void
    restart:()=>void
  }
}
