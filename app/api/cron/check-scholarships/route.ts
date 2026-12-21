import { NextRequest, NextResponse } from 'next/server'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { runLinkCheck, type CheckStore, type DueRow } from '@/lib/scholarships-check'
import { londonDate } from '@/lib/scholarships-attention'
import { SCHOLARSHIP_ADMIN_COLUMNS, scholarshipFromRow, type Scholarship } from '@/lib/scholarships-rules'
import { isReminderDay, reminderEmail, sendReminder } from '@/lib/scholarships-reminder'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next caching fetch() calls in route
// handlers (Data Cache). Do not remove.
export const fetchCache = 'force-no-store'
export const maxDuration = 60

const SHORT_CODE = /^[A-Za-z0-9_.-]{1,40}$/

// The error's short code only; its message is never logged or reported.
function errorCode(error: unknown): string | undefined {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
  return typeof code === 'string' && SHORT_CODE.test(code) ? code : undefined
}

function databaseStore(): CheckStore {
  const supabase = getServerSupabase('cron')
  return {
    due: async (before, limit, near) => {
      // SC-5 (D724): near a key date (a deadline within 45 days, or the usual opening month) a listing is due again after 7 days.
      // SC-5b: a listing whose official page has no fingerprint yet is due again after 3 days.
      const nearRule = near
        ? `,and(link_checked_at.lt.${near.before},deadline.gte.${near.today},deadline.lte.${near.deadlineUntil}),and(link_checked_at.lt.${near.before},usual_open_month.eq.${near.month}),and(page_fingerprint.is.null,link_checked_at.lt.${near.noPrintBefore})`
        : ''
      const { data, error } = await supabase
        .from('scholarships')
        .select('id, official_url, apply_url, link_fail_count, page_fingerprint_reviewed')
        .eq('status', 'published')
        .or(`link_checked_at.is.null,link_checked_at.lt.${before}${nearRule}`)
        .order('link_checked_at', { ascending: true, nullsFirst: true })
        .limit(limit)
      if (error || !Array.isArray(data)) throw error ?? new Error('scholarships due read failed')
      return (data as Record<string, unknown>[]).flatMap((r): DueRow[] =>
        typeof r.id === 'string'
          ? [{ id: r.id, official_url: typeof r.official_url === 'string' ? r.official_url : '', apply_url: typeof r.apply_url === 'string' ? r.apply_url : '', link_fail_count: typeof r.link_fail_count === 'number' ? r.link_fail_count : 0, page_fingerprint_reviewed: typeof r.page_fingerprint_reviewed === 'string' ? r.page_fingerprint_reviewed : null }]
          : [])
    },
    // Only the link-check record changes: never the status, the text, the dates or the change time.
    // SC-5b: false when no listing was changed (unpublished or removed during the run).
    record: async (id, values) => {
      const { data, error } = await supabase.from('scholarships').update(values).eq('id', id).eq('status', 'published').select('id')
      if (error) throw error
      return Array.isArray(data) && data.length > 0
    },
  }
}

export type ReminderOutcome = 'not-today' | 'none-due' | 'sent' | 'failed'

/**
 * SC-5 (D724): on Mondays (London), after the day's results are saved, the
 * admin is e-mailed when any published listing needs attention. A failed
 * read or send is reported and never fails the link check itself.
 */
async function weeklyReminder(now: Date): Promise<ReminderOutcome> {
  if (!isReminderDay(now)) return 'not-today'
  const { data, error } = await getServerSupabase('cron').from('scholarships').select(SCHOLARSHIP_ADMIN_COLUMNS).eq('status', 'published').limit(2000)
  if (error || !Array.isArray(data)) {
    console.error(`cron/check-scholarships: reminder read failed (${errorCode(error) ?? 'no code'})`)
    reportServerError('scholarship reminder read failed', new Error('scholarship reminder read failed'), { area: 'cron' })
    return 'failed'
  }
  const list = (data as unknown[]).map(scholarshipFromRow).filter((x): x is Scholarship => x !== null)
  const today = londonDate(now)
  const mail = reminderEmail(list, today)
  if (!mail) return 'none-due'
  return (await sendReminder(mail, today)) ? 'sent' : 'failed'
}

/** SC-5b: whatever happens in the reminder, the link check's own answer stands. */
async function safeReminder(now: Date): Promise<ReminderOutcome> {
  try {
    return await weeklyReminder(now)
  } catch (err: unknown) {
    console.error(`cron/check-scholarships: reminder failed (${errorCode(err) ?? 'no code'})`)
    reportServerError('scholarship reminder failed', new Error('scholarship reminder failed'), { area: 'cron' })
    return 'failed'
  }
}

// SC-4: the daily link check of the published scholarships (lib/scholarships-check.ts).
// Each listing is tried again 30 days after its last check (7 days near a key date, SC-5); nothing is ever unpublished.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('cron/check-scholarships: not configured')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }

  try {
    const result = await runLinkCheck(databaseStore())
    if (result.failed > 0) {
      console.error(`cron/check-scholarships: ${result.failed} result(s) not saved`)
      reportServerError('scholarship link check results not saved', new Error('scholarship link check results not saved'), { area: 'cron' })
    }
    if (result.suspect) {
      console.error('cron/check-scholarships: most links looked broken at once; nothing recorded')
      reportServerError('scholarship link check suspect run', new Error('scholarship link check suspect run'), { area: 'cron' })
    }
    return NextResponse.json({ ...result, reminder: await safeReminder(new Date()) })
  } catch (err: unknown) {
    const code = errorCode(err)
    console.error(`cron/check-scholarships: fatal error (${code ?? 'no code'})`)
    const report = Object.assign(new Error('scholarship link check failed'), code ? { code } : {})
    reportServerError('scholarship link check run failed', report, { area: 'cron' })
    return NextResponse.json({ error: 'Cron run failed' }, { status: 500 })
  }
}
