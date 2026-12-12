import { api } from './api'
import { clearCatalog } from './catalog'

type Login = Awaited<ReturnType<typeof api.login>>

export function beginSession(data: Login) {
  if (!data?.access_token || !data.user?.id) throw new Error('Could not start a session. Please try signing in again.')
  localStorage.removeItem('profileId')
  localStorage.setItem('token', data.access_token)
  localStorage.setItem('isDemo', String(!!data.user.isDemo))
  localStorage.setItem('isSrk', String(data.user.email === 'srk@ipgenz.com'))
  localStorage.setItem('isPremiumTrial', String(!!data.user.isPremiumTrial))
  if (data.user.trialExpiry) localStorage.setItem('trialExpiry', data.user.trialExpiry)
  else localStorage.removeItem('trialExpiry')
  clearCatalog()
}

export const publicPlaylistUrl = 'https://iptv-org.github.io/iptv/index.m3u'

export async function addPublicTV() {
  const provider = await api.createProvider({
    providerName: 'IPTV-org · Public TV', providerType: 'M3U', playlistUrl: publicPlaylistUrl,
  })
  if (!provider?.id) throw new Error('The playlist could not be added.')
  await api.syncProvider(provider.id)
  clearCatalog()
  return provider.id as string
}
