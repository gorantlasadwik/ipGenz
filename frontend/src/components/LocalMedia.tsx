'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, MonitorPlay, RotateCw } from 'lucide-react'
import { LiveEngine } from './LiveEngine'
import { PlayerSwitch } from './PlayerSwitch'
import { providerFailure } from '@/lib/provider-failure'
import { publicPlayerLink } from '@/lib/httpPlayer'
import { checkDirectoryStream, findDirectoryAlternatives, findSecureMedia, httpsCandidates, isHls, nativeHls, originalHttpUrl, publicPlaylist, tryDirectHttp } from '@/lib/secureMedia'

const extension = 'chrome-extension://llgghfochmkhcgkmmpnmkbmpbmmbneck'
const playerSite = 'https://ip-genz.vercel.app'
const mediaPath = '/__ipgenz_media/'

async function ownerId() {
  const sw = navigator.serviceWorker
  if (!sw || location.origin !== playerSite) throw new Error()
  await sw.register('/ipgenz-media.js')
  await sw.ready
  if (!sw.controller) await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(reject, 5000)
    sw.addEventListener('controllerchange', () => { clearTimeout(timer); resolve() }, { once: true })
  })
  const { port1, port2 } = new MessageChannel()
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(reject, 5000)
    port1.onmessage = event => {
      clearTimeout(timer)
      port1.close()
      resolve(event.data)
    }
    sw.controller?.postMessage('ipgenz-owner', [port2])
  })
}

function mediaSession(frame: Window, owner: string, source: URL) {
  const session = crypto.randomUUID()
  let requestedMedia = false
  let receivedMedia = false
  const base = location.origin + mediaPath + owner + '/' + session + '/'
  const files = new Map<string, string>()
  const names = new Map<string, string>()
  function register(address: URL) {
    if (address.origin !== source.origin) throw new Error()
    const existing = names.get(address.href)
    if (existing) return base + existing
    const ext = address.pathname.match(/\.([a-z0-9]{2,8})$/i)?.[1]?.toLowerCase()
    if (!ext) throw new Error()
    const key = crypto.randomUUID() + '.' + ext
    files.set(key, address.href)
    names.set(address.href, key)
    // Rolling HLS manifests can generate a new URL every few seconds.
    if (files.size > 4096) {
      const oldest = Array.from(files.keys())[1]
      names.delete(files.get(oldest)!)
      files.delete(oldest)
    }
    return base + key
  }

  const listener = (event: MessageEvent) => {
    const { data, ports } = event
    if (event.source !== navigator.serviceWorker.controller || data?.session !== session ||
        data.ipgenz !== 'read' || !ports[0]) return
    const target = ports[0]
    const url = files.get(data.key)
    if (!url) return target.postMessage({ error: true })
    // A provider may reject HEAD while serving GET normally.
    if (!data.head && url === source.href) requestedMedia = true
    const playlist = data.key.endsWith('.m3u8') && !data.head
    const request = { ipgenz: 'read', url, head: data.head, range: playlist ? null : data.range }
    if (!playlist) {
      frame.postMessage(request, extension, [target])
      return
    }
    const { port1, port2 } = new MessageChannel()
    target.onmessage = () => port1.postMessage('cancel')
    port1.onmessage = async ({ data: result }) => {
      try {
        if (result.error) throw new Error()
        const body = new Response(result.body)
        const manifest = await body.text()
        if (!manifest.startsWith('#EXTM3U')) throw new Error()
        const resolve = (path: string) => register(new URL(path, url))
        const rewritten = manifest.split(/\r?\n/).map(line => {
          if (!line.trim()) return ''
          if (!line.startsWith('#')) return resolve(line.trim())
          return line.replace(/URI="([^"]+)"/g, (_, path) => 'URI="' + resolve(path) + '"')
        }).join('\n')
        const stream = new Blob([rewritten]).stream()
        target.postMessage({ status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' }, body: stream }, [stream])
      } catch {
        target.postMessage({ error: true })
      } finally {
        port1.close()
        target.close()
      }
    }
    frame.postMessage(request, extension, [port2])
  }
  const url = register(source)
  navigator.serviceWorker.addEventListener('message', listener)
  return {
    url,
    get awaitingMedia() { return requestedMedia && !receivedMedia },
    receiving() { if (requestedMedia) receivedMedia = true },
    close: () => navigator.serviceWorker.removeEventListener('message', listener),
  }
}

type Props = { source: string; feed?: string; onClose?: () => void; children: (url: string) => ReactNode }

export function LocalMedia({ source, children, onClose, feed }: Props) {
  if (!/^http:\/\//i.test(source) || typeof window === 'undefined' || location.protocol !== 'https:') {
    return children(source)
  }
  return <HttpMedia key={source + (feed || '')} source={source} feed={feed} onClose={onClose}>{children}</HttpMedia>
}

// Keep the portable file independent of the user's account and stream URL.
// Only an unsigned public directory entry can be saved as a playlist.
function HttpChoice({ source, feed, onClose, check }: {
  source: string; feed: string; onClose?: () => void; check: (direct: boolean) => void
}) {
  const url = originalHttpUrl(source)
  const playlist = publicPlaylist(source, feed.startsWith('iptv-org:'))
  const web = publicPlayerLink(process.env.NEXT_PUBLIC_HTTP_PLAYER_ORIGIN, source, feed)
  const [ask, setAsk] = useState(!!web && !!url)
  const button = "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold hover:brightness-110"
  return (
    <div className="relative flex h-full w-full items-center justify-center bg-zinc-950 text-white">
      {onClose && <button onClick={onClose} className="absolute right-3 top-3 z-10 rounded-xl bg-zinc-800 px-4 py-2">Close</button>}
      <div className="max-h-full w-full max-w-lg overflow-y-auto px-4 py-3 text-center">
        {!url ? <p role="alert">Use a public HTTP media address without embedded sign-in details.</p> : <>
          <p className="mb-2 truncate text-xs font-semibold text-zinc-400">{url.host}</p>
          <h2 className="mb-2 text-lg font-semibold sm:text-2xl">Play HTTP with ipGenz</h2>
          <p className="mb-4 text-sm leading-5 text-zinc-300">
            {web ? (web.includes('#') ? 'Continue in this tab with the public HTTP player. Only the public channel ID goes with you.' :
              'Open the public HTTP player in this tab. For privacy, this stream address stays here. Choose a public channel there.') :
              'Most browsers block HTTP on this HTTPS page. You can check for a secure source or use the portable player.'}
          </p>
          <p className="mb-3 text-xs leading-5 text-amber-200">HTTP traffic can be read or changed on the network. Use public streams only.</p>
          {web && <button type="button" onClick={() => setAsk(true)} className={button}>
            <MonitorPlay size={17} />Open HTTP player
          </button>}
          {web && ask && <PlayerSwitch destination={web} source={source} onStay={() => setAsk(false)} />}
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-zinc-300">Portable player options</summary>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <a download="ipgenz-player.html" href="/ipgenz-player.html" className={button}>
                <Download size={16} />Download ipGenz player
              </a>
              {playlist && <a className="rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold hover:bg-white/20"
                download="ipgenz-channel.m3u" href={'data:audio/x-mpegurl;charset=utf-8,' + encodeURIComponent(playlist)}>Save channel M3U</a>}
            </div>
            <p className="mt-3 text-xs text-zinc-400">About 25 MB · No installation · Requires browser and provider support</p>
          </details>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button className="p-2 text-xs text-zinc-300 underline underline-offset-4" onClick={() => check(true)}>Try direct HTTP here</button>
            <button className="rounded-xl bg-white/10 px-4 py-3 text-sm font-semibold hover:bg-white/20"
              onClick={() => check(false)}>Check HTTPS options</button>
          </div>
        </>}
      </div>
    </div>
  )
}

// The extension runs only on explicit request. Normal playback, including
// upgraded HTTP entries, does not require a service worker or extension.
function HttpMedia({ source, children, feed = '', onClose }: Props) {
  const directory = feed.startsWith('iptv-org:')
  const [alternatives, setAlternatives] = useState<string[]>([])
  const [searching, setSearching] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [playable, setPlayable] = useState<string>()
  const [direct, setDirect] = useState(false)
  const [useExtension, setUseExtension] = useState(false)
  const [deviceIndex, setDeviceIndex] = useState(0)
  useEffect(() => {
    // Keep the original link available immediately, even if the provider
    // has an HTTPS mirror. Do not probe, substitute or contact a directory
    // until the viewer chooses an inline playback option.
    if (!attempt) return
    const ctrl = new AbortController()
    async function resolve() {
      const original = await (direct ? tryDirectHttp(source, ctrl.signal) : findSecureMedia(source, directory, ctrl.signal))
      if (ctrl.signal.aborted) return
      if (original || direct || !directory) return setPlayable(original)
      setSearching(true)
      const options = await findDirectoryAlternatives(feed, httpsCandidates(source, true), ctrl.signal)
      if (ctrl.signal.aborted) return
      setAlternatives(options)
      // Test one alternative automatically. The viewer can select any other
      // listed host, including native-only streams with restricted CORS.
      const result = options.length ? await checkDirectoryStream(options[0], ctrl.signal) : ''
      if (ctrl.signal.aborted) return
      setSearching(false)
      setPlayable(result)
    }
    void resolve()
    return () => ctrl.abort()
  }, [source, feed, directory, attempt, direct])

  function retry(useHttp: boolean) {
    setPlayable(undefined)
    setDeviceIndex(0)
    setDirect(useHttp)
    setAttempt(n => n + 1)
  }

  const candidates = httpsCandidates(source, directory)
  const upgrade = direct ? (deviceIndex === 0 && candidates.length ? source : undefined) : candidates[deviceIndex]
  const canTryDevice = playable === '' && !!upgrade && (!isHls(source) || nativeHls(document.createElement('video')))
  const device = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (!canTryDevice) return
    const timer = setTimeout(() => {
      if (device.current && device.current.readyState < 1) setDeviceIndex(i => i + 1)
    }, 9000)
    return () => clearTimeout(timer)
  }, [canTryDevice, upgrade])

  if (!attempt) return <HttpChoice source={source} feed={feed} check={retry} onClose={onClose} />

  if (playable && alternatives.includes(playable)) {
    return <div className="flex h-full w-full flex-col bg-black">
      <div className="flex shrink-0 items-center justify-between gap-2 bg-zinc-900 px-3 py-2 text-xs text-white">
        <span className="truncate">HTTPS alternative · {new URL(playable).hostname}</span>
        <button className="shrink-0 rounded-lg bg-white/10 px-3 py-1" onClick={() => {
          setDeviceIndex(candidates.length)
          setPlayable('')
        }}>Change stream</button>
      </div>
      <div className="min-h-0 flex-1">{children(playable)}</div>
    </div>
  }
  if (playable) return children(playable)
  if (useExtension) return <ExtensionMedia source={source} onClose={() => setUseExtension(false)}>{children}</ExtensionMedia>
  const playlist = publicPlaylist(source, directory)
  const desktopChrome = new URLSearchParams(location.search).get('legacyExtension') === '1'
    && location.origin === playerSite && /(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent)
    && !/Android|iPhone|iPad|Mobile/.test(navigator.userAgent)
  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black text-white">
      {onClose && <button onClick={onClose} className="absolute right-3 top-3 z-10 rounded-xl bg-zinc-800 px-4 py-2">Close</button>}
      {playable === undefined ? <p role="status" className="text-sm text-zinc-300">{direct ? 'Checking direct HTTP access…' : searching ? 'Checking matching public feeds…' : 'Checking for a secure stream…'}</p>
        : canTryDevice ? <video key={upgrade} ref={device} className="h-full w-full" controls playsInline autoPlay
          preload="metadata" src={upgrade} onError={() => setDeviceIndex(i => i + 1)} />
        : <div className="max-h-full max-w-lg overflow-auto px-5 py-4 text-center">
          <h2 className="text-lg font-semibold">{direct ? 'Direct HTTP unavailable' : 'No working HTTPS stream'}</h2>
          <p role="status" className="my-3 text-sm leading-5 text-zinc-300">
            {direct ? 'The browser could not read this stream. Browser restrictions, provider permissions or the connection may be blocking it.' :
              'Most browsers block HTTP inside this secure page. HTTP exposes your stream address and any sign-in details to the network.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm font-semibold">
            {alternatives.map((alternative, i) => <button key={alternative} onClick={() => setPlayable(alternative)}
              className="max-w-full truncate rounded-xl bg-zinc-800 px-4 py-3">HTTPS {i + 1} · {new URL(alternative).hostname}</button>)}
            <button className="rounded-xl bg-white px-4 py-3 text-black" onClick={() => {
              setPlayable(undefined); setAlternatives([]); setAttempt(0)
            }}>Back to original stream</button>
            {!direct && candidates.length > 0 && <button className="rounded-xl bg-zinc-800 px-4 py-3" onClick={() => retry(true)}>Try direct HTTP here</button>}
            <button className="rounded-xl bg-zinc-800 px-4 py-3" onClick={() => retry(false)}>Retry HTTPS</button>
            {playlist && <a download="ipgenz-channel.m3u" className="rounded-xl bg-zinc-800 px-4 py-3"
              href={'data:audio/x-mpegurl;charset=utf-8,' + encodeURIComponent(playlist)}>Save channel M3U</a>}
            {desktopChrome && <button className="rounded-xl bg-zinc-800 px-4 py-3" onClick={() => setUseExtension(true)}>Use optional HTTP extension</button>}
          </div>
        </div>}
    </div>
  )
}

function failureText(code: unknown) {
  if (typeof code === 'string' && /^http-\d{3}$/.test(code)) return 'The media host returned HTTP ' + code.slice(5) + '.'
  if (code === 'redirect') return 'Could not resolve the provider redirect. Check the local player update.'
  if (code === 'type') return 'The media host did not return video or audio.'
  if (code === 'timeout') return 'The media host did not respond in time.'
  return 'Lost the connection to the media host.'
}

function ExtensionMedia({ source, children, onClose }: Props) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<'checking' | 'missing' | 'permission' | 'error' | 'ready'>('checking')
  const [url, setUrl] = useState('')
  const [failure, setFailure] = useState('')
  const [unavailable, setUnavailable] = useState('')
  const [testing, setTesting] = useState(false)
  useEffect(() => {
    const element = frame.current!
    let active = true
    let session: ReturnType<typeof mediaSession> | undefined
    const timeout = setTimeout(() => setState('missing'), 2500)
    const receive = async (event: MessageEvent) => {
      if (event.origin !== extension || event.source !== element.contentWindow || !event.data?.ipgenz) return
      clearTimeout(timeout)
      try {
        const address = new URL(source)
        switch (event.data.ipgenz) {
          case 'hello':
            element.contentWindow!.postMessage({ ipgenz: 'connect', origin: address.origin }, extension)
            break
          case 'failure': {
            const reason = providerFailure(event.data.reason, session?.awaitingMedia ?? false)
            if (reason) {
              session?.close()
              setUnavailable(reason)
            } else setFailure(failureText(event.data.reason))
            break
          }
          case 'receiving':
            session?.receiving()
            setFailure('')
            break
          case 'permission':
            session?.close()
            session = undefined
            setState('permission')
            setFailure('')
            break
          case 'ready': {
            const id = await ownerId()
            if (!active || session) return
            session = mediaSession(element.contentWindow!, id, address)
            setUrl(session.url)
            setState('ready')
            break
          }
          case 'error': setState('error')
        }
      } catch {
        if (active) setState('error')
      }
    }
    window.addEventListener('message', receive)
    element.src = extension + '/reader.html'
    return () => {
      active = false
      session?.close()
      clearTimeout(timeout)
      window.removeEventListener('message', receive)
    }
  }, [attempt, source])

  function retry() {
    setTesting(false)
    setFailure('')
    setUnavailable('')
    setState('checking')
    setAttempt(n => n + 1)
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black text-white">
      <iframe ref={frame} key={attempt} title="ipGenz provider permission" referrerPolicy="no-referrer"
        className={state === 'permission' ? 'h-48 w-full max-w-md border-0' : 'hidden'} />
      {unavailable && !testing && (
        <div className="max-h-full max-w-lg overflow-y-auto px-5 py-4 text-center">
          <h2 className="text-lg font-semibold">Source unavailable</h2>
          <p role="alert" className="my-3 text-sm leading-5 text-zinc-300">{unavailable}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 text-sm font-semibold">
            <button onClick={retry} className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-black"><RotateCw size={16} />Try again</button>
            <button onClick={() => setTesting(true)} className="flex items-center gap-2 rounded-xl bg-zinc-800 px-4 py-3"><MonitorPlay size={16} />Play test clip</button>
          </div>
        </div>
      )}
      {testing && (
        <div className="flex h-full w-full flex-col">
          <div className="flex shrink-0 items-center justify-between gap-2 bg-zinc-900 px-4 py-2 text-xs">
            <span>65-second player test · Sample video from ipGenz</span>
            <button className="rounded-lg bg-zinc-700 px-3 py-2 font-semibold" onClick={() => setTesting(false)}>Back to source</button>
          </div>
          <div className="min-h-0 flex-1">
            <LiveEngine source={location.origin + '/demo/channel.ts'} channelName="ipGenz test clip" recording />
          </div>
        </div>
      )}
      {(state !== 'ready' || !!unavailable) && !testing && onClose && <button onClick={onClose} className="absolute right-3 top-3 rounded-xl bg-zinc-800 px-4 py-2">Close</button>}
      {state === 'ready' && !unavailable && children(url)}
      {state === 'ready' && !unavailable && failure && (
        <p role="status" className="pointer-events-none absolute inset-x-3 bottom-16 z-10 mx-auto w-fit rounded-lg bg-black/85 px-3 py-2 text-center text-sm text-amber-200">{failure}</p>
      )}
      {state === 'checking' && <p role="status">Connecting to the local player…</p>}
      {(state === 'missing' || state === 'error') && (
        <div className="max-h-full max-w-md overflow-y-auto px-5 py-4 text-center">
          <h2 className="mb-2 text-lg font-bold">{state === 'missing' ? 'Play HTTP media on this device' : 'Local player unavailable'}</h2>
          <p className="mb-4 text-sm leading-6 text-zinc-300">{state === 'missing'
            ? 'Extract the extension ZIP. In Chrome or Edge, open Extensions, enable Developer mode and choose Load unpacked. Select the extracted folder, then reconnect.'
            : 'Reload the page and check that the extension and site data are enabled. Choose an HTTPS source if this stream is unsupported.'}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 text-sm font-semibold">
            <a href="/ipgenz-local-player.zip" download className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-black"><Download size={16} />Get extension</a>
            <button onClick={retry}
              className="flex items-center gap-2 rounded-xl bg-zinc-800 px-4 py-3"><RotateCw size={16} />Reconnect</button>
          </div>
        </div>
      )}
    </div>
  )
}
