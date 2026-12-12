import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'

// LF-1 (D499, D501): the article editor's save and the import screen's publish
// store only known labels in articles.labels. The routes run with real
// supabase-js clients from the factory; only the network is fake (the pattern
// of lib/bp-one-routes.test.ts).

vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>) => (...args: unknown[]) => fn(...args),
  unstable_noStore: () => {},
  revalidateTag: () => {},
  revalidatePath: () => {},
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}))

// The folder comes from the app's own default, so its name is not repeated here.
vi.stubEnv('ADMIN_PATH', undefined)
const ADMIN = getAdminPath()
vi.unstubAllEnvs()

type Handler = (req: NextRequest, context: { params: unknown }) => Promise<Response>
const api = (path: string): Promise<Record<string, Handler>> =>
  import(/* @vite-ignore */ join(process.cwd(), `app/api/${ADMIN}/${path}`))

const DB_URL = 'https://example.supabase.co'
const SITE = 'https://accountingbody.com'
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'

type Row = Record<string, unknown>
type Call = { method: string; table: string; query: string; body: unknown }

const network = { rows: {} as Record<string, Row[]>, calls: [] as Call[] }

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  const method = (init?.method ?? 'GET').toUpperCase()
  const table = url.pathname.replace('/rest/v1/', '')
  const call: Call = { method, table, query: decodeURIComponent(url.search), body: init?.body ? JSON.parse(String(init.body)) : undefined }
  network.calls.push(call)
  const headers = new Headers(init?.headers)
  const prefer = headers.get('prefer') ?? ''
  const single = (headers.get('accept') ?? '').includes('vnd.pgrst.object')
  let rows = network.rows[table] ?? []
  if (method !== 'GET') {
    if (!prefer.includes('return=representation')) return new Response(null, { status: method === 'POST' ? 201 : 204 })
    const written = call.body ?? {}
    rows = (Array.isArray(written) ? written : [written]).map((row) => ({ id: ID, ...(row as Row) }))
  }
  if (single) {
    if (rows.length !== 1) return json({ code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'no rows' }, 406)
    return json(rows[0], method === 'POST' ? 201 : 200)
  }
  return json(rows, method === 'POST' ? 201 : 200)
}

let session = ''
const request = (method: string, path: string, body?: unknown) =>
  new NextRequest(`${SITE}/api/${TEST_ADMIN_PATH}/${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json', cookie: `${ADMIN_SESSION_COOKIE}=${session}` },
  })

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.stubEnv('ADMIN_PATH', TEST_ADMIN_PATH)
  vi.stubEnv('ADMIN_SECRET', TEST_ADMIN_SECRET)
  vi.stubEnv('ADMIN_SESSION_SECRET', TEST_SESSION_SECRET)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  Object.assign(network, { rows: {}, calls: [] })
  session = await signTestSession()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const save = async (fields: Record<string, unknown>) => {
  network.calls = []
  network.rows.articles = [{ slug: 'accruals', status: 'published' }]
  const res = await (await api('articles/[articleId]/route.ts')).PATCH(
    request('PATCH', `articles/${ID}`, { fields }),
    { params: Promise.resolve({ articleId: ID }) },
  )
  const update = network.calls.find((c) => c.method === 'PATCH' && c.table === 'articles')
  return { status: res.status, body: update?.body as Row | undefined }
}

describe('LF-1: the article editor save (PATCH) stores only known labels', () => {
  it('stores the Latest label', async () => {
    const out = await save({ labels: ['latest'] })
    expect(out.status).toBe(200)
    expect(out.body?.labels).toStrictEqual(['latest'])
  })

  it('stores an empty list when the switch is off', async () => {
    const out = await save({ labels: [] })
    expect(out.status).toBe(200)
    expect(out.body?.labels).toStrictEqual([])
  })

  it('drops unknown words, repeats, odd cases and values that are not words', async () => {
    const out = await save({ labels: [' Latest ', 'latest', 'featured', 7, null, '<b>x</b>'] })
    expect(out.body?.labels).toStrictEqual(['latest'])
  })

  it('never stores a null or a single word for labels', async () => {
    expect((await save({ labels: null })).body?.labels).toStrictEqual([])
    expect((await save({ labels: 'latest' })).body?.labels).toStrictEqual([])
  })

  it('leaves labels alone when the save does not name them', async () => {
    const out = await save({ title: 'Accruals' })
    expect(out.status).toBe(200)
    expect(out.body && 'labels' in out.body).toBe(false)
  })

  it('refuses a signed-out save and writes nothing', async () => {
    session = ''
    const res = await (await api('articles/[articleId]/route.ts')).PATCH(
      request('PATCH', `articles/${ID}`, { fields: { labels: ['latest'] } }),
      { params: Promise.resolve({ articleId: ID }) },
    )
    expect(res.status).toBe(401)
    expect(network.calls).toStrictEqual([])
  })
})

const publish = async (extra: Record<string, unknown>) => {
  network.calls = []
  network.rows.articles = []
  const res = await (await api('articles/publish/route.ts')).POST(
    request('POST', 'articles/publish', {
      article: { title: 'Budget day', content: '<p>Text</p>', slug: 'budget-day', status: 'published' },
      showOnSites: ['accountingbody'],
      canonicalOwner: 'accountingbody',
      ...extra,
    }),
    { params: Promise.resolve({}) },
  )
  const insert = network.calls.find((c) => c.method === 'POST' && c.table === 'articles')
  return { status: res.status, body: insert?.body as Row | undefined }
}

describe('LF-1: the import screen publish stores only known labels', () => {
  it('stores the Latest label when the switch is on', async () => {
    const out = await publish({ labels: ['latest'] })
    expect(out.status).toBe(200)
    expect(out.body?.labels).toStrictEqual(['latest'])
  })

  it('stores an empty list when the switch is off or the field is missing', async () => {
    expect((await publish({ labels: [] })).body?.labels).toStrictEqual([])
    expect((await publish({})).body?.labels).toStrictEqual([])
  })

  it('drops anything that is not a known label', async () => {
    expect((await publish({ labels: ['LATEST', 'news', 3] })).body?.labels).toStrictEqual(['latest'])
    expect((await publish({ labels: 'latest' })).body?.labels).toStrictEqual([])
  })
})
