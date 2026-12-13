import { broadcast } from './partyBroadcasts'
import { api } from './api'
import type { CatalogItem, Kind } from './playlists'
import { publicFeed, safeTitle, type Selection } from './partyTimeline'
import { demoTitles } from './demo'
import { catalog, identify } from './catalog'
import { checkDirectoryStream, findDirectoryAlternatives, findSecureMedia, httpsCandidates } from './secureMedia'

export type PartyItem = {
  source: string | File
  label: string
  live?: boolean
  feed?: string
  media?: Selection
  localId?: string
}

export async function loadSelection(kind: Kind, selected: CatalogItem) {
  const item: (CatalogItem & { providerStreamId?: string }) | null =
    selected.streamUrl || selected.seasons?.length ? selected :
      await ({live:api.getLiveChannel, movies:api.getMovie, series:api.getSeriesById})[kind](encodeURIComponent(selected.id))
  if (!item) throw Error('Unavailable')
  return queueForSource(kind, {...selected,...item})
}

export function queueForSource(kind: Kind, item: CatalogItem & { providerStreamId?: string }): PartyItem[] {
  const title = safeTitle(item.name)
  const ref: Selection = {kind,title}
  if (Number.isInteger(item.year) && item.year && item.year > 0 && item.year < 10000) ref.year = item.year
  if (item.providerId === 'local-demo' && item.id?.startsWith('local-demo-')) ref.sample = item.id
  if (kind !== 'series') {
    if (!item.streamUrl) throw Error('No source')
    const feed = publicFeed(item.providerStreamId || item.feed)
    if (kind === 'live' && feed && feed.length <= 180) ref.feed = feed
    return [{ label:item.name, source:item.streamUrl, feed, live:kind === 'live', media:ref, localId:item.id }]
  }
  const episodes = [...(item.seasons || [])].sort((a,b) => a.seasonNumber - b.seasonNumber)
    .flatMap(season => [...season.episodes].sort((a,b) => a.episodeNumber - b.episodeNumber)
      .filter(ep => !!ep.streamUrl).map(ep => ({
        label:'S' + season.seasonNumber + ' · E' + ep.episodeNumber + '  ' + (ep.title || item.name),
        source:ep.streamUrl, localId:ep.id,
        media:{ ...ref, season:season.seasonNumber, episode:ep.episodeNumber },
      })))
  if (!episodes.length) throw Error('No episodes')
  return episodes
}

export function matchesSelection(ref:Selection, item:CatalogItem) {
  if (ref.sample) return ref.sample === item.id
  if (ref.title === 'Private title') return false
  return identify(ref.kind,{name:ref.title,year:ref.year}).key === identify(ref.kind,item).key
}

async function publicChannel(feed:string, signal:AbortSignal, skip:string[] = []) {
  const dw = broadcast(feed)
  if (dw) return dw.url
  const options = await findDirectoryAlternatives(feed,skip,signal)
  for (const url of options) {
    if (signal.aborted) break
    const ready = await checkDirectoryStream(url,signal)
    if (ready) return ready
  }
  return ''
}

// Only resolve identifiers using this device's own library or the public directory.
// Never treat a string from another participant as a URL to fetch.
export async function resolveSelection(media:Selection, stop:AbortSignal):Promise<PartyItem> {
  if (media.feed && !media.sample && media.kind === 'live') {
    const source = await publicChannel(media.feed,stop)
    if (source) return {source, label:media.title, live:true, media, feed:media.feed}
  }
  if (stop.aborted) throw Error('Cancelled')
  const choices = media.sample ? demoTitles(media.kind) :
    localStorage.getItem('token') ? (await catalog(media.kind)).all.flatMap(t => t.sources) : []
  for (const choice of choices.filter(s => matchesSelection(media,s))) {
    if (stop.aborted) throw Error('Cancelled')
    try {
      const list = await loadSelection(media.kind,choice)
      const item = list.find(i => i.media?.season === media.season && i.media?.episode === media.episode)
      if (item) return item
    } catch { /* Another matching playlist may have this episode. */ }
  }
  throw Error('No matching title')
}

export async function roomUrl(item:PartyItem, stop:AbortSignal) {
  if (typeof item.source !== 'string') return ''
  const url = new URL(item.source,location.href)
  if (url.protocol === 'https:' || (url.protocol === 'http:' && location.protocol === 'http:')) return url.href
  if (url.protocol !== 'http:') return ''
  const feed = publicFeed(item.feed)
  const readable = await findSecureMedia(url.href,!!feed,stop)
  if (readable || !feed || stop.aborted) return readable
  return publicChannel(feed,stop,httpsCandidates(url.href,true))
}
