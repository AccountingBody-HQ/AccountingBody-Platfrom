'use client'

// The Content Studio screen (D373 E2, E3): the plan of what to make next, the
// practice-question maker, the notes and guides maker (NotesMaker.tsx) with the upgrade of an old note (UpgradeMaker.tsx), the question explainer (ExplainMaker.tsx), the video script maker (VideoTab.tsx) and social posting (SocialPoster.tsx, D414). All text comes from WORDING; every content text is
// shown as plain React text. State lives in memory only: a reload starts again, on the tab the address names
// (`?tool=`, the hub, D1048). The tool row at the top is StudioTools.tsx; it asks before a link leaves unsaved work.
import { useCallback, useEffect, useRef, useState } from 'react'
import { droppedLine, droppedNow, holdsWork, isRunning, isStale, madeHere, type Ask, type AskWords, type Dropped } from './leave'
import { useAsk } from './useAsk'
import { ClipboardCopy, Sparkles, Check, CheckCircle2, AlertTriangle, Search } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { useSubjectsList } from '@/components/subjects/use-subjects-list'
import { WORDING } from '@/lib/content-studio/wording'
import {
  bodies,
  canCheck,
  canMake,
  canPublish,
  cardLines,
  choicesOf,
  clearOnChange,
  copyText,
  failure, publishFailure,
  afterFailedCheck, generateFailure,
  foundLine,
  jsonPost,
  londonToday,
  isDay,
  isNoteId,
  levelChoices,
  planSearchUrl,
  planUrl,
  publishedOf,
  type Answer,
  type CheckResult,
  type Choices,
  type Count,
  type LevelId,
  type NoteInfo,
  type PlanRow,
  type PlanSearch,
  type PlanView,
} from './view'
import { MatchList, useContentSearch } from './ContentSearch'
import Say, { Heard } from './Say'
import { NotRead, usePrompt } from './usePrompt'
import ExplainMaker from './ExplainMaker'
import SocialPoster from './SocialPoster'
import NotesMaker from './NotesMaker'
import UpgradeMaker from './UpgradeMaker'
import ShelfDesk from './ShelfDesk'
import WaitingSteps from './WaitingSteps'
import VideoTab from './VideoTab'
import StudioTools, { Mark } from './StudioTools'
import { markOf, tabMarks, toolLabel, type StudioTab } from './tools'
import { useKept } from './kept'
import KeptLine from './KeptLine'
import { BUTTON, C, CARD, FIELD, FOCUS, HEADING, HELP, NOTE } from './styles'

type Busy = null | 'finding' | 'checking' | 'generating' | 'review' | 'publishing'

export default function ContentStudio({ apiBase, publishUrl, socialUrl, subjectsUrl, toolsBase, initialTab }: { apiBase: string; publishUrl: string; socialUrl: string; subjectsUrl: string; toolsBase: string; initialTab?: StudioTab }) {
  const [tab, setTab] = useState<StudioTab>(initialTab ?? 'plan')
  const [notesMode, setNotesMode] = useState<'new' | 'upgrade'>('new')
  // MH3: a maker is put on the page the first time its tab is opened and then STAYS (hidden), so moving between
  // the six tabs loses nothing; each maker says whether it holds work, and the tool row asks only then.
  const [seen, setSeen] = useState<readonly string[]>(() => [initialTab ?? 'plan', 'notes:new'])
  const see = (what: string) => setSeen(s => (s.includes(what) ? s : [...s, what]))
  const openTab = (next: StudioTab) => { see(next); setTab(next) }
  const [held, setHeld] = useState<Readonly<Record<string, boolean>>>({})
  const holds = useCallback((who: string) => (value: boolean) => setHeld(h => (h[who] === value ? h : { ...h, [who]: value })), [])
  const heldNotes = useRef(holds('notes')).current, heldUpgrade = useRef(holds('upgrade')).current, heldExplain = useRef(holds('explain')).current
  const heldVideo = useRef(holds('video')).current, heldSocial = useRef(holds('social')).current
  // MH4: what a tool said while its tab was not open (an error, a finished call) is kept as "unseen" until the tab is opened.
  // ML1: kept per PART — the Notes tab's two forms each have their own key, so one form's silence cannot wipe the other's message.
  const [unseen, setUnseen] = useState<Readonly<Record<string, boolean>>>({})
  /** The part now on screen. */
  const shown = tab === 'notes' ? (notesMode === 'upgrade' ? 'upgrade' : 'notes') : tab
  const shownNow = useRef(shown)
  shownNow.current = shown
  const says = useCallback((part: string) => (value: boolean) => setUnseen(u => {
    const next = value ? (shownNow.current === part ? u[part] === true : true) : false
    return (u[part] === true) === next ? u : { ...u, [part]: next }
  }), [])
  // What the part on screen has said is seen.
  useEffect(() => { setUnseen(u => (u[shown] ? { ...u, [shown]: false } : u)) }, [shown])
  const saysMake = useRef(says('make')).current, saysNotes = useRef(says('notes')).current, saysUpgrade = useRef(says('upgrade')).current, saysExplain = useRef(says('explain')).current
  const saysVideo = useRef(says('video')).current, saysSocial = useRef(says('social')).current
  // QF-4c (D525): qualifications added in the admin Subjects list are levels too.
  const subjects = useSubjectsList(subjectsUrl)
  // The Plan tab's ETICPA shortcut: the module to open the notes tab with, and a key that starts a fresh form.
  const [notesPreset, setNotesPreset] = useState<{ module: string; key: number } | null>(null)
  const openNoteFor = (module: string) => {
    // MH3: a fresh form would throw away a note that is being made, so the preset is kept for an empty maker only.
    if (!held.notes) setNotesPreset(p => ({ module, key: (p?.key ?? 0) + 1 }))
    setNotesMode('new')
    openTab('notes')
  }

  // ── Plan ──
  const [plan, setPlan] = useState<PlanView | null>(null)
  const [planError, setPlanError] = useState(false)
  const [paging, setPaging] = useState(false)

  const loadPlan = useCallback(async () => {
    setPlanError(false)
    try {
      const res = await adminFetch(planUrl(apiBase))
      if (!res.ok) {
        if (!res.signedOut) setPlanError(true)
        return
      }
      setPlan((await res.json()) as PlanView)
    } catch {
      setPlanError(true)
    }
  }, [apiBase])

  useEffect(() => {
    void loadPlan()
  }, [loadPlan])

  const showMore = async (group: 1 | 2) => {
    if (!plan) return
    const offset = group === 1 ? plan.queue1.length : plan.queue2.length
    setPlanError(false)
    setPaging(true)
    try {
      const res = await adminFetch(planUrl(apiBase, group, offset))
      if (!res.ok) {
        if (!res.signedOut) setPlanError(true)
        return
      }
      const page = (await res.json()) as { rows: PlanRow[] }
      setPlan(p => (p ? (group === 1 ? { ...p, queue1: [...p.queue1, ...page.rows] } : { ...p, queue2: [...p.queue2, ...page.rows] }) : p))
    } catch {
      setPlanError(true)
    } finally {
      setPaging(false)
    }
  }
  // The Plan tab's search (P-1): the server searches the whole plan; "Show 10 more" pages through the results.
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState<PlanSearch | null>(null)
  const [searching, setSearching] = useState(false)

  // P-1b: an answer is used only while it is still the latest request (no newer search, no Clear).
  const searchSeq = useRef(0)
  const runSearch = async (q: string, offset: number) => {
    if (q.trim() === '') return
    const mine = ++searchSeq.current
    setPlanError(false)
    setSearching(true)
    try {
      const res = await adminFetch(planSearchUrl(apiBase, q, offset))
      if (mine !== searchSeq.current) return
      if (!res.ok) {
        if (!res.signedOut) setPlanError(true)
        return
      }
      const page = (await res.json()) as { q: string; rows: PlanRow[]; total: number }
      if (mine !== searchSeq.current) return
      setSearch(p => (offset > 0 && p ? { ...p, rows: [...p.rows, ...page.rows], total: page.total } : { q: page.q, rows: page.rows, total: page.total }))
    } catch {
      if (mine === searchSeq.current) setPlanError(true)
    } finally {
      if (mine === searchSeq.current) setSearching(false)
    }
  }

  const clearSearch = () => {
    searchSeq.current += 1
    setSearching(false)
    setSearch(null)
    setSearchText('')
  }


  // ── Make ──
  const [noteInput, setNoteInput] = useState('')
  const [note, setNote] = useState<NoteInfo | null>(null)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [level, setLevel] = useState<LevelId>('acca')
  // D397: 25 questions per topic by default; 10 and 20 stay available.
  const [count, setCount] = useState<Count>(25)
  const [validAsAt, setValidAsAt] = useState(() => londonToday(new Date()))
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [progress, setProgress] = useState<{ i: number; n: number } | null>(null)
  // The answers of the steps already made (and paid for), until the set is checked (kept.ts).
  const paid = useKept<string[]>()
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<CheckResult | null>(null)
  const [checked, setChecked] = useState<Answer | null>(null)
  const [reviewText, setReviewText] = useState<string | null>(null)
  const [reviewCopy, setReviewCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [reviewPaste, setReviewPaste] = useState('')
  // The second opinion as the AI gave it (and was paid for), until it is read.
  const [opinion, setOpinion] = useState<string | null>(null)
  const [reviewNotes, setReviewNotes] = useState<{ where: string; problem: string; suggestion: string }[] | null>(null)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [published, setPublished] = useState<string[] | null>(null)
  const [dropped, setDropped] = useState<Dropped>(null)
  // ML1: the choices the result on the page was made for.
  const [madeFor, setMadeFor] = useState('')

  const clear = () => {
    const c = clearOnChange()
    setAnswer(c.answer)
    setResult(c.result)
    setChecked(c.checked)
    setReviewNotes(c.reviewNotes)
    setReviewPaste(c.reviewPaste)
    setMessage(c.message)
    setPublished(c.published)
    setReviewText(null)
    setReviewError(null)
    setOpinion(null)
    setCopyState('idle')
    setReviewCopy('idle')
    setDropped(null)
  }
  /** MH4: a change of a CHOICE (level, count, date) keeps the text in the paste box (it is the owner's own); only what was made from the old choices goes, and one line says so. */
  const choiceChanged = () => {
    // ML1: a result the AI made here was paid for and is in no box: it STAYS on the page (see `stale`); only the prompt is made again.
    if (madeHere(checked)) { setMessage(null); setCopyState('idle'); return }
    // ML1: the second-opinion paste is the owner's own text too: it stays.
    const keptReview = reviewPaste
    const keptOpinion = opinion
    const kept = answer
    const line = droppedLine(result !== null || checked !== null, kept, dropped)
    clear()
    setAnswer(kept)
    setReviewPaste(keptReview)
    setOpinion(keptOpinion)
    setDropped(line)
  }

  const choices = note ? choicesOf(note, level, count, validAsAt) : null
  const choiceNow = choices ? JSON.stringify(choices) : ''
  const makeOpen = canMake(note)
  const dateOpen = note !== null && note.needsValidAsAt && !isDay(validAsAt)
  const { prompt, error: promptError, again } = usePrompt<{ text: string; estimate: string; steps: number; basis: string }, Choices>(apiBase, makeOpen && !dateOpen ? choiceNow : '', bodies.prompt)
  /** The kept steps belong to these choices AND to this text of the note. */
  const nowKey = `${choiceNow}|${prompt?.basis ?? ''}`
  // MW7, MW9: a WHOLE set made from an EARLIER text of the note, still without its check, is found too: the next press costs nothing and shows it. The check then refuses to publish it (it was made from another prompt), and the page says so before the press and after it.
  const keptKey = prompt && paid.of(nowKey) === undefined ? paid.keyOf((key, steps) => key.startsWith(`${choiceNow}|`) && steps.length === prompt.steps) ?? nowKey : nowKey
  const keptSteps = paid.of(keptKey)?.length ?? 0
  const earlierText = prompt !== null && keptKey !== nowKey
  const state = { note, busy: busy !== null, answer, result, checked }
  const running = isRunning(busy)
  const stale = isStale(checked, madeFor, choiceNow)

  const find = async (id: string) => {
    clear()
    setNote(null)
    setNoteError(null)
    setBusy('finding')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(bodies.find(id)))
      if (!res.ok) {
        if (!res.signedOut) setNoteError(await failure(res))
        return
      }
      const found = ((await res.json()) as { note: NoteInfo }).note
      setNote(found)
      setLevel(found.defaultLevel)
    } catch {
      setNoteError(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }
  // P-2 (D434): an ID goes straight to Find; an address or title words are searched first.
  const finder = useContentSearch(apiBase, 'notes')
  const findOrSearch = async (what: string) => {
    finder.clear()
    if (isNoteId(what)) return find(what)
    clear()
    setNote(null)
    setNoteError(null)
    const one = await finder.search(what)
    if (one) {
      setNoteInput(one.contentId)
      await find(one.contentId)
    }
  }



  const onCopyPrompt = async () => {
    if (!prompt) return
    setCopyState((await copyText(prompt.text)) ? 'copied' : 'failed')
  }

  const runCheck = async (body: unknown, from: Answer) => {
    const res = await adminFetch(`${apiBase}/check`, jsonPost(body))
    if (!res.ok) {
      const next = afterFailedCheck(res, from.door)
      if (next === 'drop') paid.drop(keptKey)
      if (!res.signedOut) setMessage(next === 'keep' ? WORDING.checkNotMade : await failure(res))
      return
    }
    setResult((await res.json()) as CheckResult)
    if (from.door === 'generate') paid.drop(keptKey)
    setChecked(from)
    setDropped(null)
    setMadeFor(choiceNow)
    setOpinion(null)
    setReviewNotes(null)
    setReviewText(null)
    setPublished(null)
  }

  const onCheckPasted = async () => {
    if (!choices) return
    setMessage(null)
    if (answer.trim() === '') {
      setMessage(WORDING.pasteFirst)
      return
    }
    setBusy('checking')
    try {
      await runCheck(bodies.checkCopy(choices, answer), { door: 'copy', answer })
    } catch {
      setMessage(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }

  const onGenerate = async () => {
    if (!choices || !prompt) return
    setMessage(null)
    setResult(null)
    setChecked(null)
    setDropped(null)
    setOpinion(null)
    setBusy('generating')
    // Only what is missing is asked for: the steps already made from these same choices and this same text are not paid for twice.
    const got: string[] = [...(paid.of(keptKey) ?? [])]
    try {
      for (let step = got.length; step < prompt.steps; step++) {
        setProgress({ i: step + 1, n: prompt.steps })
        const res = await adminFetch(`${apiBase}/generate`, jsonPost(bodies.generateStep(choices, step, got, prompt.basis)))
        if (!res.ok) {
          // The note changed: nothing was asked, and steps written from its old text fit no longer.
          if (res.status === 409) paid.drop(keptKey)
          if (!res.signedOut) setMessage(await generateFailure(res))
          return
        }
        got.push(((await res.json()) as { raw: string }).raw)
        // Kept at once, whatever comes next: a failure, a sign-out, another choice.
        paid.put(keptKey, [...got])
      }
      setProgress(null)
      setBusy('checking')
      await runCheck(bodies.checkGenerate(choices, got, keptKey.slice(choiceNow.length + 1)), { door: 'generate', parts: got })
    } catch {
      setMessage(got.length < prompt.steps ? WORDING.aiFailed : WORDING.checkNotMade)
    } finally {
      setProgress(null)
      setBusy(null)
    }
  }

  // ── Second opinion (notes only, never applied) ──
  const onReviewCopy = async () => {
    if (!choices || !checked) return
    setReviewError(null)
    setBusy('review')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(bodies.reviewPrompt(choices, checked)))
      if (!res.ok) {
        if (!res.signedOut) setReviewError(await failure(res))
        return
      }
      const text = ((await res.json()) as { text: string }).text
      setReviewText(text)
      setReviewCopy((await copyText(text)) ? 'copied' : 'failed')
    } catch {
      setReviewError(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }

  /** `made`: the opinion was made here. It is let go once it was read, or when the server refuses that very text. */
  const readNotes = async (raw: string, made = false) => {
    const res = await adminFetch(`${apiBase}/check`, jsonPost(bodies.reviewCheck(raw)))
    // Read whole before it is let go: a reply that breaks off leaves the opinion where it is.
    const body = res.ok ? (await res.json()) as { ok: boolean; notes?: { where: string; problem: string; suggestion: string }[]; error?: string } : null
    if (made && (body !== null || afterFailedCheck(res, 'generate') === 'drop')) setOpinion(null)
    if (body === null) {
      if (!res.signedOut) setReviewError(made && afterFailedCheck(res, 'generate') === 'keep' ? WORDING.opinionNotRead : await failure(res))
      return
    }
    if (body.ok && body.notes) setReviewNotes(body.notes)
    else setReviewError(body.error ?? WORDING.somethingWrong)
  }

  const onReviewGenerate = async () => {
    if (!choices || !checked) return
    setReviewError(null)
    setBusy('review')
    let raw = opinion
    try {
      if (raw === null) {
        const res = await adminFetch(`${apiBase}/generate`, jsonPost(bodies.reviewGenerate(choices, checked)))
        if (!res.ok) {
          if (!res.signedOut) setReviewError(await generateFailure(res))
          return
        }
        raw = ((await res.json()) as { raw: string }).raw
        setOpinion(raw)
      }
      await readNotes(raw, true)
    } catch {
      setReviewError(raw === null ? WORDING.aiFailed : WORDING.opinionNotRead)
    } finally {
      setBusy(null)
    }
  }

  const onReviewPasted = async () => {
    setReviewError(null)
    if (reviewPaste.trim() === '') {
      setReviewError(WORDING.pasteFirst)
      return
    }
    setBusy('review')
    try {
      await readNotes(reviewPaste)
    } catch {
      setReviewError(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }

  // ── Publish ──
  const onPublish = async () => {
    if (stale || !result?.publish || !canPublish(state)) return
    setMessage(null)
    setBusy('publishing')
    try {
      const res = await adminFetch(publishUrl, jsonPost(bodies.publish(result.publish)))
      if (!res.ok) {
        if (!res.signedOut) setMessage(await publishFailure(res))
        return
      }
      const done = publishedOf(await res.json())
      if (!done) {
        setMessage(WORDING.publishUnsure)
        return
      }
      setPublished([WORDING.published(done.contentId, done.questionCount, note?.home ?? ''), ...(done.linkWarning ? [done.linkWarning] : [])])
      setAnswer('')
      setResult(null)
      setChecked(null)
      setOpinion(null)
      // The note has its set now: another one could not be published, and its questions would be paid for in vain (PA5).
      setNote(null)
      setNoteInput('')
      void loadPlan()
      if (search) void runSearch(search.q, 0)
    } catch {
      setMessage(WORDING.publishUnsure)
    } finally {
      setBusy(null)
    }
  }

  // MH4: ONE question at a time for the whole Studio. The tool row's link asks about everything; a press inside a
  // tool asks about that tool's own work only (`askPart`), and is forgotten when that work is saved or emptied.
  const makeHeld = holdsWork({ answer, checked: checked !== null, running: isRunning(busy) })
  const partHeld = paid.any || opinion !== null
  const unsaved = makeHeld || partHeld || Object.values(held).some(Boolean)
  const { askLeave, askPart, askAct, question } = useAsk(unsaved, part => (part === 'make' ? makeHeld : held[part] === true))
  const makeSays = message !== null || promptError !== null || noteError !== null || published !== null
  useEffect(() => { saysMake(makeSays) }, [makeSays, saysMake])
  const marks = tabMarks(tab, { make: makeHeld || partHeld, notes: held.notes === true || held.upgrade === true, explain: held.explain, video: held.video, social: held.social }, { ...unseen, notes: unseen.notes === true || unseen.upgrade === true })
  /** ML1: a question asked by ONE tool names that tool (the question stands above all six tabs). */
  const partWords = (part: string): AskWords => ({ text: WORDING.replacePart(toolLabel(part === 'upgrade' ? 'notes' : (part as StudioTab))), go: WORDING.replaceGo })
  const askOf = (part: string): Ask => (run, from, words) => askPart(part, run, from, words ?? partWords(part))
  /** MW9: what goes with this press when an unread opinion is held: the opinion alone, or the set the AI made here too. */
  const opinionWords = (): AskWords => ({ text: madeHere(checked) ? WORDING.replaceMadeOpinion : WORDING.replaceOpinion, go: WORDING.replaceMadeGo })
  const orAskMake = (run: () => void, from?: HTMLElement | null) => { if (opinion !== null && from) askAct(run, from, answer.trim() === '' ? opinionWords() : { text: `${partWords('make').text} ${WORDING.opinionGoesToo}`, go: WORDING.replaceGo }); else if (makeHeld) askOf('make')(run, from); else run() }
  /** ML1: a press that would throw away a result the AI made here asks first. */
  const orAskMade = (run: () => void, from: HTMLElement) => { if (opinion !== null) askAct(run, from, opinionWords()); else if (madeHere(checked)) askOf('make')(run, from, { text: WORDING.replaceMade, go: WORDING.replaceMadeGo }); else run() }
  /** MW7: an unread second opinion goes with the set it speaks of; the press that ends the set asks first. */
  const orAskOpinion = (run: () => void, from: HTMLElement) => { if (opinion !== null) askAct(run, from, { text: WORDING.replaceOpinion, go: WORDING.replaceMadeGo }); else run() }

  const startFromPlan = (row: PlanRow, from: HTMLElement) => orAskMake(() => {
    setTab('make')
    finder.clear()
    setNoteInput(row.contentId)
    void find(row.contentId)
  }, from)

  // ── Rendering ──
  const planRows = (rows: PlanRow[]) => (
    <ul className="flex flex-col gap-2 mb-3">
      {rows.map(row => (
        <li key={row.contentId} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <p className="text-sm font-semibold text-white break-words">{row.title}</p>
            <div className="flex items-center gap-2 flex-wrap mt-1">
              {row.subjectTitle && <span className="text-xs px-2 py-0.5" style={C.pill}>{row.subjectTitle}</span>}
              <span className="text-xs font-mono" style={C.muted}>{row.contentId}</span>
            </div>
          </div>
          <button type="button" className={BUTTON} style={C.idle} onClick={e => startFromPlan(row, e.currentTarget)}>
            {WORDING.makeQuestions}
          </button>
        </li>
      ))}
    </ul>
  )

  /** A list's heading with "Showing x of y" on the right. */
  const listHeading = (title: string, shown: number, total: number) => (
    <div className="flex items-baseline justify-between gap-3 flex-wrap mb-3">
      <h3 className={HEADING}>{title}</h3>
      {total > 0 && <span className="text-xs" style={C.muted}>{WORDING.showingOf(shown, total)}</span>}
    </div>
  )

  const lines = result ? cardLines(result.card) : null

  return (
    <div className="p-4 sm:p-8 max-w-5xl">
      <StudioTools base={toolsBase} current={tab} onTab={openTab} unsaved={unsaved} ask={askLeave} marks={marks} />
      {question}

      {tab === 'plan' && (
        <div className={CARD} style={C.card}>
          <h2 className={`${HEADING} mb-4`}>{WORDING.planTitle}</h2>
          <NotRead error={planError ? WORDING.planFailed : null} again={() => { if (search) void runSearch(search.q, 0); else void loadPlan() }} className="mb-4" />
          <form
            className="mb-6"
            role="search"
            onSubmit={e => {
              e.preventDefault()
              void runSearch(searchText, 0)
            }}
          >
            <h3 className={`${HEADING} mb-1`}><label htmlFor="plan-search">{WORDING.planSearchLabel}</label></h3>
            <p className={HELP} style={C.muted}>{WORDING.planSearchHelp}</p>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                id="plan-search"
                type="search"
                className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`}
                style={C.input}
                placeholder={WORDING.planSearchPlaceholder}
                maxLength={100}
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
              />
              <button type="submit" className={BUTTON} style={C.active} disabled={searching || searchText.trim() === ''}>
                <Search size={14} />
                {WORDING.planSearchButton}
              </button>
              {search && (
                <button type="button" className={BUTTON} style={C.idle} onClick={clearSearch}>{WORDING.planSearchClear}</button>
              )}
            </div>
          </form>
          {search && (
            <>
              {listHeading(WORDING.planResultsTitle(search.q, search.total), search.rows.length, search.total)}
              {search.total === 0 && <p className="text-xs mb-3" style={C.muted}>{WORDING.planNoResults}</p>}
              {planRows(search.rows)}
              {search.rows.length < search.total && (
                <button type="button" className={`${BUTTON} mb-6`} style={C.idle} disabled={searching} onClick={() => void runSearch(search.q, search.rows.length)}>{WORDING.showMore}</button>
              )}
            </>
          )}
          {plan && !search && (
            <>
              <ShelfDesk apiBase={apiBase} publishUrl={publishUrl} onPublished={() => void loadPlan()} />
              <WaitingSteps waiting={plan.waiting} />
              <h3 className={`${HEADING} mb-1`}>{WORDING.emptySubjectsTitle}</h3>
              <p className={HELP} style={C.muted}>{WORDING.emptySubjectsHelp}</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mb-6">
                {plan.subjects.map(s => (
                  <li key={s.slug} className="px-4 py-3" style={C.row}>
                    <p className="text-sm font-semibold text-white">{s.title}</p>
                    <p className="text-xs mt-1" style={C.gold}>{WORDING.subjectQuestions(s.poolSize)}</p>
                    <p className="text-xs" style={C.muted}>{WORDING.subjectNotes(s.notesWithoutSet)}</p>
                  </li>
                ))}
              </ul>
              {plan.queue1Total > 0 && listHeading(WORDING.queue1Title(plan.queue1Total), plan.queue1.length, plan.queue1Total)}
              {planRows(plan.queue1)}
              {plan.queue1.length < plan.queue1Total && (
                <button type="button" className={`${BUTTON} mb-6`} style={C.idle} disabled={paging} onClick={() => void showMore(1)}>{WORDING.showMore}</button>
              )}
              <div className="mt-6">{listHeading(WORDING.otherTitle(plan.queue2Total), plan.queue2.length, plan.queue2Total)}</div>
              {planRows(plan.queue2)}
              {plan.queue2.length < plan.queue2Total && (
                <button type="button" className={`${BUTTON} mb-6`} style={C.idle} disabled={paging} onClick={() => void showMore(2)}>{WORDING.showMore}</button>
              )}
              {plan.eticpaMissing.length > 0 && (
                <>
                  <h3 className={`${HEADING} mb-1 mt-6`}>{WORDING.eticpaGapsTitle}</h3>
                  <p className={HELP} style={C.muted}>{WORDING.eticpaGapsHelp}</p>
                  <ul className="flex flex-col gap-2">
                    {plan.eticpaMissing.map(m => (
                      <li key={`${m.level}/${m.module}`} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
                        {m.level === 'level-3' ? (
                          <span className="text-xs" style={C.muted}>{WORDING.eticpaCpaWaits}</span>
                        ) : (
                          <>
                            <span className="flex-1 min-w-0 text-sm font-semibold text-white">{WORDING.moduleOptions.find(o => o.id === `${m.level}/${m.module}`)?.label ?? m.title}</span>
                            <button type="button" className={BUTTON} style={C.idle} onClick={() => openNoteFor(`${m.level}/${m.module}`)}>{WORDING.makeNoteHere}</button>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'make' && (
        <>
          <div className={CARD} style={C.card}>
            <label htmlFor="cs-note" className={`${HEADING} block mb-1`}>{WORDING.noteBoxTitle}</label>
            <p id="cs-note-help" className={HELP} style={C.muted}>{WORDING.noteHelp}</p>
            <div className="flex items-center gap-2 mb-3 flex-wrap sm:flex-nowrap">
              <input id="cs-note" aria-describedby="cs-note-help" className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`} style={C.input} value={noteInput} maxLength={300}
                onChange={e => { finder.clear(); setNoteInput(e.target.value) }}
                onKeyDown={e => { if (e.key === 'Enter' && busy === null && !finder.searching && noteInput.trim() !== '') { e.preventDefault(); orAskMake(() => void findOrSearch(noteInput), e.currentTarget) } }} />
              <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.active} disabled={busy !== null || finder.searching || noteInput.trim() === ''} onClick={e => orAskMake(() => void findOrSearch(noteInput), e.currentTarget)}>
                {busy === 'finding' || finder.searching ? WORDING.finding : WORDING.findNote}
              </button>
              {noteInput.trim() !== '' && (
                <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={busy !== null}
                  onClick={e => orAskMake(() => { finder.clear(); setNoteInput(''); clear(); setNote(null); setNoteError(null) }, e.currentTarget)}>{WORDING.planSearchClear}</button>
              )}
            </div>
            <Say text={noteError ?? finder.message} />
            {finder.matches && (
              <MatchList matches={finder.matches} more={finder.more} disabled={busy !== null}
                onPick={(m, from) => orAskMake(() => { finder.clear(); setNoteInput(m.contentId); void find(m.contentId) }, from)} />
            )}
            {note && <p className="text-xs text-white mb-2">{foundLine(note)}</p>}
            {note && <p className="text-xs mb-2" style={C.muted}>{WORDING.setHome(note.home)}</p>}
            {note?.setMessage && <p className="rounded-xl p-3 text-xs" style={C.warning}>{note.setMessage}</p>}
          </div>

          {note && makeOpen && (
            <div className={CARD} style={C.card}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div>
                  <label htmlFor="cs-level" className={`${HEADING} block mb-1`}>{WORDING.levelLabel}</label>
                  <select id="cs-level" aria-describedby="cs-level-help" className={FIELD} style={C.input} value={level}
                    disabled={running} onChange={e => { choiceChanged(); setLevel(e.target.value as LevelId) }}>
                    {levelChoices(subjects).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                  <p id="cs-level-help" className="text-xs mt-1" style={C.muted}>{WORDING.levelHelp}</p>
                </div>
                <fieldset>
                  <legend className={`${HEADING} mb-2`}>{WORDING.countLabel}</legend>
                  <div className="flex flex-col gap-2">
                  {([10, 20, 25] as const).map(n => (
                    <label key={n} className="flex items-center gap-2 text-xs text-white">
                      <input type="radio" name="cs-count" className={FOCUS} checked={count === n} disabled={running} onChange={() => { choiceChanged(); setCount(n) }} />
                      {n === 10 ? WORDING.count10 : n === 20 ? WORDING.count20 : WORDING.count25}
                    </label>
                  ))}
                  </div>
                </fieldset>
                {note.needsValidAsAt && (
                  <div>
                    <label htmlFor="cs-date" className={`${HEADING} block mb-1`}>{WORDING.validAsAtLabel}</label>
                    <input id="cs-date" type="date" aria-describedby="cs-date-help" className={FIELD} style={C.input} value={validAsAt}
                      disabled={running} onChange={e => { choiceChanged(); setValidAsAt(e.target.value) }} />
                    <p id="cs-date-help" className="text-xs mt-1" style={C.muted}>{WORDING.validAsAtHelp}</p>
                    {dateOpen && <p className={`${NOTE} mt-1`} style={C.warning}>{WORDING.validAsAtNeeded}</p>}
                  </div>
                )}
              </div>

              <NotRead error={promptError} again={again} className="mb-4" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div className="rounded-xl p-4" style={C.idle}>
                  <button type="button" className={BUTTON} style={C.active} disabled={!prompt || busy !== null} onClick={() => void onCopyPrompt()}>
                    <ClipboardCopy size={14} />{WORDING.copyPrompt}
                  </button>
                  <p className="text-xs mt-2" style={C.muted}>{WORDING.copyHelp}</p>
                  {copyState === 'copied' && <p className="text-xs mt-2 flex items-center gap-1" style={C.successText}><Check size={12} aria-hidden="true" />{WORDING.copied}</p>}
                  {copyState === 'failed' && prompt && (
                    <>
                      <p id="cs-copy-failed" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
                      <textarea readOnly aria-labelledby="cs-copy-failed" className={`${FIELD} font-mono mt-2`} rows={6} style={C.input} value={prompt.text} />
                    </>
                  )}
                </div>
                <div className="rounded-xl p-4" style={C.idle}>
                  <button type="button" className={BUTTON} style={C.active} disabled={!prompt || busy !== null} onClick={e => orAskMade(() => void onGenerate(), e.currentTarget)}>
                    <Sparkles size={14} />{WORDING.generateHere}
                  </button>
                  {prompt && <p className="text-xs mt-2" style={C.muted}>{WORDING.generateHelp(prompt.estimate)}</p>}
                  {prompt && busy === null && keptSteps > 0 && <KeptLine text={earlierText ? WORDING.earlierSetKept : keptSteps < prompt.steps ? WORDING.stepsKept(keptSteps, prompt.steps) : WORDING.answerKept} onLetGo={() => paid.drop(keptKey)} ask={askAct} />}
                  {progress && <p className="text-xs mt-2 text-white">{WORDING.stepProgress(progress.i, progress.n)}</p>}
                </div>
              </div>

              <label htmlFor="cs-answer" className={`${HEADING} block mb-1`}>{WORDING.pasteLabel}</label>
              <textarea id="cs-answer" className={`${FIELD} font-mono mb-3`} rows={8} style={C.input} value={answer}
                onChange={e => setAnswer(e.target.value)} />
              <button type="button" className={BUTTON} style={C.active} disabled={!canCheck(state) || dateOpen} onClick={e => { if (answer.trim() === '') void onCheckPasted(); else orAskMade(() => void onCheckPasted(), e.currentTarget) }}>
                {busy === 'checking' ? WORDING.checking : WORDING.checkAnswer}
              </button>
              <Say text={message} className="mt-4" />
              {droppedNow(dropped, answer) && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{droppedNow(dropped, answer) === 'kept' ? WORDING.checkDroppedKept : WORDING.checkDropped}</p>}
              {stale && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{WORDING.resultStale}</p>}
              {result?.textMoved && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{result.publish ? WORDING.textMoved : WORDING.textMovedRefused}</p>}
            </div>
          )}

          {result && lines && (
            <div className={CARD} style={C.card}>
              <div className="flex items-center gap-2 mb-2">
                {result.card.ok ? <CheckCircle2 size={16} style={C.successText} /> : <AlertTriangle size={16} style={C.warningText} />}
                <h2 className={HEADING}>{lines.score}</h2>
              </div>
              <p className={`${NOTE} mb-4`} style={result.card.ok ? C.success : C.warning}>{lines.verdict}</p>
              <h3 className={`${HEADING} mb-1`}>{lines.problemsTitle}</h3>
              <ul className="list-disc pl-5 mb-4 text-xs text-white">{lines.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
              <h3 className={`${HEADING} mb-1`}>{lines.warningsTitle}</h3>
              <ul className="list-disc pl-5 mb-4 text-xs text-white">{lines.warnings.map((p, i) => <li key={i}>{p}</li>)}</ul>
              <h3 className={`${HEADING} mb-1`}>{WORDING.notCheckedTitle}</h3>
              <ul className="list-disc pl-5 mb-4 text-xs" style={C.muted}>{lines.notChecked.map((p, i) => <li key={i}>{p}</li>)}</ul>
              {result.publishProblem && <p className="rounded-xl p-3 mb-4 text-xs" style={C.danger}>{result.publishProblem}</p>}

              {result.preview && (
                <>
                  <h3 className={`${HEADING} mb-3`}>{WORDING.previewTitle}</h3>
                  <ol className="flex flex-col gap-4 mb-6">
                    {result.preview.map((q, i) => (
                      <li key={i} className="rounded-xl p-4" style={C.idle}>
                        <p className="text-xs font-bold mb-1" style={C.gold}>{WORDING.questionLabel(i + 1)}</p>
                        <p className="text-sm text-white mb-2 whitespace-pre-wrap">{q.questionText}</p>
                        <ul className="flex flex-col gap-1 mb-2">
                          {q.options.map((o, j) => (
                            <li key={j} className="text-xs text-white">
                              {o}{j === q.correctIndex && <span className="ml-2 font-bold" style={C.successText}>{WORDING.correctAnswer}</span>}
                            </li>
                          ))}
                        </ul>
                        <p className="text-xs whitespace-pre-wrap" style={C.muted}>{q.explanation}</p>
                      </li>
                    ))}
                  </ol>
                </>
              )}

              {result.card.ok && checked && (
                <div className="rounded-xl p-4 mb-6" style={C.idle}>
                  <h3 className={`${HEADING} mb-3`}>{WORDING.secondOpinion}</h3>
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null || stale} onClick={() => void onReviewCopy()}>
                      <ClipboardCopy size={14} />{WORDING.copyPrompt}
                    </button>
                    <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null || stale} onClick={() => void onReviewGenerate()}>
                      <Sparkles size={14} />{WORDING.generateHere}
                    </button>
                  </div>
                  {busy === 'review' && <p className="text-xs mb-2 text-white">{WORDING.stepGenerateReview}</p>}
                  {reviewCopy === 'copied' && <p className="text-xs mb-2 flex items-center gap-1" style={C.successText}><Check size={12} aria-hidden="true" />{WORDING.copied}</p>}
                  {reviewCopy === 'failed' && reviewText && (
                    <>
                      <p id="cs-review-copy-failed" className={`${NOTE} mb-2`} style={C.warning}>{WORDING.copyFailed}</p>
                      <textarea readOnly aria-labelledby="cs-review-copy-failed" className={`${FIELD} font-mono mb-2`} rows={6} style={C.input} value={reviewText} />
                    </>
                  )}
                  <label htmlFor="cs-review" className="text-xs text-white block mb-1">{WORDING.pasteLabel}</label>
                  <textarea id="cs-review" className={`${FIELD} font-mono mb-2`} rows={5} style={C.input} value={reviewPaste}
                    onChange={e => setReviewPaste(e.target.value)} />
                  <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null} onClick={() => void onReviewPasted()}>
                    {WORDING.checkAnswer}
                  </button>
                  <Say text={reviewError} className="mt-2" />
                  {opinion !== null && busy === null && <p className="rounded-xl p-3 mt-2 text-xs" style={C.warning}>{WORDING.opinionKept}</p>}
                  {reviewNotes && (
                    <div className="mt-3">
                      {reviewNotes.length === 0 ? (
                        <p className="text-xs" style={C.successText}>{WORDING.checkerNothing}</p>
                      ) : (
                        <>
                          <h4 className={`${HEADING} mb-2`}>{WORDING.checkerNotes(reviewNotes.length)}</h4>
                          <ul className="flex flex-col gap-2">
                            {reviewNotes.map((n, i) => (
                              <li key={i} className="text-xs text-white">
                                <p className="text-inherit"><span style={C.muted}>{WORDING.noteWhere}</span> {n.where}</p>
                                <p className="text-inherit"><span style={C.muted}>{WORDING.noteProblem}</span> {n.problem}</p>
                                <p className="text-inherit"><span style={C.muted}>{WORDING.noteSuggestion}</span> {n.suggestion}</p>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {note && (
                <div className="flex items-center gap-3 flex-wrap">
                  <p className="text-xs text-white">{WORDING.publishTitle(note.title)}</p>
                  <button type="button" className={BUTTON} style={C.success} disabled={stale || !canPublish(state)} onClick={e => orAskOpinion(() => void onPublish(), e.currentTarget)}>
                    {busy === 'publishing' ? WORDING.publishing : WORDING.publish}
                  </button>
                </div>
              )}
            </div>
          )}

          <Say text={makeOpen ? null : message} />
          <Say good news={published} text={published && published.map((line, i) => <p className="text-inherit" key={i}>{line}</p>)} />
          <Heard text={progress ? WORDING.stepProgress(progress.i, progress.n) : busy === 'review' ? WORDING.stepGenerateReview : reviewNotes ? (reviewNotes.length === 0 ? WORDING.checkerNothing : WORDING.checkerNotes(reviewNotes.length)) : lines ? `${lines.score}. ${lines.verdict}` : ''} />
        </>
      )}

      {seen.includes('notes') && (
        <div hidden={tab !== 'notes'}>
          {/* D410: the notes tab makes a new note or upgrades an existing one. */}
          <div className="flex items-center gap-2 mb-4 flex-wrap" role="group" aria-label={WORDING.notesModeLabel}>
            {(['new', 'upgrade'] as const).map(m => (
              <button key={m} type="button" aria-pressed={notesMode === m} className={BUTTON} style={notesMode === m ? C.active : C.idle} onClick={() => { see(`notes:${m}`); setNotesMode(m) }}>
                {m === 'new' ? WORDING.notesModeNew : WORDING.notesModeUpgrade}
                {notesMode !== m && <Mark mark={markOf(held[m === 'new' ? 'notes' : 'upgrade'], unseen[m === 'new' ? 'notes' : 'upgrade'])} />}
              </button>
            ))}
          </div>
          <div hidden={notesMode !== 'new'}><NotesMaker key={notesPreset?.key ?? 0} apiBase={apiBase} subjectsUrl={subjectsUrl} presetModule={notesPreset?.module} ask={askOf('notes')} onUnsaved={heldNotes} onSays={saysNotes} /></div>
          {seen.includes('notes:upgrade') && <div hidden={notesMode !== 'upgrade'}><UpgradeMaker ask={askOf('upgrade')} apiBase={apiBase} subjects={subjects} onUnsaved={heldUpgrade} onSays={saysUpgrade} /></div>}
        </div>
      )}
      {seen.includes('explain') && <div hidden={tab !== 'explain'}><ExplainMaker ask={askOf('explain')} apiBase={apiBase} subjects={subjects} onUnsaved={heldExplain} onSays={saysExplain} /></div>}
      {seen.includes('video') && <div hidden={tab !== 'video'}><VideoTab ask={askOf('video')} askAct={askAct} apiBase={apiBase} subjects={subjects} onUnsaved={heldVideo} onSays={saysVideo} /></div>}
      {seen.includes('social') && <div hidden={tab !== 'social'}><SocialPoster ask={askOf('social')} socialUrl={socialUrl} apiBase={apiBase} onUnsaved={heldSocial} onSays={saysSocial} /></div>}
    </div>
  )
}
