import { resources } from './playerResources'

type Reply = { id: number; bytes?: Uint8Array<ArrayBuffer>; progress?: number; tracks?: string[]; error?: 'format' | 'limit' }
type Job = {
  resolve: (bytes: Uint8Array<ArrayBuffer>) => void
  reject: (error: Error) => void
  progress?: (value: number) => void
  tracks?: (names: string[]) => void
}

// Waiting on conversion never blocks the UI. Aborting a session kills the
// actual synchronous WASM work, including queued messages and pending reads.
export function mediaConverter(signal: AbortSignal) {
  const pending = new Map<number, Job>()
  let next = 0
  let worker: Worker | undefined
  let stopped = false

  function close() {
    stopped = true
    worker?.terminate()
    signal.removeEventListener('abort', close)
    for (const job of pending.values()) job.reject(new Error('Conversion stopped'))
    pending.clear()
  }

  signal.addEventListener('abort', close, { once: true })
  function run(data: File | Uint8Array, progress?: Job['progress'], subtitles = false,
    live?: { height: number; duration: number; audioIndex: number }, tracks?: Job['tracks']) {
    return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
      if (stopped || signal.aborted) throw new Error('Conversion stopped')
      if (!worker) {
        worker = resources.conversionWorker()
        worker.onerror = close
        worker.onmessageerror = close
        worker.onmessage = ({ data: result }: MessageEvent<Reply>) => {
          const job = pending.get(result.id)
          if (!job) return
          if (result.tracks) return job.tracks?.(result.tracks)
          if (result.progress !== undefined) return job.progress?.(result.progress)
          pending.delete(result.id)
          if (result.bytes) job.resolve(result.bytes)
          else job.reject(new Error(result.error === 'limit' ? 'limit' : 'format'))
        }
      }
      const id = next++
      const segment = data instanceof Uint8Array
      pending.set(id, { resolve, reject, progress, tracks })
      try {
        worker.postMessage({ id, data, kind: live ? 'live' : subtitles ? 'subtitles' : segment ? 'segment' : 'file', ...live, inspect: !!tracks },
          segment && data.buffer instanceof ArrayBuffer ? [data.buffer] : [])
      } catch (error) {
        pending.delete(id)
        reject(error)
      }
    })
  }
  function transcode(data: Uint8Array, height: number, duration: number, audioIndex: number, tracks?: Job['tracks']) {
    return run(data, undefined, false, { height, duration, audioIndex }, tracks)
  }
  return { run, close, transcode }
}
