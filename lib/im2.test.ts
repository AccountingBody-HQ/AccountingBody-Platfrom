// IM2: what the team reads of a job source: why a job was not taken, and how many came in over the last 24 hours.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const H = vi.hoisted(() => ({ rows: [] as unknown[], error: null as unknown, asked: [] as unknown[][] }))
vi.mock('./supabase-server', () => ({ getServerSupabase: () => ({ from: (t: string) => { const q = { select: (...a: unknown[]) => { H.asked.push([t, ...a]); return q }, gte: (...a: unknown[]) => { H.asked.push(a); return q }, limit: async () => ({ data: H.error ? null : H.rows, error: H.error }) }; return q } }) }))
beforeEach(() => { H.rows = []; H.error = null; H.asked = [] })

describe('new jobs in 24 hours', () => {
  it('is the sum of each source\'s own runs of the last 24 hours, the night\'s runs with them', async () => {
    const { jobsInADay, jobsInADayAll } = await import('./providers')
    H.rows = [{ provider_slug: 'us', jobs_inserted: 207 }, { provider_slug: 'sa', jobs_inserted: 60 }, { provider_slug: 'us', jobs_inserted: 3 }, { provider_slug: 'uk', jobs_inserted: null }]
    const sum = await jobsInADay(new Date('2027-01-02T13:00:00Z')); expect(sum).toEqual({ us: 210, sa: 60, uk: 0 }); expect(jobsInADayAll(sum)).toBe(270)
    expect(H.asked).toEqual([['provider_runs', 'provider_slug, jobs_inserted'], ['started_at', '2027-01-01T13:00:00.000Z']])
  })
  it('what could not be read is no zero', async () => {
    const { jobsInADay, jobsInADayAll } = await import('./providers'); H.error = { code: '57014' }; await expect(jobsInADay()).rejects.toMatchObject({ code: '57014' }); expect(jobsInADayAll(null)).toBeNull()
  })
})

describe('why a job was not taken', () => {
  it('every reason the check gives has its words', async () => {
    const { readFileSync } = await import('node:fs'), { REFUSED_BECAUSE } = await import('./ingestion/validate')
    const given = [...readFileSync('lib/ingestion/validate.ts', 'utf8').matchAll(/rejectionReasons\.set\(job\.slug, '([^']+)'\)/g)].map(m => m[1])
    expect(new Set(given)).toEqual(new Set(Object.keys(REFUSED_BECAUSE))); expect(given.length).toBeGreaterThanOrEqual(6)
    for (const words of Object.values(REFUSED_BECAUSE)) expect(words).toMatch(/^(?:it|its|neither)\b/)
  })
})
