'use client'

// The box that opens first on a planned course (CW5): the owner's next step alone. When a part of the course is written and
// checked, its lessons and tests are read here one after the other; then a name is typed and ONE press signs and
// publishes. It reads the same account of the course as stage 6 (QualityStage.tsx hands it over) and uses the same two
// acts of the server, the signature first; nothing here makes, changes or takes away a text. State lives in memory only.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2, Globe } from 'lucide-react'
import NotePreview from '@/components/content-studio/NotePreview'
import type { AskAct } from '@/components/content-studio/useAsk'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from '@/components/content-studio/styles'
import { adminFetch } from '@/lib/admin-fetch'
import { cleanLessonSections } from '@/lib/course-planned-html'
import { readerSections } from '@/lib/lesson-form'
import { QUALITY_WORDING as W } from '@/lib/course-quality/wording'
import { chaptersWords } from '@/lib/lesson-numbers'
import ItemReading from './ItemReading'
import { assessmentErrorOf, itemTextOf, type ItemText } from './assessments-view'
import { lessonErrorOf, lessonTextOf, type LessonText } from './lessons-view'
import { ownerStep, partName, readingOf, type ReadingPart } from './owner-view'
import { request } from './planner-view'
import { qualityBodies, qualityErrorOf, type QualityView } from './quality-view'

type Shown = { part: ReadingPart; lesson: LessonText | null; item: ItemText | null }
type Message = { tone: 'danger' | 'success'; text: string } | null
const PLACE = 'own'

export default function OwnerStep({ apiBase, courseId, title, view, unread, off, onChanged, askAct, forget, questionAt }: {
  apiBase: string; courseId: string; title: string
  /** The course as stage 6 read it last; null while it is being read, or when it could not be (`unread`). */
  view: QualityView | null; unread: boolean
  off: boolean; onChanged: () => void
  askAct: AskAct; forget: (places?: readonly string[]) => void; questionAt: (place: string) => ReactNode
}) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [opened, setOpened] = useState<string[]>([])
  const [name, setName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>(null)
  const head = useRef<HTMLHeadingElement | null>(null)
  const sign = useRef<HTMLHeadingElement | null>(null)
  const [toSign, setToSign] = useState(0)
  /** The account of the course on which the last press succeeded: until it is read anew nothing is pressed on it again. */
  const [spent, setSpent] = useState<QualityView | null>(null)

  useEffect(() => { if (busy) forget([PLACE]) }, [busy, forget])
  // A part that opens is read from its top; the way to the signature ends at its heading.
  useEffect(() => { if (shown) { head.current?.focus(); head.current?.scrollIntoView({ block: 'start' }) } }, [shown])
  useEffect(() => { if (toSign > 0) { sign.current?.focus(); sign.current?.scrollIntoView({ block: 'start' }) } }, [toSign])
  // The course changed under the page (a text was corrected, another part was chosen): what was opened was another text.
  const state = view?.state ?? ''
  const seen = useRef(state)
  useEffect(() => {
    if (state === '' || seen.current === state) return
    if (seen.current !== '') { setOpened([]); setShown(null); forget([PLACE]) }
    seen.current = state
  }, [state, forget])

  const step = view ? ownerStep(view) : null
  const parts = view ? readingOf(view) : []
  const part = (view && partName(view)) ?? title
  const signer = (name ?? view?.signoff?.signer ?? '').replace(/\s+/g, ' ').trim()
  const left = parts.filter(p => !opened.includes(p.key)).length
  const still = off || busy || (view !== null && spent === view)

  const open = async (p: ReadingPart) => {
    setMessage(null); setBusy(true)
    try {
      const res = await adminFetch(`${apiBase}/${p.kind === 'lesson' ? 'lessons' : 'assessments'}?course=${encodeURIComponent(courseId)}&key=${encodeURIComponent(p.key)}`)
      if (!res.signedOut) {
        const body: unknown = await res.json()
        const lesson = res.ok && p.kind === 'lesson' ? lessonTextOf(body) : null, item = res.ok && p.kind === 'test' ? itemTextOf(body) : null
        if (lesson || item) { setShown({ part: p, lesson, item }); setOpened(o => (o.includes(p.key) ? o : [...o, p.key])) }
        else setMessage({ tone: 'danger', text: p.kind === 'lesson' ? lessonErrorOf(body) : assessmentErrorOf(body) })
      }
    } catch { setMessage({ tone: 'danger', text: W.somethingWrong }) }
    setBusy(false)
  }

  /** One act of the server: '' when it was done, or the sentence that says why not (null: signed out, which the page says itself). `lost`: what is said when no answer came, for then the act may have been done. */
  const act = async (body: unknown, lost: string): Promise<string | null> => {
    try {
      const res = await adminFetch(`${apiBase}/quality`, request('POST', body))
      if (res.signedOut) return null
      return res.ok ? '' : qualityErrorOf(await res.json())
    } catch { return lost }
  }

  /** The signature (when it is still wanted) and then the publishing, both for exactly the texts this page shows. */
  const go = async (stamp: string, called: string, by: string | null) => {
    setMessage(null); setBusy(true)
    const signed = by === null ? '' : await act(qualityBodies.sign(courseId, stamp, by), W.ownLostSign)
    const out = signed === '' ? await act(qualityBodies.publish(courseId, stamp), W.ownLostPublish) : signed
    if (out === '') { setSpent(view); setShown(null); setMessage({ tone: 'success', text: W.ownDone(called) }) }
    else if (out !== null) setMessage({ tone: 'danger', text: signed === '' && by !== null && out !== W.ownLostPublish ? `${W.ownNotOut} ${out}` : out })
    setBusy(false)
    onChanged()
  }

  const at = shown ? parts.findIndex(p => p.key === shown.part.key) : -1
  const before = at > 0 ? parts[at - 1] : null, after = at >= 0 ? parts[at + 1] ?? null : null
  const moves = (
    <div className="flex items-center gap-2 flex-wrap">
      {before && <button type="button" className={BUTTON} style={C.idle} disabled={still} onClick={() => void open(before)}><ArrowLeft size={14} aria-hidden="true" />{W.ownBack}</button>}
      {after
        ? <button type="button" className={BUTTON} style={C.active} disabled={still} onClick={() => void open(after)}>{W.ownNext(after.title)}<ArrowRight size={14} aria-hidden="true" /></button>
        : <button type="button" className={BUTTON} style={C.active} disabled={still} onClick={() => { setShown(null); setToSign(n => n + 1) }}><BadgeCheck size={14} aria-hidden="true" />{W.ownToSign}</button>}
      <button type="button" className={BUTTON} style={C.idle} disabled={still} onClick={() => setShown(null)}>{W.ownToList}</button>
    </div>
  )

  return (
    <div className={CARD} style={C.card}>
      <h2 className={`${HEADING} mb-3`}>{W.ownTitle}</h2>
      <div aria-live="polite" id="ow-status" tabIndex={-1}>
        {message && (
          <p className="rounded-xl p-3 mb-3 text-sm flex items-start gap-2" style={message.tone === 'success' ? C.success : C.danger}>
            {message.tone === 'success' ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
            <span>{message.text}</span>
          </p>
        )}
        {!view && !unread && <p className="text-sm" style={C.muted}>{W.ownLoading}</p>}
      </div>
      {unread && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.ownUnread}</p>}

      {view && (step === 'rest' || step === 'live' || step === 'making') && (
        <>
          <p className="text-sm text-white mb-3">{step === 'live' ? W.ownLive : step === 'rest' ? W.ownRest(chaptersWords(view.part.live), view.part.chapters.length) : W.ownMaking}</p>
          {step !== 'making' && view.live.address !== '' && <a href={view.live.address} target="_blank" rel="noopener noreferrer" className={`${BUTTON} w-fit`} style={C.idle}><Globe size={14} aria-hidden="true" />{W.seeIt}<span className="sr-only"> ({W.opensTab})</span></a>}
        </>
      )}

      {view && step === 'publish' && (
        <>
          <p className="text-sm text-white mb-3">{W.ownSigned(part)}</p>
          <button type="button" className={BUTTON} style={C.active} disabled={still} onClick={e => askAct(() => void go(view.state, part, null), e.currentTarget, { text: W.ownPublishAsk(part), go: W.ownPublishYes, stay: W.notYet, after: 'ow-status' }, PLACE)}><Globe size={14} aria-hidden="true" />{W.ownPublish}</button>
          {questionAt(PLACE) && <div className="mt-3">{questionAt(PLACE)}</div>}
        </>
      )}

      {view && step === 'read' && shown && (
        <section aria-labelledby="ow-reading">
          <p className="text-xs mb-1" style={C.muted}>{W.ownPlace(at + 1, parts.length)} · {shown.part.kind === 'lesson' ? W.ownLesson : W.ownTest}</p>
          <h3 id="ow-reading" ref={head} tabIndex={-1} className="text-lg font-bold text-white mb-3 scroll-mt-20">{shown.part.title}</h3>
          {shown.part.summary !== '' && <p className="text-xs mb-3" style={C.muted}><span className="font-bold text-white">{W.ownShort}</span> {shown.part.summary}</p>}
          {shown.lesson && <div className="html-content bg-white rounded-xl p-4 sm:p-6 mb-4"><NotePreview sections={readerSections(cleanLessonSections(shown.lesson.sections), shown.lesson.beside)} /></div>}
          {shown.item && <div className="bg-white rounded-xl p-4 sm:p-6 mb-4 text-sm text-slate-800"><ItemReading item={shown.item} /></div>}
          {moves}
          <p className="text-xs mt-3" style={C.muted}>{W.ownChange}</p>
        </section>
      )}

      {view && step === 'read' && !shown && (
        <>
          <p className="text-base font-bold text-white mb-1">{W.ownReady(part)}</p>
          <p className={HELP} style={C.muted}>{W.ownReadyHelp}</p>
          {parts.length > 0 && <button type="button" className={`${BUTTON} mb-3`} style={C.active} disabled={still} onClick={() => void open(parts.find(p => !opened.includes(p.key)) ?? parts[0])}>{opened.length > 0 && left > 0 ? W.ownGoOn : W.ownStart}<ArrowRight size={14} aria-hidden="true" /></button>}
          <ol className="flex flex-col gap-1 mb-6">
            {parts.map((p, n) => (
              <li key={p.key}>
                <button type="button" className="w-full text-left flex items-center gap-3 px-3 py-3 text-sm text-white" style={C.row} disabled={still} onClick={() => void open(p)}>
                  <span className="text-xs font-mono" style={C.gold}>{n + 1}</span>
                  <span className="flex-1 min-w-0 break-words">{p.title}</span>
                  <span className="text-xs" style={opened.includes(p.key) ? C.successText : C.muted}>{opened.includes(p.key) ? W.ownOpened : p.kind === 'lesson' ? W.ownLesson : W.ownTest}</span>
                </button>
              </li>
            ))}
          </ol>
          <h3 ref={sign} tabIndex={-1} className={`${HEADING} mb-1 scroll-mt-20`}>{W.ownSignTitle}</h3>
          <p className={HELP} style={C.muted}>{W.ownSignHelp}</p>
          {left > 0 && <p className={`${NOTE} mb-3`} style={C.warning}>{W.ownNotOpened(left)}</p>}
          <div className="flex flex-col gap-3 max-w-md">
            <div>
              <label htmlFor="ow-name" className={`${HEADING} block mb-1`}>{W.signName}</label>
              <input id="ow-name" type="text" autoComplete="off" maxLength={120} className={FIELD} style={C.input} value={name ?? view.signoff?.signer ?? ''} onChange={e => { forget([PLACE]); setName(e.target.value) }} />
            </div>
            <div>
              <button type="button" className={BUTTON} style={C.active} disabled={still || signer.length < 2} onClick={e => askAct(() => void go(view.state, part, signer), e.currentTarget, { text: W.ownAsk(part, signer), go: W.ownYes, stay: W.notYet, after: 'ow-status' }, PLACE)}><BadgeCheck size={14} aria-hidden="true" />{W.ownGo}</button>
            </div>
            {questionAt(PLACE)}
          </div>
          <p className="text-xs mt-3" style={C.muted}>{W.ownChange}</p>
        </>
      )}
    </div>
  )
}
