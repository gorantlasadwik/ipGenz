'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Clapperboard, Play, Radio, Search, SlidersHorizontal, UsersRound } from 'lucide-react'
import { WatchParties } from '@/components/WatchParties'
import { api } from '@/lib/api'
import { addPublicTV } from '@/lib/account'
import { clearCatalog, catalog } from '@/lib/catalog'
import { broadcasts, card, discover, progress, type Card, type LibraryRow } from '@/lib/discovery'
import { usePreferences, visits, type Visit } from '@/lib/preferences'
import type { Kind } from '@/lib/playlists'
import './home.css'

type Index = Awaited<ReturnType<typeof catalog>>
type Shelf = { title: string; items: Card[]; path?: string; note?: string }

function Rail({ title, items, path, note }: Shelf) {
  const rail = useRef<HTMLDivElement>(null)
  if (!items.length) return null
  const move = (direction: number) => {
    const row = rail.current
    if (row) row.scrollBy({ left: direction * row.clientWidth * .8 })
  }
  return <section className="rail">
    <header><h2>{title}</h2>
      {path && <Link href={path}>See all <ArrowRight size={14}/></Link>}
      <button aria-label={'Scroll ' + title + ' left'} onClick={() => move(-1)}><ChevronLeft size={18}/></button>
      <button aria-label={'Scroll ' + title + ' right'} onClick={() => move(1)}><ChevronRight size={18}/></button>
    </header>
    {note && <p>{note}</p>}
    <div className="reel" ref={rail}>
      {items.map(item => <article key={item.credit || item.href} data-live={!!item.live}>
        <Link href={item.href} prefetch={false} className="title-tile">
          <div className="art">
            {item.live ? <Radio size={32}/> : <Clapperboard size={32}/>}
            {item.artwork && <img src={item.artwork} loading="lazy" referrerPolicy="no-referrer" alt=""
              onError={e => { e.currentTarget.hidden = true }}/>}
            <span><Play size={19} fill="currentColor"/></span>
            {item.percent !== undefined && <progress max={100} value={item.percent}/>}
          </div>
          <b>{item.title}</b><small className="card-detail">{item.detail}</small>
        </Link>
        {item.credit && <a className="credit" href={item.credit} rel="noreferrer" target="_blank">TVmaze ↗</a>}
      </article>)}
    </div>
  </section>
}

function OnToday({ country }: { country: string }) {
  const [shows, setShows] = useState<Card[]>([])
  useEffect(() => {
    const controller = new AbortController()
    const today = new Date()
    const date = new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0,10)
    fetch('https://api.tvmaze.com/schedule?country=' + encodeURIComponent(country) + '&date=' + date,
      { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(r => r.ok ? r.json() : []).then(rows => { if (!controller.signal.aborted) setShows(broadcasts(rows)) })
      .catch(() => {})
    return () => controller.abort()
  }, [country])
  return <Rail title={'Popular today · ' + country} items={shows}
    note="Ranked by TVmaze popularity among today’s broadcasts. Select a show to search your library. TVmaze data and images · CC BY-SA."/>
}

function SyncNotice({ profile, onReady, empty }: { profile: string; onReady: () => void; empty: boolean }) {
  const key = 'ipgenz.sync.' + profile
  const [id, track] = useState(() => sessionStorage.getItem(key))
  const [pending, busy] = useState(false)
  const [error, failed] = useState(false)
  async function add() {
    busy(true)
    try {
      const provider = await addPublicTV()
      sessionStorage.setItem(key, provider)
      track(provider)
    } catch { failed(true) } finally { busy(false) }
  }
  useEffect(() => {
    if (!id) return
    let closed = false
    let timer: ReturnType<typeof setTimeout>
    let tries = 0
    async function poll() {
      const result = await api.getSyncProgress(id!).catch(() => null)
      if (closed) return
      if (result?.status === 'COMPLETED') {
        sessionStorage.removeItem(key)
        track(null)
        clearCatalog()
        onReady()
      } else if (['ERROR', 'STOPPED'].includes(result?.status) || ++tries > 120) {
        sessionStorage.removeItem(key)
        track(null)
        failed(true)
      } else timer = setTimeout(poll, 3000)
    }
    void poll()
    return () => { closed = true; clearTimeout(timer) }
  }, [id, key, onReady])
  if (!id && !error && !empty && !pending) return null
  return <div role="status" className="sync-note">
    {error ? 'Check the public playlist in Providers to finish syncing.' :
      pending || id ? 'Syncing IPTV-org public channels…' :
      <button onClick={add}>+ Add IPTV-org demo channels</button>}
    <Link href="/providers">Manage providers →</Link>
  </div>
}

export default function Home() {
  const [prefs] = usePreferences()
  const [library, setLibrary] = useState<Partial<Record<Kind, Index>>>({})
  const [activity, loadActivity] = useState<Visit[]>([])
  const [favorites, setFavorites] = useState<LibraryRow[]>([])
  const [history, setHistory] = useState<LibraryRow[]>([])
  const [profile, setProfile] = useState('')
  const [revision, refresh] = useState(0)
  const [loaded, ready] = useState(false)
  const [problem, issue] = useState(false)
  const [invited, setInvited] = useState(false)
  const reload = useMemo(() => () => refresh(n => n + 1), [])

  useEffect(() => {
    let current = true
    const id = localStorage.getItem('profileId') || ''
    void Promise.resolve().then(() => {
      if (!current) return
      setProfile(id)
      issue(false)
      setInvited(new URLSearchParams(location.search).has('room'))
      loadActivity(visits())
    })
    if (id) {
      api.getContinueWatching(id).then(items => { if (current && Array.isArray(items)) setHistory(items) }).catch(() => {})
      api.getFavorites(id).then(items => { if (current && Array.isArray(items)) setFavorites(items) }).catch(() => {})
    }
    const kinds: Kind[] = ['live', 'movies', 'series']
    Promise.all(kinds.map(async kind => {
      try {
        const data = await catalog(kind)
        if (current) setLibrary(prev => ({ ...prev, [kind]: data }))
      } catch { if (current) issue(true) }
    })).then(() => { if (current) ready(true) })
    return () => { current = false }
  }, [revision])

  const { top, picks, recent } = useMemo(() => discover(library, activity, favorites, history), [library, activity, favorites, history])
  const watch = progress(history, prefs.spoilers)
  const hero = (prefs.resume && watch[0]) || (prefs.recent && recent[0]) || (prefs.suggestions && picks[0])
  const resume = hero && watch.includes(hero)
  const rows = (kind: Kind) => (library[kind]?.all || []).slice(0, 20).map(t => card(kind, t))
  const total = (library.live?.all.length || 0) + (library.movies?.all.length || 0) + (library.series?.all.length || 0)
  const empty = loaded && !total && !problem
  const heroLabel = hero ? (resume ? 'Continue watching' : hero.live ? 'Live TV' : 'Your library') : 'ipGenz • Home'
  return <div className="dashboard">
    <section className="spotlight">
      <img className="scenery" src={hero && !hero.live && hero.artwork || '/demo/twilight.jpg'} alt=""
        onError={e => { e.currentTarget.src = '/demo/twilight.jpg' }}/>
      <div className="spotlight-text">
        <strong>{heroLabel}</strong>
        <h1>{hero ? hero.title : empty ? 'Build your lineup' : 'What’s on?'}</h1>
        <p>{hero ? hero.detail : !loaded && !total ? 'Loading your library…' : empty ? 'Start with public TV or add your own provider.' :
          total.toLocaleString() + ' titles in your library. Find a favorite or join a live broadcast.'}</p>
        <div>
          <Link href={hero ? hero.href : empty ? '/providers' : '/search'}>
            {hero ? <Play fill="currentColor" size={19}/> : empty ? <Radio size={19}/> : <Search size={19}/>}
            {hero ? resume ? 'Resume' : hero.live ? 'Tune in' : 'Open title' : empty ? 'Add provider' : 'Explore library'}
          </Link>
          <Link href="/party"><UsersRound size={18}/> Create room</Link>
          <Link href="/settings"><SlidersHorizontal size={17}/> Customize</Link>
        </div>
      </div>
      {hero && hero.live && hero.artwork && <img className="featured-logo" src={hero.artwork} alt="" onError={e => { e.currentTarget.hidden = true }}/>}
    </section>
    <div className="collections">
      {profile && <SyncNotice profile={profile} onReady={reload} empty={empty}/>}
      {problem && <button className="sync-note" onClick={reload}>Part of the library couldn’t load. Try again →</button>}
      {prefs.resume && <Rail title="Continue watching" items={watch}/>}
      {prefs.recent && <Rail title="Your top channels" path="/live" items={top}/>}
      {prefs.suggestions && <Rail title="Picked for you" note="Based on categories you open, watch or save." items={picks}/>}
      {(prefs.parties || invited) && <WatchParties/>}
      {prefs.recent && <Rail title="Recently opened" items={recent.filter(v => !v.live)}/>}
      {prefs.live && <Rail title="Live TV" path="/live" items={rows('live')}/>}
      {prefs.movies && <Rail title="Movies" path="/movies" items={rows('movies')}/>}
      {prefs.series && <Rail title="Series" path="/series" items={rows('series')}/>}
      {prefs.schedule && <OnToday key={prefs.country} country={prefs.country}/>}
    </div>
  </div>
}
