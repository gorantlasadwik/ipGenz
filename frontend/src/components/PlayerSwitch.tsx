'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, LockKeyhole, ShieldAlert } from 'lucide-react'
import { findPublicFeed, publicHttpStream, publicHttpsStream, rememberPlayer, securePlayerLink } from '@/lib/httpPlayer'
import styles from './playerSwitch.module.css'

// The two builds share this prompt. Neither player accepts a destination from
// the other page. Only an approved public feed ID goes into the fragment.
export function PlayerSwitch({ destination, source, onStay, children }: {
  destination: string; source?: string; onStay: () => void; children?: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const description = useId()
  const target = new URL(destination)
  const secure = target.protocol === 'https:'
  const lookup = (!target.hash || target.hash === '#return') && source &&
    (secure ? publicHttpsStream(source) : publicHttpStream(source))?.href
  const [match, setMatch] = useState<string>()
  const pending = !!lookup && match === undefined
  const href = match ? (secure ? securePlayerLink(match) : destination + '#' + match) : destination
  const channel = secure ? href.includes('#watch=') : href.includes('#')

  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  useEffect(() => {
    if (!lookup) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 8000)
    let active = true
    findPublicFeed(lookup, ctrl.signal).catch(() => '').then(id => {
      clearTimeout(timer)
      if (active) setMatch(id)
    })
    return () => { active = false; clearTimeout(timer); ctrl.abort() }
  }, [lookup])

  return <dialog className={styles.dialog} ref={dialog} aria-labelledby={title} aria-describedby={description}
    onCancel={onStay}>
    <div className={styles.site}>
      {secure ? <LockKeyhole size={16} /> : <ShieldAlert size={17} />}
      {target.host}
    </div>
    <h2 id={title}>{secure ? 'Return to the HTTPS player?' : 'Switch to the HTTP player?'}</h2>
    <div id={description} className={styles.copy}>
      <p role="status">{pending ? 'Checking the public directory for this channel…'
        : channel ? 'This channel will open in the same tab. Only its public channel ID is shared.'
        : source ? 'This address stays here. You can select a channel or enter a public link on the other player.'
        : secure ? 'You’ll return to ipGenz in this tab. Current playback will stop.'
        : 'The public HTTP player will open in this tab. Your account stays on the HTTPS site.'}</p>
      {!secure && <p className={styles.warning}>Surge serves this player over unencrypted HTTP. Use public streams only.</p>}
    </div>
    <div className={styles.actions}>
      <button type="button" onClick={onStay}>Stay here</button>
      {pending ? <button type="button" disabled>Checking…</button> :
        <a href={href} rel="noreferrer" referrerPolicy="no-referrer" onClick={event => {
          if (!secure && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
            rememberPlayer(location.pathname, new URL(href).hash.slice(1))
          }
          onStay()
        }}>
          {secure ? 'Continue to HTTPS' : 'Continue to HTTP'} <ArrowRight size={16} />
        </a>}
    </div>
    {children}
  </dialog>
}
