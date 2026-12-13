import type { LiveInput } from './liveQueue'
import { resources, type PlayerResources } from '../../lib/playerResources'

// The pinned single-file build ships its worker code and WASM, but no declarations.
interface Stream {
  id: number
  index: number
  mediaType: string
  metadata: { language?: string; title?: string; lang?: string }
  codecparProxy: { codecId: number; width: number; height: number }
}

interface Rendition {
  lang?: string
  name?: string
  codec?: string
  height?: number
  bandwidth?: number
}

interface Renditions {
  list: Rendition[]
  selectedIndex: number
}

export interface Decoder {
  on(event: string, listener: () => void): void
  load(source: string | LiveInput | File, options: {
    isLive: boolean
    ext?: string
    http: { referrerPolicy: ReferrerPolicy }
    ioLoaderOptions: { retryCount: number }
  }): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  setPlaybackRate(rate:number): void
  getPlaybackRate(): number
  seek(time: bigint): Promise<void>
  getStats(): {
    videoFrameRenderCount: number
    videoFrameDropCount: number
    videoDropPacketCount: number
    audioFrameRenderCount: number
    videoDecodeErrorPacketCount: number
    videoStutter: number
    videoPacketQueueLength: number
    videoEncodeFramerate: number
  }
  getDuration(): bigint
  resume(): Promise<void>
  isSuspended(): boolean
  isHls(): boolean
  isDash(): boolean
  destroy(): Promise<void>
  readonly currentTime: bigint
  getStreams(): Stream[]
  getAudioList(): Promise<Renditions>
  getVideoList(): Promise<Renditions>
  getSubtitleList(): Promise<Renditions>
  getSelectedAudioStreamId(): number
  getSelectedSubtitleStreamId(): number
  selectAudio(id: number): Promise<void>
  selectVideo(id: number): Promise<void>
  selectSubtitle(id: number): Promise<void>
  setSubtitleEnable(enabled: boolean): void
  setVolume(value: number, immediate: boolean): void
  resize(width: number, height: number): void
}

interface StreamRef { index: number; disposition: number }
interface Options {
  container: HTMLElement
  wasmBaseUrl: string
  getWasm?: PlayerResources['getWasm']
  loop: boolean
  enableWorker: boolean
  enableHardware: boolean
  enableWebCodecs: boolean
  enableJitterBuffer: boolean
  jitterBufferMin: number
  jitterBufferMax: number
  checkUseMSE: () => boolean
  findBestStream?: (streams: StreamRef[], type: number) => StreamRef | undefined
}

export type TrackKind = 'audio' | 'quality' | 'captions'
export type Track = { id: number; label: string; streamIndex?: number }
export type TrackGroup = { tracks: Track[]; selected: number; embedded: boolean }
export type MediaInfo = Record<TrackKind, TrackGroup> & {
  width: number
  height: number
  video: string
}

const codecs: Record<number, string> = {
  1: 'MPEG-1', 2: 'MPEG-2', 12: 'MPEG-4', 27: 'H.264', 139: 'VP8', 167: 'VP9',
  173: 'HEVC', 226: 'AV1', 86016: 'MP2', 86017: 'MP3', 86018: 'AAC',
  86019: 'Dolby Digital', 86020: 'DTS', 86021: 'Vorbis', 86028: 'FLAC',
  86056: 'Dolby Digital Plus', 86076: 'Opus',
}

function language(code?: string) {
  if (!code || code === 'und') return ''
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code
  } catch {
    return code
  }
}

export async function readMedia(player: Decoder): Promise<MediaInfo> {
  const adaptive = player.isHls() || player.isDash()
  const [audio, captions, quality] = adaptive
    ? await Promise.all([player.getAudioList(), player.getSubtitleList(), player.getVideoList()])
    : []
  const streams = player.getStreams()
  const video = streams.find(s => s.mediaType === 'Video')?.codecparProxy

  function group(kind: 'Audio' | 'Subtitle', renditions?: Renditions): TrackGroup {
    const name = kind === 'Audio' ? 'Audio' : 'Caption'
    if (renditions?.list.length) {
      return {
        embedded: false,
        selected: renditions.selectedIndex,
        tracks: renditions.list.map((item, id) => ({
          id, label: item.name || language(item.lang) || name + ' ' + (id + 1),
        })),
      }
    }
    return {
      embedded: true,
      selected: kind === 'Audio' ? player.getSelectedAudioStreamId() : player.getSelectedSubtitleStreamId(),
      tracks: streams.filter(s => s.mediaType === kind).map((s, i) => {
        const label = s.metadata.title || language(s.metadata.language || s.metadata.lang) || name + ' ' + (i + 1)
        return { id: s.id, streamIndex: s.index, label: [label, codecs[s.codecparProxy.codecId]].filter(Boolean).join(' · ') }
      }),
    }
  }

  return {
    audio: group('Audio', audio),
    captions: group('Subtitle', captions),
    quality: {
      embedded: false,
      selected: quality?.selectedIndex ?? 0,
      tracks: (quality?.list || []).map((q, id) => ({
        id, label: [q.height ? q.height + 'p' : 'Source ' + (id + 1),
          q.bandwidth ? (q.bandwidth / 1e6).toFixed(1) + ' Mbps' : ''].filter(Boolean).join(' · '),
      })),
    },
    width: video?.width || 0,
    height: video?.height || 0,
    video: video ? codecs[video.codecId] || 'Video' : 'Audio only',
  }
}

export async function getDecoder() {
  // Preserve the vendor's worker URLs and function bodies through both Next bundlers.
  const runtime = resources.decoderUrl()
  const library = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ runtime)
  return library.default as {
    new (options: Options): Decoder
    IOLoader: { CustomIOLoader: new () => object }
  }
}

export function createDecoder(Player: Awaited<ReturnType<typeof getDecoder>>, container: HTMLElement,
  preferred: { audio?: number; captions?: number }, queued = false, software = false) {
  const options: Options = {
    container, wasmBaseUrl: location.origin + '/libmedia/wasm', getWasm: resources.getWasm,
    // Keep libmedia's playback pipeline in the local document. Its worker
    // threads can stall while opening a decoder under an opaque file origin.
    loop: false, enableWorker: location.protocol !== 'file:', enableHardware: !software, enableWebCodecs: !software,
    // Ordered live input has its own buffer. The decoder's catch-up mode
    // can crop packets and change playback rate when a batch arrives.
    enableJitterBuffer: !queued, jitterBufferMin: queued ? 5 : 2, jitterBufferMax: 8,
    // Keep audio independently decodable when switching from AAC to a Dolby track.
    checkUseMSE: () => false,
  }
  // HLS and DASH selectAudio() uses playlist indices. In-band tracks instead
  // need a stream selection when the demuxer starts at the live edge.
  if (preferred.audio !== undefined || preferred.captions !== undefined) {
    options.findBestStream = (streams, type) => {
      const kind = ['Video', 'Audio', 'Data', 'Subtitle'][type]
      const index = type === 1 ? preferred.audio : type === 3 ? preferred.captions : undefined
      const available = player.getStreams().filter(s => s.mediaType === kind)
      const candidates = streams.filter(raw => available.some(s => s.index === raw.index) && !(raw.disposition & 1024))
      return candidates.find(s => s.index === index) || candidates.find(s => s.disposition & 1) || candidates[0]
    }
  }
  const player = new Player(options)
  return player
}
