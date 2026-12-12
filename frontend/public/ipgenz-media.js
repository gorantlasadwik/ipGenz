// Media stays in Chrome. These unguessable paths never contain provider URLs.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('message', event => {
  if (event.data === 'ipgenz-owner') event.ports[0]?.postMessage(event.source.id)
})

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/__ipgenz_media/')) return
  event.respondWith(serve(event.request, url.pathname).catch(() => Response.error()))
})

async function serve(request, path) {
  const [, , owner, session, key] = path.split('/')
  if (request.mode === 'navigate' || !['GET', 'HEAD'].includes(request.method) ||
      !['', 'video', 'audio', 'track'].includes(request.destination)) return Response.error()
  const client = await self.clients.get(owner)
  if (!client || client.type !== 'window') return Response.error()
  const { port1, port2 } = new MessageChannel()
  const head = request.method === 'HEAD'
  const result = new Promise((resolve, reject) => {
    const cancel = () => { port1.postMessage('cancel'); reject(new Error()) }
    const timer = setTimeout(cancel, 24000)
    request.signal.addEventListener('abort', cancel, { once: true })
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      request.signal.removeEventListener('abort', cancel)
      port1.close()
      if (data.error || ![200, 206].includes(data.status)) return reject(new Error())
      resolve(data)
    }
  })
  client.postMessage({ ipgenz: 'read', session, key, head, range: request.headers.get('Range') }, [port2])
  const data = await result
  const headers = new Headers(data.headers)
  headers.set('Cache-Control', 'no-store')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Content-Security-Policy', "default-src 'none'; sandbox")
  return new Response(head ? null : data.body, { status: data.status, headers })
}
