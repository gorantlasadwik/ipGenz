import type { Kind } from './playlists'
import type { Title } from './catalog'
import type { Visit } from './preferences'

export type LibraryRow = {
  contentId: string
  contentType: string
  positionSeconds?: number
  durationSeconds?: number
  content?: { title: string; seriesTitle?: string; seriesId?: string; posterUrl?: string; logoUrl?: string }
}
export type Card = { href: string; title: string; artwork?: string; detail: string; live?: boolean; percent?: number; credit?: string }
type Index = { all: Title[]; byId: Map<string, Title> }
type Library = Partial<Record<Kind, Index>>
const kinds: Kind[] = ['live', 'movies', 'series']
const types = { live: 'CHANNEL', movies: 'MOVIE', series: 'SERIES' }

function href(kind: Kind, id: string, episode?: string) {
  return '/' + kind + '/' + encodeURIComponent(id) + '?from=home' + (episode ? '&episode=' + encodeURIComponent(episode) : '')
}

export function card(kind: Kind, entry: Title, episode?: string): Card {
  const label = entry.sources.length > 1 ? entry.sources.length + ' sources' : entry.year
  return { href: href(kind, entry.id, episode), title: entry.name, artwork: entry.poster || entry.logo,
    detail: [entry.category?.name, label].filter(Boolean).join(' · '), live: kind === 'live' }
}

export function progress(rows: LibraryRow[], spoilers: boolean): Card[] {
  const results = new Map<string, Card>()
  for (const row of rows) {
    const item = row.content
    const episode = row.contentType === 'EPISODE'
    if (!item?.title || (episode && !item.seriesId)) continue
    const kind = episode ? 'series' : kinds.find(k => types[k] === row.contentType)
    if (!kind) continue
    const id = item.seriesId || row.contentId
    const total = row.durationSeconds || 0
    const played = row.positionSeconds || 0
    if (!played || (total && played >= total - 2) || results.has(id)) continue
    results.set(id, { href: href(kind, id, episode ? row.contentId : undefined), title: item.seriesTitle || item.title,
      artwork: item.posterUrl || item.logoUrl, live: kind === 'live', percent: total ? 100 * played / total : undefined,
      detail: [episode && !spoilers && item.title, total ? Math.ceil((total - played) / 60) + ' min left' : 'Resume'].filter(Boolean).join(' · ') })
  }
  return [...results.values()]
}

export function discover(library: Library, visits: Visit[], favorites: LibraryRow[], watched: LibraryRow[]) {
  const recent: Card[] = []
  const channels: { item: Card; count: number }[] = []
  const picks: { item: Card; score: number }[][] = []
  for (const visit of visits) {
    const entry = library[visit.kind]?.byId.get(visit.id)
    if (!entry) continue
    const item = card(visit.kind, entry, visit.episode)
    if (!recent.some(r => r.href === item.href)) recent.push(item)
    if (item.live) channels.push({ item, count: visit.count })
  }
  for (const kind of kinds) {
    const index = library[kind]
    if (!index) continue
    const seen = new Set<string>()
    const weights = new Map<string, number>()
    function add(id: string, weight: number) {
      const item = index?.byId.get(id)
      if (!item || !item.category?.name) return
      seen.add(item.id)
      const key = item.category.name
      weights.set(key, (weights.get(key) || 0) + weight)
    }
    for (const v of visits) if (v.kind === kind) add(v.id, Math.min(4, v.count))
    for (const v of favorites) if (v.contentType === types[kind]) add(v.contentId, 6)
    for (const v of watched) {
      if (v.contentType === types[kind]) add(v.contentId, 3)
      if (kind === 'series' && v.content?.seriesId) add(v.content.seriesId, 3)
    }
    if (!weights.size) continue
    const ordered = index.all.filter(t => !seen.has(t.id) && weights.has(t.category?.name))
      .sort((a, b) => weights.get(b.category.name)! - weights.get(a.category.name)! || (b.rating || 0) - (a.rating || 0))
    picks.push(ordered.slice(0, 20).map(t => ({ item: card(kind, t), score: weights.get(t.category.name)! })))
  }
  return {
    recent: recent.slice(0, 20),
    top: channels.sort((a,b) => b.count - a.count).slice(0, 12).map(c => c.item),
    picks: picks.flat().sort((a,b) => b.score - a.score).slice(0, 20).map(p => p.item),
  }
}

export type Show = { id: number; name: string; url: string; weight?: number; image?: { medium?: string }; genres?: string[] }
export function broadcasts(episodes: { show?: Show }[]): Card[] {
  const unique = new Map<number, Show>()
  for (const { show } of episodes) if (show?.name && show.url?.startsWith('https://www.tvmaze.com/')) unique.set(show.id, show)
  return Array.from(unique.values()).sort((a,b) => (b.weight || 0) - (a.weight || 0)).slice(0, 16)
    .map(s => ({ href: '/search?title=' + encodeURIComponent(s.name), artwork: s.image?.medium,
      title: s.name, detail: 'Search my library', credit: s.url }))
}
