"use client"

import { useEffect, useState, useRef, useMemo } from "react"
import { Play, Search, ChevronDown, SlidersHorizontal, Plus, X } from "lucide-react"
import { readView, saveView } from "@/lib/browseState"
import Link from "next/link"
import { ResultCount, SectionSearch } from "@/components/SectionSearch"
import { catalog, sortedSection, filterSection, filterCategories } from "@/lib/catalog"

interface Category {
  id: string
  name: string
  _count?: { channels: number }
}

export default function LiveTvPage() {
  const [index, setIndex] = useState<Awaited<ReturnType<typeof catalog>>>()
  const [pageSize, setPageSize] = useState(100)
  const [loadError, setLoadError] = useState(false)
  const [categories, setCategories] = useState<Category[]>([])
  const [activeCategory, setActiveCategory] = useState<Category | null>(null)
  const [categoriesLoaded, setCategoriesLoaded] = useState(false)
  const [categoryQuery, setCategoryQuery] = useState("")
  const [channelsQuery, setChannelsQuery] = useState("")
  const [sortBy, setSortBy] = useState("name-asc")
  const [showSortDropdown, setShowSortDropdown] = useState(false)
  const [loading, setLoading] = useState(true)

  const [showCategories, setShowCategories] = useState(false)
  const gridContainerRef = useRef<HTMLDivElement>(null)
  const sidebarRef = useRef<HTMLDivElement>(null)
  const restore = useRef({ main: 0, sidebar: 0 })
  useEffect(() => {
    let current = true
    const saved = readView("live")
    catalog("live").then(result => {
      if (!current) return
      setIndex(result)
      setCategories(result.categoryList)
      setActiveCategory(result.categoryList.find(c => c.id === saved.category) || null)
      setCategoryQuery(saved.categoryQuery)
      setChannelsQuery(saved.query)
      setSortBy(saved.sort)
      setPageSize(saved.limit)
      restore.current = { main: saved.top, sidebar: saved.sidebar }
      setCategoriesLoaded(true)
      setLoading(false)
    }).catch(() => {
      if (current) { setLoadError(true); setLoading(false) }
    })
    return () => { current = false }
  }, [])

  useEffect(() => {
    if (!categoriesLoaded) return
    const frame = requestAnimationFrame(() => {
      if (gridContainerRef.current) gridContainerRef.current.scrollTop = restore.current.main
      if (sidebarRef.current) sidebarRef.current.scrollTop = restore.current.sidebar
    })
    return () => cancelAnimationFrame(frame)
  }, [categoriesLoaded])

  useEffect(() => {
    if (!categoriesLoaded) return
    saveView("live", { query: channelsQuery, categoryQuery, category: activeCategory?.id || "", sort: sortBy, limit: pageSize })
  }, [categoriesLoaded, channelsQuery, categoryQuery, activeCategory, sortBy, pageSize])

  const resetPosition = () => {
    setPageSize(100)
    saveView("live", { top: 0 })
    if (gridContainerRef.current) gridContainerRef.current.scrollTop = 0
  }
  function rememberResults() {
    saveView("live", { query: channelsQuery, categoryQuery, category: activeCategory?.id || "", sort: sortBy,
      top: gridContainerRef.current?.scrollTop || 0, sidebar: sidebarRef.current?.scrollTop || 0, limit: pageSize })
  }
  const handleSelectCategory = (cat: Category | null) => {
    resetPosition()
    setActiveCategory(cat)
  }

  const totalChannelsCount = index?.all.length ?? 0
  const channels = useMemo(() => sortedSection(index, activeCategory?.id, sortBy), [index, activeCategory, sortBy])

  // Filter categories based on search query
  const filteredCategories = filterCategories(categories, categoryQuery)
  function findCategory(value: string) {
    setCategoryQuery(value)
    if (sidebarRef.current) sidebarRef.current.scrollTop = 0
  }
  function chooseFirst(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing && filteredCategories.length) {
      handleSelectCategory(filteredCategories[0])
      setShowCategories(false)
    }
  }

  const processedChannels = useMemo(() => filterSection(channels, channelsQuery), [channels, channelsQuery])

  if (loading && channels.length === 0 && categories.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (loadError) return <p role="alert" className="p-10 text-center">Could not load the catalog. Refresh to try again.</p>
  if (!loading && totalChannelsCount === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-black text-white min-h-[60vh] p-8 w-full">
        <div className="max-w-md text-center space-y-6">
          <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/10">
            <SlidersHorizontal className="w-10 h-10 text-zinc-400" />
          </div>
          <h2 className="text-3xl font-black tracking-tight">No Channels Available</h2>
          <p className="text-zinc-400 text-sm font-medium">
            To view live channels, please connect and synchronize an IPTV provider first.
          </p>
          <Link 
            href="/providers" 
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-white font-bold px-8 py-3 rounded-full transition shadow-lg shadow-primary/20 cursor-pointer"
          >
            <Plus size={18} /> Connect Provider
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full overflow-hidden w-full bg-background text-white relative">
      {/* Categories Sidebar */}
      <div className="hidden md:flex w-64 border-r border-white/10 bg-black/40 overflow-y-auto flex-shrink-0 flex-col">
        <div className="p-6 flex-shrink-0 border-b border-white/5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold tracking-tight text-white font-outfit">Live TV</h2>
            <div className="text-xs text-secondary-foreground bg-white/5 px-2 py-0.5 rounded-full border border-white/10">
              {totalChannelsCount} Total
            </div>
          </div>
          {/* Category Search Input */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              placeholder="Search categories..."
              value={categoryQuery}
              onKeyDown={chooseFirst}
              onChange={e => findCategory(e.target.value)}
              className="w-full bg-zinc-900/80 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-primary/80 transition-colors"
            />
          </div>
        </div>

        <div ref={sidebarRef} className="flex-1 overflow-y-auto p-4 space-y-1">
          <button
            onClick={() => handleSelectCategory(null)}
            className={`w-full text-left px-3 py-2.5 rounded-lg font-medium text-sm transition-all duration-200 flex items-center justify-between ${!activeCategory ? "bg-primary text-white shadow-lg shadow-primary/20" : "text-zinc-400 hover:bg-white/5 hover:text-white"}`}
          >
            <span>All Channels</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${!activeCategory ? "bg-white/20 text-white" : "bg-white/5 text-zinc-500"}`}>
              {totalChannelsCount}
            </span>
          </button>
          {filteredCategories.map(cat => (
            <button
              key={cat.id}
              onClick={() => handleSelectCategory(cat)}
              className={`w-full text-left px-3 py-2.5 rounded-lg font-medium text-sm transition-all duration-200 flex items-center justify-between ${activeCategory?.id === cat.id ? "bg-primary text-white shadow-lg shadow-primary/20" : "text-zinc-400 hover:bg-white/5 hover:text-white"}`}
            >
              <span className="truncate pr-2">{cat.name}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${activeCategory?.id === cat.id ? "bg-white/20 text-white" : "bg-white/5 text-zinc-500"}`}>
                {cat._count?.channels || 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Categories Drawer Overlay */}
      {showCategories && (
        <>
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-200"
            onClick={() => setShowCategories(false)}
          />
          <div className="fixed inset-y-0 left-0 w-64 bg-zinc-950 border-r border-white/10 z-50 p-6 flex flex-col md:hidden animate-in slide-in-from-left duration-300">
            <div className="flex items-center justify-between mb-6 flex-shrink-0">
              <h2 className="text-xl font-bold tracking-tight text-white font-outfit">Categories</h2>
              <button onClick={() => setShowCategories(false)}>
                <X size={20} className="text-zinc-400 hover:text-white" />
              </button>
            </div>
            
            {/* Category Search Input */}
            <div className="relative mb-4 flex-shrink-0">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
              <input
                type="text"
                placeholder="Search categories..."
                value={categoryQuery}
                onKeyDown={chooseFirst}
                onChange={e => findCategory(e.target.value)}
                className="w-full bg-zinc-900 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none"
              />
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-1">
              <button
                onClick={() => { handleSelectCategory(null); setShowCategories(false); }}
                className={`w-full text-left px-3 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center justify-between ${!activeCategory ? "bg-primary text-white" : "text-zinc-400 hover:bg-white/5"}`}
              >
                <span>All Channels</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/10">{totalChannelsCount}</span>
              </button>
              {filteredCategories.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => { handleSelectCategory(cat); setShowCategories(false); }}
                  className={`w-full text-left px-3 py-2.5 rounded-lg font-medium text-sm transition-all flex items-center justify-between ${activeCategory?.id === cat.id ? "bg-primary text-white" : "text-zinc-400 hover:bg-white/5"}`}
                >
                  <span className="truncate pr-2">{cat.name}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full flex-shrink-0 bg-white/10">{cat._count?.channels || 0}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Channels Grid */}
      <div ref={gridContainerRef} className="flex-1 overflow-y-auto p-4 sm:p-8 relative">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div className="flex items-center justify-between w-full md:w-auto">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white font-outfit">{activeCategory?.name || "All Channels"}</h1>
              <ResultCount limit={pageSize} matches={processedChannels.length} label="channels" query={channelsQuery}/>
            </div>
            {/* Mobile Categories Toggle Button */}
            <button 
              onClick={() => setShowCategories(true)}
              className="md:hidden bg-zinc-900 border border-white/10 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2"
            >
              <SlidersHorizontal size={14} />
              <span>Categories</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <SectionSearch label="channels" category={activeCategory?.name} value={channelsQuery}
              change={value => { resetPosition(); setChannelsQuery(value) }}/>

            {/* Sorting Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowSortDropdown(!showSortDropdown)}
                className="flex items-center gap-2 bg-zinc-900/90 border border-white/10 rounded-xl px-4 py-2 text-xs text-zinc-300 hover:text-white hover:border-white/20 transition-all font-medium focus:outline-none"
              >
                <SlidersHorizontal size={14} className="text-zinc-400" />
                <span>
                  {sortBy === "name-asc" && "Name (A-Z)"}
                  {sortBy === "name-desc" && "Name (Z-A)"}
                </span>
                <ChevronDown size={14} className={`text-zinc-500 transition-transform ${showSortDropdown ? "rotate-180" : ""}`} />
              </button>

              {showSortDropdown && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowSortDropdown(false)} />
                  <div className="absolute right-0 mt-2 w-48 bg-zinc-950/95 border border-white/10 rounded-xl shadow-2xl p-1 z-40 backdrop-blur-xl animate-in fade-in slide-in-from-top-1 duration-100">
                    <button
                      onClick={() => { resetPosition(); setSortBy("name-asc"); setShowSortDropdown(false); }}
                      className={`w-full text-left px-3 py-2 text-xs rounded-lg transition-colors hover:bg-white/5 ${sortBy === "name-asc" ? "text-primary font-semibold" : "text-zinc-300"}`}
                    >
                      Name (A-Z)
                    </button>
                    <button
                      onClick={() => { resetPosition(); setSortBy("name-desc"); setShowSortDropdown(false); }}
                      className={`w-full text-left px-3 py-2 text-xs rounded-lg transition-colors hover:bg-white/5 ${sortBy === "name-desc" ? "text-primary font-semibold" : "text-zinc-300"}`}
                    >
                      Name (Z-A)
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {processedChannels.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center px-12">
            <div className="text-6xl mb-4">📡</div>
            <h2 className="text-2xl font-bold text-white mb-2">No Channels Found</h2>
            <p className="text-secondary-foreground max-w-md">
              No channels match your filters. Try a different search term or category.
            </p>
          </div>
        ) : (
          <div className="title-grid grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {processedChannels.slice(0, pageSize).map(channel => (
              <Link 
                href={`/live/${channel.id}`} 
                key={channel.id} 
                className="group block title-tile"
                onClick={rememberResults}
                prefetch={false}
              >
                <div className="bg-surface border border-white/10 rounded-xl overflow-hidden hover:border-white/30 transition-all hover:scale-[1.02] shadow-lg">
                  <div className="h-32 bg-white/5 flex items-center justify-center relative p-4">
                    {channel.logo ? (
                      <img loading="lazy" decoding="async" src={channel.logo} alt={channel.name} className="max-h-24 max-w-full object-contain z-10" />
                    ) : (
                      <h3 className="text-lg font-black text-white/20 z-0 text-center uppercase break-all px-2">{channel.name}</h3>
                    )}
                    {channel.sources.length > 1 && (
                    <span className="absolute bottom-2 right-2 z-10 rounded-md bg-black/80 px-2 py-1 text-xs font-medium text-white">
                      {channel.sources.length} sources
                    </span>
                  )}
                  <div className="absolute inset-0 z-20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/45">
                      <div className="bg-primary p-4 rounded-full text-white shadow-xl shadow-primary/20">
                        <Play className="fill-current w-6 h-6 ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 border-t border-white/5">
                    <h3 className="font-bold text-sm text-white truncate">{channel.name}</h3>
                    {channel.category && (
                      <p className="text-xs text-secondary-foreground mt-0.5">{channel.category.name}</p>
                    )}
                  </div>
                </div>
              </Link>
            ))}
            {processedChannels.length > pageSize && (
              <button className="col-span-full mx-auto rounded-full border border-white/20 px-6 py-3 text-sm hover:bg-white/10"
                onClick={() => setPageSize(count => count + 100)}>Show more</button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
