'use client'

// What the video maker made, at the foot of the Studio's Video tab (release C2): watch it, read its checks, take its files. It
// shows nothing when the site has no key for the maker. State lives in memory only; every word of it is in WORDING.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, Archive, CheckCircle2, ClipboardCopy, Clapperboard, Download, FileVideo, RefreshCw, Upload } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import type { MadeVideo, VideoLine as Line } from '@/lib/content-studio/video-line'
import { WORDING } from '@/lib/content-studio/wording'
import { gigabytes, newerStands, noteOfMade, replacedBy, roomOf, youtubeAddress } from '@/lib/media-video'
import { copyText } from './view'
import { jsonPost } from './view'
import { playersOf } from './video-view'
import type { AskAct } from './useAsk'
import { BUTTON, C, CARD, HEADING, HELP } from './styles'

const dayOf = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) }
/** The maker's own word before a line of its list that says something was NOT done. */
const NOT_DONE = /^NOT DONE\b/i
const nameOfFile = (f: { kind: keyof typeof WORDING.lineFile; name: string }): string => f.kind !== 'other' ? WORDING.lineFile[f.kind] : /chapters\.txt$/.test(f.name) ? WORDING.lineOther.chapters : /result\.txt$/.test(f.name) ? WORDING.lineOther.result : /\.png$/.test(f.name) ? WORDING.lineOther.scenes : WORDING.lineFile.other
export const fileAddress = (apiBase: string, id: number): string => `${apiBase}/media?file=${id}`

/** Older ones are put behind those that stand; one that a new release has pushed onto the next page stands once. */
const joined = (l: Line, body: Line): Line => ({ ...body, open: l.open, lost: l.lost, videos: [...l.videos, ...body.videos.filter(v => !l.videos.some(x => x.tag === v.tag))], store: body.store && l.store ? { used: body.store.used, whole: [...l.store.whole, ...body.store.whole], part: [...l.store.part, ...body.store.part] } : null })
export interface LineState { line: Line | null; error: string | null; busy: boolean; look: () => Promise<void>; older: () => Promise<void>; /** Every page that stands, read again and shown at once: no older film leaves the screen with what was said of it (CS9). */ renew: () => Promise<void> }
/** The maker's list, read when the tab opens and when somebody asks for it. */
export function useVideoLine(apiBase: string): LineState {
  const [line, setLine] = useState<Line | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(1)
  const read = useCallback(async (wanted: number) => {
    setBusy(true); setError(null)
    try {
      const res = await adminFetch(`${apiBase}/media?made=1${wanted > 1 ? `&page=${wanted}` : ''}`)
      if (res.signedOut) return
      const body = await res.json() as Line & { error?: string }
      if (res.ok) {
        setPage(wanted)
        setLine(l => (wanted === 1 || !l ? body : joined(l, body)))
      } else { setError(body.error ?? WORDING.lineNotReached); setLine(l => l ?? { on: true, open: 0, lost: [], videos: [], more: false }) }
    } catch {
      setError(WORDING.lineNotReached)
    } finally {
      setBusy(false)
    }
  }, [apiBase])
  const renew = useCallback(async () => {
    setError(null)
    try {
      const pages: Line[] = []
      for (let p = 1; p <= page; p++) {
        const res = await adminFetch(`${apiBase}/media?made=1${p > 1 ? `&page=${p}` : ''}`)
        if (res.signedOut) return
        if (!res.ok) { setError(WORDING.lineNotReached); return } // what stands stays
        pages.push(await res.json() as Line)
      }
      setLine(pages.reduce((l, b) => joined(l, b)))
    } catch { setError(WORDING.lineNotReached) }
  }, [apiBase, page])
  const look = useCallback(() => read(1), [read]), older = useCallback(() => read(page + 1), [read, page])
  useEffect(() => { void look() }, [look])
  return { line, error, busy, look, older, renew }
}

type Said = { good: boolean; text: string } | null
/** What is kept of a video's second copy; null when that is not known. */
type Kept = 'whole' | 'part' | 'none' | null
/** YL1: from here to YouTube, onto the note's page and into our own store: one press each, and each says what became of it. */
function Ways({ apiBase, video, kept, newer, askAct, look }: { apiBase: string; video: MadeVideo; kept: Kept; newer: boolean; askAct?: AskAct; look: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<Said>(null)
  const [changed, setChanged] = useState(false)
  // The act that waits for a person's word: whether the video is public, or that a film may go up without a playlist.
  const [toLook, setToLook] = useState<{ yes: string; go: () => void } | null>(null)
  const note = noteOfMade(video), film = video.files.some(f => f.kind === 'video')
  if (!video.good || !film) return null
  const act = async (action: string, working: string, done: string, again: boolean, sure = false, older = false) => {
    setBusy(true); setToLook(null); setSaid({ good: true, text: working })
    try {
      const res = await adminFetch(`${apiBase}/media`, jsonPost({ action, release: video.tag, ...(sure ? { sure: true } : {}), ...(older ? { older: true } : {}) }))
      if (res.signedOut) return
      const body = await res.json() as { error?: string; changed?: boolean; look?: boolean; again?: boolean }
      setChanged(body.changed === true)
      if (body.look === true) setToLook({ yes: action === 'to-youtube' ? WORDING.uploadAnyway : WORDING.lookedYes, go: () => void act(action, working, done, again, true, older) })
      setSaid(res.ok ? { good: true, text: done } : { good: false, text: body.error ?? WORDING.lineNotReached })
      // Also after one that broke off half-way: a part of a copy may stand, or a newer film was made meanwhile (E1G).
      if (again || body.again === true) await look()
    } catch {
      // The order of an upload may have gone out all the same (PA5).
      setSaid({ good: false, text: action === 'to-youtube' ? WORDING.uploadMaybe : WORDING.lineNotReached })
    } finally {
      setBusy(false)
    }
  }
  const onNote = (still = false) => void act(still ? 'on-note-still-right' : 'on-note', WORDING.videoWorking, WORDING.onNoteDone(note ?? ''), false, false, newer)
  return (
    <div className="mb-3">
      {video.youtube
        ? <><p className="text-xs mb-1" style={C.successText}>{WORDING.onYoutube}: <a className="underline" style={C.gold} href={youtubeAddress(video.youtube)} target="_blank" rel="noopener noreferrer">{WORDING.openYoutube}<span className="sr-only">{WORDING.opensNewTab}</span></a></p>
          <p className="text-xs mb-2" style={C.muted}>{WORDING.studioHelp}{note ? ` ${WORDING.studioHelpPage}` : ''}</p></>
        : null}
      <div className="flex flex-wrap items-center gap-2">
        {!video.youtube && <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void act('to-youtube', WORDING.videoWorking, WORDING.uploadOrdered, false)}><Upload size={14} aria-hidden="true" />{WORDING.toYoutube}</button>}
        {video.youtube && note && askAct && <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={e => askAct(() => onNote(), e.currentTarget, { text: WORDING.onNoteAsk(note) + (newer ? WORDING.onNoteOlder : ''), go: WORDING.onNoteYes })}><FileVideo size={14} aria-hidden="true" />{WORDING.onNote(note)}</button>}
        {video.youtube && (kept === 'none' || kept === 'part') && <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={() => void act('second-copy', WORDING.copying, WORDING.copyDone, true)}><Archive size={14} aria-hidden="true" />{WORDING.secondCopy}</button>}
        {kept === 'whole' && <span className="text-xs flex items-center gap-1" style={C.successText}><CheckCircle2 size={12} aria-hidden="true" />{WORDING.copyKept}</span>}
        {(kept === 'whole' || kept === 'part') && askAct && <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={e => askAct(() => void act('drop-copy', WORDING.dropping, WORDING.dropDone, true), e.currentTarget, { text: WORDING.dropAsk, go: WORDING.dropYes })}><Archive size={14} aria-hidden="true" />{WORDING.dropCopy}</button>}
      </div>
      {kept === 'part' && <p className="text-xs mt-2" style={C.warningText}>{WORDING.copyPart}</p>}
      {changed && note && <button type="button" className={`${BUTTON} mt-2`} style={C.active} disabled={busy} onClick={() => onNote(true)}>{WORDING.onNoteStill}</button>}
      <p role="status" className="text-xs mt-2" style={said?.good === false ? C.warningText : C.successText}>{said && !(video.youtube && said.text === WORDING.uploadOrdered) ? said.text : ''}</p>
      {toLook && <button type="button" className={`${BUTTON} mt-2`} style={C.active} disabled={busy} onClick={toLook.go}>{toLook.yes}</button>}
    </div>
  )
}

function Made({ apiBase, video, replaced, newer, publish, kept, askAct, look }: { apiBase: string; video: MadeVideo; replaced: boolean; newer: boolean; publish?: (video: MadeVideo) => ReactNode; kept: Kept; askAct?: AskAct; look: () => Promise<void> }) {
  const [texts, setTexts] = useState<{ good: boolean; text: string } | null>(null)
  const { film, sound } = playersOf(video.files), cover = video.files.find(f => f.kind === 'cover'), pack = video.files.find(f => f.kind === 'texts')
  const onTexts = async () => {
    if (!pack) return
    setTexts(null)
    try {
      const res = await adminFetch(fileAddress(apiBase, pack.id), undefined, { expect: 'file' })
      if (res.signedOut) return
      const good = res.ok && await copyText(await (await res.blob()).text())
      setTexts(good ? { good: true, text: WORDING.lineTextsDone } : { good: false, text: res.ok ? WORDING.copyFailed : WORDING.lineNoFile })
    } catch {
      setTexts({ good: false, text: WORDING.lineNotReached })
    }
  }
  return (
    <li className="rounded-xl p-4" style={C.input}>
      <h3 className="text-sm font-bold text-white break-words">{video.title}</h3>
      <p className="text-xs mb-2" style={C.muted}>{dayOf(video.on)}</p>
      <p className="text-xs mb-3 flex items-center gap-1" style={video.good && !replaced ? C.successText : C.warningText}>
        {video.good && !replaced ? <CheckCircle2 size={12} aria-hidden="true" /> : <AlertTriangle size={12} aria-hidden="true" />}{replaced ? WORDING.lineReplaced : video.good ? WORDING.lineGood : WORDING.lineStopped}
      </p>
      {film && <video className="rounded-xl mb-3 max-w-full" style={{ maxHeight: 520 }} controls preload="none" playsInline aria-label={WORDING.linePlayer(video.title)} src={fileAddress(apiBase, film.id)} {...(cover ? { poster: fileAddress(apiBase, cover.id) } : {})} />}
      {sound && <audio className="mb-3 w-full max-w-md" controls preload="none" aria-label={WORDING.linePlayer(video.title)} src={fileAddress(apiBase, sound.id)} />}
      {!replaced && <Ways apiBase={apiBase} video={video} kept={kept} newer={newer} askAct={askAct} look={look} />}
      {!replaced && publish?.(video)}
      {pack && (
        <button type="button" className={`${BUTTON} mb-3`} style={C.active} onClick={() => void onTexts()}><ClipboardCopy size={14} aria-hidden="true" />{WORDING.lineTexts}</button>
      )}
      <p role="status" className="text-xs mb-2" style={texts?.good === false ? C.warningText : C.successText}>{texts?.text ?? ''}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 mb-2">
        {video.files.map(f => (
          <li key={f.id} className="text-xs"><a className="underline flex items-center gap-1 py-1" style={C.gold} href={fileAddress(apiBase, f.id)} download={f.name}><Download size={12} aria-hidden="true" />{nameOfFile(f)}<span className="sr-only">: {f.name}</span></a></li>
        ))}
      </ul>
      <details className="text-xs" open={!video.good || video.says.some(s => NOT_DONE.test(s))}>
        <summary className="cursor-pointer py-1" style={C.muted}>{WORDING.lineChecks}</summary>
        <ul className="list-disc pl-5 mt-1 text-white">{video.says.map((s, i) => <li key={i} className="break-words">{s}</li>)}</ul>
      </details>
    </li>
  )
}

/** `publish`: what stands beside a video to put it on the site (C4: a podcast episode). */
export default function VideoLine({ apiBase, state, publish, askAct }: { apiBase: string; state: LineState; publish?: (video: MadeVideo) => ReactNode; /** Asks about an act whatever is typed. */ askAct?: AskAct }) {
  const { line, error, busy, look, older, renew } = state
  if (!line?.on) return null
  const store = line.store ?? null, room = store ? roomOf(store.used) : 'fine'
  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1"><Clapperboard size={16} style={C.gold} aria-hidden="true" /><h2 className={HEADING}>{WORDING.lineTitle}</h2></div>
      <p className={HELP} style={C.muted}>{WORDING.lineHelp}</p>
      <button type="button" className={`${BUTTON} mb-3`} style={C.idle} disabled={busy} onClick={() => void look()}><RefreshCw size={14} aria-hidden="true" />{WORDING.lineRefresh}</button>
      <div aria-live="polite">
        {error && <p className="rounded-xl p-3 mb-3 text-xs" style={C.danger}>{error}</p>}
        {line.open > 0 && <p className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{WORDING.lineOpen(line.open)}</p>}
        {line.lost.length > 0 && <p className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{WORDING.lineLost(line.lost)}</p>}
        {!error && line.videos.length === 0 && line.open === 0 && line.lost.length === 0 && <p className="text-xs" style={C.muted}>{WORDING.lineNone}</p>}
      </div>
      {line.storeUnread && <p className="text-xs mb-3" style={C.warningText}>{WORDING.storeNotRead}</p>}
      {store && <p className={room === 'fine' ? 'text-xs mb-3' : 'rounded-xl p-3 mb-3 text-xs'} style={room === 'fine' ? C.muted : C.warning}>{(room === 'fine' ? WORDING.storeUsed : WORDING.storeNearlyFull)(gigabytes(store.used))}</p>}
      {line.videos.length > 0 && <ul className="flex flex-col gap-3">{line.videos.map(v => <Made key={v.tag} apiBase={apiBase} video={v} replaced={replacedBy(v, line.videos)} newer={newerStands(v, line.videos)} publish={publish} kept={!store ? null : store.whole.includes(v.tag) ? 'whole' : store.part.includes(v.tag) ? 'part' : 'none'} askAct={askAct} look={renew} />)}</ul>}
      {line.more && <button type="button" className={`${BUTTON} mt-3`} style={C.idle} disabled={busy} onClick={() => void older()}>{WORDING.videosOlder}</button>}
    </div>
  )
}
