// FI-2b (D486): the Google robot proves it owns both sites itself.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'

const candidates = vi.fn()
vi.mock('@/lib/jobs', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/jobs')>()
  return { ...actual, getGoogleIndexingCandidates: (...a: unknown[]) => candidates(...a) }
})

import {
  GOOGLE_PUBLISH_URL,
  GOOGLE_SITE_FILE,
  GOOGLE_SITE_VERIFICATION_URL,
  GOOGLE_TOKEN_URL,
  ensureOwnedSites,
  ownedSites,
  siteVerificationFile,
  verifySite,
} from '@/lib/google-indexing'
import type { GoogleIndexingCandidate } from '@/lib/jobs'

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const SA_JSON = JSON.stringify({ type: 'service_account', client_email: 'job-indexing@p.iam.gserviceaccount.com', private_key: PEM })
const AB_FILE = 'google0123456789abcdef.html'
const ET_FILE = 'googlefedcba9876543210.html'

type Init = { method: string; headers: Record<string, string>; body?: string }
type Seen = { url: string; init: Init }

// A fake Google: sign-in, the robot's tokens, its owned sites, verification, publishing.
function fakeGoogle(opts: { owned?: string[] | 'fail'; verify?: number; tokenFile?: Record<string, string> } = {}) {
  const seen: Seen[] = []
  const fetcher = async (url: string, init: Init) => {
    seen.push({ url, init })
    if (url === GOOGLE_TOKEN_URL) return { status: 200, json: async () => ({ access_token: 'acc' }) }
    if (url === `${GOOGLE_SITE_VERIFICATION_URL}/token`) {
      const site = (JSON.parse(init.body ?? '{}') as { site: { identifier: string } }).site.identifier
      const file = (opts.tokenFile ?? { 'https://accountingbody.com/': AB_FILE, 'https://ethiotax.com/': ET_FILE })[site]
      return { status: file ? 200 : 400, json: async () => ({ method: 'FILE', token: file }) }
    }
    if (url === `${GOOGLE_SITE_VERIFICATION_URL}/webResource`) {
      if (opts.owned === 'fail') return { status: 500, json: async () => ({}) }
      return { status: 200, json: async () => ((opts.owned ?? []).length ? { items: (opts.owned as string[]).map((identifier) => ({ site: { identifier, type: 'SITE' } })) } : {}) }
    }
    if (url === `${GOOGLE_SITE_VERIFICATION_URL}/webResource?verificationMethod=FILE`) return { status: opts.verify ?? 200, json: async () => ({}) }
    if (url === GOOGLE_PUBLISH_URL) return { status: 200, json: async () => ({}) }
    throw new Error('unexpected address')
  }
  return { seen, fetcher }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  candidates.mockReset()
})

describe('the Site Verification calls', () => {
  it('asks for the FILE token of one site and accepts only a google<16 hex>.html name', async () => {
    const g = fakeGoogle()
    expect(await siteVerificationFile('acc', 'https://ethiotax.com/', g.fetcher)).toBe(ET_FILE)
    expect(g.seen[0].init.method).toBe('POST')
    expect(g.seen[0].init.headers.Authorization).toBe('Bearer acc')
    expect(JSON.parse(g.seen[0].init.body ?? '')).toEqual({ verificationMethod: 'FILE', site: { type: 'SITE', identifier: 'https://ethiotax.com/' } })
    const odd = fakeGoogle({ tokenFile: { 'https://accountingbody.com/': '../etc/passwd' } })
    expect(await siteVerificationFile('acc', 'https://accountingbody.com/', odd.fetcher)).toBeNull()
    expect(GOOGLE_SITE_FILE.test(AB_FILE)).toBe(true)
    for (const bad of ['google0123.html', 'google0123456789ABCDEF.html', 'x' + AB_FILE, AB_FILE + 'x']) expect(GOOGLE_SITE_FILE.test(bad)).toBe(false)
  })
  it('lists owned sites with a GET that carries no body', async () => {
    const g = fakeGoogle({ owned: ['https://accountingbody.com/'] })
    expect(await ownedSites('acc', g.fetcher)).toEqual(['https://accountingbody.com/'])
    expect(g.seen[0].init.method).toBe('GET')
    expect('body' in g.seen[0].init).toBe(false)
    expect(await ownedSites('acc', fakeGoogle({ owned: [] }).fetcher)).toEqual([])
    expect(await ownedSites('acc', fakeGoogle({ owned: 'fail' }).fetcher)).toBeNull()
  })
  it('verifies one site by the FILE method', async () => {
    const g = fakeGoogle({ verify: 200 })
    expect(await verifySite('acc', 'https://accountingbody.com/', g.fetcher)).toBe(200)
    expect(g.seen[0].url).toBe(`${GOOGLE_SITE_VERIFICATION_URL}/webResource?verificationMethod=FILE`)
    expect(JSON.parse(g.seen[0].init.body ?? '')).toEqual({ site: { type: 'SITE', identifier: 'https://accountingbody.com/' } })
    expect(await verifySite('acc', 'https://accountingbody.com/', async () => { throw new Error('down') })).toBe('failed')
  })
  it('verifies only a site the robot does not own yet', async () => {
    const g = fakeGoogle({ owned: ['https://accountingbody.com/'], verify: 200 })
    expect(await ensureOwnedSites('acc', g.fetcher)).toEqual({ 'accountingbody.com': 'owned', 'ethiotax.com': 'verified' })
    expect(g.seen.filter((s) => s.url.endsWith('verificationMethod=FILE')).map((s) => JSON.parse(s.init.body ?? '').site.identifier)).toEqual(['https://ethiotax.com/'])
    expect(await ensureOwnedSites('acc', fakeGoogle({ owned: [], verify: 400 }).fetcher)).toEqual({ 'accountingbody.com': 'no-400', 'ethiotax.com': 'no-400' })
  })
})

describe('the ownership file route', () => {
  async function load() {
    vi.resetModules()
    return (await import('@/app/api/google-site-file/route')).GET
  }
  const req = (file: string, et = false) =>
    new NextRequest(`https://example.invalid/api/google-site-file?file=${encodeURIComponent(file)}`, { headers: et ? { 'x-et-platform': 'ethiotax' } : {} })
  beforeEach(() => {
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', SA_JSON)
  })
  it('serves the robot file for each site, and only that file', async () => {
    const g = fakeGoogle()
    vi.stubGlobal('fetch', g.fetcher)
    const GET = await load()
    const ab = await GET(req(AB_FILE))
    expect(ab.status).toBe(200)
    expect(ab.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(await ab.text()).toBe(`google-site-verification: ${AB_FILE}`)
    const et = await GET(req(ET_FILE, true))
    expect(await et.text()).toBe(`google-site-verification: ${ET_FILE}`)
    expect((await GET(req(ET_FILE))).status).toBe(404)
    expect((await GET(req(AB_FILE, true))).status).toBe(404)
    expect((await GET(req('google0000000000000000.html'))).status).toBe(404)
    expect((await GET(req('robots.txt'))).status).toBe(404)
  })
  it('asks Google at most once an hour per site', async () => {
    const g = fakeGoogle()
    vi.stubGlobal('fetch', g.fetcher)
    const GET = await load()
    for (let i = 0; i < 5; i++) await GET(req('google0000000000000000.html'))
    expect(g.seen.filter((s) => s.url === `${GOOGLE_SITE_VERIFICATION_URL}/token`).length).toBe(1)
    expect(g.seen.filter((s) => s.url === GOOGLE_TOKEN_URL).length).toBe(1)
  })
  it('is a 404 off the live site, without the secret, or when Google fails', async () => {
    const g = fakeGoogle()
    vi.stubGlobal('fetch', g.fetcher)
    vi.stubEnv('VERCEL_ENV', 'preview')
    expect((await (await load())(req(AB_FILE))).status).toBe(404)
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', '')
    expect((await (await load())(req(AB_FILE))).status).toBe(404)
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', SA_JSON)
    vi.stubGlobal('fetch', async () => { throw new Error('down') })
    expect((await (await load())(req(AB_FILE))).status).toBe(404)
    expect(g.seen).toHaveLength(0)
  })
})

describe('the daily run sends only for sites the robot owns', () => {
  const job = (slug: string, platform: string[]): GoogleIndexingCandidate => ({ id: slug, slug, source: 'employer', platform, canonical_owner: null, quality_flags: [] })
  it('verifies, then sends only accountingbody.com addresses when ethiotax.com cannot be verified', async () => {
    vi.stubEnv('CRON_SECRET', 's')
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('GOOGLE_INDEXING_SA_JSON', SA_JSON)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const g = fakeGoogle({ owned: ['https://accountingbody.com/'], verify: 403 })
    vi.stubGlobal('fetch', g.fetcher)
    candidates.mockResolvedValue({ opened: [job('a', ['ab']), job('b', ['et'])], closedEmployer: [], closedImported: [] })
    vi.resetModules()
    const { GET } = await import('@/app/api/cron/google-indexing/route')
    const res = await GET(new NextRequest('https://example.invalid/api/cron/google-indexing', { headers: { authorization: 'Bearer s' } }))
    expect(await res.json()).toEqual({ ok: true, sites: { 'accountingbody.com': 'owned', 'ethiotax.com': 'no-403' }, planned: 1, sent: 1, codes: { 200: 1 }, stoppedAt: null })
    const publishes = g.seen.filter((s) => s.url === GOOGLE_PUBLISH_URL).map((s) => JSON.parse(s.init.body ?? '').url)
    expect(publishes).toEqual(['https://accountingbody.com/jobs/a'])
    expect(g.seen.filter((s) => s.url === GOOGLE_TOKEN_URL)).toHaveLength(1)
  })
})

describe('wiring', () => {
  it('next.config.mjs sends /google<16 hex>.html to the ownership route, after the files', async () => {
    const config = (await import('../next.config.mjs')).default as { rewrites: () => Promise<unknown> }
    expect(await config.rewrites()).toEqual({
      afterFiles: [{ source: '/:file(google[0-9a-f]{16}\\.html)', destination: '/api/google-site-file?file=:file' }],
    })
    expect(read('next.config.mjs')).toContain('async rewrites() {')
  })
  it('middleware never runs on .html files', () => {
    expect(read('middleware.ts')).toContain('"/((?!_next|[^?]*\\\\.(?:html?|css|')
  })
})
