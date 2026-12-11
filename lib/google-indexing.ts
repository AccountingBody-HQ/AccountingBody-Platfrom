// Google Indexing API: once a day, tells Google which job pages went live or
// closed in the last day, so Google Jobs reads them soon (FI-2, D484).
//
// - Google allows this API only for pages with JobPosting data (our open job
//   pages; a closed page drops its JobPosting, D55) and gives 200 notices a
//   day by default, so each run spends a budget (default 180, owner setting
//   GOOGLE_INDEXING_DAILY_MAX, 1–200): employer jobs that went live first,
//   then employer jobs that closed, then imported jobs that went live, then
//   imported jobs that closed. Each address once, URL_UPDATED (the page
//   changed; a closed page still answers 200 with no JobPosting).
// - The service account key is the owner's secret GOOGLE_INDEXING_SA_JSON
//   (the whole JSON key Google gives). Without it the run does nothing.
// - The robot proves it owns both sites itself (FI-2b, D486), because Search
//   Console's "Add user" rejects new robot accounts: Google's Site
//   Verification API gives it a file name (google<16 hex>.html) that
//   app/api/google-site-file serves, and each run verifies a site the robot
//   does not own yet. Addresses are sent only for sites it owns.
// - Only the live site sends (VERCEL_ENV "production").
// - Logs counts and status codes only; never an address, the key or a token.
// - No personal data: public page addresses only.

import { createSign } from 'node:crypto'
import { jobIndexNowUrl } from '@/lib/indexnow'
import type { GoogleIndexingCandidate } from '@/lib/jobs'

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_INDEXING_SCOPE = 'https://www.googleapis.com/auth/indexing'
export const GOOGLE_SITE_VERIFICATION_SCOPE = 'https://www.googleapis.com/auth/siteverification'
export const GOOGLE_SITE_VERIFICATION_URL = 'https://www.googleapis.com/siteVerification/v1'
// The two sites the robot must own, as Google's Site Verification names them.
export const GOOGLE_SITES: Readonly<Record<string, string>> = {
  'accountingbody.com': 'https://accountingbody.com/',
  'ethiotax.com': 'https://ethiotax.com/',
}
export const GOOGLE_SITE_FILE = /^google[0-9a-f]{16}\.html$/
export const GOOGLE_PUBLISH_URL = 'https://indexing.googleapis.com/v3/urlNotifications:publish'
export const GOOGLE_DEFAULT_DAILY_MAX = 180
export const GOOGLE_HIGHEST_DAILY_MAX = 200
export const GOOGLE_REQUEST_TIMEOUT_MS = 8_000
export const GOOGLE_PARALLEL = 5
export const GOOGLE_WINDOW_MS = 25 * 60 * 60 * 1000

export type ServiceAccount = { clientEmail: string; privateKey: string }

// The owner setting GOOGLE_INDEXING_DAILY_MAX: a whole number from 1 to 200,
// written plainly; anything else means the default.
export function googleDailyMax(value: string | undefined): number {
  if (value === undefined || !/^[1-9][0-9]{0,2}$/.test(value)) return GOOGLE_DEFAULT_DAILY_MAX
  const max = Number(value)
  return max <= GOOGLE_HIGHEST_DAILY_MAX ? max : GOOGLE_DEFAULT_DAILY_MAX
}

// The service account from the owner's secret, or null when it is missing or
// not a service-account key. Never throws; never logs the value.
export function readServiceAccount(raw: string | undefined): ServiceAccount | null {
  try {
    if (typeof raw !== 'string' || raw.trim() === '') return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const { type, client_email: clientEmail, private_key: privateKey } = parsed as Record<string, unknown>
    if (type !== 'service_account') return null
    if (typeof clientEmail !== 'string' || !/^[^@\s]{1,200}@[a-z0-9.-]{1,200}\.iam\.gserviceaccount\.com$/.test(clientEmail)) return null
    if (typeof privateKey !== 'string' || !privateKey.includes('-----BEGIN PRIVATE KEY-----')) return null
    return { clientEmail, privateKey }
  } catch {
    return null
  }
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url')
}

// The signed token request (RS256 JWT) Google's token endpoint exchanges for
// an access token, valid one hour.
export function signedAssertion(account: ServiceAccount, nowSeconds: number): string {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = base64url(JSON.stringify({
    iss: account.clientEmail,
    scope: `${GOOGLE_INDEXING_SCOPE} ${GOOGLE_SITE_VERIFICATION_SCOPE}`,
    aud: GOOGLE_TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  }))
  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${claims}`)
  signer.end()
  return `${header}.${claims}.${base64url(signer.sign(account.privateKey))}`
}

// The addresses to send, in priority order, each once, at most `budget`.
export function plannedUrls(
  lists: { opened: GoogleIndexingCandidate[]; closedEmployer: GoogleIndexingCandidate[]; closedImported: GoogleIndexingCandidate[] },
  budget: number,
): string[] {
  const isEmployer = (job: GoogleIndexingCandidate) => job.source === 'employer'
  const ordered = [
    ...lists.opened.filter(isEmployer),
    ...lists.closedEmployer,
    ...lists.opened.filter((job) => !isEmployer(job)),
    ...lists.closedImported,
  ]
  const urls: string[] = []
  const seen = new Set<string>()
  for (const job of ordered) {
    if (urls.length >= budget) break
    const url = jobIndexNowUrl(job)
    if (url === null || seen.has(url)) continue
    seen.add(url)
    urls.push(url)
  }
  return urls
}

type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<{ status: number; json: () => Promise<unknown> }>

async function timed<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('google time limit')), GOOGLE_REQUEST_TIMEOUT_MS + 1_000)
  })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

export type GoogleSendResult = { token: number | 'failed'; sent: number; codes: Record<string, number>; stoppedAt: number | null }

export type AccessTokenResult = { status: number | 'failed'; accessToken: string | null }

// Exchanges the signed token request for a one-hour access token. Never throws.
export async function fetchAccessToken(
  account: ServiceAccount,
  deps: { fetcher?: FetchLike; now?: () => number } = {},
): Promise<AccessTokenResult> {
  const fetcher = deps.fetcher ?? (fetch as unknown as FetchLike)
  const now = deps.now ?? Date.now
  try {
    const res = await timed(fetcher(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: signedAssertion(account, Math.floor(now() / 1000)),
      }).toString(),
      signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
    }))
    if (res.status !== 200) return { status: res.status, accessToken: null }
    const body = await res.json()
    const token = typeof body === 'object' && body !== null ? (body as { access_token?: unknown }).access_token : undefined
    if (typeof token !== 'string' || token === '') return { status: 'failed', accessToken: null }
    return { status: 200, accessToken: token }
  } catch {
    return { status: 'failed', accessToken: null }
  }
}

function bearer(accessToken: string): Record<string, string> {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` }
}

// The robot's ownership file name for one site (FILE method), or null.
// Never throws.
export async function siteVerificationFile(
  accessToken: string,
  siteUrl: string,
  fetcher: FetchLike = fetch as unknown as FetchLike,
): Promise<string | null> {
  try {
    const res = await timed(fetcher(`${GOOGLE_SITE_VERIFICATION_URL}/token`, {
      method: 'POST',
      headers: bearer(accessToken),
      body: JSON.stringify({ verificationMethod: 'FILE', site: { type: 'SITE', identifier: siteUrl } }),
      signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
    }))
    if (res.status !== 200) return null
    const body = await res.json()
    const token = typeof body === 'object' && body !== null ? (body as { token?: unknown }).token : undefined
    return typeof token === 'string' && GOOGLE_SITE_FILE.test(token) ? token : null
  } catch {
    return null
  }
}

// The sites the robot already owns (their identifiers), or null when Google
// cannot be read. Never throws.
export async function ownedSites(accessToken: string, fetcher: FetchLike = fetch as unknown as FetchLike): Promise<string[] | null> {
  try {
    const res = await timed(fetcher(`${GOOGLE_SITE_VERIFICATION_URL}/webResource`, {
      method: 'GET',
      headers: bearer(accessToken),
      signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
    }))
    if (res.status !== 200) return null
    const body = await res.json()
    const items = typeof body === 'object' && body !== null ? (body as { items?: unknown }).items : undefined
    if (items === undefined) return []
    if (!Array.isArray(items)) return null
    return items
      .map((item) => (typeof item === 'object' && item !== null ? (item as { site?: { identifier?: unknown } }).site?.identifier : undefined))
      .filter((id): id is string => typeof id === 'string')
  } catch {
    return null
  }
}

// Asks Google to check the robot's ownership file on one site. Returns the
// status code, or 'failed'. Never throws.
export async function verifySite(
  accessToken: string,
  siteUrl: string,
  fetcher: FetchLike = fetch as unknown as FetchLike,
): Promise<number | 'failed'> {
  try {
    const res = await timed(fetcher(`${GOOGLE_SITE_VERIFICATION_URL}/webResource?verificationMethod=FILE`, {
      method: 'POST',
      headers: bearer(accessToken),
      body: JSON.stringify({ site: { type: 'SITE', identifier: siteUrl } }),
      signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
    }))
    return res.status
  } catch {
    return 'failed'
  }
}

// Which of the two sites the robot owns after this run: already owned, newly
// verified, or not (with the code). Never throws; a site Google cannot
// confirm counts as not owned.
export async function ensureOwnedSites(
  accessToken: string,
  fetcher: FetchLike = fetch as unknown as FetchLike,
): Promise<Record<string, 'owned' | 'verified' | string>> {
  const result: Record<string, 'owned' | 'verified' | string> = {}
  const owned = await ownedSites(accessToken, fetcher)
  for (const [host, siteUrl] of Object.entries(GOOGLE_SITES)) {
    if (owned !== null && owned.includes(siteUrl)) {
      result[host] = 'owned'
      continue
    }
    const code = await verifySite(accessToken, siteUrl, fetcher)
    result[host] = code === 200 ? 'verified' : `no-${code}`
  }
  return result
}

// Gets an access token (unless one is given), then sends one URL_UPDATED per
// address, a few at a time, until done or the end time. Never throws. A 429
// (quota) ends the run.
export async function sendToGoogle(
  urls: readonly string[],
  account: ServiceAccount,
  deps: { fetcher?: FetchLike; now?: () => number; endAt: number; accessToken?: string },
): Promise<GoogleSendResult> {
  const fetcher = deps.fetcher ?? (fetch as unknown as FetchLike)
  const now = deps.now ?? Date.now
  const result: GoogleSendResult = { token: 'failed', sent: 0, codes: {}, stoppedAt: null }
  let accessToken: string
  if (deps.accessToken) {
    result.token = 200
    accessToken = deps.accessToken
  } else {
    const got = await fetchAccessToken(account, { fetcher, now })
    result.token = got.status
    if (got.accessToken === null) return result
    accessToken = got.accessToken
  }

  let next = 0
  let quotaHit = false
  const worker = async () => {
    while (next < urls.length && !quotaHit) {
      if (now() >= deps.endAt) {
        if (result.stoppedAt === null) result.stoppedAt = next
        return
      }
      const url = urls[next++]
      let code = 'failed'
      try {
        const res = await timed(fetcher(GOOGLE_PUBLISH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ url, type: 'URL_UPDATED' }),
          signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
        }))
        code = String(res.status)
        if (res.status === 200) result.sent++
        if (res.status === 429) quotaHit = true
      } catch {
        code = 'failed'
      }
      result.codes[code] = (result.codes[code] ?? 0) + 1
    }
  }
  await Promise.all(Array.from({ length: GOOGLE_PARALLEL }, worker))
  if (quotaHit && result.stoppedAt === null) result.stoppedAt = next
  return result
}
