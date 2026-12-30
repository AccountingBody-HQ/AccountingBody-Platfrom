'use client'
import { useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { useRouter } from 'next/navigation'
import { DECISION_WORDS, RECORD_WORDS, londonDate } from '@/lib/admin-records'
import { Loader2, Check, X, Star, Trash2, StickyNote } from 'lucide-react'
import { TOLD_WORDS, decidedBefore } from '@/lib/decision-told'

type JobAnswer = { ok: boolean; error?: string; emailed?: boolean; nobody?: boolean; why?: string; held?: string }

async function postJobAction(id: string, payload: Record<string, unknown>): Promise<JobAnswer> {
  try {
    const res = await adminFetch(`/api/roodber8/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const body = await res.json().catch(() => null) as { error?: unknown; emailed?: unknown; nobody?: unknown; why?: unknown; held?: unknown } | null
    return { ok: res.ok, error: typeof body?.error === 'string' ? body.error : undefined, emailed: body?.emailed === true, nobody: body?.nobody === true, why: typeof body?.why === 'string' ? body.why : undefined, held: typeof body?.held === 'string' ? body.held : undefined }
  } catch {
    return { ok: false }
  }
}

const NOT_SAVED = RECORD_WORDS.notSaved

// ── The employer was not told (PA2): it stands here for as long as it is true, with the button that sends the e-mail.
export function JobTold({ id, status, emailedAt, decidedAt }: { id: string; status: string; emailedAt: string | null; decidedAt: string | null }) {
  const [state, setState] = useState<'' | 'sending' | 'failed'>('')
  const [why, setWhy] = useState('')
  const before = decidedBefore(decidedAt)
  const router = useRouter()
  if (emailedAt) return <span className="text-xs" style={{ color: '#8a98b3' }}>The employer was {DECISION_WORDS.told} on {londonDate(emailedAt)}</span>
  async function tell() {
    if (state === 'sending' || !window.confirm(`${before ? TOLD_WORDS.askBefore + '\n\n' : ''}Tell the employer by e-mail that this listing is ${status === 'active' ? 'live' : 'not accepted'}?`)) return
    setState('sending')
    const answer = await postJobAction(id, { action: 'tell' })
    if (answer.ok && answer.emailed) { setState(''); router.refresh() } else { setState('failed'); setWhy(answer.why ?? answer.error ?? TOLD_WORDS.unsure) }
  }
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <span role="status" className="text-xs" style={{ color: state === 'failed' ? '#f87171' : before ? '#8a98b3' : '#fbbf24' }}>{state === 'failed' ? why : before ? TOLD_WORDS.before : DECISION_WORDS.noneNoted}</span>
      <button onClick={tell} disabled={state === 'sending'} className="text-xs font-bold px-2.5 py-1 rounded-lg disabled:opacity-50"
        style={{ background: 'rgba(37,99,235,0.1)', color: '#60a5fa', border: '1px solid rgba(37,99,235,0.2)' }}>{state === 'sending' ? '…' : DECISION_WORDS.again}</button>
    </span>
  )
}

// ── Approve ──────────────────────────────────────────────────────────────────

export function ApproveJobButton({ id }: { id: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()

  async function handleApprove() {
    if (!window.confirm('Approve this listing? It is shown on the site at once, and the employer is told by e-mail.')) return
    setLoading(true)
    setError('')
    const answer = await postJobAction(id, { action: 'approve' })
    if (answer.ok) router.refresh()
    else { setError(answer.error ?? NOT_SAVED); setLoading(false) }
  }

  return (
    <>
    <button
      onClick={handleApprove}
      disabled={loading}
      className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
      style={{ background: 'rgba(212,160,23,0.12)', color: '#C9982A', border: '1px solid rgba(212,160,23,0.3)' }}>
      {loading ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
      Approve
    </button>
    {error && <span role="alert" className="text-xs" style={{ color: '#f87171' }}>{error}</span>}
    </>
  )
}

// ── Reject (inline reason input) ────────────────────────────────────────────

export function RejectJobButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()

  async function handleReject() {
    if (!reason.trim()) return
    setLoading(true)
    setError('')
    const answer = await postJobAction(id, { action: 'reject', reason: reason.trim() })
    if (answer.ok) router.refresh()
    else { setError(answer.error ?? NOT_SAVED); setLoading(false) }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors"
        style={{ background: 'rgba(239,68,68,0.1)', color: '#f87171', border: '1px solid rgba(239,68,68,0.25)' }}>
        <X size={11} /> Reject
      </button>
    )
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {error && <span role="alert" className="text-xs" style={{ color: '#f87171' }}>{error}</span>}
      <input
        autoFocus
        value={reason}
        onChange={e => setReason(e.target.value)}
        aria-label="Reason, sent to the employer"
        maxLength={1000}
        placeholder="Reason (sent to employer)…"
        className="text-xs rounded-lg px-2.5 py-1.5 focus:outline-none w-48"
        style={{ background: '#111827', border: '1px solid #1f2937', color: '#e2e8f0' }}
      />
      <button
        onClick={handleReject}
        disabled={loading || !reason.trim()}
        className="text-xs font-bold px-2.5 py-1.5 rounded-lg disabled:opacity-40"
        style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
        {loading ? <Loader2 size={11} className="animate-spin" /> : 'Confirm'}
      </button>
      <button
        onClick={() => { setOpen(false); setReason(''); setError('') }}
        className="text-xs px-2 py-1.5 rounded-lg"
        style={{ color: '#8a98b3' }}>
        Cancel
      </button>
    </div>
  )
}

// ── Toggle featured ──────────────────────────────────────────────────────────

export function ToggleFeaturedButton({ id, isFeatured }: { id: string; isFeatured: boolean }) {
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const router = useRouter()

  async function handleToggle() {
    setLoading(true)
    setFailed(false)
    const { ok } = await postJobAction(id, { action: 'toggle_featured' })
    if (ok) router.refresh()
    else setFailed(true)
    setLoading(false)
  }

  return (
    <button
      onClick={handleToggle}
      disabled={loading}
      aria-label={isFeatured ? 'Remove featured' : 'Mark featured'}
      aria-pressed={isFeatured}
      title={failed ? 'Not changed: press to try again' : isFeatured ? 'Remove featured' : 'Mark featured'}
      className="flex items-center justify-center w-7 h-7 rounded-lg transition-colors disabled:opacity-50"
      style={{
        background: isFeatured ? 'rgba(212,160,23,0.15)' : 'rgba(255,255,255,0.04)',
        border: '1px solid ' + (failed ? '#f87171' : isFeatured ? 'rgba(212,160,23,0.4)' : '#1a2238'),
      }}>
      {failed && <span role="alert" className="sr-only">Not changed. Press to try again.</span>}
      {loading ? (
        <Loader2 size={12} className="animate-spin" style={{ color: '#C9982A' }} />
      ) : (
        <Star size={12} fill={isFeatured ? '#C9982A' : 'none'} style={{ color: failed ? '#f87171' : '#C9982A' }} />
      )}
    </button>
  )
}

// ── Notes (saved on blur) ────────────────────────────────────────────────────

export function JobNotesField({ id, initialNotes }: { id: string; initialNotes?: string | null }) {
  const [notes, setNotes] = useState(initialNotes ?? '')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failed, setFailed] = useState(false)
  // What the record holds now: after a first save the note can be put back to what it was before.
  const [stored, setStored] = useState(initialNotes ?? '')

  // What a colleague saved while these words were being written: shown, and replaced only by a second try.
  const [theirs, setTheirs] = useState<string | null>(null)

  async function handleSave() {
    if (notes === stored) return
    setSaving(true)
    setSaved(false)
    setFailed(false)
    const { ok, held } = await postJobAction(id, { action: 'update_notes', admin_notes: notes, was: theirs ?? stored })
    setSaving(false)
    if (held !== undefined) {
      setTheirs(held)
    } else if (ok) {
      setStored(notes); setTheirs(null)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } else {
      setFailed(true)
    }
  }

  return (
    <div className="flex items-center gap-2 mt-2 w-full flex-wrap">
      <input
        value={notes}
        onChange={e => setNotes(e.target.value)}
        onBlur={handleSave}
        aria-label="Internal notes"
        placeholder="Notes for the team only, saved when you leave the field…"
        className="flex-1 min-w-[12rem] text-xs rounded-lg px-2.5 py-1.5 focus:outline-none"
        style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #1a2238', color: '#94a3b8' }}
      />
      {saving && <Loader2 size={11} className="animate-spin" style={{ color: '#8a98b3' }} />}
      {saved && <span className="text-xs font-semibold" style={{ color: '#34d399' }}>Saved ✓</span>}
      {failed && <span role="alert" className="text-xs font-semibold" style={{ color: '#f87171' }}>Not saved. Press here and leave the field to try again.</span>}
      {theirs !== null && !saving && <span role="alert" className="text-xs break-words" style={{ color: '#fbbf24' }}>A colleague changed this note meanwhile: “{theirs || 'nothing'}”. Yours is not saved. Press here and leave the field to put it in the place of theirs.</span>}
    </div>
  )
}

// ── Notes toggle (button reveals JobNotesField) ─────────────────────────────

export function NotesToggleButton({ id, initialNotes }: { id: string; initialNotes?: string | null }) {
  const [open, setOpen] = useState(Boolean(initialNotes))

  return (
    <div>
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center justify-center w-7 h-7 rounded-lg transition-colors"
        style={{
          background: initialNotes ? 'rgba(96,165,250,0.1)' : 'rgba(255,255,255,0.04)',
          border: '1px solid ' + (initialNotes ? 'rgba(96,165,250,0.3)' : '#1a2238'),
        }}
        aria-label="Internal notes"
        aria-expanded={open}
        title="Internal notes">
        <StickyNote size={12} style={{ color: initialNotes ? '#60a5fa' : '#7c8aa5' }} />
      </button>
      {open && <JobNotesField id={id} initialNotes={initialNotes} />}
    </div>
  )
}

// ── Delete (soft — closes the listing) ──────────────────────────────────────

/** `waits`: an employer's listing that nobody has decided on: closing it tells the employer nothing, and the question says so (PA4). */
export function DeleteJobButton({ id, waits = false }: { id: string; waits?: boolean }) {
  const [confirm, setConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [failed, setFailed] = useState(false)
  const router = useRouter()

  async function handleDelete() {
    setDeleting(true)
    setFailed(false)
    try {
      const res = await adminFetch(`/api/roodber8/jobs/${id}`, { method: 'DELETE' })
      if (res.ok) {
        router.refresh()
        return
      }
    } catch { /* told below */ }
    setDeleting(false)
    setFailed(true)
  }

  if (confirm) {
    return (
      <div className="flex items-center gap-1.5">
        <span role={failed ? 'alert' : undefined} className="text-xs" style={{ color: '#f87171' }}>{failed ? 'Not closed. Try again?' : waits ? 'Close it without a word to the employer? “Reject” tells them why.' : 'Close listing?'}</span>
        <button onClick={handleDelete} disabled={deleting}
          className="text-xs font-bold px-2 py-1 rounded-lg"
          style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
          {deleting ? <Loader2 size={10} className="animate-spin inline" /> : 'Yes'}
        </button>
        <button onClick={() => { setConfirm(false); setFailed(false) }} className="text-xs px-2 py-1 rounded-lg" style={{ color: '#8a98b3' }}>
          No
        </button>
      </div>
    )
  }

  return (
    <button onClick={() => setConfirm(true)}
      className="flex items-center justify-center w-7 h-7 rounded-lg transition-colors hover:bg-red-500/10"
      style={{ border: '1px solid #1a2238' }}
      title="Close listing">
      <Trash2 size={12} style={{ color: '#8a98b3' }} />
    </button>
  )
}
