import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getJobById, approveJob, rejectJob, expireJob, type Job } from '@/lib/jobs'
import { checkEmailSend } from '@/lib/email-check'
import { DECISION_WORDS, RECORD_WORDS } from '@/lib/admin-records'
import { sendJobApprovalEmail, sendJobRejectionEmail } from '@/lib/jobEmails'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { jobIndexNowUrl, queueIndexNow } from '@/lib/indexnow'
import { TOLD_WORDS, mailRefused } from '@/lib/decision-told'
import { ERASED_EMAIL } from '@/lib/erased-person'

export const runtime = 'nodejs'

function getSupabase() {
  return getServerSupabase('admin')
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

// The short code of a caught value, for log lines.
function shortCode(v: unknown): string {
  const code = isRecord(v) ? v.code : undefined
  return typeof code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(code) ? code : 'no-code'
}

/**
 * Tells the employer of the decision that stands on the listing, once within a day however often it is asked, and notes
 * when. An imported or hand-made listing has nobody to tell, nor has a post whose person was erased. Never throws: the decision itself is saved already (PA2).
 */
async function tellEmployer(job: Job): Promise<{ emailed: boolean; emailedAt: string | null; nobody?: true; why?: string }> {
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
    const { error } = await getSupabase().from('jobs').update({ decision_emailed_at: emailedAt }).eq('id', job.id).eq('status', job.status).select('id')
    if (error) throw error
  } catch (err: unknown) {
    reportServerError('admin job decision not noted', err, { area: 'admin' })
  }
  return { emailed: true, emailedAt }
}

type RouteParams = { params: Promise<{ id: string }> }

type JobRead =
  | { ok: true; job: Awaited<ReturnType<typeof getJobById>> }
  | { ok: false; answer: NextResponse }

// Reads the job for a handler. A read problem gives a fixed 500 answer,
// a log line with the short code and one problem report.
async function readJob(id: string): Promise<JobRead> {
  try {
    return { ok: true, job: await getJobById(id) }
  } catch (err: unknown) {
    console.error('admin job read failed', shortCode(err))
    reportServerError('admin job read failed', err, { area: 'admin' })
    return { ok: false, answer: NextResponse.json({ error: 'Job read failed' }, { status: 500 }) }
  }
}

// ── GET (admin) jobs/[id] ── returns job by ID, any status
export async function GET(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { id } = await params
  const read = await readJob(id)
  if (!read.ok) return read.answer
  const job = read.job
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  return NextResponse.json({ job })
}

// ── PATCH (admin) jobs/[id] ── body: { action, ...payload }
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { id } = await params
  const read = await readJob(id)
  if (!read.ok) return read.answer
  const existing = read.job
  if (!existing) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  // Bad or empty JSON is treated as no body: the same 400 answer.
  const body: unknown = await req.json().catch(() => null)
  if (!isRecord(body) || typeof body.action !== 'string') {
    return NextResponse.json({ error: 'action is required' }, { status: 400 })
  }
  const { action } = body

  try {
    if (action === 'approve') {
      const adminNotes = typeof body.admin_notes === 'string' ? body.admin_notes : undefined
      const job = await approveJob(id, adminNotes)
      if (!job) return NextResponse.json({ error: DECISION_WORDS.moved }, { status: 409 })
      queueIndexNow([jobIndexNowUrl(job)])
      return NextResponse.json({ job, ...(await tellEmployer(job)) })
    }

    if (action === 'reject') {
      const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
      if (!reason) {
        return NextResponse.json({ error: 'reason is required' }, { status: 400 })
      }
      const job = await rejectJob(id, reason.slice(0, 1000))
      if (!job) return NextResponse.json({ error: DECISION_WORDS.moved }, { status: 409 })
      return NextResponse.json({ job, ...(await tellEmployer(job)) })
    }

    // The e-mail of a decision that failed, once more.
    if (action === 'tell') {
      if (existing.status !== 'active' && existing.status !== 'rejected') return NextResponse.json({ error: DECISION_WORDS.moved }, { status: 409 })
      if (existing.decision_emailed_at) return NextResponse.json({ error: TOLD_WORDS.already }, { status: 409 }) // an old tab, or a colleague was faster
      return NextResponse.json({ job: existing, ...(await tellEmployer(existing)) })
    }

    if (action === 'expire') {
      await expireJob(id)
      if (existing.status === 'active') queueIndexNow([jobIndexNowUrl(existing)])
      return NextResponse.json({ success: true })
    }

    if (action === 'update_notes') {
      const supabase = getSupabase(), notes = typeof body.admin_notes === 'string' ? body.admin_notes : null, held = existing.admin_notes ?? ''
      // PA4: as with the notes on people, `was` is what the writer had read; a colleague's words are shown, not replaced.
      if (typeof body.was === 'string' && held !== body.was && held !== (notes ?? '')) return NextResponse.json({ error: RECORD_WORDS.notesMoved, held }, { status: 409 })
      const { data, error } = await supabase
        .from('jobs')
        .update({ admin_notes: notes })
        .eq('id', id)
        .select('*')
        .single()
      if (error) throw error
      return NextResponse.json({ job: data })
    }

    if (action === 'toggle_featured') {
      const supabase = getSupabase()
      const { data, error } = await supabase
        .from('jobs')
        .update({ is_featured: !existing.is_featured })
        .eq('id', id)
        .select('*')
        .single()
      if (error) throw error
      return NextResponse.json({ job: data })
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  } catch (err: unknown) {
    console.error('admin job update failed', shortCode(err))
    reportServerError('admin job update failed', err, { area: 'admin' })
    return NextResponse.json({ error: 'Job update failed' }, { status: 500 })
  }
}

// ── DELETE (admin) jobs/[id] ── soft delete: sets status='closed'
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { id } = await params
  const read = await readJob(id)
  if (!read.ok) return read.answer
  const existing = read.job
  if (!existing) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  const supabase = getSupabase()
  const { error } = await supabase
    .from('jobs')
    .update({ status: 'closed', closed_at: new Date().toISOString() })
    .eq('id', id)

  if (error) {
    console.error('admin job close failed', shortCode(error))
    return NextResponse.json({ error: 'Job close failed' }, { status: 500 })
  }

  if (existing.status === 'active') queueIndexNow([jobIndexNowUrl(existing)])
  return NextResponse.json({ success: true })
}
