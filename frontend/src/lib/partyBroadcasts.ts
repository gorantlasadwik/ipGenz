import type { CatalogItem } from './playlists'

export const feeds = [
  { room: 'world', title: 'DW Español', language: 'Spanish', url: 'https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/master.m3u8' },
  { room: 'arabic', title: 'DW Arabic', language: 'Arabic', url: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/master.m3u8' },
  { room: 'international', title: 'DW Russian', language: 'Russian', url: 'https://dwamdstream110.akamaized.net/hls/live/2017971/dwstream110/master.m3u8' },
]

// Use the same fixed public channel list as the home page. Never resolve a
// network address supplied by a peer.
export function broadcast(feed?:string) {
  return feeds.find(item => feed === 'dw:'+item.room)
}

export function broadcasts():CatalogItem[] {
  return feeds.map(item=>({
    id:'public-dw-'+item.room, name:item.title, streamUrl:item.url, feed:'dw:'+item.room,
    providerId:'public-dw', provider:{providerName:'DW · '+item.language},
    category:{id:'public-dw',name:'Live broadcast'},
  }))
}
