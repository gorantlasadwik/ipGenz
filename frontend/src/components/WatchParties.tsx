'use client'

import { useEffect, useRef, useState } from 'react'
import { Copy, Radio, UsersRound, X } from 'lucide-react'
import { api, type Room } from '@/lib/api'
import { LiveEngine } from './LiveEngine'

const feeds = [
  { room: 'world', title: 'DW Español', language: 'Spanish', url: 'https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/master.m3u8' },
  { room: 'arabic', title: 'DW Arabic', language: 'Arabic', url: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/master.m3u8' },
  { room: 'international', title: 'DW Russian', language: 'Russian', url: 'https://dwamdstream110.akamaized.net/hls/live/2017971/dwstream110/master.m3u8' },
]
const emoji = { heart: '❤️', clap: '👏', wow: '😮' }

export function WatchParties() {
  const [presence, setPresence] = useState<Room[]>([])
  const [selected, choose] = useState('')
  const [invitation, invite] = useState('')
  const [joined, join] = useState(false)
  const [error, warn] = useState(false)
  const [copied, message] = useState('')
  const root = useRef<HTMLElement>(null)
  const active = feeds.find(feed => feed.room === selected)
  const status = (id: string) => presence.find(item => item.room === id)
  const ranked = [...feeds].sort((a,b) => (status(b.room)?.count || 0) - (status(a.room)?.count || 0))
  useEffect(() => {
    const room = new URLSearchParams(location.search).get('room') || ''
    if (feeds.some(f => f.room === room)) requestAnimationFrame(() => {
      invite(room)
      root.current?.scrollIntoView({ block: 'start' })
    })
  }, [])
  useEffect(() => {
    let ended = false
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const rooms = await api.rooms(selected || undefined)
        if (!ended) { setPresence(rooms); warn(false); join(!!selected) }
      } catch {
        if (!ended) { warn(true); setPresence([]); join(false) }
      }
      if (!ended) timer = setTimeout(refresh, selected ? 7000 : 25000)
    }
    void refresh()
    return () => {
      ended = true
      clearTimeout(timer)
      if (selected) void api.rooms(selected, { leave: true }).catch(() => {})
    }
  }, [selected])
  function select(id: string) {
    choose(id)
    invite('')
    message('')
    join(false)
    history.replaceState(history.state, '', '/home' + (id ? '?room=' + id : ''))
    requestAnimationFrame(() => root.current?.scrollIntoView({ block:'start' }))
  }
  async function share() {
    const link = location.origin + '/home?room=' + selected
    try { await navigator.clipboard.writeText(link); message('Link copied') } catch { message(link) }
  }
  return <section className="parties" id="parties" ref={root}>
    <div className="flex flex-wrap items-center gap-2">
      <h2><UsersRound size={24}/> Global watch parties</h2>
      <a href="/party" className="rounded-full border border-white/20 bg-white/5 py-2 px-4 text-sm font-semibold hover:bg-white/15">Create or join a private room →</a>
    </div>
    <p>Join a public broadcast together. Each device follows its own live edge. Only counts and reactions are shared.</p>
    {error && <p role="status">Attendance is unavailable. You can still watch the public feed.</p>}
    {active ? <div className="broadcast">
      <div className="party-bar">
        <strong>{active.title}</strong>
        <span>{joined ? (status(selected)?.count || 0) + ' watching' : 'Live broadcast'}</span>
        <button onClick={share}><Copy size={15}/> Invite</button>
        <button onClick={() => select('')}><X size={16}/> Leave</button>
      </div>
      {copied && <p role="status">{copied}</p>}
      <div className="broadcast-screen"><LiveEngine source={active.url} channelName={active.title} preferBrowserHls /></div>
      <div className="party-bar">
        {Object.entries(emoji).map(([reaction, icon]) => <button key={reaction} disabled={!joined} aria-label={'React with ' + reaction}
          onClick={() => api.rooms(selected, { reaction }).then(setPresence).catch(() => warn(true))}>{icon}</button>)}
        <span aria-live="polite">{status(selected)?.reactions.map(r => emoji[r]).join(' ')}</span>
      </div>
    </div> : <div className="room-list">
      {ranked.map((feed, index) => {
        const count = status(feed.room)?.count
        return <button key={feed.room} data-channel={feed.room} onClick={() => select(feed.room)}>
          <span><Radio size={16}/> {feed.room === invitation ? 'Your invitation' :
            count && index === 0 ? 'Trending live' : 'On air'} · {feed.language}</span>
          <strong>{feed.title}</strong>
          <span>Join now → {count !== undefined && <small>{count} watching</small>}</span>
        </button>
      })}
    </div>}
  </section>
}
