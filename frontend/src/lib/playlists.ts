export type Kind = 'live' | 'movies' | 'series'

export interface CatalogItem {
  id: string
  name: string
  category: { id: string; name: string }
  providerId: string
  feed?: string
  provider: { providerName: string }
  poster?: string
  logo?: string
  year?: number
  rating?: number
  streamUrl?: string
  seasons?: Season[]
}

interface Season {
  id: string
  seasonNumber: number
  episodes: { id: string; title: string; episodeNumber: number; streamUrl: string }[]
}

interface Playlist {
  profile: string
  id: string
  name: string
  items: Record<Kind, CatalogItem[]>
}

function address(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url
  } catch {
    return
  }
}

export function parsePlaylist(text: string, id: string, name: string) {
  const items: Playlist['items'] = { live: [], movies: [], series: [] }
  const seen = new Set<string>()
  const shows = new Map<string, CatalogItem>()
  let info = ''
  let sequence = 0
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (/^#EXTINF:/i.test(line)) {
      info = line
      continue
    }
    if (!info || !line || line.startsWith('#')) continue
    const metadata = info
    info = ''
    const url = address(line)
    if (!url || seen.has(url.href) || /\/(?:get|player_api)\.php$/i.test(url.pathname)) continue
    // Only a comma outside a quoted attribute starts the display name.
    const match = metadata.match(/^#EXTINF:(?:[^",]|"[^"]*")*,(.*)$/i)
    const fields = new Map(Array.from(metadata.matchAll(/([\w-]+)="([^"]*)"/g), m => [m[1].toLowerCase(), m[2]]))
    const title = match?.[1].trim() || fields.get('tvg-name')?.trim()
    if (!title || /^https?:\/\//i.test(title)) continue
    seen.add(url.href)
    const group = fields.get('group-title')?.trim() || 'Uncategorized'
    const logo = address(fields.get('tvg-logo') || '')?.href
    const entry: CatalogItem = {
      id: id + '-' + sequence++, name: title, providerId: id, provider: { providerName: name },
      category: { id: group, name: group },
    }
    const episode = title.match(/^(.+?)\s*[-–:|]?\s*\b(?:s(?:eason)?\s*(\d+)\s*[-.]?\s*e(?:pisode)?\s*(\d+)|(\d{1,2})x(\d{1,3}))\b(.*)$/i)
    if (episode || /\/(?:series|shows)\//i.test(url.pathname)) {
      const showName = episode?.[1].trim() || title
      const seasonNumber = Number(episode?.[2] ?? episode?.[4] ?? 1)
      const episodeNumber = Number(episode?.[3] ?? episode?.[5] ?? 1)
      const key = showName.normalize('NFKC').toLowerCase()
      let show = shows.get(key)
      if (!show) {
        show = { ...entry, name: showName, poster: logo, seasons: [] }
        shows.set(key, show)
        items.series.push(show)
      }
      let season = show.seasons!.find(s => s.seasonNumber === seasonNumber)
      if (!season) {
        season = { id: show.id + '-s' + seasonNumber, seasonNumber, episodes: [] }
        show.seasons!.push(season)
      }
      season.episodes.push({
        id: entry.id + '-ep', episodeNumber, streamUrl: url.href,
        title: episode?.[6].replace(/^[\s:–|-]+/, '') || 'Episode ' + episodeNumber,
      })
    } else if (/\/(?:movie|vod)\//i.test(url.pathname) ||
        (!/\/live\//i.test(url.pathname) && (/\.(mp4|mkv|avi|mov|m4v|webm|wmv)$/i.test(url.pathname) || /\b(movies?|vod|films?)\b/i.test(group)))) {
      items.movies.push({ ...entry, poster: logo, streamUrl: url.href })
    } else {
      if (fields.get('tvg-id')) entry.feed = fields.get('tvg-id')
      items.live.push({ ...entry, logo, streamUrl: url.href })
    }
  }
  for (const show of items.series) {
    show.seasons!.sort((a, b) => a.seasonNumber - b.seasonNumber)
    for (const season of show.seasons!) season.episodes.sort((a, b) => a.episodeNumber - b.episodeNumber)
  }
  return items
}

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ipgenz-playlists', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('files', { keyPath: ['profile', 'id'] }).createIndex('profile', 'profile')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function localPlaylists(): Promise<Playlist[]> {
  const profile = localStorage.getItem('profileId')
  if (!profile || !localStorage.getItem('token')) return []
  const db = await openLibrary()
  try {
    return await new Promise<Playlist[]>((resolve, reject) => {
      const read = db.transaction('files').objectStore('files').index('profile').getAll(profile)
      read.onsuccess = () => resolve((read.result as Playlist[]).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
      read.onerror = () => reject(read.error)
    })
  } finally {
    db.close()
  }
}

async function updateLibrary(profile: string, update: (store: IDBObjectStore) => void) {
  if (!profile || profile !== localStorage.getItem('profileId') || !localStorage.getItem('token')) {
    throw new Error('Choose a profile first.')
  }
  const db = await openLibrary()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      try {
        update(tx.objectStore('files'))
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  } finally {
    db.close()
  }
}

export async function importPlaylists(files: File[]) {
  const profile = localStorage.getItem('profileId') || ''
  const pending = new Map<string, Playlist>()
  let skipped = 0
  for (const file of files) {
    const bytes = await file.arrayBuffer()
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const id = 'local-' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
    const name = file.name.replace(/\.m3u8?$/i, '') || 'Playlist'
    const prefix = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2))
    const encoding = prefix[0] === 255 && prefix[1] === 254 ? 'utf-16le'
      : prefix[0] === 254 && prefix[1] === 255 ? 'utf-16be' : 'utf-8'
    const text = new TextDecoder(encoding).decode(bytes)
    const items = parsePlaylist(text, id, name)
    if (!items.live.length && !items.movies.length && !items.series.length) {
      skipped++
      continue
    }
    pending.set(id, { id, name, profile, items })
  }
  if (!pending.size) throw new Error('Choose exported M3U playlists with #EXTINF entries and media URLs.')
  await updateLibrary(profile, store => {
    for (const file of pending.values()) store.put(file)
  })
  return { saved: pending.size, skipped }
}

export function removePlaylist(id: string) {
  const profile = localStorage.getItem('profileId') || ''
  return updateLibrary(profile, store => store.delete([profile, id]))
}
