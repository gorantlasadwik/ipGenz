import { useEffect, useRef, useState } from 'react'
import { prepareQueue, asInput } from './liveQueue'
import { createDecoder, getDecoder, readMedia, type Decoder, type MediaInfo, type TrackKind } from './decoder'

type Status = 'loading' | 'live' | 'buffering' | 'reconnecting' | 'stopped' | 'error'

export function useLive(source: string, recording = false) {
  const [paused, setPaused] = useState(false)
  const pauseRef = useRef(false)
  const pendingSeek = useRef<Promise<void> | null>(null)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const host = useRef<HTMLDivElement>(null)
  const active = useRef<Decoder | null>(null)
  const preferred = useRef<{ audio?: number; captions?: number; quality?: number }>({})
  const queuedQuality = useRef<MediaInfo['quality'] | undefined>(undefined)
  const volumeRef = useRef(1)
  const [volume, setLevel] = useState(1)
  const [suspended, setSuspended] = useState(false)
  const [status, setStatus] = useState<Status>('loading')
  const [message, setMessage] = useState('')
  const [stats, setStats] = useState('')
  const [media, setMedia] = useState<MediaInfo>()
  const [switching, setSwitching] = useState(false)
  const [running, setRunning] = useState(true)
  const [generation, setGeneration] = useState(0)

  function restart() {
    setStatus('loading')
    setRunning(true)
    setGeneration(n => n + 1)
  }

  function stop() {
    setMedia(undefined)
    setRunning(false)
    setStatus('stopped')
  }

  useEffect(() => {
    const root = host.current
    if (!root || !running) return
    let disposed = false
    let failures = 0
    let useStandard = false
    let forward = 0
    let retries = 0
    let resumeAt = BigInt(0)
    let stalls = 0
    let jumps = 0
    const showStats = new URLSearchParams(location.search).get('stats') === '1'
    let retry: ReturnType<typeof setTimeout>
    let release = () => {}

    async function start() {
      if (disposed) return
      setMedia(undefined)
      pauseRef.current = false
      pendingSeek.current = null
      setPaused(false)
      setPosition(0)
      setDuration(0)
      setMessage('')
      setSuspended(false)
      setSwitching(false)
      setStatus('loading')
      let url: URL
      try {
        url = new URL(source)
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
      } catch {
        setMessage('This channel needs a direct HTTP or HTTPS media address.')
        setStatus('error')
        return
      }
      if (location.protocol === 'https:' && url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
        setMessage('This channel uses HTTP. Your browser requires an HTTPS stream on this page.')
        setStatus('error')
        return
      }
      const mount = document.createElement('div')
      mount.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden'
      root!.replaceChildren(mount)
      let closed = false
      const abort = new AbortController()
      let ordered: Awaited<ReturnType<typeof prepareQueue>>
      queuedQuality.current = undefined
      let player: Decoder | undefined
      let observer: ResizeObserver | undefined
      let progress = Date.now()
      let clock: bigint | undefined
      let started = 0
      let initial = 0
      let previousSample = 0
      let previousFrames = 0
      let frozen = false
      if (showStats) setStats('Starting player · ' + retries + ' retries')
      let ready = false
      release = () => {
        if (closed) return
        closed = true
        abort.abort()
        clearInterval(monitor)
        observer?.disconnect()
        active.current = null
        mount.remove()
        void player?.destroy().catch(() => {})
      }
      function fail(message: string, canRetry = true) {
        if (closed || disposed) return
        if (ordered) {
          if (ready || ordered.queue.error) {
            canRetry = false
            message = ordered.queue.error || 'Playback was interrupted. Reconnect to join the live feed.'
          } else useStandard = true
        }
        release()
        setMedia(undefined)
        if (canRetry && failures < 3) {
          retries++
          setStatus('reconnecting')
          retry = setTimeout(start, 1000 * 2 ** failures++)
        } else {
          setStatus('error')
          setMessage(message)
        }
      }
      const monitor = setInterval(() => {
        if (closed) return
        const now = Date.now()
        if (pauseRef.current || document.hidden || (ready && player?.isSuspended())) {
          progress = now
          previousSample = 0
          return
        }
        if (ready && player) {
          const current = player.currentTime
          if (showStats) {
            const counters = player.getStats()
            const frames = Number(counters.videoFrameRenderCount)
            if (clock === undefined) initial = Number(current)
            else if (Number(current - clock) < -500) jumps++
            else if (previousSample && Number(current - clock) > now - previousSample + 1000) forward++
            previousSample = now
            const stuck = frames === previousFrames && frames > 0
            if (stuck && !frozen) stalls++
            frozen = stuck
            previousFrames = frames
            const wall = started ? (now - started) / 1000 : 0
            setStats([
              wall.toFixed(1) + 's elapsed', ((Number(current) - initial) / 1000).toFixed(1) + 's media',
              frames + ' video frames', Number(counters.audioFrameRenderCount) + ' audio frames',
              Number(counters.videoFrameDropCount) + ' dropped', Number(counters.videoDropPacketCount) + ' packets skipped',
              Number(counters.videoDecodeErrorPacketCount) + ' decode errors', Number(counters.videoStutter) + ' stutters',
              stalls + ' freezes', jumps + ' backwards jumps', forward + ' forward jumps', retries + ' retries',
              ...(ordered ? ['Ordered HLS', ordered.queue.stats] : []),
            ].join(' · '))
          }
          if (recording) {
            if (current > 0 && !pendingSeek.current) resumeAt = current
            setPosition(Math.max(0, Number(current) / 1000))
            setDuration(Math.max(0, Number(player.getDuration()) / 1000))
          }
          if (current !== clock) {
            clock = current
            progress = now
            if (!started) started = now
            if (now - started > 30000) failures = 0
            setStatus('live')
          } else if (now - progress > 4000) setStatus('buffering')
        }
        if (now - progress > (ordered ? 45000 : ready ? 18000 : 30000)) fail('The stream stopped sending playable media.')
      }, 1000)
      try {
        const Player = await getDecoder()
        if (closed) return
        const format = url.searchParams.get('output')?.toLowerCase()
        const ext = format === 'm3u8' || format === 'hls' ? 'm3u8' : undefined
        if (!recording && !useStandard && Player.IOLoader?.CustomIOLoader && (ext || /\.m3u8$/i.test(url.pathname))) {
          ordered = await prepareQueue(url.href, preferred.current.quality ?? 0, abort.signal).catch(() => undefined)
          if (closed) return
          queuedQuality.current = ordered?.quality
        }
        const session = createDecoder(Player, mount, preferred.current, !!ordered)
        player = session
        active.current = session
        session.on('error', () => fail('Could not play this source. Check the stream, browser access (CORS), and codec support.'))
        session.on('timeout', () => fail('The channel timed out.'))
        // The bundled channel checks are finite files. Preserve their timeline
        // even when the full file downloads faster than playback.
        const sample = url.origin === location.origin && /^\/demo\/channel(?:-low)?\.ts$/.test(url.pathname)
        session.on('ended', () => {
          if (closed) return
          // A finite file mislabeled as live must never auto-repeat. Retry only
          // interrupted connections, with VOD resuming at the last known time.
          if (!recording && !sample) return fail('The provider ended this broadcast.', false)
          release()
          setMedia(undefined)
          setStatus('stopped')
        })
        session.on('resume', () => { if (!closed) setSuspended(true) })
        session.on('audioContextRunning', () => { if (!closed) setSuspended(false) })
        const input = ordered ? asInput(Player.IOLoader.CustomIOLoader, ordered.queue) : url.href
        await session.load(input, {
          isLive: !recording && !sample, ...(!ordered && ext && { ext }), http: { referrerPolicy: 'no-referrer' },
          ioLoaderOptions: { retryCount: 2 },
        })
        if (closed) return
        await session.play()
        if (closed) return
        if (recording && resumeAt > 0) {
          try {
            await session.seek(resumeAt)
          } catch {
            return fail('Unable to resume this recording after reconnecting.', false)
          }
          if (closed) return
        }
        session.setVolume(volumeRef.current, true)
        setSuspended(session.isSuspended())
        observer = new ResizeObserver(() => {
          if (!closed && mount.clientWidth) session.resize(mount.clientWidth, mount.clientHeight)
        })
        observer.observe(mount)
        const info = await readMedia(session)
        if (closed) return
        if (ordered) info.quality = ordered.quality
        const showCaptions = preferred.current.captions !== undefined
        session.setSubtitleEnable(showCaptions)
        if (!showCaptions) info.captions.selected = -1
        setMedia(info)
        progress = Date.now()
        ready = true
        setStatus('live')
      } catch {
        fail(player ? 'Could not open this stream. Check provider availability, CORS permissions and codec support.'
          : 'Could not load the local media decoder. Refresh this page.', !!player)
      }
    }
    void start()
    return () => {
      disposed = true
      clearTimeout(retry)
      release()
    }
  }, [source, running, generation, recording])

  async function togglePause() {
    const player = active.current
    if (!player || !recording) return
    const next = !pauseRef.current
    try {
      // The decoder cannot resume until the seek has drained its buffers.
      if (pendingSeek.current) await pendingSeek.current
      if (active.current !== player) return
      setMessage('')
      if (next) await player.pause()
      else await player.play()
      if (active.current !== player) return
      pauseRef.current = next
      setPaused(next)
    } catch {
      if (active.current === player) setMessage('Playback could not be paused or resumed.')
    }
  }

  function seek(seconds: number) {
    if (!recording || !active.current || !duration) return
    setPosition(seconds)
    const player = active.current
    const task = player.seek(BigInt(Math.round(seconds * 1000))).catch(() => {
      if (active.current === player) setMessage('This source cannot seek.')
    }).finally(() => {
      if (pendingSeek.current === task) pendingSeek.current = null
    })
    pendingSeek.current = task
  }

  async function select(kind: TrackKind, id: number) {
    const player = active.current
    if (!player || !media || switching || id === media[kind].selected) return
    setSwitching(true)
    setMessage('')
    try {
      const embedded = media[kind].embedded
      // Decoder IDs are session-local. Only source indices survive reopening the feed.
      const streamIndex = media[kind].tracks.find(track => track.id === id)?.streamIndex
      if (kind === 'captions' && id === -1) {
        player.setSubtitleEnable(false)
        delete preferred.current.captions
      } else if (embedded && kind !== 'quality' && (player.isHls() || player.isDash())) {
        preferred.current[kind] = streamIndex
        restart()
        return
      } else if (kind === 'quality' && queuedQuality.current) {
        preferred.current.quality = id
        restart()
        return
      } else if (kind === 'quality') await player.selectVideo(id)
      else if (kind === 'audio') await player.selectAudio(id)
      else {
        await player.selectSubtitle(id)
        if (active.current === player) player.setSubtitleEnable(true)
      }
      if (active.current !== player) return
      const next = await readMedia(player)
      if (active.current !== player) return
      if (queuedQuality.current) next.quality = queuedQuality.current
      if (kind !== 'captions' || id !== -1) {
        if (next[kind].selected !== id) throw new Error()
        if (embedded && kind !== 'quality') preferred.current[kind] = streamIndex
      }
      if (kind === 'captions' ? id === -1 : media.captions.selected === -1) next.captions.selected = -1
      setMedia(next)
    } catch {
      if (active.current === player) setMessage('This track could not be selected.')
    } finally {
      if (active.current === player) setSwitching(false)
    }
  }

  function setVolume(value: number) {
    const level = Math.min(1, Math.max(0, value))
    volumeRef.current = level
    setLevel(level)
    active.current?.setVolume(level, true)
  }

  async function enableAudio() {
    const player = active.current
    if (!player) return
    try {
      await player.resume()
      if (active.current === player) setSuspended(player.isSuspended())
    } catch {
      if (active.current === player) setMessage('Your browser blocked audio. Try enabling sound again.')
    }
  }

  return { stats, paused, togglePause, position, duration, seek, host, status, message, media, switching, select, volume, setVolume, suspended, enableAudio, restart, stop }
}
