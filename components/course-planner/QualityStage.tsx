'use client'

// The Course Planner, stage 6: the quality review (release B4), and stage 7: publishing the signed course (release B5). Each lesson's facts are checked against its kept
// sources, the course is reviewed once, and a named person signs it off. A check is made only on a press, one press
// one request (the owner's decision D1149), or by a paste from an outside AI. A kept check is shown as React elements
// from plain text, never as HTML. State lives in memory only: the server keeps every check and the sign-off.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, BadgeCheck, CheckCircle2, Globe, Pencil, Sparkles } from 'lucide-react'
import type { AskAct } from '@/components/content-studio/useAsk'
import { holdsWork } from '@/components/content-studio/leave'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from '@/components/content-studio/styles'
import { adminFetch } from '@/lib/admin-fetch'
import { chaptersWords } from '@/lib/lesson-numbers'
import { QUALITY_WORDING as W } from '@/lib/course-quality/wording'
import { LESSONS_WORDING as LW } from '@/lib/course-lessons/wording'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import CorrectBox, { CorrectSaid } from './CorrectBox'
import type { Saved } from './correct-view'
import { promptTextOf } from './lessons-view'
import { numberOf, request } from './planner-view'
import { COURSE, keptOf, lessonWords, openOf, partWords, partsOf, qualityAnswerOf, qualityBodies, qualityErrorOf, qualityOf, reviewWords, stillReading, titleOf, type ClaimLine, type KeptCheck, type QualityView, type Subject } from './quality-view'

type Busy = null | 'loading' | 'checking' | 'working'
/** `at`: the stage the message belongs to; it is shown there. */
type Message = { tone: 'danger' | 'success'; text: string; at?: 'publish' } | null
const PLACE = 'quality', PUBLISH = 'publish'

export default function QualityStage({ apiBase, courseId, approved, locked, keepLocked, tick, onHeld, onCorrected, onChanged, onView, askAct, forget, questionAt }: {
  apiBase: string; courseId: string; approved: boolean; locked: boolean; /** CS4: for what takes something away: open also while the plan can no longer be used. */ keepLocked: boolean
  /** Changes whenever stage 4 or stage 5 changed something: what is checked is read again. */
  tick: number
  onHeld: (held: boolean) => void
  /** CS5: a sentence of a lesson was corrected here: the stages above read the lessons again. */
  onCorrected: () => void; onChanged: () => void
  /** CW5: the course as it was read last, for the box that opens first (OwnerStep.tsx), and whether the last read failed. */
  onView: (view: QualityView | null, unread: boolean) => void
  /** The page's ONE question asks about this stage's acts, and is shown here. */
  askAct: AskAct; forget: (places?: readonly string[]) => void; questionAt: (place: string) => ReactNode
}) {
  const [view, setView] = useState<QualityView | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<Message>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  /** Why the last read of this stage failed (null when it did not): the page may then show an earlier state. */
  const [unread, setUnread] = useState<string | null>(null)
  const [outside, setOutside] = useState<{ job: string; prompt: string; answer: string } | null>(null)
  const [copied, setCopied] = useState<null | 'yes' | 'no'>(null)
  const [reading, setReading] = useState<KeptCheck | null>(null)
  const [name, setName] = useState('')
  /** CS5: the sentence whose box is open, those corrected since the check was opened (with what deserves a look), and whether an open box holds words that are not saved. */
  const [part, setPart] = useState<string | null>(null)
  const [put, setPut] = useState<Record<string, Saved>>({})
  const [typed, setTyped] = useState(false)

  const fail = (text: string) => setMessage({ tone: 'danger', text })

  /** One call to the quality route: whether it succeeded, and its body. null (with the message shown) when nothing came back. */
  const send = useCallback(async (init?: RequestInit, query = '', quiet = false, at?: 'publish'): Promise<{ ok: boolean; body: unknown } | null> => {
    try {
      const res = await adminFetch(`${apiBase}/quality${query}`, init)
      if (res.signedOut) return null
      return { ok: res.ok, body: await res.json() }
    } catch {
      if (!quiet) setMessage({ tone: 'danger', text: W.somethingWrong, at })
      return null
    }
  }, [apiBase])

  const load = useCallback(async (): Promise<QualityView | null> => {
    const got = await send(undefined, `?course=${encodeURIComponent(courseId)}`, true)
    const found = got && got.ok ? qualityOf(got.body) : null
    // A read that failed leaves the stage, and a pasted answer in it, as they stand.
    if (found) setView(found)
    // Said in a line of its own: the message of the press before it (what was saved, what it cost) stays true and stays.
    setUnread(found ? null : got ? qualityErrorOf(got.body) : PW.notReadAgain)
    setReading(r => stillReading(r, found))
    return found
  }, [send, courseId])

  useEffect(() => {
    setView(null); setMessage(null); setProblems([]); setOutside(null); setReading(null); setName(''); setPart(null); setPut({})
    if (!approved) return
    setBusy('loading')
    void load().then(() => setBusy(null))
  }, [approved, courseId, load])

  // A lesson or an assessment changed further up the page: what is checked is read again (a pasted answer stays).
  const seen = useRef(tick)
  useEffect(() => {
    if (seen.current === tick) return
    seen.current = tick
    if (approved) void load()
  }, [tick, approved, load])

  // A call that starts takes this stage's standing question away (it was asked about the page as it stood before).
  useEffect(() => { if (busy !== null) forget([PLACE, PUBLISH]) }, [busy, forget])
  const readFrom = useRef<HTMLButtonElement | null>(null)
  // CS5: a box that closes gives the focus back to its sentence: to the button, or to what is said of the correction.
  const [backTo, setBackTo] = useState('')
  useEffect(() => { if (backTo !== '') { document.getElementById(backTo)?.focus(); setBackTo('') } }, [backTo])
  // CS5: only a press of “Read” takes the focus to the panel; a text read again after a correction leaves it where it is.
  const [opened, setOpened] = useState(0)
  useEffect(() => { if (opened > 0) document.getElementById('cq-panel')?.focus() }, [opened])
  // The planner's ONE rule: a pasted answer that is not blank, or a check that is being made, is work that leaving would lose.
  const held = holdsWork({ answer: outside?.answer, running: busy === 'checking', checked: typed })
  useEffect(() => { onHeld(held) }, [held, onHeld])
  useEffect(() => () => onHeld(false), [onHeld])

  /** Starts the check of `target`, or says why it cannot be. */
  const startOf = async (target: Subject, again: boolean): Promise<string | null> => {
    const started = await send(request('POST', qualityBodies.start(courseId, target.check, target.key, again)))
    const job = started && started.ok ? (started.body as { job?: unknown }).job : null
    if (typeof job === 'string') return job
    if (started) fail(qualityErrorOf(started.body))
    return null
  }

  useEffect(() => { onView(view, unread !== null) }, [onView, view, unread])

  /** ONE press, ONE request: the check in hand (`target` null), or a new one. An answer that cannot be used is said; the next request is another press. */
  const run = async (target: Subject | null, again = false) => {
    setMessage(null); setProblems([]); setOutside(null)
    setBusy('checking')
    const making = view?.making ?? null
    const title = target ? target.title : view && making ? titleOf(view, making.check, making.key) : ''
    const job = target ? await startOf(target, again) : making?.job ?? null
    if (job) {
      setProgress(title)
      const got = await send(request('POST', qualityBodies.step(courseId, job)))
      if (got) {
        const answer = qualityAnswerOf(got.ok, got.body, title)
        // The panel may show the check this one replaced: it is closed, and "Read" shows the new one.
        if (answer.kind === 'saved') { setReading(null); setMessage({ tone: 'success', text: answer.message }) }
        else {
          setProblems(answer.problems)
          fail(answer.kind === 'again' ? W.againNeeded : answer.message)
        }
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

  /** The second way: shows the prompt of the check in hand, or of `target`. It asks the platform's AI nothing. */
  const onShowPrompt = async (target: Subject | null, again = false) => {
    setMessage(null)
    setBusy('working')
    const job = target ? await startOf(target, again) : view?.making?.job ?? null
    if (job) {
      const got = await send(request('POST', qualityBodies.prompt(courseId, job)))
      const prompt = got && got.ok ? promptTextOf(got.body) : null
      // The prompt of the same check shown again keeps the answer that stands in its box.
      if (prompt) { setCopied(null); setOutside(o => ({ job, prompt, answer: o?.job === job ? o.answer : '' })) }
      else if (got) fail(qualityErrorOf(got.body))
    }
    await load()
    setBusy(null)
  }

  const onCheckAnswer = async () => {
    if (!outside || !view) return
    setMessage(null)
    setBusy('working')
    const title = view.making ? titleOf(view, view.making.check, view.making.key) : ''
    const got = await send(request('POST', qualityBodies.answer(courseId, outside.job, outside.answer)))
    if (got) {
      const answer = qualityAnswerOf(got.ok, got.body, title)
      if (answer.kind === 'saved') {
        setOutside(null); setProblems([]); setReading(null)
        setMessage({ tone: 'success', text: answer.message })
        onChanged()
      } else {
        setProblems(answer.problems)
        fail(answer.kind === 'again' ? W.answerRefused : answer.message)
        // The pasted text stays in its box; the prompt now names the problems.
        const again = answer.kind === 'again' ? await send(request('POST', qualityBodies.prompt(courseId, outside.job))) : null
        const prompt = again && again.ok ? promptTextOf(again.body) : null
        if (prompt) setOutside(o => (o ? { ...o, prompt } : o))
      }
    }
    await load()
    setBusy(null)
  }

  /** One small call that changes what is kept: cancel, sign, take the sign-off back. */
  const change = async (body: unknown, done: string, ends = false, at?: 'publish') => {
    setMessage(null)
    setBusy('working')
    const got = await send(request('POST', body), '', false, at)
    if (got && got.ok) {
      setProblems([]); if (ends) setOutside(null)
      setMessage({ tone: 'success', text: done, at })
    } else if (got) setMessage({ tone: 'danger', text: qualityErrorOf(got.body), at })
    await load()
    setBusy(null)
  }

  const onRead = async (s: Subject, from: HTMLButtonElement) => {
    readFrom.current = from
    setMessage(null)
    setBusy('working')
    const got = await send(undefined, `?course=${encodeURIComponent(courseId)}&check=${s.check}&key=${encodeURIComponent(s.key)}`)
    const found = got && got.ok ? keptOf(got.body) : null
    if (found) { setReading(found); setOpened(n => n + 1); setPart(null); setPut({}) }
    else if (got) fail(qualityErrorOf(got.body))
    setBusy(null)
  }

  // A live course stands still: its checks can be read, and nothing else is pressed until it is taken back.
  const live = view?.live.on === true
  const parts = view ? partsOf(view) : [], words = view ? partWords(view) : null, partly = view !== null && view.part.live > 0 && view.part.live < view.part.chapters.length
  const off = locked || busy !== null || live || typed
  const making = view?.making ?? null
  const makingTitle = making && view ? titleOf(view, making.check, making.key) : ''
  const outsideJob = outside?.job ?? null
  const dead = outside !== null && view !== null && unread === null && busy === null && making?.job !== outside.job
  useEffect(() => { if (outsideJob) document.getElementById('cq-prompt')?.focus() }, [outsideJob])
  // After a reload the problems of the last answer are the server's (the record keeps them); a press since then shows its own.
  const shown = problems.length > 0 ? problems : busy === null && making ? making.problems : []
  const open = view ? openOf(view) : []
  const handCost = !making || !view ? '' : making.check === 'academic' ? view.review.cost : view.lessons.find(l => l.key === making.key)?.cost ?? ''
  const signer = name.replace(/\s+/g, ' ').trim()

  /** The buttons of one subject: check it (or again), the outside way, read what is kept. */
  const buttons = (s: Subject, state: QualityView['review']['state'], cost: string, why: string, out = false) => (
    <>
      {(state === 'unchecked' || state === 'old') && !making && !out && (
        <>
          <button type="button" className={BUTTON} style={C.active} disabled={off || view?.spent || why !== ''} aria-label={s.check === 'claims' ? W.checkOf(s.title) : W.review} onClick={() => void run(s)}><Sparkles size={14} />{s.check === 'claims' ? W.check : W.review}</button>
          {!view?.spent && cost !== '' && <span className="text-xs" style={C.muted}>{W.upTo(cost)}</span>}
          <button type="button" className={BUTTON} style={C.idle} disabled={off || why !== ''} aria-label={W.showPromptOf(s.title)} onClick={() => void onShowPrompt(s)}>{W.showPrompt}</button>
        </>
      )}
      {(state === 'fresh' || state === 'old') && (
        <button type="button" className={BUTTON} style={C.idle} disabled={keepLocked || busy !== null || typed} aria-label={W.readOf(s.title)} onClick={e => void onRead(s, e.currentTarget)}>{W.read}</button>
      )}
      {state === 'fresh' && !making && !out && (
        <>
          <button type="button" className={BUTTON} style={C.idle} disabled={off || view?.spent || why !== ''} aria-label={W.againOf(s.title)} onClick={e => askAct(() => void run(s, true), e.currentTarget, { text: W.againAsk(s.title), go: W.againOf(s.title), stay: W.keepIt, after: 'cq-status' }, PLACE)}>{W.again}</button>
          {!view?.spent && cost !== '' && <span className="text-xs" style={C.muted}>{W.upTo(cost)}</span>}
          <button type="button" className={BUTTON} style={C.idle} disabled={off || why !== ''} aria-label={W.showPromptOf(s.title)} onClick={e => askAct(() => void onShowPrompt(s, true), e.currentTarget, { text: W.againAsk(s.title), go: W.showPrompt, stay: W.keepIt, after: 'cq-status' }, PLACE)}>{W.showPrompt}</button>
        </>
      )}
      {why !== '' && !making && <span className="text-xs w-full" style={C.warningText}>{why}</span>}
    </>
  )
  /** CS5: the button beside a sentence of the check, or its open box; then what was said when it was saved. */
  const correct = (l: { at: string; section: string; text: string }, key: string) => {
    if (live || reading?.check !== 'claims' || view?.lessons.find(l => l.key === key)?.live) return null
    const id = `cq-correct-${l.at}`
    if (part === l.at) return <CorrectBox apiBase={apiBase} courseId={courseId} lessonKey={key} wanted={{ section: l.section, sentence: l.text }} place="cq" off={locked || busy !== null} onTyped={setTyped} onClose={() => { setPart(null); setBackTo(id) }} onSaved={saved => { setPart(null); setPut(p => ({ ...p, [l.at]: saved })); setBackTo(id); onCorrected(); void load().then(onChanged) }} />
    if (put[l.at]) return <CorrectSaid id={id} saved={put[l.at]} />
    return <button type="button" id={id} className={`${BUTTON} mt-1`} style={C.idle} disabled={off || making !== null} aria-label={LW.correctSentenceNamed(l.text)} onClick={() => setPart(l.at)}><Pencil size={14} aria-hidden="true" />{LW.correctPart}</button>
  }
  const line = (l: ClaimLine, key = '') => (
    <li key={`${l.at}-${l.verdict}`} className="mb-3">
      <p className="text-inherit mb-1">{l.text}</p>
      {l.sources.length > 0 && <p className="text-xs text-slate-500">{W.sources(l.sources)}</p>}
      {l.note !== '' && <p className="text-xs text-slate-600">{l.note}</p>}
      {l.said !== '' && l.said !== l.verdict && <p className="text-xs text-slate-500">{W.putRight(W.verdicts[l.said] ?? l.said)}</p>}
      {key !== '' && correct(l, key)}
    </li>
  )

  const said = (m: NonNullable<Message>) => (
    <p className="rounded-xl p-3 mb-3 text-xs flex items-start gap-2" style={m.tone === 'success' ? C.success : C.danger}>
      {m.tone === 'success' ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
      <span>{m.text}</span>
    </p>
  )

  /** To the public page, and the way back. */
  const outward = (
    <div className="flex items-center gap-3 flex-wrap">
      {view && view.live.address !== '' && <a href={view.live.address} target="_blank" rel="noopener noreferrer" className={BUTTON} style={C.idle}>{W.seeIt}<span className="sr-only"> ({W.opensTab})</span></a>}
      <button type="button" className={BUTTON} style={C.idle} disabled={keepLocked || busy !== null} onClick={e => askAct(() => void change(qualityBodies.unpublish(courseId), W.unpublished, false, PUBLISH).then(onChanged), e.currentTarget, { text: W.unpublishAsk, go: W.unpublish, stay: W.keepIt, danger: true, after: 'cq-publish' }, PUBLISH)}>{W.unpublish}</button>
    </div>
  )
  const again = <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null && busy !== 'loading'} onClick={() => { if (busy !== null) return; setBusy('loading'); void load().then(found => { setBusy(null); if (found) document.getElementById('cq-status')?.focus() }) }}>{PW.loadAgain}</button>

  return (
    <>
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1">
        <BadgeCheck size={16} style={C.gold} aria-hidden="true" />
        <h2 className={HEADING}>{W.stageTitle}</h2>
      </div>
      {!approved && <p className="text-xs" style={C.muted}>{W.waitForDesign}</p>}
      {approved && view && (
        <>
          <p className={HELP} style={C.muted}>{W.stageHelp}</p>
          {!view.spent && <p className="text-xs mb-3" style={C.muted}>{W.costs(Math.max(0, view.limit - view.used))}</p>}
          {view.spent && <p className={`${NOTE} mb-3`} style={C.warning}>{W.designSpent(view.limit)}</p>}
          {view.limit > 0 && <p className="text-xs mb-3" style={C.muted}>{W.requestsUsed(view.used, view.limit)}</p>}
          {view.unread > 0 && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.unreadRecords(view.unread)}</p>}
          {view.costMissing && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.costMissing}</p>}
          {view.stale && <p className={`${NOTE} mb-3`} style={C.warning}>{W.staleMaking(view.staleCost)}</p>}
          {unread && (busy === null || busy === 'loading') && <div className="rounded-xl p-3 mb-3 text-xs flex items-center gap-3 flex-wrap" style={C.warning} role="status"><span>{unread === PW.notReadAgain ? unread : `${unread} ${PW.notReadAgain}`}</span>{again}</div>}
          <div aria-live="polite" id="cq-status" tabIndex={-1}>
            {message && message.at !== PUBLISH && said(message)}
            {busy === 'checking' && progress !== null && <p className="text-xs mb-3 text-white">{W.working(progress)}</p>}
          </div>
          {making && busy !== 'checking' && (
            <>
              <p className={`${NOTE} mb-3`} style={C.warning}>{W.inHand(makingTitle)}</p>
              {making.waits && making.why !== '' && message?.text !== making.why && <p className={`${NOTE} mb-3`} style={C.warning}>{making.why}</p>}
              <div className="flex items-center gap-2 flex-wrap mb-3">
                <button type="button" className={BUTTON} style={C.active} disabled={off || making.waits} onClick={e => { if ((outside?.answer ?? '').trim() === '') void run(null); else askAct(() => void run(null), e.currentTarget, { text: W.pasteAsk, go: W.pasteGo, stay: W.pasteStay, after: 'cq-status' }, PLACE) }}><Sparkles size={14} />{W.continueCheck}</button>
                {!view.spent && !making.waits && handCost !== '' && <span className="text-xs" style={C.muted}>{W.upTo(handCost)}</span>}
                <button type="button" className={BUTTON} style={C.idle} disabled={off} onClick={() => void onShowPrompt(null)}>{W.showPrompt}</button>
                <button type="button" className={BUTTON} style={C.idle} disabled={keepLocked || busy !== null || typed} onClick={e => askAct(() => void change(qualityBodies.cancel(courseId, making.job), W.cancelled, true), e.currentTarget, { text: W.cancelAsk + ((outside?.answer ?? '').trim() === '' ? '' : ` ${PW.pasteGoes}`), go: W.cancelCheck, stay: W.keepIt, danger: true, after: 'cq-status' }, PLACE)}>{W.cancelCheck}</button>
              </div>
            </>
          )}
          {questionAt(PLACE) && <div className="mt-3 mb-3">{questionAt(PLACE)}</div>}
          {shown.length > 0 && (
            <div className="rounded-xl p-3 mb-3" style={C.danger}>
              <p className="text-inherit text-xs font-bold mb-1">{W.problemsTitle}</p>
              <ul className="list-disc pl-5">{shown.map((p, i) => <li key={i} className="text-xs break-words">{p}</li>)}</ul>
            </div>
          )}

          {outside && (
            <div className="mb-4 px-4 py-3" style={C.row}>
              <h3 className={`${HEADING} mb-1`}>{W.outsideTitle}</h3>
              <p className={HELP} style={C.muted}>{W.outsideHelp}</p>
              <div className="flex flex-col gap-3">
                <div>
                  <label htmlFor="cq-prompt" className={`${HEADING} block mb-1`}>{W.promptLabel}</label>
                  <textarea id="cq-prompt" readOnly className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.prompt} />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" className={BUTTON} style={C.idle} onClick={() => void copy(outside.prompt)}>{W.copyPrompt}</button>
                  <span aria-live="polite" className="text-xs" style={C.muted}>{copied === 'yes' ? W.promptCopied : copied === 'no' ? W.promptNotCopied : ''}</span>
                </div>
                <div>
                  <label htmlFor="cq-answer" className={`${HEADING} block mb-1`}>{W.pasteLabel}</label>
                  <textarea id="cq-answer" className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.answer} onChange={e => setOutside({ ...outside, answer: e.target.value })} />
                </div>
                <div>
                  {dead && <p className={`${NOTE} mb-3`} style={C.warning}>{W.pasteDead}</p>}
                  {dead
                    ? <button type="button" className={BUTTON} style={C.idle} onClick={() => setOutside(null)}>{W.pasteClose}</button>
                    : <button type="button" className={BUTTON} style={C.active} disabled={off || outside.answer.trim() === ''} onClick={() => void onCheckAnswer()}>{W.pasteButton}</button>}
                </div>
              </div>
            </div>
          )}

          {parts.length > 0 && (
            <div className="mt-4 mb-2 px-4 py-3 max-w-2xl" style={C.row}>
              <h3 className={`${HEADING} mb-1`}>{W.partTitle}</h3>
              <p id="cq-part-help" className="text-xs mb-2" style={C.muted}>{W.partHelp}</p>
              {partly && <p className="text-xs mb-2" style={C.successText}>{W.partLive(chaptersWords(view.part.live), view.part.chapters.length)}</p>}
              <label htmlFor="cq-part" className={`${HEADING} block mb-1`}>{W.partLabel}</label>
              <select id="cq-part" aria-describedby="cq-part-help" className={FIELD} style={C.input} disabled={locked || busy !== null || typed || making !== null || (outside?.answer ?? '').trim() !== ''} value={live ? '' : view.part.next === null ? 'all' : String(view.part.next)}
                onChange={e => { const v = e.target.value; if (v !== '') { setReading(null); void change(qualityBodies.part(courseId, v === 'all' ? null : Number(v)), W.partSet).then(onChanged) } }}>
                {live && <option value="">{W.partChoose}</option>}
                {parts.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
          )}
          <h3 className={`${HEADING} mt-6 mb-2`}>{W.lessonsTitle(view.lessons.filter(l => l.state === 'fresh').length, view.lessons.length)}</h3>
          <ul className="flex flex-col gap-1">
            {view.lessons.map(l => (
              <li key={l.key} aria-current={reading?.check === 'claims' && reading.key === l.key ? 'true' : undefined} className="flex items-center gap-3 flex-wrap px-3 py-2" style={reading?.check === 'claims' && reading.key === l.key ? C.active : C.row}>
                <span className="text-xs font-mono" style={C.gold}>{numberOf(l.key)}</span>
                <span className="text-xs text-white break-words w-full sm:w-auto sm:flex-1 sm:min-w-[20rem]">{l.title}</span>
                <span className={l.counts ? 'text-xs w-full' : 'text-xs'} style={l.state === 'fresh' ? C.successText : l.state === 'old' ? C.warningText : C.muted}>{lessonWords(l)}</span>
                {buttons({ check: 'claims', key: l.key, title: l.title }, l.state, l.cost, l.why, l.live)}
              </li>
            ))}
          </ul>

          <h3 className={`${HEADING} mt-6 mb-2`}>{words ? W.reviewPart(words) : W.reviewTitle}</h3>
          <div className="flex items-center gap-3 flex-wrap px-3 py-2" style={reading?.check === 'academic' ? C.active : C.row}>
            <span className="text-xs w-full sm:w-auto sm:flex-1" style={view.review.state === 'fresh' ? C.successText : view.review.state === 'old' ? C.warningText : C.muted}>{reviewWords(view.review)}</span>
            {buttons(COURSE, view.review.state, view.review.cost, view.review.why)}
          </div>

          {reading && (
            <div className="mt-4" id="cq-panel" tabIndex={-1} role="region" aria-labelledby="cq-panel-title">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
                <h3 id="cq-panel-title" className={HEADING}>{W.panelTitle(reading.title)}</h3>
                <button type="button" className={BUTTON} style={C.idle} disabled={typed} onClick={() => { setReading(null); setPart(null); readFrom.current?.focus() }}>{W.close}</button>
              </div>
              <div className="bg-white rounded-xl p-6 mb-2 text-sm text-slate-800">
                <p className="text-xs text-slate-500 mb-3">{W.panelBy(reading.model, reading.day)}{reading.old ? ` ${W.panelOld}` : ''}</p>
                {reading.check === 'claims' ? (
                  <>
                    {making && !live && <p className="text-xs text-slate-600 mb-3">{LW.correctCheckWaits}</p>}
                    {reading.look.length === 0 && reading.missed.length === 0 && reading.aside.length === 0 && <p className="text-inherit mb-3">{W.nothingToLook}</p>}
                    {Array.from(new Set(reading.look.map(l => l.verdict))).map(v => (
                      <div key={v} className="mb-4">
                        <p className="text-inherit font-bold">{W.verdicts[v]}</p>
                        <p className="text-xs text-slate-500 mb-2">{W.verdictHelp[v]}</p>
                        <ul>{reading.look.filter(l => l.verdict === v).map(l => line(l, reading.key))}</ul>
                      </div>
                    ))}
                    {reading.missed.length > 0 && (
                      <div className="mb-4">
                        <p className="text-inherit font-bold mb-1">{W.missedTitle(reading.missed.length)}</p>
                        <ul className="list-disc pl-5">{reading.missed.map(m => <li key={m.at} className="mb-2">{m.text}{correct(m, reading.key)}</li>)}</ul>
                      </div>
                    )}
                    {reading.aside.length > 0 && (
                      <div className="mb-4">
                        <p className="text-inherit font-bold">{W.asideTitle(reading.aside.length)}</p>
                        <p className="text-xs text-slate-500 mb-2">{W.asideHelp}</p>
                        <ul className="list-disc pl-5">{reading.aside.map(m => <li key={m.at}>{m.text} <span className="text-xs text-slate-500">{W.asideWhy[m.why] ?? ''}</span>{correct(m, reading.key)}</li>)}</ul>
                      </div>
                    )}
                    {reading.fine.length > 0 && <details className="mb-3"><summary className="cursor-pointer">{W.borneOut(reading.fine.length)}</summary><ul className="mt-2">{reading.fine.map(l => line(l))}</ul></details>}
                    {reading.sources.length > 0 && (
                      <div className="mb-3 text-xs text-slate-600">
                        <p className="text-inherit font-bold">{W.sourceList}</p>
                        <ul>{reading.sources.map(s => <li key={s.id}>{W.sourceLine(s.id, s.title, s.publisher)}</li>)}</ul>
                      </div>
                    )}
                    {reading.unlisted > 0 && <p className="text-xs text-slate-500">{W.unlisted(reading.unlisted)}</p>}
                  </>
                ) : (
                  <>
                    <p className="text-inherit font-bold mb-1">{W.overall}</p>
                    <p className="text-inherit mb-4 whitespace-pre-line">{reading.overall}</p>
                    <ul>
                      {reading.areas.map(a => (
                        <li key={a.area} className="mb-3">
                          <p className="text-inherit font-bold">{W.areas[a.area] ?? a.area}: {W.score(a.score)}</p>
                          {a.score === 5 && a.findings.length > 0 && <p className="text-xs text-slate-600">{W.bestButFinding}</p>}
                          {a.findings.map((f, i) => (
                            <div key={i} className="mt-1">
                              <p className="text-inherit">{f.problem} <span className="text-xs text-slate-500">({W.places(f.where)})</span></p>
                              <p className="text-xs text-slate-600"><span className="font-bold">{W.suggestion}: </span>{f.suggestion}</p>
                            </div>
                          ))}
                          {a.more > 0 && <p className="text-xs text-slate-600 mt-1">{W.moreFindings(a.more)}</p>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>
          )}

          <h3 className={`${HEADING} mt-6 mb-2`}>{W.signTitle}</h3>
          <p className={HELP} style={C.muted}>{W.signHelp}</p>
          {view.signoff && <p className="text-xs mb-3" style={view.signoff.current ? C.successText : C.warningText}>{W.signedBy(view.signoff.signer, view.signoff.day)}{view.signoff.current ? '' : ` ${W.signedOld}`}</p>}
          {!view.ready && (
            <>
              <p className="text-xs mb-1" style={C.muted}>{W.signOpen}</p>
              <ul className="list-disc pl-5 mb-3">{open.map(o => <li key={o} className="text-xs break-words" style={C.muted}>{o}</li>)}</ul>
            </>
          )}
          {view.ready && !(view.signoff?.current) && (
            <div className="flex flex-col gap-3 max-w-md">
              <p className="text-xs" style={C.muted}>{W.signSummary(view.summary)}</p>
              <section aria-labelledby="cq-short" className="px-4 py-3" style={C.row}>
                <h4 id="cq-short" className={`${HEADING} mb-1`}>{W.signShortTitle}</h4>
                <p className="text-xs mb-2" style={C.muted}>{W.signShortHelp}</p>
                <ul className="flex flex-col gap-2">{view.short.map((l, i) => <li key={i} className="text-xs break-words"><span className="font-bold text-white">{l.title}</span><br /><span style={C.muted}>{l.summary || W.signShortNone}</span></li>)}</ul>
              </section>
              <div>
                <label htmlFor="cq-name" className={`${HEADING} block mb-1`}>{W.signName}</label>
                <input id="cq-name" type="text" autoComplete="off" maxLength={120} className={FIELD} style={C.input} value={name} onChange={e => setName(e.target.value)} />
              </div>
              <div>
                <button type="button" className={BUTTON} style={C.active} disabled={off || signer.length < 2} onClick={e => askAct(() => void change(qualityBodies.sign(courseId, view.state, signer), W.signed), e.currentTarget, { text: W.signAsk(signer), go: W.sign, stay: W.notYet, after: 'cq-status' }, PLACE)}><BadgeCheck size={14} />{W.sign}</button>
              </div>
            </div>
          )}
          {view.signoff && !(view.signoff.standing && view.part.live > 0) && (
            <button type="button" className={`${BUTTON} mt-3`} style={C.idle} disabled={off} onClick={e => { const id = view.signoff?.id ?? ''; askAct(() => void change(qualityBodies.withdraw(courseId, id), W.withdrawn), e.currentTarget, { text: W.withdrawAsk, go: W.withdraw, stay: W.keepIt, danger: true, after: 'cq-status' }, PLACE) }}>{W.withdraw}</button>
          )}
        </>
      )}
      {approved && !view && busy === null && (
        <>
          {unread && <p className={`${NOTE} mb-3`} style={C.danger} role="status">{unread === PW.notReadAgain || unread === PW.somethingWrong ? PW.notReadFirst : unread}</p>}
          {again}
        </>
      )}
    </div>
    {approved && view && (
      <div className={CARD} style={C.card}>
        <div className="flex items-center gap-2 mb-1">
          <Globe size={16} style={C.gold} aria-hidden="true" />
          <h2 className={HEADING}>{W.publishTitle}</h2>
        </div>
        <p className={HELP} style={C.muted}>{W.publishHelp}</p>
        <div aria-live="polite" id="cq-publish" tabIndex={-1}>{message?.at === PUBLISH && said(message)}</div>
        {questionAt(PUBLISH) && <div className="mt-3 mb-3">{questionAt(PUBLISH)}</div>}
        {live ? (
          <>
            <p className="text-xs mb-3" style={C.successText}>{partly ? W.partLive(chaptersWords(view.part.live), view.part.chapters.length) : W.isLive}</p>
            {outward}
          </>
        ) : view.ready && view.signoff?.current ? (
          <>
            <p className="text-xs mb-3" style={C.successText}>{W.publishReady}</p>
            <button type="button" className={BUTTON} style={C.active} disabled={off} onClick={e => askAct(() => void change(qualityBodies.publish(courseId, view.state), W.published, false, PUBLISH).then(onChanged), e.currentTarget, { text: words ? W.partAsk(words.toLowerCase()) : W.publishAsk, go: W.publish, stay: W.notYet, after: 'cq-publish' }, PUBLISH)}><Globe size={14} />{W.publish}</button>
          </>
        ) : <p className="text-xs" style={C.muted}>{W.publishWaits}</p>}
        {/* PG2: while the next chapters are made ready, the ones that visitors read are seen and taken back here. */}
        {partly && !live && <div className="mt-4"><p className="text-xs mb-3" style={C.successText}>{W.partLive(chaptersWords(view.part.live), view.part.chapters.length)}</p>{outward}</div>}
      </div>
    )}
    </>
  )
}
