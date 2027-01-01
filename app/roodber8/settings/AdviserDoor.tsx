'use client'

// The owner's switch of the adviser's door on the Settings page (TD1A): open or closed, since when, and what came through it.
import { useState } from 'react'
import { CONNECTION_LOST, adminFetch } from '@/lib/admin-fetch'
import { londonDate } from '@/lib/admin-records'
import type { DoorState } from '@/lib/adviser-door/state'
import { DOOR_SCREEN as W } from '@/lib/adviser-door/wording'

const CARD = { background: '#0d1424', borderColor: '#1a2238' }
const when = (at: string): string => { const d = new Date(at); return Number.isNaN(d.getTime()) ? '' : `${londonDate(at)}, ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false }).format(d)}` }

export default function AdviserDoor({ first }: { first: DoorState | null }) {
  const [door, setDoor] = useState(first), [busy, setBusy] = useState(false), [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null)
  async function change(open: boolean) {
    setBusy(true); setSaid(null)
    try {
      const res = await adminFetch('/api/roodber8/adviser-door', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ open }), cache: 'no-store' })
      const body = (await res.json()) as (DoorState & { message?: string }) | null
      if (res.ok && body && typeof body.open === 'boolean') { setDoor({ open: body.open, changedAt: body.changedAt, acts: body.acts }); setSaid({ text: body.message ?? '', bad: false }) }
      else if (!res.signedOut) setSaid({ text: res.error ?? W.notChanged, bad: true })
    } catch { setSaid({ text: CONNECTION_LOST, bad: true }) }
    setBusy(false)
  }
  return (
    <section aria-labelledby="adviser-door" className="rounded-2xl border p-6 mb-6" style={CARD}>
      <h2 id="adviser-door" className="text-white font-bold text-sm mb-2">{W.title}</h2>
      <p className="text-sm mb-4" style={{ color: '#94a3b8' }}>{W.help}</p>
      {!door ? <p role="alert" className="text-sm" style={{ color: '#f87171' }}>{W.notRead}</p> : (
        <>
          <div className="flex items-center gap-4 flex-wrap mb-2">
            <p className="text-sm font-semibold" style={{ color: door.open ? '#fbbf24' : '#34d399' }}>{door.open ? W.open : W.closed} <span className="font-normal" style={{ color: '#94a3b8' }}>{when(door.changedAt) && W.since(when(door.changedAt))}</span></p>
            <button type="button" disabled={busy} onClick={() => void change(!door.open)} className="min-h-11 px-5 rounded-lg text-sm font-semibold border disabled:opacity-60" style={{ borderColor: '#33415f', color: '#ffffff', background: '#16213a' }}>{door.open ? W.toClose : W.toOpen}</button>
          </div>
          <p role="status" aria-live="polite" className="text-sm min-h-5" style={{ color: said?.bad ? '#f87171' : '#34d399' }}>{said?.text ?? ''}</p>
          <h3 className="text-xs font-bold uppercase tracking-wider mt-4 mb-2" style={{ color: '#8a98b3' }}>{W.actsTitle}</h3>
          {door.acts.length === 0 ? <p className="text-sm" style={{ color: '#94a3b8' }}>{W.actsNone}</p> : (
            <ul className="divide-y" style={{ borderColor: '#1a2238' }}>
              {door.acts.map((a, i) => (
                <li key={i} className="py-2 text-sm flex items-baseline gap-3 flex-wrap" style={{ borderColor: '#1a2238', color: '#94a3b8' }}>
                  <span className="text-xs shrink-0">{when(a.at)}</span>
                  <span className="text-white">{W.act[a.act] ?? a.act}{a.lessonKey && ` (${a.lessonKey})`}</span>
                  <span style={{ color: a.outcome === 'done' ? '#34d399' : a.outcome === 'begun' ? '#94a3b8' : '#fbbf24' }}>{W.outcome[a.outcome] ?? a.outcome}</span>
                  {a.said && a.outcome !== 'done' && <span className="break-words min-w-0">{a.said}</span>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
