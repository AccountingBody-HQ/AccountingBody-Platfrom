// W2-1 (D354): the admin's steps for one issue of the newsletter. The work is in lib/newsletter-send.ts; this file only reads
// the request, asks who is signed in, and puts each outcome into words.
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { reportServerError } from '@/lib/report-error'
import { ISSUE_WORDS, isIssueId, readIssue, saveIssueDraft, sendIssueBatch, startIssue, stopIssue, testIssue } from '@/lib/newsletter-send'
import { weekJobsBlock } from '@/lib/newsletter-jobs'

// A batch (25 e-mails, one after the other, with a pause between) must end inside the route's time.
export const maxDuration = 120

const say = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  try {
    const body = await req.json().catch(() => null) as { action?: unknown; id?: unknown; platform?: unknown; subject?: unknown; text?: unknown; skip?: unknown; at?: unknown; seen?: unknown } | null
    if (!body || typeof body.action !== 'string') return say(ISSUE_WORDS.badRequest, 400)
    const supabase = getServerSupabase('admin')

    if (body.action === 'save') {
      if (body.id !== undefined && body.id !== null && !isIssueId(body.id)) return say(ISSUE_WORDS.badRequest, 400)
      const result = await saveIssueDraft({ supabase, id: isIssueId(body.id) ? body.id : null, platform: body.platform, subject: body.subject, text: body.text })
      if (result.kind === 'saved') return NextResponse.json({ ok: true, id: result.id, hash: result.hash })
      return result.kind === 'bad-words' ? say(ISSUE_WORDS.badWords, 400) : result.kind === 'not-a-draft' ? say(ISSUE_WORDS.notADraft, 409) : say(ISSUE_WORDS.serverError, 500)
    }

    // W2-2: the week's new jobs of the chosen site, as lines for the text. Nothing is kept and nothing is sent.
    if (body.action === 'jobs') {
      if (body.platform !== 'ab' && body.platform !== 'et') return say(ISSUE_WORDS.badRequest, 400)
      const result = await weekJobsBlock(body.platform)
      if (result.kind === 'block') return NextResponse.json({ ok: true, text: result.text, named: result.named, total: result.total })
      return result.kind === 'none' ? say(ISSUE_WORDS.noJobs, 409) : result.kind === 'unwritable' ? say(ISSUE_WORDS.jobsUnwritable, 409) : say(ISSUE_WORDS.jobsNotRead, 500)
    }

    if (!isIssueId(body.id)) return say(ISSUE_WORDS.badRequest, 400)
    const id = body.id

    if (body.action === 'test') {
      const result = await testIssue({ supabase, resend: new Resend(process.env.RESEND_API_KEY), id, to: process.env.ADMIN_EMAIL || 'info@accountingbody.com' })
      if (result.kind === 'tested') return NextResponse.json({ ok: true })
      // Each answer says what happened to the test e-mail itself: not sent; sent but not noted; sent while the words changed.
      return result.kind === 'send-failed' ? say(ISSUE_WORDS.testNotSent, 502) : result.kind === 'not-a-draft' ? say(ISSUE_WORDS.notADraft, 409) : result.kind === 'changed' ? say(ISSUE_WORDS.testChanged, 409) : say(ISSUE_WORDS.testNotNoted, 500)
    }

    if (body.action === 'start') {
      // NL4: the screen names the words it shows (their fingerprint); other words on record are not sent.
      if (typeof body.seen !== 'string' || !/^[0-9a-f]{32}$/.test(body.seen)) return say(ISSUE_WORDS.badRequest, 400)
      const result = await startIssue({ supabase, id, seen: body.seen })
      if (result.kind === 'started') return NextResponse.json({ ok: true, total: result.total })
      if (result.kind === 'over-allowance') return say(ISSUE_WORDS.overAllowance(result.total, result.sentToday), 409)
      return result.kind === 'not-tested' ? say(ISSUE_WORDS.notTested, 409) : result.kind === 'words-moved' ? say(ISSUE_WORDS.wordsMoved, 409) : result.kind === 'nobody' ? say(ISSUE_WORDS.nobody, 409) : result.kind === 'another-running' ? say(ISSUE_WORDS.anotherRunning, 409) : say(ISSUE_WORDS.serverError, 500)
    }

    if (body.action === 'batch') {
      const issue = await readIssue(supabase, id)
      if (issue === 'error') return say(ISSUE_WORDS.batchUnsure, 500)
      if (!issue) return say(ISSUE_WORDS.notSending, 409)
      // NL4: a step over names the place the screen saw: how many were done (sent and stepped over) when it asked.
      const skip = body.skip === true
      if (skip && !(typeof body.at === 'number' && Number.isInteger(body.at) && body.at >= 0)) return say(ISSUE_WORDS.badRequest, 400)
      const result = await sendIssueBatch({ supabase, resend: new Resend(process.env.RESEND_API_KEY), issue, skipFirst: skip, ...(skip ? { skipAt: body.at as number } : {}) })
      if (result.kind === 'not-sending') return say(ISSUE_WORDS.notSending, 409)
      if (result.kind === 'server-error') return say(ISSUE_WORDS.batchUnsure, 500)
      return NextResponse.json({ ok: true, state: result.kind, why: result.kind === 'stopped' ? result.why : null, sent: result.sent, failed: result.failed, total: issue.total })
    }

    // nl3: the team ends a send that has begun. No further e-mail of it goes out.
    if (body.action === 'stop') {
      const result = await stopIssue({ supabase, id })
      if (result.kind === 'stopped') return NextResponse.json({ ok: true, sent: result.sent, total: result.total })
      return result.kind === 'not-sending' ? say(ISSUE_WORDS.notSending, 409) : say(ISSUE_WORDS.serverError, 500)
    }

    return say(ISSUE_WORDS.badRequest, 400)
  } catch (error) {
    reportServerError('admin newsletter', error, { area: 'admin' })
    return say(ISSUE_WORDS.serverError, 500)
  }
}
