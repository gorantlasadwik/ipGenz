import { mediaURL, permission } from './media.js'

// A port lives for one request. The decoder pulls bytes at its own pace.
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'ipgenz-read' || port.sender?.id !== chrome.runtime.id ||
      port.sender.url !== chrome.runtime.getURL('reader.html')) return port.disconnect()
  const abort = new AbortController()
  let reader
  let started = false
  let busy = false
  port.onDisconnect.addListener(() => abort.abort())
  port.onMessage.addListener(async message => {
    if (busy || abort.signal.aborted) return
    busy = true
    try {
      if (!started) {
        started = true
        const url = mediaURL(message.url)
        if (!await chrome.permissions.contains(permission(url))) throw new Error()
        const headers = {}
        if (message.range && /^bytes=\d+-\d*$/.test(message.range)) headers.Range = message.range
        const res = await fetch(url, {
          method: message.head ? 'HEAD' : 'GET', signal: abort.signal,
          credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', headers,
        })
        const destination = new URL(res.url)
        if (destination.origin !== url.origin || ![200, 206].includes(res.status) ||
            /^(text\/html|application\/(?:json|javascript))/i.test(res.headers.get('content-type') || '')) throw new Error()
        const info = {}
        for (const key of ['content-length', 'content-range', 'accept-ranges', 'content-type']) {
          const value = res.headers.get(key)
          if (value && !(key === 'content-length' && res.headers.has('content-encoding'))) info[key] = value
        }
        reader = res.body?.getReader()
        port.postMessage({ status: res.status, headers: info, head: !!message.head })
      } else if (message.next && reader) {
        const { done, value } = await reader.read()
        if (done) return port.postMessage({ done: true })
        // Chrome extension messaging can use JSON. Keep intermediate strings bounded.
        const chunks = []
        for (let i = 0; i < value.length; i += 24576) {
          chunks.push(btoa(String.fromCharCode(...value.subarray(i, i + 24576))))
        }
        port.postMessage({ bytes: chunks.join('') })
      }
    } catch {
      if (!abort.signal.aborted) port.postMessage({ error: true })
      abort.abort()
    } finally {
      busy = false
    }
  })
})
