// A provider upgrade stays on the same hostname. Public directory
// alternatives are selected separately by exact channel and feed ID.
export function isHls(source: string) {
  try {
    const u = new URL(source)
    return /\.m3u8$/i.test(u.pathname) || /^(?:hls|m3u8)$/i.test(u.searchParams.get('output') || '')
  } catch { return false }
}

// Validate once before offering a top-level navigation. Never construct a
// third-party redirect URL or put media links in ipGenz query parameters.
export function originalHttpUrl(source: string) {
  try {
    if (!/^http:\/\//i.test(source) || /[\\\r\n\t]/.test(source)) return
    const u = new URL(source)
    const host = u.hostname.replace(/\.$/, '')
    if (u.protocol !== 'http:' || u.username || u.password || !host.includes('.') ||
        /(?:^|\.)(?:localhost|local|internal|lan|home)$|^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./i.test(host)) return
    return u
  } catch { return }
}

export function httpsCandidates(source: string, directory: boolean) {
  const u = originalHttpUrl(source)
  if (!u) return []
  u.protocol = 'https:'
  const samePort = u.href
  // Public IPTV-org links may publish HTTP on a streaming port and TLS
  // on 443. Private providers keep their exact port and path.
  if (directory && u.port && !u.search && isHls(source)) {
    u.port = ''
    return [u.href, samePort]
  }
  return [samePort]
}

// Only unsigned entries in the public directory get a downloadable link.
// Never write private provider URLs or access tokens to disk.
export function publicPlaylist(source: string, directory: boolean) {
  if (!directory) return
  const u = originalHttpUrl(source)
  if (!u || u.search || u.hash) return
  return '#EXTM3U\n#EXTINF:-1,ipGenz channel\n' + u.href + '\n'
}

export function nativeHls(video: HTMLVideoElement) {
  return !!(video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL'))
}

export function preferNativeHls(video: HTMLVideoElement) {
  return nativeHls(video) && ('webkitSupportsPresentationMode' in video ||
    'webkitPresentationMode' in video || typeof MediaSource === 'undefined')
}

async function probe(candidate: string, signal: AbortSignal) {
  const hls = isHls(candidate)
  const res = await fetch(candidate, {
    signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    headers: hls ? {} : { Range: 'bytes=0-1023' },
  })
  const mime = res.headers.get('content-type')?.split(';')[0].trim() || ''
  const reader = res.body?.getReader()
  if (!reader) return false
  try {
    if (![200, 206].includes(res.status) || /^(?:text\/html|application\/(?:json|javascript))/i.test(mime)) return false
    if (!hls && !/^(?:(?:audio|video)\/|application\/(?:octet-stream|mp4|ogg))/i.test(mime)) return false
    const prefix = new Uint8Array(16)
    let length = 0
    while (length < prefix.length) {
      const { done, value } = await reader.read()
      if (done) break
      const n = Math.min(prefix.length - length, value.length)
      prefix.set(value.subarray(0, n), length)
      length += n
    }
    return hls ? new TextDecoder().decode(prefix).trimStart().startsWith('#EXTM3U') : length > 0
  } finally {
    void reader.cancel().catch(() => {})
  }
}

export function findSecureMedia(source: string, directory: boolean, stop: AbortSignal) {
  return firstReadable(httpsCandidates(source, directory), stop)
}

// Only called after the viewer requests an unencrypted connection. The
// browser still enforces its own mixed-content, CORS and network policies.
export function tryDirectHttp(source: string, stop: AbortSignal) {
  return firstReadable(originalHttpUrl(source) ? [source] : [], stop)
}

async function firstReadable(candidates: string[], stop: AbortSignal) {
  for (const candidate of candidates) {
    if (stop.aborted) break
    const ctrl = new AbortController()
    const abort = () => ctrl.abort()
    stop.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 4500)
    try {
      if (await probe(candidate, ctrl.signal) && !ctrl.signal.aborted) return candidate
    } catch {
      // TLS and CORS vary per host. Never log a signed stream address.
    } finally {
      clearTimeout(timer)
      stop.removeEventListener('abort', abort)
    }
  }
  return ''
}

// Download the public directory without sending the chosen channel, provider
// URL or user identifiers. Only the public feed identifier is matched locally.
export function directoryAlternatives(entries: unknown, feed: string, skip: string[]) {
  if (!Array.isArray(entries) || !feed.startsWith('iptv-org:')) return []
  const key = feed.slice('iptv-org:'.length)
  const choices = new Set<string>()
  for (const item of entries) {
    if (!item?.channel || !item.feed || item.channel + '@' + item.feed !== key ||
      item.labels?.length || item.referrer || item.user_agent || typeof item.url !== 'string') continue
    try {
      const url = new URL(item.url)
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !isHls(url.href) || !url.hostname.includes('.') || !/[a-z]$/i.test(url.hostname) ||
          /\.(?:localhost|local|internal|lan|home)$/i.test(url.hostname) || skip.includes(url.href)) continue
      choices.add(url.href)
      if (choices.size === 4) break
    } catch { /* Ignore malformed directory items. */ }
  }
  return [...choices]
}

let directoryCache: { entries: unknown; until: number } | undefined

export async function findDirectoryAlternatives(feed: string, skip: string[], stop: AbortSignal) {
  if (stop.aborted || !feed.startsWith('iptv-org:')) return []
  if (directoryCache && directoryCache.until > Date.now()) {
    return directoryAlternatives(directoryCache.entries, feed, skip)
  }
  const ctrl = new AbortController()
  const abort = () => ctrl.abort()
  const timer = setTimeout(abort, 6500)
  stop.addEventListener('abort', abort, { once: true })
  try {
    const res = await fetch('https://iptv-org.github.io/api/streams.json', {
      signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    })
    if (!res.ok) return []
    const entries: unknown = await res.json()
    if (!Array.isArray(entries) || ctrl.signal.aborted) return []
    directoryCache = { entries, until: Date.now() + 15 * 60 * 1000 }
    return directoryAlternatives(entries, feed, skip)
  } catch { return [] } finally {
    clearTimeout(timer)
    stop.removeEventListener('abort', abort)
  }
}

export function checkDirectoryStream(candidate: string, stop: AbortSignal) {
  return firstReadable([candidate], stop)
}
