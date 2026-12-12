import { permission, redirectURL } from './media.js'

// fetch with manual redirects hides Location. Subscribe only during the
// approved request and only consume headers of this extension's own URL.
async function request(url, options) {
  const event = chrome.webRequest.onHeadersReceived
  let notify, timer
  const location = new Promise(resolve => { notify = resolve })
  function observe(details) {
    if (details.initiator !== self.location.origin || details.url !== url.href ||
        details.method !== options.method || ![301, 302, 303, 307, 308].includes(details.statusCode)) return
    const header = details.responseHeaders?.find(h => h.name.toLowerCase() === 'location')
    if (header?.value) notify(header.value)
  }
  event.addListener(observe, { urls: permission(url).origins, types: ['xmlhttprequest'] }, ['responseHeaders'])
  try {
    const response = await fetch(url, { ...options, redirect: 'manual', credentials: 'omit',
      cache: 'no-store', referrerPolicy: 'no-referrer' })
    if (response.type !== 'opaqueredirect') return { response }
    // Delivery of the extension event can follow completion of fetch.
    timer = setTimeout(() => notify(null), 1500)
    const next = await location
    if (!next) throw new Error('redirect')
    return { next: redirectURL(next, url) }
  } finally {
    clearTimeout(timer)
    event.removeListener(observe)
  }
}

export async function fetchMedia(source, options) {
  const visited = new Set()
  let url = source
  for (let hop = 0; hop <= 5; hop++) {
    if (visited.has(url.href)) break
    visited.add(url.href)
    if (!await chrome.permissions.contains(permission(url))) return { access: url.origin }
    const { next, response } = await request(url, options)
    if (next) {
      url = next
      continue
    }
    if (![200, 206].includes(response.status)) throw new Error('http-' + response.status)
    const mime = response.headers.get('content-type')?.split(';')[0].trim() || ''
    if (/^(text\/html|application\/(?:json|javascript))/i.test(mime) ||
        (hop && !/^(?:(?:audio|video)\/|application\/(?:octet-stream|vnd\.apple\.mpegurl|x-mpegurl|mp4|ogg)$|text\/vtt$)/i.test(mime))) {
      throw new Error('type')
    }
    return { response }
  }
  throw new Error('redirect')
}
