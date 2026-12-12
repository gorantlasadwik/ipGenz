'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FileVideo, Link2, MonitorPlay, Play, X } from 'lucide-react'
import { LiveEngine } from '@/components/LiveEngine'
import { LocalMedia } from '@/components/LocalMedia'
import { publicChannels, publicPlayerLink, secureChannel, secureFeed, takePlayerReturn } from '@/lib/httpPlayer'
import { PlayerSwitch } from '@/components/PlayerSwitch'
import { HttpOptions } from '@/components/HttpOptions'

const httpPlayer = publicPlayerLink(process.env.NEXT_PUBLIC_HTTP_PLAYER_ORIGIN)

type Input = { url: string; title: string; recording: boolean; file?: File; sample?: boolean; directory?: boolean }

export default function PlayerPage() {
  const [input, setInput] = useState<Input>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [destination, setDestination] = useState('')
  const [previous, setPrevious] = useState('')
  const [finding, setFinding] = useState(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => {
    const feed = secureFeed(location.hash)
    if (!feed && location.hash !== '#return') return () => pending.current?.abort()
    const ctrl = new AbortController()
    pending.current = ctrl
    const timer = setTimeout(() => ctrl.abort(), 15000)
    // Defer URL consumption until this mount is active, including Strict Mode.
    void Promise.resolve().then(async () => {
      if (ctrl.signal.aborted) return
      history.replaceState(history.state, '', location.pathname + location.search)
      const saved = takePlayerReturn()
      if (!feed) {
        clearTimeout(timer)
        if (saved.path !== '/player') location.replace(saved.path)
        else setPrevious(saved.feed)
        return
      }
      setFinding(true)
      try {
        const channel = await secureChannel(feed, ctrl.signal)
        if (!channel) throw new Error()
        if (!ctrl.signal.aborted) setInput({ ...channel, directory: true })
      } catch {
        if (pending.current === ctrl) setError('Could not open this public HTTPS channel. Choose another stream.')
      } finally {
        clearTimeout(timer)
        if (pending.current === ctrl) setFinding(false)
      }
    })
    return () => { clearTimeout(timer); pending.current?.abort(); pending.current = null }
  }, [])
  useEffect(() => {
    if (input?.file) return () => URL.revokeObjectURL(input.url)
  }, [input])

  function openFile(file: File, sample = false) {
    pending.current?.abort()
    setLoading(false)
    setError('')
    setInput({ url: URL.createObjectURL(file), title: sample ? 'Decoder check' : file.name, recording: true, file, sample })
  }

  async function sample() {
    const ctrl = new AbortController()
    pending.current = ctrl
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/demo/decoder-check.mkv', { signal: ctrl.signal })
      if (!response.ok) throw new Error()
      const blob = await response.blob()
      if (!ctrl.signal.aborted) openFile(new File([blob], 'decoder-check.mkv', { type: 'video/x-matroska' }), true)
    } catch {
      if (!ctrl.signal.aborted) {
        setError('Could not load the test clip. Please try again.')
        setLoading(false)
      }
    }
  }

  function openUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      const url = new URL(String(data.get('address')).trim())
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error()
      pending.current?.abort()
      setLoading(false)
      setError('')
      setInput({ url: url.href, title: url.hostname, recording: data.get('mode') === 'recording' })
    } catch {
      setError('Enter an HTTP or HTTPS media URL without embedded sign-in details.')
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 pb-12 text-white sm:px-8">
      {destination && <PlayerSwitch destination={destination} onStay={() => setDestination('')}><HttpOptions /></PlayerSwitch>}
      <header className="flex items-center justify-between gap-3 py-5">
        <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">{input?.title || 'Device player'}</h1>
        {input && <button className="flex shrink-0 items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm"
          onClick={() => setInput(undefined)}><X size={16} />Close</button>}
      </header>
      {finding ? <p role="status">Opening public HTTPS channel…</p> : input ? <>
        <div className="aspect-video max-h-[75dvh] min-h-52 overflow-hidden rounded-xl bg-black ring-1 ring-white/15">
          <LocalMedia source={input.url}>
            {url => <LiveEngine source={url} file={input.file} channelName={input.title} recording={input.recording}
              preferBrowserHls={input.directory} />}
          </LocalMedia>
        </div>
        <p className="mt-4 text-sm leading-6 text-zinc-400">
          {input.sample ? 'This 36-second HEVC test has two audio tracks. Switch from Dolby Digital Plus (440 Hz) to Dolby Digital (330 Hz) in Audio. ' : ''}
          {input.recording ? 'In Playback settings, try Software decoding or Convert clip on device for short files. Conversion uses extra memory and outputs up to 720p with stereo audio.' :
            'Choose Transcode live for compatible HLS streams to convert video and audio on this device. For audio alone, open Playback settings and choose Convert audio to AAC.'}
        </p>
      </> : <div className="grid items-start gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-zinc-950 p-6">
          <FileVideo className="mb-4 text-red-500" size={30} />
          <h2 className="text-xl font-semibold">Play a file</h2>
          <p className="mb-6 mt-2 text-sm leading-6 text-zinc-400">Choose a video or audio file. Playback stays on this device. Your file is never uploaded.</p>
          <input type="file" hidden ref={filePicker} onChange={event => {
            const file = event.target.files?.[0]
            if (file) openFile(file)
          }} />
          <button onClick={() => filePicker.current?.click()} className="w-full rounded-xl bg-primary py-3 font-semibold hover:brightness-110">Choose file</button>
          <button disabled={loading} onClick={sample} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 py-3 text-sm font-semibold hover:bg-white/15">
            <MonitorPlay size={17} />{loading ? 'Loading clip…' : 'Test HEVC and Dolby audio'}
          </button>
        </div>
        <form onSubmit={openUrl} className="rounded-2xl border border-white/10 bg-zinc-950 p-6">
          <Link2 className="mb-4 text-red-500" size={30} />
          <h2 className="text-xl font-semibold">Open a stream</h2>
          <p className="mb-5 mt-2 text-sm leading-6 text-zinc-400">Paste a media link. {httpPlayer
            ? <>For unencrypted public streams, <button type="button" className="text-white underline" onClick={() => setDestination(httpPlayer)}>open the HTTP player</button>. Keep private links here.</>
            : 'For HTTP streams, you can check whether the provider also serves the video securely.'}</p>
          {httpPlayer && previous && <button type="button" className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-3 text-sm font-semibold hover:bg-white/15"
            onClick={() => setDestination(httpPlayer + '#' + previous)}>
            <Play size={16} />Reopen {publicChannels.find(item => item.feed === previous)?.title || 'last HTTP channel'}
          </button>}
          <input name="address" type="url" required aria-label="Stream address" autoComplete="off" spellCheck={false}
            placeholder="https://…" className="w-full rounded-xl border border-white/15 bg-black p-3 text-sm" />
          <select name="mode" aria-label="Playback mode" className="mt-3 w-full rounded-xl border border-white/15 bg-black p-3 text-sm">
            <option value="live">Live stream</option>
            <option value="recording">Movie or episode</option>
          </select>
          <button className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 font-semibold text-black hover:bg-zinc-200">
            <Play size={16} fill="currentColor" />Play
          </button>
          <HttpOptions />
        </form>
      </div>}
      {error && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
    </section>
  )
}
