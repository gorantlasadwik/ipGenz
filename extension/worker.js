import { mediaURL } from './media.js'
import { fetchMedia } from './transport.js'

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
        const headers = {}
        if (message.range && /^bytes=\d+-\d*$/.test(message.range)) headers.Range = message.range
        const timeout = setTimeout(() => abort.abort('timeout'), 16000)
        let result
        try {
          result = await fetchMedia(url, {
            method: message.head ? 'HEAD' : 'GET', signal: abort.signal, headers,
          })
        } finally {
          clearTimeout(timeout)
        }
        if (result.access) return port.postMessage({ access: result.access })
        const res = result.response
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
    } catch (error) {
      const reason = abort.signal.reason === 'timeout' ? 'timeout'
        : /^(redirect|type|http-\d{3})$/.test(error.message) ? error.message : 'network'
      if (!abort.signal.aborted || reason === 'timeout') port.postMessage({ error: reason })
      abort.abort()
    } finally {
      busy = false
    }
  })
})
