'use client'

// Upgrading an existing study note (D410): find the note, make the new text
// by either door from the note itself, check it, preview the page and publish
// the upgrade. The server reads the note again and keeps its title, address,
// subject, owner and practice set; it saves the old version first. All text
// comes from WORDING; content is plain React text. State lives in memory only.
import { useEffect, useState } from 'react'
import { droppedLine, droppedNow, holdsWork, isRunning, isStale, madeHere, type Ask, type Dropped } from './leave'
import { ClipboardCopy, Sparkles, Check, CheckCircle2, AlertTriangle } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import { MatchList, useContentSearch } from './ContentSearch'
import NotePreview from './NotePreview'
import type { NotePreviewView } from './notes-view'
import { useKept } from './kept'
import KeptLine from './KeptLine'
import { BUTTON, C, CARD, FIELD, FOCUS, HEADING, HELP, NOTE } from './styles'
import { bodies, cardLines, copyText, failure, publishFailure, afterFailedCheck, generateFailure, foundLine, isNoteId, jsonPost, levelChoices, londonToday, type CardView, type LevelId, type NoteInfo } from './view'
import type { Subject } from '@/lib/subjects-rules'
import { canPublishUpgrade, publishedUpgradeOf, upgradeBodies, upgradeChoicesOf, type UpgradeAnswer } from './upgrade-view'

type Busy = null | 'finding' | 'checking' | 'generating' | 'shortening' | 'publishing'
interface UpgradeCheck { card: CardView; preview: NotePreviewView | null; ready: boolean; publishProblem: string | null; canShorten?: boolean }

const PROMPT_WAIT_MS = 400

export default function UpgradeMaker({ apiBase, subjects = null, onUnsaved, onSays, ask }: { apiBase: string; subjects?: readonly Subject[] | null; onUnsaved?: (held: boolean) => void; onSays?: (says: boolean) => void; ask?: Ask }) {
  const [typed, setTyped] = useState('')
  const [dropped, setDropped] = useState<Dropped>(null)
  // ML1: the choices the result on the page was made for.
  const [madeFor, setMadeFor] = useState('')
  const [note, setNote] = useState<NoteInfo | null>(null)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [level, setLevel] = useState<LevelId>('acca')
  const [validAsAt, setValidAsAt] = useState(() => londonToday(new Date()))
  const [prompt, setPrompt] = useState<{ text: string; estimate: string; shortenEstimate: string; version: string } | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  // The AI's answer made here (and paid for), until its check is made (kept.ts).
  const paid = useKept<string>()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<UpgradeCheck | null>(null)
  const [checked, setChecked] = useState<UpgradeAnswer | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [published, setPublished] = useState<{ contentId: string; path: string } | null>(null)
  // D417: true when the answer shown is the AI's shortened second answer.
  const [shortened, setShortened] = useState(false)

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

  const choices = note ? upgradeChoicesOf(note, level, validAsAt) : null
  const choiceNow = choices ? JSON.stringify(choices) : ''
  const choiceKey = choices ? JSON.stringify(choices) : ''

  useEffect(() => {
    if (!choiceKey) return
    let live = true
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await adminFetch(`${apiBase}/prompt`, jsonPost(upgradeBodies.prompt(JSON.parse(choiceKey))))
          if (!live) return
          if (!res.ok) {
            if (!res.signedOut) setMessage(await failure(res))
            return
          }
          setPrompt((await res.json()) as { text: string; estimate: string; shortenEstimate: string; version: string })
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

  const find = async (id: string) => {
    clearMade()
    setNote(null)
    setNoteError(null)
    setPublished(null)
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
    clearMade()
    setNote(null)
    setNoteError(null)
    const one = await finder.search(what)
    if (one) {
      setTyped(one.contentId)
      await find(one.contentId)
    }
  }


  /** What an answer made here belongs to; it is kept under this until it is checked. */
  const keptKey = `${choiceNow}|${prompt?.version ?? ''}`
  const runCheck = async (from: UpgradeAnswer): Promise<UpgradeCheck | null> => {
    if (!choices || !prompt) return null
    const res = await adminFetch(`${apiBase}/check`, jsonPost(upgradeBodies.check(choices, prompt.version, from)))
    if (!res.ok) {
      const next = afterFailedCheck(res, from.door)
      if (next === 'drop') paid.drop(keptKey)
      if (!res.signedOut) setMessage(next === 'keep' ? WORDING.checkNotMade : await failure(res))
      return null
    }
    const checkedResult = (await res.json()) as UpgradeCheck
    setResult(checkedResult)
    if (from.door === 'generate') paid.drop(keptKey)
    setChecked(from)
    setDropped(null)
    setMadeFor(choiceNow)
    setShowPreview(false)
    return checkedResult
  }

  const onCheckPasted = async () => {
    setMessage(null)
    if (answer.trim() === '') {
      setMessage(WORDING.pasteFirst)
      return
    }
    setBusy('checking')
    setShortened(false)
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
    setShortened(false)
    let raw = paid.of(keptKey)
    /** What is said when the connection fails: it names the call that was under way. */
    let lost: string = raw === undefined ? WORDING.aiFailed : WORDING.checkNotMade
    setBusy(raw === undefined ? 'generating' : 'checking')
    try {
      // An answer that was paid for and never checked is checked now; nothing is asked again.
      if (raw === undefined) {
        const res = await adminFetch(`${apiBase}/generate`, jsonPost(upgradeBodies.generate(choices, prompt.version)))
        if (!res.ok) {
          if (!res.signedOut) setMessage(await generateFailure(res))
          return
        }
        raw = ((await res.json()) as { raw: string }).raw
        paid.put(keptKey, raw)
        lost = WORDING.checkNotMade
        setBusy('checking')
      }
      const first = await runCheck({ door: 'generate', answer: raw })
      // D417: too long and nothing else wrong — ask the AI once to shorten it, then check again.
      if (first?.canShorten) {
        lost = WORDING.shortenFailed
        setBusy('shortening')
        const again = await adminFetch(`${apiBase}/generate`, jsonPost(upgradeBodies.shorten(choices, prompt.version, raw)))
        if (!again.ok) {
          if (!again.signedOut) setMessage(again.status === 409 ? await failure(again) : WORDING.shortenFailed)
          return
        }
        const shorter = ((await again.json()) as { raw: string }).raw
        paid.put(keptKey, shorter)
        lost = WORDING.checkNotMade
        setBusy('checking')
        if (await runCheck({ door: 'generate', answer: shorter })) setShortened(true)
      }
    } catch {
      setMessage(lost)
    } finally {
      setBusy(null)
    }
  }

  const state = { busy: busy !== null, answer, ready: result?.ready === true, checked }
  const running = isRunning(busy)
  const stale = isStale(checked, madeFor, choiceNow)
  /** ML1: a press that would throw away a result the AI made here asks first. */
  const orAskMade = (run: () => void, from: HTMLElement) => { if (madeHere(checked) && ask) ask(run, from, { text: WORDING.replaceMade, go: WORDING.replaceMadeGo }); else run() }

  const onPublish = async () => {
    if (stale || !choices || !prompt || !checked || !canPublishUpgrade(state)) return
    setMessage(null)
    setBusy('publishing')
    try {
      const res = await adminFetch(`${apiBase}/publish-upgrade`, jsonPost(upgradeBodies.publish(choices, prompt.version, checked)))
      if (!res.ok) {
        if (!res.signedOut) setMessage(await publishFailure(res))
        return
      }
      const done = publishedUpgradeOf(await res.json())
      if (!done) {
        setMessage(WORDING.publishUnsure)
        return
      }
      setPublished(done)
      setAnswer('')
      clearMade()
      setNote(null)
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
  const says = message !== null || noteError !== null || published !== null
  useEffect(() => { onSays?.(says) }, [says, onSays])
  // MH4: a press that would replace work this tool holds asks first, through the Studio's ONE question.
  const orAsk = (run: () => void, from?: HTMLElement | null) => { if (held && ask) ask(run, from); else run() }

  return (
    <>
      <div className={CARD} style={C.card}>
        <label htmlFor="cs-u-note" className={`${HEADING} block mb-1`}>{WORDING.noteBoxTitle}</label>
        <p id="cs-u-note-help" className={HELP} style={C.muted}>{WORDING.upgradeHelp}</p>
        <div className="flex items-center gap-2 mb-3 flex-wrap sm:flex-nowrap">
          <input id="cs-u-note" aria-describedby="cs-u-note-help" className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`} style={C.input} value={typed} maxLength={300}
            onChange={e => { finder.clear(); setTyped(e.target.value) }}
            onKeyDown={e => { if (e.key === 'Enter' && busy === null && !finder.searching && typed.trim() !== '') { e.preventDefault(); orAsk(() => void findOrSearch(typed), e.currentTarget) } }} />
          <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.active} disabled={busy !== null || finder.searching || typed.trim() === ''} onClick={e => orAsk(() => void findOrSearch(typed), e.currentTarget)}>
            {busy === 'finding' || finder.searching ? WORDING.finding : WORDING.findNote}
          </button>
          {typed.trim() !== '' && (
            <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={busy !== null}
              onClick={e => orAsk(() => { finder.clear(); setTyped(''); clearMade(); setNote(null); setNoteError(null); setPublished(null) }, e.currentTarget)}>{WORDING.planSearchClear}</button>
          )}
        </div>
        {noteError && <p className="rounded-xl p-3 text-xs" style={C.danger}>{noteError}</p>}
        {finder.message && <p className="rounded-xl p-3 text-xs" style={C.danger}>{finder.message}</p>}
        {finder.matches && (
          <MatchList matches={finder.matches} more={finder.more} disabled={busy !== null}
            onPick={(m, from) => orAsk(() => { finder.clear(); setTyped(m.contentId); void find(m.contentId) }, from)} />
        )}
        {note && (
          <>
            <p className="text-xs mb-1" style={C.successText}>{foundLine(note)}</p>
            <p className="text-xs mb-4" style={C.muted}>{WORDING.upgradeHome(note.home)}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label htmlFor="cs-u-level" className={`${HEADING} block mb-1`}>{WORDING.levelLabel}</label>
                <select id="cs-u-level" aria-describedby="cs-u-level-help" className={FIELD} style={C.input} value={level}
                  disabled={running} onChange={e => { setLevel(e.target.value as LevelId); choiceChanged() }}>
                  {levelChoices(subjects).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                <p id="cs-u-level-help" className="text-xs mt-1" style={C.muted}>{WORDING.noteLevelHelp}</p>
              </div>
              {note.needsValidAsAt && (
                <div>
                  <label htmlFor="cs-u-date" className={`${HEADING} block mb-1`}>{WORDING.validAsAtLabel}</label>
                  <input id="cs-u-date" type="date" aria-describedby="cs-u-date-help" className={FIELD} style={C.input} value={validAsAt}
                    disabled={running} onChange={e => { setValidAsAt(e.target.value); choiceChanged() }} />
                  <p id="cs-u-date-help" className="text-xs mt-1" style={C.muted}>{WORDING.noteDateHelp}</p>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" className={BUTTON} style={C.active} disabled={!prompt || busy !== null} onClick={() => void (async () => { if (prompt) setCopyState((await copyText(prompt.text)) ? 'copied' : 'failed') })()}>
                <ClipboardCopy size={14} />{WORDING.copyPrompt}
              </button>
              <button type="button" className={BUTTON} style={C.idle} disabled={!prompt || busy !== null} onClick={e => orAskMade(() => void onGenerate(), e.currentTarget)}>
                <Sparkles size={14} />{WORDING.generateHere}
              </button>
            </div>
            <p className="text-xs mt-2" style={C.muted}>{WORDING.copyHelp}</p>
            {prompt && <p className="text-xs mt-1" style={C.muted}>{WORDING.generateHelpShorten(prompt.estimate, prompt.shortenEstimate)}</p>}
            {prompt && busy === null && paid.of(keptKey) !== undefined && <KeptLine text={WORDING.answerKeptShorten} onLetGo={() => paid.drop(keptKey)} ask={ask} />}
            {copyState === 'copied' && <p className="text-xs mt-2 flex items-center gap-1" style={C.successText}><Check size={12} aria-hidden="true" />{WORDING.copied}</p>}
            {copyState === 'failed' && prompt && (
              <>
                <p id="cs-u-copy-failed" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
                <textarea readOnly aria-labelledby="cs-u-copy-failed" className={`${FIELD} font-mono mt-2`} rows={6} style={C.input} value={prompt.text} />
              </>
            )}
            {busy === 'generating' && <p className="text-xs mt-2 text-white">{WORDING.upgradeWriting}</p>}
            {busy === 'shortening' && <p className="text-xs mt-2 text-white">{WORDING.shortening}</p>}
          </>
        )}
      </div>

      {note && (
        <div className={CARD} style={C.card}>
          <label htmlFor="cs-u-answer" className={`${HEADING} block mb-3`}>{WORDING.pasteLabel}</label>
          <textarea id="cs-u-answer" className={`${FIELD} font-mono mb-3`} rows={8} style={C.input} value={answer}
            onChange={e => setAnswer(e.target.value)} />
          <button type="button" className={BUTTON} style={C.active} disabled={busy !== null} onClick={e => { if (answer.trim() === '') void onCheckPasted(); else orAskMade(() => void onCheckPasted(), e.currentTarget) }}>
            {busy === 'checking' ? WORDING.checking : WORDING.checkAnswer}
          </button>
          {message && <p className="rounded-xl p-3 mt-4 text-xs" style={C.danger}>{message}</p>}
          {droppedNow(dropped, answer) && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{droppedNow(dropped, answer) === 'kept' ? WORDING.checkDroppedKept : WORDING.checkDropped}</p>}
          {stale && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{WORDING.resultStale}</p>}
        </div>
      )}

      {note && result && lines && (
        <div className={CARD} style={C.card}>
          <div className="flex items-center gap-2 mb-2">
            {result.ready ? <CheckCircle2 size={16} style={C.successText} /> : <AlertTriangle size={16} style={C.warningText} />}
            <h2 className={HEADING}>{lines.score}</h2>
          </div>
          <p className="rounded-xl p-3 mb-4 text-xs" style={result.card.ok ? C.success : C.warning}>{lines.verdict}</p>
          {shortened && <p className="text-xs mb-4" style={C.muted}>{WORDING.shortened}</p>}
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
              <h3 className={`${HEADING} mb-1`}>{WORDING.titleKept}</h3>
              <p className="text-sm text-white mb-4">{result.preview.title}</p>
              <div className="flex items-center gap-2 flex-wrap mb-4">
                <button type="button" className={BUTTON} style={C.active} aria-expanded={showPreview} aria-controls="cs-u-preview" onClick={() => setShowPreview(v => !v)}>
                  {showPreview ? WORDING.hidePreview : WORDING.previewPage}
                </button>
                <button type="button" className={BUTTON} style={C.success} disabled={stale || !canPublishUpgrade(state)} onClick={() => void onPublish()}>
                  {busy === 'publishing' ? WORDING.publishing : WORDING.publishUpgrade}
                </button>
              </div>
              {showPreview && (
                <div id="cs-u-preview" className="html-content bg-white rounded-xl p-6 mb-2">
                  <NotePreview sections={result.preview.sections} />
                </div>
              )}
            </>
          )}
        </div>
      )}

      {published && (
        <div className="rounded-xl p-4 text-xs" style={C.success}>
          <p className="text-inherit">
            {WORDING.upgraded(published.contentId)}{' '}
            <a href={published.path} target="_blank" rel="noopener noreferrer" className={`underline text-inherit ${FOCUS}`}>{WORDING.openPage}</a>
          </p>
        </div>
      )}
    </>
  )
}
