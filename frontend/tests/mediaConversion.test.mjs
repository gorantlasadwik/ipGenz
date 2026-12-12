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
const self = {
  postMessage(reply) {
    if (reply.progress === undefined) replies.get(reply.id)(reply)
  },
}
runInNewContext(workerScript, { self, createFFmpegCore: () => core, importScripts() {} })
let id = 0
function convert(kind, data) {
  return new Promise(resolve => {
    replies.set(++id, resolve)
    self.onmessage({ data: { id, kind, data } })
  })
}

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
