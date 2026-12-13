'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RefreshCw, Radio } from 'lucide-react'
import { VodPlayer } from '@/components/VodPlayer'
import { LiveEngine } from '@/components/LiveEngine/LiveEngine'
import type { Party } from '@/lib/party'
import { resolveSelection, roomUrl, type PartyItem } from '@/lib/partyLibrary'
import { followRoom, selectTrack, type Tracks } from '@/lib/partySync'
import type { RoomControls, Watch } from '@/lib/partyTimeline'

type Props = {
  room:Party; watch:Watch; local?:PartyItem
  choose:()=>void; end:()=>void; stop:()=>void
}

export function DirectPlayer({room,watch,local,choose,end,stop}:Props) {
  // Studio keys this component by the host's selection, never its clock revision.
  const [media] = useState(watch.media)
  const [ready,setReady] = useState<{item:PartyItem; url:string}>()
  const [error,warn] = useState('')
  const [retry,reload] = useState(0)
  const [advanced,switchPlayer] = useState(false)
  const [status,report] = useState('Opening source')
  const [attempt,reopen] = useState(0)
  const [tracks,options] = useState<Tracks>()
  const stage = useRef<HTMLDivElement>(null)
  const sync = useRef<ReturnType<typeof followRoom> | undefined>(undefined)
  const next = useRef(end)
  useEffect(() => { next.current = end },[end])
  const id = watch.id
  const host = room.hosting
  const port = useMemo<RoomControls>(() => {
    const controls:RoomControls = {
      host,
      attachDecoder(decoder) { controls.decoder = decoder },
      attachHls(hls) { controls.hls = hls },
      paused:() => !!room.currentWatch?.paused,
      toggle() {
        if (!host) return sync.current?.catchUp()
        const seconds = controls.decoder?.elapsed() ?? stage.current?.querySelector('video')?.currentTime
        room.command(id,controls.paused() ? {type:'play'} : {type:'pause',seconds,point:sync.current?.freeze()})
        sync.current?.follow()
      },
      seek(seconds) { if (host) room.command(id,{type:'seek',seconds}) },
      speed(rate) { if (host) room.command(id,{type:'speed',rate}) },
      ended() { if (host && room.currentWatch?.id === id) next.current() },
    }
    return controls
  },[room,id,host])

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    async function open() {
      const item = local || await resolveSelection(media,signal)
      if (signal.aborted) return
      const url = await roomUrl(item,signal)
      if (signal.aborted) return
      if (!url) { setReady(undefined); warn('This source needs a browser-readable HTTPS stream. Choose another copy.') }
      else { warn(''); setReady({item,url}) }
    }
    void open().catch(() => {
      if (!signal.aborted) setReady(undefined)
      if (!signal.aborted) warn('No matching source on this device. Sign in to your playlist or choose your own copy of this title.')
    })
    return () => controller.abort()
  },[local,media,retry])

  // A failed connection or browser decoder belongs to this viewer alone.
  // Retry a fresh player twice, keeping the original room clock and title.
  useEffect(() => {
    if (status !== 'Playback unavailable' || attempt >= 2 || !ready) return
    const timer = setTimeout(() => reopen(n => n+1), 1500 * (attempt+1))
    return () => clearTimeout(timer)
  },[status,attempt,ready])

  useEffect(() => {
    if (!ready || !stage.current) return
    const follower = followRoom(stage.current,room,id,port,report,options)
    sync.current = follower
    return () => { follower.destroy(); sync.current = undefined }
  },[ready,room,id,port,advanced,attempt])
  useEffect(() => { sync.current?.follow() },[watch.revision])

  const label = media.title + (media.kind === 'series' ? ' · S'+media.season+' E'+media.episode : '')
  return <>
    {ready ? <div className="room-screen" key={attempt} ref={stage}>
      {media.kind === 'live' || advanced
        ? <LiveEngine party={port} source={ready.url} channelName={ready.item.label}
            recording={media.kind !== 'live' || !!media.sample} preferBrowserHls/>
        : <VodPlayer party={port} src={ready.url} rawUrl={ready.url} contentId={ready.item.localId || 'local-party'}
            contentType={media.kind === 'series' ? 'EPISODE' : 'MOVIE'} title={ready.item.label} onClose={stop}/>}
    </div> : <div className="party-stage">
      <div className="party-empty"><Radio/><h2>{label}</h2>
        {error ? <>
          <p role="alert">{error}</p>
          <button onClick={() => { warn(''); reload(n=>n+1) }}>Retry</button>
        </> : <p role="status">Opening the stream on this device…</p>}
      </div>
    </div>}
    <div className="party-row room-playback">
      <div><strong>{label}</strong><small role="status">{error ? 'Source unavailable' : status} · {watch.rate}×</small></div>
      {host && <button className="party-primary" onClick={port.toggle}>
        {watch.paused ? <><Play size={16}/> Resume for everyone</> : <><Pause size={16}/> Pause for everyone</>}
      </button>}
      {ready && status === 'Playback unavailable' && <button onClick={() => reopen(n=>n+1)}>Reload on this device</button>}
      {ready && <button disabled={watch.paused} onClick={() => sync.current?.catchUp()}>
        <RefreshCw size={15}/>{status === 'Start on this device' ? status : 'Sync now'}
      </button>}
      {!host && <button onClick={choose}>Choose my copy</button>}
      {ready && media.kind !== 'live' && <button onClick={() => switchPlayer(!advanced)}>
        {advanced ? 'Standard player' : 'Advanced player'}
      </button>}
      {tracks && tracks.audio.length > 1 && <label>Audio
        <select value={tracks.audioIndex} onChange={e => selectTrack(port,'audio',Number(e.target.value))}>
          {tracks.audio.map((name,i)=><option key={i} value={i}>{name}</option>)}
        </select></label>}
      {tracks && tracks.captions.length > 0 && <label>Subtitles
        <select value={tracks.captionIndex} onChange={e => selectTrack(port,'captions',Number(e.target.value))}>
          <option value={-1}>Off</option>
          {tracks.captions.map((name,i)=><option key={i} value={i}>{name}</option>)}
        </select></label>}
      {tracks && tracks.levels.length > 1 && <label>Quality
        <select value={tracks.levelIndex} onChange={e => selectTrack(port,'quality',Number(e.target.value))}>
          <option value={-1}>Auto</option>
          {tracks.levels.map((name,i)=><option key={i} value={i}>{name}</option>)}
        </select></label>}
    </div>
  </>
}
