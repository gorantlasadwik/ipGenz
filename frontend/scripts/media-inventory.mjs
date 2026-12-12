// Run from frontend after installing dependencies and building the HTTP player.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import createCore from '@ffmpeg/core'

const file = '../README.md'
const original = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
const binary = readFileSync('public/ffmpeg/ffmpeg-core.wasm')
const modules = root => readdirSync(root + '/libmedia/wasm/decode')
  .filter(name => /^[a-z0-9]+\.wasm$/.test(name)).map(name => name.slice(0, -5)).sort()
const grouped = {
  Video: 'av1 dvvideo h261 h263 h264 hevc mjpeg mpeg2video mpeg4 msmpeg4 rv theora vp8 vp9 vvc wmv'.split(' '),
  Audio: 'aac ac3 adpcm dca dvaudio eac3 flac mp3 opus pcm ra speex vorbis wma'.split(' '),
  Image: 'bmp gif png tiff webp'.split(' '),
}
const expected = Object.values(grouped).flat().sort()
for (const path of ['public','out/http']) {
  assert.deepEqual(modules(path), expected, 'Review the decoder groups after changing libmedia')
  assert.ok(binary.equals(readFileSync(path + '/ffmpeg/ffmpeg-core.wasm')), 'Player cores differ')
}
globalThis.self = { location: { href: 'https://example.org/ffmpeg/player-worker.js' } }
const core = await createCore({ wasmBinary: binary })
function registry(flag, pattern) {
  const rows = []
  core.setLogger(({ message }) => {
    const match = message.match(pattern)
    if (match) rows.push(match.slice(1))
  })
  core.exec('-hide_banner', flag)
  core.reset()
  return rows
}
const codecs = registry('-codecs', /^\s*D.([VAS]).{3}\s+(\S+)\s+(.+)$/)
const readers = registry('-demuxers', /^\s*D\s+([^\s=]+)\s+(.+)$/)
const groups = ['V','A','S'].map(type => codecs.filter(([t]) => t === type).map(row => row.slice(1)))
assert.deepEqual([...groups,readers].map(rows => rows.length), [256,189,20,335], 'Review format counts and release notes')
const clean = value => value.replaceAll('|','\\|').replaceAll('<','&lt;').replaceAll('>','&gt;')
function table(label, rows) {
  return ['<details>', '<summary>' + label + ' (' + rows.length + ')</summary>', '',
    '| Identifier and aliases | Description |', '| --- | --- |',
    ...rows.map(([id, text]) => '| ' + clean(id) + ' | ' + clean(text) + ' |'), '', '</details>'].join('\n')
}
const generated = [
  '<!-- media-inventory -->',
  ['| Advanced player modules | Count | Names |','| --- | ---: | --- |',
    ...Object.entries(grouped).map(([type, ids]) => '| ' + type + ' | ' + ids.length + ' | ' + ids.join(', ') + ' |')].join('\n'),
  table('Video and image codecs', groups[0]), table('Audio codecs', groups[1]),
  table('Subtitle codecs', groups[2]), table('Input readers', readers),
  '<!-- /media-inventory -->',
].join('\n\n')
const marker = /<!-- media-inventory -->[\s\S]*?<!-- \/media-inventory -->/
assert.match(original, marker)
const next = original.replace(marker, () => generated)
if (process.argv.includes('--write')) writeFileSync(file, next)
else assert.ok(next === original, 'Update the README with node scripts/media-inventory.mjs --write')
console.log('Checked both player builds and README against 35 modules, 465 codec IDs and 335 readers.')
