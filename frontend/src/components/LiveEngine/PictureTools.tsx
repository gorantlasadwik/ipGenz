'use client'

import { useEffect, useRef, useState } from 'react'
import { Expand, Maximize, X } from 'lucide-react'
import { frameBounds, frameScale } from '../../lib/frameBounds'
import styles from './player.module.css'

const modes = ['Fit', 'Fill', 'Stretch', 'Auto crop', '16:9', '4:3', '21:9']
const base = { mode: 'Fit', x: 100, y: 100 }

function key() {
  return 'ipgenz.picture.' + (localStorage.getItem('profileId') || 'local')
}

export function PictureTools({ advanced = false }: { advanced?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(base)
  const [hint, setHint] = useState('')
  function update(next: typeof base) {
    setView(next)
    setHint('')
    try { localStorage.setItem(key(), JSON.stringify(next)) } catch {}
  }
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key()) || 'null')
      if (saved && modes.includes(saved.mode) && [saved.x, saved.y].every(x => x >= 75 && x <= 225))
        void Promise.resolve().then(() => setView(saved))
    } catch {}
  }, [])
  useEffect(() => {
    const root = box.current?.parentElement
    if (!root) return
    let cleanup = () => {}
    let target: HTMLVideoElement | HTMLCanvasElement | undefined
    let bars = { x: 0, y: 0 }
    let previous = bars
    let consistent = 0
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 72
    const ctx = view.mode === 'Auto crop' ? canvas.getContext('2d', { willReadFrequently: true }) : null
    let readable = true
    const draw = () => {
      const media = root.querySelector<HTMLVideoElement | HTMLCanvasElement>('video,canvas')
      if (!media) return
      if (media !== target) {
        cleanup()
        target = media
        const item = advanced ? root.querySelector<HTMLElement>('[data-picture-surface]') || media : media
        const { scale, objectFit, width, height } = item.style
        cleanup = () => { Object.assign(item.style, { scale, objectFit, width, height }) }
      }
      const w = media instanceof HTMLVideoElement ? media.videoWidth : media.width
      const h = media instanceof HTMLVideoElement ? media.videoHeight : media.height
      if (!w || !h || !root.clientWidth || !root.clientHeight) return
      if (ctx && readable && !document.hidden) {
        try {
          ctx.drawImage(media, 0, 0, canvas.width, canvas.height)
          const bounds = frameBounds(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
          if (bounds) {
            consistent = Math.abs(previous.x - bounds.x) < 0.02 && Math.abs(previous.y - bounds.y) < 0.02 ? consistent + 1 : 1
            previous = bounds
            if (consistent >= 3) {
              bars = bounds
              setHint(bars.x || bars.y ? 'Black bars cropped' : 'No steady black bars detected')
            }
          }
        } catch {
          readable = false
          setHint('Frame analysis unavailable. Use the sliders instead.')
        }
      }
      const item = advanced ? root.querySelector<HTMLElement>('[data-picture-surface]') || media : media
      const [sx, sy] = frameScale(view.mode, w / h, root.clientWidth / root.clientHeight, bars.x, bars.y)
      const native = item === media
      if (native) {
        item.style.width = '100%'
        item.style.height = '100%'
        item.style.objectFit = view.mode === 'Stretch' ? 'fill' : view.mode === 'Fill' ? 'cover' : 'contain'
      }
      const useScale = !native || view.mode.includes(':') || view.mode === 'Auto crop'
      item.style.scale = (view.x / 100 * (useScale ? sx : 1)) + ' ' + (view.y / 100 * (useScale ? sy : 1))
    }
    if (view.mode === 'Fit' && view.x === 100 && view.y === 100) return
    const observer = new ResizeObserver(draw)
    observer.observe(root)
    const timer = setInterval(draw, 1300)
    draw()
    return () => { observer.disconnect(); clearInterval(timer); cleanup() }
  }, [advanced, view])
  async function full() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await box.current!.parentElement!.requestFullscreen()
    } catch { setHint('Fullscreen is unavailable here.') }
  }
  return <div ref={box} className={styles.pictureTools} data-open={open} onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()} onKeyDown={e => {
    if (e.key === 'Escape') setOpen(false)
    e.stopPropagation()
  }}>
    {open && <div className={styles.picturePanel}>
      <header>Picture size<button aria-label="Close picture settings" onClick={() => setOpen(false)}><X size={16}/></button></header>
      <div>{modes.map(mode => <button key={mode} aria-pressed={view.mode === mode}
        onClick={() => update({ ...base, mode })}>{mode}</button>)}</div>
      {(['x','y'] as const).map(axis => <label key={axis}>{axis === 'x' ? 'Horizontal' : 'Vertical'}
        <input type="range" min={75} max={225} step={1} value={view[axis]}
          onChange={e => update({ ...view, [axis]: Number(e.target.value) })}/>{view[axis]}%</label>)}
      {hint && <small>{hint}</small>}
      <footer><button onClick={() => update(base)}>Reset</button>
        <button onClick={full}><Maximize size={14}/> Fullscreen</button></footer>
    </div>}
    <button className={styles.pictureToggle} aria-label="Picture size and fullscreen" aria-expanded={open}
      onClick={() => setOpen(v => !v)}><Expand size={15}/> Picture</button>
  </div>
}
