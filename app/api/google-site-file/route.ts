import { NextRequest } from 'next/server'
import {
  GOOGLE_SITES,
  GOOGLE_SITE_FILE,
  fetchAccessToken,
  readServiceAccount,
  siteVerificationFile,
} from '@/lib/google-indexing'
import { indexNowEnabled } from '@/lib/indexnow'
import { reportServerError } from '@/lib/report-error'

export const dynamic = 'force-dynamic'
// force-dynamic alone does NOT stop Next 14.2 caching fetch() calls in route
// handlers (Data Cache, up to 1 year, survives deploys). This froze the
// sitemap at 13 Sept 2026. Do not remove. See Session 15 handover.
export const fetchCache = 'force-no-store'

// Google's site-ownership file for the daily Google notice's robot account
// (FI-2b, D486). next.config.mjs sends /google<16 hex>.html here. The answer
// is the file only when the name is the robot's own token for the site being
// asked (accountingbody.com, or ethiotax.com through the Worker); anything
// else, off the live site or without the owner's secret, is a plain 404.
// Each site's token is remembered for an hour (a failed look-up for ten
// minutes), so outside requests cannot make many calls to Google.

const HOUR_MS = 60 * 60 * 1000
const RETRY_MS = 10 * 60 * 1000
const remembered = new Map<string, { file: string | null; until: number }>()

function notFound(): Response {
  return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
}

async function robotFile(siteUrl: string): Promise<string | null> {
  const now = Date.now()
  const known = remembered.get(siteUrl)
  if (known && known.until > now) return known.file
  let file: string | null = null
  const account = readServiceAccount(process.env.GOOGLE_INDEXING_SA_JSON)
  if (account) {
    const signIn = await fetchAccessToken(account)
    if (signIn.accessToken !== null) file = await siteVerificationFile(signIn.accessToken, siteUrl)
  }
  remembered.set(siteUrl, { file, until: now + (file === null ? RETRY_MS : HOUR_MS) })
  return file
}

export async function GET(req: NextRequest) {
  try {
    const file = req.nextUrl.searchParams.get('file') ?? ''
    if (!GOOGLE_SITE_FILE.test(file)) return notFound()
    if (!indexNowEnabled()) return notFound()
    const host = req.headers.get('x-et-platform') === 'ethiotax' ? 'ethiotax.com' : 'accountingbody.com'
    const expected = await robotFile(GOOGLE_SITES[host])
    if (expected === null || expected !== file) return notFound()
    return new Response(`google-site-verification: ${file}`, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  } catch (err: unknown) {
    reportServerError('google site file failed', err, { area: 'public' })
    return notFound()
  }
}
