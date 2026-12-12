import type Hls from 'hls.js'

// Leave several complete segments between the decoder and the moving edge.
// Never accelerate playback to catch up after a late playlist response.
export const bufferedLiveConfig = {
  lowLatencyMode: false,
  liveSyncDurationCount: 4,
  liveMaxLatencyDurationCount: Infinity,
  maxLiveSyncPlaybackRate: 1,
  backBufferLength: 25,
  maxBufferLength: 45,
  maxMaxBufferLength: 60,
  maxBufferSize: 60 * 1024 * 1024,
  enableWorker: true,
  liveDurationInfinity: true,
  fragLoadPolicy: {
    default: {
      maxTimeToFirstByteMs: 7000,
      maxLoadTimeMs: 30000,
      timeoutRetry: { maxNumRetry: 3, retryDelayMs: 250, maxRetryDelayMs: 1000 },
      errorRetry: { maxNumRetry: 4, retryDelayMs: 400, maxRetryDelayMs: 2000 },
    },
  },
}

export function ahead(buffered: TimeRanges, now: number) {
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) > now + 0.1) break
    if (buffered.end(i) > now) return buffered.end(i) - Math.max(now, buffered.start(i))
  }
  return 0
}

export function startupGoal(target: number, window: number) {
  // Do not wait for more media than a short rolling window can supply.
  return Math.max(1, Math.min(22, Math.max(8, target * 1.75), window * 0.75))
}

// Count the main video sequence once per change. Retries and alternate
// audio requests are not new video segments. No URLs are retained.
export class LiveProgress {
  first?: number
  last?: number
  played = 0
  repeats = 0
  gaps = 0
  backwards = 0
  forwards = 0
  stutters = 0
  freezes = 0
  maxGap = 0
  private lastTime?: number
  private lastTick?: number
  private lastFrame?: number
  private previousFrames?: number
  private gap = 0

  segment(sn: number) {
    if (this.last === sn) return
    if (this.last !== undefined) {
      if (sn < this.last) this.repeats++
      else if (sn > this.last + 1) this.gaps += sn - this.last - 1
    }
    this.first ??= sn
    this.last = sn
    this.played++
  }

  sample(ms: number, time: number, frames: number, paused: boolean) {
    if (paused) {
      this.lastTime = this.lastTick = this.lastFrame = this.previousFrames = undefined
      this.gap = 0
      return
    }
    if (this.lastTime !== undefined && this.lastTick !== undefined) {
      if (time < this.lastTime - 0.25) this.backwards++
      if (time > this.lastTime + (ms - this.lastTick) / 1000 + 0.75) this.forwards++
    }
    this.lastTime = time
    this.lastTick = ms
    if (this.lastFrame === undefined || this.previousFrames !== frames) {
      this.lastFrame = ms
      this.previousFrames = frames
      this.gap = 0
      return
    }
    const gap = ms - this.lastFrame
    this.maxGap = Math.max(this.maxGap, gap)
    if (gap >= 250 && this.gap < 250) this.stutters++
    if (gap >= 1000 && this.gap < 1000) this.freezes++
    this.gap = gap
  }
}

// Attach to one HLS session. Buffer before the first play request, then
// let MediaSource run at normal speed without periodic seeks or restarts.
export function bufferedPlayback(hls: Hls, events: typeof Hls.Events, video: HTMLVideoElement,
  status: (text: string) => void, statistics: (text: string) => void, fallback: () => void) {
  const progress = new LiveProgress()
  let goal = 12
  let started: number | undefined
  let initial = 0
  let attempts = 0
  let waits = 0
  let http = 0
  let https = 0
  let retries = 0
  let firstBuffer: number | undefined
  let closed = false
  let pausedAt: number | undefined
  let pauseTime = 0
  let hidden = 0
  let prev = performance.now()
  const opened = prev
  let lastReport = 0
  let minimum = Infinity
  const playing = () => {
    if (started === undefined) {
      started = performance.now()
      initial = video.currentTime
    }
    if (pausedAt !== undefined) pauseTime += performance.now() - pausedAt
    pausedAt = undefined
    status('')
  }
  const pause = () => {
    if (started !== undefined && pausedAt === undefined) pausedAt = performance.now()
  }
  const waiting = () => {
    if (started !== undefined && !video.paused && !video.seeking) waits++
  }
  video.addEventListener('playing', playing)
  video.addEventListener('pause', pause)
  video.addEventListener('waiting', waiting)
  hls.on(events.LEVEL_LOADED, (_, { details }) => {
    goal = details.live ? startupGoal(details.targetduration, details.totalduration) : 0
  })
  hls.on(events.FRAG_LOADED, (_, { frag, networkDetails }) => {
    if (frag.type !== 'main' || typeof frag.sn !== 'number') return
    const network = networkDetails as { responseURL?: string; url?: string } | null
    const url = network?.responseURL || network?.url
    if (url?.startsWith('http:')) http++
    if (url?.startsWith('https:')) https++
  })
  hls.on(events.FRAG_CHANGED, (_, { frag }) => {
    if (frag.type === 'main' && typeof frag.sn === 'number') progress.segment(frag.sn)
  })
  hls.on(events.ERROR, (_, data) => {
    if (data.type === 'networkError') retries++
  })
  async function start() {
    attempts++
    try {
      await video.play()
    } catch (error) {
      if (closed || started !== undefined) return
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) return fallback()
      video.muted = true
      try { await video.play() } catch { if (!closed) status('Press Play to start') }
    }
  }
  const timer = setInterval(() => {
    const now = performance.now()
    const buffer = ahead(video.buffered, video.currentTime)
    const quality = video.getVideoPlaybackQuality?.()
    const frames = quality ? quality.totalVideoFrames - quality.droppedVideoFrames : 0
    if (started === undefined) {
      if (!attempts && now - opened > 45000) {
        attempts++
        fallback()
        return
      }
      if (buffer > 0) firstBuffer ??= now
      if (!attempts && firstBuffer !== undefined) {
        if (buffer >= goal || now - firstBuffer > 20000) void start()
        else status('Buffering · ' + Math.floor(buffer) + ' / ' + Math.ceil(goal) + ' s')
      }
    } else {
      if (document.hidden) hidden += now - prev
      if (!video.paused) minimum = Math.min(minimum, buffer)
      progress.sample(now, video.currentTime, quality && video.videoWidth ? frames : Math.round(video.currentTime * 1000), video.paused)
    }
    prev = now
    if (now - lastReport < 950) return
    lastReport = now
    const elapsed = started === undefined ? 0 : ((pausedAt ?? now) - started - pauseTime) / 1000
    statistics([
      'Browser HLS', elapsed.toFixed(1) + 's elapsed',
      (started === undefined ? 0 : video.currentTime - initial).toFixed(1) + 's media',
      video.videoHeight + 'p', frames + ' video frames', (quality?.droppedVideoFrames ?? 'unknown') + ' dropped',
      progress.stutters + ' stutters', progress.freezes + ' freezes', waits + ' waits',
      progress.backwards + ' backwards jumps', progress.forwards + ' forward jumps',
      progress.played + ' segments (' + (progress.first ?? '–') + ' to ' + (progress.last ?? '–') + ')',
      progress.repeats + ' reversals', progress.gaps + ' missing',
      'Media responses ' + http + ' HTTP / ' + https + ' HTTPS',
      buffer.toFixed(1) + 's buffered', (isFinite(minimum) ? minimum.toFixed(1) : '–') + 's minimum',
      retries + ' network errors', (hidden / 1000).toFixed(0) + 's hidden',
    ].join(' · '))
  }, 100)
  return () => {
    closed = true
    clearInterval(timer)
    video.removeEventListener('playing', playing)
    video.removeEventListener('pause', pause)
    video.removeEventListener('waiting', waiting)
  }
}
