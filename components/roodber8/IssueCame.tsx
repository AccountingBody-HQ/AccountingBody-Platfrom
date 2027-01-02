'use client'
// PV1: what came of an issue, asked of the mail service by a press. The answer is a sentence of numbers; no address is shown.
import { useState } from 'react'
import { adminCall } from '@/lib/admin-fetch'

export default function IssueCame({ id, subject }: { id: string; subject: string }) {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState('')
  const ask = async () => {
    setBusy(true); setSaid('')
    const r = await adminCall('/api/roodber8/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'came', id }) })
    const words = r.ok ? ((await r.json()) as { words?: string }).words ?? '' : r.error ?? ''
    setBusy(false); setSaid(words)
  }
  return (
    <div className="whitespace-normal min-w-[14rem]">
      <button type="button" onClick={ask} disabled={busy} className="text-sm underline py-1 disabled:opacity-50" style={{ color: '#e8b030' }}>{busy ? 'Asking the mail service…' : 'What came of it'}<span className="sr-only">: {subject}</span></button>
      <p role="status" className="text-sm" style={{ color: '#cbd5e1' }}>{said}</p>
    </div>
  )
}
