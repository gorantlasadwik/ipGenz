'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, Clapperboard, Film, Mic, MicOff, MonitorUp, SkipForward, Square, Volume2, X } from 'lucide-react'
import type { Party, Participant, PartyView } from '@/lib/party'
import { cameraConstraints, voiceConstraints } from '@/lib/partyQuality'

function LiveTrack({ video, sound, title, large = false }: {
  video?: MediaStreamTrack; sound?: MediaStreamTrack; title: string; large?: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    const el = ref.current!
    const stream = new MediaStream()
    if (video) stream.addTrack(video)
    if (sound) stream.addTrack(sound)
    if (!stream.getTracks().length) return
    el.srcObject = stream
    const play = () => {
      void el.play().then(() => setBlocked(false)).catch(() => {
        if (el.srcObject === stream && sound) setBlocked(true)
      })
    }
    play()
    video?.addEventListener('unmute', play)
    sound?.addEventListener('unmute', play)
    return () => {
      video?.removeEventListener('unmute', play)
      sound?.removeEventListener('unmute', play)
      el.srcObject = null
    }
  }, [video, sound])
  return <>
    <video aria-label={title} muted={!sound} autoPlay playsInline controls={large} hidden={!video} ref={ref}/>
    {sound && blocked && <button className="party-unmute" onClick={() => {
      void ref.current?.play().then(() => setBlocked(false)).catch(() => setBlocked(true))
    }}><Volume2 size={15}/> Enable sound</button>}
  </>
}

function Tile({ member, me, remove }: { member: Participant; me?: boolean; remove?: () => void }) {
  const { tracks, stats } = member
  return <article className="party-tile">
    <div className="party-face">
      {!tracks.camera && <span>{Array.from(member.name)[0]?.toUpperCase()}</span>}
      <LiveTrack title={member.name} video={tracks.camera} sound={me ? undefined : tracks.mic}/>
      {remove && <button title={'Remove ' + member.name} aria-label={'Remove ' + member.name} onClick={remove}><X size={16}/></button>}
    </div>
    <strong>{tracks.mic ? <Mic size={15}/> : <MicOff size={15}/>} {member.name} {me ? '· You' : member.id === 'host' ? '· Host' : ''}</strong>
    {!member.connected && <small>Connecting…</small>}
    {stats && <small>In · {stats.loss.toFixed(1)}% lost · {stats.jitter} ms jitter</small>}
    {member.cameraKbps && <small>Camera out · ≤{member.cameraKbps} kb/s</small>}
  </article>
}

type Item = { label: string; source: string | File }
type Capturable = HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream }

function QueueVideo({ item, room, next }: { item: Item; room: Party; next: () => void }) {
  const player = useRef<HTMLVideoElement>(null)
  const [warning, setWarning] = useState('')
  useEffect(() => {
    const el = player.current! as Capturable
    let capture: MediaStream | undefined
    const url = typeof item.source === 'string' ? item.source : URL.createObjectURL(item.source)
    function send() {
      const screen = capture?.getVideoTracks()[0]
      const sound = capture?.getAudioTracks()[0]
      if (screen) room.publish({ screen, sound })
      else setWarning('This file has no readable video track. Try a different video or share another tab.')
    }
    const playing = () => {
      room.setQueue(true)
      if (capture?.active) return
      try {
        capture = (el.captureStream || el.mozCaptureStream)?.call(el)
        if (!capture) throw new Error()
        capture.addEventListener('addtrack', send)
        send()
      } catch { setWarning('Your browser can play this file locally but cannot share the video. Use Share tab instead.') }
    }
    el.addEventListener('playing', playing)
    el.src = url
    void el.play().catch(() => { /* Use native play if autoplay is restricted. */ })
    return () => {
      el.removeEventListener('playing', playing)
      capture?.removeEventListener('addtrack', send)
      if (capture) room.publish({ screen: undefined, sound: undefined })
      capture?.getTracks().forEach(track => track.stop())
      el.pause()
      el.removeAttribute('src')
      el.load()
      if (typeof item.source !== 'string') URL.revokeObjectURL(url)
    }
  }, [room, item])
  return <>
    <video ref={player} controls playsInline aria-label="Shared episode" onEnded={next}
      onError={() => setWarning('This video could not play here. Try a compatible file or share a playing tab.')}/>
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
        const stream = await navigator.mediaDevices.getUserMedia(key === 'mic'
          ? { audio: voiceConstraints, video: false } : { video: cameraConstraints, audio: false })
        room.publish({ [key]: stream.getTracks()[0] })
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') warn('Sharing cancelled or permission denied. You can stay in the room.')
      else warn('Could not start this device. Check availability and permissions, then try again.')
    } finally { wait('') }
  }

  function queue(list: Item[]) {
    if (!list.length) return
    warn('')
    select(0)
    room.setQueue(true)
    load(list)
  }

  const me = { id: room.self, name: room.name, connected: true, tracks: local }
  return <section className="party-studio">
    <div className="party-row party-tools">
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
    {warning && <p role="alert">{warning}</p>}
    <div className="party-body">
      <div>
        <div className="party-stage">
          {items.length > 0 ? <QueueVideo key={index} item={items[index]} room={room} next={() => {
            if (auto && index + 1 < items.length) select(index + 1)
            else room.setQueue(false)
          }}/> : local.screen ? <div className="party-empty">
            <MonitorUp/><h2>Sharing {local.sound ? 'video and audio' : 'video'}</h2>
            <p>Everyone in this room can see the selected surface. Control playback in its original tab.</p>
          </div> : active && !active.tracks.screen ?
            <div className="party-empty" role="status"><Clapperboard/><h2>Loading the next video…</h2></div> : active ? <LiveTrack title={active.name + '’s shared video'} large video={active.tracks.screen} sound={active.tracks.sound}/> :
            <div className="party-empty"><Clapperboard/>
              <h2>Choose what to watch</h2>
              <p>Open a movie or series in <a href="/home" target="_blank" rel="noopener noreferrer">another ipGenz tab</a>. Choose Share tab or screen and include tab audio. Use headphones to prevent echo.</p>
              <p>Or select videos you can share from your device. The presenter controls play, pause and the next episode.</p>
              <button disabled={!!busy} onClick={() => queue(samples)}>Try a three-clip queue</button>
            </div>}
        </div>
        {!!items.length && <div className="party-queue">
          <div className="party-row">
            <strong>Up next · {index + 1} / {items.length}</strong>
            <label><input type="checkbox" checked={auto} onChange={e => autoplay(e.target.checked)}/> Autoplay</label>
            <button disabled={index + 1 >= items.length} onClick={() => { room.setQueue(true); select(index + 1) }}>Next <SkipForward size={15}/></button>
          </div>
          {items.map((item,n) => <button key={n} aria-pressed={n === index} onClick={() => { room.setQueue(true); select(n) }}>{n+1}. {item.label}</button>)}
        </div>}
        {!sharing && presenting.length > 0 && <div className="party-row">
          {presenting.map(person => <button key={person.id} aria-pressed={active.id === person.id}
            onClick={() => setChosen(person.id)}>Watching {person.name}</button>)}
        </div>}
        <p className="network-note">Camera starts at low resolution, up to 12 fps. Each connection adapts to loss and jitter. Use headphones for shared audio. Only share media you’re allowed to show.</p>
      </div>
      <aside className="party-people">
        <Tile me member={me}/>
        {members.map(m => <Tile key={m.id} member={m} remove={room.hosting ? () => room.drop(m.id) : undefined}/>)}
      </aside>
    </div>
  </section>
}
