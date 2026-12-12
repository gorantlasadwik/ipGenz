'use client'

import { PictureTools } from './PictureTools'
import { useEffect, useState } from 'react'
import { mediaConverter } from '@/lib/mediaConversion'
import styles from './player.module.css'

// Remote recordings require a bounded download. Never turn a live stream
// or an unbounded response into an in-memory file.
async function readRecording(source: string, signal: AbortSignal) {
  const response = await fetch(source, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' })
  const max = 96 * 1024 * 1024
  const length = Number(response.headers.get('content-length'))
  if (response.status !== 200 || !response.body || !(length > 0 && length <= max)) {
    await response.body?.cancel()
    throw new Error('size')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > max) throw new Error('size')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return new File(chunks, 'recording')
}

type Props = { source: string; file?: File; channelName: string; onBack: () => void }

export function ConvertedPlayer({ source, file, channelName, onBack }: Props) {
  const [progress, setProgress] = useState<number>()
  const [error, setError] = useState('')
  const [url, setUrl] = useState('')

  useEffect(() => {
    const ctrl = new AbortController()
    const converter = mediaConverter(ctrl.signal)
    let temporary = ''
    async function convert() {
      try {
        const input = file || await readRecording(source, ctrl.signal)
        const bytes = await converter.run(input, setProgress)
        if (ctrl.signal.aborted) return
        temporary = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))
        setUrl(temporary)
      } catch (e) {
        if (ctrl.signal.aborted) return
        const reason = e instanceof Error ? e.message : ''
        setError(reason === 'limit' ? 'The converted clip exceeds the browser memory limit. Use the original player.' :
          reason === 'size' ? 'Conversion needs a direct recording with a known size up to 96 MB. Use the original player for larger streams.' :
            'This device could not convert the recording. Check the format and available memory.')
      } finally {
        converter.close()
      }
    }
    void convert()
    return () => {
      ctrl.abort()
      if (temporary) URL.revokeObjectURL(temporary)
    }
  }, [file, source])

  return (
    <div className={styles.player}>
      <PictureTools />
      {url && !error ? <>
        <video aria-label={channelName} className="h-full w-full object-contain" controls playsInline autoPlay
          onError={() => setError('This browser could not play the converted MP4.')} src={url} />
        <button className="absolute right-3 top-3 bg-black/70 px-3 py-2 text-xs" onClick={onBack}>Original player</button>
      </> : <div className={styles.state} role="status">
        {!error && <span className={styles.spinner} />}
        <p>{error || (progress === undefined ? 'Preparing conversion on this device…' : 'Converting on this device · ' + progress + '%')}</p>
        <button onClick={onBack}>{error ? 'Original player' : 'Cancel conversion'}</button>
      </div>}
    </div>
  )
}
