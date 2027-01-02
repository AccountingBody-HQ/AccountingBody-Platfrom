// lib/tell-employer.ts — the e-mail of our decision to the employer who sent a listing (PA2). One function for the team's
// button and for the adviser's desk (DS1): moved here unchanged from the route of one job.
import { checkEmailSend } from '@/lib/email-check'
import { TOLD_WORDS, mailRefused } from '@/lib/decision-told'
import { ERASED_EMAIL } from '@/lib/erased-person'
import { sendJobApprovalEmail, sendJobRejectionEmail } from '@/lib/jobEmails'
import type { Job } from '@/lib/jobs'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

// The short code of a caught value, for log lines.
export function shortCode(v: unknown): string {
  const code = typeof v === 'object' && v !== null ? (v as Record<string, unknown>).code : undefined
  return typeof code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(code) ? code : 'no-code'
}

/**
 * Tells the employer of the decision that stands on the listing, once within a day however often it is asked, and notes
 * when. An imported or hand-made listing has nobody to tell, nor has a post whose person was erased. Never throws: the decision itself is saved already (PA2).
 */
export async function tellEmployer(job: Job): Promise<{ emailed: boolean; emailedAt: string | null; nobody?: true; why?: string }> {
  if (job.source !== 'employer' || !job.employer_email || job.employer_email === ERASED_EMAIL) return { emailed: false, emailedAt: null, nobody: true }
  try {
    const once = `job-decision/${job.id}/${job.status}/${Date.parse(job.published_at ?? '') || 0}`
    const sent = job.status === 'active' ? await sendJobApprovalEmail(job, job.manage_token ?? '', once) : await sendJobRejectionEmail(job, once)
    if (!checkEmailSend(sent, 'admin job decision')) return { emailed: false, emailedAt: null, why: mailRefused(sent) ? TOLD_WORDS.refused : TOLD_WORDS.unsure }
  } catch (err: unknown) {
    console.error('admin job decision email failed', shortCode(err))
    reportServerError('admin job decision email failed', err, { area: 'admin' })
    return { emailed: false, emailedAt: null, why: TOLD_WORDS.unsure }
  }
  const emailedAt = new Date().toISOString()
  try {
    const { error } = await getServerSupabase('admin').from('jobs').update({ decision_emailed_at: emailedAt }).eq('id', job.id).eq('status', job.status).select('id')
    if (error) throw error
  } catch (err: unknown) {
    reportServerError('admin job decision not noted', err, { area: 'admin' })
  }
  return { emailed: true, emailedAt }
}
