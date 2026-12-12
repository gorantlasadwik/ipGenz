import { useEffect, useRef, useState } from 'react'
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
  const preferred = useRef<{ audio?: number; captions?: number }>({})
  const volumeRef = useRef(1)
  const [volume, setLevel] = useState(1)
  const [suspended, setSuspended] = useState(false)
  const [status, setStatus] = useState<Status>('loading')
  const [message, setMessage] = useState('')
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
      let player: Decoder | undefined
      let observer: ResizeObserver | undefined
      let progress = Date.now()
      let clock: bigint | undefined
      let started = 0
      let ready = false
      release = () => {
        if (closed) return
        closed = true
        clearInterval(monitor)
        observer?.disconnect()
        active.current = null
        mount.remove()
        void player?.destroy().catch(() => {})
      }
      function fail(message: string, canRetry = true) {
        if (closed || disposed) return
        release()
        setMedia(undefined)
        if (canRetry && failures < 3) {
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
          return
        }
        if (ready && player) {
          const current = player.currentTime
          if (recording) {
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
        if (now - progress > (ready ? 18000 : 30000)) fail('The stream stopped sending playable media.')
      }, 1000)
      try {
        const Player = await getDecoder()
        if (closed) return
        const session = createDecoder(Player, mount, preferred.current)
        player = session
        active.current = session
        session.on('error', () => fail('Could not play this source. Check the stream, browser access (CORS), and codec support.'))
        session.on('timeout', () => fail('The channel timed out.'))
        // The bundled channel checks are finite files. Preserve their timeline
        // even when the full file downloads faster than playback.
        const sample = url.origin === location.origin && /^\/demo\/channel(?:-low)?\.ts$/.test(url.pathname)
        session.on('ended', () => {
          if (closed) return
          if (!recording && !sample) return fail('The provider ended this broadcast.', false)
          release()
          setMedia(undefined)
          setStatus('stopped')
        })
        session.on('resume', () => { if (!closed) setSuspended(true) })
        session.on('audioContextRunning', () => { if (!closed) setSuspended(false) })
        const format = url.searchParams.get('output')?.toLowerCase()
        const ext = format === 'm3u8' || format === 'hls' ? 'm3u8' : undefined
        await session.load(url.href, {
          isLive: !recording && !sample, ...(ext && { ext }), http: { referrerPolicy: 'no-referrer' },
          ioLoaderOptions: { retryCount: 2 },
        })
        if (closed) return
        await session.play()
        if (closed) return
        session.setVolume(volumeRef.current, true)
        setSuspended(session.isSuspended())
        observer = new ResizeObserver(() => {
          if (!closed && mount.clientWidth) session.resize(mount.clientWidth, mount.clientHeight)
        })
        observer.observe(mount)
        const info = await readMedia(session)
        if (closed) return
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
      } else if (kind === 'quality') await player.selectVideo(id)
      else if (kind === 'audio') await player.selectAudio(id)
      else {
        await player.selectSubtitle(id)
        if (active.current === player) player.setSubtitleEnable(true)
      }
      if (active.current !== player) return
      const next = await readMedia(player)
      if (active.current !== player) return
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

  return { paused, togglePause, position, duration, seek, host, status, message, media, switching, select, volume, setVolume, suspended, enableAudio, restart, stop }
}
