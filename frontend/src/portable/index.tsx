import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowLeft, FilePlus2, MonitorPlay, Play, Search, Tv, X } from 'lucide-react'
import { LiveEngine } from '@/components/LiveEngine'
import { playerDirectory, publicChannels, publicFeed, publicHttpStream, publicHttpsStream, securePlayerLink } from '@/lib/httpPlayer'
import { PlayerSwitch } from '@/components/PlayerSwitch'
import { playlistSources, streamAddress, type Source } from './sources'
import './portable.css'

const examples: Source[] = publicChannels
const hosted = document.documentElement.hasAttribute('data-http-player')
const requested = hosted ? publicFeed(location.hash.slice(1)) : ''
const preset = examples.find(channel => channel.feed === requested)
if (hosted && (location.search || location.hash)) history.replaceState(null, '', location.pathname)
function BackButton() {
  const [ask, setAsk] = useState(false)
  return <>
    <button type="button" className="action" onClick={() => setAsk(true)}><ArrowLeft size={16} />Back to ipGenz</button>
    {ask && <PlayerSwitch destination={securePlayerLink()} onStay={() => setAsk(false)} />}
  </>
}

async function directory(signal: AbortSignal) {
  const sources = await playerDirectory(signal)
  return hosted ? sources.filter(item => publicHttpStream(item.url) || (publicFeed(item.feed || '') && publicHttpsStream(item.url))) : sources
}

function Player() {
  const [current, setCurrent] = useState<Source | undefined>(preset)
  const [outgoing, setOutgoing] = useState<Source>()
  const [protocol, setProtocol] = useState('http:')
  const [items, setItems] = useState(examples)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [stats, setStats] = useState(false)
  const [busy, setBusy] = useState(!!requested && !preset)
  const [count, setCount] = useState(40)
  const input = useRef<HTMLInputElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const available = hosted ? items.filter(item => item.url.startsWith(protocol)) : items
  const matches = search ? available.filter(item => item.title.toLowerCase().includes(search.toLowerCase())) : available

  useEffect(() => {
    if (!requested || preset) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 20000)
    let active = true
    directory(ctrl.signal).then(list => {
      if (!active) return
      const channel = list.find(item => item.feed === requested && item.url.startsWith('http:'))
      if (channel) setCurrent(channel)
      else setError('This channel no longer has a public HTTP source in the directory.')
      if (list.length) setItems(list)
    }).catch(() => {
      if (active) setError('Could not reach the public directory. Choose a channel or try again.')
    }).finally(() => {
      clearTimeout(timer)
      if (active) setBusy(false)
    })
    return () => { active = false; clearTimeout(timer); ctrl.abort() }
  }, [])

  useEffect(() => {
    if (current?.file) return () => URL.revokeObjectURL(current.url)
  }, [current])

  function play(source: Source) {
    setError('')
    if (hosted && source.url.startsWith('https:')) {
      setOutgoing(source)
      return
    }
    setCurrent(source)
    screen.current?.scrollIntoView({ block: 'nearest' })
  }

  function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const address = String(form.get('address')).trim()
    const url = hosted ? publicHttpStream(address) || publicHttpsStream(address) : streamAddress(address)
    if (!url) return setError(hosted ? 'Use a public media link without passwords, query parameters or access tokens.'
      : 'Use a public HTTP or HTTPS media link without embedded sign-in details.')
    play({ title: url.hostname, url: url.href, recording: form.get('mode') === 'recording' })
    if (!hosted || url.protocol === 'http:') event.currentTarget.reset()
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
      const list = file ? playlistSources(await file.text()) : await directory(ctrl.signal)
      if (!list.length) return setError('No playable entries. For a live HLS stream, paste its original link.')
      setItems(list)
      setSearch('')
      setCount(40)
    } catch {
      setError('The playlist could not be read. Try again later.')
    } finally {
      clearTimeout(timeout)
      setBusy(false)
    }
  }

  return <main>
    {outgoing && <PlayerSwitch destination={securePlayerLink(outgoing.feed)} source={outgoing.url}
      onStay={() => setOutgoing(undefined)} />}
    <header className="mast">
      <div><Tv size={24} /><strong>IPGENZ</strong><span>{hosted ? 'Public HTTP player' : 'Portable player'}</span></div>
      {hosted ? <BackButton /> : <><input type="file" ref={input} hidden onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void load(file)
      }} />
      <button className="action" disabled={busy} onClick={() => input.current?.click()}><FilePlus2 size={17} />Open file</button></>}
    </header>
    <div className="layout">
      <section>
        <div ref={screen} className="screen" data-stats={stats}>
          {current ? <LiveEngine source={current.url} channelName={current.title} recording={current.recording} file={current.file} bufferedHttp={hosted} />
            : <div className="intro"><MonitorPlay size={42} />
              <h1>{busy ? 'Finding channels…' : 'Choose a channel'}</h1><p>{hosted ? 'Or open a public HTTP stream.' : 'Or open a stream, video or M3U playlist.'}</p></div>}
        </div>
        {current && <div className="now">
          <strong>{current.title}</strong>
          <button className="action" aria-pressed={stats} onClick={() => setStats(!stats)}><Activity size={16} />Stats</button>
          <button className="action" aria-label="Close player" onClick={() => setCurrent(undefined)}><X size={16} /></button>
        </div>}
        {hosted && <p className="warning">This page uses unencrypted HTTP. Anyone on the network could read or change it. Never enter passwords or private links here.</p>}
        <form onSubmit={open}>
          <input name="address" type="url" autoComplete="off" spellCheck={false} required aria-label="Stream address" placeholder={hosted ? 'Public HTTP or HTTPS link only' : 'Paste an HTTP or HTTPS stream link'} />
          <select name="mode" aria-label="Playback mode"><option value="live">Live TV</option><option value="recording">Movie or episode</option></select>
          <button className="action primary" disabled={busy} type="submit"><Play size={16} fill="currentColor" />Play</button>
        </form>
        {error && <p role="alert">{error}</p>}
        <p className="privacy">{hosted ? 'Video goes directly from the source to this browser. Some providers restrict browser playback.' : 'HTTP is unencrypted. Use trusted public streams without passwords. Your browser and the provider must allow direct playback.'}</p>
      </section>
      <aside>
        <div className="row"><h2>{items === examples ? 'Public channels' : 'Playlist'}</h2><span>{available.length.toLocaleString()}</span></div>
        {hosted && items !== examples && <div className="protocols">
          {['http:', 'https:'].map(value => <button type="button" className="action" key={value}
            aria-pressed={protocol === value} onClick={() => { setProtocol(value); setCount(40) }}>
            {value === 'http:' ? 'HTTP' : 'HTTPS'}
          </button>)}
        </div>}
        {items !== examples && <label><Search size={16} /><input type="search" placeholder="Search titles" aria-label="Search titles" value={search}
          onChange={event => { setSearch(event.target.value); setCount(40) }} /></label>}
        <div className="channels">
          {matches.slice(0, count).map(item => <button key={item.url} disabled={busy} aria-pressed={current?.url === item.url}
            onClick={() => play(item)}><Play size={14} fill="currentColor" />
            <span>{item.title}<small>{item.recording ? 'On demand' : 'Live TV'} · {item.url.split(':')[0].toUpperCase()}</small></span>
          </button>)}
          {!matches.length && <p>No matching titles</p>}
          {matches.length > count && <button onClick={() => setCount(count + 40)}>Show more</button>}
        </div>
        <button className="action directory" disabled={busy} onClick={() => void load()}>{busy ? 'Reading playlist…' : 'Load IPTV-org directory'}</button>
        <p>{hosted ? 'HTTP channels play here. HTTPS channels open on ipGenz after you confirm.' : 'Files and links stay in this session. The directory is optional.'}</p>
      </aside>
    </div>
  </main>
}

const root = createRoot(document.getElementById('app')!)
root.render(hosted ? (location.protocol === 'http:' ? <Player />
  : <main><h1>HTTP player unavailable</h1><p>This page opened over HTTPS. The browser may block HTTP streams.</p><BackButton /></main>)
  : location.protocol === 'file:' ? <Player />
  : <main><h1>Save ipGenz to your device</h1><p>Open the saved HTML file in your browser to use the portable player.</p></main>)
