import test from 'node:test'
import assert from 'node:assert/strict'
import { mediaURL, redirectURL } from '../../extension/media.js'
import { fetchMedia } from '../../extension/transport.js'

const source = mediaURL('http://provider.example:8080/movie.mp4')
const signed = 'https://media.example/play?sig=temporary'
const options = { method: 'GET', headers: { Range: 'bytes=2050-' } }

function stub(t, hosts, target, mime = 'video/mp4') {
  const origin = 'chrome-extension://test'
  const listeners = new Set()
  const calls = []
  const event = {
    addListener(fn) { listeners.add(fn) },
    removeListener(fn) { listeners.delete(fn) },
  }
  globalThis.self = { location: { origin } }
  globalThis.chrome = {
    permissions: { contains: async ({ origins }) => hosts.includes(origins[0]) },
    webRequest: { onHeadersReceived: event },
  }
  t.after(() => {
    delete globalThis.self
    delete globalThis.chrome
    assert.equal(listeners.size, 0)
  })
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(url.href)
    assert.equal(opts.redirect, 'manual')
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.headers.Range, options.headers.Range)
    if (url.href === source.href) {
      const send = (initiator, value) => {
        for (const fn of listeners) fn({ url: url.href, initiator, statusCode: 302, method: 'GET',
          responseHeaders: [{ name: 'Location', value }] })
      }
      send('https://unrelated.example', 'http://localhost/ignored')
      setImmediate(() => send(origin, target))
      return { type: 'opaqueredirect' }
    }
    return new Response('ok', { status: 206, headers: { 'Content-Type': mime } })
  })
  return calls
}

const first = 'http://provider.example/*'
const both = [first, 'https://media.example/*']

test('request permission before following a redirect, without disclosing the signed path', async t => {
  const calls = stub(t, [first], signed)
  assert.deepEqual(await fetchMedia(source, options), { access: 'https://media.example' })
  assert.deepEqual(calls, [source.href])
})
test('approved redirect delivers the original range', async t => {
  const calls = stub(t, both, signed)
  const { response } = await fetchMedia(source, options)
  assert.equal(response.status, 206)
  assert.deepEqual(calls, [source.href, signed])
})
test('rejects a redirect cycle without replaying the request', async t => {
  const calls = stub(t, both, source.href)
  await assert.rejects(fetchMedia(source, options), /redirect/)
  assert.equal(calls.length, 1)
})
test('does not return a login page as media', async t => {
  stub(t, both, signed, 'text/html')
  await assert.rejects(fetchMedia(source, options), /type/)
})
test('rejects local, credentialed and insecure redirect destinations', () => {
  for (const host of ['127.1', '[::1]', '10.0.0.1', '192.168.0.1', '169.254.169.254',
    'localhost', 'router.local', 'user:secret@media.example', 'server.internal', '0x7f000001']) {
    assert.throws(() => redirectURL('http://' + host + '/media', source))
  }
  assert.throws(() => redirectURL('file:///test', source))
  assert.throws(() => redirectURL(source.href, new URL(signed)))
  assert.throws(() => mediaURL(signed))
})
