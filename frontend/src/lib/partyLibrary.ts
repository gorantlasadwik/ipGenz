import { api } from './api'
import type { CatalogItem, Kind } from './playlists'

export type PartyItem = {
  source: string | File
  label: string
  live?: boolean
  feed?: string
}

// Only the presenting browser resolves these addresses. Never put a catalog
// item, provider, filename or URL in a room packet.
export async function loadSelection(kind: Kind, selected: CatalogItem) {
  const item: (CatalogItem & { providerStreamId?: string }) | null =
    selected.streamUrl || selected.seasons?.length ? selected :
      await ({live:api.getLiveChannel, movies:api.getMovie, series:api.getSeriesById})[kind](encodeURIComponent(selected.id))
  if (!item) throw Error('Unavailable')
  return queueForSource(kind, item)
}

export function queueForSource(kind: Kind, item: CatalogItem & { providerStreamId?: string }): PartyItem[] {
  if (kind !== 'series') {
    if (!item.streamUrl) throw Error('No source')
    return [{ label:item.name, source:item.streamUrl, feed:item.providerStreamId || item.feed, live:kind === 'live' }]
  }
  const episodes = [...(item.seasons || [])].sort((a,b) => a.seasonNumber - b.seasonNumber)
    .flatMap(season => [...season.episodes].sort((a,b) => a.episodeNumber - b.episodeNumber)
      .filter(ep => !!ep.streamUrl).map(ep => ({
        label:'S' + season.seasonNumber + ' · E' + ep.episodeNumber + '  ' + (ep.title || item.name),
        source: ep.streamUrl,
      })))
  if (!episodes.length) throw Error('No episodes')
  return episodes
}
