'use client'

// The notes and guides maker (E3, D384): what to make, the two doors, the
// check and its scorecard, the page preview and Publish. All text comes from
// WORDING; every content text is plain React text (the preview is built from
// the blocks as elements, never from HTML). State lives in memory only.
import { useEffect, useState } from 'react'
import { droppedLine, droppedNow, holdsWork, isRunning, isStale, madeHere, type Ask, type Dropped } from './leave'
import { ClipboardCopy, Sparkles, Check, CheckCircle2, AlertTriangle } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import { useSubjectsList } from '@/components/subjects/use-subjects-list'
import { addedLevelName } from '@/lib/content-studio/qualification-levels'
import { MatchList, useContentSearch } from './ContentSearch'
import NotePreview from './NotePreview'
import {
  canPublishNote,
  initialNoteForm,
  presetNoteForm,
  isGuide,
  moduleOpen,
  needsDate,
  noteBodies,
  noteChoicesOf,
  ownerHome,
  publishedNoteOf,
  sourceReady,
  subjectChoices,
  subjectOf,
  topicReady,
  typeLabelOf,
  whereLine,
  type NoteAnswer,
  type NoteCheckResult,
  type NoteChoices,
  type NoteForm,
  type OwnerId,
} from './notes-view'
import { useKept } from './kept'
import KeptLine from './KeptLine'
import Say, { Heard } from './Say'
import { NotRead, usePrompt } from './usePrompt'
import { BUTTON, C, CARD, FIELD, FOCUS, HEADING, NOTE } from './styles'
import { cardLines, copyText, failure, publishFailure, afterFailedCheck, generateFailure, isDay, jsonPost, levelChoices, londonToday, type LevelId } from './view'

type Busy = null | 'checking' | 'generating' | 'shortening' | 'publishing'

/** How long the form must be still before its prompt is asked for. */

export default function NotesMaker({ apiBase, subjectsUrl, presetModule, onUnsaved, onSays, ask }: { apiBase: string; subjectsUrl: string; presetModule?: string; onUnsaved?: (held: boolean) => void; onSays?: (says: boolean) => void; ask?: Ask }) {
  // S-1d (D450): subjects added in the admin Subjects list follow today's ten.
  const subjects = useSubjectsList(subjectsUrl)
  const [form, setForm] = useState<NoteForm>(() =>
    presetModule ? presetNoteForm(londonToday(new Date()), presetModule) : initialNoteForm(londonToday(new Date())),
  )
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  // The AI's answer made here (and paid for), until its check is made (kept.ts).
  const paid = useKept<string>()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<NoteCheckResult | null>(null)
  const [checked, setChecked] = useState<NoteAnswer | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const [published, setPublished] = useState<{ contentId: string; path: string; owner: OwnerId } | null>(null)
  // D417: true when the answer shown is the AI's shortened second answer.
  const [shortened, setShortened] = useState(false)
  const [dropped, setDropped] = useState<Dropped>(null)
  // ML1: the choices the result on the page was made for.
  const [madeFor, setMadeFor] = useState('')

  /** Any change of the choices clears what was made from the old ones. MH4: never the text in the paste box (it is the owner's own); one line says a result was taken away. */
  const change = (patch: Partial<NoteForm>) => {
    setForm(f => ({ ...f, ...patch }))
    // ML1: a result the AI made here was paid for and is in no box: it STAYS on the page (see `stale`); only the prompt is made again.
    if (madeHere(checked)) { setMessage(null); setCopyState('idle'); return }
    setDropped(droppedLine(result !== null || checked !== null, answer, dropped))
    setResult(null)
    setChecked(null)
    setShowPreview(false)
    setMessage(null)
    setPublished(null)
    setCopyState('idle')
  }
  // P-2 (D434): Find turns an ID, an address or title words into the note to write from.
  const finder = useContentSearch(apiBase, 'notes')
  const [chosen, setChosen] = useState<string | null>(null)
  const choose = (contentId: string, title: string) => {
    finder.clear()
    change({ sourceNoteId: contentId })
    setChosen(WORDING.findChosen(contentId, title))
  }
  const findSource = async () => {
    setChosen(null)
    const one = await finder.search(form.sourceNoteId)
    if (one) choose(one.contentId, one.title)
  }


  // PA5: words in the source box are no note yet (Find makes one of them), and an emptied date is no date: nothing is asked of the server for either.
  const sourceOpen = !sourceReady(form.sourceNoteId), dateOpen = needsDate(form) && !isDay(form.validAsAt)
  const ready = topicReady(form.topic) && !sourceOpen && !dateOpen
  const choices = noteChoicesOf(form)
  const choiceKey = ready ? JSON.stringify(choices) : ''
  const choiceNow = choiceKey

  const { prompt, error: promptError, again } = usePrompt<{ text: string; estimate: string; shortenEstimate: string }, NoteChoices>(apiBase, choiceKey, noteBodies.prompt)

  const onCopyPrompt = async () => {
    if (!prompt) return
    setCopyState((await copyText(prompt.text)) ? 'copied' : 'failed')
  }

  /** What an answer made here belongs to; it is kept under this until it is checked. */
  const keptKey = choiceNow
  const runCheck = async (from: NoteAnswer): Promise<NoteCheckResult | null> => {
    const res = await adminFetch(`${apiBase}/check`, jsonPost(noteBodies.check(choices, from)))
    if (!res.ok) {
      const next = afterFailedCheck(res, from.door)
      if (next === 'drop') paid.drop(keptKey)
      if (!res.signedOut) setMessage(next === 'keep' ? WORDING.checkNotMade : await failure(res))
      return null
    }
    const checkedResult = (await res.json()) as NoteCheckResult
    setResult(checkedResult)
    if (from.door === 'generate') paid.drop(keptKey)
    setChecked(from)
    setDropped(null)
    setMadeFor(choiceNow)
    setShowPreview(false)
    setPublished(null)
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
    if (!prompt) return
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
        const res = await adminFetch(`${apiBase}/generate`, jsonPost(noteBodies.generate(choices)))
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
        const again = await adminFetch(`${apiBase}/generate`, jsonPost(noteBodies.shorten(choices, raw)))
        if (!again.ok) {
          if (!again.signedOut) setMessage(WORDING.shortenFailed)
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

  const state = { busy: busy !== null, answer, result, checked, owner: form.owner }
  const running = isRunning(busy)
  const stale = isStale(checked, madeFor, choiceNow)
  /** ML1: a press that would throw away a result the AI made here asks first. */
  const orAskMade = (run: () => void, from: HTMLElement) => { if (madeHere(checked) && ask) ask(run, from, { text: WORDING.replaceMade, go: WORDING.replaceMadeGo }); else run() }

  const onPublish = async () => {
    if (stale || !checked || form.owner === '' || !canPublishNote(state)) return
    setMessage(null)
    setBusy('publishing')
    try {
      const res = await adminFetch(`${apiBase}/publish-note`, jsonPost(noteBodies.publish(choices, checked, form.owner)))
      if (!res.ok) {
        if (!res.signedOut) setMessage(await publishFailure(res))
        return
      }
      const done = publishedNoteOf(await res.json())
      if (!done) {
        setMessage(WORDING.publishUnsure)
        return
      }
      setPublished(done)
      setResult(null)
      setChecked(null)
      setAnswer('')
      setShowPreview(false)
    } catch {
      setMessage(WORDING.publishUnsure)
    } finally {
      setBusy(null)
    }
  }

  const guide = isGuide(form.type)
  const lines = result ? cardLines(result.card) : null

  // MH3: tell the Studio whether leaving would lose anything here.
  const held = holdsWork({ answer, checked: checked !== null, running: isRunning(busy) })
  const holdsPaid = held || paid.any
  useEffect(() => { onUnsaved?.(holdsPaid) }, [holdsPaid, onUnsaved])
  // MH4: tell the Studio when this tool has said something (an error, a result of a finished call), so its tab can carry a mark while it is hidden.
  const says = message !== null || promptError !== null || published !== null
  useEffect(() => { onSays?.(says) }, [says, onSays])

  return (
    <>
      <div className={CARD} style={C.card}>
        <h2 className={`${HEADING} mb-4`}>{WORDING.whatToMake}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <label htmlFor="cs-n-type" className={`${HEADING} block mb-1`}>{WORDING.typeLabel}</label>
            <select id="cs-n-type" className={FIELD} style={C.input} value={form.type}
              disabled={running} onChange={e => change({ type: e.target.value as NoteForm['type'] })}>
              {WORDING.typeOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="cs-n-topic" className={`${HEADING} block mb-1`}>{WORDING.topicLabel}</label>
            <input id="cs-n-topic" aria-describedby="cs-n-topic-help" className={FIELD} style={C.input} value={form.topic} maxLength={200}
              disabled={running} onChange={e => change({ topic: e.target.value })} />
            <p id="cs-n-topic-help" className="text-xs mt-1" style={C.muted}>{WORDING.topicHelp}</p>
            {form.topic.trim() !== '' && !topicReady(form.topic) && <p className={`${NOTE} mt-1`} style={C.warning}>{WORDING.topicNeeded}</p>}
          </div>
          <div>
            <label htmlFor="cs-n-subject" className={`${HEADING} block mb-1`}>{WORDING.subjectLabel}</label>
            <select id="cs-n-subject" aria-describedby="cs-n-subject-help" className={FIELD} style={C.input} value={subjectOf(form)}
              disabled={guide || running} onChange={e => change({ subject: e.target.value as NoteForm['subject'] })}>
              {subjectChoices(subjects).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p id="cs-n-subject-help" className="text-xs mt-1" style={C.muted}>{guide ? WORDING.guideSubjectHelp : WORDING.subjectHelp}</p>
          </div>
          <div>
            <label htmlFor="cs-n-level" className={`${HEADING} block mb-1`}>{WORDING.levelLabel}</label>
            <select id="cs-n-level" aria-describedby="cs-n-level-help" className={FIELD} style={C.input} value={form.level}
              disabled={running} onChange={e => change({ level: e.target.value as LevelId, module: '' })}>
              {levelChoices(subjects).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p id="cs-n-level-help" className="text-xs mt-1" style={C.muted}>{addedLevelName(form.level, subjects) ? WORDING.noteLevelTagged(addedLevelName(form.level, subjects)) : WORDING.noteLevelHelp}</p>
          </div>
          <div>
            <label htmlFor="cs-n-module" className={`${HEADING} block mb-1`}>{WORDING.moduleLabel}</label>
            <select id="cs-n-module" aria-describedby="cs-n-module-help" className={FIELD} style={C.input} value={moduleOpen(form.level) ? form.module : ''}
              disabled={!moduleOpen(form.level) || running} onChange={e => change({ module: e.target.value })}>
              <option value="">{WORDING.moduleNone}</option>
              {WORDING.moduleOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p id="cs-n-module-help" className="text-xs mt-1" style={C.muted}>{WORDING.moduleHelp}</p>
          </div>
          <div>
            <label htmlFor="cs-n-source" className={`${HEADING} block mb-1`}>{WORDING.sourceLabel}</label>
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <input id="cs-n-source" aria-describedby="cs-n-source-help" className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`} style={C.input} value={form.sourceNoteId} maxLength={300}
                disabled={running} onChange={e => { finder.clear(); setChosen(null); change({ sourceNoteId: e.target.value }) }}
                onKeyDown={e => { if (e.key === 'Enter' && !running && !finder.searching && form.sourceNoteId.trim() !== '') { e.preventDefault(); void findSource() } }} />
              <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={running || finder.searching || form.sourceNoteId.trim() === ''} onClick={() => void findSource()}>
                {finder.searching ? WORDING.finding : WORDING.findButton}
              </button>
              {form.sourceNoteId.trim() !== '' && (
                <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={running}
                  onClick={() => { finder.clear(); setChosen(null); change({ sourceNoteId: '' }) }}>{WORDING.planSearchClear}</button>
              )}
            </div>
            <p id="cs-n-source-help" className="text-xs mt-1" style={C.muted}>{WORDING.sourceHelp}</p>
            {chosen && <p className="text-xs mt-1" style={C.successText}>{chosen}</p>}
            {sourceOpen && !finder.searching && finder.message === null && finder.matches === null && <p className={`${NOTE} mt-1`} style={C.warning}>{WORDING.sourcePressFind}</p>}
            <Say text={finder.message} className="mt-1" />
            {finder.matches && (
              <MatchList matches={finder.matches} more={finder.more} disabled={running || finder.searching}
                onPick={m => choose(m.contentId, m.title)} />
            )}
          </div>
          <div>
            <label htmlFor="cs-n-owner" className={`${HEADING} block mb-1`}>{WORDING.ownerLabel}</label>
            {/* The owner is not part of the prompt, so choosing it keeps the answer and the check (D395). */}
            <select id="cs-n-owner" aria-describedby="cs-n-owner-help" required className={FIELD} style={C.input} value={form.owner}
              onChange={e => { setForm(f => ({ ...f, owner: e.target.value as NoteForm['owner'] })); setPublished(null) }}>
              <option value="" disabled>{WORDING.ownerChoose}</option>
              {WORDING.ownerOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p id="cs-n-owner-help" className="text-xs mt-1" style={C.muted}>{WORDING.ownerHelp}</p>
          </div>
          {needsDate(form) && (
            <div>
              <label htmlFor="cs-n-date" className={`${HEADING} block mb-1`}>{WORDING.validAsAtLabel}</label>
              <input id="cs-n-date" type="date" aria-describedby="cs-n-date-help" className={FIELD} style={C.input} value={form.validAsAt}
                disabled={running} onChange={e => change({ validAsAt: e.target.value })} />
              <p id="cs-n-date-help" className="text-xs mt-1" style={C.muted}>{WORDING.noteDateHelp}</p>
              {dateOpen && <p className={`${NOTE} mt-1`} style={C.warning}>{WORDING.validAsAtNeeded}</p>}
            </div>
          )}
        </div>

        <NotRead error={promptError} again={again} className="mb-3" />
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" className={BUTTON} style={C.active} disabled={!prompt || busy !== null} onClick={() => void onCopyPrompt()}>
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
            <p id="cs-n-copy-failed" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
            <textarea readOnly aria-labelledby="cs-n-copy-failed" className={`${FIELD} font-mono mt-2`} rows={6} style={C.input} value={prompt.text} />
          </>
        )}
        {busy === 'generating' && <p className="text-xs mt-2 text-white">{WORDING.writingNote}</p>}
        {busy === 'shortening' && <p className="text-xs mt-2 text-white">{WORDING.shortening}</p>}
      </div>

      <div className={CARD} style={C.card}>
        <label htmlFor="cs-n-answer" className={`${HEADING} block mb-3`}>{WORDING.pasteLabel}</label>
        <textarea id="cs-n-answer" className={`${FIELD} font-mono mb-3`} rows={8} style={C.input} value={answer}
          onChange={e => setAnswer(e.target.value)} />
        <button type="button" className={BUTTON} style={C.active} disabled={busy !== null || !ready} onClick={e => { if (answer.trim() === '') void onCheckPasted(); else orAskMade(() => void onCheckPasted(), e.currentTarget) }}>
          {busy === 'checking' ? WORDING.checking : WORDING.checkAnswer}
        </button>
        <Say text={message} className="mt-4" />
        {droppedNow(dropped, answer) && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{droppedNow(dropped, answer) === 'kept' ? WORDING.checkDroppedKept : WORDING.checkDropped}</p>}
        {stale && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{WORDING.resultStale}</p>}
      </div>

      {result && lines && (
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
              <h3 className={`${HEADING} mb-1`}>{WORDING.titleLabel}</h3>
              <p className="text-sm text-white mb-4">{result.preview.title}</p>
              <h3 className={`${HEADING} mb-1`}>{WORDING.whereLabel}</h3>
              <p className="text-sm mb-4 flex items-center gap-2 flex-wrap" style={C.muted}>
                <span>{whereLine(form, subjects)}</span>
                <span className="text-xs rounded-md px-2 py-0.5" style={C.idle}>{typeLabelOf(form.type)}</span>
              </p>
              <div className="flex items-center gap-2 flex-wrap mb-4">
                <button type="button" className={BUTTON} style={C.active} aria-expanded={showPreview} aria-controls="cs-n-preview"
                  onClick={() => setShowPreview(v => !v)}>
                  {showPreview ? WORDING.hidePreview : WORDING.previewPage}
                </button>
                <button type="button" className={BUTTON} style={C.success} disabled={stale || !canPublishNote(state)} onClick={() => void onPublish()}>
                  {busy === 'publishing' ? WORDING.publishing : WORDING.publish}
                </button>
              </div>
              {result.ready && form.owner === '' && <p className="rounded-xl p-3 mb-4 text-xs" style={C.warning}>{WORDING.ownerNeeded}</p>}
              {showPreview && (
                <div id="cs-n-preview" className="html-content bg-white rounded-xl p-6 mb-2">
                  <NotePreview sections={result.preview.sections} />
                </div>
              )}
            </>
          )}
        </div>
      )}

      <Say good news={published} text={published && (
        <p className="text-inherit">
          {WORDING.notePublished(published.contentId, ownerHome(published.owner))}{' '}
          <a href={published.path} target="_blank" rel="noopener noreferrer" className={`underline text-inherit ${FOCUS}`}>{WORDING.openPage}</a>
        </p>
      )} />
      <Heard text={busy === 'generating' ? WORDING.writingNote : busy === 'shortening' ? WORDING.shortening : lines ? `${lines.score}. ${lines.verdict}` : ''} />
    </>
  )
}
