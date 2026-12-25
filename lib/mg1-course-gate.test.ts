import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'
import { articleInPlannedCourse, clearCourseSystemRows, lessonItemsAmong, plannedCourseAmong } from './course-guards'
import { COURSE_SYSTEM_MESSAGES, COURSE_SYSTEM_REFUSED, COURSE_SYSTEM_STOP, LESSON_STATUSES, NOT_A_LESSON_ITEM, RESTORE_PLANNED, isOrdinaryArticleStatus } from './course-kinds'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'
import { replaceArticleLink } from './question-article-link'
import { restoreMessage } from './recycle-bin'
import { getServerSupabase } from './supabase-server'

// The gate release of the course system (migrations/0061, lib/course-guards.ts):
// what the older admin tools never do to a course planned in the course system
// or to one of its lessons, proven BEFORE the first planned course is saved.
// - The article editor never changes or deletes a lesson item, never writes a
//   lesson word, and never deletes an article that a planned course's lesson uses.
// - The course editor and the Course Factory never link a lesson item.
// - A delete clears the course system's rows that named the item.
// - Every refusal has its honest neighbour: an ordinary article in an ordinary
//   course is still saved, linked and deleted as before.
// (The recycle bin's restore is guarded inside the database function.)
// The routes run with real supabase-js clients; only the network is fake, and
// it ignores filters: a read of a table returns every row the test gave it.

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
const BIN = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const CHAPTER = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
const LESSON = '6fa459ea-ee8a-3ca4-894e-db77e160355e'
const ARTICLE = '886313e1-3b8a-5372-9b90-0c9aee199e5d'

type Row = Record<string, unknown>
type Call = { method: string; table: string; query: string; body: unknown }

const network = {
  rows: {} as Record<string, Row[]>,
  fail: (() => false) as (call: Call) => boolean,
  failCode: 'XX000',
  calls: [] as Call[],
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  const method = (init?.method ?? 'GET').toUpperCase()
  const table = url.pathname.replace('/rest/v1/', '')
  const call: Call = { method, table, query: decodeURIComponent(url.search), body: init?.body ? JSON.parse(String(init.body)) : undefined }
  network.calls.push(call)
  if (network.fail(call)) {
    if (method === 'HEAD') return new Response(null, { status: 503 })
    return json({ code: network.failCode, message: 'database detail', details: 'Key (id) is still referenced', hint: null }, network.failCode === '23503' ? 409 : 500)
  }
  const headers = new Headers(init?.headers)
  const prefer = headers.get('prefer') ?? ''
  const single = (headers.get('accept') ?? '').includes('vnd.pgrst.object')
  if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': '0-0/0' } })
  let rows = network.rows[table] ?? []
  if (method !== 'GET') {
    if (!prefer.includes('return=representation')) return new Response(null, { status: method === 'POST' ? 201 : 204 })
    const written = call.body ?? {}
    // A new recycle bin copy gets an id of its own, so its removal can be told apart.
    rows = (Array.isArray(written) ? written : [written]).map((row) => ({ id: table === 'admin_recycle_bin' ? BIN : ID, ...(row as Row) }))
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

const lines = () => network.calls.map((c) => `${c.method} ${c.table}`)
const writes = () => lines().filter((line) => !line.startsWith('GET') && !line.startsWith('HEAD'))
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
  Object.assign(network, { rows: {}, fail: () => false, failCode: 'XX000', calls: [] })
  session = await signTestSession()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const course = { id: ID, title: 'Tax basics', slug: 'tax', status: 'published', show_on_sites: ['ab'] }
const courseRows = (kind?: unknown) => ({
  courses: [kind === undefined ? course : { ...course, kind }],
  course_chapters: [{ id: CHAPTER, course_id: ID, chapter_title: 'One', chapter_order: 1 }],
  course_lessons: [{ id: LESSON, chapter_id: CHAPTER, course_id: ID, title: 'Old', slug: 'tax-ch1-l1', lesson_order: 1 }],
  course_lesson_articles: [{ id: BIN, lesson_id: LESSON, article_id: ARTICLE, article_order: 1 }],
})
const article = (status: unknown) => ({ id: ARTICLE, title: 'Deferred tax', slug: 'deferred-tax', status })
const failOn = (method: string, table: string) => (call: Call) => call.method === method && call.table === table
const answer = async (res: Response) => ({ status: res.status, body: (await res.json()) as Row })
const CLEARED = ['DELETE content_family_links', 'DELETE production_jobs']

// ── The admin article editor: delete ────────────────────────────────────────

const del = async () =>
  answer(await (await api('articles/[articleId]/route.ts')).DELETE(request('DELETE', `articles/${ARTICLE}`), { params: Promise.resolve({ articleId: ARTICLE }) }))

describe('article delete: a lesson of a planned course, and an article one of its lessons uses', () => {
  it.each(LESSON_STATUSES)('refuses a lesson item (%s) before any copy or write', async (status) => {
    network.rows = { articles: [article(status)] }
    expect(await del()).toEqual({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.lessonItemDelete } })
    expect(lines()).toEqual(['GET articles'])
  })

  it('refuses an ordinary article that a lesson of a planned course uses, before any copy or write', async () => {
    network.rows = { ...courseRows('planned'), articles: [article('published')] }
    expect(await del()).toEqual({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.articleInPlannedCourse } })
    expect(writes()).toEqual([])
    expect(lines().slice(-3)).toEqual(['GET course_lesson_articles', 'GET course_lessons', 'GET courses'])
  })

  it.each([
    ['an article in an ordinary course', { ...courseRows(null), articles: [article('published')] }],
    ['an article in a course read before the kind existed', { ...courseRows(), articles: [article('draft')] }],
    ['an article no course links to', { articles: [article('published')] }],
    ['an article whose link names a lesson that is gone', { course_lesson_articles: courseRows().course_lesson_articles, articles: [article('published')] }],
  ])('still deletes %s, and then clears the course system rows that named it', async (_name, rows) => {
    network.rows = rows
    expect(await del()).toMatchObject({ status: 200, body: { success: true, binId: BIN } })
    expect(writes().slice(-3)).toEqual(['DELETE articles', ...CLEARED])
    const cleared = network.calls.filter((c) => CLEARED.includes(`${c.method} ${c.table}`)).map((c) => c.query)
    expect(cleared).toEqual([`?item_kind=eq.article&item_id=eq.${ARTICLE}`, `?subject_kind=eq.article&subject_id=eq.${ARTICLE}`])
  })

  it.each(['course_lesson_articles', 'course_lessons', 'courses'])('deletes nothing when %s cannot be read', async (table) => {
    network.rows = { ...courseRows('planned'), articles: [article('published')] }
    network.fail = failOn('GET', table)
    expect((await del()).status).toBe(500)
    expect(writes()).toEqual([])
  })

  it.each(CLEARED)('answers the same when the clean-up fails (%s)', async (line) => {
    network.rows = { articles: [article('published')] }
    network.fail = (call) => `${call.method} ${call.table}` === line
    expect(await del()).toMatchObject({ status: 200, body: { success: true } })
  })
})

// ── The admin article editor: save ──────────────────────────────────────────

const patch = async (fields: Row) =>
  answer(await (await api('articles/[articleId]/route.ts')).PATCH(request('PATCH', `articles/${ARTICLE}`, { fields }), { params: Promise.resolve({ articleId: ARTICLE }) }))

describe('article save: the editor never changes a lesson item and never writes a lesson word', () => {
  it.each<[string, Row]>([
    ['its title', { title: 'New title' }],
    ['its status', { status: 'published' }],
    ['its type', { content_type: 'study-note' }],
    ['its text', { content: '<p>New</p>' }],
  ])('refuses to change a lesson item: %s', async (_name, fields) => {
    for (const status of LESSON_STATUSES) {
      network.rows = { articles: [article(status)] }
      network.calls = []
      expect(await patch(fields)).toEqual({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.lessonItem } })
      expect(writes()).toEqual([])
    }
  })

  it.each(LESSON_STATUSES)('refuses a lesson word (%s) typed as the status of an ordinary article', async (status) => {
    network.rows = { articles: [article('draft')] }
    expect(await patch({ status })).toEqual({ status: 400, body: { error: COURSE_SYSTEM_MESSAGES.lessonStatusByHand } })
    expect(writes()).toEqual([])
  })

  it.each<[string, Row]>([
    ['a title', { title: 'New title' }],
    ['a status that is an ordinary word', { status: 'published' }],
    ['the status draft', { status: 'draft' }],
    ['the status archived', { status: 'archived' }],
    ['no status (null)', { status: null }],
    ['a type', { content_type: 'study-note' }],
  ])('still saves %s of an ordinary article', async (_name, fields) => {
    network.rows = { articles: [article('draft')] }
    expect(await patch(fields)).toEqual({ status: 200, body: { success: true } })
    expect(writes()).toEqual(['PATCH articles'])
  })

  // FINDINGS NZZZZZZN point 8: a near-word ("Lesson", " lesson", "LESSON-DRAFT") was stored as typed.
  it.each(['Lesson', ' lesson', 'lesson ', 'LESSON-DRAFT', 'Published', 'live', ''])('refuses the unknown status "%s" and writes nothing', async (status) => {
    network.rows = { articles: [article('draft')] }
    expect(await patch({ status })).toEqual({ status: 400, body: { error: 'The status must be published, draft or archived. Nothing was saved.' } })
    expect(writes()).toEqual([])
  })

  it('lets an article keep an odd status it already has, so its other fields can still be saved', async () => {
    network.rows = { articles: [article('Lesson')] }
    expect(await patch({ status: 'Lesson', title: 'New title' })).toEqual({ status: 200, body: { success: true } })
    expect(writes()).toEqual(['PATCH articles'])
  })

  it('saves nothing when the article cannot be read', async () => {
    network.rows = { articles: [article('draft')] }
    network.fail = failOn('GET', 'articles')
    expect((await patch({ title: 'New title' })).status).toBe(500)
    expect(writes()).toEqual([])
  })
})

describe('article publish: a lesson item is never made by hand', () => {
  it.each(LESSON_STATUSES)('refuses the status %s and writes nothing', async (status) => {
    const res = await (await api('articles/publish/route.ts')).POST(
      request('POST', 'articles/publish', { article: { title: 'Title', content: 'Body', slug: 'title', status } }),
      { params: {} },
    )
    expect(await answer(res)).toEqual({ status: 400, body: { error: COURSE_SYSTEM_MESSAGES.lessonStatusPublish } })
    expect(COURSE_SYSTEM_MESSAGES.lessonStatusPublish).toBe('A lesson status is set by the course system only. Nothing was published.')
    expect(lines()).toEqual([])
  })
})

// ── The course editor and the Course Factory: linking ───────────────────────

const add = async () =>
  answer(await (await api('courses/[courseId]/route.ts')).PATCH(
    request('PATCH', `courses/${ID}`, { action: 'add_article', lessonId: LESSON, articleId: ARTICLE }),
    { params: Promise.resolve({ courseId: ID }) },
  ))

describe('the course editor never links a lesson item into a course', () => {
  it.each(LESSON_STATUSES)('refuses a lesson item (%s) just before the link is written', async (status) => {
    network.rows = { ...courseRows(null), articles: [article(status)] }
    expect(await add()).toEqual({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.lessonItemLink } })
    expect(writes()).toEqual([])
  })

  it('still links an ordinary article', async () => {
    network.rows = { ...courseRows(null), articles: [article('published')] }
    expect((await add()).status).toBe(200)
    expect(writes()).toEqual(['POST course_lesson_articles'])
  })

  it('links nothing when the article cannot be read', async () => {
    network.rows = { ...courseRows(null), articles: [article('published')] }
    network.fail = failOn('GET', 'articles')
    expect((await add()).status).toBe(500)
    expect(writes()).toEqual([])
  })
})

const save = async (body: Row) => answer(await (await api('course-factory/save/route.ts')).POST(request('POST', 'course-factory/save', body), { params: {} }))
const CREATE = { mode: 'create', title: 'New', slug: 'new', chapters: [{ chapterTitle: 'One', lessonRefs: [{ title: 'Lesson', articleIds: [ARTICLE] }] }] }
const UPDATE = { mode: 'update', courseId: ID, title: 'Tax basics', slug: 'tax', chapters: [{ chapterTitle: 'One', lessonRefs: [{ title: 'Old', lessonId: LESSON, articleIds: [ARTICLE] }] }] }

describe('the Course Factory never links a lesson item into a course', () => {
  it.each(LESSON_STATUSES)('a new course: refuses a lesson item (%s) before the first write', async (status) => {
    network.rows = { articles: [article(status)] }
    expect(await save(CREATE)).toMatchObject({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.lessonItemLink } })
    expect(writes()).toEqual([])
  })

  it.each(LESSON_STATUSES)('a saved course: refuses a lesson item (%s) before the copy and the first write', async (status) => {
    network.rows = { ...courseRows(null), articles: [article(status)] }
    expect(await save(UPDATE)).toMatchObject({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.lessonItemLink } })
    expect(writes()).toEqual([])
  })

  it.each([['a new course', CREATE, {}], ['a saved course', UPDATE, courseRows(null)]])('%s: writes nothing when the articles cannot be read', async (_name, body, rows) => {
    network.rows = { ...rows, articles: [article('published')] }
    network.fail = failOn('GET', 'articles')
    expect(await save(body)).toMatchObject({ status: 500, body: { error: COURSE_SYSTEM_MESSAGES.courseCheckFailed } })
    expect(writes()).toEqual([])
  })

  it.each([['a new course', CREATE, {}], ['a saved course', UPDATE, courseRows(null)]])('%s: still saves with an ordinary article', async (_name, body, rows) => {
    network.rows = { ...rows, articles: [article('published')] }
    expect((await save(body)).status).toBe(200)
    expect(writes()).toContain('POST course_lesson_articles')
  })

  it('reads no article when the course links none', async () => {
    expect((await save({ ...CREATE, chapters: [] })).status).toBe(200)
    expect(lines()).not.toContain('GET articles')
  })
})

// ── The two course deletes: the course system rows that named the course ────

describe('a course delete clears the course system rows that named it', () => {
  const editor = async () => answer(await (await api('courses/[courseId]/route.ts')).DELETE(request('DELETE', `courses/${ID}`), { params: Promise.resolve({ courseId: ID }) }))
  const factory = async () => answer(await (await api('course-factory/delete-course/route.ts')).DELETE(request('DELETE', 'course-factory/delete-course', { slug: 'tax' }), { params: {} }))

  it.each([['the course editor', editor], ['the Course Factory', factory]])('%s: after the delete, by the course id', async (_name, call) => {
    network.rows = courseRows(null)
    expect((await call()).status).toBe(200)
    expect(writes().slice(-3)).toEqual(['DELETE courses', ...CLEARED])
    const cleared = network.calls.filter((c) => CLEARED.includes(`${c.method} ${c.table}`)).map((c) => c.query)
    expect(cleared).toEqual([`?item_kind=eq.course&item_id=eq.${ID}`, `?subject_kind=eq.course&subject_id=eq.${ID}`])
  })

  it.each([['the course editor', editor], ['the Course Factory', factory]])('%s: clears nothing when the delete is refused or fails', async (_name, call) => {
    for (const code of ['23503', 'XX000']) {
      network.rows = courseRows(null)
      network.calls = []
      network.failCode = code
      network.fail = failOn('DELETE', 'courses')
      expect((await call()).status).toBe(code === '23503' ? 409 : 500)
      expect(lines().filter((line) => CLEARED.includes(line))).toEqual([])
    }
  })

  it.each([['the course editor', editor], ['the Course Factory', factory]])('%s: answers the same when the clean-up fails', async (_name, call) => {
    network.rows = courseRows(null)
    network.fail = (c) => CLEARED.includes(`${c.method} ${c.table}`)
    expect((await call()).status).toBe(200)
  })
})

// ── The guards themselves ───────────────────────────────────────────────────

describe('lib/course-guards.ts', () => {
  const client = () => getServerSupabase('admin')

  it('asks the database nothing when there is nothing to ask', async () => {
    expect(await plannedCourseAmong(client(), {}, 'test')).toBe(false)
    expect(await plannedCourseAmong(client(), { courseIds: ['not-an-id', null, 7], lessonIds: [''], chapterIds: [undefined] }, 'test')).toBe(false)
    expect(await lessonItemsAmong(client(), [], 'test')).toBe(false)
    expect(await lessonItemsAmong(client(), ['x', null], 'test')).toBe(false)
    expect(await articleInPlannedCourse(client(), 'not-an-id', 'test')).toBe(false)
    await clearCourseSystemRows(client(), 'course', 'not-an-id')
    expect(lines()).toEqual([])
  })

  it('finds a planned course from a course, a chapter or a lesson, and reads each id once', async () => {
    network.rows = courseRows('planned')
    expect(await plannedCourseAmong(client(), { courseIds: [ID, ID] }, 'test')).toBe(true)
    expect(await plannedCourseAmong(client(), { chapterIds: [CHAPTER] }, 'test')).toBe(true)
    expect(await plannedCourseAmong(client(), { lessonIds: [LESSON] }, 'test')).toBe(true)
    expect(lines()).toEqual(['GET courses', 'GET course_chapters', 'GET courses', 'GET course_lessons', 'GET courses'])
    expect(network.calls[0].query).toBe(`?select=id,kind&id=in.(${ID})`)
  })

  it('says no for an ordinary course and for rows that are gone', async () => {
    network.rows = courseRows(null)
    expect(await plannedCourseAmong(client(), { lessonIds: [LESSON] }, 'test')).toBe(false)
    network.rows = {}
    expect(await plannedCourseAmong(client(), { lessonIds: [LESSON], chapterIds: [CHAPTER] }, 'test')).toBe(false)
  })

  it.each(['course_lessons', 'course_chapters', 'courses'])('says "not known" when %s cannot be read', async (table) => {
    network.rows = courseRows('planned')
    network.fail = failOn('GET', table)
    expect(await plannedCourseAmong(client(), { lessonIds: [LESSON], chapterIds: [CHAPTER] }, 'test')).toBeNull()
  })

  it('reads many ids in lists of a hundred', async () => {
    const ids = Array.from({ length: 250 }, (_, i) => `${ID.slice(0, -3)}${String(i).padStart(3, '0')}`)
    expect(await lessonItemsAmong(client(), ids, 'test')).toBe(false)
    expect(lines()).toEqual(['GET articles', 'GET articles', 'GET articles'])
  })

  it('logs codes only when the clean-up fails, and never throws', async () => {
    network.fail = () => true
    await clearCourseSystemRows(client(), 'media', ID)
    const logged = vi.mocked(console.error).mock.calls.map((args) => args.join(' '))
    expect(logged).toEqual(['course system: family links not cleared XX000', 'course system: jobs not cleared XX000'])
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await expect(clearCourseSystemRows(client(), 'media', ID)).resolves.toBeUndefined()
  })
})

// ── Migration 0061 ──────────────────────────────────────────────────────────

describe('migration 0061 (the course system gate)', () => {
  const MIGRATION = readFileSync(join(process.cwd(), 'migrations', '0061_course_system_gate.sql'), 'utf8')
  const partB = MIGRATION.slice(MIGRATION.indexOf('\nBEGIN;\n') + 1)
  const bodyOf = (text: string) => /AS \$fn\$([\s\S]*?)\$fn\$;/.exec(text)?.[1] ?? ''
  const statements = partB.replace(/\$fn\$[\s\S]*?\$fn\$/g, '').replace(/\$\$[\s\S]*?\$\$/g, '')

  it('is the file that was proven on PostgreSQL 16 and 17 (a change here needs the proofs again)', () => {
    expect(createHash('sha256').update(MIGRATION).digest('hex').slice(0, 16)).toBe('f5412398ced60c77')
  })

  it('is one transaction with short waits, and says it is not applied by being committed', () => {
    expect(partB.startsWith("BEGIN;\nSET LOCAL lock_timeout = '3s';\nSET LOCAL statement_timeout = '30s';\n")).toBe(true)
    expect(partB.trimEnd().endsWith("NOTIFY pgrst, 'reload schema';\n\nCOMMIT;")).toBe(true)
    expect(MIGRATION.match(/^(BEGIN|COMMIT);$/gm)).toEqual(['BEGIN;', 'COMMIT;'])
    expect(MIGRATION).toContain('NOT APPLIED when this file was committed')
  })

  it('changes no row: outside the function it only drops four policies, changes rules and adds two indexes', () => {
    expect(statements).not.toMatch(/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP TABLE|DROP COLUMN)\b/)
    expect(statements.match(/^DROP POLICY "Public read access" ON public\.(courses|course_chapters|course_lessons|course_lesson_articles);$/gm)).toHaveLength(4)
    expect(statements.match(/^CREATE UNIQUE INDEX (content_sources_one_address|media_items_one_file) /gm)).toHaveLength(2)
    expect(statements).not.toMatch(/GRANT [A-Z, ]+ ON (TABLE )?public\.\w+ TO (anon|authenticated|PUBLIC)/)
  })

  it('keeps the restore function as it was but for one guard, for the role the site uses only', () => {
    const body = bodyOf(partB).split('\n')
    const old = bodyOf(readFileSync(join(process.cwd(), 'migrations', '0027_admin_recycle_bin.sql'), 'utf8')).split('\n')
    expect(old.length).toBeGreaterThan(30)
    expect(old.every((line) => body.includes(line))).toBe(true)
    const added = body.filter((line) => !old.includes(line))
    expect(added[0]).toBe('  blocked boolean;')
    expect(added).toContain("    RAISE EXCEPTION 'recycle bin item belongs to a planned course' USING ERRCODE = 'P0001';")
    expect(added.join('\n')).toContain("s.r ->> 'status' IN ('lesson-draft', 'lesson')")
    expect(added.join('\n')).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/)
    expect(LESSON_STATUSES).toEqual(['lesson-draft', 'lesson'])
    expect(partB).toContain('SECURITY INVOKER\nSET search_path = public, pg_temp')
    expect(partB).toContain('REVOKE ALL ON FUNCTION public.admin_recycle_restore(uuid) FROM PUBLIC, anon, authenticated;')
    expect(partB).toContain('GRANT EXECUTE ON FUNCTION public.admin_recycle_restore(uuid) TO service_role;')
  })

  it("the refusal reaches the admin as the bin's own sentence for that code", () => {
    expect(restoreMessage('P0001')).toBe('Cannot restore: this item has already been restored, or it holds something that cannot be restored here.')
  })
})

// ── The planner release (migrations/0062): what the second reader of the gate found ──

describe('migration 0062 (the course planner)', () => {
  const MIGRATION = readFileSync(join(process.cwd(), 'migrations', '0062_course_planner.sql'), 'utf8')
  const partB = MIGRATION.slice(MIGRATION.indexOf('\nBEGIN;\n') + 1)
  const bodies = Array.from(partB.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.(\w+)\([\s\S]*?AS \$fn\$([\s\S]*?)\$fn\$;/g)).map((m) => ({ name: m[1], body: m[2] }))
  const statements = partB.replace(/\$fn\$[\s\S]*?\$fn\$/g, '').replace(/\$\$[\s\S]*?\$\$/g, '')

  it('is the file that was proven on PostgreSQL 16 and 17 (a change here needs the proofs again)', () => {
    expect(createHash('sha256').update(MIGRATION).digest('hex').slice(0, 16)).toBe('ae940406721f3fdf')
  })

  it('is one transaction with short waits, and says it is not applied by being committed', () => {
    expect(partB.startsWith("BEGIN;\nSET LOCAL lock_timeout = '3s';\nSET LOCAL statement_timeout = '30s';\n")).toBe(true)
    expect(partB.trimEnd().endsWith("NOTIFY pgrst, 'reload schema';\n\nCOMMIT;")).toBe(true)
    expect(MIGRATION.match(/^(BEGIN|COMMIT);$/gm)).toEqual(['BEGIN;', 'COMMIT;'])
    expect(MIGRATION).toContain('NOT APPLIED when this file was committed')
  })

  it('changes no row and opens nothing to a browser role: two tables, one rule, nine functions, five triggers', () => {
    expect(statements.replace(/^CREATE TRIGGER .*$/gm, '').replace(/ ON DELETE RESTRICT/g, '')).not.toMatch(/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP TABLE|DROP COLUMN|DROP POLICY|CREATE POLICY)\b/)
    expect(statements.match(/^CREATE TABLE public\.(course_plans|course_sources) \($/gm)).toHaveLength(2)
    expect(statements).toContain("ADD CONSTRAINT courses_planned_not_published CHECK (kind IS NULL OR status IS DISTINCT FROM 'published');")
    expect(statements.match(/^CREATE TRIGGER course_system_stop BEFORE INSERT OR UPDATE OR DELETE ON public\.(courses|course_chapters|course_lessons|course_lesson_articles|articles) FOR EACH ROW EXECUTE FUNCTION public\.course_system_stop\(\);$/gm)).toHaveLength(5)
    expect(bodies.map((b) => b.name)).toEqual(['course_system_stop', 'course_plan_create', 'course_plan_update', 'course_plan_delete', 'course_design_save', 'course_design_approve', 'course_source_add', 'course_source_remove', 'admin_recycle_restore'])
    expect(partB.match(/SECURITY INVOKER\nSET search_path = public, pg_temp/g)).toHaveLength(9)
    expect(partB).not.toMatch(/SECURITY DEFINER/)
    expect(partB).not.toMatch(/TO (anon|authenticated|PUBLIC)\b/)
    expect(partB).toContain("EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);")
  })

  it('every function of the course system sets its mark for its own transaction only, and the stops read it', () => {
    for (const { name, body } of bodies.filter((b) => b.name.startsWith('course_') && b.name !== 'course_system_stop')) {
      expect(body.includes("PERFORM set_config('ab.course_system', 'on', true);"), name).toBe(true)
    }
    const stop = bodies[0].body
    expect(stop).toContain("coalesce(current_setting('ab.course_system', true), '') = 'on'")
    expect(stop.match(/USING ERRCODE = 'CS001'/g)?.length).toBeGreaterThanOrEqual(10)
    expect(partB).not.toMatch(/set_config\('ab\.course_system', 'on', false\)/)
    expect(LESSON_STATUSES).toEqual(['lesson-draft', 'lesson'])
    expect(stop.match(/IN \('lesson-draft', 'lesson'\)/g)?.length).toBeGreaterThanOrEqual(4)
  })

  it('keeps the restore function of 0061 but for the three changes: no case in ids, a saved link of a lesson item, a code of its own', () => {
    const old = (/AS \$fn\$([\s\S]*?)\$fn\$;/.exec(readFileSync(join(process.cwd(), 'migrations', '0061_course_system_gate.sql'), 'utf8'))?.[1] ?? '').split('\n')
    const body = bodies[8].body.split('\n')
    expect(old.length).toBeGreaterThan(60)
    const gone = old.filter((line) => !body.includes(line))
    const added = body.filter((line) => !old.includes(line))
    expect(gone).toHaveLength(6)
    expect(gone.filter((line) => line.includes("s.r ->> '")).length).toBe(4)
    expect(added.filter((line) => line.includes("lower(s.r ->> '")).length).toBe(5)
    expect(added).toContain("    RAISE EXCEPTION 'recycle bin item belongs to a planned course' USING ERRCODE = 'CS002';")
    expect(added.join('\n')).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/)
  })

  it('the three codes are the ones the site answers, each with its sentence', () => {
    expect([COURSE_SYSTEM_STOP, RESTORE_PLANNED, COURSE_SYSTEM_REFUSED]).toEqual(['CS001', 'CS002', 'CS003'])
    expect(restoreMessage('CS002')).toBe('Cannot restore: this item belongs to a course planned in the course system, so it is never restored here. Trying again will not work.')
    expect(restoreMessage('P0001')).toBe('Cannot restore: this item has already been restored, or it holds something that cannot be restored here.')
    expect(partB.match(/USING ERRCODE = 'CS003'/g)?.length).toBeGreaterThanOrEqual(4)
  })
})

// ── The planner release: the pickers, the publish route and the link writer never reach a lesson item ──

describe('lesson items are left out of what the older tools list, link and publish against', () => {
  const FILTER = 'or=(status.is.null,status.not.in.(lesson-draft,lesson))'

  it('the filter keeps a row with no status and every ordinary word', () => {
    expect(NOT_A_LESSON_ITEM).toBe('status.is.null,status.not.in.(lesson-draft,lesson)')
    expect(['published', 'draft', 'archived'].map(isOrdinaryArticleStatus)).toEqual([true, true, true])
    expect(['lesson', 'lesson-draft', 'Lesson', 'Published', '', null, undefined, 1].map(isOrdinaryArticleStatus)).toEqual(Array(8).fill(false))
  })

  it('the admin article search asks for no lesson item, and still lists what it finds', async () => {
    network.rows = { articles: [article('published')] }
    const res = await answer(await (await api('articles/search/route.ts')).GET(request('GET', 'articles/search?q=tax'), { params: {} }))
    expect(res.status).toBe(200)
    expect((res.body.articles as Row[]).length).toBe(1)
    expect(network.calls[0].query).toContain(FILTER)
  })

  it('the admin article search answers one fixed sentence when the read fails, never a database message', async () => {
    network.fail = failOn('GET', 'articles')
    const res = await answer(await (await api('articles/search/route.ts')).GET(request('GET', 'articles/search?q=tax'), { params: {} }))
    expect(res).toEqual({ status: 500, body: { error: 'Could not search the articles. Please try again.' } })
    expect(JSON.stringify(res.body)).not.toContain('database detail')
  })

  it.each(['AB-ART-00001', 'deferred-tax', '4521'])("the Course Factory's article lookup asks for no lesson item (%s)", async (id) => {
    network.rows = { articles: [article('published')] }
    const res = await (await api('course-factory/fetch-article/route.ts')).GET(request('GET', `course-factory/fetch-article?id=${id}`), { params: {} })
    expect(res.status).toBe(200)
    expect(network.calls[0].query).toContain(FILTER)
  })

  it('the practice link is never replaced on a lesson item', async () => {
    const supabase = getServerSupabase('admin')
    expect(await replaceArticleLink(supabase, 'deferred-tax', 'old-set', 'new-set')).toBe(true)
    const call = network.calls[0]
    expect(`${call.method} ${call.table}`).toBe('PATCH articles')
    expect(call.query).toContain(FILTER)
    expect(call.query).toContain('slug=eq.deferred-tax')
  })

  it('a practice set is published against an article found by its content ID only when it is no lesson item', () => {
    const source = readFileSync(join(process.cwd(), `app/api/${ADMIN}/questions/publish/route.ts`), 'utf8')
    expect(source).toContain("? articles.eq('content_id', contentRef).or(NOT_A_LESSON_ITEM)")
    expect(source).toContain(": articles.eq('slug', articleRef).eq('status', 'published')")
  })

  it.each([undefined, null, 'published', 'draft', 'archived'])('article publish still takes the status %s', async (status) => {
    const res = await (await api('articles/publish/route.ts')).POST(
      request('POST', 'articles/publish', { article: { title: 'Title', content: 'Body', slug: 'title', ...(status === undefined ? {} : { status }) } }),
      { params: {} },
    )
    expect(res.status).not.toBe(400)
  })

  it.each(['Lesson', 'LESSON-DRAFT', ' lesson', 'live'])('article publish refuses the unknown status "%s" before anything is read or written', async (status) => {
    const res = await (await api('articles/publish/route.ts')).POST(
      request('POST', 'articles/publish', { article: { title: 'Title', content: 'Body', slug: 'title', status } }),
      { params: {} },
    )
    expect(await answer(res)).toEqual({ status: 400, body: { error: 'The status must be published, draft or archived. Nothing was published.' } })
    expect(lines()).toEqual([])
  })
})
