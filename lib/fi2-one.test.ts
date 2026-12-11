// FI-2 (D484): the daily Google Indexing API notice for job pages.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { generateKeyPairSync, createVerify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

const candidates = vi.fn()
vi.mock('@/lib/jobs', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/jobs')>()
  return { ...actual, getGoogleIndexingCandidates: (...a: unknown[]) => candidates(...a) }
})

import {
  GOOGLE_DEFAULT_DAILY_MAX,
  GOOGLE_INDEXING_SCOPE,
  GOOGLE_PUBLISH_URL,
  GOOGLE_REQUEST_TIMEOUT_MS,
  GOOGLE_TOKEN_URL,
  googleDailyMax,
  plannedUrls,
  readServiceAccount,
  sendToGoogle,
  signedAssertion,
} from '@/lib/google-indexing'
import type { GoogleIndexingCandidate } from '@/lib/jobs'
import { GET } from '@/app/api/cron/google-indexing/route'

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const EMAIL = 'indexing@example-project.iam.gserviceaccount.com'
const SA_JSON = JSON.stringify({ type: 'service_account', client_email: EMAIL, private_key: PEM, token_uri: GOOGLE_TOKEN_URL })
const ACCOUNT = { clientEmail: EMAIL, privateKey: PEM }

function job(slug: string, source: string, extra: Partial<GoogleIndexingCandidate> = {}): GoogleIndexingCandidate {
  return { id: slug, slug, source, platform: ['ab', 'et'], canonical_owner: null, quality_flags: [], ...extra }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.useRealTimers()
  candidates.mockReset()
})

describe('googleDailyMax', () => {
  it('is 180 unless a plain whole number from 1 to 200 is set', () => {
    expect(GOOGLE_DEFAULT_DAILY_MAX).toBe(180)
    expect(googleDailyMax(undefined)).toBe(180)
    expect(googleDailyMax('1')).toBe(1)
    expect(googleDailyMax('200')).toBe(200)
    for (const bad of ['', '0', '201', '1000', '-5', '50.5', ' 50', '050', 'abc']) expect(googleDailyMax(bad)).toBe(180)
  })
})

describe('readServiceAccount', () => {
  it('reads a service-account key', () => {
    expect(readServiceAccount(SA_JSON)).toEqual(ACCOUNT)
  })
  it('refuses anything else and never throws', () => {
    expect(readServiceAccount(undefined)).toBeNull()
    expect(readServiceAccount('')).toBeNull()
    expect(readServiceAccount('{not json')).toBeNull()
    expect(readServiceAccount('[]')).toBeNull()
    expect(readServiceAccount(JSON.stringify({ type: 'authorized_user', client_email: EMAIL, private_key: PEM }))).toBeNull()
    expect(readServiceAccount(JSON.stringify({ type: 'service_account', client_email: 'someone@gmail.com', private_key: PEM }))).toBeNull()
    expect(readServiceAccount(JSON.stringify({ type: 'service_account', client_email: EMAIL, private_key: 'x' }))).toBeNull()
  })
})

describe('signedAssertion', () => {
  it('is an RS256 token for the indexing and site-verification scopes, valid one hour, signed by the key', () => {
    const token = signedAssertion(ACCOUNT, 1_000_000)
    const [h, c, s] = token.split('.')
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' })
    expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toEqual({
      iss: EMAIL, scope: `${GOOGLE_INDEXING_SCOPE} https://www.googleapis.com/auth/siteverification`, aud: GOOGLE_TOKEN_URL, iat: 1_000_000, exp: 1_003_600,
    })
    const v = createVerify('RSA-SHA256')
    v.update(`${h}.${c}`)
    expect(v.verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true)
  })
})

describe('plannedUrls', () => {
  const lists = {
    opened: [job('imp-new-1', 'adzuna'), job('emp-new', 'employer'), job('imp-new-2', 'adzuna', { platform: ['et'] }), job('brief', 'adzuna', { quality_flags: ['brief_description'] })],
    closedEmployer: [job('emp-closed', 'employer'), job('emp-new', 'employer')],
    closedImported: [job('imp-closed', 'adzuna')],
  }
  it('orders employer live, employer closed, imported live, imported closed; each once; no brief jobs', () => {
    expect(plannedUrls(lists, 180)).toEqual([
      'https://accountingbody.com/jobs/emp-new',
      'https://accountingbody.com/jobs/emp-closed',
      'https://accountingbody.com/jobs/imp-new-1',
      'https://ethiotax.com/jobs/imp-new-2',
      'https://accountingbody.com/jobs/imp-closed',
    ])
  })
  it('stops at the budget', () => {
    expect(plannedUrls(lists, 2)).toEqual(['https://accountingbody.com/jobs/emp-new', 'https://accountingbody.com/jobs/emp-closed'])
  })
})

type Call = { url: string; init: { method: string; headers: Record<string, string>; body?: string } }
function fakeGoogle(publishStatus: (n: number) => number, tokenStatus = 200) {
  const calls: Call[] = []
  let n = 0
  const fetcher = async (url: string, init: Call['init']) => {
    calls.push({ url, init })
    if (url === GOOGLE_TOKEN_URL) return { status: tokenStatus, json: async () => ({ access_token: 'tok-123' }) }
    const status = publishStatus(n++)
    return { status, json: async () => ({}) }
  }
  return { calls, fetcher }
}

describe('sendToGoogle', () => {
  const urls = ['https://accountingbody.com/jobs/a', 'https://ethiotax.com/jobs/b', 'https://accountingbody.com/jobs/c']
  it('gets a token, then one URL_UPDATED per address with it', async () => {
    const g = fakeGoogle(() => 200)
    const r = await sendToGoogle(urls, ACCOUNT, { fetcher: g.fetcher, endAt: Date.now() + 60_000 })
    expect(r).toEqual({ token: 200, sent: 3, codes: { 200: 3 }, stoppedAt: null })
    expect(g.calls[0].url).toBe(GOOGLE_TOKEN_URL)
    expect(g.calls[0].init.body).toContain('grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer')
    const publishes = g.calls.slice(1)
    expect(publishes.every((c) => c.url === GOOGLE_PUBLISH_URL && c.init.headers.Authorization === 'Bearer tok-123')).toBe(true)
    expect(publishes.map((c) => JSON.parse(c.init.body ?? '')).sort((a, b) => a.url.localeCompare(b.url))).toEqual(
      [...urls].sort().map((url) => ({ url, type: 'URL_UPDATED' })),
    )
  })
  it('sends nothing when sign-in fails', async () => {
    const g = fakeGoogle(() => 200, 400)
    const r = await sendToGoogle(urls, ACCOUNT, { fetcher: g.fetcher, endAt: Date.now() + 60_000 })
    expect(r).toEqual({ token: 400, sent: 0, codes: {}, stoppedAt: null })
    expect(g.calls).toHaveLength(1)
  })
  it('stops starting requests after Google says the quota is used up', async () => {
    const many = Array.from({ length: 40 }, (_, i) => `https://accountingbody.com/jobs/j-${i}`)
    const g = fakeGoogle((n) => (n >= 3 ? 429 : 200))
    const r = await sendToGoogle(many, ACCOUNT, { fetcher: g.fetcher, endAt: Date.now() + 60_000 })
    expect(r.sent).toBe(3)
    expect(g.calls.length - 1).toBeLessThan(10)
    expect(r.stoppedAt).not.toBeNull()
  })
  it('starts nothing after the end time', async () => {
    const g = fakeGoogle(() => 200)
    const r = await sendToGoogle(urls, ACCOUNT, { fetcher: g.fetcher, endAt: 0 })
    expect(r.sent).toBe(0)
    expect(r.stoppedAt).toBe(0)
    expect(g.calls).toHaveLength(1)
  })
  it('never throws when requests fail or hang', async () => {
    vi.useFakeTimers()
    let n = 0
    const fetcher = async (url: string) => {
      if (url === GOOGLE_TOKEN_URL) return { status: 200, json: async () => ({ access_token: 't' }) }
      if (n++ === 0) throw new Error('down')
      return new Promise<never>(() => {})
    }
    const done = sendToGoogle(urls.slice(0, 2), ACCOUNT, { fetcher, endAt: Date.now() + 60_000 })
    await vi.advanceTimersByTimeAsync(GOOGLE_REQUEST_TIMEOUT_MS + 1_000)
    await expect(done).resolves.toEqual({ token: 200, sent: 0, codes: { failed: 2 }, stoppedAt: null })
  })
})

describe('the cron route', () => {
  const req = (auth?: string) => new NextRequest('https://example.invalid/api/cron/google-indexing', { headers: auth ? { authorization: auth } : {} })
  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', 'cron-test-secret')
  })
  it('refuses without the cron secret', async () => {
    expect((await GET(req())).status).toBe(401)
    expect((await GET(req('Bearer wrong'))).status).toBe(401)
  })
  it('does nothing off the live site', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', SA_JSON)
    const res = await GET(req('Bearer cron-test-secret'))
    expect(await res.json()).toEqual({ ok: true, skipped: 'not the live site' })
    expect(candidates).not.toHaveBeenCalled()
  })
  it('does nothing without the service account', async () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', '')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const res = await GET(req('Bearer cron-test-secret'))
    expect(await res.json()).toEqual({ ok: true, skipped: 'no service account' })
    expect(candidates).not.toHaveBeenCalled()
  })
  it('with nothing changed sends nothing', async () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', SA_JSON)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      if (url === GOOGLE_TOKEN_URL) return { status: 200, json: async () => ({ access_token: 't' }) }
      return { status: 200, json: async () => ({ items: [{ site: { identifier: 'https://accountingbody.com/' } }, { site: { identifier: 'https://ethiotax.com/' } }] }) }
    })
    candidates.mockResolvedValue({ opened: [], closedEmployer: [], closedImported: [] })
    const res = await GET(req('Bearer cron-test-secret'))
    expect(await res.json()).toEqual({ ok: true, sites: { 'accountingbody.com': 'owned', 'ethiotax.com': 'owned' }, planned: 0, sent: 0 })
    expect(candidates).toHaveBeenCalledTimes(1)
    expect(candidates.mock.calls[0][2]).toBe(180)
    expect(urls.some((u) => u === GOOGLE_PUBLISH_URL)).toBe(false)
    vi.unstubAllGlobals()
  })
  it('a read failure answers 500 with fixed text', async () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', SA_JSON)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubGlobal('fetch', async (url: string) => {
      if (url === GOOGLE_TOKEN_URL) return { status: 200, json: async () => ({ access_token: 't' }) }
      return { status: 200, json: async () => ({ items: [] }) }
    })
    candidates.mockRejectedValue(Object.assign(new Error('x'), { code: '57014' }))
    const res = await GET(req('Bearer cron-test-secret'))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Cron run failed' })
    vi.unstubAllGlobals()
  })
})

describe('wiring', () => {
  it('runs once a day from vercel.json', () => {
    const crons = (JSON.parse(read('vercel.json')).crons as { path: string; schedule: string }[]).filter((c) => c.path === '/api/cron/google-indexing')
    expect(crons).toEqual([{ path: '/api/cron/google-indexing', schedule: '17 8 * * *' }])
  })
  it('names its settings in .env.example, without values', () => {
    const env = read('.env.example')
    expect(env).toMatch(/^GOOGLE_INDEXING_SA_JSON=$/m)
    expect(env).toMatch(/^GOOGLE_INDEXING_DAILY_MAX=$/m)
  })
})
