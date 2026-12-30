'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminFetch } from '@/lib/admin-fetch'
import { Trash2, Loader2, ChevronDown, Globe } from 'lucide-react'
import {
  LEFT_STATUS, LEFT_STATUS_LABEL, leftLine, PAYROLL_NO_EMAIL_NOTE, UNCONFIRMED_NO_EMAIL_NOTE, applicationLabelOf, isWebAddress,
  applicationKindOf, kindGetsDecisionEmail,
} from '@/lib/network-application'
import { isNotYetConfirmed } from '@/lib/network-confirm'
import { DECISION_WORDS, NOTES_MAX, RECORD_STATUSES, londonDate, RECORD_WORDS } from '@/lib/admin-records'
import { YearlyConfirmation } from './Introductions'
import ReplyButton from './ReplyButton'
import { NOT_CONFIRMED_LABEL, applicationReplySubject } from '@/lib/network-admin'
import { TOLD_WORDS, decidedBefore } from '@/lib/decision-told'
import {
  VERIFICATION_WORDS as VW, VERIFIED_BODY_MAX, VERIFIED_EVIDENCE_MAX, dayLabel, londonDay, recheckDay, verificationState,
} from '@/lib/network-verification'

// ── Status Update Dropdown ────────────────────────────────────────────────────
const STATUS_OPTIONS: Record<string, string[]> = {
  help_requests:       [...RECORD_STATUSES.help_requests],
  contact_submissions: [...RECORD_STATUSES.contact_submissions],
  firms_applications:  ['pending', 'under_review', 'approved', 'rejected', LEFT_STATUS],
  email_subscribers:   [...RECORD_STATUSES.email_subscribers], // never back to subscribed: that is the person's own yes
}

const STATUS_STYLE: Record<string, { bg: string; color: string }> = {
  open:         { bg: 'rgba(59,130,246,0.12)',  color: '#60a5fa' },
  new:          { bg: 'rgba(59,130,246,0.12)',  color: '#60a5fa' },
  spam:         { bg: 'rgba(100,116,139,0.12)', color: '#94a3b8' },
  in_progress:  { bg: 'rgba(245,158,11,0.12)',  color: '#fbbf24' },
  resolved:     { bg: 'rgba(16,185,129,0.12)',  color: '#34d399' },
  closed:       { bg: 'rgba(100,116,139,0.12)', color: '#94a3b8' },
  pending:      { bg: 'rgba(245,158,11,0.12)',  color: '#fbbf24' },
  under_review: { bg: 'rgba(139,92,246,0.12)',  color: '#a78bfa' },
  approved:     { bg: 'rgba(16,185,129,0.12)',  color: '#34d399' },
  rejected:     { bg: 'rgba(239,68,68,0.12)',   color: '#f87171' },
  left:         { bg: 'rgba(100,116,139,0.12)', color: '#94a3b8' },
  subscribed:   { bg: 'rgba(16,185,129,0.12)',  color: '#34d399' },
  unsubscribed: { bg: 'rgba(239,68,68,0.12)',   color: '#f87171' },
  error:        { bg: 'rgba(239,68,68,0.12)',   color: '#f87171' },
}

// A1-3: a status is shown by its own name when it has one.
const statusName = (value: string): string => (value === LEFT_STATUS ? LEFT_STATUS_LABEL : value.replace('_', ' '))

interface StatusBadgeProps {
  id: string
  table: string
  currentStatus: string
  /** Called with the new status once it is saved. */
  onChange?: (status: string) => void
  /** A1-2: an application whose address is not yet confirmed can be refused, not approved. */
  unconfirmed?: boolean
}

export function StatusBadge({ id, table, currentStatus, onChange, unconfirmed = false }: StatusBadgeProps) {
  const router = useRouter()
  const [status, setStatus]   = useState(currentStatus ?? 'open')
  const [saving, setSaving]   = useState(false)
  const [error, setError]     = useState(false)
  const [open, setOpen]       = useState(false)
  const [toast, setToast]     = useState<{ msg: string; ok: boolean } | null>(null)
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  // The page reads the record again (a reply moves it on): the badge follows.
  useEffect(() => { setStatus(currentStatus ?? 'open') }, [currentStatus])
  const options = (STATUS_OPTIONS[table] ?? [])
    .filter(o => !unconfirmed || o === 'pending' || o === 'rejected')
    // A1-3: only an approved member can leave the network.
    .filter(o => o !== LEFT_STATUS || status === 'approved' || status === LEFT_STATUS)
  const style   = error ? STATUS_STYLE.error : (STATUS_STYLE[status] ?? STATUS_STYLE.open)

  function openDropdown() {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect()
      // The menu is fixed to the window, as the button's own place is: the scrolled distance is not added (it stood far
      // below its button on a scrolled page). Near the foot of the window it opens upwards.
      const height = options.length * 32 + 4
      const below = rect.bottom + 4
      setDropPos({ top: below + height > window.innerHeight && rect.top - 4 - height > 0 ? rect.top - 4 - height : below, left: rect.left })
    }
    setOpen(o => !o)
  }

  // It does not follow its button, so it closes when the page moves, and with Escape.
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus() } }
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('keydown', key) }
  }, [open])

  async function handleSelect(newStatus: string) {
    if (newStatus === status) { setOpen(false); return }
    if (table === 'email_subscribers' && !window.confirm('Take this address off the list? Only the person can subscribe again.')) { setOpen(false); return }
    // These two send the applicant an e-mail at once (a payroll or unconfirmed one gets none, and the notice says so).
    if (table === 'firms_applications' && (newStatus === 'approved' || newStatus === 'rejected')
      && !window.confirm(`Set this application to ${newStatus}? The applicant is told by e-mail at once (a payroll specialist, or an address that is not confirmed, gets none).`)) { setOpen(false); return }
    setSaving(true); setOpen(false); setError(false)
    try {
      const res = await adminFetch('/api/roodber8/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_status', table, id, payload: { status: newStatus } }),
      })
      if (!res.ok) {
        // A1-3: a refused status says why (the route's own sentence).
        const refused = res.status < 500 ? await res.json().catch(() => null) : null
        if (typeof refused?.error === 'string') {
          setToast({ msg: refused.error, ok: false })
          setTimeout(() => setToast(null), 6000)
        }
        setError(true)
        setTimeout(() => setError(false), 3000)
      } else {
        setStatus(newStatus)
        onChange?.(newStatus)
        if (table === 'firms_applications' && (newStatus === 'approved' || newStatus === 'rejected')) {
          try {
            const notifyRes = await adminFetch('/api/roodber8/notify-firm', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, status: newStatus }),
            })
            // A1-1: a payroll registration gets no decision e-mail; say so.
            const sent = await notifyRes.json().catch(() => null)
            if (notifyRes.ok && sent?.emailed === false) {
              setToast({ msg: sent.reason === 'unconfirmed' ? UNCONFIRMED_NO_EMAIL_NOTE : PAYROLL_NO_EMAIL_NOTE, ok: true })
            } else if (notifyRes.ok) {
              setToast({ msg: newStatus === 'approved' ? '✓ Approval email sent to applicant' : '✓ Rejection email sent to applicant', ok: true })
            } else {
              setToast({ msg: typeof sent?.error === 'string' ? sent.error : TOLD_WORDS.unsure, ok: false })
            }
          } catch {
            setToast({ msg: TOLD_WORDS.unsure, ok: false })
          }
          setTimeout(() => setToast(null), 10000)
          router.refresh() // whether the applicant was told stands on the card
        }
      }
    } catch {
      setError(true)
      setTimeout(() => setError(false), 3000)
    } finally { setSaving(false) }
  }

  return (
    <>
      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 px-5 py-3 rounded-xl text-sm font-semibold shadow-2xl"
          style={{
            transform: 'translateX(-50%)',
            background: toast.ok ? 'rgba(16,185,129,0.95)' : 'rgba(245,158,11,0.95)',
            color: '#fff',
            border: toast.ok ? '1px solid #059669' : '1px solid #d97706',
          }}>
          {toast.msg}
        </div>
      )}
      <div className="relative inline-block">
        <button
          ref={btnRef}
          onClick={openDropdown}
          disabled={saving || !options.some(o => o !== status)}
          aria-expanded={open}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all"
          style={{ background: style.bg, color: style.color, border: '1px solid ' + style.color + '30' }}>
          {saving ? <Loader2 size={10} className="animate-spin" /> : null}
          {error ? 'failed — retry' : statusName(status)}
          {!saving && options.some(o => o !== status) && <span style={{ opacity: 0.6 }}>▾</span>}
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div className="fixed z-50 rounded-xl overflow-hidden shadow-2xl"
              style={{ top: dropPos.top, left: dropPos.left, background: '#0d1424', border: '1px solid #1a2238', minWidth: 140 }}>
              {options.map(opt => {
                const s = STATUS_STYLE[opt] ?? STATUS_STYLE.open
                return (
                  <button key={opt} onClick={() => handleSelect(opt)}
                    className="w-full text-left px-3 py-2 text-xs font-semibold flex items-center gap-2 transition-colors hover:bg-white/5"
                    style={{ color: s.color }}>
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: s.color }} />
                    {statusName(opt)}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>
    </>
  )
}

// ── Delete Button ─────────────────────────────────────────────────────────────
interface DeleteButtonProps {
  id: string
  table: string
  label?: string
  onDeleted?: () => void
}

export function DeleteButton({ id, table, label = 'Delete', onDeleted }: DeleteButtonProps) {
  const [confirm, setConfirm]   = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError]       = useState(false)

  async function handleDelete() {
    setDeleting(true); setError(false)
    try {
      const res = await adminFetch('/api/roodber8/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', table, id }),
      })
      if (!res.ok) {
        setError(true)
        setTimeout(() => { setError(false); setConfirm(false) }, 3000)
      } else {
        onDeleted?.()
        window.location.reload()
      }
    } catch {
      setError(true)
      setTimeout(() => { setError(false); setConfirm(false) }, 3000)
    } finally { setDeleting(false) }
  }

  if (error) {
    return (
      <span className="text-xs font-semibold px-2 py-1 rounded-lg"
        style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171' }}>
        Failed — try again
      </span>
    )
  }

  if (confirm) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="text-xs" style={{ color: '#f87171' }}>Sure?</span>
        <button onClick={handleDelete} disabled={deleting}
          className="text-xs font-bold px-2 py-1 rounded-lg"
          style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
          {deleting ? <Loader2 size={10} className="animate-spin inline" /> : 'Yes'}
        </button>
        <button onClick={() => setConfirm(false)}
          className="text-xs px-2 py-1 rounded-lg"
          style={{ color: '#8a98b3' }}>No</button>
      </div>
    )
  }

  return (
    <button onClick={() => setConfirm(true)}
      className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg transition-colors hover:bg-red-500/10"
      style={{ color: '#8a98b3' }}>
      <Trash2 size={11} />
      {label}
    </button>
  )
}

// ── Notes Field ──────────────────────────────────────────────────────────────
interface NotesFieldProps {
  id: string
  table: string
  initialNotes?: string | null
}

export function NotesField({ id, table, initialNotes }: NotesFieldProps) {
  const [notes, setNotes]   = useState(initialNotes ?? '')
  // What the server holds: a note is saved when it differs from that, not from what the page was opened with.
  const [held, setHeld]     = useState(initialNotes ?? '')
  const notesRef = useRef(notes); notesRef.current = notes
  const heldRef = useRef(held); heldRef.current = held
  // The page read the record again: a field nobody has changed shows the new words; words being written stay.
  useEffect(() => {
    const now = initialNotes ?? ''
    if (notesRef.current === heldRef.current) setNotes(now)
    setHeld(now)
  }, [initialNotes])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved]   = useState(false)
  const [error, setError]   = useState(false)
  const [same, setSame]     = useState(false)
  // What a colleague saved while these words were being written: shown, and replaced only by a press of Save.
  const [theirs, setTheirs] = useState<string | null>(null)
  // The words the writer had read when the first letter was typed.
  const read = useRef(initialNotes ?? '')

  async function handleSave(pressed = false) {
    // A press with nothing new says so: a button that does nothing looks broken (PA5).
    if (pressed && !saving && notes === held) { setSame(!saved); return }
    if (saving || notes === held || (theirs !== null && !pressed)) return
    setSaving(true); setSaved(false); setError(false); setSame(false)
    try {
      const res = await adminFetch('/api/roodber8/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_notes', table, id, payload: { notes, was: theirs ?? read.current } }),
      })
      const refused = res.status === 409 ? await res.json().catch(() => null) as { held?: unknown } | null : null
      if (typeof refused?.held === 'string') {
        setTheirs(refused.held)
      } else if (!res.ok) {
        setError(true)
      } else {
        setHeld(notes); setTheirs(null); read.current = notes
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      }
    } catch {
      setError(true)
    } finally { setSaving(false) }
  }

  return (
    <div className="mt-3 w-full">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: '#8a98b3' }}>
          Internal Notes
        </span>
        <span role="status" className="text-xs font-semibold" style={{ color: saved ? '#34d399' : '#8a98b3' }}>{saved ? 'Saved ✓' : same ? 'Nothing new to save' : ''}</span>
        {error && <span role="alert" className="text-xs font-semibold" style={{ color: '#f87171' }}>Not saved. Your words are still here: press Save again.</span>}
      </div>
      <div className="flex gap-2 items-start">
        <textarea
          aria-label="Internal notes"
          maxLength={NOTES_MAX}
          value={notes}
          onChange={e => { if (notes === held) read.current = held; setSame(false); setNotes(e.target.value) }}
          onBlur={() => void handleSave()}
          placeholder="For the team only, saved when you leave the field. The person may ask to see it."
          rows={2}
          className="flex-1 rounded-xl px-3 py-2 text-xs resize-none focus:outline-none"
          style={{
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid #1a2238',
            color: '#94a3b8',
            lineHeight: 1.6,
          }}
        />
        <button
          onClick={() => void handleSave(true)}
          disabled={saving}
          className="px-3 py-2 rounded-xl text-xs font-bold shrink-0"
          style={{ background: '#0C1A3D', color: '#C9982A', border: '1px solid #C9982A' }}>
          {saving ? <Loader2 size={10} className="animate-spin inline" /> : 'Save'}
        </button>
      </div>
      {theirs !== null && <p role="alert" className="text-xs mt-1.5 whitespace-pre-line break-words" style={{ color: '#fbbf24' }}>{RECORD_WORDS.notesMoved} “{theirs || 'nothing'}”</p>}
    </div>
  )
}

// ── Was the applicant told? (PA1) ────────────────────────────────────────────
// A failed e-mail was said for four seconds and then forgotten: it stands here for as long as it is true, with its button.
function DecisionTold({ id, status, emailedAt, decidedAt }: { id: string; status: string; emailedAt: string | null; decidedAt: string | null }) {
  const router = useRouter()
  const [told, setTold] = useState(emailedAt), [why, setWhy] = useState('')
  const before = decidedBefore(decidedAt)
  const [state, setState] = useState<'' | 'sending' | 'failed'>('')
  useEffect(() => { setTold(emailedAt) }, [emailedAt])
  if (told) return <span className="text-xs" style={{ color: '#8a98b3' }}>{DECISION_WORDS.told} on {londonDate(told)}</span>
  const send = async () => {
    if (state === 'sending' || !window.confirm(`${before ? TOLD_WORDS.askBefore + '\n\n' : ''}Tell the applicant by e-mail that the application is ${status}?`)) return
    setState('sending')
    try {
      const res = await adminFetch('/api/roodber8/notify-firm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) })
      const body = await res.json().catch(() => null) as { emailedAt?: string; error?: unknown } | null
      if (!res.ok || !body?.emailedAt) { setState('failed'); setWhy(typeof body?.error === 'string' ? body.error : TOLD_WORDS.unsure); return }
      setTold(body.emailedAt); setState(''); router.refresh()
    } catch { setState('failed'); setWhy(TOLD_WORDS.unsure) }
  }
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <span role="status" className="text-xs" style={{ color: state === 'failed' ? '#f87171' : before ? '#8a98b3' : '#fbbf24' }}>{state === 'failed' ? why : before ? TOLD_WORDS.before : DECISION_WORDS.noneNoted}</span>
      <button onClick={send} disabled={state === 'sending'} className="text-xs font-bold px-2.5 py-1 rounded-lg disabled:opacity-50"
        style={{ background: 'rgba(37,99,235,0.1)', color: '#60a5fa', border: '1px solid rgba(37,99,235,0.2)' }}>{state === 'sending' ? '…' : DECISION_WORDS.again}</button>
    </span>
  )
}

// ── Firm Application Card (Accordion) ────────────────────────────────────────
interface FirmApplicationCardProps {
  item: {
    id: string
    left_at?: string | null
    verified_on?: string | null
    verified_body?: string | null
    verified_evidence?: string | null
    firm_name?: string
    contact_name?: string
    contact_email?: string
    contact_phone?: string
    website?: string
    firm_type?: string
    platform?: string
    status?: string
    message?: string
    years_of_experience?: string
    languages?: string
    notes?: string
    created_at?: string
    member_kind?: string | null
    country?: string | null
    city?: string | null
    whatsapp?: string | null
    linkedin_url?: string | null
    expertise?: string[] | null
    current_work?: string | null
    availability?: string | null
    confirm_token?: string | null
    confirmed_at?: string | null
    decision_emailed_at?: string | null
    reviewed_at?: string | null
    last_reply_at?: string | null
    yearly_confirmed_on?: string | null
  }
}

// ── Verification (VP-1, D761, D762) ──────────────────────────────────────────
// What the owner checked about an APPROVED network member, and when. Admin only.
type Verification = { on: string | null; body: string; evidence: string }

const VERIFY_BADGE: Record<'verified' | 'due', { label: string; bg: string; color: string; border: string }> = {
  verified: { label: VW.badgeVerified, bg: 'rgba(37,99,235,0.12)', color: '#93c5fd', border: 'rgba(37,99,235,0.4)' },
  due:      { label: VW.badgeDue,      bg: 'rgba(245,158,11,0.1)', color: '#fbbf24', border: 'rgba(245,158,11,0.35)' },
}

export function VerificationBlock({ id, value, onChange }: { id: string; value: Verification; onChange: (v: Verification) => void }) {
  const [body, setBody]         = useState(value.body)
  const [evidence, setEvidence] = useState(value.evidence)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const today = londonDay()
  const state = verificationState({ status: 'approved', verified_on: value.on }, today)
  const due = value.on ? recheckDay(value.on) : null

  async function save(verified: boolean) {
    if (saving) return
    if (verified && !body.trim()) { setError(VW.needBody); return }
    setSaving(true)
    setError('')
    try {
      const res = await adminFetch('/api/roodber8/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_verification', table: 'firms_applications', id, payload: { verified, body, evidence } }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.verification) { setError(typeof data?.error === 'string' ? data.error : VW.failed); return }
      const v = data.verification
      const next = { on: v.verified_on ?? null, body: v.verified_body ?? '', evidence: v.verified_evidence ?? '' }
      setBody(next.body)
      setEvidence(next.evidence)
      onChange(next)
    } catch {
      setError(VW.failed)
    } finally {
      setSaving(false)
    }
  }

  const input = 'w-full rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
  const inputStyle = { background: '#111827', border: '1px solid #1f2937', color: '#e2e8f0' }
  const label = 'block text-xs font-semibold mb-1'

  return (
    <div className="pt-3 border-t" style={{ borderColor: '#1a2238' }}>
      <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: '#8a98b3' }}>{VW.heading}</p>
      {state === 'none'
        ? <p className="text-sm mb-3" style={{ color: '#94a3b8' }}>{VW.none}</p>
        : (
          <div className="mb-3">
            <p className="text-sm font-semibold" style={{ color: '#e2e8f0' }}>{VW.verifiedOn(dayLabel(value.on ?? ''), value.body)}</p>
            {value.evidence && <p className="text-sm mt-0.5" style={{ color: '#94a3b8' }}>{value.evidence}</p>}
            {due && <p className="text-xs mt-1" style={{ color: state === 'due' ? '#fbbf24' : '#8a98b3' }}>{VW.recheckDue(dayLabel(due))}</p>}
          </div>
        )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor={`vb-${id}`} className={label} style={{ color: '#94a3b8' }}>{VW.bodyLabel}</label>
          <input id={`vb-${id}`} type="text" value={body} maxLength={VERIFIED_BODY_MAX} placeholder={VW.bodyHint}
            onChange={e => setBody(e.target.value)} className={input} style={inputStyle} />
        </div>
        <div>
          <label htmlFor={`ve-${id}`} className={label} style={{ color: '#94a3b8' }}>{VW.evidenceLabel}</label>
          <input id={`ve-${id}`} type="text" value={evidence} maxLength={VERIFIED_EVIDENCE_MAX} placeholder={VW.evidenceHint}
            onChange={e => setEvidence(e.target.value)} className={input} style={inputStyle} />
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap mt-3">
        <button type="button" onClick={() => save(true)} disabled={saving}
          className="px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-60"
          style={{ background: '#0C1A3D', color: '#C9982A', border: '1px solid #C9982A' }}>
          {saving ? VW.saving : state === 'none' ? VW.mark : VW.recheck}
        </button>
        {state !== 'none' && (
          <button type="button" onClick={() => save(false)} disabled={saving}
            className="px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-60"
            style={{ background: 'rgba(239,68,68,0.08)', color: '#f87171', border: '1px solid rgba(239,68,68,0.25)' }}>
            {VW.remove}
          </button>
        )}
        {error && <p className="text-xs" role="alert" style={{ color: '#f87171' }}>{error}</p>}
      </div>
    </div>
  )
}

export function FirmApplicationCard({ item }: FirmApplicationCardProps) {
  const [expanded, setExpanded] = useState(false)
  const [verification, setVerification] = useState<Verification>({ on: item.verified_on ?? null, body: item.verified_body ?? '', evidence: item.verified_evidence ?? '' })
  // The status as last saved from this card, so the badge and the block follow a change at once (VP-2).
  const [status, setStatus] = useState(item.status)
  // A day read before a change on this card is an old day: after a change the line says "today" until the list is read again.
  const [touched, setTouched] = useState(false)
  const verifyState = verificationState({ status, verified_on: verification.on }, londonDay())

  const msg = item.message ?? ''
  const locationMatch = msg.match(/Location: ([^\n]+)/)
  const specialismsMatch = msg.match(/Specialisms: ([^\n]+)/)
  // A1-1: an application from a country page has "Joining: ... ." between the tag and the qualifications.
  const qualsMatch = msg.match(/\[(FIRM|INDEPENDENT)\]\s*(?:Joining: [^.]*\.\s*)?Qualifications:\s*([^.]+)/)
  const qualsText = qualsMatch ? qualsMatch[2].trim() : null
  // A1-2: the kind from its own column, else from the text; the details the forms now store.
  const kindLabel = applicationLabelOf(item)
  const unconfirmed = isNotYetConfirmed(item)
  const details: [string, string][] = ([
    ['WhatsApp', item.whatsapp ?? ''],
    ['Studies or work', item.current_work ?? ''],
    ['Time', item.availability ?? ''],
  ] as [string, string][]).filter(([, value]) => value)
  const aboutText = msg
    .replace(/Location: [^\n]+\n?/g, '')
    .replace(/Specialisms: [^\n]+\n?/g, '')
    .replace(/\[(FIRM|INDEPENDENT)\]\s*(Joining: [^.]*\.\s*)?Qualifications:[^.]*\.?/g, '$2')
    .replace(/By submitting this application.*?acceptance into the network\.?/gi, '')
    .trim()
  const quals = qualsText ? qualsText.split(',').map((q: string) => q.trim()).filter(Boolean) : []
  const specs = specialismsMatch ? specialismsMatch[1].split(',').map((s: string) => s.trim()).filter(Boolean) : []

  return (
    <div className="border-b last:border-b-0 transition-colors hover:bg-white/[0.01]" style={{ borderColor: '#1a2238' }}>
      {/* ── Collapsed header — always visible ── */}
      <div className="px-6 py-4 flex items-center gap-4">
        {/* Avatar */}
        <div className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0"
          style={{ background: 'rgba(139,92,246,0.15)', color: '#a78bfa', border: '1px solid rgba(139,92,246,0.25)' }}>
          {(item.firm_name || item.contact_name || '?')[0].toUpperCase()}
        </div>

        {/* Name + badges */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-white font-bold text-sm">{item.firm_name ?? '—'}</p>
            {item.firm_type && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-lg"
                style={{ background: 'rgba(139,92,246,0.1)', color: '#a78bfa', border: '1px solid rgba(139,92,246,0.2)' }}>
                {item.firm_type}
              </span>
            )}
            <span className="text-xs font-semibold px-2 py-0.5 rounded-lg" data-kind-badge
              style={{ background: 'rgba(201,152,42,0.1)', color: '#C9982A', border: '1px solid rgba(201,152,42,0.3)' }}>
              {kindLabel}
            </span>
            {item.platform === 'et'
              ? <span className="text-xs font-bold px-2 py-0.5 rounded-lg" style={{ background: 'rgba(26,71,49,0.3)', color: '#34d399', border: '1px solid rgba(26,71,49,0.6)' }}>ET</span>
              : <span className="text-xs font-bold px-2 py-0.5 rounded-lg" style={{ background: 'rgba(37,99,235,0.15)', color: '#93c5fd', border: '1px solid rgba(37,99,235,0.5)' }}>AB</span>
            }
            {unconfirmed && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-lg" data-not-confirmed
                style={{ background: 'rgba(239,68,68,0.1)', color: '#f87171', border: '1px solid rgba(239,68,68,0.3)' }}>
                {NOT_CONFIRMED_LABEL}
              </span>
            )}
            <StatusBadge id={item.id} table="firms_applications" currentStatus={item.status ?? 'pending'} onChange={next => { setStatus(next); setTouched(true) }} unconfirmed={unconfirmed} />
            {verifyState !== 'none' && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-lg"
                style={{ background: VERIFY_BADGE[verifyState].bg, color: VERIFY_BADGE[verifyState].color, border: `1px solid ${VERIFY_BADGE[verifyState].border}` }}>
                {VERIFY_BADGE[verifyState].label}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-0.5 text-xs flex-wrap" style={{ color: '#8a98b3' }}>
            <span style={{ color: '#94a3b8' }}>{item.contact_name ?? '—'}</span>
            {/* A1-3: nobody is written to at an address its owner has not confirmed. */}
            {unconfirmed
              ? <span data-address-not-confirmed>{item.contact_email ?? '—'}</span>
              : <a href={'mailto:' + item.contact_email} style={{ color: '#60a5fa' }}>{item.contact_email ?? '—'}</a>}
            {locationMatch && <span>{locationMatch[1]}</span>}
            <span>{londonDate(item.created_at)}</span>
            {item.last_reply_at && <span style={{ color: '#34d399' }}>Answered {londonDate(item.last_reply_at, true)}</span>}
            {(status === 'approved' || status === 'rejected') && !unconfirmed && kindGetsDecisionEmail(applicationKindOf({ member_kind: item.member_kind, message: item.message ?? null })) && (
              <DecisionTold key={status} id={item.id} status={status} emailedAt={status === item.status ? item.decision_emailed_at ?? null : null} decidedAt={status === item.status ? item.reviewed_at ?? null : new Date().toISOString()} />
            )}
          </div>
          {status === LEFT_STATUS && (
            <p className="text-xs mt-1" data-left-line style={{ color: '#94a3b8' }}>{leftLine(item.status === LEFT_STATUS && !touched ? item.left_at : null)}</p>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {!unconfirmed && <ReplyButton table="firms_applications" id={item.id} email={item.contact_email ?? ''} name={item.contact_name} subject={applicationReplySubject(item)} />}
          <DeleteButton id={item.id} table="firms_applications" />
          <button
            onClick={() => setExpanded(e => !e)}
            className="flex items-center justify-center w-7 h-7 rounded-lg transition-colors"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid #1a2238' }}
            aria-label={expanded ? 'Collapse' : 'Expand'}>
            <ChevronDown size={14} style={{ color: '#8a98b3', transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }} />
          </button>
        </div>
      </div>

      {/* ── Expanded details ── */}
      {expanded && (
        <div className="px-6 pb-6 space-y-5" style={{ paddingLeft: '64px' }}>

          {/* Detail grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {locationMatch && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#8a98b3' }}>Location</p>
                <p className="text-sm" style={{ color: '#cbd5e1' }}>{locationMatch[1]}</p>
              </div>
            )}
            {(item.years_of_experience || item.languages) && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#8a98b3' }}>Experience / Languages</p>
                <p className="text-sm" style={{ color: '#cbd5e1' }}>
                  {[item.years_of_experience, item.languages].filter(Boolean).join(' · ')}
                </p>
              </div>
            )}
            {details.map(([label, value]) => (
              <div key={label}>
                <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#8a98b3' }}>{label}</p>
                <p className="text-sm" style={{ color: '#cbd5e1' }}>{value}</p>
              </div>
            ))}
            {item.linkedin_url && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#8a98b3' }}>LinkedIn</p>
                {isWebAddress(item.linkedin_url)
                  ? <a href={item.linkedin_url} target="_blank" rel="noopener noreferrer" className="text-sm hover:opacity-80" style={{ color: '#60a5fa' }}>{item.linkedin_url}</a>
                  : <p className="text-sm" style={{ color: '#cbd5e1' }}>{item.linkedin_url}</p>}
              </div>
            )}
            {item.contact_phone && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#8a98b3' }}>Phone</p>
                <p className="text-sm" style={{ color: '#cbd5e1' }}>{item.contact_phone}</p>
              </div>
            )}
            {item.website && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#8a98b3' }}>Website</p>
                {isWebAddress(item.website)
                  ? (
                    <a href={item.website} target="_blank" rel="noopener noreferrer"
                      className="text-sm flex items-center gap-1 hover:opacity-80" style={{ color: '#60a5fa' }}>
                      <Globe size={11} /> {item.website}
                    </a>
                  )
                  : <p className="text-sm" style={{ color: '#cbd5e1' }}>{item.website}</p>}
              </div>
            )}
          </div>

          {/* Qualifications chips */}
          {quals.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: '#8a98b3' }}>Qualifications</p>
              <div className="flex flex-wrap gap-1.5">
                {quals.map((q: string) => (
                  <span key={q} className="text-xs font-semibold px-2.5 py-1 rounded-lg"
                    style={{ background: 'rgba(16,185,129,0.08)', color: '#34d399', border: '1px solid rgba(16,185,129,0.2)' }}>
                    {q}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Specialisms chips */}
          {specs.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: '#8a98b3' }}>Specialisms</p>
              <div className="flex flex-wrap gap-1.5">
                {specs.map((s: string) => (
                  <span key={s} className="text-xs font-semibold px-2.5 py-1 rounded-lg"
                    style={{ background: 'rgba(37,99,235,0.08)', color: '#60a5fa', border: '1px solid rgba(37,99,235,0.2)' }}>
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* About */}
          {aboutText && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: '#8a98b3' }}>About</p>
              <p className="text-sm leading-relaxed" style={{ color: '#8a98b3' }}>{aboutText}</p>
            </div>
          )}

          {/* Verification: approved applications only */}
          {status === 'approved' && <VerificationBlock id={item.id} value={verification} onChange={setVerification} />}
          {status === 'approved' && <YearlyConfirmation id={item.id} confirmedAt={item.confirmed_at} first={item.yearly_confirmed_on} />}

          {/* Internal notes */}
          <div className="pt-3 border-t" style={{ borderColor: '#1a2238' }}>
            <NotesField id={item.id} table="firms_applications" initialNotes={item.notes} />
          </div>

        </div>
      )}
    </div>
  )
}
