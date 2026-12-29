'use client'
import { useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { useRouter } from 'next/navigation'
import { Loader2, Check, X, Star, Trash2, StickyNote } from 'lucide-react'

async function postJobAction(id: string, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await adminFetch(`/api/roodber8/jobs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return res.ok
  } catch {
    return false
  }
}

// ── Approve ──────────────────────────────────────────────────────────────────

export function ApproveJobButton({ id }: { id: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const router = useRouter()

  async function handleApprove() {
    if (!window.confirm('Approve this listing? It is shown on the site at once, and the employer is told by e-mail.')) return
    setLoading(true)
    setError(false)
    const ok = await postJobAction(id, { action: 'approve' })
    if (ok) {
      router.refresh()
    } else {
      setError(true)
      setTimeout(() => setError(false), 3000)
      setLoading(false)
    }
  }

  return (
    <button
      onClick={handleApprove}
      disabled={loading}
      className="flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
      style={{ background: 'rgba(212,160,23,0.12)', color: '#C9982A', border: '1px solid rgba(212,160,23,0.3)' }}>
      {loading ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
      {error ? 'Failed — retry' : 'Approve'}
    </button>
  )
}

// ── Reject (inline reason input) ────────────────────────────────────────────

export function RejectJobButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const router = useRouter()

  async function handleReject() {
    if (!reason.trim()) return
    setLoading(true)
    setError(false)
    const ok = await postJobAction(id, { action: 'reject', reason: reason.trim() })
    if (ok) {
      router.refresh()
    } else {
      setError(true)
      setTimeout(() => setError(false), 3000)
      setLoading(false)
    }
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
    <div className="flex items-center gap-1.5">
      <input
        autoFocus
        value={reason}
        onChange={e => setReason(e.target.value)}
        placeholder="Reason (sent to employer)..."
        className="text-xs rounded-lg px-2.5 py-1.5 focus:outline-none w-48"
        style={{ background: '#111827', border: '1px solid #1f2937', color: '#e2e8f0' }}
      />
      <button
        onClick={handleReject}
        disabled={loading || !reason.trim()}
        className="text-xs font-bold px-2.5 py-1.5 rounded-lg disabled:opacity-40"
        style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
        {loading ? <Loader2 size={11} className="animate-spin" /> : (error ? 'Retry' : 'Confirm')}
      </button>
      <button
        onClick={() => { setOpen(false); setReason('') }}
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
    const ok = await postJobAction(id, { action: 'toggle_featured' })
    if (ok) router.refresh()
    else setFailed(true)
    setLoading(false)
  }

  return (
    <button
      onClick={handleToggle}
      disabled={loading}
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

  async function handleSave() {
    if (notes === stored) return
    setSaving(true)
    setSaved(false)
    setFailed(false)
    const ok = await postJobAction(id, { action: 'update_notes', admin_notes: notes })
    setSaving(false)
    if (ok) {
      setStored(notes)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } else {
      setFailed(true)
    }
  }

  return (
    <div className="flex items-center gap-2 mt-2 w-full">
      <input
        value={notes}
        onChange={e => setNotes(e.target.value)}
        onBlur={handleSave}
        aria-label="Internal notes"
        placeholder="Internal notes (saved on blur)…"
        className="flex-1 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none"
        style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #1a2238', color: '#94a3b8' }}
      />
      {saving && <Loader2 size={11} className="animate-spin" style={{ color: '#8a98b3' }} />}
      {saved && <span className="text-xs font-semibold" style={{ color: '#34d399' }}>Saved ✓</span>}
      {failed && <span role="alert" className="text-xs font-semibold" style={{ color: '#f87171' }}>Not saved. Press here and leave the field to try again.</span>}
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
        title="Internal notes">
        <StickyNote size={12} style={{ color: initialNotes ? '#60a5fa' : '#7c8aa5' }} />
      </button>
      {open && <JobNotesField id={id} initialNotes={initialNotes} />}
    </div>
  )
}

// ── Delete (soft — closes the listing) ──────────────────────────────────────

export function DeleteJobButton({ id }: { id: string }) {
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
        <span role={failed ? 'alert' : undefined} className="text-xs" style={{ color: '#f87171' }}>{failed ? 'Not closed. Try again?' : 'Close listing?'}</span>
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
