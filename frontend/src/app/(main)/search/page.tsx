"use client"

import { useState, useEffect, useRef } from "react"
import { Search as SearchIcon, Play, Plus } from "lucide-react"
import { readView, saveView } from "@/lib/browseState"
import Link from "next/link"
import { searchCatalog } from "@/lib/catalog"

export default function SearchPage() {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<{ movies: any[]; series: any[]; channels: any[] }>({ movies: [], series: [], channels: [] })
  const [loading, setLoading] = useState(false)

  const root = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const restore = useRef(true)
  useEffect(() => {
    void Promise.resolve().then(() => {
      const title = new URLSearchParams(location.search).get('title')
      if (title) {
        saveView('search', { top: 0, left: [] })
        history.replaceState(history.state, '', '/search')
      }
      setQuery(title || readView("search").query)
      setReady(true)
    })
  }, [])

  function remember() {
    const el = root.current
    if (el) saveView("search", { query, top: el.scrollTop,
      left: Array.from(el.querySelectorAll<HTMLElement>(".overflow-x-auto"), row => row.scrollLeft) })
  }

  useEffect(() => {
    if (!ready) return
    saveView("search", { query })
    if (query.length < 2) {
      setLoading(false)
      setResults({ movies: [], series: [], channels: [] })
      return
    }

    let current = true
    const timer = setTimeout(async () => {
      setLoading(true)
      const data = await searchCatalog(query).catch(() => ({ movies: [], series: [], channels: [] }))
      if (!current) return
      setResults(data)
      setLoading(false)
    }, restore.current ? 0 : 180)

    return () => { current = false; clearTimeout(timer) }
  }, [query, ready])

  useEffect(() => {
    if (!restore.current || !Object.values(results).some(row => row.length)) return
    const frame = requestAnimationFrame(() => {
      const el = root.current
      if (!el) return
      const saved = readView("search")
      el.scrollTop = saved.top
      el.querySelectorAll<HTMLElement>(".overflow-x-auto").forEach((row, i) => { row.scrollLeft = saved.left[i] || 0 })
      restore.current = false
    })
    return () => cancelAnimationFrame(frame)
  }, [results])

  const hasResults = results.movies.length > 0 || results.series.length > 0 || results.channels.length > 0

  return (
    <div ref={root} className="w-full h-full overflow-y-auto px-4 sm:px-8 md:px-12 py-6 md:py-10">
      <div className="max-w-3xl mb-12 relative group">
        <div className="absolute inset-y-0 left-0 pl-3.5 md:pl-4 flex items-center pointer-events-none">
          <SearchIcon className="h-5 w-5 md:h-6 md:w-6 text-secondary-foreground group-focus-within:text-primary transition-colors" />
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => { restore.current = false; saveView("search", { top: 0, left: [] }); setQuery(e.target.value) }}
          placeholder="Search for movies, series, or live channels..."
          className="w-full bg-surface border border-white/10 rounded-full py-3 md:py-4 pl-11 md:pl-14 pr-5 md:pr-6 text-sm md:text-xl text-white placeholder:text-secondary-foreground focus:outline-none focus:border-white/30 focus:ring-1 focus:ring-white/30 transition-all shadow-lg"
        />
      </div>

      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {!loading && query.length >= 2 && !hasResults && (
        <div className="text-center py-20">
          <div className="text-5xl mb-4">🔍</div>
          <h2 className="text-2xl font-bold text-white mb-2">No Results Found</h2>
          <p className="text-secondary-foreground">No content matched "{query}". Try a different search term.</p>
        </div>
      )}

      {hasResults && (
        <div className="space-y-12">
          {results.movies.length > 0 && (
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white mb-4 border-b border-white/10 pb-2">
                Movies ({results.movies.length})
              </h2>
              <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
                {results.movies.map((movie: any) => (
                  <Link onClick={remember} href={`/movies/${movie.id}?from=search`} key={movie.id}
                    className="flex-none w-40 md:w-48 aspect-[2/3] relative rounded-lg overflow-hidden group cursor-pointer border border-white/5 hover:border-white/20 transition-all hover:scale-105">
                    {movie.poster ? (
                      <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url('${movie.poster}')` }} />
                    ) : (
                      <div className="absolute inset-0 bg-zinc-800 flex items-center justify-center p-2"><span className="text-white/30 text-xs text-center">{movie.name}</span></div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-3">
                      <div className="text-xs font-bold truncate">{movie.name}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {results.series.length > 0 && (
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white mb-4 border-b border-white/10 pb-2">
                Series ({results.series.length})
              </h2>
              <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
                {results.series.map((s: any) => (
                  <Link onClick={remember} href={`/series/${s.id}?from=search`} key={s.id}
                    className="flex-none w-40 md:w-48 aspect-[2/3] relative rounded-lg overflow-hidden group cursor-pointer border border-white/5 hover:border-white/20 transition-all hover:scale-105">
                    {s.poster ? (
                      <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url('${s.poster}')` }} />
                    ) : (
                      <div className="absolute inset-0 bg-zinc-800 flex items-center justify-center p-2"><span className="text-white/30 text-xs text-center">{s.name}</span></div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-3">
                      <div className="text-xs font-bold truncate">{s.name}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {results.channels.length > 0 && (
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white mb-4 border-b border-white/10 pb-2">
                Live Channels ({results.channels.length})
              </h2>
              <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
                {results.channels.map((ch: any) => (
                  <Link onClick={remember} href={`/live/${ch.id}?from=search`} key={ch.id}
                    className="flex-none w-64 bg-surface border border-white/10 rounded-xl p-4 hover:border-white/30 transition hover:scale-105 group cursor-pointer">
                    <h3 className="font-bold text-lg">{ch.name}</h3>
                    {ch.category && <p className="text-sm text-secondary-foreground">{ch.category.name}</p>}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {!query && (
        <div className="text-center py-20">
          <div className="text-5xl mb-4">🎬</div>
          <h2 className="text-2xl font-bold text-white mb-2">Search Your Library</h2>
          <p className="text-secondary-foreground">Type at least 2 characters to search across movies, series, and live channels.</p>
        </div>
      )}
    </div>
  )
}
