import type { CatalogItem, Kind } from './playlists'

// Only used in empty demo sections. These finite test clips are served from
// our own origin. A connected provider or local import replaces the samples.
export function demoTitles(kind: Kind): CatalogItem[] {
  const media = (file: string) => new URL('/demo/' + file, location.origin).href
  const sample = (id: string, name: string, poster: string, providerName: string): CatalogItem => ({
    id: 'local-demo-' + id,
    name,
    category: { id: 'demo', name: 'Playback sample' },
    providerId: 'local-demo',
    provider: { providerName },
    poster: media(poster + '.jpg'),
  })
  if (kind === 'series') {
    return [{
      ...sample('series', 'Horizon Studies', 'twilight', 'ipGenz samples'),
      seasons: [{
        id: 'local-demo-season', seasonNumber: 1,
        episodes: [
          { id: 'local-demo-ep1', episodeNumber: 1, title: 'Tide', streamUrl: media('tide.mp4') },
          { id: 'local-demo-ep2', episodeNumber: 2, title: 'Twilight', streamUrl: media('twilight.mp4') },
        ],
      }],
    }]
  }
  const live = kind === 'live'
  const file = live ? 'channel' : 'afterglow'
  return [false, true].map(low => {
    const source = low ? '216p · Low bandwidth' : '360p · Standard'
    const id = file + (low ? '-low' : '')
    return {
      ...sample(id, live ? 'Channel Check' : 'Afterglow', file, source),
      streamUrl: media(id + (live ? '.ts' : '.mp4')),
      logo: live ? media('channel.jpg') : undefined,
      category: { id: 'demo', name: live ? '65-second channel sample' : '20-second film sample' },
    }
  })
}
