import { gunzipSync } from 'fflate'
import type { PlayerResources } from '../lib/playerResources'

// Codec IDs used by the pinned libmedia player. The portable build carries
// one single-threaded WASM variant per codec, including its audio filters.
const codecs: Record<number, string> = {
  2: 'mpeg2video', 3: 'h261', 4: 'h263', 5: 'rv', 6: 'rv', 7: 'mjpeg', 12: 'mpeg4',
  14: 'msmpeg4', 15: 'msmpeg4', 16: 'msmpeg4', 17: 'wmv', 18: 'wmv', 19: 'h263',
  20: 'h263', 24: 'dvvideo', 27: 'h264', 30: 'theora', 61: 'png', 68: 'rv', 69: 'rv',
  70: 'wmv', 71: 'wmv', 78: 'bmp', 96: 'tiff', 97: 'gif', 139: 'vp8', 167: 'vp9',
  171: 'webp', 173: 'hevc', 196: 'vvc', 225: 'av1',
  86017: 'mp3', 86018: 'aac', 86019: 'ac3', 86020: 'dca', 86021: 'vorbis',
  86022: 'dvaudio', 86023: 'wma', 86024: 'wma', 86028: 'flac', 86036: 'ra', 86051: 'speex',
  86052: 'wma', 86053: 'wma', 86054: 'wma', 86056: 'eac3', 86057: 'ra', 86073: 'ra', 86076: 'opus',
}

export function resourceName(type: string, id = 0) {
  if (type === 'resampler') return 'resample'
  if (type === 'stretchpitcher') return 'stretchpitch'
  if (type !== 'decoder') return
  if (id >= 65536 && id <= 65572) return 'pcm'
  if (id >= 69632 && id <= 69683) return 'adpcm'
  return codecs[id]
}

function unpack(name: string) {
  const data = document.getElementById('asset-' + name)?.textContent
  if (!data) throw new Error('Missing player resource')
  const bytes = atob(data)
  const buffer = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i)
  return gunzipSync(buffer).buffer as ArrayBuffer
}

let runtime: string | undefined
export const resources: PlayerResources = {
  decoderUrl() {
    return runtime ??= URL.createObjectURL(new Blob([unpack('player')], { type: 'text/javascript' }))
  },
  getWasm(type, id) {
    const name = resourceName(type, id)
    return name ? unpack(name) : null
  },
  conversionWorker() {
    const wasm = document.getElementById('asset-ffmpeg')!.textContent
    const url = URL.createObjectURL(new Blob([
      unpack('core'),
      '\nself.bundledCore = fetch("data:application/gzip;base64,', wasm, '")',
      '.then(r => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())',
      '.then(wasmBinary => createFFmpegCore({wasmBinary}));\n',
      unpack('worker'),
    ], { type: 'text/javascript' }))
    try { return new Worker(url) } finally { URL.revokeObjectURL(url) }
  },
}
