'use client'

import { UsersRound } from "lucide-react"
import { remember } from '@/lib/preferences'
import { SourcePicker } from "@/components/SourcePicker"
import type { CatalogItem } from "@/lib/playlists"
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { ArrowLeft, Heart } from 'lucide-react'
import { returnTo } from "@/lib/browseState"
import Link from 'next/link'
import { api } from '@/lib/api'
import { LocalMedia } from '@/components/LocalMedia'
import { LiveEngine } from '@/components/LiveEngine'

interface Channel {
  id: string
  name: string
  streamUrl: string
  providerStreamId?: string
  category?: { name: string }
}

interface Favorite {
  id: string
  contentId: string
  contentType: string
}

export default function LiveChannelPage() {
  const { id } = useParams<{ id: string }>()
  return (
    <SourcePicker key={id} id={id} kind="live">
      {(sourceId, local) => <ChannelView key={sourceId} id={sourceId} local={local} />}
    </SourcePicker>
  )
}

function ChannelView({ id, local }: { id: string; local?: CatalogItem }) {
  const [channel, setChannel] = useState<Channel | null>()
  const [favorite, setFavorite] = useState<string | null>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { if (channel) remember("live", channel.id) }, [channel])

  useEffect(() => {
    let current = true
    const details = local ? Promise.resolve(local) : api.getLiveChannel(id)
    details.then(result => {
      if (current) setChannel(result)
    }).catch(() => { if (current) setChannel(null) })
    const profile = localStorage.getItem('profileId')
    if (profile && !local) {
      api.getFavorites(profile).then((items: Favorite[]) => {
        const item = items.find(f => f.contentId === id && f.contentType === 'CHANNEL')
        if (current) setFavorite(item?.id ?? null)
      }).catch(() => { if (current) setError('Could not load favorites.') })
    }
    return () => { current = false }
  }, [id, local])

  async function toggleFavorite() {
    const profile = localStorage.getItem('profileId')
    if (!profile || saving) return
    setSaving(true)
    setError('')
    try {
      if (favorite) {
        await api.removeFavorite(favorite)
        setFavorite(null)
      } else {
        const item = await api.addFavorite(profile, 'CHANNEL', id)
        if (!item.id) throw new Error()
        setFavorite(item.id)
      }
    } catch {
      setError('Could not update favorites.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mx-auto w-full max-w-[1320px] px-3 pb-8 text-white sm:px-8" style={{ fontFamily: 'var(--font-geist-sans), Arial, sans-serif' }}>
      <header className="flex items-center gap-3 py-3 sm:gap-4 sm:py-5">
        <Link href={returnTo("live")} aria-label="Back to results" className="rounded-full bg-white/5 p-3 hover:bg-white/15">
          <ArrowLeft size={19} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-zinc-400">{channel?.category?.name || 'Live TV'}</p>
          <h1 className="truncate text-lg font-semibold tracking-tight sm:text-2xl">
            {channel === undefined ? 'Opening channel…' : channel?.name || 'Channel unavailable'}
          </h1>
        </div>
        <a href="/party" target="_blank" rel="noopener noreferrer" aria-label="Watch with friends in a new tab"
          title="Watch with friends" className="rounded-full bg-white/5 p-3 hover:bg-white/15"><UsersRound size={19}/></a>
        {channel && favorite !== undefined && (
          <button aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={!!favorite}
            disabled={saving} onClick={toggleFavorite} className="rounded-full bg-white/5 p-3 hover:bg-white/15 disabled:opacity-50">
            <Heart size={20} className={favorite ? 'fill-red-500 text-red-500' : ''} />
          </button>
        )}
      </header>
      {error && <p role="status" className="mb-2 text-sm text-zinc-300">{error}</p>}
      {channel && (
        <div className="mx-auto aspect-video max-h-[calc(100dvh-13rem)] min-h-48 w-full overflow-hidden rounded-xl bg-black ring-1 ring-white/10 sm:rounded-2xl">
          <LocalMedia source={channel.streamUrl} feed={channel.providerStreamId}>
            {url => <LiveEngine source={url} channelName={channel.name}
              preferBrowserHls={url.startsWith("https:") && channel.providerStreamId?.startsWith("iptv-org:")} />}
          </LocalMedia>
        </div>
      )}
    </section>
  )
}
