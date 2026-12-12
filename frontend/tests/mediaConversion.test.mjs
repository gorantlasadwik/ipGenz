import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'

const require = createRequire(import.meta.url)
const createCore = require('@ffmpeg/core')
const workerScript = readFileSync(new URL('../public/ffmpeg/player-worker.js', import.meta.url), 'utf8')

// The browser-only build needs the worker's location and synchronous File
// slices. Use actual bundled WASM and the exact worker commands in these tests.
globalThis.self = { location: { href: 'https://example.org/ffmpeg/player-worker.js' } }
globalThis.FileReaderSync = class {
  readAsArrayBuffer(blob) { return blob.data.buffer }
}
function file(data) {
  return { data, size: data.length, slice: (start, end) => file(data.slice(start, end)) }
}

const core = await createCore({ wasmBinary: readFileSync(require.resolve('@ffmpeg/core/wasm')) })
let messages = []
core.setLogger(({ message }) => messages.push(message))
function fixture(command, output) {
  messages = []
  assert.equal(core.exec('-v', 'error', ...command, output), 0, messages.join('\n'))
  core.reset()
  const bytes = core.FS.readFile(output)
  core.FS.unlink(output)
  return bytes
}

function probe(bytes, name) {
  core.FS.writeFile(name, bytes)
  messages = []
  core.ffprobe('-v', 'error', '-show_entries', 'stream=codec_name,start_time', name)
  core.reset()
  core.FS.unlink(name)
  // The WASM ffprobe wrapper can leave ret at its reset value even for
  // successful probes. Require a complete stream record in its output.
  assert.ok(messages.includes('[/STREAM]'), messages.join('\n'))
  return messages.join('\n')
}

const replies = new Map()
let trackNames = []
const self = {
  postMessage(reply) {
    if (reply.tracks) { trackNames = reply.tracks; return }
    if (reply.progress === undefined) replies.get(reply.id)(reply)
  },
}
runInNewContext(workerScript, { self, createFFmpegCore: () => core, importScripts() {} })
let id = 0
function convert(kind, data, options = {}) {
  return new Promise(resolve => {
    replies.set(++id, resolve)
    self.onmessage({ data: { id, kind, data, ...options } })
  })
}

test('live worker re-encodes independent segments as playable H.264 and AAC fragments', async () => {
  for (const [v, a, ext] of [['mpeg2video', 'ac3', 'ts'], ['prores', 'alac', 'mov'],
    ['libvpx', 'libopus', 'webm'], ['libx264', 'eac3', 'ts'], ['mpeg4', 'flac', 'mkv']]) {
    const input = fixture(['-f', 'lavfi', '-i', 'testsrc=size=256x192:rate=25', '-f', 'lavfi', '-i',
      'sine=frequency=440', '-t', '1', '-threads', '1', '-pix_fmt', v === 'prores' ? 'yuv422p10le' : 'yuv420p',
      '-c:v', v, '-c:a', a, '-output_ts_offset', '45'], 'live.' + ext)
    const result = await convert('live', input, { height: 360, duration: 1 })
    assert.ok(result.bytes, v + ' ' + a + messages.join('\n'))
    assert.ok(Buffer.from(result.bytes).includes('moof'))
    const tracks = probe(result.bytes, 'check.mp4')
    assert.match(tracks, /codec_name=h264/)
    assert.match(tracks, /codec_name=aac/)
    assert.equal((tracks.match(/start_time=0\.000000/g) || []).length, 2, tracks)
  }
})

test('live conversion handles audio-only, video-only, bad options and recovery', async () => {
  const audio = fixture(['-f', 'lavfi', '-i', 'sine', '-t', '1', '-c:a', 'flac'], 'only.flac')
  const video = fixture(['-f', 'lavfi', '-i', 'testsrc=size=512x384:rate=25', '-t', '1', '-c:v', 'mpeg4'], 'only.mp4')
  assert.equal((await convert('live', audio, { height: 720, duration: 32 })).error, 'format')
  const options = { height: 240, duration: 1 }
  const sound = await convert('live', audio, options)
  assert.ok(sound.bytes, messages.join('\n'))
  assert.match(probe(sound.bytes, 'test.mp4'), /codec_name=aac/)
  const picture = await convert('live', video, options)
  assert.ok(picture.bytes, messages.join('\n'))
  assert.match(probe(picture.bytes, 'test.mp4'), /codec_name=h264/)
})

test('live track probe lists each embedded program track once and can select the second audio stream', async () => {
  const source = fixture(['-f', 'lavfi', '-i', 'testsrc=size=128x96:rate=25', '-f', 'lavfi', '-i', 'sine',
    '-f', 'lavfi', '-i', 'sine=frequency=660', '-t', '1', '-map', '0:v', '-map', '1:a', '-map', '2:a',
    '-c:v', 'mpeg2video', '-c:a:0', 'ac3', '-c:a:1', 'mp2'], 'two.ts')
  const result = await convert('live', source, { height: 480, duration: 1, inspect: true, audioIndex: 1 })
  core.setLogger(({ message }) => messages.push(message))
  assert.ok(result.bytes)
  assert.deepEqual([...trackNames], ['Audio 1 · AC3', 'Audio 2 · MP2'])
  assert.match(probe(result.bytes, 'selected.mp4'), /codec_name=aac/)
})

test('actual WASM converts lossless audio and professional video to AAC and H.264', async () => {
  const source = fixture(['-f', 'lavfi', '-i', 'testsrc=size=128x96:rate=10', '-f', 'lavfi', '-i',
    'sine=frequency=440', '-t', '1', '-c:v', 'prores', '-c:a', 'alac'], 'test.mov')
  const result = await convert('file', file(source))
  assert.ok(result.bytes, messages.join('\n'))
  const codecs = probe(result.bytes, 'verify.mp4')
  assert.match(codecs, /h264/)
  assert.match(codecs, /aac/)
})

test('a failed input can be followed by an audio-only file', async () => {
  assert.equal((await convert('file', file(new Uint8Array(32)))).error, 'format')
  const wav = fixture(['-f', 'lavfi', '-i', 'sine', '-t', '1', '-c:a', 'flac'], 'test.flac')
  const result = await convert('file', file(wav))
  assert.ok(result.bytes, messages.join('\n'))
  assert.match(probe(result.bytes, 'check.mp4'), /aac/)
})

test('live conversion keeps MPEG-TS video and original clock while converting AC-3 audio', async () => {
  const ts = fixture(['-f', 'lavfi', '-i', 'testsrc=size=128x96:rate=25', '-f', 'lavfi', '-i', 'sine',
    '-t', '1', '-c:v', 'mpeg2video', '-c:a', 'ac3', '-output_ts_offset', '45'], 'test.ts')
  const before = probe(ts, 'before.ts')
  const one = convert('segment', ts)
  const two = convert('segment', ts)
  for (const result of await Promise.all([one, two])) {
    assert.ok(result.bytes, messages.join('\n'))
    const after = probe(result.bytes, 'check.ts')
    assert.match(after, /mpeg2video/)
    assert.match(after, /aac/)
    const times = text => [...text.matchAll(/start_time=([\d.]+)/g)].map(m => Number(m[1]))
    assert.ok(times(before).length >= 2)
    assert.equal(times(before)[0], times(after)[0])
    assert.ok(Math.abs(times(before)[1] - times(after)[1]) < 0.005)
  }
})

test('ASS subtitles can be converted into timed WebVTT on the client', async () => {
  const text = '[Script Info]\nScriptType: v4.00+\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:03.00,Default,,0,0,0,,Test line\n'
  const result = await convert('subtitles', file(new TextEncoder().encode(text)))
  assert.ok(result.bytes, messages.join('\n'))
  assert.match(new TextDecoder().decode(result.bytes), /WEBVTT[\s\S]*Test line/)
})
