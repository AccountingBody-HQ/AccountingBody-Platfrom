// The reminder of who waits too long, each working morning (WR1; lib/waiting-reminder.ts). Only the timetable's own key starts it; it
// takes no input, reads numbers and days alone, and answers with counts.
import { NextRequest, NextResponse } from 'next/server'
import { runWaitingReminder } from '@/lib/waiting-reminder'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next caching fetch() calls in route handlers. Do not remove.
export const fetchCache = 'force-no-store'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('cron/waiting-reminder: not configured')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }
  try {
    const result = await runWaitingReminder(getServerSupabase('cron'))
    if (result.kind === 'not-sent') return NextResponse.json({ error: 'Failed' }, { status: 500 })
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    reportServerError('waiting reminder failed', error, { area: 'cron' })
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}
