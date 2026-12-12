import { NextRequest, NextResponse } from 'next/server'
import { getGoogleIndexingCandidates } from '@/lib/jobs'
import {
  GOOGLE_WINDOW_MS,
  ensureOwnedSites,
  fetchAccessToken,
  googleDailyMax,
  plannedUrls,
  readServiceAccount,
  sendToGoogle,
} from '@/lib/google-indexing'
import { indexNowEnabled } from '@/lib/indexnow'
import { reportServerError } from '@/lib/report-error'
import { errorCode } from '@/lib/recycle-bin'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next 14.2 caching fetch() calls in route
// handlers (Data Cache, up to 1 year, survives deploys). This froze the
// sitemap at 13 Sept 2026. Do not remove. See Session 15 handover.
export const fetchCache = 'force-no-store'
export const maxDuration = 60

// Sends stop being started this long after the run began (route limit 60 s).
const SEND_END_MS = 45_000

function isAuthorised(req: NextRequest, secret: string): boolean {
  return req.headers.get('authorization') === `Bearer ${secret}`
}

// Once a day: tells Google which job pages went live or closed in the last
// 25 hours, within the daily budget (lib/google-indexing.ts, FI-2, D484).
// When something is planned, it signs in, makes sure the robot owns both
// sites (FI-2b, D486) and sends only addresses on a site it owns; with
// nothing planned it makes no call to Google at all (FI-3).
// A site not owned, a refused sign-in or a notice not answered 200 is also
// sent to Sentry as one short report with a code only (FI-3, D489).
// Without the owner's service-account secret, or off the live site, it does
// nothing and says so.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('cron/google-indexing: not configured')
    return NextResponse.json({ error: 'Not configured' }, { status: 503 })
  }
  if (!isAuthorised(req, secret)) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }

  const start = Date.now()
  if (!indexNowEnabled()) {
    return NextResponse.json({ ok: true, skipped: 'not the live site' })
  }
  const account = readServiceAccount(process.env.GOOGLE_INDEXING_SA_JSON)
  if (!account) {
    console.log('cron/google-indexing: no service account set; nothing sent')
    return NextResponse.json({ ok: true, skipped: 'no service account' })
  }

  try {
    const budget = googleDailyMax(process.env.GOOGLE_INDEXING_DAILY_MAX)
    const since = new Date(start - GOOGLE_WINDOW_MS).toISOString()
    const lists = await getGoogleIndexingCandidates(since, start, budget)
    const planned = plannedUrls(lists, budget)
    if (planned.length === 0) {
      console.log('cron/google-indexing: planned 0')
      return NextResponse.json({ ok: true, planned: 0, sent: 0 })
    }
    const signIn = await fetchAccessToken(account)
    if (signIn.accessToken === null) {
      console.log(`cron/google-indexing: token ${signIn.status}`)
      reportServerError('google indexing sign-in refused', new Error('google indexing sign-in refused'), { area: 'cron', code: `token-${signIn.status}` })
      return NextResponse.json({ error: 'Google sign-in failed', token: signIn.status }, { status: 502 })
    }
    const sites = await ensureOwnedSites(signIn.accessToken)
    const siteLine = Object.entries(sites).map(([host, state]) => `${host}:${state}`).join(',')
    const ownedHosts = Object.entries(sites).filter(([, state]) => state === 'owned' || state === 'verified').map(([host]) => host)
    const notOwned = Object.entries(sites).find(([, state]) => state !== 'owned' && state !== 'verified')
    if (notOwned) reportServerError('google indexing site not owned', new Error('google indexing site not owned'), { area: 'cron', code: `${notOwned[0]}-${notOwned[1]}` })
    const urls = planned.filter((url) => ownedHosts.includes(new URL(url).hostname))
    if (urls.length === 0) {
      console.log(`cron/google-indexing: sites ${siteLine} planned 0`)
      return NextResponse.json({ ok: true, sites, planned: 0, sent: 0 })
    }
    const result = await sendToGoogle(urls, account, { endAt: start + SEND_END_MS, accessToken: signIn.accessToken })
    const codes = Object.entries(result.codes).map(([code, n]) => `${code}:${n}`).join(',')
    console.log(`cron/google-indexing: sites ${siteLine} planned ${urls.length} sent ${result.sent} codes ${codes || 'none'}`)
    const refused = Object.keys(result.codes).find((code) => code !== '200')
    if (refused) reportServerError('google indexing notices refused', new Error('google indexing notices refused'), { area: 'cron', code: `status-${refused}` })
    return NextResponse.json({ ok: true, sites, planned: urls.length, sent: result.sent, codes: result.codes, stoppedAt: result.stoppedAt })
  } catch (err: unknown) {
    console.error('cron/google-indexing: fatal error', errorCode(err))
    reportServerError('google indexing run failed', err, { area: 'cron' })
    return NextResponse.json({ error: 'Cron run failed' }, { status: 500 })
  }
}
