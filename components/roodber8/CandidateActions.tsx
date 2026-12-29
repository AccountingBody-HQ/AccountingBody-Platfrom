'use client'

import { useState } from 'react'
import { adminFetch } from '@/lib/admin-fetch'
import { FREELANCING_NO_EMAIL_NOTE, isFreelancingPathway } from '@/lib/freelancing-pathway'

interface CandidateActionButtonsProps {
  id: string
  currentStatus: string
  email: string
  name: string
  platform: string
  pathway?: string | null
}

export function CandidateActionButtons({ id, currentStatus, email, name, platform, pathway }: CandidateActionButtonsProps) {
  const [status, setStatus] = useState(currentStatus)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)

  const updateStatus = async (newStatus: string) => {
    if (newStatus === status) return
    // One press sends an e-mail that cannot be called back, so it is asked first.
    const who = name || email
    const ask = isFreelancingPathway(pathway)
      ? `${newStatus === 'active' ? 'Approve' : 'Reject'} ${who}? No e-mail is sent.`
      : `${newStatus === 'active' ? 'Approve' : 'Reject'} ${who}? An e-mail tells them at once.`
    if (!window.confirm(ask)) return
    setLoading(true)
    setToast(null)
    try {
      const res = await adminFetch('/api/roodber8/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_status',
          table: 'job_seeker_registrations',
          id,
          payload: { status: newStatus, reviewed_at: new Date().toISOString() },
        }),
      })
      if (!res.ok) throw new Error('Status update failed')

      // A registration of interest gets no approval or decision e-mail.
      if (isFreelancingPathway(pathway)) {
        setStatus(newStatus)
        setToast({ msg: '✓ Status updated. ' + FREELANCING_NO_EMAIL_NOTE, ok: true })
        return
      }

      const emailRes = await adminFetch('/api/roodber8/notify-candidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status: newStatus, email, name, platform }),
      })

      setStatus(newStatus)
      setToast({
        msg: emailRes.ok
          ? (newStatus === 'active' ? '✓ Approval email sent' : '✓ Rejection email sent')
          : '✓ Status updated (email failed)',
        ok: emailRes.ok,
      })
    } catch {
      setToast({ msg: '✗ Update failed', ok: false })
    } finally {
      setLoading(false)
      setTimeout(() => setToast(null), isFreelancingPathway(pathway) ? 8000 : 3000)
    }
  }

  return (
    <div className="flex items-center gap-2">
      {toast && (
        <span className="text-xs font-semibold px-2 py-1 rounded-lg"
          style={{ color: toast.ok ? '#34d399' : '#f87171', background: toast.ok ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)' }}>
          {toast.msg}
        </span>
      )}
      {status !== 'active' && (
        <button onClick={() => updateStatus('active')} disabled={loading}
          className="text-xs font-bold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
          style={{ background: 'rgba(16,185,129,0.12)', color: '#34d399', border: '1px solid rgba(16,185,129,0.2)' }}>
          {loading ? '...' : 'Approve'}
        </button>
      )}
      {status !== 'rejected' && (
        <button onClick={() => updateStatus('rejected')} disabled={loading}
          className="text-xs font-bold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
          style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171', border: '1px solid rgba(239,68,68,0.2)' }}>
          {loading ? '...' : 'Reject'}
        </button>
      )}
    </div>
  )
}
