"use client"

import { UsersRound } from "lucide-react"
import { remember, visits, usePreferences } from '@/lib/preferences'
import { SourcePicker } from "@/components/SourcePicker"
import type { CatalogItem } from "@/lib/playlists"
import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { Play, Heart, Clock, ArrowLeft, Tv } from "lucide-react"
import { returnTo } from "@/lib/browseState"
import Link from "next/link"
import { api, isDemoUser } from "@/lib/api"
import { VodPlayer } from "@/components/VodPlayer"
import { LiveEngine } from "@/components/LiveEngine"
import { LocalMedia } from "@/components/LocalMedia"

export default function SeriesDetailPage() {
  const { id } = useParams<{ id: string }>()
  return (
    <SourcePicker key={id} id={id} kind="series">
      {(sourceId, local) => <SeriesView key={sourceId} id={sourceId} local={local} />}
    </SourcePicker>
  )
}

function SeriesView({ id, local }: { id: string; local?: CatalogItem }) {
  const [prefs, updatePrefs] = usePreferences()
  const [series, setSeries] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [activeEpisode, setActiveEpisode] = useState<any>(null)
  const [selectedPlayerType, setSelectedPlayerType] = useState<'vod' | 'live' | null>(null)
  const [isFavorite, setIsFavorite] = useState(false)
  const [isWatchLater, setIsWatchLater] = useState(false)
  const [isDemo, setIsDemo] = useState(false)

  useEffect(() => { if (activeEpisode && selectedPlayerType) remember("series", id, activeEpisode.id) }, [activeEpisode, selectedPlayerType, id])

  useEffect(() => {
    setIsDemo(isDemoUser())
    if (id) {
      const details = local ? Promise.resolve(local) : api.getSeriesById(id)
      details.then(data => {
        const seasons = [...(data?.seasons || [])].sort((a, b) => a.seasonNumber - b.seasonNumber)
          .map(season => ({ ...season, episodes: [...(season.episodes || [])].sort((a, b) => a.episodeNumber - b.episodeNumber) }))
        setSeries(data && { ...data, seasons })
        const requested = new URLSearchParams(location.search).get('episode')
        const episode = requested && seasons.flatMap(s => s.episodes).find(ep => ep.id === requested)
        if (episode) {
          setActiveEpisode(episode)
          setSelectedPlayerType('vod')
          const url = new URL(location.href)
          url.searchParams.delete('episode')
          history.replaceState(history.state, '', url)
        }
        setLoading(false)
      }).catch(() => setLoading(false))

      const profileId = localStorage.getItem("profileId")
      if (profileId && !local) {
        // Check favorite status
        api.getFavorites(profileId).then(favs => {
          const found = favs.some((f: any) => f.contentId === id && f.contentType === "SERIES")
          setIsFavorite(found)
        }).catch(err => console.error(err))

        // Check watch later status
        api.getWatchLater(profileId).then(wl => {
          const found = wl.some((w: any) => w.contentId === id && w.contentType === "SERIES")
          setIsWatchLater(found)
        }).catch(err => console.error(err))
      }
    }
  }, [id, local])

  const handleFavoriteToggle = async () => {
    const profileId = localStorage.getItem("profileId")
    if (!profileId || !series) return
    try {
      await api.addFavorite(profileId, "SERIES", series.id)
      setIsFavorite(!isFavorite)
    } catch (err) {
      console.error(err)
    }
  }

  const handleWatchLaterToggle = async () => {
    const profileId = localStorage.getItem("profileId")
    if (!profileId || !series) return
    try {
      await api.addWatchLater(profileId, "SERIES", series.id)
      setIsWatchLater(!isWatchLater)
    } catch (err) {
      console.error(err)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!series) {
    return (
      <div className="flex flex-col items-center justify-center h-full">
        <h2 className="text-2xl font-bold text-white mb-4">Series Not Found</h2>
        <Link href={returnTo("series")} className="text-primary hover:text-white transition">← Back to Series</Link>
      </div>
    )
  }

  const episodes = series.seasons.flatMap((s: any) => s.episodes)
  const last = visits().find(v => v.kind === 'series' && v.id === id)?.episode
  const start = episodes.find((ep: any) => ep.id === last) || episodes[0]

  if (activeEpisode && selectedPlayerType === 'vod') {
    return (
      <div className="fixed inset-0 z-50 bg-black flex flex-col justify-center items-center">
        <LocalMedia key={activeEpisode.id} source={activeEpisode.streamUrl || api.streamEpisodeUrl(activeEpisode.id)} onClose={() => { setActiveEpisode(null); setSelectedPlayerType(null); }}>
          {url => (
            <VodPlayer key={activeEpisode.id}
              src={url}
              rawUrl={url}
              contentType="EPISODE"
              contentId={activeEpisode.id}
              title={series.name}
              subtitle={`Season ${series.seasons?.find((s: any) => s.episodes?.some((e: any) => e.id === activeEpisode.id))?.seasonNumber || 1}, Episode ${activeEpisode.episodeNumber}: ${activeEpisode.title || activeEpisode.name || ''}`}
              onClose={() => { setActiveEpisode(null); setSelectedPlayerType(null); }}
              seriesData={series}
              durationSec={activeEpisode.duration}
              onPlayEpisode={(nextEp) => setActiveEpisode(nextEp)}
            />
          )}
        </LocalMedia>
      </div>
    )
  }

  if (activeEpisode && selectedPlayerType === 'live') {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-black">
        <div className="flex shrink-0 items-center gap-4 px-5 py-3 text-white">
          <button onClick={() => { setActiveEpisode(null); setSelectedPlayerType(null); }} className="flex items-center gap-2"><ArrowLeft size={18} /> Back</button>
          <span className="truncate text-sm text-zinc-300">{activeEpisode.title || series.name}</span>
        </div>
        <div className="min-h-0 flex-1">
          <LocalMedia key={activeEpisode.id} source={activeEpisode.streamUrl || api.streamEpisodeUrl(activeEpisode.id)}>
            {url => <LiveEngine source={url} channelName={activeEpisode.title || series.name} recording />}
          </LocalMedia>
        </div>
      </div>
    )
  }

  if (activeEpisode && !selectedPlayerType) {
    return (
      <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
        <div className="bg-[#1a1a1a] p-8 rounded-xl max-w-md w-full border border-white/10 shadow-2xl">
          <h2 className="text-2xl font-bold mb-6 text-white text-center">Choose Video Player</h2>
          <div className="flex flex-col gap-4">
            <button onClick={() => setSelectedPlayerType('vod')} className="bg-[#2d2546] hover:bg-[#3d3556] p-4 rounded-lg text-left transition border border-transparent hover:border-white/20">
              <div className="font-bold text-white mb-1 flex items-center gap-2"><Play size={18} /> Standard VOD Player</div>
              <div className="text-sm text-white/60">Optimized for movies and series, supports resuming, subtitles, and standard codecs.</div>
            </button>
            <button onClick={() => setSelectedPlayerType('live')} className="bg-white/5 hover:bg-white/10 p-4 rounded-lg text-left transition border border-white/10 hover:border-white/30">
              <div className="font-bold text-white mb-1 flex items-center gap-2"><Tv size={18} /> Advanced player</div>
              <div className="text-sm text-white/60">Decode more video and audio formats on this device, including HEVC and Dolby Digital Plus.</div>
            </button>
          </div>
          <button onClick={() => { setActiveEpisode(null); setSelectedPlayerType(null); }} className="mt-6 w-full py-3 text-white/50 hover:text-white transition font-medium">Cancel</button>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full h-full overflow-y-auto bg-[#0a0a0a] text-white p-8 md:p-16">
      <Link href={returnTo("series")} className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 hover:bg-white/20"><ArrowLeft size={16}/> Back to results</Link>
      <div className="max-w-6xl flex flex-col md:flex-row gap-12 items-start mt-4">
        
        {/* Poster - Purple fallback style from screenshot */}
        <div className="w-[300px] aspect-[2/3] rounded-xl overflow-hidden flex-shrink-0 bg-[#2d2546] border-none shadow-2xl flex flex-col items-center justify-center text-center p-6 relative">
          {series.poster ? (
            <img src={series.poster} alt={series.name} className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <>
              <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="currentColor" className="text-white/40 mb-4">
                <path d="M19.82 2H4.18C2.97602 2 2 2.97602 2 4.18v15.64C2 21.024 2.97602 22 4.18 22h15.64c1.204 0 2.18-.976 2.18-2.18V4.18C22 2.97602 21.024 2 19.82 2zM7 2h1v4H7V2zm4 0h1v4h-1V2zm4 0h1v4h-1V2zm-9.5 6h13c.8284 0 1.5.6716 1.5 1.5v11c0 .8284-.6716 1.5-1.5 1.5h-13c-.8284 0-1.5-.6716-1.5-1.5v-11C4 8.6716 4.6716 8 5.5 8z" />
              </svg>
              <h2 className="text-white text-lg font-medium tracking-wide">{series.name}</h2>
            </>
          )}
        </div>

        {/* Details */}
        <div className="flex flex-col flex-1 pt-2">
          
          <h1 className="text-4xl md:text-5xl font-sans font-bold text-white tracking-tight leading-tight mb-4">
            {series.name} {series.year ? `(${series.year})` : ''}
          </h1>

          <div className="mb-6">
            {series.category && (
              <span className="px-3 py-1.5 bg-transparent border border-white/20 rounded-md text-sm font-medium text-zinc-300">
                {series.category.name}
              </span>
            )}
          </div>

          {(series.description || series.director || series.actors) && (
            <div className="flex flex-col gap-6 mb-8">
              {series.description && (
                <p className="text-[15px] text-zinc-300 leading-relaxed max-w-3xl">
                  {series.description}
                </p>
              )}

              {series.actors && (
                <div>
                  <h3 className="text-xs text-zinc-500 font-medium mb-1">Actors</h3>
                  <p className="text-sm font-semibold text-zinc-200">{series.actors}</p>
                </div>
              )}

              {series.director && (
                <div>
                  <h3 className="text-xs text-zinc-500 font-medium mb-1">Director</h3>
                  <p className="text-sm font-semibold text-zinc-200">{series.director}</p>
                </div>
              )}
            </div>
          )}

          {!local && <div className="flex flex-wrap items-center gap-4 mt-2">
            <button 
              onClick={handleFavoriteToggle}
              disabled={isDemo}
              className={`px-6 py-3 rounded-md font-medium text-[15px] transition flex items-center gap-2 ${
                isFavorite 
                  ? "bg-primary text-white hover:bg-primary/90" 
                  : "bg-[#4d4d4d] text-white hover:bg-[#5a5a5a]"
              } ${isDemo ? "opacity-50 cursor-not-allowed" : ""}`}
              title={isDemo ? "Favorites disabled in demo mode" : ""}
            >
              {isFavorite ? <Heart className="w-5 h-5 fill-current" /> : <span className="text-xl leading-none mr-1">+</span>} 
              {isFavorite ? "Favorited" : "Add to favorites"}
            </button>
          </div>}
        </div>
      </div>

      {/* Seasons & Episodes */}
      <div className="max-w-6xl mt-16 pt-8 border-t border-white/10">
        <div className="flex gap-4 flex-wrap items-center mb-6">
              <h2 className="text-2xl font-bold mr-auto">Episodes</h2>
              <a href="/party" target="_blank" rel="noopener noreferrer" title="Open a room in a new tab and share this tab"
                className="inline-flex items-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm font-semibold hover:bg-white/20">
                <UsersRound size={17}/> Watch with friends ↗</a>
              {start && <button className="flex items-center gap-2 px-5 py-3 rounded-full bg-primary font-bold hover:brightness-125"
                onClick={() => { updatePrefs({ autoNext: true }); setActiveEpisode(start); setSelectedPlayerType('vod') }}>
                <Play size={16} fill="currentColor"/> {start.id === last ? 'Resume binge' : 'Binge watch'}</button>}
              {episodes.length > 1 && <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={prefs.autoNext} onChange={e => updatePrefs({ autoNext: e.target.checked })}/>
                Autoplay next</label>}
            </div>
        
        {(!series.seasons || series.seasons.length === 0) ? (
          <div className="text-zinc-500 py-8">
            No episodes synced yet.
          </div>
        ) : (
          <div className="space-y-12">
            {series.seasons.map((season: any) => (
              <div key={season.id}>
                <h3 className="text-xl font-bold mb-4 text-white/90">Season {season.seasonNumber}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {season.episodes?.map((ep: any) => (
                    <div 
                      key={ep.id} 
                      onClick={() => {
                        setActiveEpisode(ep)
                        setSelectedPlayerType(null)
                      }}
                      className="bg-[#1a1a1a] rounded-lg overflow-hidden border border-white/5 hover:border-white/20 transition group cursor-pointer flex flex-col"
                    >
                      <div className="aspect-video bg-[#2d2546] relative flex-shrink-0">
                        {!prefs.spoilers && ep.backdrop ? (
                          <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url('${ep.backdrop}')` }} />
                        ) : (
                          <div className="absolute inset-0 flex items-center justify-center text-white/20 font-medium">S{season.seasonNumber} E{ep.episodeNumber}</div>
                        )}
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-sm">
                          <div className="bg-white rounded-full p-2 flex items-center justify-center shadow-md">
                            <Play className="fill-black w-6 h-6 ml-1" />
                          </div>
                        </div>
                      </div>
                      <div className="p-4 flex flex-col flex-1">
                        <div className="text-xs text-zinc-400 font-medium mb-1">Episode {ep.episodeNumber}</div>
                        <div className="font-medium text-white line-clamp-2 text-sm leading-snug flex-1">{(!prefs.spoilers && (ep.title || ep.name)) || `Episode ${ep.episodeNumber}`}</div>
                        <div className="mt-3 flex items-center justify-between">
                          {ep.duration ? (
                            <div className="text-xs text-zinc-500">{Math.floor(ep.duration / 60)}m</div>
                          ) : <div />}
                          {!local && <a
                            href={api.downloadEpisodeUrl(ep.id)}
                            download
                            onClick={async (e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              try {
                                await api.checkDownloadLimit();
                                window.location.href = api.downloadEpisodeUrl(ep.id);
                              } catch (err: any) {
                                alert(err.message || 'Download limit exceeded.');
                              }
                            }}
                            className="p-1.5 bg-white/5 hover:bg-white/10 rounded-md transition text-zinc-400 hover:text-white"
                            title="Download Episode"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                          </a>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
