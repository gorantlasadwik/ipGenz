'use client'

import { Search, X } from 'lucide-react'
import { useRef } from 'react'

type Props = {
  label: string
  category?: string
  value: string
  change: (value: string) => void
}

export function SectionSearch({ label, category, value, change }: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const clear = () => { change(''); ref.current?.focus() }
  return <div className="flex w-full min-w-0 flex-auto items-center gap-2 rounded-xl border border-white/10 bg-zinc-900/90 px-3 focus-within:border-primary md:w-80">
    <Search className="size-4 shrink-0 text-zinc-400"/>
    <span className="max-w-[38%] shrink-0 truncate rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-zinc-400 uppercase"
      title={category || 'All Items'}>{category || 'All Items'}</span>
    <input type="text" ref={ref} aria-label={'Search ' + label + ' in ' + (category || 'All Items')}
      value={value} onChange={e => change(e.target.value)} autoComplete="off"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); clear() } }}
      placeholder="Search in this section..."
      className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none"/>
    {value && <button type="button" aria-label={'Clear ' + label + ' search'} className="p-1 hover:text-primary" onClick={clear}>
      <X size={16}/>
    </button>}
  </div>
}

export function ResultCount({ limit, matches, label, query }: { limit: number; matches: number; label: string; query: string }) {
  const result = query.trim() ? matches === 1 ? 'match' : 'matches' : label
  return <p role="status" className="text-xs text-zinc-400 mt-1">
    {matches > limit ? 'Showing ' + limit + ' of ' : ''}{matches.toLocaleString()} {result}
  </p>
}
