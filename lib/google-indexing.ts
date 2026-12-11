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
// - Only the live site sends (VERCEL_ENV "production").
// - Logs counts and status codes only; never an address, the key or a token.
// - No personal data: public page addresses only.

import { createSign } from 'node:crypto'
import { jobIndexNowUrl } from '@/lib/indexnow'
import type { GoogleIndexingCandidate } from '@/lib/jobs'

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_INDEXING_SCOPE = 'https://www.googleapis.com/auth/indexing'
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
    scope: GOOGLE_INDEXING_SCOPE,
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

type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ status: number; json: () => Promise<unknown> }>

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

// Gets an access token, then sends one URL_UPDATED per address, a few at a
// time, until done or the end time. Never throws. A 429 (quota) ends the run.
export async function sendToGoogle(
  urls: readonly string[],
  account: ServiceAccount,
  deps: { fetcher?: FetchLike; now?: () => number; endAt: number },
): Promise<GoogleSendResult> {
  const fetcher = deps.fetcher ?? (fetch as unknown as FetchLike)
  const now = deps.now ?? Date.now
  const result: GoogleSendResult = { token: 'failed', sent: 0, codes: {}, stoppedAt: null }
  let accessToken: string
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
    result.token = res.status
    if (res.status !== 200) return result
    const body = await res.json()
    const token = typeof body === 'object' && body !== null ? (body as { access_token?: unknown }).access_token : undefined
    if (typeof token !== 'string' || token === '') {
      result.token = 'failed'
      return result
    }
    accessToken = token
  } catch {
    result.token = 'failed'
    return result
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
