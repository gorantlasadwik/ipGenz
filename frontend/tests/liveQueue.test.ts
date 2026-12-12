import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { parseIndex, SegmentQueue, prepareQueue, asInput } from '../src/components/LiveEngine/liveQueue'

const url = 'https://example.org/tv.m3u8'
const playlist = (seq: number, count: number, suffix = '') =>
  ['#EXTM3U', '#EXT-X-TARGETDURATION:10', '#EXT-X-MEDIA-SEQUENCE:' + seq,
    ...Array.from({ length: count }, (_, i) => '#EXTINF:10,\n' + (seq + i) + '.ts' + suffix)].join('\n')
const index = (seq: number, count: number) => parseIndex(playlist(seq, count), url)!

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
