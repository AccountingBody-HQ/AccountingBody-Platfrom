'use client'

// The Course Planner, stage 5: the assessments (release B3b). One item at a time — a quiz, a case or an exercise of
// the approved design's assessment plan — each by the platform's AI or by a paste from an outside AI. Every text
// comes from the assessments tool's wording; a kept item is shown as React elements from plain text, never as
// HTML. State lives in memory only: the server keeps every item made and the making of the one in hand.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck, Sparkles } from 'lucide-react'
import type { AskAct } from '@/components/content-studio/useAsk'
import { holdsWork } from '@/components/content-studio/leave'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from '@/components/content-studio/styles'
import { adminFetch } from '@/lib/admin-fetch'
import { ASSESSMENTS_WORDING as W } from '@/lib/course-assessments/wording'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { numberOf, request } from './planner-view'
import { heldOf, promptTextOf } from './lessons-view'
import { assessmentAnswerOf, assessmentBodies, assessmentErrorOf, assessmentsOf, itemTextOf, nextItem, offWhy, optionLetter, rowWords, type AssessmentsView, type ItemRow, type ItemText } from './assessments-view'

type Busy = null | 'loading' | 'making' | 'working'
type Message = { tone: 'danger' | 'success'; text: string } | null
const PLACE = 'assessments'

export default function AssessmentsStage({ live, apiBase, courseId, approved, locked, keepLocked, tick, onHeld, onChanged, askAct, forget, questionAt }: {
  live: boolean; apiBase: string; courseId: string; approved: boolean; locked: boolean; /** CS4: for what takes something away: open also while the plan can no longer be used. */ keepLocked: boolean
  /** Changes whenever stage 4 wrote, took away or cleared a lesson: the items' states are read again. */
  tick: number
  onHeld: (held: boolean) => void; onChanged: () => void
  /** The page's ONE question asks about this stage's discarding acts, and is shown here. */
  askAct: AskAct; forget: (places?: readonly string[]) => void; questionAt: (place: string) => ReactNode
}) {
  const [view, setView] = useState<AssessmentsView | null>(null)
  /** CS6: how many drafts stand while the stage itself cannot be read (its design is unreadable). */
  const [standing, setStanding] = useState<number | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<Message>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  /** Why the last read of this stage failed (null when it did not): the page may then show an earlier state. */
  const [unread, setUnread] = useState<string | null>(null)
  const [outside, setOutside] = useState<{ job: string; prompt: string; answer: string } | null>(null)
  const [copied, setCopied] = useState<null | 'yes' | 'no'>(null)
  const [reading, setReading] = useState<ItemText | null>(null)

  const fail = (text: string) => setMessage({ tone: 'danger', text })

  /** One call to the assessments route: whether it succeeded, and its body. null (with the message shown) when nothing came back. */
  const send = useCallback(async (init?: RequestInit, query = '', quiet = false): Promise<{ ok: boolean; body: unknown } | null> => {
    try {
      const res = await adminFetch(`${apiBase}/assessments${query}`, init)
      if (res.signedOut) return null
      return { ok: res.ok, body: await res.json() }
    } catch {
      if (!quiet) setMessage({ tone: 'danger', text: W.somethingWrong })
      return null
    }
  }, [apiBase])

  const load = useCallback(async (): Promise<AssessmentsView | null> => {
    const got = await send(undefined, `?course=${encodeURIComponent(courseId)}`, true)
    const found = got && got.ok ? assessmentsOf(got.body) : null
    // A read that failed leaves the stage, and a pasted answer in it, as they stand.
    if (found) setView(found)
    setStanding(found || !got ? null : heldOf(got.body))
    // Said in a line of its own: the message of the press before it (what was saved, what it cost) stays true and stays.
    setUnread(found ? null : got ? assessmentErrorOf(got.body) : PW.notReadAgain)
    return found
  }, [send, courseId])

  useEffect(() => {
    setView(null); setMessage(null); setProblems([]); setWarnings([]); setOutside(null); setReading(null)
    if (!approved) return
    setBusy('loading')
    void load().then(() => setBusy(null))
  }, [approved, courseId, load])

  // Stage 4 changed a lesson: what each item waits for, and whether a kept one is older than its lessons, is read again (a pasted answer and an open item stay).
  const seen = useRef(tick)
  useEffect(() => {
    if (seen.current === tick) return
    seen.current = tick
    if (approved) void load()
  }, [tick, approved, load])

  // A call that starts takes this stage's standing question away (it was asked about the page as it stood before).
  useEffect(() => { if (busy !== null) forget([PLACE]) }, [busy, forget])
  // The "Read" button that opened the reading panel; the focus goes back to it when the panel closes.
  const readFrom = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { if (reading) document.getElementById('ca-panel')?.focus() }, [reading])
  // The planner's ONE rule: a pasted answer that is not blank, or an item that is being made, is work that leaving would lose.
  const held = holdsWork({ answer: outside?.answer, running: busy === 'making' })
  useEffect(() => { onHeld(held) }, [held, onHeld])
  useEffect(() => () => onHeld(false), [onHeld])

  /** Makes ONE item with the platform's AI: the item in hand (`target` null), or `target` (again, when it is already made). */
  const make = async (target: ItemRow | null, again = false) => {
    setMessage(null); setProblems([]); setWarnings([]); setOutside(null)
    setBusy('making')
    const now = await load()
    if (!now) fail(PW.nothingStarted)
    let job = target ? null : now?.making?.job ?? null
    const key = target ? target.key : now?.making?.key ?? null
    if (now && !job && target) {
      const started = await send(request('POST', assessmentBodies.start(courseId, target.key, again)))
      job = started && started.ok && typeof (started.body as { job?: unknown }).job === 'string' ? (started.body as { job: string }).job : null
      if (!job && started) fail(assessmentErrorOf(started.body))
    }
    const title = now?.items.find(i => i.key === key)?.title ?? ''
    if (job) {
      setProgress(title)
      for (;;) {
        const got = await send(request('POST', assessmentBodies.step(courseId, job)))
        if (!got) break
        const answer = assessmentAnswerOf(got.ok, got.body)
        if (answer.kind === 'saved') {
          setProblems([]); setWarnings(answer.warnings)
          setMessage({ tone: 'success', text: W.saved(title, answer.questions, answer.score) })
          break
        }
        setProblems(answer.problems)
        if (answer.kind === 'stopped') { fail(answer.message); break }
      }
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

  /** The second way: shows the prompt of the item in hand; when none is, starts `target` (a kept one `again`) or the first item that can be made. */
  const onShowPrompt = async (target: ItemRow | null = null, again = false) => {
    if (!view) return
    setMessage(null)
    setBusy('working')
    let job = view.making?.job ?? null
    if (!job) {
      const item = target ?? nextItem(view)
      const started = item ? await send(request('POST', assessmentBodies.start(courseId, item.key, again))) : null
      job = started && started.ok && typeof (started.body as { job?: unknown }).job === 'string' ? (started.body as { job: string }).job : null
      if (!job && started) fail(assessmentErrorOf(started.body))
    }
    if (job) {
      const got = await send(request('POST', assessmentBodies.prompt(courseId, job)))
      const prompt = got && got.ok ? promptTextOf(got.body) : null
      // The prompt of the same making shown again keeps the answer that stands in its box.
      if (prompt) { setCopied(null); setOutside(o => ({ job, prompt, answer: o?.job === job ? o.answer : '' })) }
      else if (got) fail(assessmentErrorOf(got.body))
    }
    await load()
    setBusy(null)
  }

  const onCheckAnswer = async () => {
    if (!outside || !view) return
    setMessage(null)
    setBusy('working')
    const title = view.items.find(i => i.key === view.making?.key)?.title ?? ''
    const got = await send(request('POST', assessmentBodies.answer(courseId, outside.job, outside.answer)))
    if (got) {
      const answer = assessmentAnswerOf(got.ok, got.body)
      if (answer.kind === 'saved') {
        setOutside(null); setProblems([]); setWarnings(answer.warnings)
        setMessage({ tone: 'success', text: W.saved(title, answer.questions, answer.score) })
        onChanged()
      } else if (answer.kind === 'again') {
        // The pasted text stays in its box; the prompt now names the problems.
        setProblems(answer.problems)
        fail(W.answerRefused)
        const again = await send(request('POST', assessmentBodies.prompt(courseId, outside.job)))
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

  /** One small call that changes what is kept: cancel, take one item away, take all away. */
  const change = async (body: unknown, done: (answer: unknown) => string, ends = false) => {
    setMessage(null)
    setBusy('working')
    const got = await send(request('POST', body))
    if (got && got.ok) {
      setProblems([]); setWarnings([]); if (ends) setOutside(null); setReading(null)
      setMessage({ tone: 'success', text: done(got.body) })
    } else if (got) fail(assessmentErrorOf(got.body))
    await load()
    onChanged()
    setBusy(null)
  }

  const onRead = async (key: string, from: HTMLButtonElement) => {
    readFrom.current = from
    setMessage(null)
    setBusy('working')
    const got = await send(undefined, `?course=${encodeURIComponent(courseId)}&key=${encodeURIComponent(key)}`)
    const found = got && got.ok ? itemTextOf(got.body) : null
    if (found) setReading(found)
    else if (got) fail(assessmentErrorOf(got.body))
    setBusy(null)
  }

  const off = locked || busy !== null, awayOff = keepLocked || busy !== null
  const next = view ? nextItem(view) : null
  const making = view?.making ?? null
  /** The box holds an answer whose making is no longer in hand: it cannot be read any more, and says so. */
  const dead = outside !== null && view !== null && unread === null && busy === null && making?.job !== outside.job
  // A prompt shown from a row of the list stands further up the page, in the outside box: the box is drawn whenever a prompt is held,
  // and the focus goes to the prompt once BOTH are on the page (a kept item's prompt can arrive before the list is read again).
  const outsideJob = outside?.job ?? null
  const boxShown = Boolean(making || next || outside)
  useEffect(() => { if (outsideJob && boxShown) document.getElementById('ca-prompt')?.focus() }, [outsideJob, boxShown])
  // After a reload the problems of the last answer are the server's (the making keeps them); a press since then shows its own.
  const shown = problems.length > 0 ? problems : busy === null && making ? making.problems : []
  const makingTitle = making && view ? view.items.find(i => i.key === making.key)?.title ?? '' : ''

  /** CS6: every draft that stands goes, also when the stage itself cannot be read. */
  const clearAll = (n: number) => <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} onClick={e => askAct(() => void change(assessmentBodies.clear(courseId, n), body => W.cleared(typeof (body as { removed?: unknown }).removed === 'number' ? (body as { removed: number }).removed : n)), e.currentTarget, { text: W.clearAsk(n), go: W.clearAll, stay: W.keepThem, danger: true, after: 'ca-status' }, PLACE)}>{W.clearAll}</button>

  const again = <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null && busy !== 'loading'} onClick={() => { if (busy !== null) return; setBusy('loading'); void load().then(found => { setBusy(null); if (found) document.getElementById('ca-status')?.focus() }) }}>{PW.loadAgain}</button>

  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1">
        <ClipboardCheck size={16} style={C.gold} aria-hidden="true" />
        <h2 className={HEADING}>{W.stageTitle}</h2>
      </div>
      {!approved && <p className="text-xs" style={C.muted}>{W.waitForDesign}</p>}
      {approved && view && (
        <>
          {!view.spent && view.estimates.one !== '' && <p className={HELP} style={C.muted}>{W.stageHelp(view.estimates.one, view.estimates.most, Math.max(0, view.limit - view.used))}</p>}
          {view.spent && <p className={`${NOTE} mb-3`} style={C.warning}>{view.made < view.items.length ? W.designSpent(view.limit) : W.spentAll(view.limit)}</p>}
          {view.limit > 0 && <p className="text-xs mb-3" style={C.muted}>{W.requestsUsed(view.used, view.limit)}</p>}
          {view.unread > 0 && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.unreadRecords(view.unread)}</p>}
          {view.costMissing && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.costMissing}</p>}
          {view.earlier > 0 && <p className={`${NOTE} mb-3`} style={C.warning}>{W.otherVersions(view.earlier)}</p>}
          {view.date !== '' && (making || next) && <p className="text-xs mb-3" style={C.muted}>{W.taxDate(view.date)}</p>}
          {view.stale && <p className={`${NOTE} mb-3`} style={C.warning}>{W.staleMaking(view.staleCost)}</p>}
          {view.made === view.items.length && !making && <p className="text-xs mb-3" style={C.muted}>{W.allMade}</p>}
          {unread && (busy === null || busy === 'loading') && <div className="rounded-xl p-3 mb-3 text-xs flex items-center gap-3 flex-wrap" style={C.warning} role="status"><span>{unread === PW.notReadAgain ? unread : `${unread} ${PW.notReadAgain}`}</span>{again}</div>}
          <div aria-live="polite" id="ca-status" tabIndex={-1}>
            {message && (
              <p className="rounded-xl p-3 mb-3 text-xs flex items-start gap-2" style={message.tone === 'success' ? C.success : C.danger}>
                {message.tone === 'success' ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
                <span>{message.text}</span>
              </p>
            )}
            {busy === 'making' && progress !== null && <p className="text-xs mb-3 text-white">{W.working(progress)}</p>}
          </div>
          {making && busy !== 'making' && <p className={`${NOTE} mb-3`} style={C.warning}>{W.itemWaiting(makingTitle)}</p>}
          {making && making.waits && making.why !== '' && message?.text !== making.why && busy !== 'making' && <p className={`${NOTE} mb-3`} style={C.warning}>{making.why}</p>}

          {making && (
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" className={BUTTON} style={C.active} disabled={off || making.waits} onClick={e => { if ((outside?.answer ?? '').trim() === '') void make(null); else askAct(() => void make(null), e.currentTarget, { text: PW.pasteAsk, go: PW.pasteGo, stay: PW.pasteStay, after: 'ca-status' }, PLACE) }}><Sparkles size={14} />{W.continueItem}</button>
              {busy !== 'making' && (
                <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} onClick={e => askAct(() => void change(assessmentBodies.cancel(courseId, making.job), () => W.itemCancelled, true), e.currentTarget, { text: W.cancelItemAsk + ((outside?.answer ?? '').trim() === '' ? '' : ` ${PW.pasteGoes}`), go: W.cancelItem, stay: W.keepThem, danger: true, after: 'ca-status' }, PLACE)}>{W.cancelItem}</button>
              )}
            </div>
          )}
          {questionAt(PLACE) && <div className="mt-3 mb-3">{questionAt(PLACE)}</div>}

          {(making || next || outside) && (
            <div className="mt-4 px-4 py-3" style={C.row}>
              <h3 className={`${HEADING} mb-1`}>{W.outsideTitle}</h3>
              <p className={HELP} style={C.muted}>{W.outsideHelp}</p>
              <button type="button" className={BUTTON} style={C.idle} disabled={off} onClick={() => void onShowPrompt()}>{W.showPrompt}</button>
              {outside && (
                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <label htmlFor="ca-prompt" className={`${HEADING} block mb-1`}>{W.promptLabel}</label>
                    <textarea id="ca-prompt" readOnly className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.prompt} />
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button type="button" className={BUTTON} style={C.idle} onClick={() => void copy(outside.prompt)}>{W.copyPrompt}</button>
                    <span aria-live="polite" className="text-xs" style={C.muted}>{copied === 'yes' ? W.promptCopied : copied === 'no' ? W.promptNotCopied : ''}</span>
                  </div>
                  <div>
                    <label htmlFor="ca-answer" className={`${HEADING} block mb-1`}>{W.pasteLabel}</label>
                    <textarea id="ca-answer" className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.answer} onChange={e => setOutside({ ...outside, answer: e.target.value })} />
                  </div>
                  <div>
                    {dead && <p className={`${NOTE} mb-3`} style={C.warning}>{PW.pasteDead}</p>}
                    {dead
                      ? <button type="button" className={BUTTON} style={C.idle} onClick={() => setOutside(null)}>{PW.pasteClose}</button>
                      : <button type="button" className={BUTTON} style={C.active} disabled={off || outside.answer.trim() === ''} onClick={() => void onCheckAnswer()}>{W.pasteButton}</button>}
                  </div>
                </div>
              )}
            </div>
          )}

          <div aria-live="polite">
            {shown.length > 0 && (
              <div className="rounded-xl p-3 mt-3" style={busy === 'making' ? C.warning : C.danger}>
                <p className="text-inherit text-xs font-bold mb-1">{busy === 'making' ? W.retryNote : W.problemsTitle}</p>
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

          <h3 className={`${HEADING} mt-6 mb-2`}>{W.listTitle(view.made, view.items.length)}</h3>
          <ul className="flex flex-col gap-1">
            {view.items.map(item => (
              <li key={item.key} aria-current={reading?.key === item.key ? 'true' : undefined} className="flex items-center gap-3 flex-wrap px-3 py-2" style={reading?.key === item.key ? C.active : C.row}>
                <span className="text-xs font-mono" style={C.gold}>{numberOf(item.key)}</span>
                <span className="text-xs" style={C.muted}>{W.kind[item.kind] ?? item.kind}</span>
                <span className="text-xs text-white break-words w-full sm:w-auto sm:flex-1 sm:min-w-[20rem]">{item.title}</span>
                <span className="text-xs" style={item.state === 'made' || item.state === 'published' ? C.successText : C.muted}>{rowWords(item)}</span>
                {item.old && <span className="text-xs w-full" style={C.warningText}>{W.stateOld(item.state === 'made' && item.blocked === '')}</span>}
                {!making && offWhy(view, item) !== '' && <span className="text-xs w-full" style={C.warningText}>{offWhy(view, item)}</span>}
                {item.state === 'ready' && !making && !live && (
                  <>
                    <button type="button" className={BUTTON} style={C.active} disabled={off || view.spent || item.blocked !== ''} onClick={() => void make(item)}><Sparkles size={14} />{W.makeItem(item.title)}</button>
                    <button type="button" className={BUTTON} style={C.idle} disabled={off || item.blocked !== ''} aria-label={W.showPromptOf(item.title)} onClick={() => void onShowPrompt(item)}>{W.showPrompt}</button>
                  </>
                )}
                {(item.state === 'made' || item.state === 'published') && (
                  <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} aria-label={W.readItem(item.title)} onClick={e => void onRead(item.key, e.currentTarget)}>{W.read}</button>
                )}
                {item.state === 'made' && !making && !live && (
                  <>
                    <button type="button" className={BUTTON} style={C.idle} disabled={off || view.spent || item.blocked !== ''} onClick={e => askAct(() => void make(item, true), e.currentTarget, { text: W.makeAgainAsk(item.title), go: W.makeAgain(item.title), stay: W.keepIt, after: 'ca-status' }, PLACE)}>{W.makeAgain(item.title)}</button>
                    <button type="button" className={BUTTON} style={C.idle} disabled={off || item.blocked !== ''} aria-label={W.showPromptOf(item.title)} onClick={e => askAct(() => void onShowPrompt(item, true), e.currentTarget, { text: W.makeAgainAsk(item.title), go: W.showPrompt, stay: W.keepIt, after: 'ca-status' }, PLACE)}>{W.showPrompt}</button>
                    <button type="button" className={BUTTON} style={C.idle} disabled={awayOff} onClick={e => askAct(() => void change(assessmentBodies.remove(courseId, item.key), () => W.itemRemoved(item.title)), e.currentTarget, { text: W.takeAwayAsk(item.title), go: W.takeAway(item.title), stay: W.keepIt, danger: true, after: 'ca-status' }, PLACE)}>{W.takeAway(item.title)}</button>
                  </>
                )}
              </li>
            ))}
          </ul>

          {reading && (
            <div className="mt-4" id="ca-panel" tabIndex={-1} role="region" aria-labelledby="ca-panel-title">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                <h3 id="ca-panel-title" className={HEADING}>{reading.title}</h3>
                <button type="button" className={BUTTON} style={C.idle} onClick={() => { setReading(null); readFrom.current?.focus() }}>{W.close}</button>
              </div>
              <div className="bg-white rounded-xl p-6 mb-2 text-sm text-slate-800">
                {reading.exhibit && (
                  <div className="mb-4">
                    <p className="text-inherit font-bold mb-1">{W.exhibit}: {reading.exhibit.title}</p>
                    {reading.exhibit.paragraphs.map((p, i) => <p key={i} className="text-inherit mb-2 whitespace-pre-line">{p}</p>)}
                  </div>
                )}
                <ol className="flex flex-col gap-4">
                  {reading.questions.map((q, n) => (
                    <li key={n}>
                      <p className="text-inherit font-bold mb-1">{W.question(n + 1)} <span className="font-normal text-slate-500">({W.marks(q.points)}; {W.tests(q.lesson, q.outcome)})</span></p>
                      <p className="text-inherit mb-2 whitespace-pre-line">{q.text}</p>
                      {q.options.length > 0 && (
                        <ul className="mb-2">
                          {q.options.map((o, i) => <li key={i} className={i === q.correct ? 'font-bold' : ''}>{optionLetter(i)}. {o}{i === q.correct ? ` (${W.correct})` : ''}</li>)}
                        </ul>
                      )}
                      {q.explanation !== '' && <p className="text-inherit mb-2 whitespace-pre-line"><span className="font-bold">{W.explanation}: </span>{q.explanation}</p>}
                      {q.modelAnswer !== '' && <p className="text-inherit mb-2 whitespace-pre-line"><span className="font-bold">{W.modelAnswer}: </span>{q.modelAnswer}</p>}
                      {q.markingPoints.length > 0 && (
                        <>
                          <p className="text-inherit font-bold mb-1">{W.markingPoints}</p>
                          <ul className="list-disc pl-5">{q.markingPoints.map((m, i) => <li key={i}>{m}</li>)}</ul>
                        </>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}

          {view.drafts > 0 && !making && !live && (
            <div className="mt-6">
              {clearAll(view.drafts)}
            </div>
          )}
        </>
      )}
      {approved && !view && busy !== 'loading' && (
        <>
          <div aria-live="polite" id="ca-status" tabIndex={-1}>{message && <p className="rounded-xl p-3 mb-3 text-xs" style={message.tone === 'success' ? C.success : C.danger}>{message.text}</p>}</div>
          {unread && <p className={`${NOTE} mb-3`} style={C.danger} role="status">{unread === PW.notReadAgain || unread === PW.somethingWrong ? PW.notReadFirst : unread}</p>}
          <div className="flex items-center gap-2 flex-wrap mb-3">{again}{standing !== null && !live && clearAll(standing)}</div>
          {questionAt(PLACE)}
        </>
      )}
    </div>
  )
}
