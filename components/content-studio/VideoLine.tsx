'use client'

// What the video maker made, at the foot of the Studio's Video tab (release C2): watch it, read its checks, take its files. It
// shows nothing when the site has no key for the maker. State lives in memory only; every word of it is in WORDING.
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCopy, Clapperboard, Download, RefreshCw } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import type { MadeVideo, VideoLine as Line } from '@/lib/content-studio/video-line'
import { WORDING } from '@/lib/content-studio/wording'
import { copyText } from './view'
import { playersOf } from './video-view'
import { BUTTON, C, CARD, HEADING, HELP } from './styles'

const dayOf = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) }
export const fileAddress = (apiBase: string, id: number): string => `${apiBase}/media?file=${id}`

export interface LineState { line: Line | null; error: string | null; busy: boolean; look: () => Promise<void> }
/** The maker's list, read when the tab opens and when somebody asks for it. */
export function useVideoLine(apiBase: string): LineState {
  const [line, setLine] = useState<Line | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const look = useCallback(async () => {
    setBusy(true); setError(null)
    try {
      const res = await adminFetch(`${apiBase}/media?made=1`)
      if (res.signedOut) return
      const body = await res.json() as Line & { error?: string }
      if (res.ok) setLine(body); else { setError(body.error ?? WORDING.lineNotReached); setLine(l => l ?? { on: true, open: 0, lost: false, videos: [] }) }
    } catch {
      setError(WORDING.lineNotReached)
    } finally {
      setBusy(false)
    }
  }, [apiBase])
  useEffect(() => { void look() }, [look])
  return { line, error, busy, look }
}

function Made({ apiBase, video, publish }: { apiBase: string; video: MadeVideo; publish?: (video: MadeVideo) => ReactNode }) {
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
      <p className="text-xs mb-3 flex items-center gap-1" style={video.good ? C.successText : C.warningText}>
        {video.good ? <CheckCircle2 size={12} aria-hidden="true" /> : <AlertTriangle size={12} aria-hidden="true" />}{video.good ? WORDING.lineGood : WORDING.lineStopped}
      </p>
      {film && <video className="rounded-xl mb-3 max-w-full" style={{ maxHeight: 520 }} controls preload="none" playsInline aria-label={WORDING.linePlayer(video.title)} src={fileAddress(apiBase, film.id)} {...(cover ? { poster: fileAddress(apiBase, cover.id) } : {})} />}
      {sound && <audio className="mb-3 w-full max-w-md" controls preload="none" aria-label={WORDING.linePlayer(video.title)} src={fileAddress(apiBase, sound.id)} />}
      {publish?.(video)}
      {pack && (
        <button type="button" className={`${BUTTON} mb-3`} style={C.active} onClick={() => void onTexts()}><ClipboardCopy size={14} aria-hidden="true" />{WORDING.lineTexts}</button>
      )}
      <p role="status" className="text-xs mb-2" style={texts?.good === false ? C.warningText : C.successText}>{texts?.text ?? ''}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 mb-2">
        {video.files.map(f => (
          <li key={f.id} className="text-xs"><a className="underline flex items-center gap-1 py-1" style={C.gold} href={fileAddress(apiBase, f.id)} download={f.name}><Download size={12} aria-hidden="true" />{WORDING.lineFile[f.kind]}<span className="sr-only">: {f.name}</span></a></li>
        ))}
      </ul>
      <details className="text-xs" open={!video.good}>
        <summary className="cursor-pointer py-1" style={C.muted}>{WORDING.lineChecks}</summary>
        <ul className="list-disc pl-5 mt-1 text-white">{video.says.map((s, i) => <li key={i} className="break-words">{s}</li>)}</ul>
      </details>
    </li>
  )
}

/** `publish`: what stands beside a video to put it on the site (C4: a podcast episode). */
export default function VideoLine({ apiBase, state, publish }: { apiBase: string; state: LineState; publish?: (video: MadeVideo) => ReactNode }) {
  const { line, error, busy, look } = state
  if (!line?.on) return null
  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1"><Clapperboard size={16} style={C.gold} aria-hidden="true" /><h2 className={HEADING}>{WORDING.lineTitle}</h2></div>
      <p className={HELP} style={C.muted}>{WORDING.lineHelp}</p>
      <button type="button" className={`${BUTTON} mb-3`} style={C.idle} disabled={busy} onClick={() => void look()}><RefreshCw size={14} aria-hidden="true" />{WORDING.lineRefresh}</button>
      <div aria-live="polite">
        {error && <p className="rounded-xl p-3 mb-3 text-xs" style={C.danger}>{error}</p>}
        {line.open > 0 && <p className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{WORDING.lineOpen(line.open)}</p>}
        {line.lost && line.open === 0 && <p className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{WORDING.lineLost}</p>}
        {!error && line.videos.length === 0 && line.open === 0 && <p className="text-xs" style={C.muted}>{WORDING.lineNone}</p>}
      </div>
      {line.videos.length > 0 && <ul className="flex flex-col gap-3">{line.videos.map(v => <Made key={`${v.name} ${v.on}`} apiBase={apiBase} video={v} publish={publish} />)}</ul>}
    </div>
  )
}
