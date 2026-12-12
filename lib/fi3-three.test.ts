// FI-3 (D488): the import run queues revived jobs for IndexNow with the jobs
// it added, in its one queue call; a missing list is treated as empty.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeProvider } from '@/lib/test-helpers/provider-fixture'

const dedup = vi.hoisted(() => ({ answer: {} as Record<string, unknown> }))
const queued = vi.hoisted(() => [] as unknown[][])

vi.mock('@/lib/providers', () => ({
  findProvider: vi.fn(),
  createProviderRun: vi.fn(),
  completeProviderRun: vi.fn().mockResolvedValue(undefined),
  failProviderRun: vi.fn().mockResolvedValue(undefined),
  updateProviderHealth: vi.fn().mockResolvedValue(undefined),
  updateProviderDataQuality: vi.fn().mockResolvedValue(undefined),
  logProviderError: vi.fn().mockResolvedValue(undefined),
  incrementProviderJobsToday: vi.fn().mockResolvedValue(undefined),
  updateProviderKeywordCursor: vi.fn().mockResolvedValue(undefined),
  deferProvider: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/adapters', () => ({ getAdapter: vi.fn() }))
vi.mock('@/lib/ingestion/normalise', () => ({
  normalise: vi.fn((raw: Record<string, unknown>) => ({ ...raw, raw_source_data: raw })),
}))
vi.mock('@/lib/ingestion/validate', () => ({
  validate: vi.fn((jobs: unknown[]) => ({ valid: jobs, rejected: [] })),
}))
vi.mock('@/lib/ingestion/deduplicate', () => ({
  deduplicate: vi.fn(async () => dedup.answer),
}))
vi.mock('@/lib/ingestion/quality', () => ({
  computeQualityMetrics: vi.fn(() => ({ status: 'ok', relevanceRate: 1, avgDescriptionLength: 10, fieldCoverage: {} })),
}))
vi.mock('@/lib/provider-alerts', () => ({
  deriveAlertState: vi.fn(() => 'ok'),
  maybeSendProviderAlert: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: vi.fn() }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: vi.fn(() => ({
    from: () => ({
      insert: () => ({ select: async () => ({ error: null, data: [] }) }),
      select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }),
    }),
  })),
}))
vi.mock('@/lib/indexnow', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/indexnow')>()
  return { ...actual, queueIndexNow: (urls: unknown[]) => { queued.push(urls) } }
})

import { runProviderImport } from '@/lib/ingestion/run-provider-import'
import * as providers from '@/lib/providers'
import { getAdapter } from '@/lib/adapters'

beforeEach(() => {
  for (const level of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, level).mockImplementation(() => {})
  queued.length = 0
  vi.mocked(providers.findProvider).mockResolvedValue(
    makeProvider({ slug: 'example', field_mapping: { title: 't', company_name: 'c', application_url: 'u' } }),
  )
  vi.mocked(providers.createProviderRun).mockResolvedValue({ id: 'run-1' } as never)
  vi.mocked(getAdapter).mockReturnValue({
    fetch: vi.fn().mockResolvedValue({ jobs: [{ title: 'Role', slug: 'role' }], pagesFetched: 1, totalAvailable: 1 }),
  } as never)
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('the import run and revived jobs', () => {
  it('queues the revived jobs’ canonical addresses once', async () => {
    dedup.answer = {
      toInsert: [], duplicateCount: 2, duplicateHashes: [], refreshed: 0, revived: 2,
      revivedJobs: [
        { slug: 'old-a', platform: ['ab'], canonical_owner: null, quality_flags: [] },
        { slug: 'old-b', platform: ['et'], canonical_owner: null, quality_flags: ['brief_description'] },
      ],
    }
    const result = await runProviderImport('example', 'cron')
    expect(result.status).toBe(200)
    expect(queued).toEqual([['https://accountingbody.com/jobs/old-a', null]])
  })
  it.each([['missing', undefined], ['not a list', 'x']])('a %s revived list is treated as empty', async (_n, revivedJobs) => {
    dedup.answer = { toInsert: [], duplicateCount: 1, duplicateHashes: [], refreshed: 0, revived: 0, revivedJobs }
    const result = await runProviderImport('example', 'cron')
    expect(result.status).toBe(200)
    expect(queued).toEqual([[]])
  })
})
