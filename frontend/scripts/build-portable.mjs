import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const libmedia = dirname(require.resolve('@cbingb666/libmedia'))
const hosted = process.argv.includes('--http')
const result = await build({
  entryPoints: ['src/portable/index.tsx'], outfile: 'player.js', write: false,
  bundle: true, minify: true, target: 'es2020', format: 'iife', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  // Adapt Next's default CSS module import to esbuild's named exports.
  plugins: [{
    name: 'css-modules',
    setup(ctx) {
      if (!hosted) ctx.onResolve({ filter: /\/playerResources$/ }, () => ({ path: resolve('src/portable/resources.ts') }))
      ctx.onLoad({ filter: /\.module\.css$/ }, ({ path, suffix }) => suffix
        ? { contents: readFileSync(path), loader: 'local-css' }
        : { contents: 'import * as styles from "./' + basename(path) + '?classes";export default styles', loader: 'js' })
    },
  }],
})

const js = result.outputFiles.find(f => f.path.endsWith('.js')).text
const css = result.outputFiles.find(f => f.path.endsWith('.css')).text
if (/<\/script/i.test(js) || /<\/style/i.test(css)) throw Error('Unsafe inline code')
const hash = createHash('sha256').update(js).digest('base64')
const assets = []
function pack(name, path, bytes = readFileSync(path)) {
  const data = gzipSync(bytes, { level: 6 }).toString('base64')
  assets.push('<script type="application/octet-stream" id="asset-' + name + '">' + data + '</script>')
}
// Chrome gives file documents an opaque origin. libmedia 1.3.3 attempts to
// preload a blob AudioWorklet even with enableAudioWorklet=false, hanging
// startup on rejection. Select its built-in non-worklet path in this copy.
const playerPath = require.resolve('@cbingb666/libmedia')
const player = readFileSync(playerPath, 'utf8')
const capability = 'audioWorklet:p,videoDecoder:'
if (player.split(capability).length !== 2) throw Error('Review portable libmedia audio support after update')
const adaptedPlayer = player.replace(capability, 'audioWorklet:false,videoDecoder:')
const output = 'out/http'
if (hosted) {
  // Only static player assets. Load codecs on demand, without the account app.
  mkdirSync(join(output, 'libmedia'), { recursive: true })
  mkdirSync(join(output, 'ffmpeg'), { recursive: true })
  writeFileSync(join(output, 'libmedia/avplayer.js'), adaptedPlayer)
  cpSync(join(libmedia, 'wasm'), join(output, 'libmedia/wasm'), { recursive: true })
  cpSync(require.resolve('@ffmpeg/core'), join(output, 'ffmpeg/ffmpeg-core.js'))
  cpSync(require.resolve('@ffmpeg/core/wasm'), join(output, 'ffmpeg/ffmpeg-core.wasm'))
  cpSync('public/ffmpeg/player-worker.js', join(output, 'ffmpeg/player-worker.js'))
} else {
  pack('player', playerPath, adaptedPlayer)
  pack('core', require.resolve('@ffmpeg/core'))
  pack('ffmpeg', require.resolve('@ffmpeg/core/wasm'))
  pack('worker', 'public/ffmpeg/player-worker.js')
  for (const group of ['decode', 'resample', 'stretchpitch']) {
    const dir = join(libmedia, 'wasm', group)
    for (const file of readdirSync(dir).sort()) {
      if (/^[a-z0-9]+\.wasm$/.test(file)) pack(basename(file, '.wasm'), join(dir, file))
    }
  }
}
const notices = [
  join(libmedia, 'COPYING.LGPLv3'), join(libmedia, 'THIRD_PARTY_NOTICES.txt'),
  'public/ffmpeg/COPYING.GPLv2.txt',
  ...['fflate', 'lucide-react', 'react', 'react-dom', 'scheduler', 'hls.js'].map(p => 'node_modules/' + p + '/LICENSE'),
].map(path => basename(dirname(path)) + '\n' + readFileSync(path, 'utf8')).join('\n\n')
const html = `<!doctype html>
<html lang="en"${hosted ? ' data-http-player' : ''}><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'sha256-${hash}' 'wasm-unsafe-eval' ${hosted ? "'self'" : ''} blob:; worker-src ${hosted ? "'self'" : ''} blob:; style-src 'unsafe-inline'; connect-src http: https: blob: data:; media-src blob: http: https:; img-src data: blob:">
<title>ipGenz · ${hosted ? 'Public HTTP' : 'Portable'} player</title>
<style>${css}</style></head>
<body><div id="app">Loading ipGenz…</div>
<details class="credits"><summary>Software credits and licenses</summary>
<p>ipGenz uses @cbingb666/libmedia 1.3.3 with its AudioWorklet capability disabled for local playback. The original player and build instructions are at github.com/cbingb666/libmedia. The portable build script is at github.com/gorantlasadwik/ipGenz.</p>
<pre>${notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre></details>
${assets.join('\n')}
<script>${js}</script></body></html>`
const page = hosted ? join(output, 'index.html') : 'public/ipgenz-player.html'
writeFileSync(page, html)
console.log(page + ' built, ' + (Buffer.byteLength(html) / 1048576).toFixed(1) + ' MiB')
