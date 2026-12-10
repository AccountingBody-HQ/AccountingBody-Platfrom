// Free employer posting (W2-1, owner decision D306). The listing is saved as
// "pending approval" with payment status "free" and goes live only when an
// admin approves it on the admin Jobs screen. Person check first; nothing is
// saved or sent unless it passed.
import { NextRequest, NextResponse } from 'next/server'
import { createJob } from '@/lib/jobs'
import { readEmployerJob } from '@/lib/employer-job'
import { sendAdminJobNotificationEmail, sendJobConfirmationEmail } from '@/lib/jobEmails'
import { verifyHumanCheck } from '@/lib/turnstile-verify'
import { HUMAN_CHECK_FAILED_TEXT, SERVER_PROBLEM_TEXT } from '@/lib/message-rules'
import { reportServerError } from '@/lib/report-error'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const body: unknown = await req.json().catch(() => null)
  if (body === null) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })

  const isEthioTax = req.headers.get('x-et-platform') === 'ethiotax'
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? ''
  const token = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['cf-turnstile-response'] : undefined
  const humanCheck = await verifyHumanCheck(token, ip, isEthioTax, 'job listing')
  if (!humanCheck.ok) return NextResponse.json({ error: HUMAN_CHECK_FAILED_TEXT }, { status: 400 })

  const read = readEmployerJob(body, isEthioTax)
  if (!read.ok) return NextResponse.json({ error: read.error }, { status: 400 })

  let job
  try {
    job = await createJob(read.job)
  } catch (err: unknown) {
    // The same title, company and location already waiting or live.
    if (typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505') {
      return NextResponse.json({ error: 'A listing for this role and company already exists.' }, { status: 409 })
    }
    reportServerError('jobs/employer/submit: save failed', err, { area: 'public' })
    return NextResponse.json({ error: SERVER_PROBLEM_TEXT }, { status: 500 })
  }

  // The listing is saved; an email that fails is reported, not shown as a failure.
  try {
    await sendJobConfirmationEmail(job, read.job.manage_token ?? job.manage_token ?? '')
  } catch (err: unknown) {
    reportServerError('jobs/employer/submit: employer email failed', err, { area: 'public' })
  }
  try {
    await sendAdminJobNotificationEmail(job)
  } catch (err: unknown) {
    reportServerError('jobs/employer/submit: admin email failed', err, { area: 'public' })
  }

  return NextResponse.json({ ok: true })
}
