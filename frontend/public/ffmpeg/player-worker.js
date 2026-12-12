/* global importScripts, createFFmpegCore */
'use strict'

// One worker per playback session. It receives media bytes, never provider
// addresses, browser credentials or arbitrary command lines.
// A standalone player embeds the same core and its binary in the worker.
if (typeof createFFmpegCore === 'undefined') importScripts('./ffmpeg-core.js')
const core = self.bundledCore || createFFmpegCore()
const limit = 128 * 1024 * 1024
let tail = Promise.resolve()

async function convert({ id, kind, data }) {
  const ff = await core
  const fs = ff.FS
  const live = kind === 'segment'
  const subtitles = kind === 'subtitles'
  const output = subtitles ? 'captions.vtt' : live ? 'audio.ts' : 'compatible.mp4'
  const input = live ? 'input.ts' : '/source/media'
  const discard = name => { try { fs.unlink(name) } catch {} }
  let mounted = false
  try {
    if (live) {
      fs.writeFile(input, data)
    } else {
      // WORKERFS reads slices from the user's file without duplicating it
      // in the WASM heap. The output still needs bounded in-memory storage.
      fs.mkdir('/source')
      fs.mount(fs.filesystems.WORKERFS, { blobs: [{ name: 'media', data }] }, '/source')
      mounted = true
    }
    let last = -1
    ff.setProgress(({ progress }) => {
      const value = Math.min(99, Math.floor(progress * 100))
      if (!live && value > last && Number.isFinite(value)) {
        last = value
        self.postMessage({ id, progress: value })
      }
    })
    const common = ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file',
      '-threads', '1', ...(live ? ['-copyts', '-f', 'mpegts'] : []), '-i', input,
      '-map', '0:V:0?', '-map', '0:a?', '-map_metadata', '-1', '-map_chapters', '-1',
      '-c:a', 'aac', '-ac', '2', '-ar', '48000', '-b:a', '160k']
    const options = live
      ? ['-c:v', 'copy', '-mpegts_copyts', '1', '-muxdelay', '0', '-avoid_negative_ts', 'disabled',
        // Exclude the per-encode AAC priming packet before the input PTS.
        '-bsf:a', 'noise=drop=eq(n\\,0)', '-f', 'mpegts']
      : ['-c:v', 'libx264', '-threads', '1', '-preset', 'ultrafast', '-crf', '23',
        '-vf', "scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p",
        '-fs', String(limit), '-f', 'mp4']
    const result = subtitles
      ? ff.exec('-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file', '-i', input,
        '-map', '0:s:0', '-c:s', 'webvtt', '-f', 'webvtt', output)
      : ff.exec(...common, ...options, output)
    if (result !== 0) throw new Error('conversion')
    if (fs.stat(output).size >= limit - 1024 * 1024) {
      self.postMessage({ id, error: 'limit' })
      return
    }
    const bytes = fs.readFile(output)
    if (!bytes.length || (live && (bytes[0] !== 0x47 || bytes.length % 188))) throw new Error('empty')
    self.postMessage({ id, bytes }, [bytes.buffer])
  } finally {
    if (mounted) { fs.unmount('/source'); fs.rmdir('/source') }
    else if (live) discard(input)
    discard(output)
    ff.reset()
  }
}

self.onmessage = ({ data }) => {
  tail = tail.then(() => convert(data)).catch(() => {
    self.postMessage({ id: data.id, error: 'format' })
  })
}
