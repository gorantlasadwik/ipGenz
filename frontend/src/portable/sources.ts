import { parsePlaylist } from '../lib/playlists'
import { originalHttpUrl } from '../lib/secureMedia'

export type Source = { title: string; url: string; recording: boolean; file?: File; feed?: string }

export function streamAddress(input: string) {
  const value = input.trim()
  if (!/^https?:\/\//i.test(value) || /[\\\r\n\t]/.test(value)) return
  try {
    const url = new URL(value)
    if (url.username || url.password) return
    if (url.protocol === 'http:') return originalHttpUrl(value)
    if (url.protocol === 'https:') return url
  } catch { /* Show the caller's invalid URL message. */ }
}

export function playlistSources(text: string) {
  const list = parsePlaylist(text, 'portable', 'Local file')
  const sources: Source[] = []
  function add(title: string, input: string | undefined, recording: boolean, feed?: string) {
    const url = input && streamAddress(input)
    if (url) sources.push({ title, url: url.href, recording, ...(feed && { feed }) })
  }
  for (const channel of list.live) add(channel.name, channel.streamUrl, false, channel.feed)
  for (const movie of list.movies) add(movie.name, movie.streamUrl, true)
  for (const series of list.series) {
    for (const season of series.seasons || []) {
      for (const episode of season.episodes) {
        add(series.name + ' · S' + season.seasonNumber + ' E' + episode.episodeNumber, episode.streamUrl, true)
      }
    }
  }
  return sources
}
