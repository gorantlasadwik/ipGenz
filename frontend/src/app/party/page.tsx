'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Copy, Link2, LockKeyhole, MonitorPlay, PhoneOff, UsersRound } from 'lucide-react'
import { Party, type PartyView } from '@/lib/party'
import { cleanName, maxGuests } from '@/lib/partySignal'
import { HostLobby, joinRoom, roomCode, type Inbox } from '@/lib/partyLobby'
import { Studio } from './Studio'
import './party.css'

const initial: PartyView = { members: [], local: {}, notice: '', ended: false }
const empty: Inbox = { waiting: [], problem: '', admitting: '', code: '' }

function Code({ code }: { code: string }) {
  const [notice, setNotice] = useState('')
  async function share(link: boolean) {
    const text = link ? location.origin + '/party#' + code : code
    try {
      await navigator.clipboard.writeText(text)
      setNotice(link ? 'Link copied' : 'Code copied')
    } catch { setNotice(text) }
  }
  return <div className="party-row party-id">
    <div><small>Room code</small><strong>{code}</strong></div>
    <button onClick={() => share(false)}><Copy size={16}/> Copy code</button>
    <button onClick={() => share(true)}><Link2 size={16}/> Copy link</button>
    <span role="status">{notice}</span>
  </div>
}

export default function PrivateParty() {
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<'host' | 'join'>('host')
  const [code, setCode] = useState('')
  const [room, setRoom] = useState<Party>()
  const [view, update] = useState<PartyView>(initial)
  const [inbox, refresh] = useState<Inbox>(empty)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  type Session = { stop: AbortController; lobby?: HostLobby; party?: Party }
  const session = useRef<Session | null>(null)

  function cleanup() {
    const current = session.current
    session.current = null
    current?.stop.abort()
    current?.lobby?.close()
    current?.party?.close()
  }

  useEffect(() => {
    const incoming = location.hash.slice(1)
    if (incoming) {
      history.replaceState(history.state, '', location.pathname)
      void Promise.resolve().then(() => { setCode(roomCode(incoming)); setMode('join') })
    }
    const end = () => {
      if (!session.current) return
      cleanup()
      update({ ...initial, ended:true, notice:'You left this room.' })
      setBusy(false)
    }
    const resume = () => {
      if (document.visibilityState === 'visible') session.current?.party?.resume()
    }
    window.addEventListener('pagehide', end)
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.removeEventListener('pagehide', end)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', resume)
      cleanup()
    }
  }, [])

  function leave() {
    cleanup()
    setRoom(undefined)
    update(initial)
    refresh(empty)
    setProblem('')
    setBusy(false)
  }

  async function enter() {
    if (session.current) return
    if (!isSecureContext || typeof RTCPeerConnection === 'undefined' || typeof CompressionStream === 'undefined' ||
        typeof DecompressionStream === 'undefined' || !crypto.randomUUID) {
      setProblem('Use a recent browser on the HTTPS site to start a private room.')
      return
    }
    const joining = mode === 'join'
    const key = roomCode(code)
    if (joining && !key) {
      setProblem('Enter the six characters from your host or paste the room link.')
      return
    }
    const stop = new AbortController()
    const current: Session = { stop }
    session.current = current
    setBusy(true)
    setProblem('')
    const onView = (data: PartyView) => {
      if (!stop.signal.aborted) update(data)
      if (data.ended) stop.abort()
    }
    try {
      if (joining) {
        const guest = await joinRoom(key, cleanName(name,'Guest'), onView, stop.signal, admitted => {
          current.party = admitted
          setRoom(admitted)
          setBusy(false)
        })
        if (stop.signal.aborted) { guest.close(); return }
        current.party = guest
      } else {
        current.party = new Party(cleanName(name,'Host'), cleanName(title,'Movie night'), onView)
        current.lobby = new HostLobby(current.party, refresh)
        await current.lobby.open()
      }
      if (!stop.signal.aborted) {
        setRoom(current.party)
        setBusy(false)
      }
    } catch (err) {
      if (stop.signal.aborted) return
      leave()
      setProblem(err instanceof Error && !(err instanceof DOMException) && !(err instanceof TypeError)
        ? err.message : 'Could not reach room matching. Try again in a moment.')
    }
  }

  const count = view.members.filter(m => m.connected && !m.reconnecting).length + 1
  const host = mode === 'host'
  const waiting = !!room && !room.hosting && !view.members.some(m => m.id === 'host' && m.connected)

  return <main className="private-party">
    <header className="party-brand">
      {room && !view.ended ? <span><MonitorPlay/> IPGENZ</span> : <Link href="/home"><ArrowLeft size={18}/> ipGenz</Link>}
      <span><LockKeyhole size={14}/> Private room</span>
    </header>
    {view.ended ? <div className="party-sheet party-wait">
      <h2>Room closed</h2><p>{view.notice}</p>
      <button onClick={leave}>{host ? 'Back to rooms' : 'Return to join'}</button>
    </div> : busy || waiting ? <section className="party-sheet party-wait">
      <div className="party-kicker">Private room</div>
      <h2 role="status">{host ? 'Creating your room…' : waiting ? 'Host approved. Checking the connection…' : 'Waiting for the host…'}</h2>
      <p>{view.notice || (waiting ? 'Both devices must confirm a direct connection. Keep this page in front.' : host ? 'Getting your six-character code.' : 'Keep this page open. Your camera and microphone are off.')}</p>
      <button onClick={leave}>Cancel</button>
    </section> : !room ? <div className="party-landing">
      <section>
        <div className="party-kicker"><UsersRound size={17}/> You + {maxGuests} friends</div>
        <h1>Movie night.<br/><em>Same couch.</em></h1>
        <p>Talk face to face while you watch. Play a title from your library, share a tab or queue episodes from your device.</p>
        <p className="network-note">Render matches friends temporarily. Cloudflare STUN helps browsers find direct routes across networks. No media relay. Restrictive networks can block calls.</p>
      </section>
      <form className="party-sheet" onSubmit={e => { e.preventDefault(); void enter() }}>
        <div className="party-tabs">
          <button type="button" aria-pressed={host} onClick={() => { setMode('host'); setProblem('') }}>Create room</button>
          <button type="button" aria-pressed={!host} onClick={() => { setMode('join'); setProblem('') }}>Join a friend</button>
        </div>
        <label>Display name<input value={name} maxLength={36} autoComplete="off" placeholder={host ? 'Host' : 'Guest'} onChange={e => setName(e.target.value)}/></label>
        {host ? <label>Room name<input maxLength={36} value={title} placeholder="Movie night" onChange={e => setTitle(e.target.value)}/></label> :
          <label>Room code<input className="party-short" value={code} required autoComplete="off" spellCheck={false}
            onChange={e => setCode(e.target.value.split('#').pop()!.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6))} placeholder="K7M4QP"/></label>}
        <p>{host ? 'Share one six-character code with friends. You decide who joins.' :
          'Enter the six-character code or paste a room link. Your host will see your display name.'}</p>
        <button className="party-primary">{host ? 'Create private room' : 'Request to join'}<ArrowRight size={17}/></button>
        <small>Camera and mic start off. Only admit people you trust. Direct connections can reveal your network address to peers.</small>
        {problem && <p role="alert">{problem}</p>}
      </form>
    </div> : <>
      <div className="party-row party-top">
        <div><h1>{room.title}</h1><small>{count === 1 ? (room.hosting ? 'Only you' : 'Reconnecting') : count + ' of ' + (maxGuests + 1) + ' connected'} · {room.hosting ? 'Hosting' : 'Guest'}</small></div>
        {room.hosting && inbox.code && <Code key={inbox.code} code={inbox.code}/>}
        <button className="party-end" onClick={leave}><PhoneOff size={17}/>{room.hosting ? 'End room' : 'Leave'}</button>
      </div>
      {inbox.admitting && <p role="status">Connecting a friend…</p>}
      {inbox.waiting.map(req => <div className="party-row party-request" key={req.id}>
        <p><strong>{req.name}</strong> wants to join. They’ll receive active audio and video.</p>
        <button disabled={!!inbox.admitting || view.members.length >= maxGuests} className="party-primary"
          onClick={() => session.current?.lobby?.decide(req.id,true)}>Admit</button>
        <button disabled={!!inbox.admitting} onClick={() => session.current?.lobby?.decide(req.id,false)}>Decline</button>
      </div>)}
      {inbox.problem && <p role="alert">{inbox.problem}</p>}
      {view.notice && <p role="status">{view.notice}</p>}
      <Studio room={room} view={view}/>
    </>}
  </main>
}
