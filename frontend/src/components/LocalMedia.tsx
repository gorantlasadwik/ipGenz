'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Download, MonitorPlay, RotateCw } from 'lucide-react'
import { LiveEngine } from './LiveEngine'
import { providerFailure } from '@/lib/provider-failure'
import { findSecureMedia, httpsCandidates, isHls, nativeHls, publicPlaylist } from '@/lib/secureMedia'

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

type Props = { source: string; directory?: boolean; onClose?: () => void; children: (url: string) => ReactNode }

export function LocalMedia({ source, children, onClose, directory = false }: Props) {
  if (!/^http:\/\//i.test(source) || typeof window === 'undefined' || location.protocol !== 'https:') {
    return children(source)
  }
  return <HttpMedia key={source} source={source} directory={directory} onClose={onClose}>{children}</HttpMedia>
}

// The extension runs only on explicit request. Normal playback, including
// upgraded HTTP entries, does not require a service worker or extension.
function HttpMedia({ source, children, directory = false, onClose }: Props) {
  const [attempt, setAttempt] = useState(0)
  const [secure, setSecure] = useState<string>()
  const [useExtension, setUseExtension] = useState(false)
  const [deviceIndex, setDeviceIndex] = useState(0)
  useEffect(() => {
    const ctrl = new AbortController()
    void findSecureMedia(source, directory, ctrl.signal).then(result => {
      if (!ctrl.signal.aborted) setSecure(result)
    })
    return () => ctrl.abort()
  }, [source, directory, attempt])

  const upgrade = httpsCandidates(source, directory)[deviceIndex]
  const canTryDevice = secure === '' && !!upgrade && (!isHls(source) || nativeHls(document.createElement('video')))
  const device = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (!canTryDevice) return
    const timer = setTimeout(() => {
      if (device.current && device.current.readyState < 1) setDeviceIndex(i => i + 1)
    }, 9000)
    return () => clearTimeout(timer)
  }, [canTryDevice, upgrade])

  if (secure) return children(secure)
  if (useExtension) return <ExtensionMedia source={source} onClose={() => setUseExtension(false)}>{children}</ExtensionMedia>
  const playlist = publicPlaylist(source, directory)
  const desktopChrome = location.origin === playerSite && /(?:Chrome|Chromium|Edg)\//.test(navigator.userAgent)
    && !/Android|iPhone|iPad|Mobile/.test(navigator.userAgent)
  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black text-white">
      {onClose && <button onClick={onClose} className="absolute right-3 top-3 z-10 rounded-xl bg-zinc-800 px-4 py-2">Close</button>}
      {secure === undefined ? <p role="status" className="text-sm text-zinc-300">Checking for a secure stream…</p>
        : canTryDevice ? <video key={upgrade} ref={device} className="h-full w-full" controls playsInline autoPlay
          preload="metadata" src={upgrade} onError={() => setDeviceIndex(i => i + 1)} />
        : <div className="max-h-full max-w-lg overflow-auto px-5 py-4 text-center">
          <h2 className="text-lg font-semibold">Secure stream unavailable</h2>
          <p role="status" className="my-3 text-sm leading-5 text-zinc-300">
            This source uses HTTP. Your browser needs a working HTTPS stream here. Try another source or ask the provider for an HTTPS link.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm font-semibold">
            <button className="rounded-xl bg-white px-4 py-3 text-black" onClick={() => {
              setSecure(undefined); setDeviceIndex(0); setAttempt(n => n + 1)
            }}>Retry HTTPS</button>
            {playlist && <a download="ipgenz-channel.m3u" className="rounded-xl bg-zinc-800 px-4 py-3"
              href={'data:audio/x-mpegurl;charset=utf-8,' + encodeURIComponent(playlist)}>Download M3U for VLC</a>}
            {desktopChrome && <button className="rounded-xl bg-zinc-800 px-4 py-3" onClick={() => setUseExtension(true)}>Use optional HTTP extension</button>}
          </div>
          {playlist && <p className="mt-3 text-xs text-zinc-400">Open the M3U in a separate player to stream directly over unencrypted HTTP.</p>}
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
