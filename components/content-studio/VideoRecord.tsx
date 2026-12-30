'use client'

// The record of a note's video, under the note in the Studio's Video tab (release C1): what stands on the site now, and
// the form that puts a video there. State lives in memory only; every word of it is in lib/media-wording.ts.
import { useCallback, useEffect, useState } from 'react'
import { Clapperboard } from 'lucide-react'
import type { Ask } from '@/components/content-studio/leave'
import type { AskAct } from '@/components/content-studio/useAsk'
import { BUTTON, C, CARD, FIELD, HEADING, HELP } from '@/components/content-studio/styles'
import { NotRead } from '@/components/content-studio/usePrompt'
import { jsonPost } from '@/components/content-studio/view'
import { adminFetch } from '@/lib/admin-fetch'
import { MEDIA_WORDING as W } from '@/lib/media-wording'

interface Standing { id: string; address: string; clock: string; transcript: string; since: string; outOfDate: boolean }
const errorOf = (body: unknown): string => { const e = (body as { error?: unknown } | null)?.error; return typeof e === 'string' && e !== '' ? e : W.somethingWrong }
const dayOf = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) }

export default function VideoRecord({ apiBase, noteId, script, onHeld, ask, askAct }: { apiBase: string; noteId: string; /** The narration of the script checked above, when there is one. */ script: string; onHeld: (held: boolean) => void; ask?: Ask; /** Asks about an act whatever is typed. */ askAct: AskAct }) {
  const [video, setVideo] = useState<Standing | null | undefined>(undefined)
  const [address, setAddress] = useState('')
  const [length, setLength] = useState('')
  const [transcript, setTranscript] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ good: boolean; text: string } | null>(null)
  const held = busy || address.trim() !== '' || length.trim() !== '' || transcript.trim() !== ''
  useEffect(() => { onHeld(held) }, [held, onHeld])
  useEffect(() => () => onHeld(false), [onHeld])

  // The button that was pressed is off while the call runs: the focus goes to the line that says what became of it.
  useEffect(() => { if (message && document.activeElement === document.body) document.getElementById('cs-m-says')?.focus() }, [message])

  const [unread, setUnread] = useState<string | null>(null)
  const load = useCallback(async () => {
    setUnread(null)
    try {
      const res = await adminFetch(`${apiBase}/media?note=${encodeURIComponent(noteId)}`)
      if (res.signedOut) return
      const body = await res.json()
      if (res.ok) setVideo((body as { video: Standing | null }).video)
      else setUnread(W.notRead)
    } catch {
      setUnread(W.notRead)
    }
  }, [apiBase, noteId])
  useEffect(() => { setVideo(undefined); setMessage(null); void load() }, [load])

  const send = async (body: Record<string, string>, done: string) => {
    setBusy(true); setMessage(null)
    try {
      const res = await adminFetch(`${apiBase}/media`, jsonPost({ note: noteId, ...body }))
      if (res.signedOut) return
      if (res.ok) {
        if (body.action === 'record') { setAddress(''); setLength(''); setTranscript('') }
        setMessage({ good: true, text: done })
        await load()
      } else setMessage({ good: false, text: res.said ? errorOf(await res.json()) : W.unsure })
    } catch {
      setMessage({ good: false, text: W.unsure })
    } finally {
      setBusy(false)
    }
  }
  const asked = (run: () => void, from: HTMLElement, text: string, go: string) => { if (ask) ask(run, from, { text, go, stay: W.keep }); else run() }
  const record = () => void send({ action: 'record', address, length, transcript }, W.recorded)

  return (
    <div className={CARD} style={C.card}>
      <div className="flex items-center gap-2 mb-1"><Clapperboard size={16} style={C.gold} aria-hidden="true" /><h2 className={HEADING}>{W.cardTitle}</h2></div>
      <p className={HELP} style={C.muted}>{W.help}</p>
      <div aria-live="polite" id="cs-m-says" tabIndex={-1}>{message && <p className="rounded-xl p-3 mb-3 text-xs" style={message.good ? C.success : C.danger}>{message.text}</p>}</div>
      <NotRead error={unread} again={() => void load()} className="mb-3" />
      {video === null && <p className="text-xs mb-3" style={C.muted}>{W.none}</p>}
      {video && (
        <div className="mb-4">
          <p className="text-xs mb-2" style={C.successText}>{W.shown(video.clock, dayOf(video.since))} <a href={video.address} target="_blank" rel="noopener noreferrer" className="underline break-all" style={C.gold}>{video.address}</a></p>
          {video.outOfDate && <p className="rounded-xl p-3 mb-3 text-xs" style={C.warning}>{W.outOfDate}</p>}
          <div className="flex items-center gap-2 flex-wrap">
            {video.outOfDate && <button type="button" className={BUTTON} style={C.active} disabled={busy} onClick={() => void send({ action: 'confirm', video: video.id }, W.confirmed)}>{W.confirm}</button>}
            <button type="button" className={BUTTON} style={C.idle} disabled={busy} onClick={e => askAct(() => void send({ action: 'withdraw', video: video.id }, W.withdrawn), e.currentTarget, { text: W.withdrawAsk(noteId.startsWith('LESSON-') ? W.thisLesson : noteId), go: W.withdraw, stay: W.keep, after: 'cs-m-says' })}>{W.withdraw}</button>
          </div>
        </div>
      )}
      {video !== undefined && (
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="cs-m-address" className={`${HEADING} block mb-1`}>{W.address}</label>
            <input id="cs-m-address" aria-describedby="cs-m-address-help" className={FIELD} style={C.input} maxLength={300} value={address} onChange={e => setAddress(e.target.value)} />
            <p id="cs-m-address-help" className="text-xs mt-1" style={C.muted}>{W.addressHelp}</p>
          </div>
          <div>
            <label htmlFor="cs-m-length" className={`${HEADING} block mb-1`}>{W.seconds}</label>
            <input id="cs-m-length" className={`${FIELD} max-w-[10rem]`} style={C.input} maxLength={10} value={length} onChange={e => setLength(e.target.value)} />
          </div>
          <div>
            <label htmlFor="cs-m-words" className={`${HEADING} block mb-1`}>{W.transcript}</label>
            <p id="cs-m-words-help" className="text-xs mb-2" style={C.muted}>{W.transcriptHelp}</p>
            {script !== '' && transcript.trim() === '' && <button type="button" className={`${BUTTON} mb-2`} style={C.idle} disabled={busy} onClick={() => setTranscript(script)}>{W.fromScript}</button>}
            <textarea id="cs-m-words" aria-describedby="cs-m-words-help" className={FIELD} style={C.input} rows={6} value={transcript} onChange={e => setTranscript(e.target.value)} />
          </div>
          <div><button type="button" className={BUTTON} style={C.active} disabled={busy || address.trim() === '' || length.trim() === '' || transcript.trim() === ''} onClick={e => { if (video) asked(record, e.currentTarget, W.replaceAsk, W.replace); else record() }}>{video ? W.replace : W.record}</button></div>
        </div>
      )}
    </div>
  )
}
