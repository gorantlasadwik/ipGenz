import { mediaURL, permission } from './media.js'

const site = 'https://ip-genz.vercel.app'
const main = document.querySelector('main')
const button = document.querySelector('button')
let provider
let approved = false
const reply = status => parent.postMessage({ ipgenz: status }, site)

async function authorize(host = provider) {
  const access = permission(host)
  const redirect = host.origin !== provider.origin
  if (!await chrome.permissions.contains(access)) {
    main.hidden = false
    document.querySelector('strong').textContent = host.host
    if (redirect) {
      document.querySelector('p').textContent = 'Your provider redirects playback to this media host. Only allow a host you trust. HTTP is unencrypted.'
      button.textContent = 'Allow media host'
    }
    reply('permission')
    button.onclick = async () => {
      try {
        if (await chrome.permissions.request(access)) await authorize(host)
        else button.textContent = 'Request access again'
      } catch {
        button.textContent = 'Request access again'
      }
    }
    return
  }
  main.hidden = true
  approved = true
  reply('ready')
}

function read(request, target) {
  const port = chrome.runtime.connect({ name: 'ipgenz-read' })
  let stream, resolvePull, closed = false
  const close = () => {
    if (closed) return
    closed = true
    resolvePull?.()
    port.disconnect()
    target.close()
  }
  const fail = () => {
    if (closed) return
    if (stream) stream.error(new Error('Media connection failed'))
    else target.postMessage({ error: true })
    close()
  }
  target.onmessage = close
  port.onDisconnect.addListener(fail)
  port.onMessage.addListener(data => {
    if (closed) return
    if (data.access) {
      approved = false
      void authorize(new URL(data.access)).catch(() => reply('error'))
      return fail()
    }
    if (data.error) {
      parent.postMessage({ ipgenz: 'failure', reason: data.error }, site)
      return fail()
    }
    if (data.status) reply('receiving')
    if (data.head) {
      target.postMessage(data)
      return close()
    }
    if (data.status) {
      const body = new ReadableStream({
        start(controller) { stream = controller },
        pull() {
          return new Promise(resolve => {
            resolvePull = resolve
            port.postMessage({ next: true })
          })
        },
        cancel: close,
      })
      target.postMessage({ ...data, body }, [body])
    } else if (data.done) {
      stream.close()
      close()
    } else {
      const bytes = atob(data.bytes)
      const buffer = new Uint8Array(bytes.length)
      for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i)
      stream.enqueue(buffer)
      resolvePull?.()
    }
  })
  port.postMessage(request)
}

window.addEventListener('message', event => {
  if (event.origin !== site || event.source !== parent || !event.data) return
  try {
    if (!provider && event.data.ipgenz === 'connect') {
      provider = new URL(event.data.origin)
      if (provider.protocol !== 'http:') return reply('error')
      void authorize().catch(() => reply('error'))
    } else if (approved && event.data.ipgenz === 'read' && event.ports[0]) {
      const url = mediaURL(event.data.url)
      if (url.origin !== provider.origin) throw new Error()
      read({ url: url.href, head: event.data.head, range: event.data.range }, event.ports[0])
    }
  } catch {
    if (event.ports[0]) event.ports[0].postMessage({ error: true })
    else reply('error')
  }
})
reply('hello')
