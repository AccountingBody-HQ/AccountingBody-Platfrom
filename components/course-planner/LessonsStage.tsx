'use client'

// The Course Planner, stage 4: the lessons (the lessons release, B3). One lesson at a time, in the order of the
// approved design; each by the platform's AI or by a paste from an outside AI. Every text comes from the lessons
// tool's wording; a lesson's text is shown as React elements from its blocks, never as HTML. State lives in memory
// only: the server keeps every written lesson and the making of the one in hand.
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, BookOpen, CheckCircle2, Pencil, Sparkles } from 'lucide-react'
import NotePreview, { PreviewBlock, inlineNodes } from '@/components/content-studio/NotePreview'
import { cleanLessonSections } from '@/lib/course-planned-html'
import { readerSections } from '@/lib/lesson-form'
import type { AskAct } from '@/components/content-studio/useAsk'
import { holdsWork } from '@/components/content-studio/leave'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from '@/components/content-studio/styles'
import { adminFetch } from '@/lib/admin-fetch'
import { LESSONS_WORDING as W } from '@/lib/course-lessons/wording'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { SHORT_SUMMARY } from '@/lib/course-lessons/correct'
import CorrectBox, { CorrectSaid } from './CorrectBox'
import type { Saved } from './correct-view'
import { numberOf, request } from './planner-view'
import { lastWritten, lessonAnswerOf, lessonBodies, lessonErrorOf, heldOf, lessonTextOf, lessonsOf, nextLesson, promptTextOf, type LessonText, type LessonsView } from './lessons-view'

type Busy = null | 'loading' | 'writing' | 'working'
type Message = { tone: 'danger' | 'success'; text: string } | null

export default function LessonsStage({ live, apiBase, courseId, approved, locked, keepLocked, tick, onHeld, onChanged, askAct, forget, questionAt }: { live: boolean; apiBase: string; courseId: string; approved: boolean; locked: boolean; /** CS4: for what takes something away: open also while the plan can no longer be used. */ keepLocked: boolean; /** CS5: changes whenever stage 6 corrected a lesson: the lessons are read again. */ tick: number; onHeld: (held: boolean) => void; onChanged: () => void; /** ML1: the page's ONE question asks about this stage's three discarding acts, and is shown here. */ askAct: AskAct; forget: (places?: readonly string[]) => void; questionAt: (place: string) => ReactNode }) {
  const [view, setView] = useState<LessonsView | null>(null)
  /** CS6: how many lessons stand while the stage itself cannot be read (its design is unreadable). */
  const [standing, setStanding] = useState<number | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<Message>(null)
  const [progress, setProgress] = useState<{ n: number; total: number; title: string } | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  /** Why the last read of this stage failed (null when it did not): the page may then show an earlier state. */
  const [unread, setUnread] = useState<string | null>(null)
  const [outside, setOutside] = useState<{ job: string; prompt: string; answer: string } | null>(null)
  const [copied, setCopied] = useState<null | 'yes' | 'no'>(null)
  const [reading, setReading] = useState<LessonText | null>(null)
  const [noteId, setNote] = useState('')
  /** CS5: whether the lesson that is read shows its “Correct” buttons, the part whose box is open, the part saved last with what deserves a look, and whether an open box holds words that are not saved. */
  const [correcting, setCorrecting] = useState(false)
  const [part, setPart] = useState<{ section: string; block: number } | null>(null)
  const [put, setPut] = useState<{ section: string; block: number; saved: Saved } | null>(null)
  const [typed, setTyped] = useState(false)
  const pause = useRef(false)

  const fail = (text: string) => setMessage({ tone: 'danger', text })

  /** One call to the lessons route: whether it succeeded, and its body. null (with the message shown) when nothing came back. */
  const send = useCallback(async (init?: RequestInit, query = '', quiet = false): Promise<{ ok: boolean; body: unknown } | null> => {
    try {
      const res = await adminFetch(`${apiBase}/lessons${query}`, init)
      if (res.signedOut) return null
      return { ok: res.ok, body: await res.json() }
    } catch {
      if (!quiet) setMessage({ tone: 'danger', text: W.somethingWrong })
      return null
    }
  }, [apiBase])

  const load = useCallback(async (): Promise<LessonsView | null> => {
    const got = await send(undefined, `?course=${encodeURIComponent(courseId)}`, true)
    const found = got && got.ok ? lessonsOf(got.body) : null
    // A read that failed leaves the stage, and a pasted answer in it, as they stand.
    if (found) setView(found)
    setStanding(found || !got ? null : heldOf(got.body))
    // Said in a line of its own: the message of the press before it (what was saved, what it cost) stays true and stays.
    setUnread(found ? null : got ? lessonErrorOf(got.body) : PW.notReadAgain)
    return found
  }, [send, courseId])

  useEffect(() => {
    setView(null); setMessage(null); setProblems([]); setWarnings([]); setOutside(null); setReading(null); setNote(''); setCorrecting(false); setPart(null); setPut(null)
    if (!approved) return
    setBusy('loading')
    void load().then(() => setBusy(null))
  }, [approved, courseId, load])

  const typedNow = useRef(false)
  useEffect(() => { typedNow.current = typed }, [typed])
  const seen = useRef(tick)
  useEffect(() => {
    if (seen.current === tick) return
    seen.current = tick
    // CS5: the open lesson may be the one that was corrected: it is closed, and “Read” shows it as it is kept now.
    // CS7: not while a box of it holds words that are not saved: they stay, and the server compares the part again when they are sent.
    if (!typedNow.current) { setReading(null); setCorrecting(false); setPart(null); setPut(null) }
    if (approved) void load()
  }, [tick, approved, load])

  // ML1: a call that starts takes a standing question away (it was asked about the page as it stood before). M64: this stage's own question only — a question of the planner above it stands.
  useEffect(() => { if (busy !== null) forget(['lessons']) }, [busy, forget])
  // ML1: the "Read" button that opened the reading panel; the focus goes back to it when the panel closes.
  const readFrom = useRef<HTMLButtonElement | null>(null)
  // CS5: a box that closes gives the focus back to its part: to the button, or to what is said of the correction.
  const [backTo, setBackTo] = useState('')
  useEffect(() => { if (backTo !== '') { document.getElementById(backTo)?.focus(); setBackTo('') } }, [backTo])
  // CS5: only a press of “Read” takes the focus to the panel; a text read again after a correction leaves it where it is.
  const [opened, setOpened] = useState(0)
  useEffect(() => { if (opened > 0) document.getElementById('cl-panel')?.focus() }, [opened])
  // MH3's ONE rule: a pasted answer that is not blank, or a lesson that is being written, is work that leaving would lose.
  const held = holdsWork({ answer: outside?.answer, running: busy === 'writing', checked: typed })
  useEffect(() => { onHeld(held) }, [held, onHeld])
  useEffect(() => () => onHeld(false), [onHeld])

  /** Writes lessons with the platform's AI: the lesson in hand or the next one (or the last written one again), then, with `all`, each one after it until "Pause", the end or a stop. */
  const write = async (all: boolean, again = false) => {
    setMessage(null); setProblems([]); setWarnings([]); setOutside(null)
    setBusy('writing')
    pause.current = false
    let redo = again, note = noteId
    for (;;) {
      const now = await load()
      if (!now) { fail(PW.nothingStarted); break }
      let job = redo ? null : now.making?.job ?? null
      let key = redo ? null : now.making?.key ?? null
      // MW9: the note's ID leaves its box only when a lesson written from it was saved; a making that stops leaves it in sight.
      let carried = !redo && Boolean(now.making?.note)
      if (now.making?.note) { setNote(now.making.note); note = '' }
      if (!job) {
        const target = redo ? lastWritten(now) : nextLesson(now)
        if (!target) { setMessage({ tone: 'success', text: W.allWritten }); break }
        const started = await send(request('POST', lessonBodies.start(courseId, target.key, redo, redo ? '' : note)))
        const id = started && started.ok && typeof (started.body as { job?: unknown }).job === 'string' ? (started.body as { job: string }).job : null
        if (!id) { if (started) fail(lessonErrorOf(started.body)); break }
        job = id; key = target.key
        // The note counts for one lesson; the ones after it are written without it.
        if (!redo) { carried = note.trim() !== ''; note = '' }
      }
      redo = false
      const at = now.lessons.findIndex(l => l.key === key)
      setProgress({ n: at + 1, total: now.lessons.length, title: now.lessons[at]?.title ?? '' })
      let saved = false
      for (;;) {
        const got = await send(request('POST', lessonBodies.step(courseId, job)))
        if (!got) break
        const answer = lessonAnswerOf(got.ok, got.body)
        if (answer.kind === 'saved') {
          saved = true
          if (carried) setNote('')
          setProblems([]); setWarnings(answer.warnings)
          setMessage({ tone: 'success', text: W.lessonSaved(answer.number, answer.total) })
          break
        }
        setProblems(answer.problems)
        if (answer.kind === 'stopped') { fail(answer.message); break }
      }
      if (!saved || !all) break
      if (pause.current) { setMessage({ tone: 'success', text: W.paused }); break }
    }
    setProgress(null)
    await load()
    onChanged()
    setBusy(null)
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('yes')
    } catch {
      setCopied('no')
    }
  }

  /** The second way: shows the prompt of the lesson in hand, starting the next lesson's making when none is. */
  const onShowPrompt = async () => {
    if (!view) return
    setMessage(null)
    setBusy('working')
    let job = view.making?.job ?? null
    if (!job) {
      const target = nextLesson(view)
      const started = target ? await send(request('POST', lessonBodies.start(courseId, target.key, false, noteId))) : null
      job = started && started.ok && typeof (started.body as { job?: unknown }).job === 'string' ? (started.body as { job: string }).job : null
      if (!job && started) fail(lessonErrorOf(started.body))
    }
    if (job) {
      const got = await send(request('POST', lessonBodies.prompt(courseId, job)))
      const prompt = got && got.ok ? promptTextOf(got.body) : null
      // The prompt of the same making shown again keeps the answer that stands in its box.
      if (prompt) { setCopied(null); setOutside(o => ({ job, prompt, answer: o?.job === job ? o.answer : '' })) }
      else if (got) fail(lessonErrorOf(got.body))
    }
    await load()
    setBusy(null)
  }

  const onCheckAnswer = async () => {
    if (!outside) return
    setMessage(null)
    setBusy('working')
    const got = await send(request('POST', lessonBodies.answer(courseId, outside.job, outside.answer)))
    if (got) {
      const answer = lessonAnswerOf(got.ok, got.body)
      if (answer.kind === 'saved') {
        setOutside(null); setProblems([]); setWarnings(answer.warnings)
        if (view?.making?.note) setNote('')
        setMessage({ tone: 'success', text: W.lessonSaved(answer.number, answer.total) })
        onChanged()
      } else if (answer.kind === 'again') {
        // The pasted text stays in its box; the prompt now names the problems.
        setProblems(answer.problems)
        fail(W.answerRefused)
        const again = await send(request('POST', lessonBodies.prompt(courseId, outside.job)))
        const prompt = again && again.ok ? promptTextOf(again.body) : null
        if (prompt) setOutside(o => (o ? { ...o, prompt } : o))
      } else {
        setProblems(answer.problems)
        fail(answer.message)
      }
    }
    await load()
    setBusy(null)
  }

  /** One small call that changes what is kept: cancel, take the last one away, take all away. */
  const change = async (body: unknown, done: (answer: unknown) => string, ends = false) => {
    setMessage(null)
    setBusy('working')
    const got = await send(request('POST', body))
    if (got && got.ok) {
      setProblems([]); setWarnings([]); if (ends) setOutside(null); setReading(null)
      // MW10: a lesson that is cancelled gives its note back to the box, also after a reload; an ID typed since then stays.
      if (ends && view?.making?.note) { const note = view.making.note; setNote(id => (id.trim() === '' ? note : id)) }
      setMessage({ tone: 'success', text: done(got.body) })
    } else if (got) fail(lessonErrorOf(got.body))
    await load()
    onChanged()
    setBusy(null)
  }

  const onRead = async (key: string, from: HTMLButtonElement) => {
    readFrom.current = from
    setMessage(null)
    setBusy('working')
    const got = await send(undefined, `?course=${encodeURIComponent(courseId)}&key=${encodeURIComponent(key)}`)
    const found = got && got.ok ? lessonTextOf(got.body) : null
    if (found) { setReading(found); setOpened(n => n + 1); setCorrecting(false); setPart(null); setPut(null) }
    else if (got) fail(lessonErrorOf(got.body))
    setBusy(null)
  }

  /** CS5: a part was corrected: the lesson is shown as it is kept now, with the words said beside the part. */
  const onCorrected = async (at: { section: string; block: number }, saved: Saved, said: string) => {
    const key = reading?.key ?? ''
    setPart(null)
    const got = await send(undefined, `?course=${encodeURIComponent(courseId)}&key=${encodeURIComponent(key)}`)
    const found = got && got.ok ? lessonTextOf(got.body) : null
    if (found) setReading(found)
    setPut({ ...at, saved }); setBackTo(said)
    await load()
    onChanged()
  }

  const off = locked || busy !== null || typed, awayOff = keepLocked || busy !== null || typed
  /** CS8: a text in the middle is missing: nothing written now could be kept, so only the way out is offered. */
  const gap = view !== null && view.held !== null && view.held !== view.written
  const next = view && !gap ? nextLesson(view) : null
  const newest = view && !gap ? lastWritten(view) : null
  // PG2: a lesson that visitors read is neither written again nor taken away.
  const last = newest && !newest.live ? newest : null, someLive = view?.lessons.some(l => l.live) === true && !live, shut = live || view?.lessons.find(l => l.key === reading?.key)?.live === true
  const left = view ? view.lessons.length - view.written : 0
  const making = view?.making ?? null
  /** The box holds an answer whose making is no longer in hand: it cannot be read any more, and says so. */
  const dead = outside !== null && view !== null && unread === null && busy === null && making?.job !== outside.job
  // ML1: after a reload the problems of the last answer are the server's (the making keeps them); a press since then shows its own.
  const shown = problems.length > 0 ? problems : busy === null && making ? making.problems : []
  const makingTitle = making && view ? view.lessons.find(l => l.key === making.key)?.title ?? '' : ''

  /** CS5: the button below one part of the lesson, or its open box; and what was said of the part when it was saved. */
  const correct = (section: string, block: number, name: string) => {
    if (!reading) return null
    const here = (p: { section: string; block: number } | null) => p !== null && p.section === section && p.block === block
    const id = `cl-correct-${section}-${block}`
    if (here(part)) return <CorrectBox apiBase={apiBase} courseId={courseId} lessonKey={reading.key} wanted={{ section, block }} place="cl" off={locked || busy !== null} onTyped={setTyped} onSaved={saved => void onCorrected({ section, block }, saved, `${id}-said`)} onClose={() => { setPart(null); setBackTo(id) }} />
    return (
      <>
        <button type="button" id={id} className={BUTTON} style={C.idle} disabled={off || making !== null} aria-label={name} onClick={() => { setPut(null); setPart({ section, block }) }}><Pencil size={14} aria-hidden="true" />{W.correctPart}</button>
        <div aria-live="polite">{put && here(put) && <CorrectSaid id={`${id}-said`} saved={put.saved} />}</div>
      </>
    )
  }

  /** CS6: every lesson that stands goes, also those that cannot be shown. */
  const clearAll = (n: number) => <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} onClick={e => askAct(() => void change(lessonBodies.clear(courseId, n), body => W.lessonsCleared(typeof (body as { removed?: unknown }).removed === 'number' ? (body as { removed: number }).removed : n)), e.currentTarget, { text: W.clearHelp(n), go: W.clearConfirm(n), stay: W.keepThem, danger: true, after: 'cl-status' }, 'lessons')}>{W.clearAll}</button>

  const again = <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null && busy !== 'loading'} onClick={() => { if (busy !== null) return; setBusy('loading'); void load().then(found => { setBusy(null); if (found) document.getElementById('cl-status')?.focus() }) }}>{PW.loadAgain}</button>

  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1">
        <BookOpen size={16} style={C.gold} aria-hidden="true" />
        <h2 className={HEADING}>{W.stageTitle}</h2>
      </div>
      {!approved && <p className="text-xs" style={C.muted}>{W.waitForDesign}</p>}
      {approved && view && (
        <>
          {next && !view.spent && view.estimates.one !== '' && <p className={HELP} style={C.muted}>{W.stageHelp(view.estimates.one, view.estimates.all, left, view.estimates.most, view.limit)}</p>}
          {next && view.spent && <p className={`${NOTE} mb-3`} style={C.warning}>{W.courseSpent(view.limit)}</p>}
          {view.unread > 0 && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.unreadRecords(view.unread)}</p>}
          {view.limit > 0 && <p className="text-xs mb-3" style={C.muted}>{W.requestsUsed(view.used, view.limit)}</p>}
          {view.costMissing && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.costMissing}</p>}
          {view.written > 0 && !live && <p className={`${NOTE} mb-3`} style={C.warning}>{W.frozenNote}</p>}
          {view.undated && <p className={`${NOTE} mb-3`} style={C.warning}>{W.noDatedSourceNote}</p>}
          {view.date !== '' && (making || next) && <p className="text-xs mb-3" style={C.muted}>{W.taxDate(view.date, making !== null)}</p>}
          {view.stale && <p className={`${NOTE} mb-3`} style={C.warning}>{W.staleMaking(view.staleCost)}</p>}
          {unread && (busy === null || busy === 'loading') && <div className="rounded-xl p-3 mb-3 text-xs flex items-center gap-3 flex-wrap" style={C.warning} role="status"><span>{unread === PW.notReadAgain ? unread : `${unread} ${PW.notReadAgain}`}</span>{again}</div>}
          <div aria-live="polite" id="cl-status" tabIndex={-1}>
            {message && (
              <p className="rounded-xl p-3 mb-3 text-xs flex items-start gap-2" style={message.tone === 'success' ? C.success : C.danger}>
                {message.tone === 'success' ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
                <span>{message.text}</span>
              </p>
            )}
            {busy === 'writing' && progress && <p className="text-xs mb-3 text-white">{W.working(progress.n, progress.total, progress.title)}</p>}
            {making && making.note !== '' && <p className="text-xs mb-3" style={C.muted}>{W.noteUsed(making.note)}</p>}
          </div>
          {making && busy !== 'writing' && <p className={`${NOTE} mb-3`} style={C.warning}>{W.lessonWaiting(makingTitle)}</p>}
          {making && making.waits && making.why !== '' && message?.text !== making.why && busy !== 'writing' && <p className={`${NOTE} mb-3`} style={C.warning}>{making.why}</p>}

          {!making && next && busy !== 'writing' && (
            <div className="mb-4">
              <label htmlFor="cl-note" className={`${HEADING} block mb-1`}>{W.noteTitle}</label>
              <p id="cl-note-help" className="text-xs mb-2" style={C.muted}>{W.noteHelp(view.estimates.note)}</p>
              <input id="cl-note" aria-describedby="cl-note-help" className={`${FIELD} max-w-xs`} style={C.input} maxLength={20} value={noteId} disabled={off} onChange={e => setNote(e.target.value)} />
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            {making && !gap && (
              <button type="button" className={BUTTON} style={C.active} disabled={off || making.waits} onClick={e => { if ((outside?.answer ?? '').trim() === '') void write(false); else askAct(() => void write(false), e.currentTarget, { text: PW.pasteAsk, go: PW.pasteGo, stay: PW.pasteStay, after: 'cl-status' }, 'lessons') }}><Sparkles size={14} />{W.continueLesson}</button>
            )}
            {!making && next && (
              <button type="button" className={BUTTON} style={C.active} disabled={off || view.spent || view.undated} onClick={() => void write(false)}><Sparkles size={14} />{W.writeNext(next.title)}</button>
            )}
            {!making && next && left > 1 && (
              <button type="button" className={BUTTON} style={C.idle} disabled={off || view.spent || view.undated} onClick={() => void write(true)}><Sparkles size={14} />{W.writeAll(left)}</button>
            )}
            {making && busy !== 'writing' && (
              <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} onClick={e => askAct(() => void change(lessonBodies.cancel(courseId, making.job), () => W.lessonCancelled, true), e.currentTarget, { text: W.cancelLessonAsk + ((outside?.answer ?? '').trim() === '' ? '' : ` ${PW.pasteGoes}`), go: W.cancelLesson, stay: W.keepThem, danger: true, after: 'cl-status' }, 'lessons')}>{W.cancelLesson}</button>
            )}
            {busy === 'writing' && <button type="button" className={BUTTON} style={C.idle} onClick={() => { pause.current = true }}>{W.pauseAll}</button>}
          </div>

          {/* M64: the stage's one question is drawn here whenever its own spot (beside the last written lesson) is not on the page. */}
          {!(view.held !== null && !making && !live) && questionAt('lessons') && <div className="mb-3">{questionAt('lessons')}</div>}

          {((making && !gap) || next || outside) && (
            <div className="mt-4 px-4 py-3" style={C.row}>
              <h3 className={`${HEADING} mb-1`}>{W.outsideTitle}</h3>
              <p className={HELP} style={C.muted}>{W.outsideHelp}</p>
              <button type="button" className={BUTTON} style={C.idle} disabled={off || view.undated || gap} onClick={() => void onShowPrompt()}>{W.showPrompt}</button>
              {outside && (
                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <label htmlFor="cl-prompt" className={`${HEADING} block mb-1`}>{W.promptLabel}</label>
                    <textarea id="cl-prompt" readOnly className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.prompt} />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button type="button" className={BUTTON} style={C.idle} onClick={() => void copy(outside.prompt)}>{W.copyPrompt}</button>
                    <span aria-live="polite" className="text-xs" style={C.muted}>{copied === 'yes' ? W.promptCopied : copied === 'no' ? W.promptNotCopied : ''}</span>
                  </div>
                  <div>
                    <label htmlFor="cl-answer" className={`${HEADING} block mb-1`}>{W.answerLabel}</label>
                    <textarea id="cl-answer" className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.answer} onChange={e => setOutside({ ...outside, answer: e.target.value })} />
                  </div>
                  <div>
                    {dead && <p className={`${NOTE} mb-3`} style={C.warning}>{PW.pasteDead}</p>}
                    {dead
                      ? <button type="button" className={BUTTON} style={C.idle} onClick={() => setOutside(null)}>{PW.pasteClose}</button>
                      : <button type="button" className={BUTTON} style={C.active} disabled={off || gap || outside.answer.trim() === ''} onClick={() => void onCheckAnswer()}>{W.checkAnswer}</button>}
                  </div>
                </div>
              )}
            </div>
          )}

          <div aria-live="polite">
            {shown.length > 0 && (
              <div className="rounded-xl p-3 mt-3" style={busy === 'writing' ? C.warning : C.danger}>
                <p className="text-inherit text-xs font-bold mb-1">{busy === 'writing' ? W.retryNote : W.problemsTitle}</p>
                <ul className="list-disc pl-5">{shown.map((p, i) => <li key={i} className="text-xs break-words">{p}</li>)}</ul>
              </div>
            )}
          </div>
          {warnings.length > 0 && (
            <div className="rounded-xl p-3 mt-3" style={C.warning}>
              <p className="text-inherit text-xs font-bold mb-1">{W.warningsTitle}</p>
              <p className="text-inherit text-xs mb-1">{W.warningsHelp}</p>
              <ul className="list-disc pl-5">{warnings.map((n, i) => <li key={i} className="text-xs break-words">{n}</li>)}</ul>
            </div>
          )}

          <h3 className={`${HEADING} mt-6 mb-2`}>{W.listTitle(view.written, view.lessons.length)}</h3>
          <div className="flex flex-col gap-4">
            {view.chapters.map(chapter => (
              <div key={chapter.id}>
                <p className="text-xs font-bold text-white mb-1"><span className="font-mono mr-2" style={C.gold}>{PW.chapterNumber(numberOf(chapter.id))}</span>{chapter.title}</p>
                <ul className="flex flex-col gap-1">
                  {view.lessons.filter(l => l.chapter === chapter.id).map(l => (
                    <li key={l.key} aria-current={reading?.key === l.key ? 'true' : undefined} className="flex items-center gap-3 flex-wrap px-3 py-2" style={reading?.key === l.key ? C.active : C.row}>
                      <span className="text-xs font-mono" style={C.gold}>{numberOf(l.key)}</span>
                      <span className="text-xs text-white break-words w-full min-w-0 sm:w-auto sm:flex-1">{l.title}</span>
                      <span className="text-xs" style={l.state === 'written' ? C.successText : C.muted}>{l.state === 'written' ? W.stateWritten(l.words, l.score) + (l.live && !live ? ` · ${W.statePublic}` : '') : l.state === 'next' ? W.stateNext : W.stateLater}</span>
                      {l.state === 'written' && <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} aria-label={W.readLessonNamed(l.title)} onClick={e => void onRead(l.key, e.currentTarget)}>{W.readLesson}</button>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {reading && (
            <div className="mt-4" id="cl-panel" tabIndex={-1} role="region" aria-labelledby="cl-panel-title">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                <h3 id="cl-panel-title" className={HEADING}>{reading.title}</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  {!shut && <button type="button" className={BUTTON} style={C.idle} aria-pressed={correcting} disabled={off || making !== null} onClick={() => { setCorrecting(on => !on); setPart(null); setPut(null) }}>{correcting ? W.correctDone : W.correctOpen}</button>}
                  <button type="button" className={BUTTON} style={C.idle} disabled={typed} onClick={() => { setReading(null); setCorrecting(false); setPart(null); setPut(null); readFrom.current?.focus() }}>{W.closeLesson}</button>
                </div>
              </div>
              {shut && !live && <p className="text-xs mb-2" style={C.muted}>{PW.partStands}</p>}
              {!shut && making && <p className="text-xs mb-2" style={C.muted}>{W.correctWaits}</p>}
              {correcting && <p className="text-xs mb-2" style={C.muted}>{W.correctModeHelp}</p>}
              <p className="text-xs mb-2" style={C.muted}>{correcting ? W.marksShown : W.marksHidden}</p>
              {!correcting ? <div id="cl-reading" className="html-content bg-white rounded-xl p-6 mb-2"><NotePreview sections={readerSections(cleanLessonSections(reading.sections), reading.beside)} /></div> : (
                // The page's own look is laid on each part alone: a button and a box below it keep the look of this screen.
                <div id="cl-reading" className="bg-white rounded-xl p-6 mb-2">
                  <div className="html-content"><h2>{W.correctSummaryTitle}</h2><p className="ce-paragraph">{inlineNodes(reading.summary)}</p></div>
                  {correct(SHORT_SUMMARY, 0, W.correctSummaryNamed)}
                  {reading.sections.map(s => (
                    <Fragment key={s.id}>
                      <div className="html-content mt-6"><h2>{s.title}</h2></div>
                      {s.blocks.map((b, i) => <div key={i} className="mb-4"><div className="html-content"><PreviewBlock block={b} /></div>{correct(s.id, i, W.correctPartNamed(s.title, i + 1))}</div>)}
                    </Fragment>
                  ))}
                </div>
              )}
            </div>
          )}

          {(last || gap) && making && <p className="text-xs mt-6" style={C.muted}>{gap ? W.gapWaits : W.discardWaits}</p>}
          {view.held !== null && (gap || view.held === 0) && <p className={`${NOTE} mt-6`} style={C.warning}>{W.notShown}</p>}
          {view.held !== null && !making && !live && !someLive && (
            <div className="mt-6 flex flex-col gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                {last && <>
                <button type="button" className={BUTTON} style={C.idle} disabled={off} onClick={e => askAct(() => void write(false, true), e.currentTarget, { text: W.againHelp(last.title), go: W.againConfirm, stay: W.keepThem, after: 'cl-status' }, 'lessons')}>{W.writeAgain}</button>
                <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} onClick={e => askAct(() => void change(lessonBodies.remove(courseId, last.key), () => W.lessonRemoved), e.currentTarget, { text: W.removeHelp(last.title), go: W.removeConfirm, stay: W.keepThem, danger: true, after: 'cl-status' }, 'lessons')}>{W.removeLast}</button>
                </>}
                {clearAll(view.held)}
              </div>
              {questionAt('lessons')}
            </div>
          )}
        </>
      )}
      {approved && !view && busy !== 'loading' && (
        <>
          <div aria-live="polite" id="cl-status" tabIndex={-1}>{message && <p className="rounded-xl p-3 mb-3 text-xs" style={message.tone === 'success' ? C.success : C.danger}>{message.text}</p>}</div>
          {unread && <p className={`${NOTE} mb-3`} style={C.danger} role="status">{unread === PW.notReadAgain || unread === PW.somethingWrong ? PW.notReadFirst : unread}</p>}
          <div className="flex items-center gap-2 flex-wrap mb-3">{again}{standing !== null && !live && !someLive && clearAll(standing)}</div>
          {questionAt('lessons')}
        </>
      )}
    </div>
  )
}
