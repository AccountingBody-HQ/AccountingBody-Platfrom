import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'
import { RECORD_WORDS, REPLY_WORDS } from './admin-records'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'

// The admin routes report an unexpected problem from their final catch block
// with a fixed "admin …" label and area 'admin', next to their own log line,
// and keep every answer unchanged. Real supabase-js clients come from the
// factory and only the network is fake. The reporting helper is replaced by a
// recorder.

const state = vi.hoisted(() => ({
  reports: [] as unknown[][],
  order: [] as string[],
  sentry: [] as unknown[][],
  emails: [] as unknown[],
  ai: [] as unknown[],
  aiFails: null as Error | null,
  emailFails: null as Error | null,
  clientFails: null as Error | null,
  brokenClient: null as Error | null,
  adapterThrows: null as Error | null,
  adapterFetchFails: null as Error | null,
  failing: new Map<string, unknown>(),
}))

vi.mock('@/lib/report-error', () => ({
  reportServerError: (...args: unknown[]) => {
    state.reports.push(args)
    state.order.push(`report ${String(args[0])}`)
  },
}))

vi.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => state.sentry.push(args),
  captureMessage: (...args: unknown[]) => state.sentry.push(args),
}))

vi.mock('@/lib/supabase-server', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/supabase-server')>()
  return {
    ...original,
    getServerSupabase: (...args: Parameters<typeof original.getServerSupabase>) => {
      if (state.clientFails) throw state.clientFails
      const client = original.getServerSupabase(...args)
      if (!state.brokenClient) return client
      const problem = state.brokenClient
      return new Proxy(client, {
        get: (target, key, receiver) =>
          key === 'from'
            ? () => {
                throw problem
              }
            : Reflect.get(target, key, receiver),
      })
    },
  }
})

vi.mock('@/lib/jobs', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/jobs')>()
  return {
    ...original,
    approveJob: (...args: Parameters<typeof original.approveJob>) =>
      state.failing.has('approveJob') ? Promise.reject(state.failing.get('approveJob')) : original.approveJob(...args),
  }
})

vi.mock('@/lib/adapters', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/adapters')>()
  return {
    ...original,
    getAdapter: (key: string) => {
      if (state.adapterThrows) throw state.adapterThrows
      if (state.adapterFetchFails) {
        const problem = state.adapterFetchFails
        return { fetch: () => Promise.reject(problem) }
      }
      return original.getAdapter(key)
    },
  }
})

// Run now starts the import in the same process; this stands in for it.
vi.mock('@/lib/ingestion/run-provider-import', () => ({
  runProviderImport: async () => {
    if (ingest.fails) throw ingest.fails
    return { status: ingest.status, body: ingest.body }
  },
}))

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (request: unknown) => {
        state.ai.push(request)
        if (state.aiFails) throw state.aiFails
        return { content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1, output_tokens: 1 } }
      },
    }
  },
}))

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: unknown) => {
        state.emails.push(message)
        if (state.emailFails) throw state.emailFails
        return { data: { id: 'email' }, error: null, headers: {} }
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

// The folder comes from the app's own default, so its name is not repeated here.
vi.stubEnv('ADMIN_PATH', undefined)
const folder = getAdminPath()
vi.unstubAllEnvs()

type Handler = (req: NextRequest, context?: unknown) => Promise<Response>
type RouteModule = Record<string, Handler>
type Loader = (suffix: string) => Promise<RouteModule>

const loadCurrent: Loader = (suffix) => import(/* @vite-ignore */ join(process.cwd(), 'app', 'api', `${folder}${suffix}`, 'route.ts'))

const DB_URL = 'https://example.supabase.co'
const SITE = 'https://accountingbody.com'
const NOW = Date.parse('2026-11-08T12:00:00.000Z')
const JOB_ID = '0f8fad5b-d9cb-469f-a165-70867728950e'
const COURSE_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const CRON_TEST_VALUE = 'cron-test-value'
const TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const PROBLEM = 'unexpected problem'

type Row = Record<string, unknown>
const db = { tables: {} as Record<string, Row[]>, failing: false }
const ingest = { status: 200, body: { ok: true } as unknown, fails: null as Error | null }

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

function filtersOf(params: URLSearchParams) {
  const eq: [string, string][] = []
  params.forEach((value, key) => {
    if (value.startsWith('eq.')) eq.push([key, value.slice(3)])
  })
  return (row: Row) => eq.every(([key, value]) => String(row[key]) === value)
}

const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin === SITE && url.pathname.startsWith('/api/ingest/')) {
    if (ingest.fails) throw ingest.fails
    return json(ingest.body, ingest.status)
  }
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  if (db.failing) return json({ message: 'database detail', code: 'XX000', details: null, hint: null }, 500)

  const method = (init?.method ?? 'GET').toUpperCase()
  const headers = new Headers(init?.headers)
  const prefer = headers.get('prefer') ?? ''
  const single = (headers.get('accept') ?? '').includes('vnd.pgrst.object')
  const table = url.pathname.replace('/rest/v1/', '')
  if (table.startsWith('rpc/')) return json([])
  const rows = (db.tables[table] ??= [])
  const matches = filtersOf(url.searchParams)
  const answer = (found: Row[], status: number) => {
    if (!single) return json(found, status)
    if (found.length === 1) return json(found[0], status)
    return json({ message: 'no single row', code: 'PGRST116', details: null, hint: null }, 406)
  }

  if (method === 'GET' || method === 'HEAD') return answer(rows.filter(matches), 200)
  const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
  if (method === 'POST') {
    const written = (Array.isArray(body) ? body : [body]).map((row) => ({ id: JOB_ID, ...(row as Row) }))
    rows.push(...written)
    return prefer.includes('return=representation') ? answer(written, 201) : new Response(null, { status: 201 })
  }
  if (method === 'PATCH') {
    const changed = rows.filter(matches)
    for (const row of changed) Object.assign(row, body)
    return prefer.includes('return=representation') ? answer(changed, 200) : new Response(null, { status: 204 })
  }
  if (method === 'DELETE') {
    const removed = rows.filter(matches)
    db.tables[table] = rows.filter((row) => !matches(row))
    return prefer.includes('return=representation') ? answer(removed, 200) : new Response(null, { status: 204 })
  }
  throw new Error(`unexpected ${method} to ${table}`)
}

let session = ''

type Call = { path?: string; method: string; body?: unknown; signedIn?: boolean }

function request({ path = '/api/admin-tool', method, body, signedIn = true }: Call): NextRequest {
  const text = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  return new NextRequest(SITE + path, {
    method,
    body: text,
    headers: {
      ...(text ? { 'content-type': 'application/json' } : {}),
      ...(signedIn ? { cookie: `${ADMIN_SESSION_COOKIE}=${session}` } : {}),
    },
  })
}

// The body cannot be read; reading it throws the given problem.
function unreadable(req: NextRequest, problem: Error): NextRequest {
  Object.defineProperty(req, 'json', { value: async () => { throw problem } })
  Object.defineProperty(req, 'text', { value: async () => { throw problem } })
  return req
}

async function answerOf(response: Response) {
  const text = await response.text()
  const headers: Record<string, string> = {}
  response.headers.forEach((value, key) => {
    if (key !== 'date') headers[key] = value
  })
  return { status: response.status, headers, cookies: response.headers.getSetCookie(), body: text }
}

const provider = {
  id: 'provider-1',
  slug: 'example',
  name: 'Example jobs',
  status: 'active',
  adapter_key: 'generic-rest',
  base_url: 'https://jobs.example/api',
  field_mapping: { title: 'title' },
  enforce_relevance: false,
}

const job = {
  id: JOB_ID,
  title: 'Management Accountant',
  company_name: 'Example Ltd',
  status: 'pending',
  manage_token: 'manage-token-1',
  employer_email: 'hiring@example.com',
  platform: ['ab'],
}

const seedProvider = () => {
  db.tables.job_providers = [{ ...provider }]
}

// One forced final catch: the problem it is reached with, the answer and the
// log line that comes before the report (null when the catch has none).
type Forced = {
  label: string
  log: string | null
  seed?: () => void
  run: (load: Loader, problem: Error) => Promise<Response>
  answer: { status: number; body: unknown }
  // The caught value is the given problem unless the route wraps it.
  wraps?: boolean
}

type Outcome = [string, (load: Loader) => Promise<Response>, number, (() => void)?]

type Route = {
  name: string
  suffix: string
  method: string
  signedOut: (load: Loader) => Promise<Response>
  forced: Forced[]
  outcomes: Outcome[]
}

const call = (suffix: string, method: string, context?: unknown) => async (load: Loader, req: NextRequest) =>
  (await load(suffix))[method](req, context)

const slugParams = { params: Promise.resolve({ slug: 'example' }) }
const promisedSlug = () => ({ params: Promise.resolve({ slug: 'example' }) })

function route(
  name: string,
  suffix: string,
  method: string,
  context: () => unknown,
  forced: Forced[],
  outcomes: [string, Call, number, (() => void)?][],
): Route {
  const send = (load: Loader, req: NextRequest) => call(suffix, method, context())(load, req)
  return {
    name,
    suffix,
    method,
    signedOut: (load) => send(load, request({ method, body: method === 'GET' || method === 'DELETE' ? undefined : {}, signedIn: false })),
    forced: forced.map((item) => item),
    outcomes: outcomes.map(([label, input, status, seed]) => [label, (load) => send(load, request(input)), status, seed]),
  }
}

const bodyProblem = (suffix: string, method: string, context: () => unknown = () => undefined) => (load: Loader, problem: Error) =>
  call(suffix, method, context())(load, unreadable(request({ method, body: {} }), problem))

const error = (message: string) => JSON.stringify({ error: message })

const candidate = { id: JOB_ID, status: 'pending_review', email: 'candidate@example.com', full_name: 'Ada', platform: 'ab', pathway: 'direct', reference_number: null, update_token: null, reviewed_at: null }
const visitor = { id: JOB_ID, status: 'open', email: 'visitor@example.com', name: 'Ada', platform: 'ab' }
const written = { table: 'help_requests', id: JOB_ID, subject: 'Hello', message: 'Thanks', key: 'key-of-this-reply' }

const ROUTES: Route[] = [
  route('record actions', '/actions', 'POST', () => undefined, [
    { label: 'admin record action failed', log: 'admin/actions error:', run: bodyProblem('/actions', 'POST'), answer: { status: 500, body: error(RECORD_WORDS.notSaved) } },
  ], [
    ['missing fields', { method: 'POST', body: {} }, 400],
  ]),
  route('article publish', '/articles/publish', 'POST', () => undefined, [
    { label: 'admin article publish failed', log: null, run: bodyProblem('/articles/publish', 'POST'), answer: { status: 500, body: error('Something went wrong. Nothing was saved. Please try again.') } },
  ], [
    ['missing article', { method: 'POST', body: {} }, 400],
  ]),
  route('social post', '/studio/post-social', 'POST', () => undefined, [
    { label: 'admin social post failed', log: null, run: bodyProblem('/studio/post-social', 'POST'), answer: { status: 500, body: error('Something went wrong. Nothing was saved. Please try again.') } },
  ], [
    ['nothing asked', { method: 'POST', body: {} }, 400],
  ]),
  route('article search', '/articles/search', 'GET', () => undefined, [
    {
      label: 'admin article search failed',
      log: null,
      run: (load, problem) => {
        state.clientFails = problem
        return call('/articles/search', 'GET')(load, request({ method: 'GET', path: '/api/admin-tool?q=audit' }))
      },
      // The planner release: the admin gets one fixed sentence, never the problem's own words.
      answer: { status: 500, body: error('Could not search the articles. Please try again.') },
    },
  ], [
    ['healthy search', { method: 'GET', path: '/api/admin-tool?q=audit' }, 200],
    ['empty search', { method: 'GET' }, 200],
    ['database error', { method: 'GET', path: '/api/admin-tool?q=audit' }, 500, () => { db.failing = true }],
  ]),
  route('category list', '/categories', 'GET', () => undefined, [
    {
      label: 'admin category list failed',
      log: null,
      run: (load, problem) => {
        state.clientFails = problem
        return call('/categories', 'GET')(load, request({ method: 'GET' }))
      },
      answer: { status: 500, body: JSON.stringify({ error: 'Could not load categories.' }) },
    },
  ], [
    ['healthy list', { method: 'GET' }, 200, () => { db.tables.articles = [{ category: 'audit', category_title: 'Audit', status: 'published', platform: 'ab' }] }],
    ['empty list', { method: 'GET' }, 200],
  ]),
  route('course update', '/courses/[courseId]', 'PATCH', () => ({ params: Promise.resolve({ courseId: COURSE_ID }) }), [
    {
      label: 'admin course update request unreadable',
      log: null,
      run: bodyProblem('/courses/[courseId]', 'PATCH', () => ({ params: Promise.resolve({ courseId: COURSE_ID }) })),
      answer: { status: 400, body: error('Invalid JSON') },
    },
  ], [
    ['unknown action', { method: 'PATCH', body: { action: 'unknown' } }, 400, () => { db.tables.courses = [{ id: COURSE_ID, title: 'Course' }] }],
    ['a course that is gone', { method: 'PATCH', body: { action: 'add_chapter' } }, 404],
  ]),
  route('course notes lookup', '/courses', 'GET', () => undefined, [
    {
      label: 'admin course notes lookup failed',
      log: null,
      run: (load, problem) => {
        state.clientFails = problem
        return call('/courses', 'GET')(load, request({ path: '/api/admin-tool?notes=1', method: 'GET' }))
      },
      answer: { status: 500, body: error('The notes could not be read just now. Please try again.') },
    },
  ], [['nothing typed', { method: 'GET' }, 400]]),
  route('course create', '/courses', 'POST', () => undefined, [
    {
      label: 'admin course create failed',
      log: null,
      run: (load, problem) => {
        state.clientFails = problem
        return call('/courses', 'POST')(load, request({ method: 'POST', body: { title: 'Course', sites: ['ab'] } }))
      },
      answer: { status: 500, body: error('The course could not be created. Please look at the list before you try again.') },
    },
  ], [['no title', { method: 'POST', body: {} }, 400]]),
  route('course delete', '/courses/[courseId]', 'DELETE', () => ({ params: Promise.resolve({ courseId: COURSE_ID }) }), [
    {
      label: 'admin course delete failed',
      log: null,
      run: (load, problem) => {
        state.brokenClient = problem
        return call('/courses/[courseId]', 'DELETE', { params: Promise.resolve({ courseId: COURSE_ID }) })(load, request({ method: 'DELETE' }))
      },
      answer: { status: 500, body: error('The course could not be deleted. Please look at the list before you try again.') },
    },
  ], [
    // BP-1: the course is copied to the recycle bin first, so it must exist.
    ['healthy delete', { method: 'DELETE' }, 200, () => { db.tables.courses = [{ id: COURSE_ID, title: 'Course' }] }],
    ['database error', { method: 'DELETE' }, 500, () => { db.failing = true }],
  ]),
  route('job update', '/jobs/[id]', 'PATCH', () => ({ params: Promise.resolve({ id: JOB_ID }) }), [
    {
      label: 'admin job update failed',
      log: 'admin job update failed',
      seed: () => { db.tables.jobs = [{ ...job }] },
      run: (load, problem) => {
        state.failing.set('approveJob', problem)
        return call('/jobs/[id]', 'PATCH', { params: Promise.resolve({ id: JOB_ID }) })(load, request({ method: 'PATCH', body: { action: 'approve' } }))
      },
      answer: { status: 500, body: error('Job update failed') },
    },
  ], [
    ['no such job', { method: 'PATCH', body: { action: 'approve' } }, 404],
    ['missing action', { method: 'PATCH', body: {} }, 400, () => { db.tables.jobs = [{ ...job }] }],
  ]),
  route('candidate email', '/notify-candidate', 'POST', () => undefined, [
    { label: 'admin candidate email failed', log: 'notify-candidate error:', run: bodyProblem('/notify-candidate', 'POST'), answer: { status: 500, body: error(RECORD_WORDS.notSaved) } },
    {
      label: 'admin candidate email failed',
      log: 'notify-candidate error:',
      run: (load, problem) => {
        state.emailFails = problem
        db.tables.job_seeker_registrations = [{ ...candidate }]
        return call('/notify-candidate', 'POST')(load, request({ method: 'POST', body: { id: JOB_ID, status: 'rejected' } }))
      },
      answer: { status: 500, body: error(RECORD_WORDS.notSaved) },
    },
  ], [
    ['healthy email', { method: 'POST', body: { id: JOB_ID, status: 'rejected' } }, 200, () => { db.tables.job_seeker_registrations = [{ ...candidate }] }],
    ['nobody there', { method: 'POST', body: { id: JOB_ID, status: 'rejected' } }, 404],
  ]),
  route('firm email', '/notify-firm', 'POST', () => undefined, [
    { label: 'admin firm email failed', log: 'notify-firm error:', run: bodyProblem('/notify-firm', 'POST'), answer: { status: 500, body: error('The decision is saved, but the mail service gave no answer: the person may or may not have been told. Press “Send the e-mail”: on the same day it is never sent twice.') } },
  ], [
    ['missing fields', { method: 'POST', body: {} }, 400],
  ]),
  route('provider edit', '/providers/[slug]/edit', 'PATCH', () => slugParams, [
    {
      label: 'admin provider edit request unreadable',
      log: null,
      seed: seedProvider,
      run: bodyProblem('/providers/[slug]/edit', 'PATCH', () => slugParams),
      answer: { status: 400, body: error('Invalid JSON body') },
    },
  ], [
    ['no such provider', { method: 'PATCH', body: {} }, 404],
    ['not an object', { method: 'PATCH', body: '1' }, 400, seedProvider],
  ]),
  route('provider preview', '/providers/[slug]/preview', 'POST', () => slugParams, [
    {
      label: 'admin provider preview request unreadable',
      log: null,
      seed: seedProvider,
      run: bodyProblem('/providers/[slug]/preview', 'POST', () => slugParams),
      answer: { status: 400, body: JSON.stringify({ ok: false, error: 'Invalid JSON body' }) },
    },
    {
      label: 'admin provider preview adapter missing',
      log: null,
      seed: seedProvider,
      run: (load, problem) => {
        state.adapterThrows = problem
        return call('/providers/[slug]/preview', 'POST', slugParams)(load, request({ method: 'POST', body: {} }))
      },
      answer: { status: 400, body: JSON.stringify({ ok: false, error: PROBLEM }) },
    },
    {
      label: 'admin provider preview failed',
      log: null,
      seed: seedProvider,
      run: (load, problem) => {
        state.adapterFetchFails = problem
        return call('/providers/[slug]/preview', 'POST', slugParams)(load, request({ method: 'POST', body: {} }))
      },
      answer: { status: 502, body: JSON.stringify({ ok: false, error: PROBLEM, durationMs: 0 }) },
    },
  ], [
    ['no such provider', { method: 'POST', body: {} }, 404],
  ]),
  route('provider run start', '/providers/[slug]/trigger', 'POST', promisedSlug, [
    {
      label: 'admin provider run start failed',
      log: 'admin provider run start failed',
      run: (load, problem) => {
        ingest.fails = problem
        return call('/providers/[slug]/trigger', 'POST', promisedSlug())(load, request({ method: 'POST' }))
      },
      answer: { status: 500, body: JSON.stringify({ ok: false, error: 'Run failed' }) },
    },
  ], [
    ['healthy start', { method: 'POST' }, 200],
    ['import answers with a refusal', { method: 'POST' }, 409, () => { ingest.status = 409; ingest.body = { ok: false, error: 'already running' } }],
  ]),
  route('provider create', '/providers/create', 'POST', () => undefined, [
    { label: 'admin provider create request unreadable', log: null, run: bodyProblem('/providers/create', 'POST'), answer: { status: 400, body: error('Invalid JSON body') } },
  ], [
    ['missing slug', { method: 'POST', body: {} }, 400],
    ['not an object', { method: 'POST', body: '1' }, 400],
  ]),
  route('question set publish', '/questions/publish', 'POST', () => undefined, [
    { label: 'admin question set publish failed', log: 'questions/publish error:', run: bodyProblem('/questions/publish', 'POST'), answer: { status: 500, body: error('Something went wrong. Nothing was saved. Please try again.') } },
  ], [
    ['missing bundle', { method: 'POST', body: {} }, 400],
  ]),
  route('reply email', '/reply', 'POST', () => undefined, [
    { label: 'admin reply email failed', log: 'Reply error:', run: bodyProblem('/reply', 'POST'), answer: { status: 500, body: error(REPLY_WORDS.notSent) } },
    {
      label: 'admin reply email failed',
      log: 'Reply error:',
      run: (load, problem) => {
        state.emailFails = problem
        db.tables.help_requests = [{ ...visitor }]
        return call('/reply', 'POST')(load, request({ method: 'POST', body: written }))
      },
      answer: { status: 500, body: error(REPLY_WORDS.notSent) },
    },
  ], [
    ['missing fields', { method: 'POST', body: {} }, 400],
    ['healthy reply', { method: 'POST', body: written }, 200, () => { db.tables.help_requests = [{ ...visitor }] }],
    ['nobody there', { method: 'POST', body: written }, 404],
  ]),
]

const recorded = (...args: unknown[]) => {
  state.order.push(`console ${String(args[0])}`)
}

function reset() {
  state.reports.length = 0
  state.order.length = 0
  state.sentry.length = 0
  state.emails.length = 0
  state.ai.length = 0
  state.aiFails = null
  state.emailFails = null
  state.clientFails = null
  state.brokenClient = null
  state.adapterThrows = null
  state.adapterFetchFails = null
  state.failing.clear()
  db.tables = {}
  db.failing = false
  ingest.status = 200
  ingest.body = { ok: true }
  ingest.fails = null
}

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key')
  vi.stubEnv('CRON_SECRET', CRON_TEST_VALUE)
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE)
  vi.stubEnv('ADMIN_SECRET', TEST_ADMIN_SECRET)
  vi.stubEnv('ADMIN_SESSION_SECRET', TEST_SESSION_SECRET)
  vi.stubEnv('ADMIN_TOTP_SECRET', TOTP_SECRET)
  for (const level of ['error', 'warn', 'log', 'info'] as const) vi.spyOn(console, level).mockImplementation(recorded)
  reset()
  session = await signTestSession()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const FORCED = ROUTES.flatMap((item) => item.forced.map((forced, index) => ({ ...forced, name: `${item.name} (${index + 1})` })))

describe.each(FORCED)('$name', (forced) => {
  it('reports an unexpected admin problem with its label', async () => {
    forced.seed?.()
    const problem = new Error(PROBLEM)
    await forced.run(loadCurrent, problem)
    expect(state.reports).toStrictEqual([[forced.label, problem, { area: 'admin' }]])
    expect(state.reports[0][1]).toBe(problem)
    expect(state.sentry).toStrictEqual([])
  })

  it('keeps the admin answer unchanged when reporting', async () => {
    forced.seed?.()
    const result = await answerOf(await forced.run(loadCurrent, new Error(PROBLEM)))
    expect(result.status).toBe(forced.answer.status)
    expect(result.body).toBe(forced.answer.body)
    expect(result.cookies).toStrictEqual([])
  })

  it('reports after the route log line', async () => {
    forced.seed?.()
    await forced.run(loadCurrent, new Error(PROBLEM))
    const at = state.order.indexOf(`report ${forced.label}`)
    expect(at).toBe(state.order.length - 1)
    if (forced.log) expect(state.order[at - 1]).toBe(`console ${forced.log}`)
  })
})

describe.each(ROUTES)('$name $method', (item) => {
  it('makes no report for a signed-out request', async () => {
    const result = await answerOf(await item.signedOut(loadCurrent))
    expect(result.status).toBe(401)
    expect(JSON.parse(result.body)).toStrictEqual({ error: 'Signed out' })
    expect(state.reports).toStrictEqual([])
    expect(fetch).not.toHaveBeenCalled()
    expect(state.emails).toStrictEqual([])
    expect(state.ai).toStrictEqual([])
  })

  if (item.outcomes.length > 0) {
    it.each(item.outcomes)('makes no report for an expected outcome: %s', async (_name, run, status, seed) => {
      seed?.()
      const result = await run(loadCurrent)
      expect(result.status).toBe(status)
      // A failed read reports through checkRead with its own label; the
      // route's final catch makes no report.
      expect(state.reports.filter(([label]) => String(label).startsWith('admin '))).toStrictEqual([])
      expect(state.sentry).toStrictEqual([])
    })
  }
})

describe('sign-in', () => {
  const STEP_MS = 30_000
  const send = async (body: unknown) => {
    const { POST } = await loadCurrent('-auth')
    return POST(request({ method: 'POST', body, signedIn: false }))
  }
  const codeAt = async (timeMs: number) => {
    const { createHmac } = await import('node:crypto')
    const counter = Buffer.alloc(8)
    counter.writeBigUInt64BE(BigInt(Math.floor(timeMs / STEP_MS)))
    const digest = createHmac('sha1', '12345678901234567890').update(counter).digest()
    const offset = digest[digest.length - 1] & 0x0f
    return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
  }
  const wrong = (code: string) => (code === '000000' ? '000001' : '000000')
  const DENIED = { status: 401, body: JSON.stringify({ error: 'Access denied.' }) }

  const REFUSALS: [string, () => Promise<unknown>, (() => void)?][] = [
    ['unreadable body', async () => '{'],
    ['missing fields', async () => ({})],
    ['missing code', async () => ({ password: TEST_ADMIN_SECRET })],
    ['wrong password', async () => ({ password: 'not-the-password', totpCode: await codeAt(NOW) })],
    ['wrong code', async () => ({ password: TEST_ADMIN_SECRET, totpCode: wrong(await codeAt(NOW)) })],
    ['code from an old time step', async () => ({ password: TEST_ADMIN_SECRET, totpCode: await codeAt(NOW - 10 * STEP_MS) })],
    ['sign-in not set up', async () => ({ password: TEST_ADMIN_SECRET, totpCode: await codeAt(NOW) }), () => vi.stubEnv('ADMIN_TOTP_SECRET', '')],
    ['session not set up', async () => ({ password: TEST_ADMIN_SECRET, totpCode: await codeAt(NOW) }), () => vi.stubEnv('ADMIN_SESSION_SECRET', '')],
  ]

  it.each(REFUSALS)('keeps the sign-in answer the same for every refusal: %s', async (name, body, setup) => {
    setup?.()
    const result = await answerOf(await send(await body()))
    expect({ status: result.status, body: result.body }).toStrictEqual(DENIED)
    expect(result.cookies).toStrictEqual([])
    const setupReport = [['admin sign-in not set up', new Error('sign-in not set up'), { area: 'admin' }]]
    expect(state.reports).toStrictEqual(name.endsWith('not set up') ? setupReport : [])
  })

  it('makes no report for a successful sign-in', async () => {
    const result = await answerOf(await send({ password: TEST_ADMIN_SECRET, totpCode: await codeAt(NOW) }))
    expect(result.status).toBe(200)
    expect(result.cookies).toHaveLength(1)
    expect(state.reports).toStrictEqual([])
  })

  it('reports an unexpected sign-in problem with its label and keeps the answer', async () => {
    const problem = new Error(PROBLEM)
    vi.spyOn(crypto.subtle, 'importKey').mockRejectedValue(problem)
    const result = await answerOf(await send({ password: TEST_ADMIN_SECRET, totpCode: await codeAt(NOW) }))
    expect({ status: result.status, body: result.body }).toStrictEqual(DENIED)
    expect(result.cookies).toStrictEqual([])
    expect(state.reports).toStrictEqual([['admin sign-in failed', problem, { area: 'admin' }]])
    expect(state.order).toStrictEqual(['console Admin sign-in failed unexpectedly', 'report admin sign-in failed'])
  })
})

// ── Source checks ───────────────────────────────────────────────────────────

const ROOT = process.cwd()
const ADMIN_API = join('app', 'api', folder)

function sourceOf(suffix: string): string {
  return readFileSync(join(ROOT, `${ADMIN_API}${suffix}`, 'route.ts'), 'utf8')
}

// Labels of the final catch blocks (a try directly in an exported handler),
// in order; null for a catch that does not report.
function finalCatchLabels(source: string): (string | null)[] {
  const file = ts.createSourceFile('route.ts', source, ts.ScriptTarget.Latest, true)
  const found: (string | null)[] = []
  const reportIn = (node: ts.Node): string | null => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'reportServerError') {
      const label = node.arguments[0]
      return label && ts.isStringLiteral(label) ? label.text : ''
    }
    return ts.forEachChild(node, reportIn) ?? null
  }
  for (const statement of file.statements) {
    if (!ts.isFunctionDeclaration(statement) || !statement.body) continue
    if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue
    for (const inner of statement.body.statements) {
      if (ts.isTryStatement(inner) && inner.catchClause) found.push(reportIn(inner.catchClause.block))
    }
  }
  return found
}

const SOURCES: [string, (string | null)[]][] = [
  ['-auth', ['admin sign-in failed']],
  ['/actions', ['admin record action failed']],
  ['/articles/publish', ['admin article publish failed']],
  ['/articles/search', ['admin article search failed']],
  ['/categories', ['admin category list failed']],
  ['/courses', ['admin course notes lookup failed', 'admin course create failed']],
  ['/courses/[courseId]', ['admin course update request unreadable', 'admin course delete failed']],
  ['/jobs/[id]', ['admin job update failed']],
  ['/notify-candidate', ['admin candidate email failed']],
  ['/notify-firm', ['admin firm email failed']],
  ['/providers/[slug]/edit', ['admin provider edit request unreadable']],
  ['/providers/[slug]/preview', ['admin provider preview request unreadable', 'admin provider preview adapter missing', 'admin provider preview failed']],
  ['/providers/[slug]/trigger', ['admin provider run start failed']],
  ['/providers/create', ['admin provider create request unreadable']],
  ['/questions/publish', ['admin question set publish failed']],
  ['/reply', ['admin reply email failed']],
  ['/articles/import', [null]],
  ['/questions/import', [null]],
  ['/providers/[slug]/test', [null]],
  ['/studio/post-social', ['admin social post failed']],
]

describe('admin route sources', () => {
  it.each(SOURCES)('%s reports from the expected final catch blocks', (suffix, labels) => {
    expect(finalCatchLabels(sourceOf(suffix))).toStrictEqual(labels)
  })

  it.each(SOURCES.filter(([, labels]) => labels.some(Boolean)))('%s reports with fixed labels and the admin area only', (suffix) => {
    const calls = sourceOf(suffix).match(/reportServerError\(.*\)$/gm) ?? []
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      expect(call).toMatch(/^reportServerError\((['"])admin [A-Za-z -]+\1, (?:err|error|e|new Error\((['"])(?:admin )?[a-z -]+\2\)), \{ area: (['"])admin\3 \}\)$/)
    }
  })

  it('gives each admin report its own label', () => {
    const labels = SOURCES.flatMap(([, list]) => list).filter((label): label is string => label !== null)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('keeps folder names, paths and values out of admin labels', () => {
    const labels = SOURCES.flatMap(([, list]) => list).filter((label): label is string => label !== null)
    for (const label of labels) {
      expect(label.startsWith('admin ')).toBe(true)
      expect(label).not.toContain('/')
      expect(label.toLowerCase()).not.toContain(folder.toLowerCase())
      expect(label.toLowerCase()).not.toContain(TEST_ADMIN_PATH)
      expect(label).toMatch(/^[A-Za-z -]+$/)
    }
  })

  it('every admin-area report in the codebase has a plain "admin" label', () => {
    const walk = (dir: string): string[] =>
      readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path)
        return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
      })
    const calls = ['app', 'lib', 'components']
      .flatMap(walk)
      .flatMap((file) => readFileSync(join(ROOT, file), 'utf8').match(/reportServerError\([^)]*area: ['"]admin['"][^)]*\)/g) ?? [])
    // E5-1 (D415): 46 → 43 — the removed content-factory generate/publish and questions/generate routes each reported once.
    // S-1a (D443): 43 → 47 — the subjects list, add, edit and cache refresh each report once with their own label.
    // TP-1 (D602-D607): 47 → 54 — the topics read with the subjects list, the four topic and paper add/edit catches,
    // the topic choices read and the topics cache refresh each report once with their own label.
    // SC-1 (D691, D692): 54 → 55 — the scholarship draft's AI call reports once with its own label.
    // SC-3 (D709): 55 → 56 — the public scholarships cache refresh after an admin save reports once with its own label.
    // MB2B (the course planner): 56 → 58 — its request catch and its research call each report once with their own label.
    // MW3: 58 → 61 — a refused answer reports with its own label in askAi and in the research call, and the research call's empty one is now counted.
    // C1: 61 → 63 — the media record's request catch and its cache refresh each report once with their own label.
    // MC3: 63 → 64 — a video record that could not be written reports with its own label.
    // D1c: 64 → 66 — the News desk's request catch and its cache refresh each report once with their own label.
    // C2: 66 → 68 — the road to the video maker (lib/content-studio/video-line.ts) brings two calls of this form.
    // WK2: 68 → 70 — the reading of a long admin list (lib/admin-list.ts): a throw and a failed answer.
    // WK4: 70 → 72 — the small reads of a page (adminReads) and the providers route.
    // CS1: 72 → 71 — the Course Factory's three went with it; the Courses screen's own two came.
    // C4: 71 → 76 — the podcast's desk (its request catch, its write, its cache refresh) and its store (refused, not reached).
    // P1Z: 76 → 77 — the feed that could not be written into the store reports with its own label.
    // YL1: 77 → 79 — the record of a video (its own file now) and the store that could not be listed each report with their own label.
    // PA1: 79 → 82 — a reply, and the decision e-mail of a candidate and of a member, that went out but could not be noted.
    // PA2: 82 → 87 — an employer who could not be told, a note of it that could not be kept, and a provider's save, switch and making that failed.
    // PA5: 87 → 89 — a social post that failed or could not be recorded, and one that got no answer; a change the database did not take reports from lib/write-refused.ts.
    // PG1, PG2: 89 → 92 — what waits in the making; a course's file whose record was not written, or not deleted.
    // W21: 92 → 101 — the newsletter tool: an e-mail that threw, the list, a link, the progress, an issue not read, a draft,
    // a test or a start not kept, and the route's own catch.
    // W22: 101 → 102 — the week's jobs for an issue could not be read.
    // NL3: 102 → 104 — a subscriber's row could not be read again just before its e-mail; a stop that was not kept.
    // NL5: 104 → 108 — preparing an issue: each of the four sources of the week's material that could not be read (the AI is asked through the site's one asker, which reports its own faults).
    // NL6: 108 → 109 — an e-mail's clock hour that could not be counted.
    // NL6B: 109 → 111 — the mark of an e-mail on its way not written, not cleared. CF1: 111 → 112 — the files of a course not read before its delete.
    // FR1: 112 → 113 — a delete out of the recycle bin that failed.
    // TD1A: 113 → 114 — the owner's switch of the adviser's door that could not be changed.
    // TD5: 114 → 115 — the shelf of the Content Studio that could not be read or written.
    // DS1: 115 → 118 — the adviser's desk: a number, the job sources and an act that could not be read or done.
    // DS2: 118 → 121 — the adviser's recommendations that could not be read, or put away; an approval whose answer was lost.
    // MK2: one more: the time of an issue that could not be kept.
    expect(calls).toHaveLength(127)
    const labels = calls.map((text) => text.match(/^reportServerError\((['"])(.*?)\1/)?.[2] ?? '')
    expect(new Set(labels).size).toBe(labels.length)
    for (const label of labels) {
      expect(label).toMatch(/^admin [A-Za-z -]+$/)
      expect(label.toLowerCase()).not.toContain(folder.toLowerCase())
      expect(label.toLowerCase()).not.toContain(TEST_ADMIN_PATH)
    }
  })

  it('every forced catch in the tests matches a source label', () => {
    const labels = new Set(SOURCES.flatMap(([, list]) => list))
    for (const forced of FORCED) expect(labels.has(forced.label)).toBe(true)
    const tested = new Set(FORCED.map((forced) => forced.label))
    for (const label of Array.from(labels)) if (label !== null && label !== 'admin sign-in failed') expect(tested.has(label)).toBe(true)
  })
})
