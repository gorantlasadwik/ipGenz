import { originalHttpUrl } from './secureMedia'
import { playlistSources } from '../portable/sources'

// The link crosses a security boundary. Only a public channel ID can cross
// with it. Never include an account, provider URL, token, or return URL.
export const publicChannels = [
  { feed: 'MalappuramCableVision.in@SD', title: 'Malappuram Cable Vision', url: 'http://cloud.logichost.in:1935/live/mcvlive/playlist.m3u8', recording: false },
  { feed: 'MalabarChannelLive.in@SD', title: 'Malabar Channel Live', url: 'http://cloud.logichost.in:1935/live/malabarnews/index.m3u8', recording: false },
]

export function publicFeed(id: string) {
  return /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}\.[A-Za-z]{2,4}@[A-Za-z0-9_-]{1,60}$/.test(id) ? id : ''
}

export function publicPlayerLink(origin?: string, source = '', feed = '') {
  if (!origin) return
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return
    const preset = publicChannels.find(channel => channel.url === source)
    const id = preset?.feed || (publicHttpStream(source) && feed.startsWith('iptv-org:')
      ? publicFeed(feed.slice('iptv-org:'.length)) : '')
    if (id) url.hash = id
    return url.href
  } catch { return }
}

export function publicHttpStream(source: string) {
  const url = originalHttpUrl(source)
  if (url && !url.search && !url.hash && !/^\/(?:live|movie|series)\/[^/]+\/[^/]+\//i.test(url.pathname) &&
    !/\/(?:get|player_api|xmltv)\.php$/i.test(url.pathname)) return url
}

export const securePlayer = 'https://ip-genz.vercel.app/player'

export function securePlayerLink(feed = '') {
  const id = publicFeed(feed)
  return securePlayer + (id ? '#watch=' + id : '#return')
}

// The return location never leaves HTTPS. The catalog already restores its
// category, search and scroll position from this tab's session storage.
const returnKey = 'ipgenz.player.return'
function catalogSection(path: string) {
  return /^\/(live|movies|series)(?:\/|$)/.exec(path)?.[1] || 'player'
}

export function rememberPlayer(path: string, feed: string) {
  try {
    sessionStorage.setItem(returnKey, JSON.stringify({
      section: catalogSection(path), feed: publicFeed(feed),
    }))
  } catch { /* Storage may be unavailable in private browsing. */ }
}

export function takePlayerReturn() {
  try {
    const saved = sessionStorage.getItem(returnKey)
    sessionStorage.removeItem(returnKey)
    if (saved) {
      const { section, feed } = JSON.parse(saved)
      return { path: '/' + catalogSection('/' + section), feed: typeof feed === 'string' ? publicFeed(feed) : '' }
    }
  } catch { /* Return to the device player without saved state. */ }
  return { path: '/player', feed: '' }
}

export function secureFeed(hash: string) {
  return hash.startsWith('#watch=') ? publicFeed(hash.slice(7)) : ''
}

export function publicHttpsStream(source: string) {
  if (/^https:\/\//i.test(source) && publicHttpStream(source.replace(/^https:/i, 'http:'))) {
    return new URL(source)
  }
}

// Match locally against a fixed public directory in each browser context.
// The HTTP site cannot tell the HTTPS page to fetch an arbitrary URL.
export async function playerDirectory(signal: AbortSignal) {
  const response = await fetch('https://iptv-org.github.io/iptv/index.m3u', {
    credentials: 'omit', signal, referrerPolicy: 'no-referrer', redirect: 'error',
  })
  if (!response.ok) throw new Error('Directory unavailable')
  return playlistSources(await response.text())
}

export async function secureChannel(id: string, signal: AbortSignal) {
  if (!publicFeed(id)) return
  return (await playerDirectory(signal)).find(item => item.feed === id && publicHttpsStream(item.url))
}

export async function findPublicFeed(source: string, signal: AbortSignal) {
  const url = publicHttpStream(source) || publicHttpsStream(source)
  if (!url) return ''
  const match = (await playerDirectory(signal)).find(item => item.url === url.href)
  return publicFeed(match?.feed || '')
}
