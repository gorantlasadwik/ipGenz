'use client'

import { Download, FileCode2, ListMusic, LockKeyhole, MonitorPlay, Puzzle, Radio } from 'lucide-react'
import { publicChannels, publicHttpStream } from '@/lib/httpPlayer'
import { publicPlaylist } from '@/lib/secureMedia'

type Options = {
  source?: string
  directory?: boolean
  check?: (direct: boolean) => void
  connect?: () => void
  native?: () => void
}

export function HttpOptions({ source, directory, check, connect, native }: Options) {
  const listed = !!directory || publicChannels.some(channel => channel.url === source)
  const playlist = source && publicHttpStream(source) && publicPlaylist(source, listed)
  const item = 'flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-left text-[13px] font-medium leading-5 text-white hover:bg-white/10 focus-visible:outline-2 [&>svg]:shrink-0'
  return <div className="mt-5 border-t border-white/10 pt-4 text-left">
    <h3 className="mb-3 text-sm font-semibold text-white">{source ? 'Other ways to play' : 'Other player options'}</h3>
    <div className="grid grid-cols-2 gap-2 max-[390px]:grid-cols-1">
      {check && <>
        <button type="button" onClick={() => check(false)} className={item}><LockKeyhole size={16} />Check HTTPS options</button>
        <button type="button" onClick={() => check(true)} className={item}><Radio size={16} />Try direct HTTP here</button>
      </>}
      {native && <button type="button" onClick={native} className={item}><MonitorPlay size={16} />Try browser player</button>}
      {connect && <button type="button" onClick={connect} className={item}><Puzzle size={16} />Use installed extension</button>}
      <a className={item} download="ipgenz-player.html" href="/ipgenz-player.html">
        <FileCode2 size={16} />Download HTML player
      </a>
      <a className={item} download="ipgenz-local-player.zip" href="/ipgenz-local-player.zip">
        <Download size={16} />Download extension ZIP
      </a>
      {playlist && <a className={item} download="ipgenz-channel.m3u"
        href={'data:audio/x-mpegurl;charset=utf-8,' + encodeURIComponent(playlist)}>
        <ListMusic size={16} />Save M3U for VLC
      </a>}
    </div>
    <p className="mt-3 text-xs leading-5 text-zinc-400">
      Open the HTML document (25 MB) in desktop Chrome. The extension works in desktop Chrome and Edge.
      {check && ' Browsers may block direct HTTP or try HTTPS.'}{' '}
      <a className="text-zinc-200 underline underline-offset-2" href="https://github.com/gorantlasadwik/ipGenz/blob/main/docs/local-player.md" rel="noreferrer">Setup guide</a>
    </p>
  </div>
}
