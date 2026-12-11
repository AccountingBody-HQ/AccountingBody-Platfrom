// FI-1 (D481): IndexNow notices for added and closed job pages.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const afterCalls: Array<() => unknown> = []
vi.mock('next/server', async (importActual) => {
  const actual = await importActual<typeof import('next/server')>()
  return { ...actual, after: (task: () => unknown) => { afterCalls.push(task) } }
})

import {
  INDEXNOW_KEY,
  INDEXNOW_ENDPOINT,
  INDEXNOW_MAX_PER_REQUEST,
  INDEXNOW_TIMEOUT_MS,
  indexNowBatches,
  indexNowBody,
  indexNowEnabled,
  jobIndexNowUrl,
  queueIndexNow,
  sendIndexNow,
} from '@/lib/indexnow'
import { EXPIRY_RUN_COLUMNS } from '@/lib/jobs'

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), 'utf8')

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  afterCalls.length = 0
})

describe('the key and its file', () => {
  it('the key has the IndexNow form', () => {
    expect(INDEXNOW_KEY).toMatch(/^[a-f0-9]{32}$/)
  })
  it('public/<key>.txt holds exactly the key, and is the only such file', () => {
    expect(read(`public/${INDEXNOW_KEY}.txt`)).toBe(INDEXNOW_KEY)
    const hexTxt = readdirSync(join(root, 'public')).filter((f) => /^[a-f0-9]{32}\.txt$/.test(f))
    expect(hexTxt).toEqual([`${INDEXNOW_KEY}.txt`])
  })
  it('middleware never runs on .txt files', () => {
    expect(read('middleware.ts')).toContain('woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|txt)')
  })
})

describe('jobIndexNowUrl', () => {
  it('gives the canonical address of an Accounting Body job', () => {
    expect(jobIndexNowUrl({ slug: 'audit-senior-ab12', platform: ['ab', 'et'], quality_flags: [] }))
      .toBe('https://accountingbody.com/jobs/audit-senior-ab12')
  })
  it('gives ethiotax.com for an EthioTax-only job', () => {
    expect(jobIndexNowUrl({ slug: 'tax-officer-x1', platform: ['et'] })).toBe('https://ethiotax.com/jobs/tax-officer-x1')
  })
  it('follows a confirmed canonical owner', () => {
    expect(jobIndexNowUrl({ slug: 'a-b', platform: ['ab', 'et'], canonical_owner: 'ethiotax' })).toBe('https://ethiotax.com/jobs/a-b')
  })
  it('leaves out a job the sitemaps leave out (brief description)', () => {
    expect(jobIndexNowUrl({ slug: 'a-b', platform: ['ab'], quality_flags: ['missing_salary', 'brief_description'] })).toBeNull()
  })
  it('leaves out a missing or odd slug', () => {
    expect(jobIndexNowUrl({ platform: ['ab'] })).toBeNull()
    expect(jobIndexNowUrl({ slug: 'a/b', platform: ['ab'] })).toBeNull()
    expect(jobIndexNowUrl({ slug: 'a b', platform: ['ab'] })).toBeNull()
    expect(jobIndexNowUrl({ slug: '', platform: ['ab'] })).toBeNull()
  })
})

describe('indexNowBatches', () => {
  it('keeps only https addresses on the two hosts, each once, one batch per host', () => {
    const batches = indexNowBatches([
      'https://accountingbody.com/jobs/a',
      'https://ethiotax.com/jobs/b',
      'https://accountingbody.com/jobs/a',
      'http://accountingbody.com/jobs/c',
      'https://www.accountingbody.com/jobs/d',
      'https://example.com/jobs/e',
      'https://accountingbody.com/jobs/f?x=1',
      'https://accountingbody.com/jobs/g#h',
      'https://accountingbody.com:8443/jobs/i',
      'https://ACCOUNTINGBODY.com/jobs/j',
      'not a url',
      null,
      42,
    ])
    expect(batches).toEqual([
      { host: 'accountingbody.com', urlList: ['https://accountingbody.com/jobs/a'] },
      { host: 'ethiotax.com', urlList: ['https://ethiotax.com/jobs/b'] },
    ])
  })
  it('splits at 10,000 addresses per request', () => {
    const urls = Array.from({ length: INDEXNOW_MAX_PER_REQUEST + 3 }, (_, i) => `https://accountingbody.com/jobs/j-${i}`)
    const batches = indexNowBatches(urls)
    expect(batches.map((b) => b.urlList.length)).toEqual([INDEXNOW_MAX_PER_REQUEST, 3])
  })
  it('nothing to send gives no batch', () => {
    expect(indexNowBatches([])).toEqual([])
  })
})

describe('indexNowBody', () => {
  it('names the host, the key and the key file at that host root', () => {
    expect(JSON.parse(indexNowBody({ host: 'ethiotax.com', urlList: ['https://ethiotax.com/jobs/b'] }))).toEqual({
      host: 'ethiotax.com',
      key: INDEXNOW_KEY,
      keyLocation: `https://ethiotax.com/${INDEXNOW_KEY}.txt`,
      urlList: ['https://ethiotax.com/jobs/b'],
    })
  })
})

describe('sendIndexNow', () => {
  it('posts each batch to the shared endpoint and logs counts and codes only', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const calls: Array<{ url: string; init: { method: string; headers: Record<string, string>; body: string } }> = []
    await sendIndexNow(['https://accountingbody.com/jobs/a', 'https://ethiotax.com/jobs/b'], async (url, init) => {
      calls.push({ url, init })
      return { status: 202 }
    })
    expect(calls.map((c) => c.url)).toEqual([INDEXNOW_ENDPOINT, INDEXNOW_ENDPOINT])
    expect(calls[0].init.method).toBe('POST')
    expect(calls[0].init.headers['Content-Type']).toBe('application/json; charset=utf-8')
    expect(log.mock.calls.map((c) => c.join(' '))).toEqual(['[indexnow] accountingbody.com 1 202', '[indexnow] ethiotax.com 1 202'])
  })
  it('never throws when the request fails, and logs no address', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(sendIndexNow(['https://accountingbody.com/jobs/a'], async () => { throw new Error('https://accountingbody.com/jobs/a down') })).resolves.toBeUndefined()
    expect(warn.mock.calls.map((c) => c.join(' '))).toEqual(['[indexnow] accountingbody.com 1 failed'])
  })
  it('ends the wait even if a request ignores its time limit', async () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const done = sendIndexNow(['https://ethiotax.com/jobs/b'], () => new Promise(() => {}))
    await vi.advanceTimersByTimeAsync(INDEXNOW_TIMEOUT_MS + 1_000)
    await expect(done).resolves.toBeUndefined()
    expect(warn.mock.calls.map((c) => c.join(' '))).toEqual(['[indexnow] ethiotax.com 1 failed'])
    vi.useRealTimers()
  })
  it('sends nothing when nothing is valid', async () => {
    const fetcher = vi.fn()
    await sendIndexNow(['https://example.com/x'], fetcher)
    expect(fetcher).not.toHaveBeenCalled()
  })
})

describe('queueIndexNow', () => {
  it('sends only on the live site', () => {
    expect(indexNowEnabled('production')).toBe(true)
    expect(indexNowEnabled('preview')).toBe(false)
    expect(indexNowEnabled('development')).toBe(false)
    expect(indexNowEnabled(undefined)).toBe(false)
  })
  it('does nothing outside production', () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    queueIndexNow(['https://accountingbody.com/jobs/a'])
    expect(afterCalls).toHaveLength(0)
  })
  it('does nothing with nothing to send', () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    queueIndexNow([null, undefined])
    expect(afterCalls).toHaveLength(0)
  })
  it('queues one task after the answer in production', () => {
    vi.stubEnv('VERCEL_ENV', 'production')
    queueIndexNow([null, 'https://accountingbody.com/jobs/a'])
    expect(afterCalls).toHaveLength(1)
  })
})

describe('wiring', () => {
  it('the import run queues the jobs it added', () => {
    const s = read('lib/ingestion/run-provider-import.ts')
    expect(s).toContain("import { jobIndexNowUrl, queueIndexNow } from '@/lib/indexnow'")
    expect(s).toContain('addedUrls.push(jobIndexNowUrl({ ...job, slug: rowSlug }))')
    expect(s).toContain('for (const job of batch) addedUrls.push(jobIndexNowUrl(job))')
    expect(s.match(/queueIndexNow\(/g)).toHaveLength(1)
  })
  it('the expiry run queues the jobs it closed', () => {
    const s = read('app/api/cron/expire-jobs/route.ts')
    expect(s).toContain('queueIndexNow(closedUrls)')
    expect(s).toContain('if (job) closedUrls.push(jobIndexNowUrl(job))')
    expect(EXPIRY_RUN_COLUMNS.split(', ')).toEqual(expect.arrayContaining(['slug', 'canonical_owner', 'quality_flags', 'platform']))
  })
  it('admin approve, expire and close queue the job', () => {
    const dirs = readdirSync(join(root, 'app/api')).filter((d) => {
      try { return read(`app/api/${d}/jobs/[id]/route.ts`).includes("from '@/lib/admin-auth'") } catch { return false }
    })
    expect(dirs).toHaveLength(1)
    const s = read(`app/api/${dirs[0]}/jobs/[id]/route.ts`)
    expect(s).toContain('queueIndexNow([jobIndexNowUrl(job)])')
    expect(s.match(/if \(existing\.status === 'active'\) queueIndexNow\(\[jobIndexNowUrl\(existing\)\]\)/g)).toHaveLength(2)
  })
  it('employer withdrawal queues the closed job', () => {
    expect(read('app/api/jobs/manage/route.ts')).toContain("if (existing.status === 'active') queueIndexNow([jobIndexNowUrl(job)])")
  })
})
