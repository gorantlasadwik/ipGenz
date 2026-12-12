import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { playlistSources, streamAddress } from '../src/portable/sources'
import { findPublicFeed, publicChannels, publicFeed, publicHttpStream, publicHttpsStream, publicPlayerLink,
  rememberPlayer, secureChannel, secureFeed, securePlayerLink, takePlayerReturn } from '../src/lib/httpPlayer'
import { resourceName } from '../src/portable/resources'
import { originalHttpUrl, directoryAlternatives, tryDirectHttp, findSecureMedia, httpsCandidates, isHls, nativeHls, preferNativeHls, publicPlaylist } from '../src/lib/secureMedia'

const address = 'http://live.example.org:1935/news/main.m3u8'
const secure = 'https://live.example.org/news/main.m3u8'
const securePort = 'https://live.example.org:1935/news/main.m3u8'

test('only public, unsigned HLS can also try the default TLS port', () => {
  assert.deepEqual(httpsCandidates(address, true), [secure, securePort])
  assert.deepEqual(httpsCandidates(address, false), [securePort])
  assert.deepEqual(httpsCandidates(address + '?key=x%2Fy', true), [securePort + '?key=x%2Fy'])
  assert.deepEqual(httpsCandidates('http://example.org:8080/movie.mp4', true), ['https://example.org:8080/movie.mp4'])
  assert.equal(isHls('https://example.org/play?output=m3u8'), true)
  assert.equal(isHls('https://example.org/movie.mp4?name=alt.m3u8'), false)
})

test('no probe or download for unsafe destinations or embedded authority credentials', () => {
  for (const url of ['bad', 'file:///stream', 'http://localhost/feed', 'http://127.0.0.1/live',
    'http://172.30.1.2/live', 'http://192.168.1.1/', 'http://[::1]/', 'http://name:password@example.org/live', secure]) {
    assert.deepEqual(httpsCandidates(url, true), [])
    assert.equal(publicPlaylist(url, true), undefined)
  }
})

test('offline handoff only contains one public channel', () => {
  assert.equal(publicPlaylist(address, true), '#EXTM3U\n#EXTINF:-1,ipGenz channel\n' + address + '\n')
  assert.equal(publicPlaylist(address, false), undefined)
  for (const suffix of ['?token=hidden', '#fragment', '\nhttp://other.example.org/']) {
    assert.equal(publicPlaylist(address + suffix, true), undefined)
  }
})

test('HTTP player is opt-in and passes only a public channel identifier', () => {
  const site = 'http://player.example.org/'
  const one = publicChannels[0]
  assert.equal(publicPlayerLink(undefined, one.url), undefined)
  for (const invalid of ['//example.org', 'https://example.org', 'http://a:b@example.org', site + '?to=evil', site + 'subpath', site + '#abc']) {
    assert.equal(publicPlayerLink(invalid, one.url), undefined)
  }
  assert.equal(publicPlayerLink(site, one.url), site + '#' + one.feed)
  assert.equal(publicPlayerLink(site, address, 'iptv-org:MyTV.in@HD'), site + '#MyTV.in@HD')
  assert.equal(publicPlayerLink(site, address, 'private-123'), site)
  assert.equal(publicPlayerLink(site, address + '?token=private', 'iptv-org:MyTV.in@HD'), site)
  assert.equal(publicPlayerLink(site, 'http://example.org/live/name/password/42.ts'), site)
  for (const invalid of ['http://example.org/', 'a.in@SD?secret', 'abc.in@HD#abc', 'a.in@SD\n', '//bad.com']) {
    assert.equal(publicFeed(invalid), '')
  }
})

test('public directory resolves IDs from the original feed and rejects common credential links', () => {
  const [channel] = playlistSources('#EXTM3U\n#EXTINF:-1 tvg-id="News.in@SD",News\n' + address)
  assert.equal(channel.feed, 'News.in@SD')
  assert.equal(publicHttpStream(channel.url)?.href, address)
  for (const invalid of ['http://example.org/player_api.php', 'http://user:pass@example.org/', 'http://example.org/live/user/pass/stream.ts',
    'http://example.org/series/u/p/1.mkv', address + '?access_token=abc', address + '#secret', 'http://127.0.0.1/live', secure]) {
    assert.equal(publicHttpStream(invalid), undefined)
  }
})

test('returning uses an allowlisted HTTPS section once, without storing provider or account data', () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const data = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    setItem: (key: string, value: string) => data.set(key, value),
    getItem: (key: string) => data.get(key) || null,
    removeItem: (key: string) => data.delete(key),
  } })
  try {
    for (const path of ['/live', '/movies', '/series', '/player']) {
      rememberPlayer(path + '/private-id', 'News.in@SD')
      assert.equal([...data.values()].join('').includes('private-id'), false)
      assert.deepEqual(takePlayerReturn(), { path, feed: 'News.in@SD' })
      assert.deepEqual(takePlayerReturn(), { path: '/player', feed: '' })
    }
    rememberPlayer('//other.example.org/', 'http://host.example/?secret')
    assert.deepEqual(takePlayerReturn(), { path: '/player', feed: '' })
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw new Error() } })
    rememberPlayer('/live', 'News.in@SD')
    assert.deepEqual(takePlayerReturn(), { path: '/player', feed: '' })
  } finally {
    if (saved) Object.defineProperty(globalThis, 'sessionStorage', saved)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  }
})

test('secure return only resolves a public HTTPS source from the fixed directory', async t => {
  const signal = new AbortController().signal
  const request = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, 'https://iptv-org.github.io/iptv/index.m3u')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    return new Response('#EXTM3U\n' + [address, 'https://192.168.1.22/live', secure + '?secret', secure]
      .map(link => '#EXTINF:-1 tvg-id="News.in@SD",News\n' + link).join('\n'))
  })
  assert.equal(securePlayerLink('//other.example.org'), 'https://ip-genz.vercel.app/player#return')
  assert.equal(secureFeed('#watch=https://other.example.org'), '')
  assert.equal(secureFeed('#return'), '')
  assert.equal(publicHttpsStream('https://user:pass@example.org'), undefined)
  assert.equal(await secureChannel('https://example.org', signal), undefined)
  assert.equal(await findPublicFeed(secure + '?secret', signal), '')
  assert.equal(request.mock.callCount(), 0)
  const id = await findPublicFeed(secure, signal)
  assert.equal(id, 'News.in@SD')
  const href = securePlayerLink(id)
  assert.equal(href, 'https://ip-genz.vercel.app/player#watch=News.in@SD')
  assert.equal((await secureChannel(secureFeed(new URL(href).hash), signal))?.url, secure)
  assert.equal(await findPublicFeed(address, signal), id)
})

test('native playback depends on reported HLS and presentation capabilities', () => {
  const webkit = { canPlayType: () => 'maybe', webkitPresentationMode: 'inline' } as unknown as HTMLVideoElement
  const noHls = { canPlayType: () => '' } as unknown as HTMLVideoElement
  assert.equal(nativeHls(noHls), false)
  assert.equal(preferNativeHls(noHls), false)
  assert.equal(preferNativeHls(webkit), true)
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'MediaSource')
  try {
    Object.defineProperty(globalThis, 'MediaSource', { value: class {}, configurable: true })
    assert.equal(preferNativeHls({ canPlayType: () => 'maybe' } as unknown as HTMLVideoElement), false)
  } finally {
    if (saved) Object.defineProperty(globalThis, 'MediaSource', saved)
    else Reflect.deleteProperty(globalThis, 'MediaSource')
  }
})

test('only accepts an actual HLS playlist, and does not send credentials or follow redirects', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push(url)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.redirect, 'error')
    return new Response(url === secure ? '<html>login</html>' : '#EXTM3U\n#EXTINF:10,\n1.ts')
  })
  assert.equal(await findSecureMedia(address, true, new AbortController().signal), securePort)
  assert.deepEqual(calls, [secure, securePort])
})

test('private file probe requests a range, never downgrades or changes host on failure', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push(url)
    assert.equal(new Headers(options.headers).get('Range'), 'bytes=0-1023')
    return new Response('data', { status: 206, headers: { 'content-type': 'video/mp4' } })
  })
  const url = 'http://vod.example.org:8080/path/movie.mp4'
  const expected = url.replace('http:', 'https:')
  assert.equal(await findSecureMedia(url, false, new AbortController().signal), expected)
  assert.deepEqual(calls, [expected])
})

test('switching channels cancels pending probes and never advances to the next port', async t => {
  const ctrl = new AbortController()
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', (url: string, options: RequestInit) => new Promise((_, reject) => {
    calls.push(url)
    options.signal!.addEventListener('abort', () => reject(new Error('cancelled')))
  }))
  const result = findSecureMedia(address, true, ctrl.signal)
  ctrl.abort()
  assert.equal(await result, '')
  assert.deepEqual(calls, [secure])
})

test('direct HTTP is opt-in and succeeds only after a readable response from the browser', async t => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push(url)
    assert.equal(options.credentials, 'omit')
    if (calls.length === 1) throw new TypeError('Mixed content')
    return new Response('#EXTM3U\n#EXTINF:10,\n1.ts')
  })
  const signal = new AbortController().signal
  assert.equal(await tryDirectHttp(address, signal), '')
  assert.equal(await tryDirectHttp(address, signal), address)
  assert.equal(await tryDirectHttp('http://localhost/test', signal), '')
  assert.deepEqual(calls, [address, address])
})

test('public alternatives are exact channel and feed matches with no private or flagged targets', () => {
  const entry = { channel: 'Example.tv', feed: 'HD', url: secure, labels: [] }
  const other = 'https://other.example.org/tv.m3u8'
  const entries = [entry, entry, { ...entry, url: other },
    { ...entry, feed: 'SD', url: 'https://wrong.org/tv.m3u8' },
    { ...entry, channel: 'Other', url: 'https://different.org/tv.m3u8' },
    { ...entry, labels: ['Geo-blocked'], url: 'https://flagged.org/tv.m3u8' },
    { ...entry, user_agent: 'special', url: 'https://headers.org/tv.m3u8' },
    ...['https://127.0.0.1/test.m3u8', 'https://u:p@example.org/stream.m3u8', address,
      'https://printer.local/stream.m3u8'].map(url => ({ ...entry, url }))]
  assert.deepEqual(directoryAlternatives(entries, 'iptv-org:Example.tv@HD', []), [secure, other])
  assert.deepEqual(directoryAlternatives(entries, 'iptv-org:Example.tv@HD', [secure]), [other])
  assert.deepEqual(directoryAlternatives(entries, 'Example.tv@HD', []), [])
})

test('the portable player preserves the original HTTP port, path and query without any probe', t => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected network request') })
  const original = address + '?format=hls&channel=a%2Fb'
  assert.equal(originalHttpUrl(original)?.href, original)
  assert.equal(streamAddress(original)?.href, original)
  assert.equal(request.mock.callCount(), 0)
})

test('a direct stream must point to a validated public HTTP destination', () => {
  for (const url of [secure, 'file:///video', 'javascript:alert(1)', 'http://viewer:test@example.org/stream',
    'http://127.1/video', 'http://example.localhost./live', 'http://host.internal:8800/stream',
    'http://trusted.example\\@other.example/path', address + '\n#EXTINF:123']) {
    assert.equal(originalHttpUrl(url), undefined)
    if (url !== secure) assert.equal(streamAddress(url), undefined)
  }
})

test('portable player opens the public M3U handoff with its original source', () => {
  const text = publicPlaylist(address, true)!
  assert.deepEqual(playlistSources(text), [{ title: 'ipGenz channel', url: address, recording: false }])
})

test('portable playlist import handles recordings, rejects unsafe URLs and does not rewrite HTTP', () => {
  const data = ['#EXTM3U', '#EXTINF:-1,Demo', address, '#EXTINF:-1,Repeat', address,
    '#EXTINF:-1,Movie', 'http://example.org/movie/1.mp4', '#EXTINF:-1,Show S01E02',
    'http://example.org/series/2.mkv', '#EXTINF:-1,Local', 'http://localhost:8080/live',
    '#EXTINF:-1,Private', 'https://u:p@example.org/media.ts'].join('\n')
  assert.deepEqual(playlistSources(data), [
    { title: 'Demo', url: address, recording: false },
    { title: 'Movie', url: 'http://example.org/movie/1.mp4', recording: true },
    { title: 'Show · S1 E2', url: 'http://example.org/series/2.mkv', recording: true },
  ])
})

test('portable player maps H.264, audio and audio filters to packaged decoder resources', () => {
  assert.equal(resourceName('decoder', 27), 'h264')
  assert.equal(resourceName('decoder', 86017), 'mp3')
  assert.equal(resourceName('decoder', 86056), 'eac3')
  assert.equal(resourceName('resampler'), 'resample')
  assert.equal(resourceName('stretchpitcher'), 'stretchpitch')
  assert.equal(resourceName('decoder', -1), undefined)
})
