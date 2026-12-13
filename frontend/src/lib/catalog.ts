import { api } from './api'
import { demoTitles } from './demo'
import { localPlaylists, type CatalogItem, type Kind } from './playlists'

export type Title = CatalogItem & { sources: CatalogItem[] }
type Index = ReturnType<typeof buildIndex>
const cache = new Map<Kind, { expires: number; pending: Promise<Index> }>()
let readingFiles: ReturnType<typeof localPlaylists> | undefined
let scope = ''

function clean(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
}

// Region, language, channel numbers, editions and release years are significant.
export function identify(kind: Kind, item: Pick<CatalogItem,'name'|'year'>) {
  let name = item.name.normalize('NFKC').trim().replace(/\s+/g, ' ')
  let year = kind === 'live' ? undefined : item.year
  for (;;) {
    const shorter = name.replace(/(?:[\s|·_-]+[[(]?|[[(])(?:uhd|fhd|hd|sd|4k|8k|2160p|1080[pi]|720p|480p|hevc|h\.?26[45])[\])]?$/i, '').trim()
    if (shorter && shorter !== name) {
      name = shorter
      continue
    }
    const date = kind !== 'live' && name.match(/(?:\s+|[[(])((?:19|20)\d{2})[)\]]?$/)
    if (!date || !date.index || (year && year !== Number(date[1]))) break
    year = Number(date[1])
    name = name.slice(0, date.index).trim()
  }
  return { key: JSON.stringify([clean(name), year || null]), name, year }
}

export function buildIndex(kind: Kind, items: CatalogItem[]) {
  const groups = new Map<string, Title>()
  const byId = new Map<string, Title>()
  const categories = new Map<string, { id: string; name: string; titles: Set<Title> }>()
  const addresses = new Set<string>()
  for (const item of items) {
    if (byId.has(item.id)) continue
    const { key, year } = identify(kind, item)
    let group = groups.get(key)
    if (!group) {
      group = { ...item, year, sources: [] }
      groups.set(key, group)
    }
    const media = item.streamUrl || item.seasons?.map(season =>
      [season.seasonNumber, season.episodes.map(ep => [ep.episodeNumber, ep.streamUrl])])
    const identity = media ? JSON.stringify([key, media]) : ''
    if (!identity || !addresses.has(identity)) group.sources.push(item)
    if (group.sources.length === 2) {
      const first = identify(kind, group.sources[0])
      group.name = year ? first.name + ' (' + year + ')' : first.name
    }
    if (identity) addresses.add(identity)
    byId.set(item.id, group)
    const label = item.category?.name || 'Uncategorized'
    const categoryKey = clean(label)
    let category = categories.get(categoryKey)
    if (!category) {
      category = { name: label, id: item.category?.id || categoryKey, titles: new Set() }
      categories.set(categoryKey, category)
    }
    category.titles.add(group)
  }
  const all = Array.from(groups.values())
  const categoryList = Array.from(categories.values(), ({ id, name, titles }) => ({
    id, name, _count: { channels: titles.size, movies: titles.size, series: titles.size },
  })).sort((a, b) => a.name.localeCompare(b.name))
  return { all, byId, categoryList, categories }
}

async function fetchRows(kind: Kind): Promise<CatalogItem[]> {
  const rows: CatalogItem[] = []
  let after = ''
  for (;;) {
    const page: CatalogItem[] | null = await api.catalogPage(kind, after)
    if (page === null) {
      // Compatibility with the original API until the metadata endpoint is deployed.
      const providers = await api.getProviders()
      const scope = kind === 'live' ? 'liveChannels' : kind
      const names = new Map<string, string>()
      let count = 0
      for (const provider of providers) {
        names.set(provider.id, provider.providerName)
        count += provider._count?.[scope] || 0
      }
      if (!providers.length) return []
      const load = { live: api.getLiveChannels, movies: api.getMovies, series: api.getSeries }[kind]
      const data: CatalogItem[] = await load(undefined, count || 500)
      return data.map(({ id, name, category, providerId, logo, poster, year, rating }) => ({
        id, name, category, providerId, logo, poster, year, rating,
        provider: { providerName: names.get(providerId) || 'Provider' },
      }))
    }
    rows.push(...page)
    if (page.length < 2000) return rows
    const last = page[page.length - 1].id
    if (after === last) throw new Error('Catalog page did not advance.')
    after = last
  }
}

export function clearCatalog() {
  cache.clear()
  readingFiles = undefined
}

// Home and search request all three sections together. Read large playlists once.
function readFiles() {
  if (readingFiles) return readingFiles
  const request = localPlaylists().finally(() => {
    if (readingFiles === request) readingFiles = undefined
  })
  readingFiles = request
  return request
}

export function catalog(kind: Kind) {
  const currentScope = JSON.stringify([localStorage.getItem('token'), localStorage.getItem('profileId')])
  if (scope !== currentScope) {
    scope = currentScope
    clearCatalog()
  }
  const previous = cache.get(kind)
  if (previous && previous.expires > Date.now()) return previous.pending
  const pending = Promise.allSettled([
    fetchRows(kind),
    readFiles(),
  ]).then(([remote, local]) => {
    const files = local.status === 'fulfilled' ? local.value : []
    const demo = localStorage.getItem('isDemo') === 'true'
    if (remote.status === 'rejected' && !files.length && !demo) throw remote.reason
    const rows = remote.status === 'fulfilled' ? remote.value : []
    const items = rows.concat(files.flatMap(file => file.items[kind]))
    return buildIndex(kind, demo && !items.length ? demoTitles(kind) : items)
  })
  cache.set(kind, { expires: Date.now() + 60000, pending })
  pending.catch(() => {
    if (cache.get(kind)?.pending === pending) cache.delete(kind)
  })
  return pending
}

// Cache normalized names once per catalog entry. A one-character search
// should find "Discovery", without matching the D in every HD label.
function searchable(value: string) {
  return clean(value).normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC')
}

const names = new WeakMap<Title, { full: string; name: string }[]>()
function aliases(title: Title) {
  const known = names.get(title)
  if (known) return known
  const values = new Set([title.name, ...title.sources.map(source => source.name)])
  const result = Array.from(values, raw => {
    const full = searchable(raw)
    const name = full.replace(/\[(?:geo[- ]blocked|not 24\/7|occasional|offline)\]/gi, ' ')
      .replace(/(?:^|\s)[[(]?(?:[48]k|uhd|fhd|hd|sd|hevc|h\.?26[45]|\d{3,4}[pi])[\])]?(?=\s|$)/gi, ' ').trim()
    return { full, name: name || full }
  })
  names.set(title, result)
  return result
}

export function filterSection(sorted: Title[], query: string) {
  const needle = searchable(query)
  if (!needle) return sorted
  const one = Array.from(needle).length === 1
  const starts: Title[] = []
  const rest: Title[] = []
  for (const title of sorted) {
    let found = false
    let prefix = false
    for (const alias of aliases(title)) {
      const name = one ? alias.name : alias.full
      if (name.startsWith(needle)) { prefix = true; break }
      if (name.includes(needle)) found = true
    }
    if (prefix) starts.push(title)
    else if (found) rest.push(title)
  }
  return starts.concat(rest)
}

export function filterCategories<T extends { name: string }>(categories: T[], query: string) {
  const needle = searchable(query)
  if (!needle) return categories
  const exact: T[] = []
  const prefix: T[] = []
  const contains: T[] = []
  for (const category of categories) {
    const label = searchable(category.name)
    if (label === needle) exact.push(category)
    else if (label.startsWith(needle)) prefix.push(category)
    else if (label.includes(needle)) contains.push(category)
  }
  return [...exact, ...prefix, ...contains]
}

export function sortedSection(index: Index | undefined, categoryId: string | undefined, sort: string) {
  if (!index) return []
  const category = categoryId && Array.from(index.categories.values()).find(c => c.id === categoryId)
  const items = category ? Array.from(category.titles) : index.all.slice()
  return items.sort((a, b) => {
    if (sort === 'name-desc') return b.name.localeCompare(a.name)
    if (sort === 'rating-desc') return (b.rating || 0) - (a.rating || 0)
    if (sort === 'year-desc') return (b.year || 0) - (a.year || 0)
    if (sort === 'year-asc') return (a.year || 0) - (b.year || 0)
    return a.name.localeCompare(b.name)
  })
}

// Keep searches in the browser. Rank exact matches above approximate matches
// using the same bigram similarity as the original provider search.
export function searchTitles(titles: Title[], query: string) {
  const needle = searchable(query)
  if (!needle) return []
  const compact = needle.replace(/\s/g, '')
  const pairs = new Map<string, number>()
  for (let i = 1; i < compact.length; i++) {
    const pair = compact.slice(i - 1, i + 1)
    pairs.set(pair, (pairs.get(pair) || 0) + 1)
  }
  function score(value: string) {
    const name = searchable(value)
    if (name === needle) return 4
    if (name.startsWith(needle)) return 3
    if (name.includes(needle)) return 2
    if (compact.length < 3) return 0
    const candidate = name.replace(/\s/g, '')
    const remaining = new Map(pairs)
    let overlap = 0
    for (let i = 1; i < candidate.length; i++) {
      const pair = candidate.slice(i - 1, i + 1)
      const count = remaining.get(pair) || 0
      if (count) {
        overlap++
        remaining.set(pair, count - 1)
      }
    }
    return 2 * overlap / (candidate.length + compact.length - 2)
  }
  return titles.map(title => {
    let rank = score(title.name)
    for (const source of title.sources) {
      if (source.name !== title.name && rank < 4) rank = Math.max(rank, score(source.name))
    }
    return { title, rank }
  }).filter(item => item.rank > 0.22).sort((a, b) => b.rank - a.rank)
    .slice(0, 50).map(item => item.title)
}

export async function searchCatalog(query: string) {
  const [live, movies, series] = await Promise.all([catalog('live'), catalog('movies'), catalog('series')])
  return { channels: searchTitles(live.all, query), movies: searchTitles(movies.all, query), series: searchTitles(series.all, query) }
}

export async function homeShelf(kind: Kind, recommended: CatalogItem[]) {
  const index = await catalog(kind)
  const shelf = new Map<string, CatalogItem>()
  for (const item of recommended) {
    const title = index.byId.get(item.id)
    if (title) shelf.set(title.id, { ...item, id: title.id })
  }
  for (const title of index.all) {
    if (shelf.size >= 20) break
    if (!shelf.has(title.id)) shelf.set(title.id, title)
  }
  return [...shelf.values()]
}
