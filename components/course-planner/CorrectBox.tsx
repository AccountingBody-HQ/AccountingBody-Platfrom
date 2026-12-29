'use client'

// A person puts one part of a written lesson right (release CS5): the box that opens beside a part of the lesson
// (stage 4) or beside a sentence a check named (stage 6). It reads the lesson as it is kept now, shows every text of the
// part in a box of its own, and saves them together. Every text comes from the lessons tool's wording; what is typed
// lives in memory only, and the stage it stands in holds the page while it is not saved.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { BUTTON, C, FIELD, HEADING, HELP } from '@/components/content-studio/styles'
import { adminFetch } from '@/lib/admin-fetch'
import { isAmount, type Field } from '@/lib/course-lessons/correct'
import { LESSONS_WORDING as W } from '@/lib/course-lessons/wording'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { correctBody, openedOf, rowsFor, savedOf, typedOver, type Opened, type Saved, type Wanted } from './correct-view'
import { lessonErrorOf, lessonTextOf } from './lessons-view'
import { request } from './planner-view'

/** What is said where a part was corrected, and what of it deserves a look. */
export function CorrectSaid({ saved, id }: { saved: Saved; id?: string }) {
  return (
    // The green text needs the dark ground of this screen below it: the part it stands beside may lie on white.
    <div id={id} tabIndex={-1} className="my-2" style={C.card}>
      <div className="rounded-2xl p-3 text-xs" style={C.success}>
        <p className="text-inherit text-xs flex items-start gap-2"><CheckCircle2 size={14} className="shrink-0" aria-hidden="true" /><span>{saved.whole ? W.correctSavedSummary : W.correctSaved}</span></p>
        {saved.items.length > 0 && <p className="text-inherit text-xs mt-2 break-words">{W.correctItems(saved.items.map(t => `“${t}”`).join(', '), saved.items.length === 1)}</p>}
        {saved.unread && <p className="text-inherit text-xs mt-2">{W.correctItemsUnread}</p>}
        {saved.later && <p className="text-inherit text-xs mt-2">{W.correctLater}</p>}
        {saved.warnings.length > 0 && <><p className="text-inherit text-xs font-bold mt-2">{W.correctNotes}</p><ul className="list-disc pl-5">{saved.warnings.map((w, i) => <li key={i} className="break-words">{w}</li>)}</ul></>}
      </div>
    </div>
  )
}

export default function CorrectBox({ apiBase, courseId, lessonKey, wanted, place, off, onTyped, onSaved, onClose }: {
  apiBase: string; courseId: string; lessonKey: string
  /** The part itself, or the sentence that names it. */
  wanted: Wanted
  /** The stage it stands in: a box may be open in each, and each has names of its own. */
  place: 'cl' | 'cq'
  off: boolean
  /** True while the box holds words that are not saved. */
  onTyped: (typed: boolean) => void
  onSaved: (saved: Saved) => void; onClose: () => void
}) {
  const [open, setOpen] = useState<Opened | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(true)
  const [started, setStarted] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const typed = open !== null && typedOver(open.fields, values)
  const { section, block, sentence } = wanted

  const read = useCallback(async () => {
    setBusy(true); setError(null)
    try {
      const res = await adminFetch(`${apiBase}/lessons?course=${encodeURIComponent(courseId)}&key=${encodeURIComponent(lessonKey)}`)
      if (res.signedOut) return
      const body: unknown = await res.json()
      const lesson = res.ok ? lessonTextOf(body) : null
      const found = lesson ? openedOf(lesson, { section, block, sentence }) : null
      if (found) { setOpen(found); setStarted(lesson?.started ?? []); setValues(Object.fromEntries(found.fields.map(f => [f.path, f.value]))) }
      else setError(lesson ? W.correctGone : lessonErrorOf(body))
    } catch {
      setError(PW.notReadAgain)
    } finally {
      setBusy(false)
    }
  }, [apiBase, courseId, lessonKey, section, block, sentence])
  useEffect(() => { void read() }, [read])

  useEffect(() => { onTyped(typed) }, [typed, onTyped])
  useEffect(() => () => onTyped(false), [onTyped])
  const first = useRef<HTMLHeadingElement | null>(null)
  useEffect(() => { first.current?.focus() }, [])

  const onSave = async () => {
    if (!open) return
    setBusy(true); setError(null); setProblems([])
    try {
      const res = await adminFetch(`${apiBase}/lessons`, request('POST', correctBody(courseId, lessonKey, open, values)))
      if (res.signedOut) return
      const body = (await res.json()) as { problems?: unknown }
      const texts = (list: unknown) => (Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string') : [])
      if (res.ok) { onTyped(false); onSaved(savedOf(body, open.whole)); return }
      setError(lessonErrorOf(body)); setProblems(texts(body.problems))
    } catch {
      // The answer never came: the correction may stand. The words stay in their boxes; opened again, the part shows what is kept.
      setError(W.correctUnsure)
    } finally {
      setBusy(false)
    }
  }

  const box = (f: Field) => {
    const id = `${place}-cc-${f.path.replace(/\./g, '-')}`
    const label = W.correctField(f.kind, f.n, f.m)
    const shared = { id, className: FIELD, style: C.input, value: values[f.path] ?? '', disabled: busy || off, onChange: (e: { target: { value: string } }) => setValues(v => ({ ...v, [f.path]: e.target.value })) }
    return (
      <div key={f.path}>
        <label htmlFor={id} className="text-xs font-bold block mb-1" style={C.muted}>{label}</label>
        {isAmount(f.kind) ? <input type="text" inputMode="decimal" autoComplete="off" {...shared} /> : <textarea rows={rowsFor(f.value)} {...shared} />}
      </div>
    )
  }

  return (
    <div className="px-4 py-3 my-3" style={C.card} role="group" aria-labelledby={`${place}-cc-title`}>
      <h4 id={`${place}-cc-title`} ref={first} tabIndex={-1} className={`${HEADING} mb-1`}>{W.correctTitle}</h4>
      {open && <p className={HELP} style={C.muted}>{open.whole ? W.correctSummaryHelp : W.correctHelp}</p>}
      {open?.twice && <p className="text-xs mb-3" style={C.warningText}>{W.correctTwice}</p>}
      {open && !open.whole && started.length > 0 && <p className="text-xs mb-3" style={C.warningText}>{W.correctEnds(started.includes('course-check'), started.includes('course-assessment'))}</p>}
      <div aria-live="polite">
        {busy && !open && <p className="text-xs" style={C.muted}>{W.correctReading}</p>}
        {error !== null && (
          <div className="rounded-xl p-3 mb-3 text-xs flex items-start gap-2" style={C.danger}>
            <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-inherit text-xs">{error}</p>
              {problems.length > 0 && <ul className="list-disc pl-5 mt-1">{problems.map((p, i) => <li key={i} className="break-words">{p}</li>)}</ul>}
            </div>
          </div>
        )}
      </div>
      {open && <div className="flex flex-col gap-3 mb-3">{open.fields.map(box)}</div>}
      <div className="flex items-center gap-2 flex-wrap">
        {open && <button type="button" className={BUTTON} style={C.active} disabled={busy || off || !typed} onClick={() => void onSave()}>{W.correctSave}</button>}
        <button type="button" className={BUTTON} style={C.idle} disabled={busy && open !== null} onClick={() => { onTyped(false); onClose() }}>{typed ? W.correctCloseTyped : W.correctClose}</button>
      </div>
      {typed && <p className="text-xs mt-2" style={C.muted}>{W.correctFirst}</p>}
    </div>
  )
}
