'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, Film, Play, Radio, Search, Tv, X } from 'lucide-react'
import { buildIndex, catalog, filterSection, type Title } from '@/lib/catalog'
import { broadcasts } from '@/lib/partyBroadcasts'
import { demoTitles } from '@/lib/demo'
import { loadSelection, type PartyItem } from '@/lib/partyLibrary'
import type { CatalogItem, Kind } from '@/lib/playlists'

const labels = { live:'Live TV', movies:'Movies', series:'Series' }
const icons = { live:Radio, movies:Film, series:Tv }

export function PartyLibrary({ close, start }: { close: () => void; start: (items:PartyItem[]) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [kind, change] = useState<Kind>('live')
  const [titles, setTitles] = useState<Title[]>()
  const [query, search] = useState('')
  const [limit, more] = useState(40)
  const [source, sources] = useState<Title>()
  const [episodes, show] = useState<PartyItem[]>()
  const [group, filter] = useState('')
  const [issue, warn] = useState('')
  const [loading, busy] = useState(false)
  const [signedIn, sign] = useState(() => !!localStorage.getItem('token'))
  const [samples, sample] = useState(!signedIn)
  const [generation, retry] = useState(0)
  const selection = useRef(0)

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => { el.close(); selection.current++ }
  }, [])

  useEffect(() => {
    let active = true
    const load = samples ? Promise.resolve(buildIndex(kind, [...demoTitles(kind), ...(kind === 'live' ? broadcasts() : [])])) : catalog(kind)
    load.then(index => { if (active) setTitles(index.all) }).catch(() => {
      if (active) { setTitles([]); warn('Could not load this playlist. Check your sign-in and try again.') }
    })
    return () => { active = false }
  }, [kind, samples, generation])

  function reset(next: Kind, demo = samples) {
    selection.current++
    busy(false)
    sources(undefined)
    show(undefined)
    setTitles(undefined)
    filter('')
    search('')
    warn('')
    more(40)
    change(next)
    sample(demo)
    retry(n => n + 1)
  }

  const providers = useMemo(() => {
    const found = new Map<string,string>()
    for (const title of titles || []) for (const entry of title.sources) {
      if (entry.providerId) found.set(entry.providerId, entry.provider?.providerName || 'Playlist')
    }
    return [...found]
  }, [titles])
  const matches = useMemo(() => {
    const filtered = filterSection(titles || [],query)
    if (!group) return filtered
    return filtered.filter(t => t.sources.some(s => s.providerId === group))
  }, [titles,query,group])

  async function choose(entry: CatalogItem) {
    const index = ++selection.current
    busy(true)
    warn('')
    try {
      const items = await loadSelection(kind,entry)
      if (index !== selection.current) return
      if (kind === 'series') show(items)
      else start(items)
    } catch {
      if (index === selection.current) warn('No playable source found. Choose another source or refresh the playlist.')
    } finally { if (index === selection.current) busy(false) }
  }

  function select(title: Title) {
    const entries = title.sources.filter(s => !group || s.providerId === group)
    if (entries.length === 1) void choose(entries[0])
    else sources({...title,sources:entries})
  }

  const Icon = icons[kind]
  return <dialog className="party-picker party-sheet" ref={dialog} aria-label="Choose from my library" onCancel={close}>
    <div className="party-row">
      {(episodes || source) && <button aria-label="Back to library" onClick={() => {
        if (episodes) show(undefined)
        else sources(undefined)
        warn('')
        more(40)
      }}><ArrowLeft size={17}/></button>}
      <h2>{episodes ? 'Choose an episode' : source ? 'Choose a source' : 'Choose a stream'}</h2>
      <button aria-label="Close library" onClick={close}><X size={17}/></button>
    </div>
    <p>Each person streams directly. Private titles need a matching playlist on each device.</p>
    {!source && !episodes && <>
      <div className="party-tabs">{(Object.keys(labels) as Kind[]).map(k => <button key={k} aria-pressed={k === kind}
        onClick={() => reset(k)}>{labels[k]}</button>)}</div>
      <div className="party-row party-filters">
        <div><Search size={16}/><input aria-label="Search library" placeholder={'Search ' + labels[kind].toLowerCase()} type="search"
          value={query} onChange={e => { search(e.target.value); more(40) }}/></div>
        {providers.length > 1 && !samples && <select aria-label="Playlist" value={group} onChange={e => { filter(e.target.value); more(40) }}>
          <option value="">All playlists</option>
          {providers.map(([id,name]) => <option key={id} value={id}>{name}</option>)}
        </select>}
      </div>
      <div className="party-row party-source-mode">
        {samples && <small>{kind === 'live' ? 'Samples and public live TV' : 'ipGenz samples'}</small>}
        {!signedIn && <a target="_blank" rel="noopener noreferrer" href="/login">Sign in to use your playlists</a>}
        <button onClick={() => {
          const auth = !!localStorage.getItem('token')
          sign(auth)
          reset(kind, !auth)
        }}>{samples ? 'My playlists' : 'Refresh'}</button>
        {!samples && <button onClick={() => reset(kind,true)}>Samples</button>}
      </div>
    </>}
    {issue && <p role="alert">{issue}</p>}
    {(!titles || loading) && <p role="status">{loading ? 'Opening your selection…' : 'Loading library…'}</p>}
    {!loading && titles && <div className="party-results" key={String(!!episodes) + String(!!source) + query + group}>
      {episodes ? episodes.slice(0,limit).map((ep,i) =>
        <button key={i} onClick={() => start(episodes.slice(i))}><Play size={18}/><span>{ep.label}</span></button>) :
      source ? source.sources.slice(0,limit).map((s,i) => <button key={s.id} onClick={() => choose(s)}>
        <Play size={18}/><span>{s.provider?.providerName || 'Source ' + (i+1)}<small>{s.name}</small></span>
      </button>) :
      matches.slice(0,limit).map(title => <button key={title.id} onClick={() => select(title)}>
        <Icon size={20}/><span>{title.name}<small>{title.category?.name} · {title.sources.length > 1 && !group
          ? title.sources.length + ' sources' : title.sources.find(s => !group || s.providerId === group)?.provider?.providerName}</small></span>
        <ChevronRight size={17}/>
      </button>)}
      {(episodes || source?.sources || matches).length > limit && <button onClick={() => more(n => n + 60)}>Show more</button>}
      {!matches.length && !issue && <p>{query ? 'No matches. Try a shorter title.' : 'No titles in this section yet.'}</p>}
    </div>}
  </dialog>
}
