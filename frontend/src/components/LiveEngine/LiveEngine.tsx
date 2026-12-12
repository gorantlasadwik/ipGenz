'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { AudioLines, Captions, Check, ChevronLeft, ChevronRight, CircleAlert, Expand, Maximize,
  Minimize, Monitor, PictureInPicture2, Pause, Play, Radio, RotateCw, Settings2, Square, Volume2, VolumeX, X } from 'lucide-react'
import { useLive } from './useLive'
import { bufferedLiveConfig, bufferedPlayback } from './browserLive'
import { activeCue, readCaptions, type Cue } from '@/lib/subtitleFile'
import { ConvertedPlayer } from './ConvertedPlayer'
import { LiveConverter } from './LiveConverter'
import { isHls, nativeHls, preferNativeHls } from '@/lib/secureMedia'
import type { TrackKind } from './decoder'
import styles from './player.module.css'

const ratios = ['Fit', 'Zoom', 'Stretch', '16:9', '4:3'] as const
const titles = { settings: 'Playback', audio: 'Audio', quality: 'Quality', captions: 'Captions', frame: 'Picture size' }
type Menu = keyof typeof titles

type PlayerProps = { source: string; channelName: string; recording?: boolean; file?: File; preferBrowserHls?: boolean; bufferedHttp?: boolean }

export function LiveEngine(props: PlayerProps) {
  return <Playback key={props.source} {...props} />
}

function Playback(props: PlayerProps) {
  const [capabilities] = useState(() => {
    if (typeof document === 'undefined') return { advanced: false, preferDevice: false }
    const advanced = typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined' &&
      typeof BigInt !== 'undefined' && typeof ResizeObserver !== 'undefined'
    // Public HTTPS handoffs can use separate audio renditions and ad breaks
    // outside the ordered TS queue. Prefer native HLS or HLS.js for those.
    const liveHls = !props.recording && isHls(props.source)
    const native = liveHls && preferNativeHls(document.createElement('video'))
    const buffered = liveHls && !native && props.bufferedHttp === true &&
      props.source.startsWith('http:') && typeof MediaSource !== 'undefined'
    return { advanced, buffered, preferDevice: native || buffered || (liveHls && props.preferBrowserHls === true) }
  })
  const [device, setDevice] = useState(!capabilities.advanced || capabilities.preferDevice)
  const [convert, setConvert] = useState(false)
  const [transcode, setTranscode] = useState(false)
  const onLive = capabilities.advanced && !props.recording && isHls(props.source) && typeof MediaSource !== 'undefined'
    ? () => setTranscode(true) : undefined
  const toAdvanced = useCallback(() => setDevice(false), [])
  if (transcode) return <LiveConverter {...props} onBack={() => setTranscode(false)} />
  if (convert) return <ConvertedPlayer {...props} onBack={() => setConvert(false)} />
  if (device) return <DevicePlayer {...props} onLive={onLive} bufferedHttp={capabilities.buffered} onAdvanced={capabilities.advanced ? toAdvanced : undefined} />
  const canConvert = props.recording && !isHls(props.source) && !/\.mpd(?:[?#]|$)/i.test(props.source)
  return <AdvancedPlayer {...props} onLive={onLive} onDevice={() => setDevice(true)} onConvert={canConvert ? () => setConvert(true) : undefined} />
}

// Native video keeps the system's inline, fullscreen, audio and caption controls.
// An explicit engine switch unmounts the previous player before reading any bytes.
function DevicePlayer({ source, channelName, bufferedHttp, onAdvanced, onLive }: PlayerProps & { onAdvanced?: () => void; onLive?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState(bufferedHttp ? 'Buffering…' : '')
  const [stats, setStats] = useState('')
  useEffect(() => {
    const video = ref.current!
    let closed = false
    let destroy = () => {}
    const fail = () => {
      if (closed) return
      if (bufferedHttp && onAdvanced && !video.played.length) onAdvanced()
      else setFailed(true)
    }
    video.addEventListener('error', fail)
    if (!isHls(source) || preferNativeHls(video)) {
      video.src = source
    } else {
      void import('hls.js').then(({ default: Hls }) => {
        if (closed) return
        if (!Hls.isSupported()) {
          if (nativeHls(video) && !bufferedHttp) video.src = source
          else fail()
          return
        }
        const hls = new Hls(bufferedHttp ? bufferedLiveConfig : { lowLatencyMode: false, maxLiveSyncPlaybackRate: 1, backBufferLength: 30 })
        const cleanup = bufferedHttp ? bufferedPlayback(hls, Hls.Events, video, setStatus, setStats, fail) : undefined
        destroy = () => { cleanup?.(); hls.destroy() }
        hls.on(Hls.Events.ERROR, (_, event) => { if (event.fatal) fail() })
        hls.loadSource(source)
        hls.attachMedia(video)
      }).catch(fail)
    }
    return () => {
      closed = true
      video.removeEventListener('error', fail)
      destroy()
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [source, attempt, bufferedHttp, onAdvanced])

  return (
    <div className={styles.player}>
      <video ref={ref} controls autoPlay={!bufferedHttp} playsInline aria-label={channelName} className="h-full w-full object-contain" />
      {!failed && status && <div className={styles.state} style={{ pointerEvents: 'none' }} role="status">
        {status.startsWith('Buffering') && <div className={styles.spinner} />}{status}
      </div>}
      {!failed && stats && <div className={styles.stats} aria-label="Playback statistics">{stats}</div>}
      {!failed && onAdvanced && <button onClick={onAdvanced} className="absolute right-3 top-3 rounded-full bg-black/70 px-3 py-2 text-xs">Advanced player</button>}
      {onLive && <button className={styles.transcode} onClick={onLive}>Transcode live</button>}
      {failed && <div className={styles.state} role="status">
        <p>This browser could not play the stream.</p>
        <button onClick={() => { setFailed(false); setStats(''); setStatus(bufferedHttp ? 'Buffering…' : ''); setAttempt(n => n + 1) }}>Retry</button>
        {onAdvanced && <button onClick={onAdvanced}>Try advanced player</button>}
      </div>}
    </div>
  )
}

function AdvancedPlayer({ source, channelName, recording = false, onDevice, onConvert, onLive, file }: PlayerProps & {
  onDevice: () => void; onConvert?: () => void; onLive?: () => void
}) {
  const live = useLive(source, recording, file)
  function action() {
    if (status === 'stopped' || status === 'error') live.restart()
    else if (recording) void live.togglePause()
    else live.stop()
  }
  const { media, status, host, mediaTime } = live
  const root = useRef<HTMLDivElement>(null)
  const lastVolume = useRef(1)
  const closePreview = useRef<(() => void) | null>(null)
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [controls, setControls] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const [menu, setMenu] = useState<Menu>()
  const [ratio, setRatio] = useState<typeof ratios[number]>('Fit')
  const [pip, setPip] = useState(false)
  const [notice, setNotice] = useState('')
  const captionFile = useRef<HTMLInputElement>(null)
  const captionRequest = useRef<AbortController | null>(null)
  const [cues, setCues] = useState<Cue[]>([])
  const [delay, setDelay] = useState(0)
  const [caption, setCaption] = useState('')

  useEffect(() => () => captionRequest.current?.abort(), [])

  useEffect(() => {
    if (!cues.length || status !== 'live') return
    const update = () => setCaption(activeCue(cues, mediaTime() - delay / 1000))
    const timer = setInterval(update, 100)
    return () => clearInterval(timer)
  }, [cues, delay, status, mediaTime])

  async function addCaptions(file: File) {
    captionRequest.current?.abort()
    const ctrl = new AbortController()
    captionRequest.current = ctrl
    setMenu(undefined)
    setNotice('Reading subtitles…')
    try {
      const parsed = await readCaptions(file, ctrl.signal)
      if (ctrl.signal.aborted) return
      if (!parsed.length) throw new Error('empty')
      if (media?.captions.tracks.length && media.captions.selected !== -1) await live.select('captions', -1)
      if (ctrl.signal.aborted) return
      setCues(parsed)
      setDelay(0)
      setCaption('')
      setNotice('Subtitles loaded')
    } catch (error) {
      if (!ctrl.signal.aborted) setNotice(error instanceof Error && error.message === 'size'
        ? 'Choose a subtitle file under 5 MB.' : 'Could not read this subtitle file.')
    }
  }
  const stopped = status === 'stopped' || status === 'error'
  const visible = controls || live.paused || !!menu || status !== 'live' || live.suspended

  function wake() {
    setControls(true)
    clearTimeout(hide.current)
    hide.current = setTimeout(() => setControls(false), 3200)
  }

  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', changed)
    hide.current = setTimeout(() => setControls(false), 4200)
    return () => {
      clearTimeout(hide.current)
      document.removeEventListener('fullscreenchange', changed)
    }
  }, [])

  useEffect(() => {
    const surface = host.current
    if (!surface || !media) return
    const resize = () => {
      const width = surface.clientWidth
      const height = surface.clientHeight
      if (!width || !height || !media.width || !media.height) return
      const sourceAspect = media.width / media.height
      const screen = width / height
      const target = ratio === '16:9' ? 16 / 9 : ratio === '4:3' ? 4 / 3 : ratio === 'Stretch' ? screen : sourceAspect
      const fit = Math.min(width / sourceAspect, height)
      const scaled = ratio === 'Zoom' ? Math.max(width / target, height) : Math.min(width / target, height)
      surface.style.transform = 'scale(' + (scaled * target / (fit * sourceAspect)) + ',' + (scaled / fit) + ')'
    }
    const observer = new ResizeObserver(resize)
    observer.observe(surface)
    return () => {
      observer.disconnect()
      surface.style.transform = ''
    }
  }, [host, media, ratio])

  useEffect(() => {
    const surface = host.current
    if (!surface || !media) return
    const check = () => setPip(!!document.pictureInPictureEnabled &&
      !!(surface.querySelector('video') || surface.querySelector('canvas')?.captureStream))
    check()
    const observer = new MutationObserver(check)
    observer.observe(surface, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [media, host])

  const playing = status === 'live' || status === 'buffering'
  useEffect(() => {
    if (playing) return () => closePreview.current?.()
  }, [playing])

  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => setNotice(''), 3500)
    return () => clearTimeout(timeout)
  }, [notice])

  async function pictureInPicture() {
    if (document.pictureInPictureElement) return document.exitPictureInPicture()
    const video = host.current?.querySelector('video')
    if (video) return video.requestPictureInPicture()
    const canvas = host.current?.querySelector('canvas')
    if (!canvas) return
    const preview = document.createElement('video')
    const stream = canvas.captureStream(30)
    preview.srcObject = stream
    preview.muted = true
    const close = () => {
      stream.getTracks().forEach(track => track.stop())
      preview.srcObject = null
      preview.removeEventListener('leavepictureinpicture', close)
      closePreview.current = null
    }
    closePreview.current = close
    preview.addEventListener('leavepictureinpicture', close, { once: true })
    try {
      await preview.play()
      await preview.requestPictureInPicture()
    } catch (error) {
      close()
      throw error
    }
  }

  function toggleFullscreen() {
    const action = document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen?.()
    if (!action) setNotice('Fullscreen is unavailable on this device.')
    else action.catch(() => setNotice('Fullscreen is unavailable on this device.'))
  }

  function mute() {
    if (live.suspended) return void live.enableAudio()
    if (live.volume) lastVolume.current = live.volume
    live.setVolume(live.volume ? 0 : lastVolume.current)
  }

  function keyDown(event: KeyboardEvent) {
    wake()
    if (event.key === 'Escape') setMenu(undefined)
    if ((event.target as HTMLElement).matches('input,button') || event.ctrlKey || event.altKey || event.metaKey) return
    switch (event.key.toLowerCase()) {
      case 'f': toggleFullscreen(); break
      case 'm': mute(); break
      case 'arrowup': live.setVolume(live.volume + 0.05); break
      case 'arrowdown': live.setVolume(live.volume - 0.05); break
      case ' ': if (!event.repeat) { action() } break
      default: return
    }
    event.preventDefault()
  }

  function selected(kind: TrackKind) {
    const group = media?.[kind]
    return group?.tracks.find(t => t.id === group.selected)?.label || (kind === 'captions' ? 'Off' : 'Source')
  }

  const muted = live.volume === 0 || live.suspended
  const audioLabel = live.suspended ? 'Enable sound' : muted ? 'Unmute' : 'Mute'
  const options = menu && menu !== 'frame' && menu !== 'settings' && media ? media[menu] : undefined

  return (
    <div ref={root} role="region" aria-label={channelName + (recording ? ' player' : ' live player')} tabIndex={0}
      className={styles.player} data-visible={visible} onPointerMove={wake} onFocus={wake} onKeyDown={keyDown}>
      <div ref={host} className={styles.surface} />
      <input type="file" ref={captionFile} hidden accept=".srt,.vtt,.ass,.ssa,.sbv,.lrc,.dfxp,.xml,.ttml,.smi,.sami,.scc,.stl,.sub"
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void addCaptions(file)
        }} />
      {status === 'live' && !!cues.length && caption && <div className={styles.cue}><span>{caption}</span></div>}
      <div className={styles.touch} onDoubleClick={toggleFullscreen}
        onClick={() => { root.current?.focus(); setMenu(undefined); wake() }} />

      {status !== 'live' && (
        <div className={styles.state} role="status">
          {stopped ? <>
            {status === 'error' && <><CircleAlert size={26} /><p>{live.message}</p></>}
            <button onClick={live.restart}><Play size={16} fill="currentColor" />{status === 'error' ? 'Try again' : recording ? 'Replay' : 'Play live'}</button>
            {status === 'error' && onConvert && <button onClick={onConvert}>Convert clip on device</button>}
            {status === 'error' && (live.orderedAudio || live.convertAudio) && <button onClick={live.switchAudioMode}>
              {live.convertAudio ? 'Use original audio' : 'Convert audio to AAC'}
            </button>}
            {status === 'error' && <button onClick={onDevice}>Try browser player</button>}
          </> : <><span className={styles.spinner} />
            {status === 'buffering' ? 'Buffering' : status === 'reconnecting' ? 'Reconnecting' : 'Tuning in'}
            {status === 'reconnecting' && <button onClick={onDevice}>Try browser player</button>}</>}
        </div>
      )}
      {live.stats && <div className={styles.stats} aria-label="Playback statistics">{live.stats}</div>}
      <div className={styles.top}>
        <strong>{channelName}</strong>
        {media?.height ? <span>{media.height}p</span> : null}
        {onLive && <button className={styles.transcode} onClick={onLive}>Transcode live</button>}
      </div>
      {status === 'live' && live.suspended && !menu &&
        <button className={styles.sound} onClick={mute}><VolumeX size={16} /> Enable sound</button>}
      {status === 'live' && (notice || live.message) && <p role="status" className={styles.notice}>{notice || live.message}</p>}

      {media && menu && (
        <div className={styles.menu} role="group" aria-label={titles[menu]}>
          <header>
            {menu !== 'settings' && <button aria-label="Back to settings" onClick={() => setMenu('settings')}><ChevronLeft /></button>}
            <strong>{titles[menu]}</strong>
            <button aria-label="Close settings" onClick={() => setMenu(undefined)}><X /></button>
          </header>
          {menu === 'settings' && <>
            {(['audio', 'captions', 'quality', 'frame'] as const).map(kind => {
              if (kind !== 'frame' && !media[kind].tracks.length) return null
              const Icon = { audio: AudioLines, captions: Captions, quality: Monitor, frame: Expand }[kind]
              const fixed = kind === 'quality' && media.quality.tracks.length === 1
              return <button key={kind} disabled={fixed} onClick={() => setMenu(kind)}>
                <Icon />{titles[kind]}<span>{kind === 'frame' ? ratio : selected(kind)}</span>{!fixed && <ChevronRight />}
              </button>
            })}
            <button onClick={() => captionFile.current?.click()}><Captions />{cues.length ? 'Replace subtitle file' : 'Open subtitle file'}</button>
            {!!cues.length && <>
              <div className={styles.timing}>
                <button aria-label="Subtitles earlier" onClick={() => setDelay(d => d - 250)}>−</button>
                <button onClick={() => setDelay(0)}>Delay {delay} ms</button>
                <button aria-label="Subtitles later" onClick={() => setDelay(d => d + 250)}>+</button>
              </div>
              <button onClick={() => setCues([])}>Remove external subtitles</button>
            </>}
            <button onClick={() => { setMenu(undefined); live.switchDecoder() }}>
              <Monitor />Video decoder<span>{live.usingSoftware ? 'Software' : 'Auto'}</span><ChevronRight />
            </button>
            {live.orderedAudio && <button onClick={() => { setMenu(undefined); live.switchAudioMode() }}>
              <AudioLines />{live.convertAudio ? 'Use original audio' : 'Convert audio to AAC'}
            </button>}
            {onLive && <button onClick={onLive}><Monitor />Transcode live</button>}
            {onConvert && <button onClick={onConvert}><RotateCw />Convert clip on device</button>}
            <button onClick={() => { setMenu(undefined); live.restart() }}><RotateCw />Reload stream</button>
            <footer>{[media.video, media.width && media.width + ' × ' + media.height, selected('audio')].filter(Boolean).join(' · ')}</footer>
          </>}
          {menu === 'frame' && ratios.map(r => <button key={r} aria-pressed={r === ratio}
            onClick={() => { setRatio(r); setMenu(undefined) }}>{r}{ratio === r && <Check />}</button>)}
          {options && menu !== 'frame' && menu !== 'settings' &&
            [...(menu === 'captions' ? [{ id: -1, label: 'Off' }] : []), ...options.tracks].map(track =>
              <button key={track.id} disabled={live.switching} aria-pressed={options.selected === track.id}
                onClick={() => {
                  if (menu === 'captions') setCues([])
                  void live.select(menu, track.id)
                  setMenu(undefined)
                }}>
                {track.label}{options.selected === track.id && <Check />}
              </button>)}
        </div>
      )}

      <div className={styles.bar}>
        <button title={recording ? (stopped || live.paused ? 'Play' : 'Pause') : stopped ? 'Play live' : 'Stop playback'} onClick={() => { setMenu(undefined); action() }}>
          {stopped || live.paused ? <Play fill="currentColor" /> : recording ? <Pause fill="currentColor" /> : <Square size={16} fill="currentColor" />}</button>
        <button title={audioLabel} onClick={mute}>{muted ? <VolumeX /> : <Volume2 />}</button>
        <input aria-label="Volume" type="range" min="0" max="1" step="0.01" value={muted ? 0 : live.volume}
          onChange={e => { if (live.suspended) void live.enableAudio(); live.setVolume(Number(e.target.value)) }} />
        {recording && live.duration > 0 && (
          <input type="range" aria-label="Seek" min={0} max={live.duration} step={1} value={Math.min(live.position, live.duration)}
            style={{ flex: 1, minWidth: 40, margin: '0 12px' }} onChange={event => live.seek(Number(event.target.value))} />
        )}
        {!recording && status === 'live' && <button className={styles.live} title="Jump to live edge" onClick={live.restart}><Radio /> LIVE</button>}
        {(!recording || !live.duration) && <div className={styles.spacer} />}
        {media && media.audio.tracks.length > 1 && <button title="Audio tracks" aria-expanded={menu === 'audio'}
          onClick={() => setMenu(menu === 'audio' ? undefined : 'audio')}><AudioLines /></button>}
        {!!media?.captions.tracks.length && <button title="Captions" aria-expanded={menu === 'captions'}
          onClick={() => setMenu(menu === 'captions' ? undefined : 'captions')}><Captions /></button>}
        {media && <button title="Playback settings" aria-expanded={!!menu}
          onClick={() => setMenu(menu ? undefined : 'settings')}><Settings2 /></button>}
        {media && pip && <button title="Picture in picture" onClick={() => void pictureInPicture().catch(() => setNotice('Picture in picture is unavailable.'))}><PictureInPicture2 /></button>}
        <button title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFullscreen}>{fullscreen ? <Minimize /> : <Maximize />}</button>
      </div>
    </div>
  )
}
