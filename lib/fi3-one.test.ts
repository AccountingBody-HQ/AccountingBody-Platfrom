// FI-3 (D488, D489): the faster-indexing follow-ups — refused notices reach
// Sentry, no Google call on a day with nothing to send, revived jobs carry
// their public-address fields, and the expiry comment back in its place.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

const reports = vi.hoisted(() => [] as unknown[][])
vi.mock('@/lib/report-error', () => ({
  reportServerError: (...args: unknown[]) => { reports.push(args) },
}))
const candidates = vi.fn()
vi.mock('@/lib/jobs', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/jobs')>()
  return { ...actual, getGoogleIndexingCandidates: (...a: unknown[]) => candidates(...a) }
})

import { sendIndexNow } from '@/lib/indexnow'
import { GOOGLE_PUBLISH_URL, GOOGLE_SITE_VERIFICATION_URL, GOOGLE_TOKEN_URL } from '@/lib/google-indexing'
import type { GoogleIndexingCandidate } from '@/lib/jobs'
import { GET } from '@/app/api/cron/google-indexing/route'

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const SA_JSON = JSON.stringify({ type: 'service_account', client_email: 'job-indexing@p.iam.gserviceaccount.com', private_key: PEM })

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  candidates.mockReset()
  reports.length = 0
})

const labels = () => reports.map((r) => [r[0], (r[2] as { code?: string } | undefined)?.code ?? null])

describe('IndexNow: a refused or unanswered notice is reported (code only)', () => {
  it('200 and 202 make no report', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await sendIndexNow(['https://accountingbody.com/jobs/a'], async () => ({ status: 200 }))
    await sendIndexNow(['https://ethiotax.com/jobs/b'], async () => ({ status: 202 }))
    expect(reports).toEqual([])
  })
  it.each([403, 422, 429, 500])('%i makes one report with the status code and no address', async (status) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await sendIndexNow(['https://accountingbody.com/jobs/a'], async () => ({ status }))
    expect(labels()).toEqual([['indexnow notice refused', `status-${status}`]])
    expect((reports[0][1] as Error).message).toBe('indexnow notice refused')
    expect(JSON.stringify(reports)).not.toContain('accountingbody.com')
    expect(log.mock.calls.map((c) => c.join(' '))).toEqual([`[indexnow] accountingbody.com 1 ${status}`])
  })
  it('no answer makes one report and still never throws', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(sendIndexNow(['https://ethiotax.com/jobs/b'], async () => { throw new Error('https://ethiotax.com/jobs/b down') })).resolves.toBeUndefined()
    expect(labels()).toEqual([['indexnow notice failed', null]])
    expect(JSON.stringify(reports)).not.toContain('ethiotax.com')
  })
  it('one report per refused request, both hosts', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await sendIndexNow(['https://accountingbody.com/jobs/a', 'https://ethiotax.com/jobs/b'], async () => ({ status: 403 }))
    expect(labels()).toEqual([['indexnow notice refused', 'status-403'], ['indexnow notice refused', 'status-403']])
  })
})

type Init = { method: string; headers: Record<string, string>; body?: string }

function fakeGoogle(opts: { token?: number; owned?: string[]; verify?: number; publish?: (n: number) => number } = {}) {
  const seen: string[] = []
  let published = 0
  const fetcher = async (url: string, init: Init) => {
    seen.push(url)
    if (url === GOOGLE_TOKEN_URL) return { status: opts.token ?? 200, json: async () => ((opts.token ?? 200) === 200 ? { access_token: 'acc' } : {}) }
    if (url === `${GOOGLE_SITE_VERIFICATION_URL}/token`) {
      const site = (JSON.parse(init.body ?? '{}') as { site: { identifier: string } }).site.identifier
      return { status: 200, json: async () => ({ method: 'FILE', token: site.includes('ethiotax') ? 'googlefedcba9876543210.html' : 'google0123456789abcdef.html' }) }
    }
    if (url === `${GOOGLE_SITE_VERIFICATION_URL}/webResource`) {
      const owned = opts.owned ?? ['https://accountingbody.com/', 'https://ethiotax.com/']
      return { status: 200, json: async () => (owned.length ? { items: owned.map((identifier) => ({ site: { identifier, type: 'SITE' } })) } : {}) }
    }
    if (url === `${GOOGLE_SITE_VERIFICATION_URL}/webResource?verificationMethod=FILE`) return { status: opts.verify ?? 200, json: async () => ({}) }
    if (url === GOOGLE_PUBLISH_URL) return { status: (opts.publish ?? (() => 200))(published++), json: async () => ({}) }
    throw new Error('unexpected address')
  }
  return { seen, fetcher }
}

const job = (slug: string, platform: string[]): GoogleIndexingCandidate => ({ id: slug, slug, source: 'employer', platform, canonical_owner: null, quality_flags: [] })
const req = () => new NextRequest('https://example.invalid/api/cron/google-indexing', { headers: { authorization: 'Bearer s' } })

function live() {
  vi.stubEnv('CRON_SECRET', 's')
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('GOOGLE_INDEXING_SA_JSON', SA_JSON)
  return vi.spyOn(console, 'log').mockImplementation(() => {})
}

describe('the daily Google run', () => {
  it('with nothing planned makes no call to Google at all and logs one short line', async () => {
    const log = live()
    const g = fakeGoogle()
    vi.stubGlobal('fetch', g.fetcher)
    candidates.mockResolvedValue({ opened: [], closedEmployer: [], closedImported: [] })
    const res = await GET(req())
    expect(await res.json()).toEqual({ ok: true, planned: 0, sent: 0 })
    expect(g.seen).toEqual([])
    expect(log.mock.calls.map((c) => c.join(' '))).toEqual(['cron/google-indexing: planned 0'])
    expect(reports).toEqual([])
  })
  it('a good day logs exactly as before and makes no report', async () => {
    const log = live()
    const g = fakeGoogle()
    vi.stubGlobal('fetch', g.fetcher)
    candidates.mockResolvedValue({ opened: [job('a', ['ab']), job('b', ['et'])], closedEmployer: [], closedImported: [] })
    const res = await GET(req())
    expect(await res.json()).toEqual({ ok: true, sites: { 'accountingbody.com': 'owned', 'ethiotax.com': 'owned' }, planned: 2, sent: 2, codes: { 200: 2 }, stoppedAt: null })
    expect(log.mock.calls.map((c) => c.join(' '))).toEqual(['cron/google-indexing: sites accountingbody.com:owned,ethiotax.com:owned planned 2 sent 2 codes 200:2'])
    expect(reports).toEqual([])
    expect(g.seen.filter((u) => u === GOOGLE_TOKEN_URL)).toHaveLength(1)
  })
  it('a site Google will not verify is reported with the host and its code', async () => {
    live()
    vi.stubGlobal('fetch', fakeGoogle({ owned: ['https://accountingbody.com/'], verify: 403 }).fetcher)
    candidates.mockResolvedValue({ opened: [job('a', ['ab']), job('b', ['et'])], closedEmployer: [], closedImported: [] })
    const res = await GET(req())
    expect(await res.json()).toMatchObject({ sites: { 'accountingbody.com': 'owned', 'ethiotax.com': 'no-403' }, planned: 1, sent: 1 })
    expect(labels()).toEqual([['google indexing site not owned', 'ethiotax.com-no-403']])
    expect(reports[0][2]).toEqual({ area: 'cron', code: 'ethiotax.com-no-403' })
  })
  it('a refused sign-in is reported and answers 502 as before', async () => {
    const log = live()
    vi.stubGlobal('fetch', fakeGoogle({ token: 401 }).fetcher)
    candidates.mockResolvedValue({ opened: [job('a', ['ab'])], closedEmployer: [], closedImported: [] })
    const res = await GET(req())
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'Google sign-in failed', token: 401 })
    expect(log.mock.calls.map((c) => c.join(' '))).toEqual(['cron/google-indexing: token 401'])
    expect(labels()).toEqual([['google indexing sign-in refused', 'token-401']])
  })
  it('a notice not answered 200 is reported once, with its code', async () => {
    live()
    vi.stubGlobal('fetch', fakeGoogle({ publish: (n) => (n === 0 ? 200 : 403) }).fetcher)
    candidates.mockResolvedValue({ opened: [job('a', ['ab']), job('b', ['ab']), job('c', ['ab'])], closedEmployer: [], closedImported: [] })
    const res = await GET(req())
    expect(await res.json()).toMatchObject({ planned: 3, sent: 1, codes: { 200: 1, 403: 2 } })
    expect(labels()).toEqual([['google indexing notices refused', 'status-403']])
  })
})

describe('code placement', () => {
  it('the expiry comment sits directly above expireJobsByIds, not above the Google block', () => {
    const s = read('lib/jobs.ts')
    const comment = '// Used by the daily expiry run: closes the listed jobs that are still active\n// in one update and returns the ids it closed. Jobs closed already are left\n// as they are.\n'
    expect(s.split(comment)).toHaveLength(2)
    expect(s).toContain(`${comment}export async function expireJobsByIds(`)
    expect(s).not.toContain(`${comment}// ── Google Indexing API candidates`)
  })
  it('the import tells IndexNow about revived jobs too, through the one queue call', () => {
    const s = read('lib/ingestion/run-provider-import.ts')
    expect(s).toContain('for (const job of Array.isArray(dedup.revivedJobs) ? dedup.revivedJobs : []) addedUrls.push(jobIndexNowUrl(job))')
    expect(s.match(/queueIndexNow\(/g)).toHaveLength(1)
  })
})
