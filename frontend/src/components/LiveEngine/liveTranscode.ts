import { mediaConverter } from '../../lib/mediaConversion'
import { ahead, LiveProgress } from './browserLive'
import { prepareQueue } from './liveQueue'

// FFmpeg emits a new init section for each independent segment. Read the
// actual AVC configuration record, including the encoder's selected level.
export function outputType(bytes: Uint8Array) {
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 65536))
  const end = header.indexOf('moof')
  if (end < 0) throw new Error('Missing MP4 fragment')
  const init = header.slice(0, end)
  const avc = init.indexOf('avcC')
  const audio = init.includes('mp4a')
  const codecs = []
  if (avc >= 0) {
    const profile = Array.from(bytes.subarray(avc + 5, avc + 8), b => b.toString(16).padStart(2, '0')).join('')
    codecs.push('avc1.' + profile)
  }
  if (audio) codecs.push('mp4a.40.2')
  if (!codecs.length) throw new Error('No output tracks')
  return {
    mime: (avc >= 0 ? 'video' : 'audio') + '/mp4; codecs="' + codecs.join(',') + '"',
    label: [avc >= 0 && 'H.264', audio && 'AAC'].filter(Boolean).join(' + '),
  }
}

export function nextHeight(height: number, seconds: number, cost: number) {
  if (cost <= seconds * 0.78) return height
  return height >= 720 ? 480 : height >= 480 ? 360 : 240
}

function event(target: EventTarget, name: string, signal: AbortSignal, start: () => void) {
  return new Promise<void>((resolve, reject) => {
    const done = (e?: Event) => {
      target.removeEventListener(name, done)
      target.removeEventListener('error', done)
      signal.removeEventListener('abort', done)
      clearTimeout(timer)
      if (e?.type === name) resolve()
      else reject(new Error('MediaSource interrupted'))
    }
    const timer = setTimeout(done, 15000)
    if (signal.aborted) return done()
    target.addEventListener(name, done)
    target.addEventListener('error', done)
    signal.addEventListener('abort', done)
    try { start() } catch { done() }
  })
}

type Session = {
  source: string
  video: HTMLVideoElement
  resolution: number
  audioIndex: number
  status: (text: string) => void
  statistics: (text: string) => void
  tracks: (names: string[]) => void
  output: (text: string) => void
  error: (text: string) => void
}

export function transcodeLive({ source, video, resolution, audioIndex, status, statistics, tracks, output, error }: Session) {
  const controller = new AbortController()
  const { signal } = controller
  const ms = new MediaSource()
  const objectUrl = URL.createObjectURL(ms)
  const converter = mediaConverter(signal)
  const progress = new LiveProgress()
  const segments: { seq: number; at: number }[] = []
  let queue: Awaited<ReturnType<typeof prepareQueue>>
  let started: number | undefined
  let pausedAt: number | undefined
  let pauseTime = 0
  let waits = 0
  let initial = 0
  let previous = performance.now()
  let hidden = 0
  let lastReport = 0
  let minimum = Infinity
  let converted = 0
  let work = 0
  let convertedSeconds = 0
  let label = ''
  let fault = 'Unable to load the live playlist. Check the provider and browser access.'
  let timeout: ReturnType<typeof setTimeout> | undefined
  const playing = () => {
    const now = performance.now()
    if (started === undefined) { started = now; initial = video.currentTime }
    if (pausedAt !== undefined) pauseTime += now - pausedAt
    pausedAt = undefined
    status('')
  }
  const pause = () => {
    if (started !== undefined) pausedAt ??= performance.now()
  }
  const waiting = () => {
    if (started !== undefined && !video.paused && !video.seeking) waits++
  }
  const cleanup = () => {
    if (signal.aborted) return
    controller.abort()
    clearInterval(timer)
    clearTimeout(timeout)
    video.removeEventListener('playing', playing)
    video.removeEventListener('pause', pause)
    video.removeEventListener('waiting', waiting)
    video.removeEventListener('error', failed)
    video.pause()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(objectUrl)
  }
  const failed = () => {
    if (signal.aborted) return
    error(queue?.queue.error || fault)
    cleanup()
  }

  function report() {
    const now = performance.now()
    const buffer = ahead(video.buffered, video.currentTime)
    const quality = video.getVideoPlaybackQuality?.()
    const frames = quality ? quality.totalVideoFrames - quality.droppedVideoFrames : 0
    if (started !== undefined) {
      if (document.hidden) hidden += now - previous
      if (!video.paused) minimum = Math.min(minimum, buffer)
      progress.sample(now, video.currentTime, quality && video.videoWidth ? frames : Math.round(video.currentTime * 1000), video.paused)
      while (segments.length && segments[0].at <= video.currentTime) progress.segment(segments.shift()!.seq)
    }
    previous = now
    if (now - lastReport < 950) return
    lastReport = now
    const transport = queue?.queue.transport()
    const elapsed = started === undefined ? 0 : ((pausedAt ?? now) - started - pauseTime) / 1000
    statistics([
      'Live transcode ' + label, elapsed.toFixed(1) + 's elapsed',
      (started === undefined ? 0 : video.currentTime - initial).toFixed(1) + 's media',
      video.videoHeight ? video.videoHeight + 'p' : '', frames + ' video frames',
      (quality?.droppedVideoFrames ?? 'unknown') + ' dropped', progress.stutters + ' stutters',
      progress.freezes + ' freezes', waits + ' waits', progress.backwards + ' backwards jumps',
      progress.forwards + ' forward jumps', progress.played + ' segments (' + (progress.first ?? '–') + ' to ' + (progress.last ?? '–') + ')',
      progress.repeats + ' reversals', progress.gaps + ' missing',
      'Media responses ' + (transport?.http ?? 0) + ' HTTP / ' + (transport?.https ?? 0) + ' HTTPS',
      converted + ' converted', work && (convertedSeconds / work).toFixed(2) + '× processing',
      buffer.toFixed(1) + 's buffered', (isFinite(minimum) ? minimum.toFixed(1) : '–') + 's minimum',
      (transport?.retries ?? 0) + ' retries', (hidden / 1000).toFixed(0) + 's hidden',
    ].filter(Boolean).join(' · '))
  }

  async function play() {
    try { await video.play() } catch (e) {
      if (signal.aborted || !(e instanceof DOMException && e.name === 'NotAllowedError')) return
      video.muted = true
      try { await video.play() } catch { if (!signal.aborted) status('Press Play to start') }
    }
  }

  async function pump() {
    status('Opening live playlist…')
    await event(ms, 'sourceopen', signal, () => { video.src = objectUrl })
    if (signal.aborted) return
    ms.duration = Infinity
    queue = await prepareQueue(source, -1, signal, undefined, true)
    if (signal.aborted) return
    if (!queue) {
      fault = 'Live conversion needs a clear HLS playlist with independent segments. Try original playback for separate audio playlists or protected streams.'
      return failed()
    }
    let buffer: SourceBuffer | undefined
    let height = resolution || 480
    let last = 0
    let requested = false
    let slow = 0
    const goal = Math.min(20, Math.max(8, queue.target * 1.7))
    status('Loading segments and the on-device encoder…')
    while (!signal.aborted) {
      if (last - video.currentTime > 38) {
        await new Promise(resolve => setTimeout(resolve, 450))
        continue
      }
      fault = 'The next segment was unavailable. Select Retry to join the current broadcast.'
      const item = await queue.take()
      if (signal.aborted) return
      if (!item) return failed()
      const { part, bytes } = item
      fault = 'This segment could not be converted. Try original playback or a different source.'
      const begin = performance.now()
      timeout = setTimeout(failed, 60000)
      const data = await converter.transcode(bytes, height, part.duration, audioIndex, converted === 0 ? tracks : undefined)
      clearTimeout(timeout)
      if (signal.aborted) return
      const cost = (performance.now() - begin) / 1000
      const type = outputType(data)
      fault = 'The browser could not append the converted media. Try original playback.'
      if (!buffer) {
        if (!MediaSource.isTypeSupported(type.mime)) return failed()
        buffer = ms.addSourceBuffer(type.mime)
        label = type.label
        output(label)
      } else if (type.label !== label) return failed()
      const sink = buffer
      if (sink.buffered.length && video.currentTime - sink.buffered.start(0) > 40) {
        await event(sink, 'updateend', signal, () => sink.remove(0, video.currentTime - 20))
      }
      if (signal.aborted) return
      // Use the actual buffered boundary, never wall time or a rounded EXTINF.
      sink.timestampOffset = last
      await event(sink, 'updateend', signal, () => sink.appendBuffer(data))
      if (signal.aborted) return
      const ranges = sink.buffered
      const end = ranges.length && ranges.end(ranges.length - 1)
      if (!end || end <= last || ranges.start(ranges.length - 1) > last + 0.08) return failed()
      segments.push({ seq: part.seq, at: last })
      convertedSeconds += end - last
      last = end
      work += cost
      converted++
      if (!resolution && converted > 1) height = nextHeight(height, part.duration, cost)
      if (!requested && started === undefined) {
        if (last >= goal || converted >= 6) { requested = true; void play() }
        else status('Converted ' + Math.floor(last) + ' / ' + Math.ceil(goal) + ' s')
      }
      slow = converted > 1 && cost > part.duration * 1.08 ? slow + 1 : 0
      if (slow >= 3 && last - video.currentTime < goal / 2 && !video.paused) {
        fault = 'Conversion cannot keep up on this device. Choose a lower resolution or use original playback.'
        return failed()
      }
    }
  }
  video.addEventListener('playing', playing)
  video.addEventListener('pause', pause)
  video.addEventListener('waiting', waiting)
  video.addEventListener('error', failed)
  const timer = setInterval(report, 100)
  void pump().catch(failed)
  return cleanup
}
