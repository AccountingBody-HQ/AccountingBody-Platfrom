// FI-3 (D488): a revived job carries its public-address fields back to the
// import, which hands them to IndexNow; only rows really revived count.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeTables, type FakeTables, type Row } from '@/lib/test-helpers/fake-rest-tables'
import type { NormalisedJob } from '@/lib/ingestion/normalise'

vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>) => (...args: unknown[]) => fn(...args),
}))

import { computeDedupHash, deduplicate, REVIVED_JOB_COLUMNS } from '@/lib/ingestion/deduplicate'
import { jobIndexNowUrl } from '@/lib/indexnow'

const DB_URL = 'https://example.supabase.co'
const NOW = Date.parse('2026-12-12T08:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const iso = (ms: number) => new Date(ms).toISOString()
let db: FakeTables

function job(n: number): NormalisedJob {
  return {
    title: `Accountant ${n}`, company_name: `Firm ${n}`, location_text: 'London', slug: `new-slug-${n}`, platform: ['ab'],
    expires_at: iso(NOW + 30 * DAY), published_at: '2026-12-11T09:00:00.000Z', source_job_id: `s${n}`,
    source_url: `https://jobs.example/${n}`, application_url: `https://jobs.example/apply/${n}`,
  } as unknown as NormalisedJob
}

async function row(n: number, extra: Row): Promise<Row> {
  const j = job(n)
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    dedup_hash: await computeDedupHash(j.title, j.company_name, j.location_text),
    source: 'adzuna', status: 'expired', expires_at: iso(NOW - 10 * DAY), closed_at: iso(NOW - 9 * DAY),
    slug: `old-slug-${n}`, platform: ['ab'], canonical_owner: null, quality_flags: [], title: j.title,
    ...extra,
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  db = fakeTables(DB_URL, { jobs: [] })
  vi.stubGlobal('fetch', vi.fn(db.fetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  for (const level of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, level).mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('revived jobs and their public addresses', () => {
  it('the revive asks back exactly the address fields', () => {
    expect(REVIVED_JOB_COLUMNS).toBe('id, slug, platform, canonical_owner, quality_flags')
  })
  it('returns each revived row with its OLD slug (never the new one), giving the canonical address', async () => {
    db.tables.jobs.push(await row(1, {}), await row(2, { platform: ['et'] }), await row(3, { platform: ['ab', 'et'], canonical_owner: 'ethiotax' }))
    const result = await deduplicate([job(1), job(2), job(3)])
    expect(result.revived).toBe(3)
    expect(result.revivedJobs.map(jobIndexNowUrl).sort()).toEqual([
      'https://accountingbody.com/jobs/old-slug-1',
      'https://ethiotax.com/jobs/old-slug-2',
      'https://ethiotax.com/jobs/old-slug-3',
    ])
    const patch = db.requests.find((r) => r.method === 'PATCH')!
    expect(patch.params).toEqual(expect.arrayContaining([['select', REVIVED_JOB_COLUMNS.replace(/ /g, '')]]))
  })
  it('a brief-description job is revived but gives no address (the sitemaps leave it out)', async () => {
    db.tables.jobs.push(await row(1, { quality_flags: ['brief_description'] }))
    const result = await deduplicate([job(1)])
    expect(result.revived).toBe(1)
    expect(result.revivedJobs.map(jobIndexNowUrl)).toEqual([null])
  })
  it('refreshed, untouched, employer and failed rows give no revived job', async () => {
    db.tables.jobs.push(
      await row(1, { status: 'active', expires_at: iso(NOW + 5 * DAY), closed_at: null }),
      await row(2, { source: 'employer' }),
      await row(3, {}),
    )
    const failId = db.tables.jobs[2].id as string
    db.problem = (r) => (r.method === 'PATCH' && r.params.some(([k, v]) => k === 'id' && v === `eq.${failId}`) ? 'fail' : undefined)
    const result = await deduplicate([job(1), job(2), job(3)])
    expect(result).toMatchObject({ refreshed: 1, revived: 0, revivedJobs: [] })
  })
  it('a failed duplicate read gives no revived job', async () => {
    db.tables.jobs.push(await row(1, {}))
    db.problem = (r) => (r.method === 'GET' ? 'fail' : undefined)
    const result = await deduplicate([job(1)])
    expect(result).toMatchObject({ revived: 0, revivedJobs: [] })
  })
})
