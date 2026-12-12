// IndexNow: tells Bing and the other IndexNow search engines (one shared
// notice reaches them all) the moment a job page is added or closed, so they
// do not wait for their next read of the sitemaps (FI-1, D481).
//
// - The key is public by design: search engines read it from the key file
//   public/<key>.txt at the root of each host (both hosts serve the same file;
//   the ethiotax.com Worker passes .txt files through unchanged).
// - Only the live site sends (VERCEL_ENV "production"); tests, local runs and
//   previews never send anything.
// - Only https://accountingbody.com/... and https://ethiotax.com/... addresses
//   are sent, one request per host, at most 10,000 addresses per request.
// - Sending happens after the answer has gone (next/server after()), with a
//   time limit; it never throws, never delays or fails its caller, and logs
//   counts and status codes only (no addresses, no answer text).
// - An answer other than 200/202, or no answer, is also sent to Sentry as one
//   short report with the status code only, so a refused notice reaches the
//   owner's alert e-mail (FI-3, D489).
// - No personal data: public page addresses only.

import { after } from 'next/server'
import { getJobCanonicalUrl } from '@/lib/canonical'
import { reportServerError } from '@/lib/report-error'

export const INDEXNOW_KEY = '36342c1e0bae2abfb54b738948b3ff99'
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow'
export const INDEXNOW_HOSTS = ['accountingbody.com', 'ethiotax.com'] as const
export const INDEXNOW_MAX_PER_REQUEST = 10_000
export const INDEXNOW_TIMEOUT_MS = 8_000

export type IndexNowBatch = { host: string; urlList: string[] }

// The job's one public address (its canonical, owner rule D272), or null when
// the sitemaps leave the job out (a brief description, D321): only addresses
// the sitemaps list are sent.
export function jobIndexNowUrl(job: {
  slug?: unknown
  platform?: readonly string[] | null
  canonical_owner?: string | null
  quality_flags?: unknown
}): string | null {
  try {
    if (typeof job.slug !== 'string' || !/^[A-Za-z0-9._~-]{1,300}$/.test(job.slug)) return null
    if (Array.isArray(job.quality_flags) && job.quality_flags.includes('brief_description')) return null
    return getJobCanonicalUrl({ slug: job.slug, platform: job.platform ?? [], canonical_owner: job.canonical_owner ?? null })
  } catch {
    return null
  }
}

// Groups addresses by host: only https addresses on the two hosts, no query or
// fragment, each once, in the order given, at most 10,000 per request.
export function indexNowBatches(urls: readonly unknown[]): IndexNowBatch[] {
  const byHost = new Map<string, string[]>()
  const seen = new Set<string>()
  for (const raw of urls) {
    if (typeof raw !== 'string' || raw.length > 2000 || seen.has(raw)) continue
    let parsed: URL
    try {
      parsed = new URL(raw)
    } catch {
      continue
    }
    const host = parsed.hostname
    if (parsed.protocol !== 'https:' || parsed.port !== '' || parsed.search !== '' || parsed.hash !== '') continue
    if (parsed.username !== '' || parsed.password !== '') continue
    if (!(INDEXNOW_HOSTS as readonly string[]).includes(host)) continue
    if (raw !== `https://${host}${parsed.pathname}`) continue
    seen.add(raw)
    const list = byHost.get(host) ?? []
    list.push(raw)
    byHost.set(host, list)
  }
  const batches: IndexNowBatch[] = []
  for (const host of INDEXNOW_HOSTS) {
    const list = byHost.get(host) ?? []
    for (let i = 0; i < list.length; i += INDEXNOW_MAX_PER_REQUEST) {
      batches.push({ host, urlList: list.slice(i, i + INDEXNOW_MAX_PER_REQUEST) })
    }
  }
  return batches
}

// The JSON body of one request: the key file is at the host's root.
export function indexNowBody(batch: IndexNowBatch): string {
  return JSON.stringify({
    host: batch.host,
    key: INDEXNOW_KEY,
    keyLocation: `https://${batch.host}/${INDEXNOW_KEY}.txt`,
    urlList: batch.urlList,
  })
}

type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ status: number }>

// Sends every batch, one after the other. Never throws. Logs one line per
// request: host, count, status code (or "failed").
export async function sendIndexNow(urls: readonly unknown[], fetcher: FetchLike = fetch as unknown as FetchLike): Promise<void> {
  let batches: IndexNowBatch[]
  try {
    batches = indexNowBatches(urls)
  } catch {
    return
  }
  for (const batch of batches) {
    try {
      // The signal ends the request; the timer also ends the wait if a
      // request ever ignores its signal.
      let timer: ReturnType<typeof setTimeout> | undefined
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('indexnow time limit')), INDEXNOW_TIMEOUT_MS + 1_000)
      })
      const res = await Promise.race([
        fetcher(INDEXNOW_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: indexNowBody(batch),
          signal: AbortSignal.timeout(INDEXNOW_TIMEOUT_MS),
        }),
        late,
      ]).finally(() => clearTimeout(timer))
      const status = typeof res?.status === 'number' ? res.status : 0
      console.log(`[indexnow] ${batch.host} ${batch.urlList.length} ${status}`)
      if (status !== 200 && status !== 202) reportServerError('indexnow notice refused', new Error('indexnow notice refused'), { code: `status-${status}` })
    } catch {
      console.warn(`[indexnow] ${batch.host} ${batch.urlList.length} failed`)
      reportServerError('indexnow notice failed', new Error('indexnow notice failed'))
    }
  }
}

// Whether this process may send: the live site only.
export function indexNowEnabled(env: string | undefined = process.env.VERCEL_ENV): boolean {
  return env === 'production'
}

// Queues the notice to run after the answer has been sent. Never throws and
// never waits; does nothing outside the live site or with nothing to send.
export function queueIndexNow(urls: readonly (string | null | undefined)[]): void {
  try {
    if (!indexNowEnabled()) return
    const list = urls.filter((u): u is string => typeof u === 'string')
    if (list.length === 0) return
    after(() => sendIndexNow(list))
  } catch {
    console.warn('[indexnow] not queued')
  }
}
