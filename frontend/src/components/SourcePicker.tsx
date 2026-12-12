'use client'

import { returnTo } from "@/lib/browseState"
import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronRight, Layers, Play } from 'lucide-react'
import { catalog, type Title } from '@/lib/catalog'
import type { CatalogItem, Kind } from '@/lib/playlists'

interface Props {
  kind: Kind
  id: string
  children: (id: string, local?: CatalogItem) => ReactNode
}

export function SourcePicker({ kind, id, children }: Props) {
  const [title, setTitle] = useState<Title | null>()
  const [chosen, setChosen] = useState<CatalogItem>()

  useEffect(() => {
    let current = true
    catalog(kind).then(index => {
      if (current) setTitle(index.byId.get(id) ?? null)
    }).catch(() => { if (current) setTitle(null) })
    return () => { current = false }
  }, [kind, id])

  if (title === undefined) return <p className="p-10 text-center text-zinc-400" role="status">Loading sources…</p>
  if (!title && id.startsWith('local-')) {
    return <p className="p-10 text-center">This playlist is unavailable here. <Link className="underline" href="/providers">Open providers</Link></p>
  }
  const multiple = title && title.sources.length > 1
  if (multiple && !chosen) {
    return (
      <section className="mx-auto w-full max-w-xl px-5 py-8 sm:py-14" style={{ fontFamily: 'var(--font-geist-sans), Arial, sans-serif' }}>
        <Link href={returnTo(kind)} className="mb-8 inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white">
          <ArrowLeft size={16} />{kind === 'live' ? 'Live TV' : kind === 'movies' ? 'Movies' : 'Series'}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title.name}</h1>
        <p className="mb-5 mt-2 text-sm text-zinc-400">Choose a source</p>
        <ul className="space-y-2.5">
          {title.sources.map((source, index) => (
            <li key={source.id}>
              <button className="group flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-zinc-900/80 p-4 text-left transition hover:border-white/30 hover:bg-zinc-800"
                onClick={() => setChosen(source)}>
                <span className="rounded-full bg-white/10 p-3 group-hover:bg-red-600"><Play fill="currentColor" size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{source.provider?.providerName || 'Source ' + (index + 1)}</span>
                  <span className="mt-1 block break-words text-sm text-zinc-400">{source.name} · {source.category?.name || 'Uncategorized'}</span>
                  {source.seasons && <span className="mt-1 block text-xs text-zinc-400">
                    {source.seasons.reduce((total, season) => total + season.episodes.length, 0)} episodes
                  </span>}
                  {source.streamUrl?.startsWith('http:') && location.protocol === 'https:' &&
                    !['localhost', '127.0.0.1'].includes(new URL(source.streamUrl).hostname) && (
                    <span className="mt-1 block text-xs text-amber-300">HTTP source · Choose how to play</span>
                  )}
                </span>
                <ChevronRight size={18} className="shrink-0 text-zinc-400" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  const selected = chosen || title?.sources[0]
  return (
    <div className="flex h-full min-h-0 flex-col">
      {multiple && (
        <div className="flex shrink-0 justify-center px-3 py-2">
          <button type="button" onClick={() => setChosen(undefined)}
            className="flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm hover:bg-white/10">
            <Layers size={15} /><span className="truncate">{selected?.provider?.providerName}</span>
            <span className="shrink-0 text-zinc-400">Change source</span>
          </button>
        </div>
      )}
      {children(selected?.id || id, selected?.id.startsWith('local-') ? selected : undefined)}
    </div>
  )
}
