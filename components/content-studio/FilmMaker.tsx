'use client'

// A film from published texts (C6, D2): choose the film and its texts, have the script written by either door, check it, read it with
// the source of every scene, and give it to the video maker. Nothing is saved on the site. All words come from WORDING; content is
// plain React text. State lives in memory only.
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, Clapperboard, ClipboardCopy, Download, Plus, Sparkles, X } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import type { FilmPreview } from '@/lib/content-studio/film'
import { LAYOUT_NAMES, WORDING } from '@/lib/content-studio/wording'
import { MatchList, useContentSearch } from './ContentSearch'
import { filmBodies, filmChoicesOf, MOST_TEXTS, newsFor, noteOf, textsFor, withText, type Chosen, type FilmKind, type FilmNews } from './film-view'
import { useKept } from './kept'
import Say, { Heard } from './Say'
import { NotRead } from './usePrompt'
import KeptLine from './KeptLine'
import { holdsWork, isRunning, madeHere, type Ask } from './leave'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from './styles'
import VideoLine, { useVideoLine } from './VideoLine'
import type { FilmVoiceId, VideoAnswer } from './video-view'
import { afterFailedCheck, cardLines, copyText, failure, generateFailure, jsonPost, londonToday, type CardView } from './view'

type Busy = null | 'checking' | 'generating' | 'production' | 'ordering'
interface FilmCheck { card: CardView; preview: FilmPreview | null; ready: boolean }
const PROMPT_WAIT_MS = 400

export default function FilmMaker({ apiBase, onUnsaved, onSays, ask }: { apiBase: string; onUnsaved?: (held: boolean) => void; onSays?: (says: boolean) => void; ask?: Ask }) {
  const [film, setFilm] = useState<FilmKind>('documentary')
  const [topic, setTopic] = useState('')
  const [chosen, setChosen] = useState<Chosen[]>([])
  const [oneNews, setOneNews] = useState('')
  const [news, setNews] = useState<FilmNews[] | null>(null)
  const [newsError, setNewsError] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [picked, setPicked] = useState('')
  const [addSays, setAddSays] = useState<string | null>(null)
  const [dateAsked, setDateAsked] = useState(false)
  const [validAsAt, setValidAsAt] = useState(() => londonToday(new Date()))
  const [prompt, setPrompt] = useState<{ text: string; estimate: string; key: string } | null>(null)
  const [promptError, setPromptError] = useState<string | null>(null)
  const [again, setAgain] = useState(0)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const paid = useKept<string>()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [result, setResult] = useState<FilmCheck | null>(null)
  const [checked, setChecked] = useState<VideoAnswer | null>(null)
  const [madeFor, setMadeFor] = useState('')
  const [showScript, setShowScript] = useState(false)
  // The owner's choice (D1250): a warm voice for a documentary, a quick one for a news film; what a person picks stays.
  const [chosenVoice, setChosenVoice] = useState<FilmVoiceId | null>(null), voice: FilmVoiceId = chosenVoice ?? (film === 'documentary' ? 'slow_fable' : 'bm_fable')
  const [given, setGiven] = useState<null | 'saved' | 'ordered'>(null)
  const [orderError, setOrderError] = useState<string | null>(null)
  const line = useVideoLine(apiBase)

  const choices = filmChoicesOf(film, topic, chosen, oneNews, dateAsked ? validAsAt : null)
  const key = choices ? JSON.stringify(choices) : ''
  const running = isRunning(busy), stale = checked !== null && madeFor !== key, ready = prompt !== null && prompt.key === key

  const lookNews = useCallback(async () => {
    setNewsError(null)
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(filmBodies.news()))
      if (res.signedOut) return
      if (!res.ok) { setNewsError(await failure(res)); return }
      setNews(((await res.json()) as { news: FilmNews[] }).news)
    } catch { setNewsError(WORDING.filmNotRead) }
  }, [apiBase])
  useEffect(() => { void lookNews() }, [lookNews])

  // The prompt follows the choices; a late answer to older choices is dropped.
  useEffect(() => {
    setPromptError(null); setCopyState('idle')
    if (!key) return
    let live = true
    const timer = setTimeout(() => { void (async () => {
      try {
        const res = await adminFetch(`${apiBase}/prompt`, jsonPost(filmBodies.prompt(JSON.parse(key))))
        if (!live || res.signedOut) return
        if (!res.ok) {
          const why = await failure(res)
          if (!live) return
          // A tax note asks for the date the rules are told as at: the field appears with today's date, and the prompt is asked for again. An emptied field is said.
          if (why === WORDING.validAsAtNeeded && !dateAsked) setDateAsked(true); else setPromptError(why)
          return
        }
        const made = (await res.json()) as { text: string; estimate: string }
        if (live) setPrompt({ ...made, key })
      } catch { if (live) setPromptError(WORDING.filmNotRead) }
    })() }, PROMPT_WAIT_MS)
    return () => { live = false; clearTimeout(timer) }
  }, [apiBase, key, again, dateAsked])

  const finder = useContentSearch(apiBase, 'notes')
  const add = (item: Chosen) => {
    const next = withText(listed, item)
    if (next) { setChosen(next); setTyped(''); setPicked(''); finder.clear(); setAddSays(null) } else setAddSays(listed.length >= MOST_TEXTS ? WORDING.filmFull : WORDING.filmAlready)
  }
  const findNote = async () => { setAddSays(null); const one = await finder.search(typed); if (one) add(noteOf(one)) }

  const dropGiven = () => { setGiven(null); setOrderError(null) }
  const runCheck = async (from: VideoAnswer) => {
    if (!choices) return
    const res = await adminFetch(`${apiBase}/check`, jsonPost(filmBodies.check(choices, from)))
    if (!res.ok) {
      const next = afterFailedCheck(res, from.door)
      if (next === 'drop') paid.drop(key)
      if (!res.signedOut) setMessage(next === 'keep' ? WORDING.checkNotMade : await failure(res))
      return
    }
    setResult((await res.json()) as FilmCheck)
    if (from.door === 'generate') paid.drop(key)
    setChecked(from); setMadeFor(key); setShowScript(false); dropGiven()
  }
  const onCheckPasted = async () => {
    setMessage(null)
    if (answer.trim() === '') { setMessage(WORDING.pasteFirst); return }
    setBusy('checking')
    try { await runCheck({ door: 'copy', answer }) } catch { setMessage(WORDING.somethingWrong) } finally { setBusy(null) }
  }
  const onGenerate = async () => {
    if (!ready || !choices) return
    setMessage(null); setResult(null); setChecked(null)
    let raw = paid.of(key), lost: string = raw === undefined ? WORDING.aiFailed : WORDING.checkNotMade
    setBusy(raw === undefined ? 'generating' : 'checking')
    try {
      // An answer that was paid for and never checked is checked now; nothing is asked again.
      if (raw === undefined) {
        const res = await adminFetch(`${apiBase}/generate`, jsonPost(filmBodies.generate(choices)))
        if (!res.ok) { if (!res.signedOut) setMessage(await generateFailure(res)); return }
        raw = ((await res.json()) as { raw: string }).raw
        paid.put(key, raw); lost = WORDING.checkNotMade; setBusy('checking')
      }
      await runCheck({ door: 'generate', answer: raw })
    } catch { setMessage(lost) } finally { setBusy(null) }
  }
  const usable = !running && busy === null && result?.ready === true && checked !== null && choices !== null && !stale
  const onFile = async () => {
    if (!usable || !choices || !checked) return
    setOrderError(null); setBusy('production')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(filmBodies.maker(choices, voice, checked)))
      if (!res.ok) { if (!res.signedOut) setOrderError(await failure(res)); return }
      const file = (await res.json()) as { name: string; text: string }, link = document.createElement('a'), address = URL.createObjectURL(new Blob([file.text], { type: 'application/json' }))
      link.href = address; link.download = file.name; document.body.appendChild(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(address), 10000)
      setGiven('saved')
    } catch { setOrderError(WORDING.somethingWrong) } finally { setBusy(null) }
  }
  const onOrder = async () => {
    if (!usable || !choices || !checked) return
    dropGiven(); setBusy('ordering')
    try {
      const res = await adminFetch(`${apiBase}/prompt`, jsonPost(filmBodies.order(choices, voice, checked)))
      // Without a sentence of the route nobody knows whether the order went out (PA5).
      if (!res.ok) { if (!res.signedOut) setOrderError(res.said ? await failure(res) : WORDING.lineMaybeOrdered); return }
      setGiven('ordered')
      // GitHub lists a new run a few seconds after the order.
      window.setTimeout(() => void line.look(), 6000)
    } catch { setOrderError(WORDING.lineMaybeOrdered) } finally { setBusy(null) }
  }

  const held = running || (given === null && holdsWork({ answer, checked: checked !== null }))
  const holdsPaid = held || paid.any
  useEffect(() => { onUnsaved?.(holdsPaid) }, [holdsPaid, onUnsaved])
  const says = message !== null || promptError !== null || orderError !== null || given !== null
  useEffect(() => { onSays?.(says) }, [says, onSays])
  /** A press that would throw away a script the AI made here, and that was paid for, asks first. */
  const orAsk = (run: () => void, from: HTMLElement) => { if (madeHere(checked) && held && ask) ask(run, from, { text: WORDING.replaceMade, go: WORDING.replaceMadeGo }); else run() }

  const lines = result ? cardLines(result.card) : null, fits = newsFor(film, news ?? []), documentary = film === 'documentary', several = documentary || film === 'news-round-up', listed = textsFor(film, chosen)
  const newsList = (id: string, value: string, set: (v: string) => void, label: string) => (
    <div>
      <label htmlFor={id} className={`${HEADING} block mb-1`}>{label}</label>
      {newsError ? (
        <NotRead error={newsError} again={() => void lookNews()} className="" />
      ) : news === null ? <p className="text-xs" style={C.muted}>{WORDING.filmNewsLoading}</p> : fits.length === 0 ? <p className="text-xs" style={C.muted}>{WORDING.filmNewsNone}</p> : (
        <select id={id} className={FIELD} style={C.input} value={value} disabled={running} onChange={e => set(e.target.value)}>
          <option value="">{WORDING.filmNewsPick}</option>
          {fits.map(n => <option key={n.id} value={n.id}>{`${n.title} · ${WORDING.filmNewsKind[n.kind]} · ${n.publishedOn}`}</option>)}
        </select>
      )}
    </div>
  )

  return (
    <>
      <div className={CARD} style={C.card}>
        <div className="mb-4">
          <label htmlFor="cs-f-kind" className={`${HEADING} block mb-1`}>{WORDING.filmKindLabel}</label>
          <select id="cs-f-kind" aria-describedby="cs-f-kind-help" className={FIELD} style={C.input} value={film} disabled={running} onChange={e => { setFilm(e.target.value as FilmKind); setOneNews(''); setAddSays(null) }}>
            {WORDING.filmKindOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <p id="cs-f-kind-help" className="text-xs mt-1" style={C.muted}>{WORDING.filmKindHelp[film]}</p>
        </div>
        {several ? (
          <>
            {documentary && <div className="mb-4">
              <label htmlFor="cs-f-topic" className={`${HEADING} block mb-1`}>{WORDING.filmTopicLabel}</label>
              <input id="cs-f-topic" aria-describedby="cs-f-topic-help" className={FIELD} style={C.input} value={topic} maxLength={200} disabled={running} onChange={e => setTopic(e.target.value)} />
              <p id="cs-f-topic-help" className="text-xs mt-1" style={C.muted}>{WORDING.filmTopicHelp}</p>
            </div>}
            <h2 className={`${HEADING} mb-1`}>{documentary ? WORDING.filmTextsLabel : WORDING.filmRoundLabel}</h2>
            <p className={HELP} style={C.muted}>{documentary ? WORDING.filmTextsHelp : WORDING.filmRoundHelp}</p>
            {listed.length > 0 && (
              <ul className="flex flex-col gap-2 mb-4" aria-label={WORDING.filmChosen}>
                {listed.map(t => (
                  <li key={t.id} className="flex items-center gap-3 flex-wrap px-4 py-3" style={C.row}>
                    <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white break-words">{t.title}</p><p className="text-xs font-mono break-all" style={C.muted}>{t.id}</p></div>
                    <button type="button" className={BUTTON} style={C.idle} disabled={running} aria-label={WORDING.filmRemove(t.title)} onClick={() => { setChosen(chosen.filter(x => x.id !== t.id)); setAddSays(null) }}><X size={14} />{WORDING.filmRemoveShort}</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
              {documentary && <div>
                <label htmlFor="cs-f-note" className={`${HEADING} block mb-1`}>{WORDING.filmNoteLabel}</label>
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <input id="cs-f-note" aria-describedby="cs-f-note-help" className={`${FIELD} min-w-0 sm:w-auto sm:flex-1`} style={C.input} value={typed} maxLength={300} disabled={running} onChange={e => { finder.clear(); setTyped(e.target.value) }}
                    onKeyDown={e => { if (e.key === 'Enter' && !finder.searching && typed.trim() !== '') { e.preventDefault(); void findNote() } }} />
                  <button type="button" className={`${BUTTON} shrink-0`} style={C.active} disabled={running || finder.searching || typed.trim() === ''} onClick={() => void findNote()}><Plus size={14} />{finder.searching ? WORDING.finding : WORDING.filmAdd}</button>
                </div>
                <p id="cs-f-note-help" className="text-xs mt-1" style={C.muted}>{WORDING.filmNoteHelp}</p>
              </div>}
              {newsList('cs-f-news-add', picked, id => { const n = fits.find(x => x.id === id); if (n) add({ id: n.id, title: n.title }) }, WORDING.filmNewsLabel)}
            </div>
            <Say text={finder.message} />
            {documentary && finder.matches && <MatchList matches={finder.matches} more={finder.more} disabled={running} onPick={m => add(noteOf(m))} />}
            <p role="status" className="text-xs" style={C.warningText}>{addSays ?? ''}</p>
          </>
        ) : newsList('cs-f-news', oneNews, setOneNews, WORDING.filmNewsOne)}
        {documentary && dateAsked && (
          <div className="mt-4 max-w-md">
            <label htmlFor="cs-f-date" className={`${HEADING} block mb-1`}>{WORDING.validAsAtLabel}</label>
            <input id="cs-f-date" type="date" aria-describedby="cs-f-date-help" className={FIELD} style={C.input} value={validAsAt} disabled={running} onChange={e => setValidAsAt(e.target.value)} />
            <p id="cs-f-date-help" className="text-xs mt-1" style={C.muted}>{WORDING.videoDateHelp}</p>
          </div>
        )}
        <NotRead error={choices ? promptError : null} again={() => setAgain(n => n + 1)} />
        {choices && !promptError && (
          <div className="mt-4">
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" className={BUTTON} style={C.active} disabled={!ready || busy !== null} onClick={() => void (async () => { if (prompt) setCopyState((await copyText(prompt.text)) ? 'copied' : 'failed') })()}><ClipboardCopy size={14} />{WORDING.copyPrompt}</button>
              <button type="button" className={BUTTON} style={C.idle} disabled={!ready || busy !== null} onClick={e => orAsk(() => void onGenerate(), e.currentTarget)}><Sparkles size={14} />{WORDING.generateHere}</button>
            </div>
            <p className="text-xs mt-2" style={C.muted}>{WORDING.copyHelp}</p>
            {ready && <p className="text-xs mt-1" style={C.muted}>{WORDING.generateHelp(prompt.estimate)}</p>}
            {ready && busy === null && paid.of(key) !== undefined && <KeptLine text={WORDING.answerKept} onLetGo={() => paid.drop(key)} ask={ask} />}
            {copyState === 'copied' && <p className="text-xs mt-2 flex items-center gap-1" style={C.successText}><Check size={12} aria-hidden="true" />{WORDING.copied}</p>}
            {copyState === 'failed' && prompt && (
              <>
                <p id="cs-f-copy-failed" className={`${NOTE} mt-2`} style={C.warning}>{WORDING.copyFailed}</p>
                <textarea readOnly aria-labelledby="cs-f-copy-failed" className={`${FIELD} font-mono mt-2`} rows={6} style={C.input} value={prompt.text} />
              </>
            )}
            {busy === 'generating' && <p className="text-xs mt-2 text-white">{WORDING.writingScript}</p>}
          </div>
        )}
      </div>

      {(choices || answer !== '' || checked) && (
        <div className={CARD} style={C.card}>
          <label htmlFor="cs-f-answer" className={`${HEADING} block mb-3`}>{WORDING.pasteLabel}</label>
          <textarea id="cs-f-answer" className={`${FIELD} font-mono mb-3`} rows={8} style={C.input} value={answer} onChange={e => setAnswer(e.target.value)} />
          <button type="button" className={BUTTON} style={C.active} disabled={busy !== null || !choices} onClick={e => { if (answer.trim() === '') void onCheckPasted(); else orAsk(() => void onCheckPasted(), e.currentTarget) }}>{busy === 'checking' ? WORDING.checking : WORDING.checkAnswer}</button>
          <Say text={message} className="mt-4" />
          {stale && <p className={`${NOTE} mt-4`} style={C.warning}>{WORDING.resultStale}</p>}
        </div>
      )}

      {result && lines && (
        <div className={CARD} style={C.card}>
          <div className="flex items-center gap-2 mb-2">
            {result.ready ? <CheckCircle2 size={16} style={C.successText} /> : <AlertTriangle size={16} style={C.warningText} />}
            <h2 className={HEADING}>{lines.score}</h2>
          </div>
          <p className={`${NOTE} mb-4`} style={result.ready ? C.success : C.warning}>{result.ready ? WORDING.filmReady : WORDING.notReady}</p>
          {[[lines.problemsTitle, lines.problems, 'text-white'], [lines.warningsTitle, lines.warnings, 'text-white']].map(([title, list, tone]) => (list as string[]).length > 0 && (
            <div key={title as string}>
              <h3 className={`${HEADING} mb-1`}>{title as string}</h3>
              <ul className={`list-disc pl-5 mb-4 text-xs ${tone as string}`}>{(list as string[]).map((p, i) => <li key={i}>{p}</li>)}</ul>
            </div>
          ))}
          <h3 className={`${HEADING} mb-1`}>{WORDING.notCheckedTitle}</h3>
          <ul className="list-disc pl-5 mb-4 text-xs" style={C.muted}>{lines.notChecked.map((p, i) => <li key={i}>{p}</li>)}</ul>
          {result.preview && (
            <>
              <p className="text-xs mb-3" style={C.muted}>{WORDING.scriptSummary(result.preview.scenes.length, result.preview.minutes)}</p>
              {([[WORDING.videoTitleLabel, result.preview.title], [WORDING.filmQuestionLabel, result.preview.question], [WORDING.thumbnailLabel, result.preview.thumbnailText], [WORDING.descriptionLabel, result.preview.description]] as const).map(([title, text]) => (
                <div key={title}><h3 className={`${HEADING} mb-1`}>{title}</h3><p className="text-sm text-white mb-3 whitespace-pre-line">{text}</p></div>
              ))}
              <h3 className={`${HEADING} mb-1`}>{WORDING.tagsLabel}</h3>
              <p className="text-xs mb-4" style={C.muted}>{result.preview.tags.join(' · ')}</p>
              <button type="button" className={`${BUTTON} mb-4`} style={C.active} aria-expanded={showScript} aria-controls="cs-f-script" onClick={() => setShowScript(v => !v)}>{showScript ? WORDING.hideScript : WORDING.showScript}</button>
              {showScript && (
                <ol id="cs-f-script" className="flex flex-col gap-3 mb-2">
                  {result.preview.scenes.map(scene => (
                    <li key={scene.id} className="rounded-xl p-4" style={C.input}>
                      <p className="text-xs font-bold mb-2" style={C.gold}>{WORDING.sceneHeading(scene.id, LAYOUT_NAMES[scene.layout] ?? scene.layout)}{scene.reading ? ` · ${WORDING.filmOurReading}` : ''}</p>
                      {scene.kicker.trim() !== '' && <p className="text-xs uppercase tracking-wide mb-1" style={C.muted}>{scene.kicker}</p>}
                      <p className="text-sm font-bold text-white">{scene.heading}</p>
                      {scene.subheading.trim() !== '' && <p className="text-xs text-white mb-1">{scene.subheading}</p>}
                      {scene.elements.length > 0 && <ul className="mt-2 mb-2 flex flex-col gap-1">{scene.elements.map(el => <li key={el.cue} className="text-xs text-white"><span style={C.gold}>{el.cue}</span> · <span className="font-bold">{el.title}</span>{el.title && el.text ? ' — ' : ''}{el.text}</li>)}</ul>}
                      {scene.sourceLine.map(s => <p key={s} className="text-xs break-words" style={C.muted}>{WORDING.filmSource}: {s}</p>)}
                      <p className="text-xs font-bold mt-2 mb-1" style={C.muted}>{WORDING.narrationLabel}</p>
                      <ol className="flex flex-col gap-1">{scene.narration.map((said, k) => <li key={k} className="text-xs" style={C.muted}><span style={C.gold}>{k}</span> · {said}</li>)}</ol>
                    </li>
                  ))}
                  <li className="text-xs" style={C.muted}>{WORDING.filmEnd}</li>
                </ol>
              )}
            </>
          )}
        </div>
      )}

      {result?.ready && (
        <div className={CARD} style={C.card}>
          <div className="flex items-center gap-2 mb-1"><Clapperboard size={16} style={C.gold} /><h2 className={HEADING}>{WORDING.makerTitle}</h2></div>
          <p className={HELP} style={C.muted}>{WORDING.makerHelp}</p>
          <div className="mb-4 max-w-md">
            <label htmlFor="cs-f-voice" className={`${HEADING} block mb-1`}>{WORDING.voiceLabel}</label>
            <select id="cs-f-voice" aria-describedby="cs-f-voice-help" className={FIELD} style={C.input} value={voice} disabled={running} onChange={e => { setChosenVoice(e.target.value as FilmVoiceId); dropGiven() }}>
              {WORDING.filmVoiceOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p id="cs-f-voice-help" className="text-xs mt-1" style={C.muted}>{WORDING.filmVoiceHelp}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {line.line?.on && <button type="button" className={BUTTON} style={C.success} disabled={!usable || given === 'ordered'} onClick={() => void onOrder()}><Clapperboard size={14} />{busy === 'ordering' ? WORDING.ordering : WORDING.orderNow}</button>}
            <button type="button" className={BUTTON} style={line.line?.on ? C.idle : C.success} disabled={!usable} onClick={() => void onFile()}><Download size={14} />{WORDING.makerFile}</button>
          </div>
          <p role="status" className="text-xs mt-2" style={C.successText}>{given === 'ordered' ? WORDING.filmOrdered : given === 'saved' ? WORDING.makerSaved : ''}</p>
          {orderError && <p role="alert" className={`${NOTE} mt-3`} style={C.danger}>{orderError}</p>}
          <p className={`${NOTE} mt-4`} style={C.warning}>{WORDING.listenFirst}</p>
          <p className="text-xs mt-3" style={C.muted}>{WORDING.videoNothingSaved}</p>
        </div>
      )}

      <Heard text={busy === 'generating' ? WORDING.writingScript : lines ? `${lines.score}. ${result?.ready ? WORDING.filmReady : WORDING.notReady}` : ''} />
      <VideoLine apiBase={apiBase} state={line} />
    </>
  )
}
