'use client'

// The Course Planner screen (the planner release, B2), opened from the Courses
// screen for one course or a new one (CS1): the plan of one course, its sources, its design and (stage 4, LessonsStage.tsx)
// its lessons; stage 5 its assessments; stages 6 and 7 its checks, its sign-off and its publishing (QualityStage.tsx). All text
// comes from the planner's wording; every text of a course, a source or a design is shown as
// plain React text, never as HTML. State lives in memory only: the server
// keeps the plan, the sources and every step of a design that is being made.
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, CheckCircle2, Compass, Sparkles } from 'lucide-react'
import StudioTools from '@/components/content-studio/StudioTools'
import { useAsk } from '@/components/content-studio/useAsk'
import AssessmentsStage from './AssessmentsStage'
import FilesStage, { type FileLesson } from './FilesStage'
import QualityStage from './QualityStage'
import LessonsStage from './LessonsStage'
import OwnerStep from './OwnerStep'
import { adminFetch } from '@/lib/admin-fetch'
import { useSubjectsList } from '@/components/subjects/use-subjects-list'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from '@/components/content-studio/styles'
import { PLANNER_WORDING as W } from '@/lib/course-planner/wording'
import { LESSONS_WORDING as LW } from '@/lib/course-lessons/wording'
import { QUALITY_WORDING as QW } from '@/lib/course-quality/wording'
import { qualityBodies, type QualityView } from './quality-view'
import {
  EMPTY_FORM, alreadyKeptOf, bodies, detailOf, discardedBy, errorOf, formChanged, formReady, levelOptions, namedOf, numberOf, pasteStays, promptOfBody, proposalsOf, request, stagesShown, stateName, stepOf, subjectOptions, wasCut,
  withSaved, workingLine, type CourseDetail, type Note, type PlanForm, type Proposal,
} from './planner-view'

type Busy = null | 'loading' | 'saving' | 'deleting' | 'adding' | 'finding' | 'designing' | 'approving'
type Message = { tone: 'danger' | 'success'; text: string } | null
const EMPTY_SOURCE = { title: '', publisher: '', address: '', note: '' }

type Part = 'own' | 'plan' | 'lessons' | 'items' | 'files' | 'checks'
const NO_LESSONS: readonly FileLesson[] = []
export default function CoursePlanner({ apiBase, subjectsUrl, toolsBase, initialCourse }: { apiBase: string; subjectsUrl: string; toolsBase: string; initialCourse?: string }) {
  const subjects = useSubjectsList(subjectsUrl)
  const [selected, setSelected] = useState<string | null>(initialCourse ?? 'new')
  const [detail, setDetail] = useState<CourseDetail | null>(null)
  const [form, setForm] = useState<PlanForm>(EMPTY_FORM)
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<Message>(null)
  // The second way: the prompt shown to copy, and the outside AI's answer as it is typed or pasted.
  const [outside, setOutside] = useState<{ job: string; prompt: string; answer: string } | null>(null)
  const [findOutside, setFindOutside] = useState<{ prompt: string; answer: string } | null>(null)
  const [copied, setCopied] = useState<null | 'yes' | 'no'>(null)
  const [source, setSource] = useState(EMPTY_SOURCE)
  const [named, setNamed] = useState('')
  const [proposals, setProposals] = useState<Proposal[] | null>(null)
  // ML1: true when the proposals on the page came from the platform's PAID search (a pasted answer's are still in the other window).
  const [proposalsPaid, setProposalsPaid] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number | null } | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [warnings, setWarnings] = useState<Note[]>([])
  const pause = useRef(false)
  // Stage 4 says whether it holds work (a pasted answer, a lesson being written): MH3's one rule.
  const [lessonsHeld, setLessonsHeld] = useState(false)
  // B3b: stage 5 holds work of its own, and is told when stage 4 changed a lesson (its items wait for lessons).
  const [assessmentsHeld, setAssessmentsHeld] = useState(false)
  const [lessonsTick, setLessonsTick] = useState(0)
  /** CS5: a lesson was corrected in stage 6: stage 4 reads its lessons again, and stage 5 what they allow. */
  const [correctedTick, setCorrectedTick] = useState(0)
  // B4: stage 6 holds work of its own, and is told when stage 4 or stage 5 changed something it checks.
  const [qualityHeld, setQualityHeld] = useState(false)
  const [filesHeld, setFilesHeld] = useState(false)
  const [itemsTick, setItemsTick] = useState(0)
  /** CW5: the part of the page that is shown (null: the one that opens first), and what stage 6 read of the course. Every part stays on the page, hidden, so nothing typed or running in it is lost. */
  const [chosen, setChosen] = useState<Part | null>(null)
  const [quality, setQuality] = useState<{ view: QualityView | null; unread: boolean }>({ view: null, unread: false })
  const onView = useCallback((view: QualityView | null, unread: boolean) => setQuality({ view, unread }), [])

  const fail = (text: string) => setMessage({ tone: 'danger', text })

  /** One call to the planner's server: the answer's body when it succeeded, null (with the message shown) when not. */
  const send = useCallback(async (path: string, init?: RequestInit): Promise<unknown | null> => {
    try {
      const res = await adminFetch(`${apiBase}/${path}`, init)
      const body: unknown = await res.json()
      if (res.ok) return body
      if (!res.signedOut) setMessage({ tone: 'danger', text: errorOf(body) })
      return null
    } catch {
      setMessage({ tone: 'danger', text: W.somethingWrong })
      return null
    }
  }, [apiBase])

  const loadDetail = useCallback(async (courseId: string): Promise<CourseDetail | null> => {
    const found = detailOf(await send(`courses?id=${encodeURIComponent(courseId)}`))
    if (found) {
      setDetail(found)
      setForm(found.form)
    }
    return found
  }, [send])

  const clearWork = () => {
    setOutside(null)
    setFindOutside(null)
    setCopied(null)
    setSource(EMPTY_SOURCE)
    setNamed('')
    setProposals(null)
    setProgress(null)
    setProblems([])
    setWarnings([])
  }

  const open = useCallback(async (courseId: string) => {
    setMessage(null)
    clearWork()
    setSelected(courseId)
    setDetail(null)
    setBusy('loading')
    const found = await loadDetail(courseId)
    // Opening reads only: the general words ("Nothing was saved") would say something of a save. A course that is not there keeps its own.
    if (!found) { setSelected(null); setForm(EMPTY_FORM); setMessage(m => (m === null || m.text === W.somethingWrong ? { tone: 'danger', text: W.courseNotRead } : m)) }
    setBusy(null)
  }, [loadDetail])

  useEffect(() => { if (initialCourse) void open(initialCourse) }, [initialCourse, open])

  /** Asks first when a change would discard the kept steps of a part-made design; true when the change may go on. */
  const mayDiscard = (done: number): boolean => done === 0 || window.confirm(W.discardMaking(done))

  const onSavePlan = async () => {
    if (!mayDiscard(discardedBy(detail, form))) return
    setMessage(null)
    setBusy('saving')
    if (detail) {
      const done = await send('courses', request('PATCH', bodies.change(detail.id, form)))
      if (done !== null && (await loadDetail(detail.id))) setMessage({ tone: 'success', text: W.planSaved })
    } else {
      const made = await send('courses', request('POST', bodies.make(form)))
      const id = typeof (made as { id?: unknown } | null)?.id === 'string' ? (made as { id: string }).id : null
      if (id) {
        setSelected(id)
        // A reload opens this course again, not an empty plan.
        window.history.replaceState(null, '', `?course=${encodeURIComponent(id)}`)
        if (await loadDetail(id)) setMessage({ tone: 'success', text: W.planSaved })
      }
    }
    setBusy(null)
  }

  const onDelete = async () => {
    if (!detail) return
    setMessage(null)
    setBusy('deleting')
    const done = await send('courses', request('DELETE', bodies.remove(detail.id)))
    if (done !== null) {
      clearWork()
      setSelected(null)
      setDetail(null)
      setForm(EMPTY_FORM)
      setMessage({ tone: 'success', text: W.courseDeleted })
    }
    setBusy(null)
  }

  const keepSource = async (from: { title: string; publisher: string; address: string; note: string }): Promise<boolean> => {
    if (!detail || !mayDiscard(discardedBy(detail))) return false
    setMessage(null)
    setBusy('adding')
    const done = await send('sources', request('POST', bodies.addSource(detail.id, from)))
    if (done !== null) await loadDetail(detail.id)
    if (alreadyKeptOf(done) !== '') setMessage({ tone: 'success', text: alreadyKeptOf(done) })
    setBusy(null)
    return done !== null
  }

  const onAddSource = async () => {
    if (await keepSource(source)) setSource(EMPTY_SOURCE)
  }

  const onKeepProposal = async (proposal: Proposal) => {
    if (await keepSource(proposal)) setProposals(list => (list ?? []).filter(p => p.address !== proposal.address))
  }

  const onRemoveSource = async (sourceId: string) => {
    if (!detail || !mayDiscard(discardedBy(detail))) return
    setMessage(null)
    setBusy('adding')
    const done = await send('sources', request('DELETE', bodies.removeSource(detail.id, sourceId)))
    if (done !== null) await loadDetail(detail.id)
    setBusy(null)
  }

  const onFind = async () => {
    if (!detail) return
    setMessage(null)
    const names = namedOf(named)
    if (names === null) {
      fail(W.namedTooMany)
      return
    }
    setBusy('finding')
    setProposals(null)
    const body = await send('research', request('POST', bodies.research(detail.id, names)))
    if (body !== null) { setProposals(proposalsOf(body)); setProposalsPaid(true); if (wasCut(body)) fail(W.proposalsCut) }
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

  const onShowFindPrompt = async () => {
    if (!detail) return
    setMessage(null)
    const names = namedOf(named)
    if (names === null) {
      fail(W.namedTooMany)
      return
    }
    setBusy('finding')
    const prompt = promptOfBody(await send('research', request('POST', bodies.researchPrompt(detail.id, names))))
    if (typeof prompt === 'string') {
      setCopied(null)
      setFindOutside({ prompt, answer: '' })
    }
    setBusy(null)
  }

  const onReadFindAnswer = async () => {
    if (!detail || !findOutside) return
    setMessage(null)
    setBusy('finding')
    const body = await send('research', request('POST', bodies.researchAnswer(detail.id, findOutside.answer)))
    if (body !== null) {
      setProposals(proposalsOf(body))
      setProposalsPaid(false)
      setFindOutside(null)
      if (wasCut(body)) fail(W.proposalsCut)
    }
    setBusy(null)
  }

  /**
   * Asks for one step after another until the design is saved, a step stops, or "Pause" was pressed.
   * With `joinOnly` (the second way) it makes ONE call that checks and saves the whole design and never asks the
   * platform's AI; it answers true when the whole design was refused for some lessons, whose step is then to be
   * made again by the way the user chooses.
   */
  const runDesign = async (courseId: string, job: string, joinOnly = false): Promise<boolean> => {
    pause.current = false
    for (;;) {
      let answer
      try {
        const res = await adminFetch(`${apiBase}/design`, request('POST', joinOnly ? bodies.join(courseId, job) : bodies.step(courseId, job)))
        if (res.signedOut) return false
        answer = stepOf(res.ok, await res.json())
      } catch {
        fail(W.somethingWrong)
        return false
      }
      if (answer.kind === 'saved') {
        setProgress(null)
        setProblems([])
        setWarnings(answer.warnings)
        await loadDetail(courseId)
        setMessage({ tone: 'success', text: W.designSaved(answer.version) })
        return false
      }
      if (answer.kind === 'stopped') {
        setProblems(answer.problems)
        fail(answer.message)
        await loadDetail(courseId)
        return false
      }
      setProgress({ done: answer.done, total: answer.total })
      setProblems(answer.problems)
      if (joinOnly) {
        fail(W.joinRedo)
        return true
      }
      if (pause.current) {
        await loadDetail(courseId)
        setMessage({ tone: 'success', text: W.designPaused })
        return false
      }
    }
  }

  const onDesign = async (again: boolean) => {
    if (!detail) return
    setMessage(null)
    setProblems([])
    setWarnings([])
    setBusy('designing')
    setOutside(null)
    let job = again ? detail.making?.job ?? null : null
    if (job) setProgress({ done: detail.making?.done ?? 0, total: detail.making?.total ?? null })
    else {
      const started = await send('design', request('POST', bodies.start(detail.id, detail.making !== null, detail.making?.job)))
      job = typeof (started as { job?: unknown } | null)?.job === 'string' ? (started as { job: string }).job : null
      setProgress(job ? { done: 0, total: null } : null)
    }
    if (job) await runDesign(detail.id, job)
    setProgress(null)
    setBusy(null)
  }

  /** The second way, one step: shows the prompt of the step now due (starting a making when none is); when every step is made, the whole design is checked and saved. */
  const showStepPrompt = async (courseId: string, job: string) => {
    let prompt = promptOfBody(await send('design', request('POST', bodies.prompt(courseId, job))))
    if (prompt === null) {
      // Every step is made: the whole design is checked and saved by ONE call that never asks the platform's AI.
      setOutside(null)
      setProgress({ done: 1, total: 1 })
      const again = await runDesign(courseId, job, true)
      setProgress(null)
      if (!again) return
      // The whole design was refused for some lessons: the prompt of the step to make again is shown, and the user chooses the way.
      prompt = promptOfBody(await send('design', request('POST', bodies.prompt(courseId, job))))
    }
    if (typeof prompt === 'string') {
      setCopied(null)
      setOutside({ job, prompt, answer: '' })
    }
    await loadDetail(courseId)
  }

  const onShowStepPrompt = async () => {
    if (!detail) return
    setMessage(null)
    setBusy('designing')
    let job = detail.making?.job ?? null
    if (!job) {
      const started = await send('design', request('POST', bodies.start(detail.id)))
      job = typeof (started as { job?: unknown } | null)?.job === 'string' ? (started as { job: string }).job : null
    }
    if (job) await showStepPrompt(detail.id, job)
    setBusy(null)
  }

  const onCheckAnswer = async () => {
    if (!detail || !outside) return
    setMessage(null)
    setBusy('designing')
    try {
      const res = await adminFetch(`${apiBase}/design`, request('POST', bodies.answer(detail.id, outside.job, outside.answer)))
      if (!res.signedOut) {
        const answer = stepOf(res.ok, await res.json())
        if (answer.kind === 'running') {
          setProblems(answer.problems)
          if (answer.problems.length) setMessage({ tone: 'danger', text: W.answerRefused })
          else setMessage({ tone: 'success', text: W.answerKept })
          await showStepPrompt(detail.id, outside.job)
        } else if (answer.kind === 'stopped') {
          // The making this prompt belonged to is over: the box is closed with it. A paste that only came too early stays in its box.
          if (!pasteStays(answer.message)) setOutside(null)
          setProblems(answer.problems)
          fail(answer.message)
          await loadDetail(detail.id)
        }
      }
    } catch {
      fail(W.somethingWrong)
    }
    setBusy(null)
  }

  const onCancelDesign = async () => {
    if (!detail?.making) return
    setMessage(null)
    setBusy('designing')
    const done = await send('design', request('POST', bodies.cancel(detail.id, detail.making.job)))
    if (done !== null) {
      setProblems([])
      setOutside(null)
      await loadDetail(detail.id)
      setMessage({ tone: 'success', text: W.designCancelled })
    }
    setBusy(null)
  }

  const onApprove = async () => {
    if (!detail?.design) return
    setMessage(null)
    setBusy('approving')
    const done = await send('design', request('POST', bodies.approve(detail.id, detail.design.version)))
    if (done !== null) {
      setWarnings([])
      // CW5: the page stays where the person works; the box of the next step opens first the next time.
      setChosen('plan')
      await loadDetail(detail.id)
      setMessage({ tone: 'success', text: W.designApproved })
    }
    setBusy(null)
  }

  /** Takes a published course off the site; the course is read again whatever the answer was. */
  const onTakeBack = async () => {
    if (!detail) return
    setBusy('saving'); setMessage(null)
    let said: Message = null
    try {
      const res = await adminFetch(`${apiBase}/quality`, request('POST', qualityBodies.unpublish(detail.id)))
      if (!res.signedOut) said = res.ok ? { tone: 'success', text: QW.unpublished } : { tone: 'danger', text: errorOf(await res.json()) }
    } catch { said = { tone: 'danger', text: W.somethingWrong } }
    setBusy(null)
    await loadDetail(detail.id)
    setItemsTick(t => t + 1)
    if (said) setMessage(said)
  }

  // ── Rendering ──
  const set = (patch: Partial<PlanForm>) => setForm(f => ({ ...f, ...patch }))
  const unsaved = detail !== null && formChanged(form, detail.form)
  const blocked = unsaved || detail?.unusable === true
  // MH3: everything on this page that leaving or opening another course would lose (the plan's own `unsaved` is the plan only).
  // A new plan counts only while its form is on the page; a sources search that is running is paid for.
  const holds = unsaved || (detail === null && selected === 'new' && (formChanged(form, EMPTY_FORM) || form.slug.trim() !== '')) || Object.values(source).some(v => v.trim() !== '') || named.trim() !== '' || (proposals !== null && proposals.length > 0) || (outside !== null && outside.answer.trim() !== '') || (findOutside !== null && findOutside.answer.trim() !== '') || busy === 'finding' || lessonsHeld || assessmentsHeld || qualityHeld || filesHeld
  // MH4: ONE question at a time for the whole page (the tool row's and the in-page one); forgotten when nothing is held any more.
  const { askLeave, askAct, forget, question, questionAt } = useAsk(holds)
  // ML1: a call that starts takes a standing question about an act away (it was asked about the page as it stood before).
  useEffect(() => { if (busy !== null) forget() }, [busy, forget])
  // … and so does opening another course or a new plan (the act would otherwise be done to a course that is no longer shown).
  useEffect(() => { forget() }, [selected, forget])
  // ML1: proposals the platform's search found were paid for, so taking them off the page asks first.
  const paidShown = proposalsPaid && proposals !== null && proposals.length > 0
  const orAskPaid = (run: () => void, from: HTMLElement) => { if (paidShown) askAct(run, from, { text: W.proposalsAsk, go: W.proposalsDrop, stay: W.keepIt }, 'proposals'); else run() }
  // A published course stands still: its texts can be read, and nothing is pressed until it is taken back (stage 7).
  const live = detail?.live === true
  const stages = detail !== null && stagesShown(detail)
  const waiting = busy !== null
  const locked = waiting || live
  const view = detail?.design?.view ?? null
  const approved = detail?.versions.some(v => v.state === 'approved') ?? false
  // CW5: what opens first is the owner's next step; while the course has no approved design, or its plan can no longer be used, the plan.
  const parts: [Part, string][] = !stages ? [] : [...(approved ? [['own', W.viewOwn] as [Part, string]] : []), ['plan', W.viewPlan], ['lessons', W.viewLessons], ['items', W.viewItems], ...(approved ? [['files', W.viewFiles] as [Part, string]] : []), ['checks', W.viewChecks]]
  const first: Part = approved && detail?.unusable !== true ? 'own' : 'plan'
  const part: Part = chosen !== null && parts.some(([p]) => p === chosen) ? chosen : parts.length > 0 ? first : 'plan'

  const field = (id: string, label: string, help: string, control: React.ReactNode) => (
    <div>
      <label htmlFor={id} className={`${HEADING} block mb-1`}>{label}</label>
      {control}
      {help !== '' && <p id={`${id}-help`} className="text-xs mt-1" style={C.muted}>{help}</p>}
    </div>
  )

  return (
    <div className="p-4 sm:p-8 max-w-5xl">
      <StudioTools base={toolsBase} current="courses" unsaved={holds} ask={askLeave} />
      {question}
      <Link href={`${toolsBase}/courses`} className={`${BUTTON} w-fit mb-4`} style={C.idle}><ArrowLeft size={14} aria-hidden="true" />{W.backToCourses}</Link>
      <div className="flex items-center gap-3 mb-2">
        <Compass size={20} style={C.gold} />
        <h2 className="text-xl font-bold text-white">{W.pageTitle}</h2>
      </div>
      {/* CW5: how planning works is said while there is nothing else to show; an open course begins with its own name. */}
      {parts.length === 0 && <p className="text-sm mb-6" style={C.muted}>{W.pageIntro}</p>}

      <div aria-live="polite" id="cp-status" tabIndex={-1}>
        {message && (
          <p className="rounded-xl p-3 mb-6 text-xs flex items-start gap-2" style={message.tone === 'success' ? C.success : C.danger}>
            {message.tone === 'success' ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
            <span>{message.text}</span>
          </p>
        )}
      </div>

      <div aria-live="polite">
        {busy === 'loading' && <p className="text-xs mb-6 text-white">{W.loadingCourse}</p>}
      </div>

      {detail && parts.length > 0 && (
        <>
          <p className="text-base font-bold text-white mb-3 break-words">{detail.form.title}</p>
          <nav aria-label={W.viewsLabel} className="flex items-center gap-2 flex-wrap mb-6">
            {parts.map(([p, label]) => <button key={p} type="button" className={BUTTON} style={part === p ? C.active : C.idle} aria-current={part === p ? 'true' : undefined} onClick={() => setChosen(p)}>{label}</button>)}
          </nav>
        </>
      )}

      {detail && stages && approved && (
        <div hidden={part !== 'own'}>
          <OwnerStep key={detail.id} apiBase={apiBase} courseId={detail.id} title={detail.form.title} view={quality.view} unread={quality.unread} off={waiting || blocked} onChanged={() => { void loadDetail(detail.id); setItemsTick(t => t + 1) }} askAct={askAct} forget={forget} questionAt={questionAt} />
        </div>
      )}

      <div hidden={part !== 'plan'}>
      {(selected === 'new' || detail) && (
        <div className={CARD} style={C.card}>
          <h2 className={`${HEADING} mb-4`}>{W.stage1Title}</h2>
          {live ? (
            <div className={`${NOTE} mb-4`} style={C.warning}>
              <p className="text-inherit mb-2">{detail?.unusable ? W.planBrokenLive : W.liveNote}</p>
              {/* It stands here too: whatever else of the course can no longer be read, it can be taken back. */}
              <button type="button" className={BUTTON} style={C.idle} disabled={waiting} onClick={e => askAct(() => void onTakeBack(), e.currentTarget, { text: QW.unpublishAsk, go: QW.unpublish, stay: W.keepIt, danger: true, after: 'cp-status' }, 'takeback')}>{QW.unpublish}</button>
              {questionAt('takeback') && <div className="mt-3">{questionAt('takeback')}</div>}
            </div>
          ) : detail?.frozen && <p className={`${NOTE} mb-4`} style={C.warning}>{LW.frozenNote}</p>}
          {/* A plan that cannot be saved (published, or lessons stand) is read, not typed into: one letter would count as an unsaved change and turn every stage off, the way out too. */}
          <fieldset disabled={live || detail?.frozen === true} className="min-w-0 grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <legend className="sr-only">{W.stage1Title}</legend>
            {field('cp-title', W.titleLabel, W.titleHelp,
              <input id="cp-title" aria-describedby="cp-title-help" className={FIELD} style={C.input} maxLength={120} value={form.title} onChange={e => set({ title: e.target.value })} />)}
            {detail
              ? <div><p className={`${HEADING} mb-1`}>{W.slugLabel}</p><p className="text-sm break-all" style={C.muted}>{W.slugShown(detail.slug)}</p></div>
              : field('cp-slug', W.slugLabel, W.slugHelp,
                <input id="cp-slug" aria-describedby="cp-slug-help" className={FIELD} style={C.input} maxLength={80} value={form.slug} onChange={e => set({ slug: e.target.value })} />)}
            {field('cp-audience', W.audienceLabel, W.audienceHelp,
              <textarea id="cp-audience" aria-describedby="cp-audience-help" className={FIELD} style={C.input} rows={4} maxLength={600} value={form.audience} onChange={e => set({ audience: e.target.value })} />)}
            {field('cp-aim', W.aimLabel, W.aimHelp,
              <textarea id="cp-aim" aria-describedby="cp-aim-help" className={FIELD} style={C.input} rows={4} maxLength={600} value={form.aim} onChange={e => set({ aim: e.target.value })} />)}
            {field('cp-size', W.sizeLabel, '',
              <select id="cp-size" className={FIELD} style={C.input} value={form.size} onChange={e => set({ size: e.target.value })}>
                {withSaved(W.sizeOptions, form.size).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>)}
            {field('cp-difficulty', W.difficultyLabel, '',
              <select id="cp-difficulty" className={FIELD} style={C.input} value={form.difficulty} onChange={e => set({ difficulty: e.target.value })}>
                {withSaved(W.difficultyOptions, form.difficulty).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>)}
            {field('cp-subject', W.subjectLabel, '',
              <select id="cp-subject" className={FIELD} style={C.input} value={form.subject} onChange={e => set({ subject: e.target.value })}>
                {withSaved(subjectOptions(subjects), form.subject).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>)}
            {field('cp-level', W.levelLabel, W.levelHelp,
              <select id="cp-level" aria-describedby="cp-level-help" className={FIELD} style={C.input} value={form.level} onChange={e => set({ level: e.target.value })}>
                {withSaved(levelOptions(subjects), form.level).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>)}
            <div className="md:col-span-2">
              {field('cp-description', W.descriptionLabel, W.descriptionHelp,
                <textarea id="cp-description" aria-describedby="cp-description-help" className={FIELD} style={C.input} rows={2} maxLength={600} value={form.description} onChange={e => set({ description: e.target.value })} />)}
            </div>
          </fieldset>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" className={BUTTON} style={C.active} disabled={locked || !formReady(form) || (detail !== null && !unsaved)} onClick={() => void onSavePlan()}>
              {busy === 'saving' ? W.saving : detail ? W.savePlan : W.makeCourse}
            </button>
            {detail && unsaved && <button type="button" className={BUTTON} style={C.idle} disabled={waiting} onClick={() => { setForm(detail.form); setMessage({ tone: 'success', text: W.planUndone }); document.getElementById('cp-status')?.focus() }}>{W.undoPlan}</button>}
            {detail && (
              <button type="button" className={BUTTON} style={C.idle} disabled={locked} onClick={e => askAct(() => void onDelete(), e.currentTarget, { text: W.deleteHelp, go: W.deleteConfirm, stay: W.keepIt, danger: true, after: 'cp-status' }, 'delete')}>{W.deleteCourse}</button>
            )}
          </div>
          {unsaved && <p className={`${NOTE} mt-2`} style={C.warning}>{W.planUnsaved}</p>}
          {detail?.unusable && !live && <p className={`${NOTE} mt-2`} style={C.danger}>{detail.frozen ? W.planBrokenHeld : detail.assessments ? `${W.planBroken} ${W.planBrokenSets}` : W.planBroken}</p>}
          {unsaved && detail?.design?.state === 'approved' && <p className={`${NOTE} mt-2`} style={C.warning}>{W.planApprovedNote}</p>}
          {questionAt('delete') && <div className="mt-3">{questionAt('delete')}</div>}
        </div>
      )}

      {/* CS6: the sources of a plan that can no longer be used stay in sight: one of them may be the reason, and it can be taken away. */}
      {detail && (!detail.unusable || (!live && detail.sources.length > 0)) && (
        <div className={CARD} style={C.card}>
          <h2 className={`${HEADING} mb-1`}>{W.stage2Title}</h2>
          <p className={HELP} style={C.muted}>{W.sourcesHelp}</p>
          {detail.sources.length === 0 && <p className="text-xs mb-4" style={C.muted}>{W.sourcesEmpty}</p>}
          {detail.sources.length > 0 && (
            <ul className="flex flex-col gap-2 mb-4">
              {detail.sources.map(s => (
                <li key={s.id} className="flex items-start gap-3 flex-wrap px-4 py-3" style={C.row}>
                  <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                    <p className="text-sm font-semibold text-white break-words">{s.title}</p>
                    <p className="text-xs mt-1" style={C.muted}>{[s.publisher ?? '', s.readOn !== '' ? W.readOn(s.readOn) : ''].filter(Boolean).join(' · ')}</p>
                    {s.address && <a href={s.address} target="_blank" rel="noopener noreferrer" className="text-xs break-all underline" style={C.gold}>{s.address}</a>}
                    {s.note && <p className="text-xs mt-1 text-white break-words">{s.note}</p>}
                  </div>
                  <button type="button" className={BUTTON} style={C.idle} disabled={locked || detail.frozen} onClick={() => void onRemoveSource(s.id)}>{W.removeSource}</button>
                </li>
              ))}
            </ul>
          )}
          {detail.frozen && !live && detail.sources.length > 0 && <p className={`${NOTE} mb-4`} style={C.warning}>{W.sourcesFrozenNote}</p>}

          {!detail.unusable && <>
          <h3 className={`${HEADING} mb-1`}>{W.findTitle}</h3>
          <p className={HELP} style={C.muted}>{W.findHelp(detail.estimates.research)}</p>
          {field('cp-named', W.namedLabel, W.namedHelp,
            <textarea id="cp-named" aria-describedby="cp-named-help" className={FIELD} style={C.input} rows={3} value={named} onChange={e => setNamed(e.target.value)} />)}
          <button type="button" className={`${BUTTON} mt-3`} style={C.active} disabled={locked || blocked} onClick={e => orAskPaid(() => void onFind(), e.currentTarget)}>
            <Sparkles size={14} />{W.findButton}
          </button>
          <div aria-live="polite">
            {busy === 'finding' && <p className="text-xs mt-2 text-white">{W.finding}</p>}
          </div>
          <div className="mt-4 px-4 py-3" style={C.row}>
            <h4 className={`${HEADING} mb-1`}>{W.outsideTitle}</h4>
            <p className={HELP} style={C.muted}>{W.outsideFindHelp}</p>
            <button type="button" className={BUTTON} style={C.idle} disabled={locked || blocked} onClick={() => void onShowFindPrompt()}>{W.showFindPrompt}</button>
            {findOutside && (
              <div className="mt-3 flex flex-col gap-3">
                {field('cp-find-prompt', W.promptLabel, '',
                  <textarea id="cp-find-prompt" readOnly className={`${FIELD} font-mono`} style={C.input} rows={6} value={findOutside.prompt} />)}
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" className={BUTTON} style={C.idle} onClick={() => void copy(findOutside.prompt)}>{W.copyPrompt}</button>
                  <span aria-live="polite" className="text-xs" style={C.muted}>{copied === 'yes' ? W.promptCopied : copied === 'no' ? W.promptNotCopied : ''}</span>
                </div>
                {field('cp-find-answer', W.answerLabel, '',
                  <textarea id="cp-find-answer" className={`${FIELD} font-mono`} style={C.input} rows={6} value={findOutside.answer} onChange={e => setFindOutside({ ...findOutside, answer: e.target.value })} />)}
                <div>
                  <button type="button" className={BUTTON} style={C.active} disabled={locked || findOutside.answer.trim() === ''} onClick={e => orAskPaid(() => void onReadFindAnswer(), e.currentTarget)}>{W.readAnswer}</button>
                </div>
              </div>
            )}
          </div>
          {proposals !== null && (
            <div className="mt-4">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-1">
                <h3 className={HEADING}>{W.proposalsTitle}</h3>
                <button type="button" className={BUTTON} style={C.idle} disabled={locked} onClick={e => orAskPaid(() => setProposals(null), e.currentTarget)}>{W.proposalsDismiss}</button>
              </div>
              {questionAt('proposals') && <div className="mb-2">{questionAt('proposals')}</div>}
              {proposals.length === 0
                ? <p className="text-xs" style={C.muted}>{W.proposalsEmpty}</p>
                : (
                  <>
                    <p className={`${NOTE} mb-3`} style={C.warning}>{W.proposalsCheck}</p>
                    <ul className="flex flex-col gap-2">
                      {proposals.map(p => (
                        <li key={p.address} className="flex items-start gap-3 flex-wrap px-4 py-3" style={C.row}>
                          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                            <p className="text-sm font-semibold text-white break-words">{p.title}</p>
                            <p className="text-xs mt-1" style={C.muted}>{p.publisher}</p>
                            <a href={p.address} target="_blank" rel="noopener noreferrer" className="text-xs break-all underline" style={C.gold}>{p.address}</a>
                            <p className="text-xs mt-1 text-white break-words">{p.note}</p>
                          </div>
                          <button type="button" className={BUTTON} style={C.idle} disabled={locked} onClick={() => void onKeepProposal(p)}>{W.keepSource}</button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
            </div>
          )}

          <h3 className={`${HEADING} mt-6 mb-3`}>{W.addTitle}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
            {field('cp-s-title', W.sourceTitleLabel, '',
              <input id="cp-s-title" className={FIELD} style={C.input} maxLength={500} value={source.title} onChange={e => setSource(s => ({ ...s, title: e.target.value }))} />)}
            {field('cp-s-publisher', W.sourcePublisherLabel, '',
              <input id="cp-s-publisher" className={FIELD} style={C.input} maxLength={300} value={source.publisher} onChange={e => setSource(s => ({ ...s, publisher: e.target.value }))} />)}
            <div className="md:col-span-2">
              {field('cp-s-address', W.sourceAddressLabel, W.sourceAddressHelp,
                <input id="cp-s-address" aria-describedby="cp-s-address-help" type="url" className={FIELD} style={C.input} maxLength={2000} value={source.address} onChange={e => setSource(s => ({ ...s, address: e.target.value }))} />)}
            </div>
            <div className="md:col-span-2">
              {field('cp-s-note', W.sourceNoteLabel, W.sourceNoteHelp,
                <textarea id="cp-s-note" aria-describedby="cp-s-note-help" className={FIELD} style={C.input} rows={3} maxLength={4000} value={source.note} onChange={e => setSource(s => ({ ...s, note: e.target.value }))} />)}
            </div>
          </div>
          <button type="button" className={BUTTON} style={C.idle}
            disabled={locked || source.title.trim() === '' || source.publisher.trim() === '' || source.note.trim() === ''} onClick={() => void onAddSource()}>{W.addSource}</button>
          </>}
        </div>
      )}

      {detail && !detail.unusable && (
        <div className={CARD} style={C.card}>
          <h2 className={`${HEADING} mb-1`}>{W.stage3Title}</h2>
          <p className={HELP} style={C.muted}>{W.designHelp(detail.estimates.design, detail.estimates.designMost)}</p>
          {detail.making && busy !== 'designing' && (
            <p className={`${NOTE} mb-3`} style={C.warning}>{detail.making.total !== null ? W.designWaiting(detail.making.done, detail.making.total) : W.designWaitingFrame}</p>
          )}
          {detail.making?.costMissing && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.costMissing}</p>}
          {detail.stale && !detail.making && busy !== 'designing' && <p className={`${NOTE} mb-3`} style={C.warning}>{W.designStale}</p>}
          <div className="flex items-center gap-2 flex-wrap">
            {detail.making && (
              <button type="button" className={BUTTON} style={C.active} disabled={locked || blocked} onClick={() => void onDesign(true)}>
                <Sparkles size={14} />{W.continueDesign}
              </button>
            )}
            <button type="button" className={BUTTON} style={detail.making ? C.idle : C.active} disabled={locked || blocked || detail.frozen} onClick={e => { if (detail.making) askAct(() => void onDesign(false), e.currentTarget, { text: W.replaceHelp, go: W.replaceConfirm, stay: W.keepIt, danger: true, after: 'cp-status' }, 'replace'); else void onDesign(false) }}>
              <Sparkles size={14} />{detail.design || detail.making ? W.makeNewDesign : W.makeDesign}
            </button>
            {detail.making && busy !== 'designing' && (
              <button type="button" className={BUTTON} style={C.idle} disabled={locked} onClick={e => askAct(() => void onCancelDesign(), e.currentTarget, { text: W.cancelDesignAsk, go: W.cancelDesign, stay: W.keepIt, danger: true, after: 'cp-status' }, 'replace')}>{W.cancelDesign}</button>
            )}
            {busy === 'designing' && progress && (
              <button type="button" className={BUTTON} style={C.idle} onClick={() => { pause.current = true }}>{W.pauseDesign}</button>
            )}
          </div>
          {detail.frozen && !live && <p className={`${NOTE} mt-2`} style={C.warning}>{W.newDesignFrozenNote}</p>}
          {questionAt('replace') && <div className="mt-3">{questionAt('replace')}</div>}
          <div className="mt-4 px-4 py-3" style={C.row}>
            <h4 className={`${HEADING} mb-1`}>{W.outsideTitle}</h4>
            <p className={HELP} style={C.muted}>{W.outsideDesignHelp}</p>
            <button type="button" className={BUTTON} style={C.idle} disabled={locked || blocked} onClick={() => void onShowStepPrompt()}>{W.showStepPrompt}</button>
            {outside && (
              <div className="mt-3 flex flex-col gap-3">
                {detail.making && <p className={NOTE} style={C.warning}>{W.stepDue(detail.making.done + 1, detail.making.total)}</p>}
                {field('cp-step-prompt', W.promptLabel, '',
                  <textarea id="cp-step-prompt" readOnly className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.prompt} />)}
                <div className="flex items-center gap-2 flex-wrap">
                  <button type="button" className={BUTTON} style={C.idle} onClick={() => void copy(outside.prompt)}>{W.copyPrompt}</button>
                  <span aria-live="polite" className="text-xs" style={C.muted}>{copied === 'yes' ? W.promptCopied : copied === 'no' ? W.promptNotCopied : ''}</span>
                </div>
                {field('cp-step-answer', W.answerLabel, '',
                  <textarea id="cp-step-answer" className={`${FIELD} font-mono`} style={C.input} rows={8} value={outside.answer} onChange={e => setOutside({ ...outside, answer: e.target.value })} />)}
                <div>
                  <button type="button" className={BUTTON} style={C.active} disabled={locked || outside.answer.trim() === ''} onClick={() => void onCheckAnswer()}>{W.checkAnswer}</button>
                </div>
              </div>
            )}
          </div>
          <div aria-live="polite">
            {busy === 'designing' && progress && <p className="text-xs mt-3 text-white">{workingLine(progress.done, progress.total)}</p>}
            {problems.length > 0 && (
              <div className="rounded-xl p-3 mt-3" style={busy === 'designing' ? C.warning : C.danger}>
                <p className="text-inherit text-xs font-bold mb-1">{busy === 'designing' ? W.retryNote : W.problemsTitle}</p>
                <ul className="list-disc pl-5">
                  {problems.map((p, i) => <li key={i} className="text-xs break-words">{p}</li>)}
                </ul>
              </div>
            )}
          </div>
          {warnings.length > 0 && (
            <div className="rounded-xl p-3 mt-3" style={C.warning}>
              <p className="text-inherit text-xs font-bold mb-1">{W.warningsTitle}</p>
              <p className="text-inherit text-xs mb-1">{W.warningsHelp}</p>
              <ul className="list-disc pl-5">
                {warnings.map((n, i) => <li key={i} className="text-xs break-words">{n.message}</li>)}
              </ul>
            </div>
          )}

          {!detail.design && <p className="text-xs mt-4" style={C.muted}>{W.noDesign}</p>}
          {detail.design && (
            <div className="mt-6">
              <h3 className={`${HEADING} mb-1`}>{W.designHeading(detail.design.version, stateName(detail.design.state))}</h3>
              {view && <p className="text-xs mb-4" style={C.muted}>{W.designCounts(view.chapters.length, view.lessonCount)}</p>}
              {view && (
                <div className="flex flex-col gap-4">
                  <div>
                    <h4 className={`${HEADING} mb-1`}>{W.designAudience}</h4>
                    <p className="text-xs text-white break-words">{view.audience}</p>
                  </div>
                  <div>
                    <h4 className={`${HEADING} mb-1`}>{W.designPrerequisites}</h4>
                    {view.prerequisites.length === 0
                      ? <p className="text-xs" style={C.muted}>{W.designNone}</p>
                      : <ul className="list-disc pl-5">{view.prerequisites.map((p, i) => <li key={i} className="text-xs text-white break-words">{p}</li>)}</ul>}
                  </div>
                  <div>
                    <h4 className={`${HEADING} mb-1`}>{W.designOutcomes}</h4>
                    <ul className="flex flex-col gap-1">
                      {view.outcomes.map((o, i) => <li key={o.id} className="text-xs text-white break-words"><span className="font-mono mr-2" style={C.gold}>{W.aimNumber(i + 1)}</span>{o.text}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h4 className={`${HEADING} mb-1`}>{W.designCase}</h4>
                    <p className="text-xs font-semibold text-white break-words">{view.caseName}</p>
                    <p className="text-xs text-white break-words">{view.caseAbout}</p>
                    <ul className="mt-1">
                      {view.figures.map((f, i) => <li key={i} className="text-xs break-words" style={C.muted}>{f.label}{': '}{f.value}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h4 className={`${HEADING} mb-2`}>{W.designChapters}</h4>
                    <div className="flex flex-col gap-3">
                      {view.chapters.map(chapter => (
                        <div key={chapter.id} className="px-4 py-3" style={C.row}>
                          <p className="text-sm font-semibold text-white break-words"><span className="font-mono mr-2" style={C.gold}>{W.chapterNumber(numberOf(chapter.id))}</span>{chapter.title}</p>
                          <p className="text-xs mb-2 break-words" style={C.muted}>{chapter.aim}</p>
                          <ul className="flex flex-col gap-2">
                            {chapter.lessons.map(lesson => (
                              <li key={lesson.id}>
                                <p className="text-xs font-semibold text-white break-words"><span className="font-mono mr-2" style={C.gold}>{numberOf(lesson.id)}</span>{lesson.title}</p>
                                <p className="text-xs text-white break-words">{lesson.aim}</p>
                                {lesson.lines.map((line, i) => <p key={i} className="text-xs break-words" style={C.muted}>{line}</p>)}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className={`${HEADING} mb-1`}>{W.designAssessment}</h4>
                    <ul className="flex flex-col gap-1">
                      {view.assessment.map(a => <li key={a.id} className="text-xs text-white break-words"><span className="font-mono mr-2" style={C.gold}>{numberOf(a.id)}</span>{a.line}</li>)}
                    </ul>
                  </div>
                  <div>
                    <h4 className={`${HEADING} mb-1`}>{W.designCompletion}</h4>
                    <p className="text-xs text-white break-words">{view.completion}</p>
                  </div>
                  <div>
                    <h4 className={`${HEADING} mb-1`}>{W.designMedia}</h4>
                    <p className="text-xs text-white break-words">{view.media}</p>
                  </div>
                </div>
              )}

              {detail.design.state === 'draft' && (
                <div className="mt-6">
                  <p className={HELP} style={C.muted}>{W.approveHelp}</p>
                  <button type="button" className={BUTTON} style={C.active} disabled={locked} onClick={e => askAct(() => void onApprove(), e.currentTarget, { text: W.approveAsk, go: W.approveConfirm, stay: W.keepIt, after: 'cp-status' }, 'approve')}>{W.approveDesign}</button>
                  {questionAt('approve') && <div className="mt-3">{questionAt('approve')}</div>}
                </div>
              )}

              {detail.versions.length > 1 && (
                <div className="mt-6">
                  <h4 className={`${HEADING} mb-1`}>{W.versionsTitle}</h4>
                  <ul>
                    {detail.versions.map(v => <li key={v.version} className="text-xs" style={C.muted}>{W.versionLine(v.version, stateName(v.state), v.createdAt)}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      </div>

      {detail && stages && (
        <div hidden={part !== 'lessons'}>
          <LessonsStage live={live} apiBase={apiBase} courseId={detail.id} approved={approved} locked={waiting || blocked} keepLocked={waiting || unsaved} tick={correctedTick} onHeld={setLessonsHeld} onChanged={() => { void loadDetail(detail.id); setLessonsTick(t => t + 1) }} askAct={askAct} forget={forget} questionAt={questionAt} />
        </div>
      )}

      {detail && stages && (
        <div hidden={part !== 'items'}>
          <AssessmentsStage live={live} apiBase={apiBase} courseId={detail.id} approved={approved} locked={waiting || blocked} keepLocked={waiting || unsaved} tick={lessonsTick + correctedTick} onHeld={setAssessmentsHeld} onChanged={() => { void loadDetail(detail.id); setItemsTick(t => t + 1) }} askAct={askAct} forget={forget} questionAt={questionAt} />
        </div>
      )}

      {detail && stages && approved && (
        <div hidden={part !== 'files'}>
          <FilesStage apiBase={apiBase} courseId={detail.id} lessons={detail.frozen && view ? view.chapters.flatMap(c => c.lessons.map(l => ({ key: l.id, title: l.title }))) : NO_LESSONS} locked={waiting} onHeld={setFilesHeld} askAct={askAct} questionAt={questionAt} />
        </div>
      )}

      {detail && stages && (
        <div hidden={part !== 'checks'}>
          <QualityStage apiBase={apiBase} courseId={detail.id} approved={approved} locked={waiting || blocked} keepLocked={waiting || unsaved} tick={lessonsTick + itemsTick} onHeld={setQualityHeld} onCorrected={() => setCorrectedTick(t => t + 1)} onChanged={() => { void loadDetail(detail.id) }} onView={onView} askAct={askAct} forget={forget} questionAt={questionAt} />
        </div>
      )}
    </div>
  )
}
