'use client'

import { useState } from 'react'
import { Upload } from 'lucide-react'
import { clearCatalog } from '@/lib/catalog'
import { importPlaylists } from '@/lib/playlists'

export function PlaylistImport({ refresh }: { refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function save(files: File[]) {
    if (!files.length) return
    setBusy(true)
    setMessage('')
    try {
      const { saved, skipped } = await importPlaylists(files)
      clearCatalog()
      await refresh()
      setMessage(saved + (saved === 1 ? ' playlist saved.' : ' playlists saved.') +
        (skipped ? ' Skipped ' + skipped + ' empty or invalid files.' : ''))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save these playlists.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.035] p-5">
      <div className="flex-1">
        <h2 className="font-semibold text-white">Import playlists</h2>
        <p className="mt-1 text-sm text-zinc-400">Choose one or more exported M3U files. They stay in this browser under the current profile.</p>
        <p className="mt-1 text-xs text-zinc-400">For playback on HTTPS, use playlists with HTTPS media links.</p>
        {message && <p role="status" className="mt-2 text-sm text-zinc-200">{message}</p>}
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-black hover:bg-zinc-200 focus-within:ring-2 focus-within:ring-red-500">
        <Upload size={17} /> {busy ? 'Importing…' : 'Choose files'}
        <input type="file" className="sr-only" multiple accept=".m3u,.m3u8" disabled={busy}
          onChange={event => {
            const files = Array.from(event.target.files || [])
            event.target.value = ''
            void save(files)
          }} />
      </label>
    </div>
  )
}
