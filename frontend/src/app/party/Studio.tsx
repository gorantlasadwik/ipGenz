'use client'

import { useEffect, useRef, useState } from 'react'
import { Library, Camera, CameraOff, Clapperboard, Film, Mic, MicOff, MonitorUp, SkipForward, Square, Volume2, X } from 'lucide-react'
import type { Party, Participant, PartyView } from '@/lib/party'
import { bindLiveVideo, type PlaybackPrompt } from '@/lib/partyPlayback'
import { openCamera, voiceConstraints } from '@/lib/partyQuality'

import { PartyLibrary } from './PartyLibrary'
import { DirectPlayer } from './DirectPlayer'
import { demoTitles } from '@/lib/demo'
import { queueForSource, type PartyItem as Item } from '@/lib/partyLibrary'
import { capturePresentation } from '@/lib/partySource'

function LiveTrack({ video, sound, title, large = false, preview = false, revision = 0 }: {
  video?: MediaStreamTrack; sound?: MediaStreamTrack; title: string; large?: boolean; preview?: boolean; revision?: number
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [prompt, show] = useState<PlaybackPrompt>('')
  const [retry, restart] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || (!video && !sound)) return
    const stream = new MediaStream([...(video ? [video] : []), ...(sound ? [sound] : [])])
    return bindLiveVideo(el, stream, preview, show)
  }, [video, sound, preview, revision, retry])
  if (!video && !sound) return null
  return <>
    <video aria-label={title} muted={!sound} autoPlay playsInline controls={large} hidden={!video} ref={ref}/>
    {prompt && <button className="party-unmute" onClick={() => {
      const el = ref.current
      if (!el) return
      if (preview && !el.videoWidth) { restart(n => n + 1); return }
      el.muted = !sound
      void el.play().then(() => show('')).catch(() => show(prompt))
    }}><Volume2 size={15}/> {prompt}</button>}
  </>
}

function Tile({ member, me, remove }: { member: Participant; me?: boolean; remove?: () => void }) {
  const { tracks, stats } = member
  return <article className="party-tile" data-self={me}>
    <div className="party-face">
      {!tracks.camera && <span>{Array.from(member.name)[0]?.toUpperCase()}</span>}
      <LiveTrack preview={me} revision={member.revision} title={member.name} video={tracks.camera} sound={me ? undefined : tracks.mic}/>
      {remove && <button title={'Remove ' + member.name} aria-label={'Remove ' + member.name} onClick={remove}><X size={16}/></button>}
    </div>
    <strong>{tracks.mic ? <Mic size={15}/> : <MicOff size={15}/>} {member.name} {me ? '· You' : member.id === 'host' ? '· Host' : ''}</strong>
    {!member.connected && <small>Waiting for confirmation…</small>}
    {member.reconnecting && <small>Reconnecting…</small>}
    {stats && <small>In · {stats.loss.toFixed(1)}% lost · {stats.jitter} ms jitter</small>}
    {member.cameraKbps && <small>Camera out · ≤{member.cameraKbps} kb/s</small>}
  </article>
}

function QueueVideo({ item, room, next }: { item: Item; room: Party; next: () => void }) {
  const player = useRef<HTMLVideoElement>(null)
  const [warning, setWarning] = useState('')
  const [audio, setAudio] = useState<AudioContext>()
  const [starting, setStarting] = useState(true)
  useEffect(() => {
    if (typeof item.source === 'string') return
    const el = player.current!
    const active = new AbortController()
    const stop = active.signal
    let capture: MediaStream | undefined
    const fail = (reason: string) => {
      if (stop.aborted) return
      room.setQueue(false)
      if (capture) room.publish({screen:undefined, sound:undefined})
      setStarting(false)
      setWarning(reason)
    }
    function send() {
      if (stop.aborted) return
      const screen = capture?.getVideoTracks().find(t => t.readyState === 'live')
      const sound = capture?.getAudioTracks().find(t => t.readyState === 'live')
      if (screen) {
        room.publish({ screen, sound })
        setWarning('')
      } else fail('This browser could not share the picture. Choose another source or share a player tab.')
    }
    const playing = () => {
      setStarting(false)
      room.setQueue(true)
      if (capture?.getVideoTracks().some(t => t.readyState === 'live')) return
      try {
        capture?.removeEventListener('addtrack',send)
        capture = capturePresentation(el,stop,setAudio)
        capture.addEventListener('addtrack',send)
        send()
      } catch { fail('The browser could not share this source. Try another source or share a playing tab.') }
    }
    const error = () => fail('Could not play this source. Choose another format or source that allows browser playback.')
    el.addEventListener('playing',playing)
    el.addEventListener('error',error)
    const url = URL.createObjectURL(item.source)
    el.src = url
    return () => {
      el.removeEventListener('playing',playing)
      el.removeEventListener('error',error)
      capture?.removeEventListener('addtrack',send)
      if (capture) room.publish({screen:undefined,sound:undefined})
      capture?.getTracks().forEach(track => track.stop())
      active.abort()
      URL.revokeObjectURL(url)
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
  }, [room, item])
  return <>
    <video ref={player} controls autoPlay playsInline crossOrigin="anonymous" aria-label="Shared episode" onEnded={next}/>
    {starting && <button className="party-start" onClick={() => void player.current?.play().catch(() => {})}>Start playback</button>}
    {audio && <button className="party-unmute" onClick={() => void audio.resume().then(() => setAudio(undefined)).catch(() => {
      setWarning('Could not start audio. Check the site’s sound permission.')
    })}>Enable shared sound</button>}
    {warning && <p role="alert">{warning}</p>}
  </>
}

export function Studio({ room, view }: { room: Party; view: PartyView }) {
  const { local, members, watch } = view
  const [copy,setCopy] = useState<{id:string;item:Item}>()
  const [busy, wait] = useState('')
  const [warning, warn] = useState('')
  const [items, load] = useState<Item[]>([])
  const [index, select] = useState(0)
  const [auto, autoplay] = useState(true)
  const [chosen, setChosen] = useState('')
  const [library, browse] = useState(false)
  const [generation, renew] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const presenting = members.filter(m => m.tracks.screen || m.hasQueue)
  const active = presenting.find(m => m.id === chosen) || presenting[0]
  const sharing = !!local.screen || !!items.length && !items[index].media

  async function toggle(key: 'mic' | 'camera' | 'screen') {
    warn('')
    if (key === 'screen' && sharing) {
      room.setQueue(false)
      load([])
      room.publish({ screen: undefined, sound: undefined })
      return
    }
    if (local[key]) {
      room.publish({ [key]: undefined })
      return
    }
    wait(key)
    try {
      if (key === 'screen') {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          warn('Screen sharing is unavailable in this browser. You can still watch another person’s stream.')
          return
        }
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 24 } },
          audio: true,
        })
        const screen = stream.getVideoTracks()[0]
        const sound = stream.getAudioTracks()[0]
        room.publish({ screen, sound })
        if (!sound) warn('Sharing video only. To include sound, select a browser tab and enable tab audio in the picker.')
      } else {
        if (!navigator.mediaDevices?.getUserMedia) {
          warn('Open the HTTPS room in your device’s browser to enable the camera or microphone.')
          return
        }
        if (key === 'camera') room.publish({camera:await openCamera(navigator.mediaDevices)})
        else {
          const audio = await navigator.mediaDevices.getUserMedia({audio:voiceConstraints,video:false})
          room.publish({mic:audio.getAudioTracks()[0]})
        }
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') warn('Sharing cancelled or permission denied. You can stay in the room.')
      else if (key === 'camera' && e instanceof Error && e.name === 'NotReadableError') warn('Your camera is busy. Close other apps using it, then try again.')
      else if (key === 'camera' && e instanceof Error && e.name === 'NotFoundError') warn('No camera was found on this device.')
      else warn('Could not start this device. Check availability and permissions, then try again.')
    } finally { wait('') }
  }

  function stop() {
    if (room.hosting) room.present()
    room.setQueue(false)
    load([])
    if (local.screen || local.sound) room.publish({screen:undefined,sound:undefined})
  }

  function start(list:Item[], n:number) {
    const item = list[n]
    if (!item) return
    warn('')
    browse(false)
    if (item.media) {
      if (!room.hosting) {
        if (!watch || item.media.kind !== watch.media.kind || item.media.episode !== watch.media.episode ||
            item.media.season !== watch.media.season) {
          warn('Choose the same type of stream and episode as the host.')
          return
        }
        setCopy({id:watch.id,item})
        return
      }
      try { room.present(item.media) } catch { warn('Unable to start this title. Choose a different source.'); return }
    } else if (typeof item.source === 'string' || room.currentWatch) return
    if (local.screen || local.sound) room.publish({screen:undefined,sound:undefined})
    room.setQueue(!item.media)
    renew(g => g+1)
    select(n)
    load(list)
  }

  function next() {
    if (auto && index+1 < items.length) start(items,index+1)
    else stop()
  }

  const me = { id: room.self, name: room.name, connected: true, tracks: local }
  return <section className="party-studio">
    {library && <PartyLibrary close={() => browse(false)} start={list => start(list,0)}/>}
    {warning && <p role="alert">{warning}</p>}
    {watch ? <DirectPlayer key={watch.id} room={room} watch={watch}
      local={room.hosting ? items[index] : copy?.id === watch.id ? copy.item : undefined}
      choose={() => browse(true)} end={next} stop={stop}/> :
      <div className="party-stage">
        {items[index]?.source instanceof File ? <QueueVideo key={generation + '-' + index} item={items[index]} room={room} next={next}/> :
          local.screen ? <div className="party-empty">
            <MonitorUp/><h2>Sharing {local.sound ? 'video and audio' : 'video'}</h2>
            <p>Everyone can see the selected surface. Control playback in its original tab.</p>
          </div> : active && !active.tracks.screen ?
            <div className="party-empty" role="status"><Clapperboard/><h2>Loading the next video…</h2></div> :
          active ? <LiveTrack title={active.name + '’s shared video'} large revision={active.revision} video={active.tracks.screen} sound={active.tracks.sound}/> :
          <div className="party-empty"><Clapperboard/>
            <h2>{room.hosting ? 'Choose what to watch' : 'Waiting for the host to choose a stream'}</h2>
            <p>Each device plays directly from its own source. Choose your own audio and subtitles while the host controls playback.</p>
            {room.hosting && <div className="party-row">
              <button className="party-primary" disabled={!!busy} onClick={() => browse(true)}><Library size={18}/> Choose from my library</button>
              <button disabled={!!busy} onClick={() => start([
                ...queueForSource('movies',demoTitles('movies')[0]), ...queueForSource('series',demoTitles('series')[0]),
              ],0)}>Try a three-clip queue</button>
            </div>}
          </div>}
      </div>}
    <div className="party-row party-tools">
      <button disabled={!!busy && !local.mic} aria-pressed={!!local.mic} onClick={() => toggle('mic')}>
        {local.mic ? <Mic/> : <MicOff/>} Mic {local.mic ? 'on' : 'off'}</button>
      <button disabled={!!busy && !local.camera} aria-pressed={!!local.camera} onClick={() => toggle('camera')}>
        {local.camera ? <Camera/> : <CameraOff/>} Camera {local.camera ? 'on' : 'off'}</button>
      {room.hosting && (watch || sharing || active) &&
        <button disabled={!!busy} onClick={() => browse(true)}><Library/> Choose from my library</button>}
      {room.hosting && watch && <button onClick={stop}><Square/> Stop playback</button>}
      {(!watch || sharing) && <button disabled={!!busy && !sharing} aria-pressed={sharing} onClick={() => toggle('screen')}>
        {sharing ? <Square/> : <MonitorUp/>}{sharing ? 'Stop sharing' : 'Share tab or screen'}</button>}
      {!watch && !sharing && <button disabled={!!busy} onClick={() => input.current?.click()}><Film/> Share videos</button>}
      <input ref={input} type="file" accept="video/*" multiple hidden onChange={e => {
        const files = Array.from(e.currentTarget.files || []).sort((a,b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        start(files.map(file => ({ label: file.name, source: file })),0)
        e.currentTarget.value = ''
      }}/>
      {items.length > 1 && <>
        <label><input type="checkbox" checked={auto} onChange={e => autoplay(e.target.checked)}/> Autoplay</label>
        <button disabled={index + 1 >= items.length} onClick={() => start(items,index+1)}>Next <SkipForward/></button>
      </>}
      {!watch && !sharing && presenting.map(person => <button key={person.id} aria-pressed={active.id === person.id}
        onClick={() => setChosen(person.id)}>Watching {person.name}</button>)}
      {!watch && !sharing && active?.tracks.screen && <button onClick={() => room.catchUp(active.id)}>Catch up to live</button>}
    </div>
    <aside className="party-people" aria-label="Participants">
      <Tile me member={me}/>
      {members.map(m => <Tile key={m.id} member={m} remove={room.hosting ? () => room.drop(m.id) : undefined}/>)}
    </aside>
    {items.length > 1 && <details className="party-queue">
      <summary>Queue · {index+1} of {items.length} · {items[index].label}</summary>
      {items.map((item,n) => <button key={n} aria-pressed={n === index} onClick={() => start(items,n)}>{n+1}. {item.label}</button>)}
    </details>}
    <p className="network-note">Use headphones to avoid echo. Share only media you’re allowed to show.</p>
  </section>
}
