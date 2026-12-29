'use client'

// The "Video and podcast" tab (MV-1, D419): find a published study note, make
// its lesson script by either door, check it, read it, then copy the fixed
// production prompt for a Claude chat with a workspace, which makes the video
// and the upload pack. Nothing is saved on the site. All text comes from
// WORDING; content is plain React text. State lives in memory only.
import { useEffect, useState } from 'react'
import { droppedLine, droppedNow, holdsWork, isRunning, isStale, madeHere, type Ask, type Dropped } from './leave'
import { ClipboardCopy, Sparkles, Check, CheckCircle2, AlertTriangle, Clapperboard, Download } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { LAYOUT_NAMES, WORDING } from '@/lib/content-studio/wording'
import { MatchList, useContentSearch } from './ContentSearch'
import { useKept } from './kept'
import KeptLine from './KeptLine'
import type { AskAct } from './useAsk'
import PodcastDesk, { PublishEpisode, useHolding, usePodcastDesk } from './PodcastDesk'
import VideoLine, { useVideoLine } from './VideoLine'
import VideoRecord from '@/components/content-studio/VideoRecord'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from './styles'
import { bodies, cardLines, copyText, failure, afterFailedCheck, generateFailure, foundLine, isNoteId, jsonPost, levelChoices, londonToday, type CardView, type LevelId, type NoteInfo } from './view'
import type { Subject } from '@/lib/subjects-rules'
import {
  canMakeProduction,
  canMakeVideo,
  videoBodies,
  videoChoicesOf,
  type VideoAnswer,
  type VideoLengthId,
  type VoiceId,
  voiceFor,
  hasProduction, narrationFor,
} from './video-view'

type Busy = null | 'finding' | 'checking' | 'generating' | 'production' | 'ordering'

interface Scene {
  id: number
  layout: string
  kicker: string
  heading: string
  subheading: string
  elements: { cue: number; title: string; text: string }[]
  narration: string[]
}
interface VideoPreview { title: string; thumbnailText: string; description: string; tags: string[]; minutes: number; scenes: Scene[] }
interface VideoCheck { card: CardView; preview: VideoPreview | null; ready: boolean }

const PROMPT_WAIT_MS = 400

export default function VideoMaker({ apiBase, subjects = null, onUnsaved, onPodcast, onSays, ask, askAct }: { apiBase: string; subjects?: readonly Subject[] | null; onUnsaved?: (held: boolean) => void; /** C4: the podcast's texts hold words that are not saved. */ onPodcast?: (held: boolean) => void; onSays?: (says: boolean) => void; ask?: Ask; askAct?: AskAct }) {
  const [typed, setTyped] = useState('')
  const [dropped, setDropped] = useState<Dropped>(null)
  // ML1: the choices the result on the page was made for.
  const [madeFor, setMadeFor] = useState('')
  const [note, setNote] = useState<NoteInfo | null>(null)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [level, setLevel] = useState<LevelId>('acca')
  const [videoLength, setVideoLength] = useState<VideoLengthId>('standard')
  const [validAsAt, setValidAsAt] = useState(() => londonToday(new Date()))
  const [prompt, setPrompt] = useState<{ text: string; estimate: string } | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  // The AI's answer made here (and paid for), until its check is made (kept.ts).
  const paid = useKept<string>()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<VideoCheck | null>(null)
  const [checked, setChecked] = useState<VideoAnswer | null>(null)
  const [showScript, setShowScript] = useState(false)
  const [picked, setPicked] = useState<VoiceId | null>(null), voice = picked ?? voiceFor(level, subjects)
  const [recordHeld, setRecordHeld] = useState(false)
  const [production, setProduction] = useState<{ text: string; state: 'copied' | 'failed' } | null>(null)

  // The maker's file, once it is saved: like a copied production prompt, it holds the script outside this page.
  const [saved, setSaved] = useState(false)
  const [ordered, setOrdered] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)
  const made = useVideoLine(apiBase)
  const podcast = usePodcastDesk(apiBase)
  const holdPodcast = useHolding(onPodcast)
  const dropMade = () => { setProduction(null); setSaved(false); setOrdered(false); setOrderError(null) }

  const clearMade = () => {
    setPrompt(null)
    setAnswer('')
    setResult(null)
    setChecked(null)
    setShowScript(false)
    setMessage(null)
    setCopyState('idle')
    dropMade()
    setDropped(null)
  }
  /** MH4: a change of a CHOICE keeps the text in the paste box (it is the owner's own); only what was made from the old choices goes, and one line says so. */
  const choiceChanged = () => {
    // ML1: a result the AI made here was paid for and is in no box: it STAYS on the page (see `stale`); only the prompt is made again.
    // MM1: the production copy was made of the OLD choices: it goes, so the maker holds the script again and the next "Generate here" asks.
    if (madeHere(checked)) { setPrompt(null); setMessage(null); setCopyState('idle'); dropMade(); return }
    const kept = answer
    const line = droppedLine(result !== null || checked !== null, kept, dropped)
    clearMade()
    setAnswer(kept)
    setDropped(line)
  }

  const choices = note ? videoChoicesOf(note, level, videoLength, validAsAt) : null
  const choiceNow = choices ? JSON.stringify(choices) : ''
  const choiceKey = choices ? JSON.stringify(choices) : ''

  useEffect(() => {
    if (!choiceKey) return
    let live = true
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await adminFetch(`${apiBase}/prompt`, jsonPost(videoBodies.prompt(JSON.parse(choiceKey))))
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

  const find = async (id: string) => {
    clearMade()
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
  const finder = useContentSearch(apiBase, 'notes-and-lessons')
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
  const keptKey = choiceNow
  const runCheck = async (from: VideoAnswer) => {
    if (!choices) return
    const res = await adminFetch(`${apiBase}/check`, jsonPost(videoBodies.check(choices, from)))
    if (!res.ok) {
      const next = afterFailedCheck(res, from.door)
      if (next === 'drop') paid.drop(keptKey)
      if (!res.signedOut) setMessage(next === 'keep' ? WORDING.checkNotMade : await failure(res))
      return
    }
    setResult((await res.json()) as VideoCheck)
    if (from.door === 'generate') paid.drop(keptKey)
    setChecked(from)
    setDropped(null)
    setMadeFor(choiceNow)
    setShowScript(false)
    dropMade()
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
        const res = await adminFetch(`${apiBase}/generate`, jsonPost(videoBodies.generate(choices)))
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

  const state = { busy: busy !== null, answer, ready: result?.ready === true, checked }
  const running = isRunning(busy)
  const stale = isStale(checked, madeFor, choiceNow)
  /** ML1: a press that would throw away a result the AI made here asks first. M64: only while this maker holds work — once the production copy is copied it holds none, and a question about a part that holds nothing is taken away at once (the press did nothing). */
  const orAskMade = (run: () => void, from: HTMLElement) => { if (madeHere(checked) && held && ask) ask(run, from, { text: WORDING.replaceMade, go: WORDING.replaceMadeGo }); else run() }

  const onCopyProduction = async () => {
    if (stale || !choices || !checked || !canMakeProduction(state)) return
    setMessage(null)
    setBusy('production')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(videoBodies.production(choices, voice, checked)))
      if (!res.ok) {
        if (!res.signedOut) setMessage(await failure(res))
        return
      }
      const text = ((await res.json()) as { text: string }).text
      setProduction({ text, state: (await copyText(text)) ? 'copied' : 'failed' })
    } catch {
      setMessage(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }

  const onMakerFile = async () => {
    if (stale || !choices || !checked || !canMakeProduction(state)) return
    setMessage(null)
    setBusy('production')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(videoBodies.maker(choices, voice, checked)))
      if (!res.ok) {
        if (!res.signedOut) setMessage(await failure(res))
        return
      }
      const file = (await res.json()) as { name: string; text: string }
      const link = document.createElement('a'), address = URL.createObjectURL(new Blob([file.text], { type: 'application/json' }))
      link.href = address
      link.download = file.name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(address), 10000)
      setSaved(true)
    } catch {
      setMessage(WORDING.somethingWrong)
    } finally {
      setBusy(null)
    }
  }

  const onOrder = async () => {
    if (stale || !choices || !checked || !canMakeProduction(state)) return
    setOrderError(null)
    setOrdered(false)
    setBusy('ordering')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(videoBodies.order(choices, voice, checked)))
      if (!res.ok) {
        if (!res.signedOut) setOrderError(await failure(res))
        return
      }
      setOrdered(true)
      // GitHub lists a new run a few seconds after the order.
      window.setTimeout(() => void made.look(), 6000)
    } catch {
      setOrderError(WORDING.lineMaybeOrdered)
    } finally {
      setBusy(null)
    }
  }

  const lines = result ? cardLines(result.card) : null
  const usable = canMakeVideo(note)

  // MH3: tell the Studio whether leaving would lose anything here.
  const held = isRunning(busy) || recordHeld || (production?.state !== 'copied' && !saved && !ordered && holdsWork({ answer, checked: checked !== null }))
  const holdsPaid = held || paid.any
  useEffect(() => { onUnsaved?.(holdsPaid) }, [holdsPaid, onUnsaved])
  // MH4: tell the Studio when this tool has said something (an error, a result of a finished call), so its tab can carry a mark while it is hidden.
  const says = message !== null || noteError !== null || production !== null || saved || ordered
  useEffect(() => { onSays?.(says) }, [says, onSays])
  // MH4: a press that would replace work this tool holds asks first, through the Studio's ONE question.
  const orAsk = (run: () => void, from?: HTMLElement | null) => { if (held && ask) ask(run, from); else run() }

  return (
    <>
      <div className={CARD} style={C.card}>
        <label htmlFor="cs-v-note" className={`${HEADING} block mb-1`}>{WORDING.sourceBoxTitle}</label>
        <p id="cs-v-note-help" className={HELP} style={C.muted}>{WORDING.videoHelp}</p>
        <div className="flex items-center gap-2 mb-3 flex-wrap sm:flex-nowrap">
          <input id="cs-v-note" aria-describedby="cs-v-note-help" className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`} style={C.input} value={typed} maxLength={300}
            onChange={e => { finder.clear(); setTyped(e.target.value) }}
            onKeyDown={e => { if (e.key === 'Enter' && busy === null && !finder.searching && typed.trim() !== '') { e.preventDefault(); orAsk(() => void findOrSearch(typed), e.currentTarget) } }} />
          <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.active} disabled={busy !== null || finder.searching || typed.trim() === ''} onClick={e => orAsk(() => void findOrSearch(typed), e.currentTarget)}>
            {busy === 'finding' || finder.searching ? WORDING.finding : WORDING.findNote}
          </button>
          {typed.trim() !== '' && (
            <button type="button" className={`${BUTTON} shrink-0 whitespace-nowrap`} style={C.idle} disabled={busy !== null}
              onClick={e => orAsk(() => { finder.clear(); setTyped(''); clearMade(); setNote(null); setNoteError(null) }, e.currentTarget)}>{WORDING.planSearchClear}</button>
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
            <p className="text-xs mb-4" style={C.successText}>{foundLine(note)}</p>
            {!usable && <p className="rounded-xl p-3 text-xs" style={C.danger}>{WORDING.videoEthioTaxParked}</p>}
          </>
        )}
        {note && usable && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label htmlFor="cs-v-length" className={`${HEADING} block mb-1`}>{WORDING.videoLengthLabel}</label>
                <select id="cs-v-length" aria-describedby="cs-v-length-help" className={FIELD} style={C.input} value={videoLength}
                  disabled={running} onChange={e => { setVideoLength(e.target.value as VideoLengthId); choiceChanged() }}>
                  {WORDING.videoLengthOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                <p id="cs-v-length-help" className="text-xs mt-1" style={C.muted}>{WORDING.videoLengthHelp}</p>
              </div>
              <div>
                <label htmlFor="cs-v-level" className={`${HEADING} block mb-1`}>{WORDING.levelLabel}</label>
                <select id="cs-v-level" aria-describedby="cs-v-level-help" className={FIELD} style={C.input} value={level}
                  disabled={running} onChange={e => { setLevel(e.target.value as LevelId); choiceChanged() }}>
                  {levelChoices(subjects).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                <p id="cs-v-level-help" className="text-xs mt-1" style={C.muted}>{WORDING.videoLevelHelp}</p>
              </div>
              {note.needsValidAsAt && (
                <div>
                  <label htmlFor="cs-v-date" className={`${HEADING} block mb-1`}>{WORDING.validAsAtLabel}</label>
                  <input id="cs-v-date" type="date" aria-describedby="cs-v-date-help" className={FIELD} style={C.input} value={validAsAt}
                    disabled={running} onChange={e => { setValidAsAt(e.target.value); choiceChanged() }} />
                  <p id="cs-v-date-help" className="text-xs mt-1" style={C.muted}>{WORDING.videoDateHelp}</p>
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
            {prompt && <p className="text-xs mt-1" style={C.muted}>{WORDING.generateHelp(prompt.estimate)}</p>}
            {prompt && busy === null && paid.of(keptKey) !== undefined && <KeptLine text={WORDING.answerKept} onLetGo={() => paid.drop(keptKey)} ask={ask} />}
            {copyState === 'copied' && <p className="text-xs mt-2 flex items-center gap-1" style={C.successText}><Check size={12} aria-hidden="true" />{WORDING.copied}</p>}
            {copyState === 'failed' && prompt && (
              <>
                <p id="cs-v-copy-failed" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
                <textarea readOnly aria-labelledby="cs-v-copy-failed" className={`${FIELD} font-mono mt-2`} rows={6} style={C.input} value={prompt.text} />
              </>
            )}
            {busy === 'generating' && <p className="text-xs mt-2 text-white">{WORDING.writingScript}</p>}
          </>
        )}
      </div>

      {note && usable && (
        <div className={CARD} style={C.card}>
          <label htmlFor="cs-v-answer" className={`${HEADING} block mb-3`}>{WORDING.pasteLabel}</label>
          <textarea id="cs-v-answer" className={`${FIELD} font-mono mb-3`} rows={8} style={C.input} value={answer}
            onChange={e => setAnswer(e.target.value)} />
          <button type="button" className={BUTTON} style={C.active} disabled={busy !== null} onClick={e => { if (answer.trim() === '') void onCheckPasted(); else orAskMade(() => void onCheckPasted(), e.currentTarget) }}>
            {busy === 'checking' ? WORDING.checking : WORDING.checkAnswer}
          </button>
          {message && <p className="rounded-xl p-3 mt-4 text-xs" style={C.danger}>{message}</p>}
          {droppedNow(dropped, answer) && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{droppedNow(dropped, answer) === 'kept' ? WORDING.checkDroppedKept : WORDING.checkDropped}</p>}
          {stale && <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{WORDING.resultStale}</p>}
        </div>
      )}

      {note && usable && result && lines && (
        <div className={CARD} style={C.card}>
          <div className="flex items-center gap-2 mb-2">
            {result.ready ? <CheckCircle2 size={16} style={C.successText} /> : <AlertTriangle size={16} style={C.warningText} />}
            <h2 className={HEADING}>{lines.score}</h2>
          </div>
          <p className="rounded-xl p-3 mb-4 text-xs" style={result.ready ? C.success : C.warning}>{result.ready ? WORDING.scriptReady : WORDING.notReady}</p>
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
          {result.preview && (
            <>
              <p className="text-xs mb-3" style={C.muted}>{WORDING.scriptSummary(result.preview.scenes.length, result.preview.minutes)}</p>
              <h3 className={`${HEADING} mb-1`}>{WORDING.videoTitleLabel}</h3>
              <p className="text-sm text-white mb-3">{result.preview.title}</p>
              {result.preview.thumbnailText !== '' && <h3 className={`${HEADING} mb-1`}>{WORDING.thumbnailLabel}</h3>}
              {result.preview.thumbnailText !== '' && <p className="text-sm text-white mb-3">{result.preview.thumbnailText}</p>}
              <h3 className={`${HEADING} mb-1`}>{WORDING.descriptionLabel}</h3>
              <p className="text-xs text-white mb-3 whitespace-pre-line">{result.preview.description}</p>
              <h3 className={`${HEADING} mb-1`}>{WORDING.tagsLabel}</h3>
              <p className="text-xs mb-4" style={C.muted}>{result.preview.tags.join(' · ')}</p>
              <button type="button" className={`${BUTTON} mb-4`} style={C.active} aria-expanded={showScript} aria-controls="cs-v-script" onClick={() => setShowScript(v => !v)}>
                {showScript ? WORDING.hideScript : WORDING.showScript}
              </button>
              {showScript && (
                <ol id="cs-v-script" className="flex flex-col gap-3 mb-2">
                  {result.preview.scenes.map(scene => (
                    <li key={scene.id} className="rounded-xl p-4" style={C.input}>
                      <p className="text-xs font-bold mb-2" style={C.gold}>{WORDING.sceneHeading(scene.id, LAYOUT_NAMES[scene.layout] ?? scene.layout)}</p>
                      {scene.kicker.trim() !== '' && <p className="text-xs uppercase tracking-wide mb-1" style={C.muted}>{scene.kicker}</p>}
                      <p className="text-sm font-bold text-white">{scene.heading}</p>
                      {scene.subheading.trim() !== '' && <p className="text-xs text-white mb-1">{scene.subheading}</p>}
                      {scene.elements.length > 0 && (
                        <ul className="mt-2 mb-2 flex flex-col gap-1">
                          {scene.elements.map(el => (
                            <li key={el.cue} className="text-xs text-white"><span style={C.gold}>{el.cue}</span> · <span className="font-bold">{el.title}</span>{el.title && el.text ? ' — ' : ''}{el.text}</li>
                          ))}
                        </ul>
                      )}
                      <p className="text-xs font-bold mt-2 mb-1" style={C.muted}>{WORDING.narrationLabel}</p>
                      <ol className="flex flex-col gap-1">
                        {scene.narration.map((line, k) => (
                          <li key={k} className="text-xs" style={C.muted}><span style={C.gold}>{k}</span> · {line}</li>
                        ))}
                      </ol>
                    </li>
                  ))}
                  <li className="text-xs" style={C.muted}>{videoLength === 'episode' ? WORDING.endCardEpisode : videoLength === 'upright' ? WORDING.endCardUpright : WORDING.endCardNote}</li>
                </ol>
              )}
            </>
          )}
        </div>
      )}

      {note && usable && result?.ready && (
        <div className={CARD} style={C.card}>
          <div className="flex items-center gap-2 mb-1">
            <Clapperboard size={16} style={C.gold} />
            <h2 className={HEADING}>{WORDING.makerTitle}</h2>
          </div>
          <p className={HELP} style={C.muted}>{WORDING.makerHelp}</p>
          <div className="mb-4 max-w-md">
            <label htmlFor="cs-v-voice" className={`${HEADING} block mb-1`}>{WORDING.voiceLabel}</label>
            <select id="cs-v-voice" aria-describedby="cs-v-voice-help" className={FIELD} style={C.input} value={voice} disabled={running}
              onChange={e => { setPicked(e.target.value as VoiceId); dropMade() }}>
              {WORDING.videoVoiceOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p id="cs-v-voice-help" className="text-xs mt-1" style={C.muted}>{videoLength === 'episode' ? WORDING.voiceHelpEpisode : WORDING.voiceHelp}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {made.line?.on && (
              <button type="button" className={BUTTON} style={C.success} disabled={stale || ordered || !canMakeProduction(state)} onClick={() => void onOrder()}>
                <Clapperboard size={14} />{busy === 'ordering' ? WORDING.ordering : WORDING.orderNow}
              </button>
            )}
            <button type="button" className={BUTTON} style={made.line?.on ? C.idle : C.success} disabled={stale || !canMakeProduction(state)} onClick={() => void onMakerFile()}>
              <Download size={14} />{WORDING.makerFile}
            </button>
          </div>
          <p role="status" className="text-xs mt-2" style={C.successText}>{ordered ? WORDING.ordered : saved ? WORDING.makerSaved : ''}</p>
          {orderError && <p role="alert" className="rounded-xl p-3 mt-3 text-xs" style={C.danger}>{orderError}</p>}
          {hasProduction(videoLength) && (
            <>
              <h3 className={`${HEADING} mt-4 mb-1`}>{WORDING.productionTitle}</h3>
              <p className={HELP} style={C.muted}>{WORDING.productionHelp}</p>
              <button type="button" className={BUTTON} style={C.idle} disabled={stale || !canMakeProduction(state)} onClick={() => void onCopyProduction()}>
                <ClipboardCopy size={14} />{WORDING.copyProduction}
              </button>
            </>
          )}
          {production?.state === 'copied' && <p className="text-xs mt-2 flex items-center gap-1" style={C.successText}><Check size={12} aria-hidden="true" />{WORDING.copied}</p>}
          {production?.state === 'failed' && (
            <>
              <p id="cs-v-production-failed" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
              <textarea readOnly aria-labelledby="cs-v-production-failed" className={`${FIELD} font-mono mt-2`} rows={6} style={C.input} value={production.text} />
            </>
          )}
          <p className="rounded-xl p-3 mt-4 text-xs" style={C.warning}>{WORDING.listenFirst}</p>
          <p className="text-xs mt-3" style={C.muted}>{WORDING.videoNothingSaved}</p>
        </div>
      )}

      {note && usable && <VideoRecord key={note.contentId} apiBase={apiBase} noteId={note.contentId} script={narrationFor(videoLength, result?.preview?.scenes)} onHeld={setRecordHeld} ask={ask} askAct={askAct ?? (run => run())} />}

      <VideoLine apiBase={apiBase} state={made} askAct={askAct} publish={askAct && (v => <PublishEpisode apiBase={apiBase} video={v} on={podcast.desk?.on === true} askAct={askAct} onHeld={holdPodcast} onDone={() => void podcast.look()} />)} />
      {askAct && <PodcastDesk apiBase={apiBase} state={podcast} askAct={askAct} onHeld={holdPodcast} />}
    </>
  )
}
