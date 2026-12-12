'use client'

import { useSyncExternalStore } from 'react'

export const defaults = {
  accent: '#e50914', size: 164, radius: 14, motion: true, contrast: false, labels: true,
  autoNext: true, countdown: 15, spoilers: false,
  resume: true, suggestions: true, parties: true, schedule: true, country: 'US',
  live: true, movies: true, series: true, recent: true, track: true,
}
type Preferences = typeof defaults

export function profileKey(setting: string) {
  return 'ipgenz.' + setting + '.' + (localStorage.getItem('profileId') || 'guest')
}

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh)
  window.addEventListener('preferences', refresh)
  return () => {
    window.removeEventListener('storage', refresh)
    window.removeEventListener('preferences', refresh)
  }
}

function snapshot() {
  try { return localStorage.getItem(profileKey('settings')) } catch { return null }
}

function settings(json: string | null) {
  const values = { ...defaults }
  try {
    const saved = JSON.parse(json || '{}')
    for (const [key, value] of Object.entries(defaults))
      if (typeof saved[key] === typeof value) Object.assign(values, { [key]: saved[key] })
  } catch {}
  return values
}

export function usePreferences() {
  const saved = useSyncExternalStore(subscribe, snapshot, () => null)
  function change(patch: Partial<Preferences>) {
    localStorage.setItem(profileKey('settings'), JSON.stringify({ ...settings(snapshot()), ...patch }))
    window.dispatchEvent(new Event('preferences'))
  }
  return [settings(saved), change] as const
}

export type Visit = { kind: 'live' | 'movies' | 'series'; id: string; count: number; episode?: string }
export function visits(): Visit[] {
  try {
    const saved = JSON.parse(localStorage.getItem(profileKey('recent')) || '[]')
    if (Array.isArray(saved)) return saved
  } catch {}
  return []
}

export function remember(kind: Visit['kind'], id: string, episode?: string) {
  if (!settings(snapshot()).track || !id) return
  const rows = visits()
  const same = (v: Visit) => v.id === id && v.kind === kind
  const count = (rows.find(same)?.count || 0) + 1
  const record = [{ kind, id, count, episode }, ...rows.filter(v => !same(v))].slice(0, 80)
  try { localStorage.setItem(profileKey('recent'), JSON.stringify(record)) } catch {}
}
