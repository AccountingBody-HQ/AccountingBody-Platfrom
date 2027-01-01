// The adviser's door, run by the host's own timetable every two minutes (TD1A; lib/adviser-door/door.ts). While the owner's
// switch is closed it reads the switch and does nothing else. Only the timetable's own key starts it; it takes no input.
import { NextRequest, NextResponse } from 'next/server'
import { runDoor } from '@/lib/adviser-door/door'
import { reportServerError } from '@/lib/report-error'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next caching fetch() calls in route handlers. Do not remove.
export const fetchCache = 'force-no-store'
// A run begins no request after its first 90 seconds (lib/adviser-door/door.ts); one begun has the rest.
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('cron/adviser-door: not configured')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }
  try {
    const run = await runDoor()
    return NextResponse.json({ open: run.open, found: run.found, done: run.done.length }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    reportServerError('cron adviser door failed', error, { area: 'cron' })
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}
