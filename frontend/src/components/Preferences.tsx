'use client'

import { defaults, profileKey, usePreferences } from '@/lib/preferences'
import { useState } from 'react'

export function Preferences() {
  const [p, save] = usePreferences()
  const [cleared, setCleared] = useState(false)
  const toggle = (key: keyof typeof defaults, label: string) =>
    <label key={key}>{label}<input type="checkbox" checked={Boolean(p[key])}
      onChange={e => save({ [key]: e.target.checked })}/></label>
  return <section className="preferences">
    <h2 className="text-2xl font-bold">Make it yours</h2>
    <p className="text-zinc-400 text-sm">Saved for this profile on this browser.</p>
    <h3>Appearance</h3>
    <label>Accent color<input type="color" value={p.accent} onChange={e => save({ accent: e.target.value })}/></label>
    <label>Card width · {p.size}px<input type="range" min="120" max="230" step="2" value={p.size}
      onChange={e => save({ size: Number(e.target.value) })}/></label>
    <label>Rounded corners · {p.radius}px<input type="range" min="0" max="30" value={p.radius}
      onChange={e => save({ radius: Number(e.target.value) })}/></label>
    {toggle('motion', 'Hover animations')}
    {toggle('contrast', 'Higher text contrast')}
    {toggle('labels', 'Show extra card details')}
    <h3>Binge watching</h3>
    {toggle('autoNext', 'Play next episode automatically')}
    <label>Show countdown<select value={p.countdown} onChange={e => save({ countdown: Number(e.target.value) })}>
      {[5,10,15,30].map(n => <option key={n} value={n}>{n} seconds</option>)}</select></label>
    {toggle('spoilers', 'Hide episode titles and artwork')}
    <h3>Home shelves</h3>
    {toggle('resume', 'Continue watching')}
    {toggle('recent', 'Recently opened and top channels')}
    {toggle('suggestions', 'Personal picks')}
    {toggle('parties', 'Global watch parties')}
    {toggle('live', 'Live TV')}
    {toggle('movies', 'Movies')}
    {toggle('series', 'Series')}
    {toggle('schedule', 'Popular shows today from TVmaze')}
    <label>TV schedule<select value={p.country} onChange={e => save({ country: e.target.value })}>
      {Object.entries({ US:'United States', IN:'India', GB:'United Kingdom', CA:'Canada', AU:'Australia', JP:'Japan', DE:'Germany', FR:'France', BR:'Brazil', KR:'South Korea' })
        .map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select></label>
    <h3>Personalization</h3>
    {toggle('track', 'Remember titles opened on this device')}
    <p className="text-zinc-400 text-sm">Clearing local activity keeps your account favorites and playback progress.</p>
    <footer className="flex gap-3 flex-wrap mt-5">
      <button onClick={() => { localStorage.removeItem(profileKey('recent')); setCleared(true) }}>{cleared ? 'Local activity cleared' : 'Clear local activity'}</button>
      <button onClick={() => save(defaults)}>Reset preferences</button>
    </footer>
  </section>
}
