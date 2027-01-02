import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Shared server code reports an unexpected problem once, with a fixed label
// and area, after its own log line, and keeps its answer unchanged. Expected
// outcomes (a last good value served, a refused job, part of a run failing)
// stay log lines only. Real supabase-js clients come from the factory and only
// the network is fake; the reporting helper is replaced by a recorder.

const state = vi.hoisted(() => ({
  reports: [] as unknown[][],
  order: [] as string[],
  clientFails: null as Error | null,
  resend: 'ok' as 'ok' | 'refused' | 'throws',
  emails: [] as unknown[],
}))

vi.mock('@/lib/report-error', () => ({
  reportServerError: (...args: unknown[]) => {
    state.reports.push(args)
    state.order.push(`report ${String(args[0])}`)
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))
vi.mock('@/lib/supabase-server', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/supabase-server')>()
  return {
    ...original,
    getServerSupabase: (...args: Parameters<typeof original.getServerSupabase>) => {
      if (state.clientFails) throw state.clientFails
      return original.getServerSupabase(...args)
    },
  }
})
vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: unknown) => {
        if (state.resend === 'throws') throw new Error('mail service unreachable')
        state.emails.push(message)
        if (state.resend === 'refused') return { data: null, error: { name: 'validation_error', message: 'mail refused' } }
        return { data: { id: 'email' }, error: null }
      },
    }
  },
}))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>) => (...args: unknown[]) => fn(...args),
  unstable_noStore: () => {},
  revalidateTag: () => {},
  revalidatePath: () => {},
}))

import { LAST_GOOD_VALUE_LOG, resetCacheGuard } from '@/lib/cache-guard'
import * as db from '@/lib/db'
import * as jobs from '@/lib/jobs'
import { maybeSendProviderAlert } from '@/lib/provider-alerts'
import * as providers from '@/lib/providers'
import { touchLastSeen } from '@/lib/saved-jobs-store'
import { validate } from '@/lib/ingestion/validate'
import { makeProvider } from '@/lib/test-helpers/provider-fixture'

const DB_URL = 'https://example.supabase.co'
const NOW = Date.parse('2026-11-07T12:00:00.000Z')
const JOB_ID = '0f8fad5b-d9cb-469f-a165-70867728950e'
const VISITOR = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const SEED_TITLE = 'Seedtitle Payroll Accountant'
const SEED_SEARCH = 'seed-search-k2'

type Row = Record<string, unknown>
type Call = { method: string; table: string }
const net = {
  rows: {} as Record<string, Row[]>,
  fail: null as ((call: Call) => boolean) | null,
  fullPages: false,
  requests: [] as string[],
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

let nextId = 0
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  const method = (init?.method ?? 'GET').toUpperCase()
  const table = url.pathname.replace('/rest/v1/', '')
  net.requests.push(`${method} ${table}`)
  if (net.fail?.({ method, table })) {
    if (method === 'HEAD') return new Response(null, { status: 500 })
    return json({ message: 'database detail', code: 'XX000', details: null, hint: null }, 500)
  }
  if (table.startsWith('rpc/')) return json([{ country: 'United Kingdom', job_count: 4 }])
  const headers = new Headers(init?.headers)
  const prefer = headers.get('prefer') ?? ''
  const single = (headers.get('accept') ?? '').includes('vnd.pgrst.object')
  const rows = net.rows[table] ?? []
  const eq: [string, string][] = []
  url.searchParams.forEach((value, key) => {
    if (value.startsWith('eq.')) eq.push([key, value.slice(3)])
  })
  const found = rows.filter((row) => eq.every(([key, value]) => String(row[key]) === value))
  if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `0-0/${found.length}` } })
  if (method === 'GET') {
    if (net.fullPages && table === 'jobs') {
      return json(Array.from({ length: 1000 }, () => ({ id: `id-${String(nextId++).padStart(8, '0')}`, slug: 's', status: 'active', expires_at: null, closed_at: null, published_at: null, created_at: '2026-11-01T00:00:00Z' })))
    }
    if (!single) return json(found, 200, prefer.includes('count=') ? { 'content-range': `0-0/${found.length}` } : {})
    if (found.length === 1) return json(found[0])
    return json({ message: 'no single row', code: 'PGRST116', details: null, hint: null }, 406)
  }
  if (method === 'PATCH') return prefer.includes('return=representation') ? json(found) : new Response(null, { status: 204 })
  if (method === 'POST') return new Response(null, { status: 201 })
  throw new Error(`unexpected ${method} to ${table}`)
}

const failOn = (method: string, table: string) => (call: Call) => call.method === method && call.table === table

function recorded(...args: unknown[]) {
  state.order.push(`console ${String(args[0])}`)
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  for (const level of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, level).mockImplementation(recorded)
  state.reports.length = 0
  state.order.length = 0
  state.emails.length = 0
  state.clientFails = null
  state.resend = 'ok'
  net.rows = {}
  net.fail = null
  net.fullPages = false
  net.requests = []
  resetCacheGuard()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const labels = () => state.reports.map((args) => args[0])

// Every report: a fixed label, the area only, and the log line first.
function expectReports(expected: [label: string, area: string, log: string][]) {
  expect(state.reports.map(([label, , extra]) => [label, extra])).toStrictEqual(expected.map(([label, area]) => [label, { area }]))
  for (const [label, , log] of expected) {
    const at = state.order.indexOf(`report ${label}`)
    expect(state.order.indexOf(`console ${log}`)).toBeGreaterThanOrEqual(0)
    expect(state.order.indexOf(`console ${log}`)).toBeLessThan(at)
  }
}

describe('page counts', () => {
  const counts: [string, () => Promise<unknown>, string, string, unknown][] = [
    ['getQuestionSetCount', () => db.getQuestionSetCount(), 'question_sets', 'question set count read failed', 0],
    ['getPublishedQuestionCount', () => db.getPublishedQuestionCount(), 'questions', 'question count read failed', 0],
    ['getPublishedArticleCount', () => db.getPublishedArticleCount('ab'), 'articles', 'article count read failed', 0],
    ['getBrowsableJobsCount', () => jobs.getBrowsableJobsCount('ab'), 'jobs', 'job count read failed', 0],
    ['getCachedActiveJobCountries', () => jobs.getCachedActiveJobCountries('ab'), 'site_counts', 'job countries cached read failed', []],
  ]

  it.each(counts)('%s reports an unexpected problem with its label and keeps its fallback', async (name, run, table, label, fallback) => {
    net.fail = (call) => call.table === table
    expect(await run()).toStrictEqual(fallback)
    // The jobs total and the country menu log their own fixed lines.
    const fixedLogs: Record<string, string> = {
      getBrowsableJobsCount: jobs.JOBS_TOTAL_LOG.estimateFailed,
      getCachedActiveJobCountries: jobs.COUNTRY_LIST_LOG.failed,
    }
    const log = fixedLogs[name] ?? `${name} error:`
    expectReports([[label, 'public', log]])
    expect(state.reports[0][1]).toBeInstanceOf(Error)
  })

  it.each(counts)('%s makes no report when the read works', async (_name, run) => {
    await run()
    expect(state.reports).toStrictEqual([])
  })

  it('getCategoryCounts reports each failed category read with one label and keeps 0 for it', async () => {
    net.fail = failOn('HEAD', 'articles')
    const result = await db.getCategoryCounts()
    expect(Object.values(result)).toStrictEqual(Array(10).fill(0))
    expect(new Set(labels())).toStrictEqual(new Set(['article category count read failed']))
    expect(state.reports).toHaveLength(10)
    for (const args of state.reports) expect(args[2]).toStrictEqual({ area: 'public' })
  })

  it('getCategoryCounts makes no report when the reads work', async () => {
    await db.getCategoryCounts()
    expect(state.reports).toStrictEqual([])
  })

  // S-1b: a new exam body's count (its card waits for a published note).
  it('getExamBodyCounts reports each failed read with one label and keeps 0 for it', async () => {
    net.fail = failOn('HEAD', 'articles')
    expect(await db.getExamBodyCounts(['cipfa', 'acfe'])).toStrictEqual({ cipfa: 0, acfe: 0 })
    expect(new Set(labels())).toStrictEqual(new Set(['article exam body count read failed']))
    expect(state.reports).toHaveLength(2)
    for (const args of state.reports) expect(args[2]).toStrictEqual({ area: 'public' })
  })

  it('getExamBodyCounts makes no report when the reads work', async () => {
    await db.getExamBodyCounts(['cipfa'])
    expect(state.reports).toStrictEqual([])
  })
})

describe('cached reads', () => {
  it('makes no report while a last good value is served', async () => {
    net.rows.question_sets = [{ id: 1, status: 'published' }, { id: 2, status: 'published' }]
    expect(await db.getQuestionSetCount()).toBe(2)
    vi.setSystemTime(NOW + 31_000)
    net.fail = (call) => call.table === 'question_sets'
    expect(await db.getQuestionSetCount()).toBe(2)
    expect(state.order).toContain(`console ${LAST_GOOD_VALUE_LOG} (getQuestionSetCount)`)
    expect(state.reports).toStrictEqual([])
  })

  it('reports from the reader when there is no last good value to serve', async () => {
    net.fail = (call) => call.table === 'question_sets'
    expect(await db.getQuestionSetCount()).toBe(0)
    // Within the pause after a failure the saved problem comes back at once.
    expect(await db.getQuestionSetCount()).toBe(0)
    expect(labels()).toStrictEqual(['question set count read failed', 'question set count read failed'])
  })

  it('reports from the reader once the last good value is too old', async () => {
    net.rows.question_sets = [{ id: 1, status: 'published' }]
    expect(await db.getQuestionSetCount()).toBe(1)
    vi.setSystemTime(NOW + 25 * 60 * 60 * 1000)
    net.fail = (call) => call.table === 'question_sets'
    expect(await db.getQuestionSetCount()).toBe(0)
    expect(labels()).toStrictEqual(['question set count read failed'])
  })
})

describe('similar jobs', () => {
  beforeEach(() => {
    vi.stubEnv('SIMILAR_JOBS_ENABLED', 'true')
  })

  const params = { excludeId: JOB_ID, platform: 'ab', title: SEED_TITLE, locationCountry: 'United Kingdom' }

  const savedList = () => {
    net.rows.job_similar = [{ job_id: JOB_ID, platform: 'ab', similar_ids: ['seed-similar-1'] }]
    net.rows.jobs = [{ id: 'seed-similar-1', status: 'active', title: SEED_TITLE }]
  }

  it.each(['job_similar', 'jobs'])('reports a %s read it cannot make once, with its label and a fixed problem', async (table) => {
    savedList()
    net.fail = (call) => call.table === table
    expect(await jobs.getSimilarJobs(params)).toStrictEqual([])
    expectReports([['similar jobs saved list read failed', 'public', 'getSimilarJobs (saved list) error:']])
    for (const args of state.reports) {
      expect(args[1]).toStrictEqual(new Error('similar jobs query failed'))
      expect(JSON.stringify(args)).not.toMatch(/seedtitle|payroll/i)
    }
  })

  it('a title it cannot split makes no report: the saved list does not read the title', async () => {
    expect(await jobs.getSimilarJobs({ ...params, title: null as never })).toStrictEqual([])
    expect(state.reports).toStrictEqual([])
  })

  it('makes no report when the reads work', async () => {
    savedList()
    expect((await jobs.getSimilarJobs(params)).map((job) => job.id)).toStrictEqual(['seed-similar-1'])
    expect(state.reports).toStrictEqual([])
  })
})

describe('admin job list', () => {
  it('reports the list and count reads with fixed problems and keeps the empty answer', async () => {
    net.fail = (call) => call.table === 'jobs'
    expect(await jobs.getAdminJobs({ search: SEED_SEARCH })).toStrictEqual({ jobs: [], total: 0, failed: true })
    expectReports([
      ['admin job list read failed', 'admin', 'getAdminJobs list error:'],
      ['admin job count read failed', 'admin', 'getAdminJobs count error:'],
    ])
    expect(state.reports[0][1]).toStrictEqual(new Error('admin job list read failed'))
    expect(state.reports[1][1]).toStrictEqual(new Error('admin job count read failed'))
    expect(JSON.stringify(state.reports)).not.toContain(SEED_SEARCH)
  })

  it('makes no report when the reads work', async () => {
    await jobs.getAdminJobs({ search: SEED_SEARCH })
    expect(state.reports).toStrictEqual([])
  })
})

describe('sitemaps', () => {
  it('reports a jobs read that fails and keeps its failed result', async () => {
    net.fail = (call) => call.table === 'jobs'
    expect(await jobs.getJobSitemapEntries('et')).toStrictEqual({ ok: false })
    expectReports([['sitemap jobs read failed', 'public', 'getJobSitemapEntries error:']])
  })

  it('reports a job chunk read that fails and keeps its failed result', async () => {
    net.fail = (call) => call.table === 'jobs'
    expect(await jobs.getJobSitemapChunk('ab', 0)).toStrictEqual({ ok: false })
    expectReports([['sitemap job chunk read failed', 'public', 'getJobSitemapChunk(bucket=0) error:']])
  })

  it('reports the page limit with a fixed problem', async () => {
    net.fullPages = true
    const entries = await jobs.getJobSitemapEntries('et')
    expect(entries.ok && entries.entries).toHaveLength(100_000)
    expect(await jobs.getJobSitemapChunk('ab', 0)).toMatchObject({ ok: true })
    expect(labels()).toStrictEqual(['sitemap jobs page limit reached', 'sitemap job chunk page limit reached'])
    expect(state.reports[0][1]).toStrictEqual(new Error('sitemap jobs page limit reached'))
    expect(state.reports[1][1]).toStrictEqual(new Error('sitemap job chunk page limit reached'))
  }, 30_000)

  it('makes no report for a short list', async () => {
    net.rows.jobs = [{ id: JOB_ID, slug: 'a', status: 'active', expires_at: null, closed_at: null, published_at: null, created_at: '2026-11-01T00:00:00Z' }]
    const entries = await jobs.getJobSitemapEntries('et')
    expect(entries.ok && entries.entries).toHaveLength(1)
    expect(await jobs.getJobSitemapChunk('ab', 0)).toMatchObject({ ok: true })
    expect(state.reports).toStrictEqual([])
  })

  it.each(['articles', 'question_sets', 'courses'])('reports a pages sitemap %s read that fails and keeps its failed result', async (table) => {
    net.fail = (call) => call.table === table
    expect(await db.getPagesSitemapContent()).toStrictEqual({ ok: false })
    expectReports([['sitemap pages read failed', 'public', 'getPagesSitemapContent error:']])
    expect(state.reports[0][1]).toBeInstanceOf(Error)
    expect((state.reports[0][1] as { code?: string }).code).toBe('XX000')
  })

  it('reports a pages sitemap failure once when both reads fail', async () => {
    net.fail = (call) => call.table === 'articles' || call.table === 'question_sets'
    expect(await db.getPagesSitemapContent()).toStrictEqual({ ok: false })
    expect(labels()).toStrictEqual(['sitemap pages read failed'])
  })

  it('makes no report for the pages sitemap when the reads work', async () => {
    net.rows.articles = [{ slug: 'a', updated_at: null, category: null, canonical_owner: null, show_on_sites: ['ab'], status: 'published', platform: 'ab' }]
    expect(await db.getPagesSitemapContent()).toMatchObject({ ok: true, questionSets: [] })
    expect(state.reports).toStrictEqual([])
  })
})

describe('job counters', () => {
  it.each([
    ['incrementJobClicks', () => jobs.incrementJobClicks(JOB_ID), 'job click count failed'],
    ['incrementJobImpressions', () => jobs.incrementJobImpressions(JOB_ID), 'job impression count failed'],
  ])('%s reports an unexpected problem and still never throws', async (name, run, label) => {
    const problem = new Error('client could not be created')
    state.clientFails = problem
    await expect(run()).resolves.toBeUndefined()
    expectReports([[label, 'public', `${name} failed (non-fatal):`]])
    expect(state.reports[0][1]).toBe(problem)
  })

  it.each([
    ['incrementJobClicks', () => jobs.incrementJobClicks(JOB_ID)],
    ['incrementJobImpressions', () => jobs.incrementJobImpressions(JOB_ID)],
  ])('%s makes no report when the job is counted', async (_name, run) => {
    net.rows.jobs = [{ id: JOB_ID, impression_count: 1, click_count: 0 }]
    await run()
    expect(state.reports).toStrictEqual([])
  })
})

describe('import run helpers', () => {
  const metrics = { relevanceRate: 50, avgDescriptionLength: 100, fieldCoverage: {}, status: 'good' as const }

  it.each([
    ['updateProviderDataQuality', () => providers.updateProviderDataQuality('provider-1', metrics), failOn('PATCH', 'job_providers'), 'job import quality save failed', '[updateProviderDataQuality] failed:'],
    ['updateProviderKeywordCursor', () => providers.updateProviderKeywordCursor('provider-1', 3), failOn('PATCH', 'job_providers'), 'job import keyword cursor save failed', '[updateProviderKeywordCursor] failed:'],
    ['incrementProviderJobsToday (read)', () => providers.incrementProviderJobsToday('provider-1', 2), failOn('GET', 'job_providers'), 'job import counter read failed', '[incrementProviderJobsToday] failed to fetch provider:'],
    ['incrementProviderJobsToday (save)', () => providers.incrementProviderJobsToday('provider-1', 2), failOn('PATCH', 'job_providers'), 'job import counter save failed', '[incrementProviderJobsToday] failed to update counters:'],
  ])('%s reports an unexpected problem with its label', async (_name, run, fail, label, log) => {
    net.rows.job_providers = [{ id: 'provider-1', jobs_today: 1, total_jobs_ingested: 1, jobs_last_run: 1 }]
    net.fail = fail
    await expect(run()).resolves.toBeUndefined()
    expectReports([[label, 'ingest', log]])
  })

  it('reapStaleRuns reports an unexpected problem and keeps its 0 answer', async () => {
    net.fail = failOn('PATCH', 'provider_runs')
    expect(await providers.reapStaleRuns(10)).toStrictEqual({ count: 0, providerIds: [] })
    expectReports([['job import stale run update failed', 'ingest', '[reapStaleRuns] failed:']])
  })

  it('makes no report when the writes work', async () => {
    net.rows.job_providers = [{ id: 'provider-1', jobs_today: 1, total_jobs_ingested: 1, jobs_last_run: 1 }]
    await providers.updateProviderDataQuality('provider-1', metrics)
    await providers.updateProviderKeywordCursor('provider-1', 3)
    await providers.incrementProviderJobsToday('provider-1', 2)
    await providers.reapStaleRuns(10)
    expect(state.reports).toStrictEqual([])
  })

  const failing = makeProvider({ id: 'provider-1', last_alert_state: 'ok', status: 'active' })

  it('reports an alert email the mail service refuses', async () => {
    state.resend = 'refused'
    await maybeSendProviderAlert(failing, 'failing', 3)
    expectReports([['job import alert email refused', 'ingest', '[maybeSendProviderAlert] Resend error:']])
  })

  it('reports an alert email that cannot be sent', async () => {
    state.resend = 'throws'
    await maybeSendProviderAlert(failing, 'failing', 3)
    expectReports([['job import alert email failed', 'ingest', '[maybeSendProviderAlert] send threw:']])
  })

  it('reports an alert state that cannot be saved', async () => {
    net.fail = failOn('PATCH', 'job_providers')
    await maybeSendProviderAlert(failing, 'failing', 3)
    expectReports([['job import alert state save failed', 'ingest', '[maybeSendProviderAlert] failed to write last_alert_state:']])
  })

  it('makes no report when the alert is sent and saved', async () => {
    await maybeSendProviderAlert(failing, 'failing', 3)
    expect(state.emails).toHaveLength(1)
    expect(state.reports).toStrictEqual([])
  })

  it('makes no report for a job refused for its data', () => {
    const job = {
      slug: 'refused-job',
      source: 'not-a-source',
      title: 'Management Accountant',
      company_name: 'Example',
      application_url: 'https://example.com/apply',
      description: 'Prepare monthly management accounts and reports.',
      quality_flags: [],
      seniority_level: null,
    }
    const result = validate([job as never], false)
    expect(result.rejected).toHaveLength(1)
    expect(state.order.some((line) => line.startsWith('console [validate] rejecting job'))).toBe(true)
    expect(state.reports).toStrictEqual([])
  })
})

describe('saved jobs last seen', () => {
  it('reports a save that fails with a fixed problem and no visitor', async () => {
    net.fail = failOn('PATCH', 'saved_jobs')
    await expect(touchLastSeen(VISITOR, 'ab', 3_600_000)).resolves.toBeUndefined()
    expectReports([['saved jobs last seen save failed', 'public', 'touchLastSeen: update failed (non-fatal):']])
    expect(state.reports[0][1]).toStrictEqual(new Error('saved jobs last seen save failed'))
    expect(JSON.stringify(state.reports)).not.toContain(VISITOR)
  })

  it('reports a save that throws with a fixed problem', async () => {
    state.clientFails = new Error(`client problem ${VISITOR}`)
    await expect(touchLastSeen(VISITOR, 'ab', 3_600_000)).resolves.toBeUndefined()
    expectReports([['saved jobs last seen save threw', 'public', 'touchLastSeen: unexpected error (non-fatal):']])
    expect(JSON.stringify(state.reports)).not.toContain(VISITOR)
  })

  it('makes no report when the save works', async () => {
    await touchLastSeen(VISITOR, 'ab', 3_600_000)
    expect(state.reports).toStrictEqual([])
  })
})

// ── Every log line in server pages and shared code, by function ─────────────

const ROOT = process.cwd()

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) return entry === 'node_modules' ? [] : sourceFiles(path)
    return /\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : []
  })
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
}

function isBrowserFile(file: ts.SourceFile): boolean {
  const first = file.statements[0]
  return !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'use client'
}

function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node)
  ts.forEachChild(node, (child) => walk(child, visit))
}

function owner(node: ts.Node): { name: string; node: ts.Node } {
  for (let at = node.parent; at; at = at.parent) {
    if ((ts.isFunctionDeclaration(at) || ts.isMethodDeclaration(at)) && at.name) return { name: at.name.getText(), node: at }
    if (ts.isVariableDeclaration(at) && ts.isIdentifier(at.name)) return { name: at.name.text, node: at }
  }
  return { name: '(top level)', node: node.getSourceFile() }
}

const isConsoleFailure = (node: ts.Node) =>
  ts.isCallExpression(node) &&
  ts.isPropertyAccessExpression(node.expression) &&
  node.expression.expression.getText() === 'console' &&
  ['error', 'warn'].includes(node.expression.name.text)

const isReport = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'reportServerError'

// file:function → the exact report calls in that function.
function logSites(files: string[]): Record<string, string[]> {
  const sites: Record<string, string[]> = {}
  for (const path of files) {
    const file = parse(path)
    if (isBrowserFile(file)) continue
    walk(file, (node) => {
      if (!isConsoleFailure(node)) return
      const { name, node: body } = owner(node)
      const key = `${path}:${name}`
      if (key in sites) return
      const calls: string[] = []
      walk(body, (inner) => {
        if (isReport(inner)) calls.push(inner.getText().replace(/\s+/g, ' '))
      })
      sites[key] = calls
    })
  }
  return sites
}

// Shared helpers that report through their own label.
const REPORTERS = ['lib/db-check.ts', 'lib/email-check.ts', 'lib/turnstile-verify.ts', 'lib/report-error.ts', 'lib/sentry-privacy.ts', 'lib/sentry-browser-privacy.ts', 'lib/scrub-rules.ts']

const REPORTING: Record<string, string[]> = {
  'lib/article-cache.ts:refreshArticleCaches': ["reportServerError('admin article cache refresh failed', error, { area: 'admin' })"],
  'lib/content-waiting.ts:orNull': ["reportServerError('admin content waiting not read', error, { area: 'admin' })"],
  'lib/course-files-public.ts:told': ["reportServerError('course file record not read', error, { area: 'public' })"],
  'lib/course-files.ts:add': ["reportServerError('admin course file write failed', error, { area: 'admin' })"],
  'lib/course-files.ts:remove': ["reportServerError('admin course file delete failed', error, { area: 'admin' })"],
  'lib/course-cache.ts:refreshCourseCaches': ["reportServerError('admin course cache refresh failed', error, { area: 'admin' })"],
  'lib/db.ts:getCategoryCounts': ["reportServerError('article category count read failed', error, { area: 'public' })"],
  'lib/db.ts:getExamBodyCounts': ["reportServerError('article exam body count read failed', error, { area: 'public' })"],
  'lib/db.ts:getQuestionSetCount': ["reportServerError('question set count read failed', error, { area: 'public' })"],
  // E4b-3 (D401): the practice set page's explainer links
  'lib/explainer.ts:getPublicExplainerLinks': ["reportServerError('explainer links read failed', error, { area: 'public' })"],
  'lib/db.ts:getPublishedQuestionCount': ["reportServerError('question count read failed', error, { area: 'public' })"],
  'lib/db.ts:getPublishedArticleCount': ["reportServerError('article count read failed', error, { area: 'public' })"],
  'lib/db.ts:getPagesSitemapContent': ["reportServerError('sitemap pages read failed', error, { area: 'public' })"],
  'lib/jobs.ts:getSimilarJobs': [
    "reportServerError('similar jobs saved list read failed', new Error('similar jobs query failed'), { area: 'public' })",
  ],
  'lib/jobs.ts:getAdminJobs': [
    "reportServerError('admin job list read failed', new Error('admin job list read failed'), { area: 'admin' })",
    "reportServerError('admin job count read failed', new Error('admin job count read failed'), { area: 'admin' })",
  ],
  'lib/note-practice.ts:notePracticeQuiz': ["reportServerError('note practice questions read failed', error, { area: 'public' })"],
  'lib/jobs.ts:defaultListPage': ["reportServerError('direct jobs of the list read failed', error, { area: 'public' })"],
  'lib/jobs.ts:getBrowsableJobsTotal': ["reportServerError('job count read failed', error, { area: 'public' })"],
  // W21: the admin's newsletter tool. Each fault of the list, the mail service or the record is reported once, by its label only.
  'lib/newsletter-send.ts:sendOne': ["reportServerError('admin newsletter send threw', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:sendIssueBatch': [
    "reportServerError('admin newsletter progress not recorded', error, { area: 'admin' })",
    "reportServerError('admin newsletter mark not written', error, { area: 'admin' })",
    "reportServerError('admin newsletter mark not cleared', error, { area: 'admin' })",
    "reportServerError('admin newsletter list not read', error, { area: 'admin' })",
    "reportServerError('admin newsletter row not read again', freshError, { area: 'admin' })",
    "reportServerError('admin newsletter link not made', error, { area: 'admin' })",
    "reportServerError('admin newsletter hour not counted', counted.error, { area: 'admin' })",
  ],
  'lib/newsletter-returns.ts:readReturns': [
    "reportServerError('admin newsletter returns not answered', error, { area: 'admin' })",
    "reportServerError('admin newsletter returns refused', answer.error, { area: 'admin' })",
    "reportServerError('admin newsletter returns row not read', error, { area: 'admin' })",
    "reportServerError('admin newsletter returns yes not read', unread, { area: 'admin' })",
    "reportServerError('admin newsletter returns row not written', unwritten, { area: 'admin' })",
  ],
  'lib/newsletter-send.ts:keep': ["reportServerError('admin newsletter progress not recorded', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:mark': ["reportServerError('admin newsletter mark not written', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:unmark': ["reportServerError('admin newsletter mark not cleared', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:stopIssue': ["reportServerError('admin newsletter stop not kept', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:readIssue': ["reportServerError('admin newsletter issue not read', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:saveIssueDraft': ["reportServerError('admin newsletter draft not kept', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:testIssue': ["reportServerError('admin newsletter test not noted', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:planIssue': ["reportServerError('admin newsletter time not kept', error, { area: 'admin' })"],
  'lib/newsletter-send.ts:startIssue': ["reportServerError('admin newsletter start not kept', error, { area: 'admin' })"],
  'lib/newsletter-signup.ts:startNewsletterSignup': ["reportServerError('newsletter signup: lookup failed', readError, { area: 'public' })"],
  'lib/newsletter-choices.ts:readChoices': ["reportServerError('newsletter choices: not read', error, { area: 'public' })"],
  'lib/newsletter-choices.ts:saveChoices': ["reportServerError('newsletter choices: not saved', error, { area: 'public' })"],
  'lib/newsletter-timetable.ts:runNewsletterTimetable': [
    "reportServerError('newsletter timetable not read', due.error, { area: 'cron' })",
    "reportServerError('newsletter wait not marked', error, { area: 'cron' })",
    "reportServerError('newsletter did not begin at its time', new Error('see the newsletter screen'), { area: 'cron', code: late || given ? 'late' : begun?.kind })",
    "reportServerError('newsletter time not taken off', error, { area: 'cron' })",
    "reportServerError('newsletter timetable not read', open.error, { area: 'cron' })",
    "reportServerError('newsletter wait not marked', error, { area: 'cron' })",
    "reportServerError('newsletter send waits for a person', new Error('see the newsletter screen'), { area: 'cron', code: step.why })",
  ],
  'lib/after-answer.ts:safely': ["reportServerError('work after the answer failed', error, { area: 'public', code: what })"],
  'lib/newsletter-welcome.ts:sendWelcome': ["reportServerError('newsletter welcome not sent', error, { area: 'public' })"],
  'lib/newsletter-unsubscribe.ts:unsubscribeByToken': ["reportServerError('unsubscribe: save failed', error, { area: 'public' })"],
  'lib/newsletter-unsubscribe.ts:requestUnsubscribeLink': [
    "reportServerError('unsubscribe request: lookup failed', error, { area: 'public' })",
    "reportServerError('unsubscribe request: failed', error, { area: 'public' })",
  ],
  'lib/jobs.ts:getCachedActiveJobCountries': ["reportServerError('job countries cached read failed', error, { area: 'public' })"],
  'lib/jobs.ts:getJobSitemapEntries': [
    "reportServerError('sitemap jobs read failed', error, { area: 'public' })",
    "reportServerError('sitemap jobs page limit reached', new Error('sitemap jobs page limit reached'), { area: 'public' })",
  ],
  'lib/jobs.ts:getJobSitemapChunk': [
    "reportServerError('sitemap job chunk read failed', error, { area: 'public' })",
    "reportServerError('sitemap job chunk page limit reached', new Error('sitemap job chunk page limit reached'), { area: 'public' })",
  ],
  'lib/jobs.ts:incrementJobImpressions': ["reportServerError('job impression count failed', err, { area: 'public' })"],
  'lib/jobs.ts:incrementJobClicks': ["reportServerError('job click count failed', err, { area: 'public' })"],
  'lib/provider-alerts.ts:maybeSendProviderAlert': [
    "reportServerError('job import alert email refused', sendError, { area: 'ingest' })",
    "reportServerError('job import alert email failed', err, { area: 'ingest' })",
    "reportServerError('job import alert state save failed', updateError, { area: 'ingest' })",
  ],
  'lib/ingestion/run-provider-import.ts:importProvider': [
    "reportServerError('job import provider read failed', err, { area: 'ingest' })",
    "reportServerError('job import run failed', err, { area: 'ingest' })",
  ],
  'lib/ingestion/run-provider-import.ts:runProviderImport': ["reportServerError('job import stopped unexpectedly', err, { area: 'ingest' })"],
  'lib/ingestion/deduplicate.ts:deduplicate': ["reportServerError('job import duplicate read failed', err, { area: 'ingest' })"],
  'lib/ingestion/deduplicate.ts:refreshRows': ["reportServerError('job import refresh failed', err, { area: 'ingest' })"],
  'lib/ingestion/deduplicate.ts:reviveOne': ["reportServerError('job import revive failed', err, { area: 'ingest' })"],
  'lib/providers.ts:updateProviderDataQuality': ["reportServerError('job import quality save failed', error, { area: 'ingest' })"],
  'lib/providers.ts:incrementProviderJobsToday': [
    "reportServerError('job import counter read failed', fetchError ?? new Error('job import counter read failed'), { area: 'ingest' })",
    "reportServerError('job import counter save failed', updateError, { area: 'ingest' })",
  ],
  'lib/providers.ts:updateProviderHealth': [
    "reportServerError('job import health read failed', readError, { area: 'ingest' })",
    "reportServerError('job import health save failed', saveError, { area: 'ingest' })",
    "reportServerError('job import health read failed', readError, { area: 'ingest' })",
    "reportServerError('job import health save failed', saveError, { area: 'ingest' })",
  ],
  'lib/providers.ts:reapStaleRuns': ["reportServerError('job import stale run update failed', error, { area: 'ingest' })"],
  'lib/providers.ts:updateProviderKeywordCursor': ["reportServerError('job import keyword cursor save failed', error, { area: 'ingest' })"],
  'lib/question-cache.ts:refreshQuestionCaches': ["reportServerError('admin question cache refresh failed', error, { area: 'admin' })"],
  'lib/question-cache.ts:refreshExplainerCaches': ["reportServerError('admin explainer cache refresh failed', error, { area: 'admin' })"],
  'lib/saved-jobs-store.ts:touchLastSeen': [
    "reportServerError('saved jobs last seen save failed', new Error('saved jobs last seen save failed'), { area: 'public' })",
    "reportServerError('saved jobs last seen save threw', new Error('saved jobs last seen save threw'), { area: 'public' })",
  ],
  // S-1a (D443): the subjects list for the site and the admin "Subjects" screen
  // LE-1 (D566): the report moved with the retry into readSubjectsWithSource (readSubjects reads through it).
  'lib/subjects.ts:readSubjectsWithSource': ["reportServerError('subjects read failed', error, { area: 'public' })"],
  'lib/subjects.ts:refreshSubjectsCache': ["reportServerError('admin subjects cache refresh failed', error, { area: 'admin' })"],
  'lib/subjects-http.ts:handleSubjectsList': [
    "reportServerError('admin subjects read failed', new Error('admin subjects read failed'), { area: 'admin' })",
    "reportServerError('admin topics read failed', error, { area: 'admin' })",
    "reportServerError('admin subjects list failed', error, { area: 'admin' })",
  ],
  // TP-1 (D602-D607): the topic list for the Content Studio's writer.
  'lib/topics.ts:readTopicChoices': ["reportServerError('admin topic choices read failed', error, { area: 'admin' })"],
  'lib/topics.ts:refreshTopicsCache': ["reportServerError('admin topics cache refresh failed', error, { area: 'admin' })"],
  'lib/subjects-http.ts:handleSubjectAdd': [
    "reportServerError('admin subject add write failed', new Error('admin subject add write failed'), { area: 'admin' })",
    "reportServerError('admin subject add failed', error, { area: 'admin' })",
  ],
  'lib/subjects-http.ts:handleSubjectEdit': [
    "reportServerError('admin subject edit write failed', new Error('admin subject edit write failed'), { area: 'admin' })",
    "reportServerError('admin subject edit unexpected row', new Error('admin subject edit unexpected row'), { area: 'admin' })",
    "reportServerError('admin subject edit failed', error, { area: 'admin' })",
  ],
  // SC-1 (D691, D692): the admin "Scholarships" screen.
  'lib/scholarships-http.ts:handleScholarshipsList': [
    "reportServerError('admin scholarships read failed', new Error('admin scholarships read failed'), { area: 'admin' })",
  ],
  'lib/scholarships-http.ts:handleScholarshipAdd': [
    "reportServerError('admin scholarship add failed', new Error('admin scholarship add failed'), { area: 'admin' })",
  ],
  'lib/scholarships-http.ts:handleScholarshipEdit': [
    "reportServerError('admin scholarship read failed', new Error('admin scholarship read failed'), { area: 'admin' })",
    "reportServerError('admin scholarship edit failed', new Error('admin scholarship edit failed'), { area: 'admin' })",
  ],
  // SC-5c (D746): deleting an archived listing for good.
  'lib/scholarships-http.ts:handleScholarshipDelete': [
    "reportServerError('admin scholarship delete read failed', new Error('admin scholarship delete read failed'), { area: 'admin' })",
    "reportServerError('admin scholarship delete failed', new Error('admin scholarship delete failed'), { area: 'admin' })",
  ],
  // SC-3 (D709): the public scholarships reader and its cache refresh after an admin save.
  'lib/scholarships-public.ts:readPublishedScholarships': ["reportServerError('scholarships read failed', error, { area: 'public' })"],
  'lib/scholarships-public.ts:refreshScholarshipsCache': ["reportServerError('admin scholarships cache refresh failed', error, { area: 'admin' })"],
  // MM1: a cost that could not be added to its record is reported (it was a log line only in M64). B3b: ONE piece for the design, the lessons and the assessments.
  'lib/course-money.ts:costAdded': [
    "reportServerError(`${tool} cost not added`, new Error(`${tool} cost not added`), { area: 'admin', code: 'no-record' })",
    "reportServerError(`${tool} cost not added`, new Error(`${tool} cost not added`), { area: 'admin', code: 'add-failed' })",
  ],
  // B5: where a lesson of a course stands, for the site search.
  'lib/search-lessons.ts:found': ["reportServerError('search lesson lookup failed', error, { area: 'public' })"],
  'lib/search-lessons.ts:findLessons': ["reportServerError('search lesson lookup failed', error, { area: 'public' })", "reportServerError('search lessons timed out', new Error('lessons not found in time'), { area: 'public' })"],
  // D1b, D1c: the News pages' one reader, whose three reads tell a failure in one place.
  'lib/news-public.ts:told': ["reportServerError('news read failed', error, { area: 'public' })"],
  // D1c: the News desk's request catch and its cache refresh.
  'lib/adviser-desk/desk.ts:deskForTheDoor': ["reportServerError('admin desk act failed', error, { area: 'admin' })"],
  'lib/tell-employer.ts:tellEmployer': ["reportServerError('admin job decision email failed', err, { area: 'admin' })", "reportServerError('admin job decision not noted', err, { area: 'admin' })"],
  'lib/content-studio/shelf.ts:guarded': ["reportServerError('admin studio shelf request failed', error, { area: 'admin' })"],
  'lib/news-desk/http.ts:refreshNews': ["reportServerError('admin news cache refresh failed', error, { area: 'admin' })"],
  'lib/news-desk/http.ts:handleNewsDesk': ["reportServerError('admin news desk request failed', error, { area: 'admin' })"],
  // C4: the podcast: its public reader, its desk.
  'lib/podcast/public.ts:told': ["reportServerError('podcast read failed', error, { area: 'public' })"],
  'lib/podcast/admin.ts:refresh': ["reportServerError('admin podcast cache refresh failed', error, { area: 'admin' })"],
  'lib/podcast/admin.ts:saved': ["reportServerError('admin podcast write failed', error, { area: 'admin' })"],
  // C1: the video of a note or a lesson.
  'lib/media-admin.ts:saved': ["reportServerError('admin media write failed', error, { area: 'admin' })"],
  'lib/media-record.ts:recordVideo': ["reportServerError('admin media record write failed', error, { area: 'admin' })"],
  'lib/media-record.ts:refreshMediaCaches': ["reportServerError('admin media cache refresh failed', error, { area: 'admin' })"],
  'lib/media-public.ts:videoOf': ["reportServerError('video read failed', error, { area: 'public' })"],
  'lib/indexnow.ts:sendIndexNow': [
    "reportServerError('indexnow notice refused', new Error('indexnow notice refused'), { code: `status-${status}` })",
    "reportServerError('indexnow notice failed', new Error('indexnow notice failed'))",
  ],
}

// Log lines that stay log lines, with the reason.
const LOG_ONLY: Record<string, string> = {
  'lib/waiting-reminder.ts:overdueNow': 'the run reports once which kinds were not read, and the letter says so',
  'lib/cache-guard.ts:refresh': 'the last good value is served; without one the problem goes to the reader, which reports',
  'lib/adapters/adzuna.ts:fetch': 'some search words failed and the run goes on; when all fail the run fails and reports',
  'lib/ingestion/validate.ts:validate': 'a job refused for its data',
  'lib/supabase-server.ts:timeLimitedFetch': 'the caller receives the time-limit problem and handles it',
  'lib/coursesNew.ts:getCourseBySlug': 'passed on to the page or route',
  'lib/coursesNew.ts:getLessonData': 'passed on to the page',
  'lib/db.ts:getArticleBySlug': 'passed on to the page',
  'lib/jobs.ts:getExpiringJobs': 'passed on to the expiry run, which reports',
  'lib/jobs.ts:jobsTotalSource': 'an unrecognised setting falls back to the default total source',
  'lib/jobs.ts:getCachedListingJobs': 'relevance order with no search words falls back to the default order',
  'lib/jobs.ts:getPrecountedFilterTotal': 'a missing, stale or unreadable pre-counted row falls back to a live count',
  'lib/providers.ts:logProviderError': 'a failed error log write is logged with its code and the import goes on; it runs once per job, so no report per row',
  'lib/course-lessons/http.ts:lessons': 'a lesson\'s making record could not be started: the admin gets the lessons tool\'s sentence; code only',
  'lib/course-assessments/http.ts:assessments': 'an assessment item\'s making record could not be started: the admin gets the assessments tool\'s sentence; code only',
  'lib/course-quality/http.ts:quality': 'a quality check\'s making record could not be started: the admin gets the quality tool\'s sentence; code only',
  'lib/course-assessments/http.ts:deleteDrafts': 'a course\'s draft assessment sets could not be deleted: the admin gets the assessments tool\'s sentence and nothing is taken away; the rows hold no visitor data; code only',
  'lib/course-planner/http.ts:call': 'a refusal of one of the course system\'s database functions: the admin gets the planner\'s sentence for the code; logged with its code only',
  'lib/course-planner/http.ts:claimedStep': 'best-effort closing of the making\'s job record AFTER the design is saved: the design stands either way; a fixed label only',
  'lib/course-planner/http.ts:release': 'best-effort giving back of a step\'s claim after the step ended in an error: the error itself is answered and reported by its own path; a fixed label and a code only',
  'lib/course-planner/http.ts:changedOne': 'the making\'s job record could not be claimed, kept or cancelled: the admin gets the planner\'s sentence and the step is not kept; the table holds no visitor data; code only',
  'lib/course-planner/http.ts:handleDesign': 'the making\'s job record could not be started: the admin gets the planner\'s sentence; code only',
  'lib/course-planner/http.ts:handleResearch': 'best-effort note of what a source search cost, after the proposals are made: the proposals are answered either way; code only',
  'lib/course-build.ts:addNotes': 'the admin is told nothing was changed; logged with its code only',
  'lib/course-build.ts:again': 'the admin is told that it is not known whether the notes were added; logged with its code only',
  'lib/course-build.ts:complete': 'the admin is told that it is not known whether the notes were added; logged with its code only',
  'lib/course-build.ts:undo': 'the admin is told whether what was made was taken away again; logged with its code only',
  'lib/course-guards.ts:clearCourseSystemRows': 'best-effort removal of the course system\'s rows that named a deleted item; the tables hold no visitor data; code only',
  'lib/recycle-bin.ts:dropBinCopy': 'best-effort removal of a copy kept for a delete the database then refused; it expires by itself otherwise; code only',
  'lib/recycle-bin.ts:moveToBin': 'the caller deletes nothing and tells the admin; logged with its code only',
  'lib/recycle-bin.ts:purgeExpired': 'best-effort clean-up of expired copies; the next bin write or list tries again; code only',
  'lib/recycle-bin.ts:restoreFromBin': 'the admin gets a plain sentence for the code; logged with its code only',
  'lib/question-article-link.ts:makeDraft': 'the admin is told the set may be incomplete and live; logged with its code only',
  'lib/question-article-link.ts:replaceArticleLink':'the admin is told the link stayed; logged with its code only',
  'lib/question-article-link.ts:setArticleLink':'the admin is told the link was not saved; logged with its code only',
  'lib/personal-data.ts:findPerson': 'the admin is told nothing was shown; table and code only, never the address (a database message can echo it)',
  'lib/personal-data.ts:erasePerson': 'the admin gets the honest partial answer; table and code only, never the address',
  'lib/subjects-http.ts:countNotes': 'the Subjects screen shows no count for that subject (never a false 0); logged with its code only',
  // TP-1 (D602-D607): the admin topics and papers.
  'lib/papers.ts:papersOfQualification': 'the qualification home shows its pathway stages without paper links (as before TP-3); logged with no detail',
  'lib/topics-http.ts:readTopicsAndPapers': 'throws; the subjects list reports it (admin topics read failed) and still answers, without topics',
  'lib/topics-http.ts:topicLists': 'the topic counts show nothing (never a false 0); logged with its code only',
  'lib/topics-http.ts:untaggedCount': 'the not-yet-tagged line is not shown (never a false 0); logged with its code only',
  'lib/topics-http.ts:isSubjectOfKind': 'the save stops and the admin is told nothing was changed; logged with its code only',
  'lib/topics-http.ts:topicsExist': 'the save stops and the admin is told nothing was changed; logged with its code only',
  'lib/topics-http.ts:failed': 'the admin is told nothing was changed; each failed write also reports where it happens',
  'lib/data-retention.ts:logRule': 'one line per clean-up rule: rule, mode, counts and an error code only; the cron answer carries the same',
  'lib/indexnow.ts:queueIndexNow': 'the notice was not queued; nothing on the site depends on it',
}

describe('log lines in server pages and shared code', () => {
  const libFiles = sourceFiles(join(ROOT, 'lib')).map((file) => relative(ROOT, file)).filter((file) => !REPORTERS.includes(file))
  const pageFiles = sourceFiles(join(ROOT, 'app')).map((file) => relative(ROOT, file)).filter((file) => !file.startsWith('app/api/'))

  it('finds log lines and the reports next to them', () => {
    expect(logSites(['lib/db.ts'])['lib/db.ts:getQuestionSetCount']).toStrictEqual(REPORTING['lib/db.ts:getQuestionSetCount'])
  })

  it('every log line in shared server code is listed as reporting or as a log line only', () => {
    expect(Object.keys(logSites(libFiles)).sort()).toStrictEqual([...Object.keys(REPORTING), ...Object.keys(LOG_ONLY)].sort())
  })

  it('each reporting function reports with its fixed labels, problems and area', () => {
    const sites = logSites(libFiles)
    for (const [key, calls] of Object.entries(REPORTING)) expect([key, sites[key]]).toStrictEqual([key, calls])
  })

  it('log-only functions make no report', () => {
    const sites = logSites(libFiles)
    for (const key of Object.keys(LOG_ONLY)) expect([key, sites[key]]).toStrictEqual([key, []])
  })

  it('server pages and layouts have no log lines of their own', () => {
    expect(logSites(pageFiles)).toStrictEqual({})
  })
})

// ── Browser files never load the reporting helper ───────────────────────────

const SERVER_ONLY = ['lib/report-error.ts', 'lib/sentry-privacy.ts', 'lib/middleware-logic.ts']

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(ROOT, spec.slice(2)) : spec.startsWith('.') ? join(ROOT, dirname(from), spec) : null
  if (!base) return null
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
    try {
      if (statSync(candidate).isFile()) return relative(ROOT, candidate)
    } catch {
      // not this one
    }
  }
  return null
}

// Imports that load code at run time (type-only imports are left out).
function runtimeImports(file: string): string[] {
  const source = parse(file)
  const found: string[] = []
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const clause = statement.importClause
      if (clause?.isTypeOnly) continue
      const named = clause?.namedBindings
      if (clause && !clause.name && named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((element) => element.isTypeOnly)) continue
      const target = resolveImport(file, statement.moduleSpecifier.text)
      if (target) found.push(target)
    }
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) && !statement.isTypeOnly) {
      const target = resolveImport(file, statement.moduleSpecifier.text)
      if (target) found.push(target)
    }
  }
  return found
}

function reachable(file: string): Set<string> {
  const seen = new Set<string>()
  const queue = [file]
  while (queue.length > 0) {
    const next = queue.pop()!
    for (const target of runtimeImports(next)) {
      if (!seen.has(target)) {
        seen.add(target)
        queue.push(target)
      }
    }
  }
  return seen
}

describe('browser files', () => {
  const browserFiles = ['app', 'components', 'lib']
    .flatMap((folder) => sourceFiles(join(ROOT, folder)))
    .map((file) => relative(ROOT, file))
    .filter((file) => isBrowserFile(parse(file)))

  it('finds browser files, including the listing manage screen', () => {
    expect(browserFiles).toContain('app/jobs/manage-listing/ManageListingClient.tsx')
    expect(reachable('lib/db.ts').has('lib/report-error.ts')).toBe(true)
  })

  it('no browser file loads server-only code, directly or through another file', () => {
    const loading = browserFiles.filter((file) => SERVER_ONLY.some((server) => reachable(file).has(server)))
    expect(loading).toStrictEqual([])
  }, 30_000)
})
