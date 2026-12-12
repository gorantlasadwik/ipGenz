import { bufferedLiveConfig } from '@/components/LiveEngine/browserLive'
import { checkDirectoryStream, findDirectoryAlternatives, findSecureMedia, httpsCandidates, isHls, nativeHls, preferNativeHls } from './secureMedia'
import type { PartyItem } from './partyLibrary'

// No playback addresses leave the presenter's browser via room signaling.
export async function openPartySource(el: HTMLVideoElement, item: PartyItem, stop: AbortSignal, fail: (why:string) => void) {
  const blob = typeof item.source !== 'string'
  let url = typeof item.source === 'string' ? new URL(item.source,location.href).href : URL.createObjectURL(item.source)
  const unsupported = 'This source could not play in the room. Check provider availability and cross-origin playback, or choose another source.'
  let release = () => {}
  const cleanup = () => {
    release()
    if (blob) URL.revokeObjectURL(url)
  }
  stop.addEventListener('abort',cleanup,{once:true})
  if (!blob && url.startsWith('http:') && location.protocol === 'https:') {
    const directory = !!item.feed?.startsWith('iptv-org:')
    let readable = await findSecureMedia(url,directory,stop)
    if (!readable && directory && !stop.aborted) {
      const feeds = await findDirectoryAlternatives(item.feed!,httpsCandidates(url,true),stop)
      for (const stream of feeds.slice(0,2)) {
        if (stop.aborted || readable) break
        readable = await checkDirectoryStream(stream,stop)
      }
    }
    if (stop.aborted) return
    if (!readable) return fail('This HTTP source has no readable HTTPS stream. Choose a different source to stay in the room.')
    url = readable
  }
  if (!blob && !/^https?:\/\//.test(url)) return fail(unsupported)
  const play = () => {
    if (!stop.aborted) void el.play().catch(() => { /* The local player also has a tap-to-play control. */ })
  }
  if (isHls(url) && !preferNativeHls(el)) {
    const { default:Hls } = await import('hls.js')
    if (stop.aborted) return
    if (Hls.isSupported()) {
      const hls = new Hls(item.live ? bufferedLiveConfig : {backBufferLength:30})
      release = () => hls.destroy()
      let recovering = false
      hls.on(Hls.Events.ERROR, (_,error) => {
        if (!error.fatal || stop.aborted) return
        if (!recovering && error.type === Hls.ErrorTypes.MEDIA_ERROR) {
          recovering = true
          hls.recoverMediaError()
        } else fail(unsupported)
      })
      hls.on(Hls.Events.MANIFEST_PARSED,play)
      hls.loadSource(url)
      hls.attachMedia(el)
      return
    }
    if (!nativeHls(el)) return fail(unsupported)
  }
  const path = typeof item.source === 'string' ? new URL(url).pathname : item.source.name
  if (/\.(ts|m2ts|flv)$/i.test(path) && !el.canPlayType('video/mp2t')) {
    const { default:mpegts } = await import('mpegts.js')
    if (stop.aborted) return
    if (!mpegts.isSupported()) return fail(unsupported)
    const player = mpegts.createPlayer({ type:/\.flv$/i.test(path) ? 'flv' : 'mpegts', url, isLive:!!item.live }, {
      enableWorker:false, autoCleanupSourceBuffer:true, liveBufferLatencyChasing:false,
    })
    release = () => player.destroy()
    player.on(mpegts.Events.ERROR, () => { if (!stop.aborted) fail(unsupported) })
    player.attachMediaElement(el)
    player.load()
    play()
    return
  }
  el.src = url
  play()
}

type Capturable = HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream }

// Browsers without element capture can stream painted frames and Web Audio.
// The originating video still needs to permit cross-origin access.
export function capturePresentation(el: Capturable, stop: AbortSignal, offerAudio: (ctx:AudioContext) => void) {
  const capture = el.captureStream || el.mozCaptureStream
  if (capture) {
    try {
      const stream = capture.call(el)
      if (stream.getVideoTracks().length) return stream
      stream.getTracks().forEach(t => t.stop())
    } catch { /* Try the canvas path below. */ }
  }
  const canvas = document.createElement('canvas')
  const scale = Math.min(1,1280 / el.videoWidth,720 / el.videoHeight)
  canvas.width = Math.max(2,Math.round(el.videoWidth * scale / 2) * 2)
  canvas.height = Math.max(2,Math.round(el.videoHeight * scale / 2) * 2)
  const ctx = canvas.getContext('2d')
  if (!ctx || !canvas.captureStream) throw Error('Capture unavailable')
  const paint = () => ctx.drawImage(el,0,0,canvas.width,canvas.height)
  paint()
  const stream = canvas.captureStream(24)
  const audio = new AudioContext()
  const frames = setInterval(() => {
    if (!el.paused && el.readyState >= 2) paint()
  },1000/24)
  stop.addEventListener('abort',() => {
    clearInterval(frames)
    stream.getTracks().forEach(track => track.stop())
    void audio?.close().catch(() => {})
  },{once:true})
  const input = audio.createMediaElementSource(el)
  const sound = audio.createMediaStreamDestination()
  input.connect(audio.destination)
  input.connect(sound)
  stream.addTrack(sound.stream.getAudioTracks()[0])
  if (audio.state !== 'running') offerAudio(audio)
  return stream
}
