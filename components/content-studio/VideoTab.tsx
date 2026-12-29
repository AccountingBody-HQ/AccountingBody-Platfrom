'use client'

// The Studio's Video tab: a lesson, a short or an episode from one study note (VideoMaker), or a film from published texts
// (FilmMaker; C6, D2). Both stay on the page once opened, so that changing over loses nothing. State lives in memory only.
import { useCallback, useEffect, useState } from 'react'
import { WORDING } from '@/lib/content-studio/wording'
import type { Subject } from '@/lib/subjects-rules'
import FilmMaker from './FilmMaker'
import type { Ask } from './leave'
import { C, CARD, FIELD, HEADING } from './styles'
import type { AskAct } from './useAsk'
import VideoMaker from './VideoMaker'

type From = (typeof WORDING.videoFromOptions)[number]['id']
type Both = Readonly<Record<From, boolean>>
const NONE: Both = { note: false, film: false }

export default function VideoTab({ apiBase, subjects = null, onUnsaved, onSays, ask, askAct }: { apiBase: string; subjects?: readonly Subject[] | null; onUnsaved?: (held: boolean) => void; onSays?: (says: boolean) => void; ask?: Ask; askAct?: AskAct }) {
  const [from, setFrom] = useState<From>('note')
  const [opened, setOpened] = useState(false)
  const [held, setHeld] = useState(NONE)
  const [says, setSays] = useState(NONE)
  const [podcast, setPodcast] = useState(false)
  useEffect(() => { onUnsaved?.(held.note || held.film || podcast) }, [held, podcast, onUnsaved])
  useEffect(() => { onSays?.(says.note || says.film) }, [says, onSays])
  const heldNote = useCallback((is: boolean) => setHeld(h => ({ ...h, note: is })), []), heldFilm = useCallback((is: boolean) => setHeld(h => ({ ...h, film: is })), [])
  const saysNote = useCallback((is: boolean) => setSays(h => ({ ...h, note: is })), []), saysFilm = useCallback((is: boolean) => setSays(h => ({ ...h, film: is })), [])
  return (
    <>
      <div className={CARD} style={C.card}>
        <label htmlFor="cs-v-from" className={`${HEADING} block mb-2`}>{WORDING.videoFrom}</label>
        <select id="cs-v-from" className={FIELD} style={C.input} value={from} onChange={e => { const next = e.target.value as From; setFrom(next); if (next === 'film') setOpened(true) }}>
          {WORDING.videoFromOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>
      <div hidden={from !== 'note'}><VideoMaker ask={ask} askAct={askAct} apiBase={apiBase} subjects={subjects} onUnsaved={heldNote} onPodcast={setPodcast} onSays={saysNote} /></div>
      {opened && <div hidden={from !== 'film'}><FilmMaker ask={ask} apiBase={apiBase} onUnsaved={heldFilm} onSays={saysFilm} /></div>}
    </>
  )
}
