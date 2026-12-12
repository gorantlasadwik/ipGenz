// A single ordered reader for live HLS with independent MPEG-TS segments.
// Leave encryption, byte ranges, alternate renditions and fMP4 to libmedia.
export type Part = { seq: number; url: string; duration: number; init?: string }
type Variant = { url: string; label: string; height: number }
type Index = { parts: Part[]; target: number }
type Job = { part: Part; result?: Uint8Array; failed?: boolean; conversionFailed?: boolean; loading?: boolean }
type Convert = (bytes: Uint8Array) => Promise<Uint8Array>

const maxBytes = 24 * 1024 * 1024
const requestOptions = { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' } as const

function mediaUrl(path: string, base: string) {
  const url = new URL(path, base)
  // Some upgraded manifests still use absolute HTTP segment addresses.
  // Upgrade only when they resolve to the same verified HTTPS origin.
  if (url.username || url.password) throw new Error('Unsupported media URL')
  if (url.protocol === 'http:') {
    const origin = new URL(base)
    // Keep HTTP only within the original HTTP provider. Never downgrade
    // from HTTPS or follow a playlist onto another plaintext host.
    if (origin.protocol === 'https:') url.protocol = 'https:'
    if (url.origin !== origin.origin) throw new Error('Insecure media URL')
  } else if (url.protocol !== 'https:') throw new Error('Unsupported media URL')
  return url.href
}

function variants(text: string, base: string) {
  const list: Variant[] = []
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  lines.forEach((line, i) => {
    if (!line.startsWith('#EXT-X-STREAM-INF:')) return
    const next = lines[i + 1]
    if (!next || next.startsWith('#')) throw new Error('Missing variant')
    const height = line.match(/RESOLUTION=\d+x(\d+)/i)?.[1]
    const bandwidth = Number(line.match(/[:,]BANDWIDTH=(\d+)/)?.[1])
    const name = height ? height + 'p' : 'Source ' + (list.length + 1)
    list.push({ url: mediaUrl(next, base), height: Number(height) || 0, label: bandwidth ? name + ' · ' + (bandwidth / 1e6).toFixed(1) + ' Mbps' : name })
  })
  return list
}

export function parseIndex(text: string, base: string, independent = false): Index | undefined {
  // The FFmpeg path opens each segment separately. It can use new init
  // sections and reset timestamps at discontinuities. Never feed these to
  // the continuous transport-stream decoder.
  let init: string | undefined
  if (independent) {
    text = text.replace(/^#EXT-X-(?:KEY:METHOD=NONE|DISCONTINUITY)\s*$/gm, '')
  }
  if (!text.startsWith('#EXTM3U') || /^#EXT-X-(?:KEY|ENDLIST|BYTERANGE|GAP|PART|SKIP|DISCONTINUITY|I-FRAMES-ONLY|PLAYLIST-TYPE)(?::|\s*$)/m.test(text)) return
  const seq = Number(text.match(/^#EXT-X-MEDIA-SEQUENCE:(\d+)/m)?.[1])
  const target = Number(text.match(/^#EXT-X-TARGETDURATION:(\d+)/m)?.[1])
  if (!Number.isSafeInteger(seq) || !(target > 0 && target <= 30)) return
  const parts: Part[] = []
  let duration = 0
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (line.startsWith('#EXT-X-MAP:')) {
      const path = line.match(/^#EXT-X-MAP:URI="([^"]+)"$/)?.[1]
      if (!independent || !path) return
      init = mediaUrl(path, base)
    }
    if (line.startsWith('#EXTINF:')) duration = Number(line.slice(8).split(',')[0])
    if (!line || line.startsWith('#')) continue
    const url = mediaUrl(line, base)
    if ((!independent && !/\.(?:ts|m2ts|mts)$/i.test(new URL(url).pathname)) || !(duration > 0 && duration <= 30)) return
    parts.push({ seq: seq + parts.length, url, duration, ...(init && { init }) })
    duration = 0
  }
  if (parts.length) return { parts, target }
}

// Keep the deadline active through body reads, including on browsers
// without AbortSignal.any() or AbortSignal.timeout().
async function timed<T>(parent: AbortSignal, ms: number, read: (signal: AbortSignal, progress: () => void) => Promise<T>, idleMs = 0) {
  if (parent.aborted) throw new DOMException('Cancelled', 'AbortError')
  const ctrl = new AbortController()
  const abort = () => ctrl.abort()
  parent.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, ms)
  let idle: ReturnType<typeof setTimeout> | undefined
  const progress = () => {
    if (!idleMs) return
    clearTimeout(idle)
    idle = setTimeout(abort, idleMs)
  }
  try {
    progress()
    return await read(ctrl.signal, progress)
  } finally {
    clearTimeout(idle)
    clearTimeout(timer)
    parent.removeEventListener('abort', abort)
  }
}

function manifest(url: string, parent: AbortSignal) {
  return timed(parent, 10000, async signal => {
    const res = await fetch(url, { ...requestOptions, signal })
    if (!res.ok) throw new Error('Manifest unavailable')
    const text = await res.text()
    if (!text.startsWith('#EXTM3U') || text.length > 1024 * 1024) throw new Error('Unsupported manifest')
    return { text, base: res.url || url }
  })
}

type CountResponse = (finalUrl: string) => void

function download(url: string, parent: AbortSignal, count?: CountResponse) {
  // Keep a progressing transfer alive. Retry a silent connection sooner.
  return timed(parent, 35000, (signal, progress) => readSegment(url, signal, progress, count), 8000)
}

async function readSegment(url: string, signal: AbortSignal, progress: () => void, count?: CountResponse, independent = false) {
  const response = await fetch(url, { ...requestOptions, signal })
  if (response.status !== 200 || !response.body) throw new Error('Segment missing')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (value.length) progress()
      size += value.length
      if (size > maxBytes) throw new Error('Segment too large')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const data = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.length
  }
  if (!size || (!independent && (size < 188 || size % 188 || data[0] !== 0x47))) throw new Error('Incomplete segment')
  // Count only validated media, using the final response after redirects.
  if (!signal.aborted && response.url) count?.(response.url)
  return data
}

// Accept overlapping playlist snapshots. Only advance the cursor when all the
// bytes of the expected segment have been consumed, regardless of fetch order.
export class SegmentQueue {
  private jobs = new Map<number, Job>()
  private next: number
  private offset = 0
  private active = 0
  private closed = false
  private wake?: () => void
  private controller = new AbortController()
  private refresh?: ReturnType<typeof setTimeout>
  private gapSince = 0
  private latest = -1
  private retries = 0
  private delivered = 0
  private httpResponses = 0
  private httpsResponses = 0
  private firstRead = true
  private problem = ''
  private counters = new Map<number, number>()

  // A new MPEG-TS muxer starts at zero for each converted segment.
  // Renumber in delivery order so the demuxer sees one continuous stream.
  private continuePackets(bytes: Uint8Array) {
    for (let at = 0; at + 188 <= bytes.length; at += 188) {
      const pid = ((bytes[at + 1] & 31) << 8) | bytes[at + 2]
      if (pid === 0x1fff) continue
      const flags = bytes[at + 3]
      const last = this.counters.get(pid)
      const count = last === undefined ? flags & 15 : (last + ((flags & 16) ? 1 : 0)) & 15
      bytes[at + 3] = (flags & 240) | count
      this.counters.set(pid, count)
    }
  }
  private target: number

  constructor(index: Index, private fetchPart = download, private convert?: Convert, private independent = false) {
    const parts = index.parts
    this.target = index.target
    // Keep enough lead for one slow transfer, even with short segments.
    let start = parts.length
    let seconds = 0
    const lead = independent ? 30 : parts[0].url.startsWith('http:') ? Math.min(30, Math.max(16, this.target * 2.5)) : Math.max(10, this.target + 1)
    while (start > 0 && seconds < lead && parts.length - start < 8) {
      seconds += parts[--start].duration
    }
    this.next = parts[start].seq
    this.merge(index)
  }

  stats(decoderSeconds = 0) {
    let seconds = 0
    for (let i = this.next; this.jobs.get(i)?.result; i++) {
      const job = this.jobs.get(i)!
      seconds += job.part.duration * (i === this.next ? 1 - this.offset / job.result!.length : 1)
    }
    const transport = this.httpResponses || this.httpsResponses
      ? ' · Media responses ' + this.httpResponses + ' HTTP / ' + this.httpsResponses + ' HTTPS' : ''
    return this.delivered + ' segments' + transport + ' · ' + (seconds + decoderSeconds).toFixed(1) + 's buffered (est.) · ' + this.retries + ' fetch retries'
  }

  get error() { return this.problem }

  merge(index: Index) {
    if (this.closed) return
    this.target = index.target
    for (const part of index.parts) {
      this.latest = Math.max(this.latest, part.seq)
      if (part.seq < this.next || part.seq >= this.next + 20) continue
      const existing = this.jobs.get(part.seq)
      if (!existing) this.jobs.set(part.seq, { part })
      else if (!existing.result) existing.part = part // refreshed signed URI
    }
    this.pump()
    this.wake?.()
  }

  follow(url: string) {
    const poll = async () => {
      if (this.closed) return
      try {
        const { text, base } = await manifest(url, this.controller.signal)
        const index = parseIndex(text, base, this.independent)
        if (!index) return this.fail('The live format changed. Reopen the stream to continue.')
        this.merge(index)
      } catch {
        if (!this.closed) this.retries++
      }
      if (!this.closed) this.refresh = setTimeout(poll, this.interval())
    }
    this.refresh = setTimeout(poll, this.interval())
  }

  private interval() { return Math.max(700, Math.min(3000, this.target * 350)) }

  private pump() {
    if (this.closed) return
    let lead = 0
    let bytes = 0
    for (let seq = this.next; seq < this.next + 8 && this.active < 2; seq++) {
      const job = this.jobs.get(seq)
      if (!job || (seq >= this.next + 2 && (lead >= 24 || bytes >= maxBytes))) break
      lead += job.part.duration
      bytes += job.result?.length || 0
      if (job.loading || job.result || job.failed || job.conversionFailed) continue
      job.loading = true
      this.active++
      void this.fill(job)
    }
  }

  private async fill(job: Job) {
    try {
      for (let n = 0; n < 3 && !this.closed; n++) {
        try {
          const bytes = await this.fetchPart(job.part.url, this.controller.signal, finalUrl => {
            if (finalUrl.startsWith('http:')) this.httpResponses++
            if (finalUrl.startsWith('https:')) this.httpsResponses++
          })
          if (!bytes.length) throw new Error('Empty segment')
          if (this.closed) return
          // A conversion failure is not a network failure. Do not request
          // the same segment three times or feed unconverted bytes midstream.
          try {
            const result = this.convert ? await this.convert(bytes) : bytes
            if (!this.closed) job.result = result
          } catch {
            job.conversionFailed = true
          }
          return
        } catch {
          if (this.closed) return
          if (n === 2) { job.failed = true; return }
          this.retries++
          await new Promise(resolve => setTimeout(resolve, 350 * (n + 1)))
        }
      }
    } finally {
      this.active--
      job.loading = false
      this.wake?.()
      this.pump()
    }
  }

  private async readyJob(): Promise<Job & { result: Uint8Array } | number> {
    while (!this.closed) {
      const job = this.jobs.get(this.next)
      if (job?.conversionFailed) return this.fail('Audio conversion failed. Switch back to original audio.')
      if (job?.failed) return this.fail('A video segment could not be loaded. Playback stopped before skipping ahead.')
      if (job?.result) {
        // Start with two complete segments when available. Do not wait for
        // the provider to publish another if it offers only one.
        const next = this.jobs.get(this.next + 1)
        if (this.independent || !this.firstRead || !next || next.result || next.failed || next.conversionFailed) {
          this.firstRead = false
          this.gapSince = 0
          return { ...job, result: job.result }
        }
      }
      if (!this.gapSince) this.gapSince = Date.now()
      const loading = job?.loading || (this.firstRead && this.jobs.get(this.next + 1)?.loading)
      if (Date.now() - this.gapSince > Math.max(loading ? 40000 : 21000, this.target * 2500)) {
        return this.fail(this.latest > this.next && !job
          ? 'The provider skipped a segment. Reopen to join the live feed.'
          : 'The next video segment did not arrive. Try again to reconnect.')
      }
      await new Promise<void>(resolve => {
        const timer = setTimeout(() => this.wake?.(), 500)
        this.wake = () => { clearTimeout(timer); this.wake = undefined; resolve() }
      })
    }
    return -1048576 // libmedia END
  }

  private advance() {
    this.jobs.delete(this.next++)
    this.offset = 0
    this.delivered++
    this.pump()
  }

  async read(buffer: Uint8Array) {
    const job = await this.readyJob()
    if (typeof job === 'number' || this.closed) return -1048576
    if (this.convert && this.offset === 0) this.continuePackets(job.result)
    const n = Math.min(buffer.length, job.result.length - this.offset)
    buffer.set(job.result.subarray(this.offset, this.offset + n))
    this.offset += n
    if (this.offset === job.result.length) this.advance()
    return n
  }

  // A single consumer owns each ArrayBuffer before transferring it to FFmpeg.
  // Network prefetch continues while the worker converts this segment.
  async take() {
    const job = await this.readyJob()
    if (typeof job === 'number' || this.closed) return
    this.advance()
    return { part: job.part, bytes: job.result }
  }

  transport() {
    return { http: this.httpResponses, https: this.httpsResponses, retries: this.retries }
  }

  private fail(reason: string) {
    this.problem = reason
    this.close()
    return -1048576
  }

  close() {
    this.closed = true
    this.controller.abort()
    clearTimeout(this.refresh)
    this.jobs.clear()
    this.wake?.()
  }
}

export interface LiveInput {
  readonly ext: string
  readonly minBuffer: number
  open(): Promise<number>
  read(buffer: Uint8Array): Promise<number>
  stop(): Promise<void>
}

function fetchMedia(url: string, parent: AbortSignal, count?: CountResponse) {
  return timed(parent, 35000, (signal, progress) => readSegment(url, signal, progress, count, true), 8000)
}

export async function prepareQueue(url: string, selected: number, signal: AbortSignal, convert?: Convert, independent = false) {
  const master = await manifest(url, signal)
  if (/^#EXT-X-(?:SESSION-KEY:|CONTENT-STEERING:)/m.test(master.text)) return
  if (independent ? /^#EXT-X-MEDIA:(?=.*TYPE=AUDIO)(?=.*URI=)/m.test(master.text) : /^#EXT-X-MEDIA:/m.test(master.text)) return
  const list = variants(master.text, master.base)
  if (independent && selected < 0 && list.length) {
    // Prefer a modest rendition to leave time for the encoder.
    const cost = (h: number) => h ? Math.abs(h - 480) + Math.max(0, h - 540) : Infinity
    selected = list.reduce((best, item, i) => cost(item.height) < cost(list[best].height) ? i : best, 0)
  }
  const choice = list[selected] ? selected : 0
  const address = list[choice]?.url || url
  const media = list.length ? await manifest(address, signal) : master
  const initial = parseIndex(media.text, media.base, independent)
  if (!initial || signal.aborted) return
  const queue = new SegmentQueue(initial, independent ? fetchMedia : download, convert, independent)
  signal.addEventListener('abort', () => queue.close(), { once: true })
  queue.follow(address)
  let init: { url: string; bytes: Uint8Array } | undefined
  return {
    queue,
    target: initial.target,
    async take() {
      const item = await queue.take()
      if (!item || !item.part.init) return item
      if (init?.url !== item.part.init) init = { url: item.part.init, bytes: await fetchMedia(item.part.init, signal) }
      const length = init.bytes.length + item.bytes.length
      if (length > maxBytes) throw new Error('Segment too large')
      const bytes = new Uint8Array(length)
      bytes.set(init.bytes)
      bytes.set(item.bytes, init.bytes.length)
      return { part: item.part, bytes }
    },
    quality: { selected: choice, embedded: false, tracks: list.map(({ label }, id) => ({ label, id })) },
  }
}

export function asInput(Base: new () => object, queue: SegmentQueue): LiveInput {
  return new class extends Base {
    get ext() { return 'ts' }
    get minBuffer() { return 5 }
    async open() { return 0 }
    async read(buffer: Uint8Array) { return queue.read(buffer) }
    async seek() { return -1 }
    async size() { return BigInt(0) }
    async stop() { queue.close() }
  }()
}
