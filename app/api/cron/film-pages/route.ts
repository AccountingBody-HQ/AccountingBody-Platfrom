// The films that a person made public on YouTube, put on their own pages, once an hour (FM1; lib/content-studio/film-pages.ts).
// Only the timetable's own key starts it; it takes no input and answers with counts alone.
import { NextRequest, NextResponse } from 'next/server'
import { filmsOntoPages } from '@/lib/content-studio/film-pages'
import { reportServerError } from '@/lib/report-error'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next caching fetch() calls in route handlers. Do not remove.
export const fetchCache = 'force-no-store'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('cron/film-pages: not configured')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }
  try {
    return NextResponse.json(await filmsOntoPages(), { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    reportServerError('cron film pages failed', error, { area: 'cron' })
    return NextResponse.json({ error: 'Failed' }, { status: 500 })
  }
}
