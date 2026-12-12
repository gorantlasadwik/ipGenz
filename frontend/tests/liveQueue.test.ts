import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { parseIndex, SegmentQueue, prepareQueue, asInput } from '../src/components/LiveEngine/liveQueue'
import { ahead, bufferedLiveConfig, LiveProgress, startupGoal } from '../src/components/LiveEngine/browserLive'
import { nextHeight, outputType } from '../src/components/LiveEngine/liveTranscode'

const url = 'https://example.org/tv.m3u8'
const playlist = (seq: number, count: number, suffix = '') =>
  ['#EXTM3U', '#EXT-X-TARGETDURATION:10', '#EXT-X-MEDIA-SEQUENCE:' + seq,
    ...Array.from({ length: count }, (_, i) => '#EXTINF:10,\n' + (seq + i) + '.ts' + suffix)].join('\n')
const index = (seq: number, count: number) => parseIndex(playlist(seq, count), url)!

test('live startup uses the contiguous range and leaves room for a late segment', () => {
  const ranges = { length: 2, start: (i: number) => [0, 11][i], end: (i: number) => [10, 32][i] }
  assert.equal(ahead(ranges, 1), 9)
  assert.equal(ahead(ranges, 10.5), 0)
  assert.equal(ahead(ranges, 11), 21)
  assert.equal(startupGoal(11, 30), 19.25)
  assert.equal(startupGoal(2, 6), 4.5)
  assert.equal(bufferedLiveConfig.maxLiveSyncPlaybackRate, 1)
  assert.equal(bufferedLiveConfig.liveMaxLatencyDurationCount, Infinity)
})

test('continuity measurements detect a clock loop, a skip and one long freeze, ignoring voluntary pauses', () => {
  const p = new LiveProgress()
  for (const n of [40, 40, 41, 42, 40, 43]) p.segment(n)
  assert.deepEqual([p.played, p.repeats, p.gaps], [5, 1, 2])
  p.sample(0, 15, 300, false)
  p.sample(100, 0, 301, false)
  p.sample(200, 2, 302, false)
  for (let tick = 300; tick <= 1500; tick += 100) p.sample(tick, 2, 302, false)
  p.sample(1600, 2, 302, true)
  p.sample(5600, 2, 302, false)
  assert.deepEqual([p.stutters, p.freezes, p.backwards, p.forwards], [1, 1, 1, 1])
})

test('live output advertises the encoded AVC profile and responds to processing pressure', () => {
  const header = new TextEncoder().encode('ftypmoovavcC\x01\x42\xc0\x1fmp4amoof')
  // Insert raw bytes since TextEncoder encodes non-ASCII as UTF-8.
  header.set([1, 66, 192, 31], 12)
  assert.equal(outputType(header).mime, 'video/mp4; codecs="avc1.42c01f,mp4a.40.2"')
  assert.equal(outputType(new TextEncoder().encode('ftypmoovmp4amoof')).label, 'AAC')
  assert.throws(() => outputType(new Uint8Array(1)))
  assert.equal(nextHeight(480, 6, 4), 480)
  assert.equal(nextHeight(480, 6, 5), 360)
  assert.equal(nextHeight(240, 6, 7), 240)
})

test('conversion prepends cached initialization media and keeps independent segments ordered', async t => {
  const ctrl = new AbortController()
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    calls.push(path)
    if (path === url) return new Response('#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1920x1080\nlarge.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=854x480\nsmall.m3u8')
    if (path.endsWith('small.m3u8')) return new Response(playlist(40, 2).replace(/\.ts/g, '.m4s')
      .replace('#EXTINF', '#EXT-X-MAP:URI="init.mp4"\n#EXT-X-KEY:METHOD=NONE\n#EXTINF'))
    return new Response(new Uint8Array([path.endsWith('init.mp4') ? 77 : id(path)]))
  })
  try {
    const input = await prepareQueue(url, -1, ctrl.signal, undefined, true)
    assert.equal(input?.quality.selected, 1)
    assert.deepEqual([...(await input!.take())!.bytes], [77, 40])
    assert.deepEqual([...(await input!.take())!.bytes], [77, 41])
    assert.equal(calls.filter(x => x.endsWith('init.mp4')).length, 1)
    const pending = input!.take()
    ctrl.abort()
    assert.equal(await pending, undefined)
  } finally { ctrl.abort() }
})

test('conversion rejects protected, partial, on-demand and byte-range inputs', () => {
  for (const tag of ['KEY:METHOD=AES-128,URI="key"', 'ENDLIST', 'BYTERANGE:20', 'PART:DURATION=1',
    'MAP:URI="init.mp4",BYTERANGE="200@0"']) {
    assert.equal(parseIndex(playlist(1, 2) + '\n#EXT-X-' + tag, url, true), undefined)
  }
})

test('absolute HTTP segments can use the same secure origin only', () => {
  const part = (origin: string) => playlist(1, 1).replace('1.ts', origin + '/1.ts')
  assert.equal(parseIndex(part('http://example.org'), url)?.parts[0].url, 'https://example.org/1.ts')
  assert.throws(() => parseIndex(part('http://example.org:8080'), url))
  assert.throws(() => parseIndex(part('http://other.example.org'), url))
})

test('cancelled live sessions cannot start another manifest request', async t => {
  const ctrl = new AbortController()
  ctrl.abort()
  const request = t.mock.method(globalThis, 'fetch')
  await assert.rejects(prepareQueue(url, 0, ctrl.signal), { name: 'AbortError' })
  assert.equal(request.mock.callCount(), 0)
})
const id = (key: string) => Number(new URL(key).pathname.slice(1).split('.')[0])
const chunk = async (queue: SegmentQueue, bytes = 1) => {
  const buffer = new Uint8Array(bytes)
  const n = await queue.read(buffer)
  assert.ok(n > 0)
  return [...buffer.slice(0,n)]
}

test('HTTP fallback preserves all three published segments and follows 120 overlapping updates', async () => {
  const windowAt = (seq: number) => parseIndex(playlist(seq, 3), 'http://example.org/live.m3u8')!
  const fetched: number[] = []
  const q = new SegmentQueue(windowAt(1), async key => {
    fetched.push(id(key))
    return new Uint8Array([id(key)])
  })
  try {
    for (let n = 1; n <= 120; n++) {
      q.merge(windowAt(n))
      assert.deepEqual(await chunk(q), [n])
    }
    assert.deepEqual(fetched.slice(0, 120), Array.from({ length: 120 }, (_, i) => i + 1))
  } finally { q.close() }
})

test('out of order downloads, partial reads and overlapping manifests deliver once in order', async () => {
  const calls: number[] = []
  let first!: (data: Uint8Array<ArrayBuffer>) => void
  const delayed = new Promise<Uint8Array<ArrayBuffer>>(r => { first = r })
  const q = new SegmentQueue(index(1, 3), async key => {
    const seq = id(key)
    calls.push(seq)
    if (seq === 2) return delayed
    return new Uint8Array([seq, seq])
  })
  const pending = chunk(q)
  q.merge(parseIndex(playlist(2, 3, '?new=1'), url)!)
  first(new Uint8Array([2, 2]))
  assert.deepEqual(await pending, [2])
  assert.deepEqual(await chunk(q), [2])
  assert.deepEqual(await chunk(q, 4), [3, 3])
  assert.deepEqual(await chunk(q, 4), [4, 4])
  assert.deepEqual(calls, [2, 3, 4])
  q.close()
})

test('do not skip a missing sequence or replay a stale playlist', async () => {
  const q = new SegmentQueue(index(10, 2), async key => new Uint8Array([id(key)]))
  assert.deepEqual(await chunk(q), [10])
  assert.deepEqual(await chunk(q), [11])
  q.merge(index(13, 2))
  q.merge(index(9, 3))
  const waiting = chunk(q)
  q.merge(index(12, 2))
  assert.deepEqual(await waiting, [12])
  assert.deepEqual(await chunk(q), [13])
  q.close()
})

test('retry a lost segment without advancing and unblock readers on close', async () => {
  let fail = true
  const q = new SegmentQueue(index(2, 2), async key => {
    if (fail) { fail = false; throw new Error() }
    return new Uint8Array([id(key)])
  })
  assert.deepEqual(await chunk(q), [2])
  assert.deepEqual(await chunk(q), [3])
  assert.match(q.stats(), /1 fetch retries/)
  const input = asInput(class {}, q)
  const pending = input.read(new Uint8Array(128))
  await input.stop()
  assert.equal(await pending, -1048576)
})

test('long windows and rotating URLs cannot wrap at 10 segments', async () => {
  const q = new SegmentQueue(index(0, 20), async key => new Uint8Array([id(key)]))
  for (let seq = 18; seq <= 70; seq++) {
    q.merge(parseIndex(playlist(seq - 5, 12, '?t=' + seq), url)!)
    assert.deepEqual(await chunk(q), [seq])
  }
  q.close()
})

test('leave advanced HLS features to the existing HLS decoder', () => {
  for (const tag of ['KEY:METHOD=AES-128', 'BYTERANGE:200', 'DISCONTINUITY', 'ENDLIST', 'PART:DURATION=1', 'MAP:URI="init.mp4"']) {
    assert.equal(parseIndex(playlist(1, 2) + '\n#EXT-X-' + tag, url), undefined)
  }
  assert.equal(parseIndex(playlist(1, 2).replace('.ts', '.m4s'), url), undefined)
})

test('preserve variant selection, buffer whole packets, and cancel manifest refresh', async t => {
  const ctrl = new AbortController()
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    calls.push(path)
    if (path === url) return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=300000\nlow.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=1920x1080,BANDWIDTH=5000000\nhigh.m3u8')
    if (path.endsWith('high.m3u8')) return new Response(playlist(50,2))
    const data = new Uint8Array(188)
    data[0] = 71
    data[1] = id(path)
    return new Response(data)
  })
  const input = await prepareQueue(url, 1, ctrl.signal)
  try {
    assert.equal(input?.quality.selected, 1)
    assert.deepEqual(await chunk(input!.queue, 2), [71, 50])
    assert.ok(!calls.some(c => c.endsWith('low.m3u8')))
  } finally { ctrl.abort() }
  assert.equal(await input!.queue.read(new Uint8Array(5)), -1048576)
})

test('browser-readable HTTP remains on the original port for HLS segments', () => {
  const base = 'http://example.org:8000/test/live.m3u8'
  assert.equal(parseIndex(playlist(1, 2), base)?.parts[0].url, 'http://example.org:8000/test/1.ts')
  assert.throws(() => parseIndex(playlist(1, 2).replace('1.ts', 'http://elsewhere.test/1.ts'), base))
})

test('a progressing 18-second transfer completes once without a timeout retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let body!: ReadableStreamDefaultController<Uint8Array>
  let signal!: AbortSignal
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    signal = init.signal!
    return new Response(new ReadableStream({ start(controller) { body = controller } }))
  })
  const q = new SegmentQueue(index(1, 1))
  try {
    for (const length of [64, 64, 60]) {
      t.mock.timers.tick(6000)
      assert.equal(signal.aborted, false)
      body.enqueue(new Uint8Array(length).fill(0x47))
      await new Promise<void>(resolve => setImmediate(resolve))
    }
    body.close()
    assert.equal(await q.read(new Uint8Array(188)), 188)
    assert.equal(fetch.mock.callCount(), 1)
    assert.match(q.stats(), /0 fetch retries/)
  } finally { q.close() }
})

test('an idle transfer retries the same segment without advancing the queue', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    requests.push(path)
    if (requests.length > 1) return new Response(new Uint8Array(188).fill(0x47))
    return new Promise<Response>((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(new DOMException('Timeout', 'AbortError')))
    })
  })
  const q = new SegmentQueue(index(3, 1))
  try {
    t.mock.timers.tick(8000)
    await new Promise<void>(resolve => setImmediate(resolve))
    t.mock.timers.tick(350)
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.deepEqual(requests.map(id), [3, 3])
    assert.equal(await q.read(new Uint8Array(188)), 188)
    assert.match(q.stats(), /1 fetch retries/)
  } finally { q.close() }
})

test('transcoded segments stay ordered when conversion times differ', async () => {
  let release!: () => void
  const blocked = new Promise<void>(resolve => { release = resolve })
  const q = new SegmentQueue(index(1, 2), async url => new Uint8Array([id(url)]), async data => {
    if (data[0] === 1) await blocked
    else release()
    return new Uint8Array([data[0] + 10])
  })
  assert.deepEqual(await chunk(q), [11])
  assert.deepEqual(await chunk(q), [12])
  q.close()
})

test('failed conversion stops playback without silently skipping or downloading again', async () => {
  let calls = 0
  const q = new SegmentQueue(index(1, 1), async () => { calls++; return new Uint8Array([1]) },
    async () => { throw new Error('conversion') })
  assert.equal(await q.read(new Uint8Array(1)), -1048576)
  assert.match(q.error, /conversion failed/)
  assert.equal(calls, 1)
})

test('independent muxer counters continue in sequence across converted segments', async () => {
  const q = new SegmentQueue(index(1, 2), async () => {
    const bytes = new Uint8Array(188 * 3)
    bytes.set([71, 1, 1, 0x1f])
    bytes.set([71, 1, 1, 0x2f], 188)
    bytes.set([71, 1, 2, 0x10], 376)
    return bytes
  }, async data => data)
  const first = await chunk(q, 564)
  const next = await chunk(q, 564)
  assert.deepEqual([first[3], first[191], first[379]], [0x1f, 0x2f, 0x10])
  assert.deepEqual([next[3], next[191], next[379]], [0x10, 0x20, 0x11])
  q.close()
})

test('inline transport stats count final validated segment responses without exposing addresses', async t => {
  const ctrl = new AbortController()
  const base = 'http://example.org:1935/live.m3u8'
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    if (path === base) return new Response(playlist(1, 2))
    const data = new Uint8Array(188)
    data[0] = 71
    const response = new Response(data)
    Object.defineProperty(response, 'url', { value: path.endsWith('1.ts') ? path : 'https://cdn.example.org/2.ts' })
    return response
  })
  try {
    const stream = await prepareQueue(base, 0, ctrl.signal)
    await chunk(stream!.queue, 188)
    assert.match(stream!.queue.stats(), /Media responses 1 HTTP \/ 1 HTTPS/)
    assert.doesNotMatch(stream!.queue.stats(), /example\.org/)
  } finally { ctrl.abort() }
})


import { frameBounds, frameScale } from '../src/lib/frameBounds'

test('automatic cropping ignores fades and one-sided shadows', () => {
  const data = new Uint8ClampedArray(100 * 60 * 4)
  assert.equal(frameBounds(data, 100, 60), undefined)
  for (let y = 6; y < 54; y++) data.fill(200, (100*y+10)*4, (100*y+90)*4)
  assert.deepEqual(frameBounds(data, 100, 60), { x: .1, y: .1 })
  for (let y = 6; y < 54; y++) data.fill(200, (100*y+90)*4, (100*y+100)*4)
  assert.deepEqual(frameBounds(data, 100, 60), { x: 0, y: .1 })
})

test('fill preserves proportions while stretch can change just one axis', () => {
  assert.deepEqual(frameScale('Fill', 1, 2, 0, 0), [2, 2])
  assert.deepEqual(frameScale('Stretch', 1, 2, 0, 0), [2, 1])
  assert.deepEqual(frameScale('Auto crop', 1, 1, .1, 0), [1.25,1.25])
  assert.deepEqual(frameScale('4:3', 1, 2, 0, 0), [4/3, 1])
})
