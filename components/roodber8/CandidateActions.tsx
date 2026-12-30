'use client'
// Approve or reject a candidate (PA1): one call saves the state and tells the person. When the e-mail did not go out the
// screen says so for as long as it is true, with a button that sends it.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminFetch } from '@/lib/admin-fetch'
import { FREELANCING_NO_EMAIL_NOTE, isFreelancingPathway } from '@/lib/freelancing-pathway'
import { DECISION_WORDS, RECORD_WORDS, londonDate } from '@/lib/admin-records'
import { TOLD_WORDS, decidedBefore } from '@/lib/decision-told'

interface CandidateActionButtonsProps {
  id: string
  currentStatus: string
  email: string
  name: string
  pathway?: string | null
  emailedAt?: string | null
  /** When the decision was made; an old one is not offered as if nobody had been told. */
  decidedAt?: string | null
}

export function CandidateActionButtons({ id, currentStatus, email, name, pathway, emailedAt = null, decidedAt = null }: CandidateActionButtonsProps) {
  const router = useRouter()
  const [status, setStatus] = useState(currentStatus)
  const [told, setTold] = useState(emailedAt)
  const [loading, setLoading] = useState(false)
  const [note, setNote] = useState<{ msg: string; ok: boolean } | null>(null)
  useEffect(() => { setStatus(currentStatus); setTold(emailedAt) }, [currentStatus, emailedAt])

  const silent = isFreelancingPathway(pathway)
  const decided = status === 'active' || status === 'rejected'
  const before = status === currentStatus && decidedBefore(decidedAt)

  const decide = async (next: string, again: boolean) => {
    if (loading) return
    // One press sends an e-mail that cannot be called back, so it is asked first.
    const who = name || email, verb = next === 'active' ? 'Approve' : 'Reject'
    const ask = again ? `${before ? TOLD_WORDS.askBefore + '\n\n' : ''}Tell ${who} by e-mail that the registration is ${next === 'active' ? 'approved' : 'rejected'}?`
      : silent ? `${verb} ${who}? No e-mail is sent.` : `${verb} ${who}? An e-mail tells them at once.`
    if (!window.confirm(ask)) return
    setLoading(true); setNote(null)
    try {
      const res = await adminFetch('/api/roodber8/notify-candidate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status: next, again }),
      })
      const body = await res.json().catch(() => null) as { error?: unknown; emailed?: unknown; emailedAt?: string | null; silent?: unknown; why?: unknown } | null
      if (!res.ok || !body) { setNote({ msg: typeof body?.error === 'string' ? body.error : RECORD_WORDS.notSaved, ok: false }); return }
      setStatus(next); setTold(body.emailedAt ?? null)
      setNote(body.silent === true ? { msg: 'Saved. ' + FREELANCING_NO_EMAIL_NOTE, ok: true }
        : body.emailed === true ? { msg: 'Saved, and the person is told by e-mail.', ok: true } : { msg: typeof body.why === 'string' ? body.why : TOLD_WORDS.unsure, ok: false })
      router.refresh()
    } catch {
      setNote({ msg: RECORD_WORDS.notSaved, ok: false })
    } finally { setLoading(false) }
  }

  const button = 'text-xs font-bold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50'
  const green = { background: 'rgba(16,185,129,0.12)', color: '#34d399', border: '1px solid rgba(16,185,129,0.2)' }
  const red = { background: 'rgba(239,68,68,0.12)', color: '#f87171', border: '1px solid rgba(239,68,68,0.2)' }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {status !== 'active' && <button onClick={() => decide('active', false)} disabled={loading} className={button} style={green}>{loading ? '…' : 'Approve'}</button>}
      {status !== 'rejected' && <button onClick={() => decide('rejected', false)} disabled={loading} className={button} style={red}>{loading ? '…' : 'Reject'}</button>}
      {decided && !silent && (told
        ? <span className="text-xs" style={{ color: '#8a98b3' }}>{DECISION_WORDS.told} on {londonDate(told)}</span>
        : <>
            <span className="text-xs" style={{ color: before ? '#8a98b3' : '#fbbf24' }}>{before ? TOLD_WORDS.before : DECISION_WORDS.noneNoted}</span>
            <button onClick={() => decide(status, true)} disabled={loading} className={button}
              style={before ? { background: 'transparent', color: '#8a98b3', border: '1px solid #1f2937' } : { background: 'rgba(37,99,235,0.1)', color: '#60a5fa', border: '1px solid rgba(37,99,235,0.2)' }}>{loading ? '…' : DECISION_WORDS.again}</button>
          </>)}
      <span role="status" className="text-xs font-semibold" style={{ color: note?.ok ? '#34d399' : '#f87171' }}>{note?.msg ?? ''}</span>
    </div>
  )
}
