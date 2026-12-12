type View = { category: string; categoryQuery: string; query: string; sort: string; limit: number; top: number; sidebar: number; left: number[] }

function key(section: string) {
  return 'ipgenz.browse.' + (localStorage.getItem('profileId') || 'guest') + '.' + section
}

export function readView(section: string): View {
  const defaults = { category: '', categoryQuery: '', query: '', sort: 'name-asc', limit: 100, top: 0, sidebar: 0, left: [] }
  try {
    return { ...defaults, ...JSON.parse(sessionStorage.getItem(key(section)) || '{}') }
  } catch { return defaults }
}

export function saveView(section: string, value: Partial<View>) {
  try {
    sessionStorage.setItem(key(section), JSON.stringify({ ...readView(section), ...value }))
  } catch { /* Navigation still works when storage is disabled. */ }
}

export function returnTo(section: string) {
  if (typeof location === 'undefined') return '/' + section
  const from = new URLSearchParams(location.search).get('from')
  return from && ['home', 'search', 'movies', 'live', 'series', 'library/history', 'library/favorites', 'library/watch-later'].includes(from)
    ? '/' + from : '/' + section
}
