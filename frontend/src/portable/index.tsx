import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, FilePlus2, MonitorPlay, Play, Search, Tv, X } from 'lucide-react'
import { LiveEngine } from '@/components/LiveEngine'
import { playlistSources, streamAddress, type Source } from './sources'
import './portable.css'

const examples: Source[] = [
  { title: 'Malappuram Cable Vision', url: 'http://cloud.logichost.in:1935/live/mcvlive/playlist.m3u8', recording: false },
  { title: 'Malabar Channel Live', url: 'http://cloud.logichost.in:1935/live/malabarnews/index.m3u8', recording: false },
]

function Player() {
  const [current, setCurrent] = useState<Source>()
  const [items, setItems] = useState(examples)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [stats, setStats] = useState(false)
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(40)
  const input = useRef<HTMLInputElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const matches = search ? items.filter(item => item.title.toLowerCase().includes(search.toLowerCase())) : items

  useEffect(() => {
    if (current?.file) return () => URL.revokeObjectURL(current.url)
  }, [current])

  function play(source: Source) {
    setError('')
    setCurrent(source)
    screen.current?.scrollIntoView({ block: 'nearest' })
  }

  function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const url = streamAddress(String(form.get('address')))
    if (!url) return setError('Use a public HTTP or HTTPS media link without embedded sign-in details.')
    play({ title: url.hostname, url: url.href, recording: form.get('mode') === 'recording' })
    event.currentTarget.reset()
  }

  async function load(file?: File) {
    if (file && !/\.m3u8?$/i.test(file.name)) {
      play({ title: file.name, url: URL.createObjectURL(file), file, recording: true })
      return
    }
    setBusy(true)
    setError('')
    const ctrl = new AbortController()
    const timeout = setTimeout(() => ctrl.abort(), 20000)
    try {
      if (file && file.size > 32 * 1024 * 1024) return setError('Choose a playlist smaller than 32 MB.')
      const source = file || await fetch('https://iptv-org.github.io/iptv/index.m3u', {
        credentials: 'omit', signal: ctrl.signal, referrerPolicy: 'no-referrer',
      })
      if (source instanceof Response && !source.ok) throw new Error()
      const list = playlistSources(await source.text())
      if (!list.length) return setError('No playable entries. For a live HLS stream, paste its original link.')
      setItems(list)
      setSearch('')
      setCount(40)
    } catch {
      setError('The playlist could not be read. Try a local M3U file.')
    } finally {
      clearTimeout(timeout)
      setBusy(false)
    }
  }

  return <main>
    <header className="mast">
      <div><Tv size={24} /><strong>IPGENZ</strong><span>Portable player</span></div>
      <input type="file" ref={input} hidden onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void load(file)
      }} />
      <button className="action" disabled={busy} onClick={() => input.current?.click()}><FilePlus2 size={17} />Open file</button>
    </header>
    <div className="layout">
      <section>
        <div ref={screen} className="screen" data-stats={stats}>
          {current ? <LiveEngine source={current.url} channelName={current.title} recording={current.recording} file={current.file} />
            : <div className="intro"><MonitorPlay size={42} />
              <h1>Choose a channel</h1><p>Or open a stream, video or M3U playlist.</p></div>}
        </div>
        {current && <div className="now">
          <strong>{current.title}</strong>
          <button className="action" aria-pressed={stats} onClick={() => setStats(!stats)}><Activity size={16} />Stats</button>
          <button className="action" aria-label="Close player" onClick={() => setCurrent(undefined)}><X size={16} /></button>
        </div>}
        <form onSubmit={open}>
          <input name="address" type="url" autoComplete="off" spellCheck={false} required aria-label="Stream address" placeholder="Paste an HTTP or HTTPS stream link" />
          <select name="mode" aria-label="Playback mode"><option value="live">Live TV</option><option value="recording">Movie or episode</option></select>
          <button className="action primary" type="submit"><Play size={16} fill="currentColor" />Play</button>
        </form>
        {error && <p role="alert">{error}</p>}
        <p className="privacy">HTTP is unencrypted. Use trusted public streams without passwords. Your browser and the provider must allow direct playback.</p>
      </section>
      <aside>
        <div className="row"><h2>{items === examples ? 'Public channels' : 'Playlist'}</h2><span>{items.length.toLocaleString()}</span></div>
        {items !== examples && <label><Search size={16} /><input type="search" placeholder="Search titles" aria-label="Search titles" value={search}
          onChange={event => { setSearch(event.target.value); setCount(40) }} /></label>}
        <div className="channels">
          {matches.slice(0, count).map(item => <button key={item.url} aria-pressed={current?.url === item.url}
            onClick={() => play(item)}><Play size={14} fill="currentColor" />
            <span>{item.title}<small>{item.recording ? 'On demand' : 'Live TV'} · {item.url.split(':')[0].toUpperCase()}</small></span>
          </button>)}
          {!matches.length && <p>No matching titles</p>}
          {matches.length > count && <button onClick={() => setCount(count + 40)}>Show more</button>}
        </div>
        <button className="action directory" disabled={busy} onClick={() => void load()}>{busy ? 'Reading playlist…' : 'Load IPTV-org directory'}</button>
        <p>Files and links stay in this session. The directory is optional.</p>
      </aside>
    </div>
  </main>
}

const root = createRoot(document.getElementById('app')!)
root.render(location.protocol === 'file:' ? <Player />
  : <main><h1>Save ipGenz to your device</h1><p>Open the saved HTML file in your browser to use the portable player.</p></main>)
