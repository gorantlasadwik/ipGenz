'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Copy, LockKeyhole, MonitorPlay, PhoneOff, UserPlus, UsersRound } from 'lucide-react'
import { Party, type PartyView } from '@/lib/party'
import { cleanName, decodePacket, maxGuests } from '@/lib/partySignal'
import { Studio } from './Studio'
import './party.css'

const initial: PartyView = { members: [], local: {}, notice: '', ended: false }
function ShareCode({ value, reply = false }: { value: string; reply?: boolean }) {
  const [copied, setCopied] = useState(false)
  const label = reply ? 'reply code' : 'invite link'
  return <div className="party-code">
    <textarea aria-label={label} value={value} readOnly rows={2} onFocus={e => e.target.select()}/>
    <button type="button" onClick={async e => {
      const field = e.currentTarget.previousElementSibling as HTMLTextAreaElement
      try { await navigator.clipboard.writeText(value); setCopied(true) }
      catch { field.focus(); field.select() }
    }}><Copy size={15}/>{copied ? 'Copied' : 'Copy ' + label}</button>
  </div>
}

export default function PrivateParty() {
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<'host' | 'join'>('host')
  const [offer, setOffer] = useState('')
  const [room, setRoom] = useState<Party>()
  const [view, update] = useState<PartyView>(initial)
  const [invite, setInvite] = useState('')
  const [reply, setReply] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [started, start] = useState(false)

  useEffect(() => {
    const code = location.hash.slice(1)
    if (code) {
      history.replaceState(history.state, '', location.pathname)
      void Promise.resolve().then(() => { setOffer(code); setMode('join') })
    }
  }, [])
  useEffect(() => {
    if (!room) return
    const end = () => room.close('You left this room.')
    window.addEventListener('pagehide', end)
    return () => { window.removeEventListener('pagehide', end); room.close() }
  }, [room])

  async function run(action: () => Promise<void>) {
    if (busy) return
    setProblem('')
    setBusy(true)
    try { await action() }
    catch (err) { setProblem(err instanceof Error ? err.message : 'Could not connect. Try a fresh invitation.') }
    finally { setBusy(false) }
  }

  function leave() {
    room?.close()
    setRoom(undefined)
    update(initial)
    setInvite('')
    setReply('')
    setOffer('')
    setProblem('')
    start(false)
  }

  async function enter() {
    if (!isSecureContext || typeof RTCPeerConnection === 'undefined' || typeof CompressionStream === 'undefined' ||
        typeof DecompressionStream === 'undefined' || !crypto.randomUUID)
      throw new Error('Use a recent browser on the HTTPS site to start a private room.')
    const joining = mode === 'join'
    const packet = joining ? await decodePacket(offer, 'offer') : undefined
    const party = new Party(cleanName(name, joining ? 'Guest' : 'Host'), cleanName(title,'Movie night'), data => {
      update(data)
      if (data.members.some(member => member.id === 'host' && member.connected)) start(true)
    }, packet)
    try {
      if (packet) setReply(await party.join(packet))
      else start(true)
      setRoom(party)
      setOffer('')
    } catch {
      party.close()
      throw new Error('Could not open this invite. Check local network access or ask for a fresh link.')
    }
  }
  const count = view.members.filter(m => m.connected).length + 1

  return <main className="private-party">
    <header className="party-brand">
      {room && !view.ended ? <span><MonitorPlay/> IPGENZ</span> :
        <Link href="/home"><ArrowLeft size={18}/> ipGenz</Link>}
      <span><LockKeyhole size={14}/> Private room</span>
    </header>
    {!room ? <div className="party-landing">
      <section>
        <div className="party-kicker"><UsersRound size={17}/> You + {maxGuests} friends</div>
        <h1>Movie night.<br/><em>Same couch.</em></h1>
        <p>Talk face to face while you watch. Share a tab with sound or line up episodes from your device.</p>
        <p className="network-note">This room uses direct browser connections. Same Wi-Fi works best. Different networks may block the call. No relay is used.</p>
      </section>
      <form className="party-sheet" onSubmit={e => { e.preventDefault(); void run(enter) }}>
        <div className="party-tabs">
          <button type="button" aria-pressed={mode === 'host'} disabled={busy} onClick={() => { setMode('host'); setProblem('') }}>Create room</button>
          <button type="button" aria-pressed={mode === 'join'} disabled={busy} onClick={() => { setMode('join'); setProblem('') }}>Join a friend</button>
        </div>
        <label>Display name<input value={name} maxLength={36} autoComplete="off" placeholder={mode === 'join' ? 'Guest' : 'Host'} onChange={e => setName(e.target.value)}/></label>
        {mode === 'host' ? <label>Room name<input maxLength={36} value={title} placeholder="Movie night" onChange={e => setTitle(e.target.value)}/></label> :
          <label>Private invitation<textarea rows={3} required value={offer} onChange={e => setOffer(e.target.value)} placeholder="Paste your invite link"/></label>}
        <p>{mode === 'host' ? 'Invite friends one at a time. Each sends you a reply code to connect.' :
          'Send your reply code back to the host. Your browser connects directly to everyone in the room.'}</p>
        <button className="party-primary" disabled={busy}>{busy ? 'Preparing…' : mode === 'host' ? 'Create private room' : 'Make reply code'}<ArrowRight size={17}/></button>
        <small>Mic and camera start off. Only exchange codes with people you trust. Codes can include network addresses.</small>
        {problem && <p role="alert">{problem}</p>}
      </form>
    </div> : view.ended ? <div className="party-sheet party-wait">
      <h2>Room closed</h2><p>{view.notice}</p><button onClick={leave}>Back to rooms</button>
    </div> : !started ? <div className="party-sheet party-wait">
      <div className="party-kicker">One more step</div><h2>{room.title}</h2>
      <p>Send this reply privately to {view.members[0]?.name || 'your host'}. Stay here while they accept it.</p>
      <ShareCode value={reply} reply/>
      <p role="status">Waiting for your host…</p>
      <button onClick={leave}>Cancel</button>
    </div> : <>
      <div className="party-row party-top">
        <div><h1>{room.title}</h1><small>{count} of {maxGuests + 1} connected · {room.hosting ? 'Hosting' : 'Guest'}</small></div>
        <div className="party-row">
          {room.hosting && !invite && <button className="party-primary" disabled={busy || view.members.length >= maxGuests}
            onClick={() => run(async () => { setInvite(location.origin + '/party#' + await room.invite()); setReply('') })}>
            <UserPlus size={17}/>{busy ? 'Preparing…' : 'Invite a friend'}</button>}
          <button className="party-end" onClick={leave}><PhoneOff size={17}/>{room.hosting ? 'End room' : 'Leave'}</button>
        </div>
      </div>
      {invite && <form className="party-sheet party-invite" onSubmit={e => { e.preventDefault(); void run(async () => {
        await room.accept(reply); setInvite(''); setReply('')
      }) }}>
        <div><h3>1. Send this link to one friend</h3><p>Keep this tab open. A new guest will see and hear any active sharing.</p>
          <ShareCode key={invite} value={invite}/></div>
        <div><h3>2. Accept their reply</h3>
          <textarea required rows={2} aria-label="Friend’s reply" value={reply} onChange={e => setReply(e.target.value)} placeholder="Paste the reply code here"/>
          <div className="party-row">
            <button disabled={busy || !reply.trim()} className="party-primary">Connect friend</button>
            <button type="button" disabled={busy} onClick={() => { room.cancelInvite(); setInvite(''); setProblem(''); setReply('') }}>Cancel invite</button>
          </div>
        </div>
      </form>}
      {problem && <p role="alert">{problem}</p>}
      {view.notice && <p role="status">{view.notice}</p>}
      <Studio room={room} view={view}/>
    </>}
  </main>
}
