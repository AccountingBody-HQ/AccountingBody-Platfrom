import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'
import {
  COURSE_KIND_PLANNED,
  COURSE_SYSTEM_MESSAGES,
  LESSON_STATUSES,
  LESSON_STATUS_DRAFT,
  LESSON_STATUS_LIVE,
  TIE_REFUSED,
  isLessonStatus,
  isPlannedCourse,
} from './course-kinds'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'
import { DELETE_FAILED, dropBinCopy } from './recycle-bin'

// Release A1 of the course system (migrations/0060): the new records.
// - The two old course writers (the Course Factory's save and the course
//   editor) refuse a planned course on the server, before any write.
// - The three deletes that the new records can block (a course from either
//   screen, an article) answer with a sentence, and the recycle bin copy kept
//   just before is removed again, because nothing was deleted.
// The routes run with real supabase-js clients from the factory; only the
// network is fake. Each request is recorded as "METHOD table" with its query.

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
// The removal of ONE copy by its id (the 90-day clean-up deletes by date instead).
const copyRemovals = () => network.calls.filter((c) => c.method === 'DELETE' && c.table === 'admin_recycle_bin' && c.query.includes(`id=eq.${BIN}`))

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

const PLANNED = { error: COURSE_SYSTEM_MESSAGES.plannedCourse }
const course = { id: ID, title: 'Tax basics', slug: 'tax', status: 'published', show_on_sites: ['ab'] }
const courseRows = (kind?: unknown) => ({
  courses: [kind === undefined ? course : { ...course, kind }],
  course_chapters: [{ id: CHAPTER, course_id: ID, chapter_title: 'One', chapter_order: 1 }],
  course_lessons: [{ id: LESSON, chapter_id: CHAPTER, course_id: ID, title: 'Old', slug: 'tax-ch1-l1', lesson_order: 1 }],
  course_lesson_articles: [{ id: BIN, lesson_id: LESSON, article_id: ARTICLE, article_order: 1 }],
})

// ── The words ───────────────────────────────────────────────────────────────

describe('the course system words (lib/course-kinds.ts)', () => {
  it('holds the three words once', () => {
    expect([COURSE_KIND_PLANNED, LESSON_STATUS_DRAFT, LESSON_STATUS_LIVE]).toEqual(['planned', 'lesson-draft', 'lesson'])
    expect(LESSON_STATUSES).toEqual(['lesson-draft', 'lesson'])
    expect(TIE_REFUSED).toBe('23503')
  })

  it.each([
    [{ kind: 'planned' }, true],
    [{ kind: null }, false],
    [{ kind: '' }, false],
    [{ kind: 'Planned' }, false],
    [{ kind: ' planned' }, false],
    [{ title: 'a course read before the column existed' }, false],
    [{ status: 'planned' }, false],
    [null, false],
    [undefined, false],
    ['planned', false],
    [['planned'], false],
  ])('a planned course is only a row whose kind is the word: %j → %s', (row, expected) => {
    expect(isPlannedCourse(row)).toBe(expected)
  })

  it('a lesson status is one of the two words, and never a word a public reader shows', () => {
    expect(['lesson-draft', 'lesson'].map(isLessonStatus)).toEqual([true, true])
    expect(['published', 'draft', 'archived', 'Lesson', '', null, undefined, 1].map(isLessonStatus)).toEqual(Array(8).fill(false))
    expect(LESSON_STATUSES as readonly string[]).not.toContain('published')
  })

  it('every sentence says that nothing happened, names no table and no code', () => {
    for (const sentence of Object.values(COURSE_SYSTEM_MESSAGES)) {
      expect(sentence).toMatch(/Nothing was (changed|deleted|published)\.$/)
      expect(sentence).not.toMatch(/[_{}<>]|\d{3}|database|table|constraint|kind/i)
    }
    expect(Object.keys(COURSE_SYSTEM_MESSAGES)).toEqual([
      'plannedCourse', 'courseHasFiles', 'courseFilesUnread', 'courseHasDesign', 'articleInUse',
      // the gate release (lib/mg1-course-gate.test.ts)
      'lessonItem', 'lessonItemDelete', 'articleInPlannedCourse', 'lessonStatusByHand', 'lessonItemLink', 'courseCheckFailed',
      // the planner release (migrations/0062)
      'plannedCourseDelete', 'lessonStatusPublish', 'keptByCourseSystem',
    ])
  })
})

// ── The course editor ───────────────────────────────────────────────────────

const edit = (body: Row) => async () =>
  (await api('courses/[courseId]/route.ts')).PATCH(request('PATCH', `courses/${ID}`, body), { params: Promise.resolve({ courseId: ID }) })

const ACTIONS: Row[] = [
  { action: 'update_metadata', title: 'New title', status: 'published' },
  { action: 'add_notes', articleIds: [ARTICLE], place: { into: 'new-lesson', chapterId: CHAPTER } },
  { action: 'update_chapter', chapterId: CHAPTER, chapter_title: 'Renamed' },
  { action: 'add_chapter' },
  { action: 'delete_chapter', chapterId: CHAPTER },
  { action: 'reorder_chapters', orderedIds: [CHAPTER] },
  { action: 'update_lesson', lessonId: LESSON, title: 'Renamed' },
  { action: 'add_lesson', chapterId: CHAPTER, title: 'New lesson' },
  { action: 'delete_lesson', lessonId: LESSON },
  { action: 'reorder_lessons', chapterId: CHAPTER, orderedIds: [LESSON] },
  { action: 'add_article', lessonId: LESSON, articleId: ARTICLE },
  { action: 'remove_article', lessonId: LESSON, articleId: ARTICLE },
  { action: 'reorder_articles', lessonId: LESSON, orderedIds: [ARTICLE] },
]

describe('the course editor and a planned course', () => {
  it('lists every action the editor has', () => {
    const source = readFileSync(join(process.cwd(), `app/api/${ADMIN}/courses/[courseId]/route.ts`), 'utf8')
    const inCode = Array.from(source.matchAll(/if \(action === '([a-z_]+)'\)/g), (m) => m[1])
    expect(ACTIONS.map((a) => a.action)).toEqual(inCode)
    expect(inCode).toHaveLength(13)
  })

  it.each(ACTIONS)('refuses $action on a planned course: one read, the sentence, nothing written', async (body) => {
    network.rows = courseRows('planned')
    const res = await edit(body)()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(PLANNED)
    expect(lines()).toEqual(['GET courses'])
  })

  it.each(ACTIONS)('goes on with $action on a course as before', async (body) => {
    // A draft: the last note of a published course is not taken out (CS3, lib/course-build.test.ts).
    const rows = courseRows(null)
    network.rows = { ...rows, courses: rows.courses.map((c) => ({ ...c, status: 'draft' })), articles: [{ id: ARTICLE, title: 'Note', status: 'published' }] }
    const res = await edit(body)()
    expect(res.status).toBe(200)
    expect(lines()[0]).toBe('GET courses')
    expect(writes().length).toBeGreaterThan(0)
  })

  it('goes on when the row has no kind at all (a database before the column exists)', async () => {
    network.rows = courseRows()
    const res = await edit({ action: 'update_chapter', chapterId: CHAPTER, chapter_title: 'Renamed' })()
    expect(res.status).toBe(200)
    expect(lines()).toEqual(['GET courses', 'PATCH course_chapters'])
  })

  it('reads the whole row by the course id, so a missing column cannot fail the read', async () => {
    network.rows = courseRows(null)
    await edit({ action: 'add_chapter' })()
    expect(network.calls[0].query).toBe(`?select=*&id=eq.${ID}`)
  })

  it('changes nothing when the course cannot be read', async () => {
    network.rows = courseRows(null)
    network.fail = (call) => call.method === 'GET' && call.table === 'courses'
    const res = await edit({ action: 'update_metadata', title: 'New title' })()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'Could not check this course. Nothing was changed.' })
    expect(lines()).toEqual(['GET courses'])
  })

  it('keeps the answer for an unknown action', async () => {
    network.rows = courseRows(null)
    const res = await edit({ action: 'rename_everything' })()
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Unknown action' })
    expect(writes()).toEqual([])
  })
})

// ── The three deletes the new records can block ─────────────────────────────

type DeleteCase = { name: string; call: () => Promise<Response>; rows: Record<string, Row[]>; target: string; sentence: string }

const DELETES: DeleteCase[] = [
  {
    name: 'course delete (course editor)',
    call: async () => (await api('courses/[courseId]/route.ts')).DELETE(request('DELETE', `courses/${ID}`), { params: Promise.resolve({ courseId: ID }) }),
    rows: courseRows(null),
    target: 'courses',
    sentence: COURSE_SYSTEM_MESSAGES.courseHasDesign,
  },
  {
    name: 'article delete',
    call: async () =>
      (await api('articles/[articleId]/route.ts')).DELETE(request('DELETE', `articles/${ARTICLE}`), { params: Promise.resolve({ articleId: ARTICLE }) }),
    // An ordinary article: a lesson of a planned course is refused before any copy (lib/mg1-course-gate.test.ts).
    rows: { articles: [{ id: ARTICLE, title: 'Deferred tax', slug: 'deferred-tax', status: 'published' }] },
    target: 'articles',
    sentence: COURSE_SYSTEM_MESSAGES.articleInUse,
  },
]

// ── CF1: a course that still has files for its learners is not deleted ──────

describe('CF1: the delete of a course that has files', () => {
  const del = async () => (await api('courses/[courseId]/route.ts')).DELETE(request('DELETE', `courses/${ID}`), { params: Promise.resolve({ courseId: ID }) })
  it('is refused before any copy is kept and before anything is deleted, with the sentence that says what to do first', async () => {
    network.rows = { ...courseRows(null), course_files: [{ id: 'f1' }] }
    const res = await del()
    expect([res.status, await res.json()]).toEqual([409, { error: COURSE_SYSTEM_MESSAGES.courseHasFiles }])
    expect(writes()).toEqual([])
    // The files are asked for by the course, and one row is enough.
    expect(network.calls.filter(c => c.table === 'course_files').map(c => c.query)).toEqual([expect.stringMatching(/course_id=eq\.[0-9a-f-]{36}.*limit=1/)])
    expect(COURSE_SYSTEM_MESSAGES.courseHasFiles).toBe('This course has files for its learners. Delete them first, in “The files of the course” on this screen: a deleted course can be brought back, a deleted file cannot. Nothing was deleted.')
  })
  it('SM1: a file that a colleague added while the copy was made keeps the course, and the copy goes again', async () => {
    network.rows = courseRows(null)
    network.fail = (call) => { if (call.method === 'POST' && call.table === 'admin_recycle_bin') network.rows.course_files = [{ id: 'f1' }]; return false }
    const res = await del()
    expect([res.status, await res.json()]).toEqual([409, { error: COURSE_SYSTEM_MESSAGES.courseHasFiles }])
    expect(lines()).not.toContain('DELETE courses'); expect(copyRemovals()).toHaveLength(1)
  })
  it('SM1: when that second look fails the course stays too', async () => {
    let looks = 0
    network.rows = courseRows(null)
    network.fail = (call) => call.table === 'course_files' && ++looks === 2
    const res = await del()
    expect([res.status, await res.json()]).toEqual([500, { error: COURSE_SYSTEM_MESSAGES.courseFilesUnread }])
    expect(lines()).not.toContain('DELETE courses'); expect(copyRemovals()).toHaveLength(1)
  })
  it('a course with no file is deleted as before', async () => {
    network.rows = courseRows(null)
    const res = await del()
    expect(res.status).toBe(200)
    expect(lines()).toContain('DELETE courses')
  })
  it('when the files cannot be read the course stays, and that is said', async () => {
    network.rows = courseRows(null)
    network.fail = (call) => call.table === 'course_files'
    const res = await del()
    expect([res.status, await res.json()]).toEqual([500, { error: COURSE_SYSTEM_MESSAGES.courseFilesUnread }])
    expect(writes()).toEqual([])
  })
})

describe('a delete that a course system record blocks', () => {
  it.each(DELETES)('$name: answers the sentence and removes the copy it had just kept', async (c) => {
    network.rows = c.rows
    network.failCode = TIE_REFUSED
    network.fail = (call) => call.method === 'DELETE' && call.table === c.target
    const res = await c.call()
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body).toEqual({ error: c.sentence })
    expect(JSON.stringify(body)).not.toMatch(/database detail|still referenced|23503/)
    const order = lines()
    const copied = order.indexOf('POST admin_recycle_bin')
    const refused = order.lastIndexOf(`DELETE ${c.target}`)
    expect(copied).toBeGreaterThan(-1)
    expect(refused).toBeGreaterThan(copied)
    expect(copyRemovals()).toHaveLength(1)
    expect(network.calls.indexOf(copyRemovals()[0])).toBeGreaterThan(refused)
  })

  it.each(DELETES)('$name: still answers the sentence when the copy cannot be removed', async (c) => {
    network.rows = c.rows
    network.failCode = TIE_REFUSED
    network.fail = (call) => call.method === 'DELETE' && (call.table === c.target || call.query.includes(`id=eq.${BIN}`))
    const res = await c.call()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: c.sentence })
  })

  it.each(DELETES)('$name: any other failure keeps the plain answer and the copy, as before', async (c) => {
    network.rows = c.rows
    network.fail = (call) => call.method === 'DELETE' && call.table === c.target
    const res = await c.call()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: DELETE_FAILED })
    expect(copyRemovals()).toEqual([])
  })

  it.each(DELETES)('$name: a delete that works keeps its copy and names it, as before', async (c) => {
    network.rows = c.rows
    const res = await c.call()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ success: true, binId: BIN })
    expect(copyRemovals()).toEqual([])
  })

  // FINDINGS NZZZZZZN point 1 (the planner release): MG1 left this open — a planned course with no design could be deleted here.
  it.each([DELETES[0]])('$name: a planned course is refused before any copy, and nothing is written', async ({ call }) => {
    network.rows = courseRows('planned')
    const res = await call()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: COURSE_SYSTEM_MESSAGES.plannedCourseDelete })
    expect(lines().filter((line) => !line.startsWith('GET'))).toEqual([])
  })

  it.each([DELETES[0]])('$name: an ordinary course is still deleted, and the course system rows that named it are cleared', async ({ call }) => {
    network.rows = courseRows(null)
    const res = await call()
    expect(res.status).toBe(200)
    expect(lines().slice(-3)).toEqual(['DELETE courses', 'DELETE content_family_links', 'DELETE production_jobs'])
  })

  it('the copy of a course holds its kind (the restore function reads it, and refuses a planned one)', async () => {
    network.rows = courseRows(null)
    await DELETES[0].call()
    const bin = network.calls.find((c) => c.method === 'POST' && c.table === 'admin_recycle_bin')?.body as Row
    const kept = (bin.payload as Record<string, Row[]>).courses[0]
    expect('kind' in kept).toBe(true)
    expect(kept.kind).toBeNull()
  })
})

describe('dropBinCopy', () => {
  const client = (remove: () => unknown) => ({ from: () => ({ delete: () => ({ eq: remove }) }) }) as never

  it('removes one copy by its id', async () => {
    const seen: unknown[] = []
    await dropBinCopy({ from: (t: string) => ({ delete: () => ({ eq: (c: string, v: string) => (seen.push(t, c, v), { error: null }) }) }) } as never, BIN)
    expect(seen).toEqual(['admin_recycle_bin', 'id', BIN])
  })

  it.each([
    ['the database answers an error', () => ({ error: { code: '57014', message: 'database detail' } })],
    ['the request throws', () => { throw new Error('network detail') }],
  ])('never throws and logs a short code only when %s', async (_name, remove) => {
    await expect(dropBinCopy(client(remove), BIN)).resolves.toBeUndefined()
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls)
    expect(logged).toContain('recycle bin: unused copy not removed')
    expect(logged).not.toMatch(/detail/)
  })
})

// ── Migration 0060 ──────────────────────────────────────────────────────────

const MIGRATION = readFileSync(join(process.cwd(), 'migrations', '0060_course_system_records.sql'), 'utf8')
const sha16 = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16)

/** Part B as `sed -n '/^BEGIN;/,/^COMMIT;/p'` extracts it. */
function partB(text: string): string {
  const all = text.split('\n')
  const start = all.findIndex((l) => /^BEGIN;/.test(l))
  const end = all.findIndex((l, i) => i > start && /^COMMIT;/.test(l))
  return all.slice(start, end + 1).join('\n') + '\n'
}

const NEW_TABLES = ['course_designs', 'content_sources', 'content_source_uses', 'media_items', 'content_family_links', 'production_jobs']

describe('migration 0060 (the course system records)', () => {
  const b = partB(MIGRATION)

  it('is the reviewed file with the reviewed Part B', () => {
    expect(sha16(MIGRATION)).toBe('535bed119c431f39')
    expect(MIGRATION.split('\n').length - 1).toBe(270)
    expect(sha16(b)).toBe('fe68c9b0153ae798')
    expect(b.split('\n').length - 1).toBe(187)
    expect(b.match(/^BEGIN;$/gm)).toHaveLength(1)
    expect(b.match(/^COMMIT;$/gm)).toHaveLength(1)
  })

  it('adds one column to courses that allows empty, with the planned word of the code', () => {
    expect(b).toContain('  ADD COLUMN kind text,\n')
    expect(b).toContain(`  ADD CONSTRAINT courses_kind_known CHECK (kind IS NULL OR kind = '${COURSE_KIND_PLANNED}');`)
    expect(b.match(/ADD COLUMN/g)).toHaveLength(1)
    expect(b).not.toMatch(/^\s*UPDATE /m)
    expect(b).not.toMatch(/ALTER TABLE public\.(articles|course_chapters|course_lessons|course_lesson_articles)\b/)
  })

  it('makes the six tables, each for the server only, with row security and no policy', () => {
    expect(Array.from(b.matchAll(/^CREATE TABLE public\.([a-z_]+) \($/gm), (m) => m[1])).toEqual(NEW_TABLES)
    // One loop over the six names: row security on, every right taken away, then the four data rights for the server.
    expect(b).toContain(
      [
        `  FOREACH t IN ARRAY ARRAY[${NEW_TABLES.map((t) => `'${t}'`).join(', ')}] LOOP`,
        "    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);",
        "    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);",
        "    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);",
        '  END LOOP;',
      ].join('\n'),
    )
    expect(b.match(/GRANT /g)).toHaveLength(1)
    expect(b.match(/ENABLE ROW LEVEL SECURITY/g)).toHaveLength(1)
    expect(b).not.toMatch(/CREATE POLICY/)
    expect(b).toContain("NOTIFY pgrst, 'reload schema';")
  })

  it('never deletes a record with its parent: every tie is RESTRICT, and none goes to a chapter or a lesson', () => {
    const ties = Array.from(b.matchAll(/REFERENCES public\.([a-z_]+)\(id\) ON DELETE (\w+)/g), (m) => `${m[1]} ${m[2]}`)
    expect(ties).toEqual(['courses RESTRICT', 'content_sources RESTRICT', 'articles RESTRICT', 'articles RESTRICT'])
    expect(b.match(/REFERENCES/g)).toHaveLength(4)
    expect(b).not.toMatch(/CASCADE/)
  })

  it('stops itself on a second run and guards the restore function it relies on', () => {
    expect(b).toContain("RAISE EXCEPTION 'c60_stop: public.% already exists', t;")
    expect(b).toContain("RAISE EXCEPTION 'c60_stop: the column courses.kind already exists';")
    expect(b).toContain("RAISE EXCEPTION 'c60_stop: the recycle bin restore function is not the one this change was designed against';")
    expect(b).toContain('ce2372c4d0e2091acc39b9afc4bf73f9')
    expect(b).toContain("SET LOCAL lock_timeout = '3s';")
  })

  it('keeps the read-only check and the undo as comments only', () => {
    const outside = MIGRATION.replace(b, '')
    expect(outside.split('\n').filter((l) => l.trim() !== '' && !l.startsWith('--'))).toEqual([])
    expect(MIGRATION.slice(MIGRATION.indexOf('Part C'))).toContain('-- ALTER TABLE public.courses DROP CONSTRAINT courses_kind_known, DROP COLUMN kind;')
    expect(MIGRATION.split('\n').filter((l) => /^\s*DROP /.test(l))).toEqual([])
  })

  it('says NOT APPLIED and holds no personal data column for a learner', () => {
    expect(MIGRATION).toContain('NOT APPLIED when this file was committed.')
    expect(MIGRATION).toContain('No media file and no learner data is kept in any of them.')
    expect(b).not.toMatch(/\b(email|e_mail|phone|ip_address|user_id|learner|visitor)\b/i)
  })
})
