'use client'

// The podcast's desk in the Studio's Video tab (release C4): the box that publishes a finished episode of the video maker, and
// the list of the episodes that stand, with their texts to put right and the way to take one off. State lives in memory only;
// every word of it is in DESK_WORDING; what changes the site asks through the page's ONE question first.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCopy, Podcast, RefreshCw } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import type { MadeVideo } from '@/lib/content-studio/video-line'
import type { DeskEpisode } from '@/lib/podcast/admin'
import { wordsOf } from '@/lib/media-video'
import { FEED_URL, NOTES_AT_MOST, SEASON_MOST, TITLE_MOST, TRANSCRIPT_MOST, episodePath, packOf } from '@/lib/podcast/episode'
import { DESK_WORDING as W } from '@/lib/podcast/wording'
import { fileAddress } from './VideoLine'
import { changed, episodeFiles, factsOf, lacking, type Desk, type Texts } from './podcast-view'
import { BUTTON, C, CARD, FIELD, HEADING, HELP, NOTE } from './styles'
import type { AskAct } from './useAsk'
import { copyText } from './view'

const SITE = 'https://accountingbody.com'
export interface DeskState { desk: Desk | null; failed: boolean; busy: boolean; look: () => Promise<void> }
export function usePodcastDesk(apiBase: string): DeskState {
  const [desk, setDesk] = useState<Desk | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const look = useCallback(async () => {
    setBusy(true); setFailed(false)
    try {
      const res = await adminFetch(`${apiBase}/podcast`)
      if (res.signedOut) return
      if (res.ok) setDesk(await res.json() as Desk); else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }, [apiBase])
  useEffect(() => { void look() }, [look])
  return { desk, failed, busy, look }
}

type Said = { good: boolean; text: string } | null
/** One order to the desk: what came back, or the sentence that says why nothing did. */
async function send(apiBase: string, body: unknown): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const res = await adminFetch(`${apiBase}/podcast`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const answer = await res.json() as Record<string, unknown>
    return res.ok ? { ok: true, body: answer } : { ok: false, error: typeof answer.error === 'string' ? answer.error : W.somethingWrong }
  } catch {
    return { ok: false, error: W.somethingWrong }
  }
}
function Say({ said }: { said: Said }) {
  return <div aria-live="polite">{said && <p className={`${NOTE} my-3 flex items-start gap-2`} style={said.good ? C.success : C.danger}>{said.good ? <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" /> : <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />}<span>{said.text}</span></p>}</div>
}

function Boxes({ id, texts, off, onChange }: { id: string; texts: Texts; off: boolean; onChange: (t: Texts) => void }) {
  const box = (key: keyof Texts, label: string, help: string, rows: number, most: number) => (
    <div>
      <label htmlFor={`${id}-${key}`} className={`${HEADING} block mb-1`}>{label}</label>
      <p id={`${id}-${key}-help`} className={HELP} style={C.muted}>{help}</p>
      {rows === 1
        ? <input id={`${id}-${key}`} aria-describedby={`${id}-${key}-help`} type="text" autoComplete="off" maxLength={most} className={FIELD} style={C.input} value={texts[key]} disabled={off} onChange={e => onChange({ ...texts, [key]: e.target.value })} />
        : <textarea id={`${id}-${key}`} aria-describedby={`${id}-${key}-help`} rows={rows} maxLength={most} className={FIELD} style={C.input} value={texts[key]} disabled={off} onChange={e => onChange({ ...texts, [key]: e.target.value })} />}
    </div>
  )
  return <div className="flex flex-col gap-4 my-3">{box('title', W.titleLabel, W.titleHelp, 1, TITLE_MOST)}{box('season', W.seasonLabel, W.seasonHelp, 1, SEASON_MOST)}{box('notes', W.notesLabel, W.notesHelp, 10, NOTES_AT_MOST)}{box('transcript', W.transcriptLabel, W.transcriptHelp, 10, TRANSCRIPT_MOST)}</div>
}
const WRONG: Readonly<Record<keyof Texts, string>> = { title: W.badTitle, notes: W.badNotes, transcript: W.badTranscript, season: W.badSeason }

/** Who holds words that are not saved, by name: true while anybody does. */
export function useHolding(onHeld?: (held: boolean) => void): (id: string, held: boolean) => void {
  const [holding, setHolding] = useState<readonly string[]>([])
  useEffect(() => { onHeld?.(holding.length > 0) }, [holding, onHeld])
  return useCallback((id, held) => setHolding(h => (h.includes(id) === held ? h : held ? [...h, id] : h.filter(x => x !== id))), [])
}

/** Beside a finished episode of the maker: its texts, read from the maker's own files, and the press that publishes it. */
export function PublishEpisode({ apiBase, video, on, askAct, onHeld, onDone }: { apiBase: string; video: MadeVideo; on: boolean; askAct: AskAct; onHeld: (id: string, held: boolean) => void; onDone: () => void }) {
  const files = episodeFiles(video), id = `pd-${video.name}`
  const [read, setRead] = useState<Texts | null>(null)
  const [texts, setTexts] = useState<Texts | null>(null)
  const [busy, setBusy] = useState<null | 'reading' | 'publishing'>(null)
  const [said, setSaid] = useState<Said>(null)
  const held = busy === 'publishing' || (read !== null && texts !== null && changed(read, texts))
  useEffect(() => { onHeld(id, held) }, [id, held, onHeld])
  useEffect(() => () => onHeld(id, false), [id, onHeld])
  // The focus goes into the box when it opens, and back to its button when it closes.
  const opened = texts !== null, was = useRef(false)
  useEffect(() => { if (opened !== was.current) { was.current = opened; document.getElementById(opened ? `${id}-title` : `${id}-open`)?.focus() } }, [opened, id])
  if (!files || !on) return null
  const textOf = async (file: number): Promise<string | null> => {
    const res = await adminFetch(fileAddress(apiBase, file), undefined, { expect: 'file' })
    return res.ok && !res.signedOut ? (await res.blob()).text() : null
  }
  const onOpen = async () => {
    setBusy('reading'); setSaid(null)
    try {
      const [pack, spoken, place] = await Promise.all([textOf(files.pack), textOf(files.transcript), adminFetch(`${apiBase}/podcast?film=${encodeURIComponent(video.tag)}`)])
      const parts = pack === null ? null : packOf(pack), transcript = spoken !== null && files.captions ? wordsOf(spoken) : spoken
      if (place.signedOut) return
      if (!place.ok) { const told = await place.json().catch(() => null) as { error?: unknown } | null; setSaid({ good: false, text: typeof told?.error === 'string' ? told.error : W.noFile }); return }
      if (parts && transcript !== null) { const t = { ...parts, transcript: transcript.trim(), season: String(((await place.json()) as { season?: unknown }).season ?? '') }; setRead(t); setTexts(t) } else setSaid({ good: false, text: W.noFile })
    } catch {
      setSaid({ good: false, text: W.noFile })
    } finally {
      setBusy(null)
    }
  }
  const onPublish = async () => {
    if (!texts) return
    setBusy('publishing'); setSaid(null)
    const done = await send(apiBase, { action: 'publish', file: files.sound, ...texts })
    setBusy(null)
    if (!done.ok) { setSaid({ good: false, text: done.error }); onDone(); return }
    setRead(null); setTexts(null); setSaid({ good: true, text: W.done(String(done.body.title ?? texts.title)) }); onDone()
  }
  return (
    <div className="mb-3">
      {!texts && <button id={`${id}-open`} type="button" className={BUTTON} style={C.active} disabled={busy !== null} onClick={() => void onOpen()}><Podcast size={14} aria-hidden="true" />{busy === 'reading' ? W.reading : W.open}</button>}
      {texts && (
        <>
          <Boxes id={id} texts={texts} off={busy !== null} onChange={setTexts} />
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" className={BUTTON} style={C.active} disabled={busy !== null} onClick={e => { const wrong = lacking(texts); if (wrong) { setSaid({ good: false, text: WRONG[wrong] }); document.getElementById(`${id}-${wrong}`)?.focus(); return } askAct(() => void onPublish(), e.currentTarget, { text: W.ask, go: W.yes, stay: W.stay }) }}><Podcast size={14} aria-hidden="true" />{W.publish}</button>
            <button type="button" className={BUTTON} style={C.idle} disabled={busy !== null} onClick={() => { setTexts(null); setRead(null); setSaid(null) }}>{W.close}</button>
          </div>
          {busy === 'publishing' && <p role="status" className="text-xs mt-2 text-white">{W.publishing}</p>}
        </>
      )}
      <Say said={said} />
    </div>
  )
}

function One({ apiBase, episode, askAct, onHeld, onDone, onGone }: { /** Its row leaves the list, so what was done is said above the list. */ onGone: (text: string) => void; apiBase: string; episode: DeskEpisode; askAct: AskAct; onHeld: (id: string, held: boolean) => void; onDone: () => Promise<void> }) {
  const saved: Texts = { title: episode.title, notes: episode.notes, transcript: episode.transcript, season: episode.season?.name ?? '' }
  const [texts, setTexts] = useState<Texts | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<Said>(null)
  const held = texts !== null && changed(saved, texts)
  useEffect(() => { onHeld(episode.id, held) }, [episode.id, held, onHeld])
  useEffect(() => () => onHeld(episode.id, false), [episode.id, onHeld])
  const act = async (body: unknown, done: (answer: Record<string, unknown>) => Said) => {
    setBusy(true); setSaid(null)
    const got = await send(apiBase, body)
    setSaid(got.ok ? done(got.body) : { good: false, text: got.error })
    if (got.ok) setTexts(null)
    await onDone()
    setBusy(false)
  }
  const takeOff = () => void act({ action: 'take-off', id: episode.id }, a => { if (a.left === true) return { good: false, text: W.leftFile }; onGone(W.takenOff); return { good: true, text: W.takenOff } })
  return (
    <li className="rounded-xl p-4" style={C.input}>
      <h3 className="text-sm font-bold text-white break-words">{episode.title}</h3>
      <p className="text-xs mb-3" style={C.muted}>{factsOf(episode)}</p>
      {episode.off && <p className="text-xs mb-3" style={C.warningText}>{W.offState}</p>}
      {episode.outOfDate && <p className="text-xs mb-3" style={C.warningText}>{W.outOfDate}</p>}
      {texts && <Boxes id={`pe-${episode.id}`} texts={texts} off={busy} onChange={setTexts} />}
      <div className="flex items-center gap-2 flex-wrap">
        {!episode.off && texts && <button type="button" className={BUTTON} style={C.active} disabled={busy || !held} onClick={() => { const wrong = lacking(texts); if (wrong) { setSaid({ good: false, text: WRONG[wrong] }); document.getElementById(`pe-${episode.id}-${wrong}`)?.focus() } else void act({ action: 'edit', id: episode.id, ...texts }, () => ({ good: true, text: W.saved })) }}>{W.save}</button>}
        {!episode.off && <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => { setSaid(null); setTexts(t => (t ? null : saved)) }}>{texts ? (held ? W.close : W.closeSaved) : W.edit}</button>}
        {episode.outOfDate && !texts && <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => void act({ action: 'confirm', id: episode.id, noteAt: episode.noteAt }, () => ({ good: true, text: W.confirmed }))}>{W.stillRight}</button>}
        {!episode.off && <a className="underline text-xs py-1" style={C.gold} href={`${SITE}${episodePath(episode.slug)}`} target="_blank" rel="noopener noreferrer">{episodePath(episode.slug)}<span className="sr-only"> {W.newTab}</span></a>}
        {episode.off
          ? <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={takeOff}>{W.deleteFile}</button>
          : <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={e => askAct(takeOff, e.currentTarget, { text: W.takeOffAsk(episode.title), go: W.takeOffYes, danger: true })}>{W.takeOff}</button>}
      </div>
      <Say said={said} />
    </li>
  )
}

export default function PodcastDesk({ apiBase, state, askAct, onHeld }: { apiBase: string; state: DeskState; askAct: AskAct; onHeld: (id: string, held: boolean) => void }) {
  const { desk, failed, busy, look } = state
  const [copied, setCopied] = useState<Said>(null)
  const [gone, setGone] = useState('')
  const [renewed, setRenewed] = useState<Said>(null)
  const [writing, setWriting] = useState(false)
  const onRenew = async () => {
    setRenewed(null); setWriting(true); const a = await send(apiBase, { action: 'feed' })
    setRenewed(a.ok ? { good: true, text: W.feedDone } : { good: false, text: a.error }); await look(); setWriting(false)
  }
  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1"><Podcast size={16} style={C.gold} aria-hidden="true" /><h2 className={HEADING}>{W.title}</h2></div>
      <p className={HELP} style={C.muted}>{W.help}</p>
      <button type="button" className={`${BUTTON} mb-3`} style={C.idle} disabled={busy} onClick={() => { setGone(''); setRenewed(null); void look() }}><RefreshCw size={14} aria-hidden="true" />{W.read}</button>
      <div aria-live="polite">
        {gone !== '' && <p className={`${NOTE} mb-3`} style={C.success}>{gone}</p>}
        {failed && <p className={`${NOTE} mb-3`} style={C.danger}>{W.readHelp}</p>}
        {desk && desk.on && desk.feed === 'old' && <p className={`${NOTE} mb-3`} style={C.warning}>{W.feedOld}</p>}
        {desk && desk.on && desk.feed === 'unread' && <p className={`${NOTE} mb-3`} style={C.warning}>{W.feedUnread}</p>}
        {renewed && <p className={`${NOTE} mb-3`} style={renewed.good ? C.success : C.danger}>{renewed.text}</p>}
        {desk && !desk.on && <p className={`${NOTE} mb-3`} style={C.warning}>{W.off}</p>}
        {desk && desk.on && desk.episodes.length === 0 && <p className="text-xs" style={C.muted}>{W.none}</p>}
      </div>
      {desk && desk.on && desk.feed !== 'right' && <button type="button" className={`${BUTTON} mb-3`} style={C.active} disabled={busy || writing} onClick={() => void onRenew()}><RefreshCw size={14} aria-hidden="true" />{W.feedAgain}</button>}
      {desk && desk.episodes.length > 0 && (
        <>
          <p className="text-xs" style={C.muted}>{W.feed}</p>
          <p className="text-xs font-mono text-white break-all select-all mb-2">{FEED_URL}</p>
          <button type="button" className={`${BUTTON} mb-1`} style={C.idle} onClick={() => void copyText(FEED_URL).then(good => setCopied({ good, text: good ? W.copied : W.copyFailed }))}><ClipboardCopy size={14} aria-hidden="true" />{W.copyFeed}</button>
          <p role="status" className="text-xs mb-3" style={copied?.good === false ? C.warningText : C.successText}>{copied?.text ?? ''}</p>
          <ul className="flex flex-col gap-3">{desk.episodes.map(e => <One key={e.id} apiBase={apiBase} episode={e} askAct={askAct} onHeld={onHeld} onDone={look} onGone={setGone} />)}</ul>
        </>
      )}
    </div>
  )
}
