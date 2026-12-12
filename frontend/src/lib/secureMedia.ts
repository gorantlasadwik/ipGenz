// Every probe stays on the provider's hostname. Never send a stream URL to
// an upgrade service, and never follow a redirect during capability checks.
export function isHls(source: string) {
  try {
    const u = new URL(source)
    return /\.m3u8$/i.test(u.pathname) || /^(?:hls|m3u8)$/i.test(u.searchParams.get('output') || '')
  } catch { return false }
}

export function httpsCandidates(source: string, directory: boolean) {
  try {
    const u = new URL(source)
    if (u.protocol !== 'http:' || u.username || u.password || !u.hostname.includes('.') ||
        /(?:^|\.)localhost$|(?:\.local|\.internal|\.lan|\.home)\.?$|^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./i.test(u.hostname)) return []
    u.protocol = 'https:'
    const samePort = u.href
    // Public IPTV-org links may publish HTTP on a streaming port and TLS
    // on 443. Private providers keep their exact port and path.
    if (directory && u.port && !u.search && isHls(source)) {
      u.port = ''
      return [u.href, samePort]
    }
    return [samePort]
  } catch { return [] }
}

// Only unsigned entries in the public directory get a downloadable link.
// Never write private provider URLs or access tokens to disk.
export function publicPlaylist(source: string, directory: boolean) {
  if (!directory || !httpsCandidates(source, directory).length) return
  const u = new URL(source)
  if (u.search || u.hash || /[\r\n]/.test(source)) return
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

export async function findSecureMedia(source: string, directory: boolean, stop: AbortSignal) {
  for (const candidate of httpsCandidates(source, directory)) {
    if (stop.aborted) break
    const ctrl = new AbortController()
    const abort = () => ctrl.abort()
    stop.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 4500)
    try {
      if (await probe(candidate, ctrl.signal) && !stop.aborted) return candidate
    } catch {
      // TLS and CORS vary per host. Never log a signed stream address.
    } finally {
      clearTimeout(timer)
      stop.removeEventListener('abort', abort)
    }
  }
  return ''
}
