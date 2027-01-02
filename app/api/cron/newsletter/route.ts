// The newsletter's timetable, every quarter of an hour (MK2; lib/newsletter-timetable.ts): an issue begins at the time the team
// gave it, and a send that waits goes on. Only the timetable's own key starts it; it takes no input and answers with counts alone.
import { NextRequest, NextResponse } from 'next/server'
import { mailDoor } from '@/lib/mail-door'
import { runNewsletterTimetable } from '@/lib/newsletter-timetable'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next caching fetch() calls in route handlers. Do not remove.
export const fetchCache = 'force-no-store'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('cron/newsletter: not configured')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }
  try {
    const result = await runNewsletterTimetable({ supabase: getServerSupabase('cron'), resend: mailDoor('newsletter') })
    if (result.kind === 'server-error') return NextResponse.json({ error: 'Failed' }, { status: 500 })
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    reportServerError('cron newsletter failed', error, { area: 'cron' })
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}
