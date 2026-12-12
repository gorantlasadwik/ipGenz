'use client'

import { PictureTools } from './PictureTools'
import { useEffect, useRef, useState } from 'react'
import { transcodeLive } from './liveTranscode'
import styles from './player.module.css'

export function LiveConverter({ source, channelName, onBack }: {
  source: string; channelName: string; onBack: () => void
}) {
  const [resolution, setResolution] = useState(0)
  const [audio, setAudio] = useState(0)
  const [tracks, setTracks] = useState<string[]>([])
  const [attempt, setAttempt] = useState(0)
  const portable = document.documentElement.hasAttribute('data-http-player') || location.protocol === 'file:'
  const [stats, setStats] = useState(portable || new URLSearchParams(location.search).get('stats') === '1')
  return <div className={styles.player}>
      <PictureTools />
    <Session key={[resolution, audio, attempt].join('-')} source={source} channelName={channelName}
      resolution={resolution} audio={audio} setTracks={setTracks} stats={stats} retry={() => setAttempt(a => a + 1)} />
    <div className={styles.conversionBar}>
      <button onClick={onBack} title="Return to the original live stream">Original</button>
      <select aria-label="Live output resolution" value={resolution} onChange={e => setResolution(Number(e.target.value))}>
        <option value={0}>Auto</option>
        {[720, 480, 360, 240].map(h => <option value={h} key={h}>Up to {h}p</option>)}
      </select>
      {tracks.length > 1 && <select value={audio} aria-label="Live audio track" onChange={e => setAudio(Number(e.target.value))}>
        {tracks.map((track, index) => <option key={index} value={index}>{track}</option>)}
      </select>}
      {!portable && <button aria-pressed={stats} onClick={() => setStats(s => !s)}>Stats</button>}
    </div>
  </div>
}

function Session({ source, channelName, resolution, audio, setTracks, stats, retry }: {
  source: string; channelName: string; resolution: number; audio: number
  setTracks: (names: string[]) => void; stats: boolean; retry: () => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState('Starting live conversion…')
  const [failure, setFailure] = useState('')
  const [details, setDetails] = useState('')
  const [output, setOutput] = useState('')
  useEffect(() => transcodeLive({ video: ref.current!, source, resolution, audioIndex: audio,
    tracks: setTracks, status: setStatus, error: setFailure, statistics: setDetails, output: setOutput }),
  [audio, resolution, source, setTracks])
  return <>
    <video className={styles.convertedVideo} ref={ref} controls playsInline aria-label={channelName} />
    {failure ? <div className={styles.state} role="alert">
      <p>{failure}</p><button onClick={retry}>Retry</button>
    </div> : status && <div className={styles.state} style={{ pointerEvents: 'none' }} role="status">
      {!status.startsWith('Press') && <span className={styles.spinner} />}
      <p>{status}</p>
    </div>}
    {!failure && !status && <span className={styles.output}>Live · {output}</span>}
    {!failure && stats && details && <div className={styles.stats} aria-label="Playback statistics">{details}</div>}
  </>
}
