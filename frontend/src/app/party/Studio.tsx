'use client'

import { useEffect, useRef, useState } from 'react'
import { Library, Camera, CameraOff, Clapperboard, Film, Mic, MicOff, MonitorUp, SkipForward, Square, Volume2, X } from 'lucide-react'
import type { Party, Participant, PartyView } from '@/lib/party'
import { bindLiveVideo, type PlaybackPrompt } from '@/lib/partyPlayback'
import { openCamera, voiceConstraints } from '@/lib/partyQuality'

import { PartyLibrary } from './PartyLibrary'
import type { PartyItem as Item } from '@/lib/partyLibrary'
import { capturePresentation, openPartySource } from '@/lib/partySource'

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
  return <article className="party-tile">
    <div className="party-face">
      {!tracks.camera && <span>{Array.from(member.name)[0]?.toUpperCase()}</span>}
      <LiveTrack revision={member.revision} title={member.name} video={tracks.camera} sound={me ? undefined : tracks.mic}/>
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
    void openPartySource(el,item,stop,fail).catch(error)
    return () => {
      el.removeEventListener('playing',playing)
      el.removeEventListener('error',error)
      capture?.removeEventListener('addtrack',send)
      if (capture) room.publish({screen:undefined,sound:undefined})
      capture?.getTracks().forEach(track => track.stop())
      active.abort()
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

const samples: Item[] = [
  { label: 'Afterglow', source: '/demo/afterglow.mp4' },
  { label: 'Tide', source: '/demo/tide.mp4' },
  { label: 'Twilight', source: '/demo/twilight.mp4' },
]

export function Studio({ room, view }: { room: Party; view: PartyView }) {
  const { local, members } = view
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
  const sharing = !!local.screen || !!items.length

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

  function queue(list: Item[]) {
    if (!list.length) return
    warn('')
    browse(false)
    if (local.screen || local.sound) room.publish({screen:undefined,sound:undefined})
    renew(n => n+1)
    select(0)
    room.setQueue(true)
    load(list)
  }

  const me = { id: room.self, name: room.name, connected: true, tracks: local }
  return <section className="party-studio">
    {library && <PartyLibrary close={() => browse(false)} start={queue}/>}
    <div className="party-controls">
    <div className="party-row party-tools">
      <button className="party-primary party-library" disabled={!!busy} onClick={() => browse(true)}><Library/> Choose from my library</button>
      <button disabled={!!busy && !local.mic} aria-pressed={!!local.mic} onClick={() => toggle('mic')}>
        {local.mic ? <Mic/> : <MicOff/>} Mic {local.mic ? 'on' : 'off'}</button>
      <button disabled={!!busy && !local.camera} aria-pressed={!!local.camera} onClick={() => toggle('camera')}>
        {local.camera ? <Camera/> : <CameraOff/>} Camera {local.camera ? 'on' : 'off'}</button>
      <button disabled={!!busy && !sharing} aria-pressed={sharing} onClick={() => toggle('screen')}>
        {sharing ? <Square/> : <MonitorUp/>}{sharing ? 'Stop sharing' : 'Share tab or screen'}</button>
      <button disabled={!!busy || sharing} onClick={() => input.current?.click()}><Film/> Share videos</button>
      <input ref={input} type="file" accept="video/*" multiple hidden onChange={e => {
        const files = Array.from(e.currentTarget.files || []).sort((a,b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        queue(files.map(file => ({ label: file.name, source: file })))
        e.currentTarget.value = ''
      }}/>
    </div>
    {local.camera && <div className="party-face party-self">
      <LiveTrack preview title="Your camera preview" video={local.camera}/>
      <small>You</small>
    </div>}
    </div>
    {warning && <p role="alert">{warning}</p>}
    <div className="party-body">
      <div>
        <div className="party-stage">
          {items.length > 0 ? <QueueVideo key={generation + '-' + index} item={items[index]} room={room} next={() => {
            if (auto && index + 1 < items.length) select(index + 1)
            else room.setQueue(false)
          }}/> : local.screen ? <div className="party-empty">
            <MonitorUp/><h2>Sharing {local.sound ? 'video and audio' : 'video'}</h2>
            <p>Everyone in this room can see the selected surface. Control playback in its original tab.</p>
          </div> : active && !active.tracks.screen ?
            <div className="party-empty" role="status"><Clapperboard/><h2>Loading the next video…</h2></div> : active ? <LiveTrack title={active.name + '’s shared video'} large revision={active.revision} video={active.tracks.screen} sound={active.tracks.sound}/> :
            <div className="party-empty"><Clapperboard/>
              <h2>Choose what to watch</h2>
              <p>Choose a live channel, movie or episode from your library. Everyone in the room will see and hear the same stream.</p>
              <p>You can also share a tab or queue videos from your device.</p>
              <button disabled={!!busy} onClick={() => queue(samples)}>Try a three-clip queue</button>
            </div>}
        </div>
        {!!items.length && <div className="party-queue">
          <div className="party-row">
            <strong>{items[index].live ? 'Live' : 'Playing'} · {items[index].label}</strong>
            {items.length > 1 && <label><input type="checkbox" checked={auto} onChange={e => autoplay(e.target.checked)}/> Autoplay</label>}
            {items.length > 1 && <button disabled={index + 1 >= items.length} onClick={() => { room.setQueue(true); select(index + 1) }}>Next <SkipForward size={15}/></button>}
          </div>
          {items.length > 1 && items.map((item,n) => <button key={n} aria-pressed={n === index} onClick={() => { room.setQueue(true); select(n) }}>{n+1}. {item.label}</button>)}
        </div>}
        {!sharing && presenting.length > 0 && <div className="party-row">
          {presenting.map(person => <button key={person.id} aria-pressed={active.id === person.id}
            onClick={() => setChosen(person.id)}>Watching {person.name}</button>)}
          {active?.tracks.screen && <button onClick={() => room.catchUp(active.id)}>Catch up to live</button>}
        </div>}
        <p className="network-note">Camera sharing targets 12 fps or less. Each connection adapts to loss and jitter. Use headphones for shared audio. Only share media you’re allowed to show.</p>
      </div>
      <aside className="party-people">
        {!local.camera && <Tile me member={me}/>}
        {members.map(m => <Tile key={m.id} member={m} remove={room.hosting ? () => room.drop(m.id) : undefined}/>)}
      </aside>
    </div>
  </section>
}
