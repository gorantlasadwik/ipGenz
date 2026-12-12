import { mediaConverter } from './mediaConversion'

export type Cue = { start: number; end: number; text: string }

function seconds(value: string) {
  const offset = value.match(/^(\d+(?:\.\d+)?)(ms|s|m|h)$/)
  if (offset) return Number(offset[1]) * ({ ms: 0.001, s: 1, m: 60, h: 3600 }[offset[2]] || 0)
  if (!/^(?:\d+:)?\d+:\d+(?:[.,]\d+)?$/.test(value)) return NaN
  return value.replace(',', '.').split(':').reduce((time, part) => time * 60 + Number(part), 0)
}

function clean(input: string) {
  return input.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()
}

export function textCues(input: string): Cue[] {
  const lines = input.replace(/\r/g, '').split('\n')
  const result: Cue[] = []
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].trim().match(/^((?:\d+:)?\d+:\d+(?:[.,]\d+)?)\s*(?:-->|,)\s*((?:\d+:)?\d+:\d+(?:[.,]\d+)?)(?:\s|$)/)
    if (!match) continue
    const start = seconds(match[1])
    const end = seconds(match[2])
    if (!(end > start)) continue
    const body: string[] = []
    while (++i < lines.length && lines[i].trim()) body.push(lines[i])
    const text = clean(body.join('\n'))
    if (text) result.push({ start, end, text })
  }
  return result.sort((a, b) => a.start - b.start)
}

export function lyricCues(input: string): Cue[] {
  const result: Cue[] = []
  for (const line of input.split(/\r?\n/)) {
    const text = line.replace(/\[[^\]]*\]/g, '').trim()
    if (!text) continue
    for (const match of line.matchAll(/\[(\d+:\d+(?:\.\d+)?)\]/g)) {
      const start = seconds(match[1])
      result.push({ start, end: start + 8, text })
    }
  }
  result.sort((a, b) => a.start - b.start)
  for (let i = 1; i < result.length; i++) result[i - 1].end = result[i].start
  return result
}

function xmlCues(input: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(input)) return []
  const doc = new DOMParser().parseFromString(input, 'application/xml')
  const result: Cue[] = []
  for (const row of Array.from(doc.getElementsByTagNameNS('*', 'p'))) {
    const start = seconds(row.getAttribute('begin') || '')
    const end = row.hasAttribute('end') ? seconds(row.getAttribute('end')!) : start + seconds(row.getAttribute('dur') || '')
    const text = row.textContent?.trim()
    if (text && end > start) result.push({ start, end, text })
  }
  return result.sort((a, b) => a.start - b.start)
}

export function activeCue(cues: Cue[], time: number) {
  let lo = 0
  let hi = cues.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (cues[mid].start <= time) lo = mid + 1
    else hi = mid
  }
  const cue = cues[lo - 1]
  return cue && time < cue.end ? cue.text : ''
}

export async function readCaptions(file: File, signal: AbortSignal) {
  if (file.size > 5 * 1024 * 1024) throw new Error('size')
  if (/\.(?:srt|vtt|sbv)$/i.test(file.name)) return textCues(await file.text())
  if (/\.lrc$/i.test(file.name)) return lyricCues(await file.text())
  if (/\.(?:ttml|dfxp|xml)$/i.test(file.name)) return xmlCues(await file.text())
  const converter = mediaConverter(signal)
  try {
    const data = await converter.run(file, undefined, true)
    return textCues(new TextDecoder().decode(data))
  } finally {
    converter.close()
  }
}
