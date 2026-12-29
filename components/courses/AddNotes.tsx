'use client'
// Adding many notes to a course at once (CS1; it took over from the Course Factory): type their numbers, content ids or
// addresses, look at what was found, choose where they go. The course editor saves them in one request (`onAdd`).
import { useRef, useState } from 'react'
import { BUTTON, C, FIELD, HEADING } from '@/components/content-studio/styles'
import { adminFetch } from '@/lib/admin-fetch'

type Found = { id: string; title: string; published?: boolean }
export type Place = { into: 'chapters' } | { into: 'new-lesson'; chapterId: string; title: string } | { into: 'lesson'; lessonId: string }
type Chapter = { id: string; title: string; lessons: { id: string; title: string }[] }

/** What the choice "where do they go" stands for; one that is no longer in the course falls back to the first that is. */
export function placeOf(value: string, chapters: readonly Chapter[], title: string): Place {
  const [kind, id] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)]
  if (kind === 'lesson' && chapters.some(c => c.lessons.some(l => l.id === id))) return { into: 'lesson', lessonId: id }
  if (kind === 'new' && chapters.some(c => c.id === id)) return { into: 'new-lesson', chapterId: id, title }
  return { into: 'chapters' }
}

export default function AddNotes({ notesUrl, chapters, onAdd, onHeld }: { notesUrl: string; chapters: Chapter[]; /** `press`: the key of this press; the same until the notes were added or the choice changed, so that pressing again can never add them twice. */ onAdd: (ids: string[], place: Place, press: string) => Promise<string | null>; onHeld: (held: boolean) => void }) {
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<Found[]>([])
  const [where, setWhere] = useState('chapters:')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState<null | 'finding' | 'adding'>(null)
  const [message, setMessage] = useState<{ good: boolean; text: string } | null>(null)
  const place = placeOf(where, chapters, title)
  const press = useRef({ of: '', key: '' })
  const many = (n: number) => `${n} note${n === 1 ? '' : 's'}`

  const find = async () => {
    setBusy('finding')
    setMessage(null)
    setFound([])
    try {
      const res = await adminFetch(`${notesUrl}?notes=${encodeURIComponent(typed)}`)
      const body = (await res.json()) as { found?: Found[]; missing?: string[]; error?: string }
      if (!res.ok) { if (!res.signedOut) setMessage({ good: false, text: body.error ?? 'The notes could not be read just now. Please try again.' }) }
      else {
        setFound(body.found ?? [])
        if (body.missing?.length) setMessage({ good: false, text: `Not found: ${body.missing.join(', ')}` })
      }
    } catch {
      setMessage({ good: false, text: 'The notes could not be read just now. Please try again.' })
    }
    setBusy(null)
  }

  const add = async () => {
    setBusy('adding')
    setMessage(null)
    const ids = found.map(n => n.id), of = JSON.stringify([ids, place])
    if (press.current.of !== of) press.current = { of, key: crypto.randomUUID() }
    const error = await onAdd(ids, place, press.current.key)
    if (error === null) {
      setMessage({ good: true, text: 'The notes are in the course.' })
      press.current = { of: '', key: '' }
      setFound([]); setTyped(''); setTitle(''); onHeld(false)
    } else if (error !== '') setMessage({ good: false, text: error })
    setBusy(null)
  }

  return (
    <section className="rounded-2xl border p-6 space-y-3" style={C.card} aria-labelledby="add-notes">
      <h2 id="add-notes" className="text-lg font-bold text-white">Add notes to the course</h2>
      <label htmlFor="notes-typed" className="block text-xs" style={C.muted}>Name each note by its ID (AB-ART-…, as Articles shows it), by its web address, or by its old WordPress number if you know it. Put a comma or a new line between them. For one note you can also open a lesson below and search by its title.</label>
      <textarea id="notes-typed" rows={3} className={FIELD} style={C.input} value={typed} disabled={busy !== null} placeholder="41267, AB-ART-00002, trial-balance"
        onChange={e => { setTyped(e.target.value); setFound([]); setMessage(null); onHeld(e.target.value.trim() !== '') }} />
      <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null || !typed.trim()} onClick={() => void find()}>{busy === 'finding' ? 'Looking…' : 'Find the notes'}</button>
      {found.length > 0 && (
        <div className="space-y-3">
          <p className={HEADING}>{many(found.length)} found</p>
          <ol className="list-decimal pl-5 text-sm text-white space-y-1">{found.map(n => <li key={n.id} className="break-words">{n.title}{n.published === false && <span style={C.warningText}> (not published)</span>}</li>)}</ol>
          {found.some(n => n.published === false) && <p className="text-xs" style={C.warningText}>Visitors do not see a note that is not published, also not inside a published course. You can publish it in Articles.</p>}
          <div>
            <label htmlFor="notes-where" className={`${HEADING} block mb-1`}>Where they go</label>
            <select id="notes-where" className={FIELD} style={C.input} value={where} disabled={busy !== null} onChange={e => setWhere(e.target.value)}>
              <option value="chapters:">{found.length === 1 ? 'A new chapter' : 'A new chapter for each note'}</option>
              {chapters.map((c, i) => (
                <optgroup key={c.id} label={`${i + 1}. ${c.title}`}>
                  <option value={`new:${c.id}`}>{found.length === 1 ? 'A new lesson here' : 'One new lesson here with all of them'}</option>
                  {c.lessons.map(l => <option key={l.id} value={`lesson:${l.id}`}>In the lesson: {l.title}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          {place.into === 'new-lesson' && (
            <div>
              <label htmlFor="notes-title" className={`${HEADING} block mb-1`}>Title of the new lesson</label>
              <input id="notes-title" className={FIELD} style={C.input} maxLength={300} value={title} placeholder={found[0].title} disabled={busy !== null} onChange={e => setTitle(e.target.value)} />
              <p className="text-xs mt-1" style={C.muted}>Leave it empty to use the first note’s title.</p>
            </div>
          )}
          <button type="button" className={BUTTON} style={C.active} disabled={busy !== null} onClick={() => void add()}>{busy === 'adding' ? 'Adding…' : `Add ${many(found.length)}`}</button>
        </div>
      )}
      <div aria-live="polite">{message && <p className="rounded-xl p-3 text-xs break-words" style={message.good ? C.success : C.warning}>{message.text}</p>}</div>
    </section>
  )
}
