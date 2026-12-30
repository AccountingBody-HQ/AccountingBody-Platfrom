'use client'

// The "Explain a question" tab (E4b-2, D401): find a practice set, choose one
// of its questions, make the explainer by either door, check it, preview the
// page body and publish it. The question itself is always read again on the
// server; the screen only sends its ID. All text comes from WORDING; every
// content text is plain React text (never HTML). State lives in memory only.
import { useEffect, useState } from 'react'
import { droppedLine, droppedNow, holdsWork, isRunning, isStale, madeHere, type Ask, type Dropped } from './leave'
import { ClipboardCopy, Sparkles, Check, CheckCircle2, AlertTriangle } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import { MatchList } from './ContentSearch'
import { PreviewBlock } from './NotePreview'
import {
  canExplain,
  canPublishExplainer,
  choicesReady,
  explainBodies,
  explainChoicesOf,
  foundSetOf,
  markExplained,
  publishedExplainerOf,
  shortText,
  type ExplainAnswer,
  type ExplainCheckResult,
  type ExplainQuestion,
  type ExplainSet,
} from './explain-view'
import { useKept } from './kept'
import KeptLine from './KeptLine'
import { BUTTON, C, CARD, FIELD, FOCUS, HEADING, HELP, NOTE } from './styles'
import { cardLines, copyText, failure, publishFailure, afterFailedCheck, generateFailure, jsonPost, levelChoices, londonToday, type LevelId } from './view'
import type { Subject } from '@/lib/subjects-rules'

type Busy = null | 'finding' | 'checking' | 'generating' | 'publishing'

const LETTERS = ['A', 'B', 'C', 'D']
/** How long the choices must be still before their prompt is asked for. */
const PROMPT_WAIT_MS = 400

/** The question as the explainer page shows it: the question, its options, the correct one marked. */
function QuestionCard({ q }: { q: ExplainQuestion }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 mb-10">
      <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">{WORDING.pageQuestionLabel}</p>
      <p className="text-navy-950 font-semibold leading-relaxed mb-4 whitespace-pre-line">{q.text}</p>
      <ul className="space-y-2">
        {q.options.map((option, i) => (
          <li key={i} className={i === q.correctIndex ? 'text-green-800 font-semibold' : 'text-slate-700'}>
            <span className="mr-2">{LETTERS[i]}.</span>{option}
            {i === q.correctIndex && <span className="ml-2 text-sm font-semibold text-green-700">{WORDING.pageCorrectMark}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function ExplainMaker({ apiBase, subjects = null, onUnsaved, onSays, ask }: { apiBase: string; subjects?: readonly Subject[] | null; onUnsaved?: (held: boolean) => void; onSays?: (says: boolean) => void; ask?: Ask }) {
  const [typed, setTyped] = useState('')
  const [dropped, setDropped] = useState<Dropped>(null)
  // ML1: the choices the result on the page was made for.
  const [madeFor, setMadeFor] = useState('')
  const [matches, setMatches] = useState<{ contentId: string; title: string }[] | null>(null)
  const [set, setSet] = useState<ExplainSet | null>(null)
  const [setError, setSetError] = useState<string | null>(null)
  const [questionId, setQuestionId] = useState<string | null>(null)
  const [level, setLevel] = useState<LevelId>('acca')
  const [validAsAt, setValidAsAt] = useState(() => londonToday(new Date()))
  const [prompt, setPrompt] = useState<{ text: string; estimate: string } | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  // The AI's answer made here (and paid for), until its check is made (kept.ts).
  const paid = useKept<string>()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<ExplainCheckResult | null>(null)
  const [checked, setChecked] = useState<ExplainAnswer | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [published, setPublished] = useState<{ title: string; path: string; home: string } | null>(null)

  /** Anything made for the old choices is cleared when a choice changes. */
  const clearMade = () => {
    setPrompt(null)
    setAnswer('')
    setResult(null)
    setChecked(null)
    setShowPreview(false)
    setMessage(null)
    setCopyState('idle')
    setDropped(null)
  }
  /** MH4: a change of a CHOICE keeps the text in the paste box (it is the owner's own); only what was made from the old choices goes, and one line says so. */
  const choiceChanged = () => {
    // ML1: a result the AI made here was paid for and is in no box: it STAYS on the page (see `stale`); only the prompt is made again.
    if (madeHere(checked)) { setPrompt(null); setMessage(null); setCopyState('idle'); return }
    const kept = answer
    const line = droppedLine(result !== null || checked !== null, kept, dropped)
    clearMade()
    setAnswer(kept)
    setDropped(line)
  }

  const question = set && questionId ? set.questions.find(q => q.id === questionId) ?? null : null
  const ready = choicesReady(set, questionId, validAsAt)
  const choices = set && questionId ? explainChoicesOf(set, questionId, level, validAsAt) : null
  const choiceNow = choices ? JSON.stringify(choices) : ''
  const choiceKey = ready && choices ? JSON.stringify(choices) : ''

  // The prompt (and its estimate) for the chosen question, from the server.
  useEffect(() => {
    if (!choiceKey) return
    let live = true
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await adminFetch(`${apiBase}/prompt`, jsonPost(explainBodies.prompt(JSON.parse(choiceKey))))
          if (!live) return
          if (!res.ok) {
            if (!res.signedOut) setMessage(await failure(res))
            return
          }
          setPrompt((await res.json()) as { text: string; estimate: string })
        } catch {
          if (live) setMessage(WORDING.somethingWrong)
        }
      })()
    }, PROMPT_WAIT_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [apiBase, choiceKey])

  const findSet = async (what: string) => {
    clearMade()
    setQuestionId(null)
    setSet(null)
    setMatches(null)
    setSetError(null)
    setPublished(null)
    setBusy('finding')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(explainBodies.findSet(what)))
      if (!res.ok) {
        if (!res.signedOut) setSetError(await failure(res))
        return
      }
      const found = foundSetOf(await res.json())
      if (!found) {
        setSetError(WORDING.somethingWrong)
        return
      }
      if ('matches' in found) {
        setMatches(found.matches)
        return
      }
      setSet(found.set)
      setLevel(found.set.defaultLevel)
    } catch {
      setSetError(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }

  const choose = (q: ExplainQuestion) => {
    clearMade()
    setPublished(null)
    setQuestionId(q.id)
  }

  const onCopyPrompt = async () => {
    if (!prompt) return
    setCopyState((await copyText(prompt.text)) ? 'copied' : 'failed')
  }

  /** What an answer made here belongs to; it is kept under this until it is checked. */
  const keptKey = choiceNow
  const runCheck = async (from: ExplainAnswer) => {
    if (!choices) return
    const res = await adminFetch(`${apiBase}/check`, jsonPost(explainBodies.check(choices, from)))
    if (!res.ok) {
      const next = afterFailedCheck(res, from.door)
      if (next === 'drop') paid.drop(keptKey)
      if (!res.signedOut) setMessage(next === 'keep' ? WORDING.checkNotMade : await failure(res))
      return
    }
    setResult((await res.json()) as ExplainCheckResult)
    if (from.door === 'generate') paid.drop(keptKey)
    setChecked(from)
    setDropped(null)
    setMadeFor(choiceNow)
    setShowPreview(false)
  }

  const onCheckPasted = async () => {
    setMessage(null)
    if (answer.trim() === '') {
      setMessage(WORDING.pasteFirst)
      return
    }
    setBusy('checking')
    try {
      await runCheck({ door: 'copy', answer })
    } catch {
      setMessage(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }

  const onGenerate = async () => {
    if (!prompt || !choices) return
    setMessage(null)
    setResult(null)
    setChecked(null)
    setDropped(null)
    let raw = paid.of(keptKey)
    /** What is said when the connection fails: it names the call that was under way. */
    let lost: string = raw === undefined ? WORDING.aiFailed : WORDING.checkNotMade
    setBusy(raw === undefined ? 'generating' : 'checking')
    try {
      // An answer that was paid for and never checked is checked now; nothing is asked again.
      if (raw === undefined) {
        const res = await adminFetch(`${apiBase}/generate`, jsonPost(explainBodies.generate(choices)))
        if (!res.ok) {
          if (!res.signedOut) setMessage(await generateFailure(res))
          return
        }
        raw = ((await res.json()) as { raw: string }).raw
        paid.put(keptKey, raw)
        lost = WORDING.checkNotMade
        setBusy('checking')
      }
      await runCheck({ door: 'generate', answer: raw })
    } catch {
      setMessage(lost)
    } finally {
      setBusy(null)
    }
  }

  const state = { busy: busy !== null, answer, result, checked }
  const running = isRunning(busy)
  const stale = isStale(checked, madeFor, choiceNow)
  /** ML1: a press that would throw away a result the AI made here asks first. */
  const orAskMade = (run: () => void, from: HTMLElement) => { if (madeHere(checked) && ask) ask(run, from, { text: WORDING.replaceMade, go: WORDING.replaceMadeGo }); else run() }

  const onPublish = async () => {
    if (stale || !choices || !checked || !set || !result?.preview || !canPublishExplainer(state)) return
    setMessage(null)
    setBusy('publishing')
    try {
      const res = await adminFetch(`${apiBase}/publish-explainer`, jsonPost(explainBodies.publish(choices, checked)))
      if (!res.ok) {
        if (!res.signedOut) setMessage(await publishFailure(res))
        return
      }
      const done = publishedExplainerOf(await res.json())
      if (!done) {
        setMessage(WORDING.publishUnsure)
        return
      }
      setPublished({ title: result.preview.title, ...done })
      setAnswer('')
      setSet(markExplained(set, choices.questionId, done.path))
      setQuestionId(null)
      clearMade()
    } catch {
      setMessage(WORDING.publishUnsure)
    } finally {
      setBusy(null)
    }
  }

  const lines = result ? cardLines(result.card) : null

  // MH3: tell the Studio whether leaving would lose anything here.
  const held = holdsWork({ answer, checked: checked !== null, running: isRunning(busy) })
  const holdsPaid = held || paid.any
  useEffect(() => { onUnsaved?.(holdsPaid) }, [holdsPaid, onUnsaved])
  // MH4: tell the Studio when this tool has said something (an error, a result of a finished call), so its tab can carry a mark while it is hidden.
  const says = message !== null || setError !== null || published !== null
  useEffect(() => { onSays?.(says) }, [says, onSays])
  // MH4: a press that would replace work this tool holds asks first, through the Studio's ONE question.
  const orAsk = (run: () => void, from?: HTMLElement | null) => { if (held && ask) ask(run, from); else run() }

  return (
    <>
      <div className={CARD} style={C.card}>
        <label htmlFor="cs-x-set" className={`${HEADING} block mb-1`}>{WORDING.setBoxTitle}</label>
        <p id="cs-x-set-help" className={HELP} style={C.muted}>{WORDING.setHelp}</p>
        <div className="flex items-center gap-2 mb-3 flex-wrap sm:flex-nowrap">
          <input id="cs-x-set" aria-describedby="cs-x-set-help" className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`} style={C.input} value={typed} maxLength={300}
            onChange={e => { setMatches(null); setTyped(e.target.value) }}
            onKeyDown={e => { if (e.key === 'Enter' && busy === null && typed.trim() !== '') { e.preventDefault(); orAsk(() => void findSet(typed), e.currentTarget) } }} />
          <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.active} disabled={busy !== null || typed.trim() === ''} onClick={e => orAsk(() => void findSet(typed), e.currentTarget)}>
            {busy === 'finding' ? WORDING.finding : WORDING.findSet}
          </button>
          {typed.trim() !== '' && (
            <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={busy !== null}
              onClick={e => orAsk(() => { setMatches(null); setSetError(null); setTyped(''); clearMade(); setQuestionId(null); setSet(null); setPublished(null) }, e.currentTarget)}>{WORDING.planSearchClear}</button>
          )}
        </div>
        {setError && <p className="rounded-xl p-3 text-xs" style={C.danger}>{setError}</p>}
        {matches && (
          <MatchList matches={matches} more={false} disabled={busy !== null}
            onPick={(m, from) => orAsk(() => { setTyped(m.contentId); void findSet(m.contentId) }, from)} />
        )}
        {set && <p className="text-xs" style={C.successText}>{WORDING.setFound(set.title, set.home)}</p>}
      </div>

      {set && (
        <div className={CARD} style={C.card}>
          <h2 className={`${HEADING} mb-1`}>{WORDING.questionsTitle}</h2>
          <p className={HELP} style={C.muted}>{WORDING.questionsHelp}</p>
          {set.problem && <p className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{set.problem}</p>}
          <ul className="flex flex-col gap-2">
            {set.questions.map(q => (
              <li key={q.id} className="flex items-start justify-between gap-3 rounded-xl p-3" style={q.id === questionId ? C.active : C.idle}>
                <div className="text-xs min-w-0">
                  <p className="font-bold text-white mb-1">{WORDING.questionLabel(q.number)}</p>
                  <p style={C.muted}>{shortText(q.text)}</p>
                </div>
                <div className="shrink-0">
                  {q.explainedPath ? (
                    <span className="flex items-center gap-1 text-xs" style={C.successText}>
                      <Check size={12} aria-hidden="true" />{WORDING.explained} ·{' '}
                      <a href={q.explainedPath} target="_blank" rel="noopener noreferrer" className={`underline text-inherit ${FOCUS}`}>{WORDING.openExplainer}</a>
                    </span>
                  ) : !q.suitable ? (
                    <span className="text-xs" style={C.muted}>{WORDING.notSuitable}</span>
                  ) : (
                    <button type="button" className={BUTTON} style={q.id === questionId ? C.active : C.idle}
                      disabled={busy !== null || !canExplain(set, q)} aria-pressed={q.id === questionId} onClick={e => { if (q.id !== questionId) orAsk(() => choose(q), e.currentTarget) }}>
                      {WORDING.explainThis}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {set && question && (
        <div className={CARD} style={C.card}>
          <h2 className={`${HEADING} mb-4`}>{WORDING.explaining(question.number)}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div>
              <label htmlFor="cs-x-level" className={`${HEADING} block mb-1`}>{WORDING.levelLabel}</label>
              <select id="cs-x-level" aria-describedby="cs-x-level-help" className={FIELD} style={C.input} value={level}
                disabled={running} onChange={e => { setLevel(e.target.value as LevelId); choiceChanged() }}>
                {levelChoices(subjects).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <p id="cs-x-level-help" className="text-xs mt-1" style={C.muted}>{WORDING.explainerLevelHelp}</p>
            </div>
            {set.needsValidAsAt && (
              <div>
                <label htmlFor="cs-x-date" className={`${HEADING} block mb-1`}>{WORDING.validAsAtLabel}</label>
                <input id="cs-x-date" type="date" aria-describedby="cs-x-date-help" className={FIELD} style={C.input} value={validAsAt}
                  disabled={running} onChange={e => { setValidAsAt(e.target.value); choiceChanged() }} />
                <p id="cs-x-date-help" className="text-xs mt-1" style={C.muted}>{WORDING.explainerDateHelp}</p>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" className={BUTTON} style={C.active} disabled={!prompt || busy !== null} onClick={() => void onCopyPrompt()}>
              <ClipboardCopy size={14} />{WORDING.copyPrompt}
            </button>
            <button type="button" className={BUTTON} style={C.idle} disabled={!prompt || busy !== null} onClick={e => orAskMade(() => void onGenerate(), e.currentTarget)}>
              <Sparkles size={14} />{WORDING.generateHere}
            </button>
          </div>
          <p className="text-xs mt-2" style={C.muted}>{WORDING.copyHelp}</p>
          {prompt && <p className="text-xs mt-1" style={C.muted}>{WORDING.generateHelp(prompt.estimate)}</p>}
          {prompt && busy === null && paid.of(keptKey) !== undefined && <KeptLine text={WORDING.answerKept} onLetGo={() => paid.drop(keptKey)} ask={ask} />}
          {copyState === 'copied' && <p className="text-xs mt-2 flex items-center gap-1" style={C.successText}><Check size={12} aria-hidden="true" />{WORDING.copied}</p>}
          {copyState === 'failed' && prompt && (
            <>
              <p id="cs-x-copy-failed" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
              <textarea readOnly aria-labelledby="cs-x-copy-failed" className={`${FIELD} font-mono mt-2`} rows={6} style={C.input} value={prompt.text} />
            </>
          )}
          {busy === 'generating' && <p className="text-xs mt-2 text-white">{WORDING.writingExplainer}</p>}
        </div>
      )}

      {set && question && (
        <div className={CARD} style={C.card}>
          <label htmlFor="cs-x-answer" className={`${HEADING} block mb-3`}>{WORDING.pasteLabel}</label>
          <textarea id="cs-x-answer" className={`${FIELD} font-mono mb-3`} rows={8} style={C.input} value={answer}
            onChange={e => setAnswer(e.target.value)} />
          <button type="button" className={BUTTON} style={C.active} disabled={busy !== null || !ready} onClick={e => { if (answer.trim() === '') void onCheckPasted(); else orAskMade(() => void onCheckPasted(), e.currentTarget) }}>
            {busy === 'checking' ? WORDING.checking : WORDING.checkAnswer}
          </button>
          {message && <p className="rounded-xl p-3 mt-4 text-xs" style={C.danger}>{message}</p>}
          {droppedNow(dropped, answer) && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{droppedNow(dropped, answer) === 'kept' ? WORDING.checkDroppedKept : WORDING.checkDropped}</p>}
          {stale && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{WORDING.resultStale}</p>}
        </div>
      )}

      {set && question && result && lines && (
        <div className={CARD} style={C.card}>
          <div className="flex items-center gap-2 mb-2">
            {result.ready ? <CheckCircle2 size={16} style={C.successText} /> : <AlertTriangle size={16} style={C.warningText} />}
            <h2 className={HEADING}>{lines.score}</h2>
          </div>
          <p className="rounded-xl p-3 mb-4 text-xs" style={result.card.ok ? C.success : C.warning}>{lines.verdict}</p>
          {lines.problems.length > 0 && (
            <>
              <h3 className={`${HEADING} mb-1`}>{lines.problemsTitle}</h3>
              <ul className="list-disc pl-5 mb-4 text-xs text-white">{lines.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </>
          )}
          {lines.warnings.length > 0 && (
            <>
              <h3 className={`${HEADING} mb-1`}>{lines.warningsTitle}</h3>
              <ul className="list-disc pl-5 mb-4 text-xs text-white">{lines.warnings.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </>
          )}
          <h3 className={`${HEADING} mb-1`}>{WORDING.notCheckedTitle}</h3>
          <ul className="list-disc pl-5 mb-4 text-xs" style={C.muted}>{lines.notChecked.map((p, i) => <li key={i}>{p}</li>)}</ul>
          {result.publishProblem && <p className="rounded-xl p-3 mb-4 text-xs" style={C.danger}>{result.publishProblem}</p>}

          {result.preview && (
            <>
              <h3 className={`${HEADING} mb-1`}>{WORDING.titleLabel}</h3>
              <p className="text-sm text-white mb-4">{result.preview.title}</p>
              <h3 className={`${HEADING} mb-1`}>{WORDING.whereLabel}</h3>
              <p className="text-sm mb-1" style={C.muted}>{WORDING.explainerWhere(set.title)}</p>
              <p className="text-xs mb-4" style={C.muted}>{WORDING.explainerHome(set.home)}</p>
              <div className="flex items-center gap-2 flex-wrap mb-4">
                <button type="button" className={BUTTON} style={C.active} aria-expanded={showPreview} aria-controls="cs-x-preview"
                  onClick={() => setShowPreview(v => !v)}>
                  {showPreview ? WORDING.hidePreview : WORDING.previewPage}
                </button>
                <button type="button" className={BUTTON} style={C.success} disabled={stale || !canPublishExplainer(state)} onClick={() => void onPublish()}>
                  {busy === 'publishing' ? WORDING.publishing : WORDING.publish}
                </button>
              </div>
              {showPreview && (
                <div id="cs-x-preview" className="bg-white rounded-xl p-6 mb-2">
                  <QuestionCard q={question} />
                  <div className="html-content">
                    {result.preview.blocks.map((b, i) => <PreviewBlock key={i} block={b} />)}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {published && (
        <div className="rounded-xl p-4 text-xs" style={C.success}>
          <p className="text-inherit">
            {WORDING.explainerPublished(published.title, published.home)}{' '}
            <a href={published.path} target="_blank" rel="noopener noreferrer" className={`underline text-inherit ${FOCUS}`}>{WORDING.openPage}</a>
          </p>
        </div>
      )}
    </>
  )
}
