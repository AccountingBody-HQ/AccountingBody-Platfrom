import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ reports: [] as unknown[][] }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...args: unknown[]) => { state.reports.push(args) } }))

import { COURSE_TOOLS, costAdded } from './course-money'

// One piece records what a paid AI request cost, for every course tool: the
// design, the lessons and the assessments. It answers whether the cost was
// added; a cost that could not be added is logged and reported once, under
// the tool's own name, and never thrown.
describe('costAdded', () => {
  beforeEach(() => { state.reports = []; vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.restoreAllMocks() })
  const logged = () => (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls

  it('names the four course tools', () => {
    expect(COURSE_TOOLS).toEqual(['course planner', 'course lessons', 'course assessments', 'course checks'])
  })

  it('adds nothing and asks nothing for a request that cost nothing', async () => {
    const add = vi.fn(async () => true)
    for (const micros of [0, -5]) expect(await costAdded('course lessons', micros, add)).toBe(true)
    expect(add).not.toHaveBeenCalled()
    expect(state.reports).toEqual([])
  })

  it('is true when the database added the cost, whatever it answered but false', async () => {
    for (const answer of [true, null, undefined, 1]) {
      const add = vi.fn(async () => answer)
      expect(await costAdded('course planner', 1200, add)).toBe(true)
      expect(add).toHaveBeenCalledTimes(1)
    }
    expect(state.reports).toEqual([])
    expect(logged()).toEqual([])
  })

  it.each(COURSE_TOOLS)('says so, once, when the record is gone (%s)', async (tool) => {
    expect(await costAdded(tool, 1200, async () => false)).toBe(false)
    expect(logged()).toEqual([[`${tool}: a paid request was not added to its record`, 'no record']])
    expect(state.reports).toEqual([[`${tool} cost not added`, expect.any(Error), { area: 'admin', code: 'no-record' }]])
    expect((state.reports[0][1] as Error).message).toBe(`${tool} cost not added`)
  })

  it.each(COURSE_TOOLS)('says so, once, and does not throw when the add fails (%s)', async (tool) => {
    expect(await costAdded(tool, 1200, async () => { throw new Error('db down: secret-host') })).toBe(false)
    expect(logged()).toEqual([[`${tool}: a paid request was not added to its record`, 'the add failed']])
    expect(state.reports).toEqual([[`${tool} cost not added`, expect.any(Error), { area: 'admin', code: 'add-failed' }]])
    // What the database said is never passed on.
    expect(JSON.stringify(state.reports) + String((state.reports[0][1] as Error).message)).not.toContain('secret-host')
  })
})

describe('the one money piece is the only one', () => {
  it('is used by the design, the lessons and the assessments, and none keeps a copy', async () => {
    const { readFileSync } = await import('node:fs')
    const planner = readFileSync('lib/course-planner/http.ts', 'utf8')
    expect(planner).toContain("import { costAdded } from '@/lib/course-money'")
    expect(planner).toContain("const paidFor = (job: Job, micros: number): Promise<boolean> => costAdded('course planner', micros, () => call('job_cost_add', { p_job: job.id, p_micros: micros }, 'add a cost'))")
    // B3b: a lesson's and an assessment item's making are paid for through the ONE shared store, each under its own name.
    const store = readFileSync('lib/course-making.ts', 'utf8')
    expect(store).toContain("return costAdded(tool, micros, () => call('job_cost_add', { p_job: job.id, p_micros: micros }, 'add a cost'))")
    for (const [file, tool] of [['lib/course-lessons/http.ts', 'course lessons'], ['lib/course-assessments/http.ts', 'course assessments']] as const) {
      const text = readFileSync(file, 'utf8')
      expect(text).toContain(`const store = makingStore('${tool}', {`)
      expect((text.match(/await store\.paidFor\(job, costMicros\(/g) ?? []).length).toBe(2)
      expect(text).not.toMatch(/costAdded|job_cost_add/)
    }
    for (const text of [planner, store, readFileSync('lib/course-lessons/http.ts', 'utf8'), readFileSync('lib/course-assessments/http.ts', 'utf8')]) {
      expect(text).not.toContain('cost not added')
      expect(text).not.toContain('was not added to its record')
    }
  })
})
