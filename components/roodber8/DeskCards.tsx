'use client'

// The two cards of the desk (lib/adviser-desk): on the Command Centre what is recommended, each with the way to its screen and a
// button that puts it away (release DS2); on an employer's listing what its check found, the verdict, the reason and the eight
// points (release DS1). Neither changes anything by itself: the buttons of the screens stand as they do.
import { useState } from 'react'
import Link from 'next/link'
import { CONNECTION_LOST, adminFetch } from '@/lib/admin-fetch'
import { londonDate } from '@/lib/admin-records'
import type { Advice } from '@/lib/adviser-desk/desk'
import type { DeskNote } from '@/lib/adviser-desk/notes'
import { CHECK_CARD as CHECK, CHECK_POINTS, NOTES_CARD as NOTES } from '@/lib/adviser-desk/wording'

const LINK = 'inline-flex items-center min-h-11 px-4 rounded-lg text-sm font-semibold border'

export function DeskNotes({ notes }: { notes: DeskNote[] | null }) {
  const [away, setAway] = useState<readonly string[]>([]), [busy, setBusy] = useState(''), [said, setSaid] = useState('')
  const shown = (notes ?? []).filter(n => !away.includes(n.id))
  async function putAway(id: string) {
    setBusy(id); setSaid('')
    try {
      const res = await adminFetch('/api/roodber8/adviser-door', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ noteAway: id }), cache: 'no-store' })
      if (res.ok || res.status === 409) setAway(list => [...list, id])
      else if (!res.signedOut) setSaid(res.error ?? NOTES.notAway)
    } catch { setSaid(CONNECTION_LOST) }
    setBusy('')
  }
  if (notes !== null && notes.length === 0) return null
  return (
    <section aria-labelledby="adviser-notes" className="rounded-2xl border mb-8 px-6 py-5" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
      <h2 id="adviser-notes" className="text-white font-bold text-sm mb-1">{NOTES.title}</h2>
      <p className="text-sm mb-3" style={{ color: '#8a98b3' }}>{notes === null ? NOTES.notRead : NOTES.help}</p>
      <p role="status" aria-live="polite" className="text-sm" style={{ color: '#f87171' }}>{said}</p>
      <ul className="divide-y" style={{ borderColor: '#1a2238' }}>
        {shown.map(n => (
          <li key={n.id} className="py-3 flex items-start justify-between gap-3 flex-wrap" style={{ borderColor: '#1a2238' }}>
            <div className="min-w-0 flex-1 basis-64 break-words">
              <p className="text-sm font-semibold text-white">{NOTES.area[n.area] ?? n.area}: {n.title} <span className="text-xs font-normal" style={{ color: '#8a98b3' }}>{londonDate(n.at)}</span></p>
              <p className="text-sm mt-1" style={{ color: '#94a3b8' }}>{n.line}</p>
            </div>
            <div className="flex items-center gap-2">
              <Link href={`/roodber8/${n.page}`} className={LINK} style={{ borderColor: '#33415f', color: '#60a5fa' }}>{NOTES.open}<span className="sr-only">: {n.title}</span></Link>
              <button type="button" disabled={busy !== ''} onClick={() => void putAway(n.id)} className={`${LINK} disabled:opacity-60`} style={{ borderColor: '#33415f', color: '#ffffff', background: '#16213a' }}>{NOTES.away}<span className="sr-only">: {n.title}</span></button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

const TONE = { approve: '#34d399', reject: '#f87171', ask: '#fbbf24' } as const, OK = { yes: '#34d399', no: '#f87171', unsure: '#fbbf24' } as const

/** `mark`: the fingerprint of the listing as it stands now; `waits`: it still waits for a decision. */
export function DeskCheck({ check, mark, waits }: { check: Advice; mark: string; waits: boolean }) {
  return (
    <details open={waits} className="mt-2 rounded-xl px-4 py-2" style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${waits ? '#C9982A' : '#1a2238'}` }}>
      <summary className="cursor-pointer text-xs font-semibold py-1" style={{ color: '#94a3b8' }}>{CHECK.title}: <span style={{ color: TONE[check.verdict] }}>{CHECK.verdict[check.verdict]}</span> · {londonDate(check.at)}</summary>
      {check.mark !== mark && <p className="text-xs mt-2" style={{ color: '#fbbf24' }}>{CHECK.changed}</p>}
      <p className="text-sm mt-2 break-words" style={{ color: '#e2e8f0' }}>{check.reason}</p>
      <ul className="text-xs mt-3 space-y-1.5" style={{ color: '#94a3b8' }}>
        {check.checked.map(c => <li key={c.point} className="break-words"><span className="font-bold" style={{ color: OK[c.ok] }}>{CHECK.ok[c.ok]}</span> · <span className="font-semibold text-white">{CHECK_POINTS[c.point]}.</span> {c.line}</li>)}
      </ul>
      {waits && <p className="text-xs mt-3 mb-1" style={{ color: '#8a98b3' }}>{CHECK.yours}</p>}
    </details>
  )
}
