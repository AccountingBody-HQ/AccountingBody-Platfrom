// CS1: the Courses screen's own routes and the building of a course from our notes. Real supabase-js clients; only the
// network is fake: a small table store that answers the reads, writes and deletes these routes make.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'
import { NOTES_AT_ONCE, UUID_RE, addressOf, courseFields, noteNames, rowKeyOf } from './course-build'
import { LAST_NOTE_OF_A_COURSE } from './course-guards'
import { COURSE_GONE, COURSE_SYSTEM_MESSAGES } from './course-kinds'
import { placeOf } from '../components/courses/AddNotes'

vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))
const tags = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, unstable_noStore: () => {}, revalidateTag: (t: string) => { tags.list.push(t) }, revalidatePath: () => {} }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }))
vi.stubEnv('ADMIN_PATH', undefined)
const ADMIN = getAdminPath()
vi.unstubAllEnvs()

type Row = Record<string, unknown>
type Call = { method: string; table: string; params: URLSearchParams; body: unknown }
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const COURSE = uuid(1), CH1 = uuid(11), CH2 = uuid(12), L1 = uuid(21), N1 = uuid(31), N2 = uuid(32), N3 = uuid(33), LESSON_ITEM = uuid(34), OTHER_CH = uuid(19), OTHER_L = uuid(29)
let db: Record<string, Row[]>, calls: Call[], fail: (c: Call) => boolean, made: number, code: string

const fits = (row: Row, params: URLSearchParams): boolean =>
  Array.from(params).every(([key, value]) => {
    if (['select', 'order', 'limit', 'offset', 'columns', 'or'].includes(key)) return true
    if (value.startsWith('eq.')) return String(row[key]) === value.slice(3)
    // As the database does: an empty value is equal to nothing, and different from nothing. A row of these tests that names no text holds one.
    if (value.startsWith('neq.')) return row[key] === undefined || (row[key] !== null && String(row[key]) !== value.slice(4))
    if (value.startsWith('in.(')) return value.slice(4, -1).split(',').map((v) => v.replace(/^"|"$/g, '')).includes(String(row[key]))
    throw new Error(`the fake store does not know ${key}=${value}`)
  })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fake: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  const call: Call = { method: init?.method ?? 'GET', table: url.pathname.replace('/rest/v1/', ''), params: url.searchParams, body: init?.body ? JSON.parse(String(init.body)) : undefined }
  calls.push(call)
  if (fail(call)) return json({ code, message: 'database detail', details: null, hint: null }, 500)
  const rows = (db[call.table] ??= [])
  const headers = new Headers(init?.headers)
  if (call.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': `*/${rows.filter((r) => fits(r, call.params)).length}` } })
  const back = (list: Row[]) => (headers.get('accept') ?? '').includes('vnd.pgrst.object') ? (list.length === 1 ? json(list[0]) : json({ code: 'PGRST116', details: `Results contain ${list.length} rows`, hint: null, message: '' }, 406)) : json(list)
  const here = rows.filter((r) => fits(r, call.params) && (!call.params.get('or') || !String(r.status).startsWith('lesson')))
  if (call.method === 'GET') {
    const [by, way] = (call.params.get('order') ?? '').split('.')
    const sorted = by ? [...here].sort((a, b) => (Number(a[by]) - Number(b[by])) * (way === 'desc' ? -1 : 1)) : here
    return back(sorted.slice(0, Number(call.params.get('limit') ?? 1000)))
  }
  if (call.method === 'POST') {
    // As PostgREST does: a row that lacks a column another row of the same insert names gets an empty one, not the default.
    if (Array.isArray(call.body) && call.body.some((r) => 'id' in (r as Row)) && !call.body.every((r) => 'id' in (r as Row))) return json({ code: '23502', message: 'null value', details: null, hint: null }, 400)
    const list = (Array.isArray(call.body) ? call.body : [call.body]).map((r) => ({ id: uuid(100 + made++), ...(r as Row) }))
    if (list.some((r) => rows.some((x) => x.id === r.id))) return json({ code: '23505', message: 'duplicate key', details: null, hint: null }, 409)
    rows.push(...list)
    // The database gives no promise about the order of the rows it answers with.
    return (headers.get('prefer') ?? '').includes('return=representation') ? back([...list].reverse()) : new Response(null, { status: 201 })
  }
  if (call.method === 'PATCH') { here.forEach((r) => Object.assign(r, call.body)); return (headers.get('prefer') ?? '').includes('return=representation') ? back(here) : new Response(null, { status: 204 }) }
  const gone = new Set(here.map((r) => r.id))
  db[call.table] = rows.filter((r) => !gone.has(r.id))
  if (call.table === 'course_chapters') { const ls = db.course_lessons.filter((l) => gone.has(l.chapter_id)).map((l) => l.id); db.course_lessons = db.course_lessons.filter((l) => !ls.includes(l.id)); db.course_lesson_articles = db.course_lesson_articles.filter((k) => !ls.includes(k.lesson_id as string)) }
  return new Response(null, { status: 204 })
}

type Handler = (req: NextRequest, context: { params: unknown }) => Promise<Response>
const api = (path: string): Promise<Record<string, Handler>> => import(/* @vite-ignore */ join(process.cwd(), `app/api/${ADMIN}/${path}`))
let session = ''
const request = (method: string, path: string, body?: unknown) =>
  new NextRequest(`https://accountingbody.com/api/${TEST_ADMIN_PATH}/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', cookie: `${ADMIN_SESSION_COOKIE}=${session}` } })
const answer = async (res: Response) => ({ status: res.status, body: (await res.json()) as Row })
const create = async (body: unknown) => answer(await (await api('courses/route.ts')).POST(request('POST', 'courses', body), { params: {} }))
const look = async (typed: string) => answer(await (await api('courses/route.ts')).GET(request('GET', `courses?notes=${encodeURIComponent(typed)}`), { params: {} }))
const context = (id = COURSE) => ({ params: Promise.resolve({ courseId: id }) })
const edit = async (body: unknown, id = COURSE) => answer(await (await api('courses/[courseId]/route.ts')).PATCH(request('PATCH', `courses/${id}`, body), context(id)))
const read = async (id = COURSE) => answer(await (await api('courses/[courseId]/route.ts')).GET(request('GET', `courses/${id}`), context(id)))
const notes = (articleIds: unknown, place: unknown) => edit({ action: 'add_notes', articleIds, place })
const writes = () => calls.filter((c) => c.method !== 'GET' && c.method !== 'HEAD').map((c) => `${c.method} ${c.table}`)
const outline = () => [...db.course_chapters].filter((c) => c.course_id === COURSE).sort((a, b) => Number(a.chapter_order) - Number(b.chapter_order)).map((c) => [c.chapter_title,
  ...db.course_lessons.filter((l) => l.chapter_id === c.id).sort((a, b) => Number(a.lesson_order) - Number(b.lesson_order)).map((l) => [l.title, ...db.course_lesson_articles.filter((k) => k.lesson_id === l.id).sort((a, b) => Number(a.article_order) - Number(b.article_order)).map((k) => k.article_id)])])

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(fake))
  for (const [k, v] of [['NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co'], ['SUPABASE_SECRET_KEY', 'test-key'], ['ADMIN_PATH', TEST_ADMIN_PATH], ['ADMIN_SECRET', TEST_ADMIN_SECRET], ['ADMIN_SESSION_SECRET', TEST_SESSION_SECRET]]) vi.stubEnv(k, v)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  session = await signTestSession()
  calls = []; fail = () => false; made = 0; code = 'XX000'; tags.list = []
  db = {
    courses: [{ id: COURSE, title: 'Tax', slug: 'tax', description: 'Old', level: 'beginner', status: 'draft', is_featured: false, show_on_sites: ['ab'], canonical_owner: 'accountingbody', platform: 'ab', kind: null }],
    course_chapters: [{ id: CH1, course_id: COURSE, chapter_title: 'One', chapter_order: 1 }, { id: CH2, course_id: COURSE, chapter_title: 'Two', chapter_order: 4 }, { id: OTHER_CH, course_id: uuid(2), chapter_title: 'Not ours', chapter_order: 9 }],
    course_lessons: [{ id: L1, course_id: COURSE, chapter_id: CH1, title: 'First', slug: 'tax-ch1-l1', lesson_order: 3 }, { id: OTHER_L, course_id: uuid(2), chapter_id: OTHER_CH, title: 'x', slug: 'x', lesson_order: 1 }],
    course_lesson_articles: [{ id: uuid(41), lesson_id: L1, article_id: N1, article_order: 5 }],
    articles: [
      { id: N1, title: 'Accruals', slug: 'accruals', status: 'published', content_id: 'AB-ART-00001', wp_id: 41267, excerpt: null, read_time: 5 },
      { id: N2, title: 'Trial balance', slug: 'trial-balance', status: 'published', content_id: 'AB-ART-00002', wp_id: null, excerpt: null, read_time: 3 },
      { id: N3, title: 'Ledgers', slug: 'ledgers', status: 'published', content_id: null, wp_id: 77, excerpt: null, read_time: null },
      { id: LESSON_ITEM, title: 'Planned', slug: 'planned-lesson', status: 'lesson', content_id: null, wp_id: null, excerpt: null, read_time: null },
    ],
  }
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('the names typed for notes', () => {
  it('are parted by commas, spaces and lines; an address may be whole; none stands twice', () => {
    expect(noteNames(' 41267, AB-ART-00002\n trial-balance;41267 ')).toEqual(['41267', 'AB-ART-00002', 'trial-balance'])
    expect(noteNames('https://accountingbody.com/study/audit/accruals/ /articles/ledgers wp-77')).toEqual(['accruals', 'ledgers', '77'])
    expect(noteNames('https://accountingbody.com/articles/ledgers?utm_source=x#part accruals#a /articles/41267/?p=1')).toEqual(['ledgers', 'accruals', '41267'])
    expect(noteNames(' , ')).toEqual([]); expect(noteNames(null)).toEqual([])
  })
  it('are found in the order typed, once each; what fits none is named', async () => {
    expect(await look('77, ab-art-00001, nothing, Trial-Balance, 41267')).toEqual({ status: 200, body: { missing: ['nothing'], found: [
      { id: N3, title: 'Ledgers', slug: 'ledgers', excerpt: null, read_time: null, published: true }, { id: N1, title: 'Accruals', slug: 'accruals', excerpt: null, read_time: 5, published: true }, { id: N2, title: 'Trial balance', slug: 'trial-balance', excerpt: null, read_time: 3, published: true }] } })
    expect(calls.length).toBe(3)
  })
  it('a draft or an archived note is found, and said to be not published', async () => {
    db.articles[0].status = 'draft'; db.articles[1].status = 'archived'
    expect(((await look('41267, AB-ART-00002, 77')).body.found as Row[]).map((n) => n.published)).toEqual([false, false, true])
  })
  it('each way of naming a note finds it alone, in small or capital letters', async () => {
    for (const [typed, id] of [['ab-art-00002', N2], ['LEDGERS', N3], ['wp-41267', N1]]) expect([typed, ((await look(typed)).body.found as Row[]).map((n) => n.id)]).toEqual([typed, [id]])
  })
  it('a lesson of a planned course is not found; none and too many are refused; a failed read is told', async () => {
    expect((await look('planned-lesson')).body).toEqual({ found: [], missing: ['planned-lesson'] })
    calls = []
    expect((await look(' ')).status).toBe(400)
    expect((await look(Array.from({ length: NOTES_AT_ONCE + 1 }, (_, i) => i + 1).join(','))).status).toBe(400)
    expect(calls).toEqual([])
    fail = () => true
    const failed = await look('77')
    expect([failed.status, JSON.stringify(failed.body).includes('database detail')]).toEqual([500, false])
  })
})

describe('a new course built from notes', () => {
  it('is an empty draft with its address made from the title', async () => {
    expect(await create({ title: '  Café  accounts: 2026! ', sites: ['et', 'ab', 'x'] })).toEqual({ status: 200, body: { id: uuid(100) } })
    expect(db.courses[1]).toEqual({ id: uuid(100), title: 'Café accounts: 2026!', slug: 'cafe-accounts-2026', description: '', level: 'beginner', status: 'draft', is_featured: false, show_on_sites: ['ab', 'et'], canonical_owner: 'accountingbody', platform: 'ab' })
    await create({ title: 'Only there', sites: ['et'] })
    expect(db.courses[2]).toMatchObject({ show_on_sites: ['et'], canonical_owner: 'ethiotax', platform: 'et' })
    expect(addressOf(`${'a'.repeat(99)} b`)).toBe('a'.repeat(99))
  })
  it.each([[{ sites: ['ab'] }], [{ title: ' ', sites: ['ab'] }], [{ title: 'x'.repeat(201), sites: ['ab'] }], [{ title: 'T', sites: [] }], [{ title: 'T', sites: 'ab' }], [{ title: 'ግብር', sites: ['et'] }], [null]])('refuses %j before the database is asked', async (body) => {
    expect((await create(body)).status).toBe(400)
    expect(calls).toEqual([])
  })
  it('refuses an address that is used, before and while it is written; a failed read or write is told', async () => {
    expect((await create({ title: 'TAX', sites: ['ab'] })).status).toBe(409)
    expect(writes()).toEqual([])
    fail = (c) => c.method === 'POST'; code = '23505'
    expect((await create({ title: 'New', sites: ['ab'] })).status).toBe(409)
    code = 'XX000'
    expect((await create({ title: 'New', sites: ['ab'] })).status).toBe(500)
    calls = []; fail = () => true
    expect((await create({ title: 'New', sites: ['ab'] })).status).toBe(500)
    expect(writes()).toEqual([])
  })
  it('asks for a session first', async () => {
    session = 'none'
    expect([(await create({ title: 'T', sites: ['ab'] })).status, (await look('77')).status]).toEqual([401, 401])
    expect(calls).toEqual([])
  })
})

describe('adding many notes at once', () => {
  it('to a lesson: after those there, in order, and one that is there is not added twice', async () => {
    expect(await notes([N3, N1, N2], { into: 'lesson', lessonId: L1 })).toEqual({ status: 200, body: { success: true, added: 2 } })
    expect(outline()[0]).toEqual(['One', ['First', N1, N3, N2]])
    expect(tags.list).toEqual(['courses'])
    expect((await notes([N1], { into: 'lesson', lessonId: L1 })).status).toBe(409)
  })
  it('as one new lesson at the end of a chapter, named as typed or after the first note', async () => {
    await notes([N2, N3], { into: 'new-lesson', chapterId: CH1, title: '  Mine ' })
    await notes([N3], { into: 'new-lesson', chapterId: CH1, title: ' ' })
    expect(outline()[0]).toEqual(['One', ['First', N1], ['Mine', N2, N3], ['Ledgers', N3]])
    expect(new Set(db.course_lessons.map((l) => l.slug)).size).toBe(4)
  })
  it('as one chapter for each note, after the last chapter, each note in its own', async () => {
    expect((await notes([N3, N1, N2], { into: 'chapters' })).body.added).toBe(3)
    expect(outline().slice(2)).toEqual([['Ledgers', ['Ledgers', N3]], ['Accruals', ['Accruals', N1]], ['Trial balance', ['Trial balance', N2]]])
    expect(db.course_chapters.filter((c) => c.course_id === COURSE).map((c) => c.chapter_order)).toEqual([1, 4, 5, 6, 7])
  })
  it.each([[[], { into: 'chapters' }], ['x', { into: 'chapters' }], [['x'], { into: 'chapters' }], [[N1, N1], { into: 'chapters' }], [Array.from({ length: NOTES_AT_ONCE + 1 }, (_, i) => uuid(500 + i)), { into: 'chapters' }], [[N1], null], [[N1], { into: 'lesson' }], [[N1], { into: 'new-lesson', chapterId: 'x' }], [[N1], { into: 'elsewhere' }]])('refuses %j into %j and writes nothing', async (ids, place) => {
    expect((await notes(ids, place)).status).toBe(400)
    expect(writes()).toEqual([])
  })
  it('refuses a lesson of a planned course, a note that is gone, and a place of another course', async () => {
    expect(await notes([N1, LESSON_ITEM], { into: 'chapters' })).toEqual({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.lessonItemLink } })
    expect((await notes([N1, uuid(99)], { into: 'chapters' })).status).toBe(409)
    expect((await notes([N2], { into: 'lesson', lessonId: OTHER_L })).status).toBe(404)
    expect((await notes([N2], { into: 'new-lesson', chapterId: OTHER_CH })).status).toBe(404)
    expect(writes()).toEqual([])
  })
  it('refuses a planned course and one that is gone', async () => {
    db.courses[0].kind = 'planned'
    expect(await notes([N2], { into: 'chapters' })).toEqual({ status: 409, body: { error: COURSE_SYSTEM_MESSAGES.plannedCourse } })
    db.courses = []
    expect((await notes([N2], { into: 'chapters' })).status).toBe(404)
    expect(writes()).toEqual([])
  })
  const PLACES = [{ into: 'lesson', lessonId: L1 }, { into: 'new-lesson', chapterId: CH1 }, { into: 'chapters' }]
  it.each(PLACES)('%j: when any one request fails, the course is as it was and the answer says so', async (place) => {
    await notes([N2, N3], place)
    const count = calls.length
    expect(count).toBeGreaterThan(4)
    for (let at = 0; at < count; at++) {
      db.course_chapters = db.course_chapters.slice(0, 3); db.course_lessons = db.course_lessons.slice(0, 2); db.course_lesson_articles = db.course_lesson_articles.slice(0, 1)
      const before = JSON.stringify(outline())
      let n = 0
      fail = () => n++ === at
      const res = await notes([N2, N3], place)
      expect([at, res.status, JSON.stringify(outline()) === before, String(res.body.error).endsWith('Nothing was changed.'), JSON.stringify(res.body).includes('detail')]).toEqual([at, 500, true, true, false])
    }
  })
  it.each(PLACES)('%j: a write the database never answered is not said to be undone', async (place) => {
    code = ''; let first = true
    fail = (c) => c.method === 'POST' && first && !(first = false)
    expect((await notes([N2], place)).body.error).toBe('The database did not answer, so the notes may or may not have been added. Look at the course before you add them again.')
  })
  it.each([PLACES[1], PLACES[2]])('%j: the same press sent twice adds the notes once, and says so; another press adds them again', async (place) => {
    const press = (key: string) => edit({ action: 'add_notes', articleIds: [N2, N3], place, press: key }), count = () => db.course_lesson_articles.length
    expect((await press(uuid(700))).body).toEqual({ success: true, added: 2 }); const once = count(), then = JSON.stringify(outline())
    expect((await press(uuid(700))).body).toEqual({ success: true, added: 2 }); expect([count(), JSON.stringify(outline())]).toEqual([once, then])
    await press(uuid(701)); expect(count()).toBe(once + 2)
    // A key that is none is no key: nothing is refused for it.
    expect((await press('x')).status).toBe(200)
  })
  // CS8: the first press ended before all of it stood (the server stopped): what is missing is added, and nothing twice.
  it.each([PLACES[1], PLACES[2]])('%j: the same press again adds what the first one left out, and nothing else', async (place) => {
    const press = () => edit({ action: 'add_notes', articleIds: [N2, N3], place, press: uuid(700) })
    await press(); const whole = JSON.stringify(outline()), links = db.course_lesson_articles
    db.course_lesson_articles = links.filter((k) => k.article_id !== N3)
    expect((await press()).body).toEqual({ success: true, added: 2 }); expect(JSON.stringify(outline())).toBe(whole)
    // It stands behind the note that is there, never beside it.
    for (const l of db.course_lessons.map((x) => x.id)) { const orders = db.course_lesson_articles.filter((k) => k.lesson_id === l).map((k) => k.article_order); expect(new Set(orders).size).toBe(orders.length) }
    db.course_lesson_articles = links.slice(0, 1)
    expect((await press()).body).toEqual({ success: true, added: 2 }); expect(JSON.stringify(outline())).toBe(whole)
    // Its look at what stands is not answered, or the missing link is not: never told as added.
    db.course_lesson_articles = links.slice(0, 1)
    for (const f of [(c: Call) => c.method === 'GET' && c.table === 'course_lesson_articles', (c: Call) => c.method === 'POST' && c.table === 'course_lesson_articles']) {
      fail = f; tags.list = []; const res = await press(); fail = () => false
      expect([res.status, String(res.body.error).startsWith('The database did not answer'), tags.list]).toEqual([504, true, ['courses']])
    }
  })
  it('the chapters of the same press each get back the lesson they are missing; a chapter taken out since stays out', async () => {
    const press = (key = uuid(700)) => edit({ action: 'add_notes', articleIds: [N2, N3], place: PLACES[2], press: key })
    await press(); const whole = outline(), mine = db.course_chapters.slice(3).map((c) => c.id)
    expect(mine).toEqual([rowKeyOf(uuid(700), 0), rowKeyOf(uuid(700), 1)]); expect(mine[0]).toBe(uuid(700))
    db.course_lessons = db.course_lessons.filter((l) => l.chapter_id !== mine[1]); db.course_lesson_articles = db.course_lesson_articles.slice(0, 2)
    expect((await press()).status).toBe(200); expect(outline()).toEqual(whole)
    db.course_chapters = db.course_chapters.filter((c) => c.id !== mine[1]); db.course_lessons = db.course_lessons.filter((l) => l.chapter_id !== mine[1]); db.course_lesson_articles = db.course_lesson_articles.slice(0, 2)
    const less = JSON.stringify(outline()); expect((await press()).status).toBe(200); expect(JSON.stringify(outline())).toBe(less)
    // The key of a row of another course is no press of this one.
    db.course_chapters.push({ id: uuid(702), course_id: uuid(2), chapter_title: 'x', chapter_order: 1 }); const all = JSON.stringify(db)
    expect((await press(uuid(702))).status).toBe(504); expect(JSON.stringify(db)).toBe(all)
  })
  it('the keys of one press are all different, well formed and always the same', () => {
    const key = '3f0c2a10-9b7e-4d2a-8c11-0f00fffffffe', keys = Array.from({ length: NOTES_AT_ONCE }, (_, i) => rowKeyOf(key, i))
    expect(new Set(keys).size).toBe(NOTES_AT_ONCE); expect(keys.every((k) => UUID_RE.test(k) && k.slice(0, 28) === key.slice(0, 28))).toBe(true); expect([keys[0], keys[1]]).toEqual([key, key.slice(0, -1) + 'f'])
  })
  it('two people add the same note to one lesson in the same moment: the second is told', async () => {
    code = '23505'; fail = (c) => c.method === 'POST'
    expect(await notes([N2], PLACES[0])).toEqual({ status: 409, body: { error: 'Some of these notes were just added to this lesson. Look at the course before you add more.' } })
  })
  it('says honestly when what was made could not be taken away again', async () => {
    fail = (c) => c.method === 'DELETE' || (c.method === 'POST' && c.table === 'course_lesson_articles')
    for (const place of PLACES.slice(1)) expect((await notes([N2], place)).body.error).toContain('only partly added')
  })
})

describe('the details of a course', () => {
  it('are saved one by one, cleaned; the main site sets the platform; the address never changes', async () => {
    expect((await edit({ action: 'update_metadata', title: ' New ', slug: 'other', is_featured: true, level: 'advanced', canonical_owner: 'ethiotax', show_on_sites: ['ethiotax', 'et', 'ab'] })).status).toBe(200)
    expect(db.courses[0]).toMatchObject({ title: 'New', slug: 'tax', level: 'advanced', canonical_owner: 'ethiotax', platform: 'et', show_on_sites: ['et', 'ab'], description: 'Old' })
  })
  it.each([[{}], [{ slug: 'x' }], [{ title: ' ' }], [{ title: 5 }], [{ title: 'x'.repeat(201) }], [{ description: null }], [{ description: 'x'.repeat(5001) }], [{ level: 'hard' }], [{ status: 'live' }], [{ is_featured: 'yes' }], [{ show_on_sites: [] }], [{ show_on_sites: ['ab', 'zz'] }], [{ show_on_sites: 'ab' }], [{ canonical_owner: 'ab' }]])('refuse %j', async (patch) => {
    expect(courseFields(patch).ok).toBe(false)
    expect((await edit({ action: 'update_metadata', ...patch })).status).toBe(400)
    expect(writes()).toEqual([])
  })
  it('a course is published only when a lesson of it holds a note, and not when that cannot be read', async () => {
    const publish = () => edit({ action: 'update_metadata', status: 'published' })
    expect((await publish()).status).toBe(200)
    db.courses[0].status = 'draft'; calls = []
    fail = (c) => c.table === 'course_lesson_articles'
    expect((await publish()).status).toBe(500)
    fail = (c) => c.table === 'course_lessons'
    expect((await publish()).status).toBe(500)
    fail = () => false; db.course_lesson_articles = []
    expect((await publish()).status).toBe(409)
    db.course_lessons = []
    expect((await publish()).status).toBe(409)
    expect([writes(), db.courses[0].status]).toEqual([[], 'draft'])
    // Every other change of a course without notes is saved.
    expect((await edit({ action: 'update_metadata', status: 'archived' })).status).toBe(200)
  })
  it('the level of a qualification can be put back', async () => {
    expect((await edit({ action: 'update_metadata', level: 'Level 1' })).status).toBe(200)
    expect([db.courses[0].level, courseFields({ level: 'Level 10' }).ok, courseFields({ level: 'my level 1' }).ok]).toEqual(['Level 1', false, false])
  })
  it('a chapter and a lesson keep a title', async () => {
    expect((await edit({ action: 'update_chapter', chapterId: CH1, chapter_title: ' ' })).status).toBe(400)
    expect((await edit({ action: 'update_lesson', lessonId: L1, title: '' })).status).toBe(400)
    expect(writes()).toEqual([])
  })
  it('a title is cleaned and has a longest length; a new lesson needs one, too', async () => {
    expect((await edit({ action: 'update_chapter', chapterId: CH1, chapter_title: ' Start ' })).status).toBe(200)
    expect((await edit({ action: 'update_lesson', lessonId: L1, title: ' Books ' })).status).toBe(200)
    expect([db.course_chapters[0].chapter_title, db.course_lessons[0].title]).toEqual(['Start', 'Books'])
    calls = []; const long = 'x'.repeat(301)
    for (const body of [{ action: 'update_chapter', chapterId: CH1, chapter_title: long }, { action: 'update_lesson', lessonId: L1, title: long }, { action: 'add_lesson', chapterId: CH1, title: long }, { action: 'add_lesson', chapterId: CH1, title: ' ' }, { action: 'add_lesson', chapterId: CH1 }]) expect([body.action, (await edit(body)).status]).toEqual([body.action, 400])
    expect(writes()).toEqual([])
    expect((await edit({ action: 'update_lesson', lessonId: L1, title: 'x'.repeat(300) })).status).toBe(200)
  })
  it('a new title of what another page has deleted is never "saved"', async () => {
    db.course_chapters = db.course_chapters.slice(1); db.course_lessons = db.course_lessons.slice(1)
    expect(await edit({ action: 'update_chapter', chapterId: CH1, chapter_title: 'x' })).toEqual({ status: 404, body: { error: 'This chapter is no longer in the course. Nothing was saved.' } })
    expect(await edit({ action: 'update_lesson', lessonId: L1, title: 'x' })).toEqual({ status: 404, body: { error: 'This lesson is no longer in the course. Nothing was saved.' } })
    // Nor one of another course.
    expect([(await edit({ action: 'update_chapter', chapterId: OTHER_CH, chapter_title: 'x' })).status, (await edit({ action: 'update_lesson', lessonId: OTHER_L, title: 'x' })).status]).toEqual([404, 404])
  })
  it('no failed write of an edit shows the database\'s own words', async () => {
    fail = (c) => c.method !== 'GET'
    for (const body of [{ action: 'update_metadata', title: 'x' }, { action: 'update_chapter', chapterId: CH1, chapter_title: 'x' }, { action: 'add_chapter' }, { action: 'reorder_chapters', orderedIds: [CH2, CH1] }, { action: 'update_lesson', lessonId: L1, title: 'x' }, { action: 'add_lesson', chapterId: CH1, title: 'x' }, { action: 'reorder_lessons', chapterId: CH1, orderedIds: [L1] }, { action: 'add_article', lessonId: L1, articleId: N2 }, { action: 'reorder_articles', lessonId: L1, orderedIds: [N1] }]) {
      expect([body.action, await edit(body)]).toEqual([body.action, { status: 500, body: { error: 'The change could not be saved. Please try again.' } }])
    }
  })
})

describe('one press, one chapter or lesson (CS6)', () => {
  it.each([['add_chapter', {}, 'course_chapters', 'chapter'], ['add_lesson', { chapterId: CH1, title: 'New one' }, 'course_lessons', 'lesson']])('%s: the same press again answers with the row it made', async (action, more, table, what) => {
    const send = (press?: string) => edit({ action, ...more, ...(press ? { press } : {}) }), rows = db[table].length
    const first = await send(uuid(800)), again = await send(uuid(800))
    expect([first.status, again.status, db[table].length]).toEqual([200, 200, rows + 1]); expect((again.body[what] as Row).id).toBe(uuid(800)); expect((first.body[what] as Row).id).toBe(uuid(800))
    await send(uuid(801)); await send(); expect(db[table].length).toBe(rows + 3)
  })
  it('a write the database never answered is told as unsure, and the visitors\' copy is refreshed', async () => {
    code = ''; fail = (c) => c.method !== 'GET'
    for (const body of [{ action: 'update_metadata', status: 'draft' }, { action: 'update_chapter', chapterId: CH1, chapter_title: 'X' }, { action: 'add_lesson', chapterId: CH1, title: 'X' }, { action: 'reorder_chapters', orderedIds: [CH2, CH1] }]) {
      tags.list = []; expect(await edit(body)).toEqual({ status: 504, body: { error: 'The database did not answer, so it is not known whether this was saved.', unsure: true } }); expect(tags.list).toEqual(['courses'])
    }
    // An order that failed half-way: the visitors' copy is refreshed too.
    code = 'XX000'; let n = 0; fail = (c) => c.method === 'PATCH' && n++ === 1; tags.list = []
    expect((await edit({ action: 'reorder_chapters', orderedIds: [CH2, CH1] })).status).toBe(500); expect(tags.list).toEqual(['courses'])
  })
})

describe('a delete the database never answered (CS8)', () => {
  const route = () => api('courses/[courseId]/route.ts'), at = { params: Promise.resolve({ courseId: COURSE }) }
  const all = async () => answer(await (await route()).DELETE(request('DELETE', `courses/${COURSE}`), at))
  beforeEach(() => { db.admin_recycle_bin = []; db.course_lesson_articles.push({ id: uuid(42), lesson_id: L1, article_id: N2, article_order: 6 }) })
  const presses: [string, () => Promise<{ status: number; body: Row }>][] = [['a chapter', () => edit({ action: 'delete_chapter', chapterId: CH1 })], ['a lesson', () => edit({ action: 'delete_lesson', lessonId: L1 })], ['a note', () => edit({ action: 'remove_article', lessonId: L1, articleId: N1 })], ['the course', all]]
  it.each(presses)('%s: is told as unsure and the visitors\' copy is read anew; one it refused is told as refused', async (_what, press) => {
    code = ''; fail = (c) => c.method === 'DELETE'
    expect(await press()).toEqual({ status: 504, body: { error: 'The database did not answer, so it is not known whether this was deleted. Open the list again and look before you delete it again.', unsure: true } }); expect(tags.list).toEqual(['courses'])
    code = 'XX000'; tags.list = []
    expect(await press()).toEqual({ status: 500, body: { error: 'Delete failed. Nothing was deleted.' } }); expect(tags.list).toEqual([])
  })
  it('a course that is gone is said with where to look', async () => {
    db.courses = []; expect(await answer(await (await route()).GET(request('GET', `courses/${COURSE}`), at))).toEqual({ status: 404, body: { error: COURSE_GONE } }); expect(await all()).toEqual({ status: 404, body: { error: COURSE_GONE } }); expect(COURSE_GONE).toContain('Recycle bin')
  })
})

describe('a note without a text (CS8)', () => {
  it('is nothing to read: it publishes no course, and holds no last note', async () => {
    for (const nothing of ['', null]) {
      db.articles[0].content = nothing; db.courses[0].status = 'draft'
      expect((await edit({ action: 'update_metadata', status: 'published' })).status).toBe(409)
    }
    db.articles[0].content = '<p>x</p>'; expect((await edit({ action: 'update_metadata', status: 'published' })).status).toBe(200)
  })
})

describe('a long course (CS6)', () => {
  it('is asked about in parts of a hundred, and none of its notes is missed', async () => {
    const many = Array.from({ length: 230 }, (_, i) => i)
    db.course_lessons = many.map((i) => ({ id: uuid(1000 + i), course_id: COURSE, chapter_id: CH1, title: 'x', slug: `x${i}`, lesson_order: i })); db.course_lesson_articles = many.map((i) => ({ id: uuid(2000 + i), lesson_id: uuid(1000 + i), article_id: uuid(3000 + i), article_order: 1 }))
    db.articles = many.map((i) => ({ id: uuid(3000 + i), status: i === 229 ? 'published' : 'draft' })); db.courses[0].status = 'published'
    expect((await edit({ action: 'delete_lesson', lessonId: uuid(1229) })).status).toBe(409); expect((await edit({ action: 'delete_lesson', lessonId: uuid(1000) })).status).toBe(200)
    for (const c of calls.filter((x) => x.method === 'GET')) for (const v of Array.from(c.params.values())) expect(v.split(',').length).toBeLessThanOrEqual(100)
  })
})

describe('the last note of a published course, from the Articles screen (CS6)', () => {
  const note = async (method: 'DELETE' | 'PATCH', id: string, fields?: unknown) => answer(await (await api('articles/[articleId]/route.ts'))[method](request(method, `articles/${id}`, fields && { fields }), { params: Promise.resolve({ articleId: id }) }))
  beforeEach(() => { db.courses[0].status = 'published'; db.admin_recycle_bin = [] })
  it('is neither deleted nor taken off the site; with another note, or in a draft, it is', async () => {
    const no = { status: 409, body: { error: LAST_NOTE_OF_A_COURSE } }
    expect(await note('DELETE', N1)).toEqual(no); expect(await note('PATCH', N1, { status: 'draft' })).toEqual(no); expect(await note('PATCH', N1, { status: 'archived' })).toEqual(no); expect(writes()).toEqual([])
    expect((await note('PATCH', N1, { title: 'Accruals again' })).status).toBe(200)
    db.course_lesson_articles.push({ id: uuid(42), lesson_id: L1, article_id: N2, article_order: 6 })
    expect((await note('PATCH', N1, { status: 'draft' })).status).toBe(200)
    // N1 is hidden now, so N2 is the last one that visitors see.
    expect(await note('PATCH', N2, { status: 'draft' })).toEqual(no)
    db.courses[0].status = 'draft'; expect((await note('PATCH', N2, { status: 'draft' })).status).toBe(200)
  })
  it.each(['course_lesson_articles', 'course_lessons', 'courses'])('changes nothing when %s cannot be read', async (table) => {
    fail = (c) => c.method === 'GET' && c.table === table
    expect((await note('PATCH', N1, { status: 'draft' })).status).toBe(500); expect((await note('DELETE', N1)).status).toBe(500); expect(writes()).toEqual([])
  })
  it('changes nothing when it cannot be read which notes visitors see', async () => {
    fail = (c) => c.method === 'GET' && c.table === 'articles' && c.params.get('status') === 'eq.published'
    expect((await note('PATCH', N1, { status: 'draft' })).status).toBe(500); expect((await note('DELETE', N1)).status).toBe(500); expect(writes()).toEqual([])
  })
})

describe('a new order', () => {
  const L2 = uuid(22)
  const ways: [string, () => Row, string[]][] = [
    ['chapters', () => ({ action: 'reorder_chapters' }), [CH2, CH1]],
    ['lessons', () => ({ action: 'reorder_lessons', chapterId: CH1 }), [L2, L1]],
    ['notes', () => ({ action: 'reorder_articles', lessonId: L1 }), [N2, N1]],
  ]
  beforeEach(() => { db.course_lessons.push({ id: L2, course_id: COURSE, chapter_id: CH1, title: 'Second', slug: 's2', lesson_order: 4 }); db.course_lesson_articles.push({ id: uuid(42), lesson_id: L1, article_id: N2, article_order: 6 }) })
  it.each(ways)('of %s is saved when it names each of them once', async (what, body, order) => {
    expect((await edit({ ...body(), orderedIds: order })).status).toBe(200)
    const [table, by] = what === 'chapters' ? ['course_chapters', 'chapter_order'] : what === 'lessons' ? ['course_lessons', 'lesson_order'] : ['course_lesson_articles', 'article_order']
    expect(order.map((id) => db[table].find((r) => r[what === 'notes' ? 'article_id' : 'id'] === id)?.[by])).toEqual([1, 2])
  })
  it.each(ways)('of %s from an old page is refused whole: one lacking, one too many, one twice', async (_what, body, [a, b]) => {
    for (const orderedIds of [[a], [a, b, uuid(99)], [a, a], [a, uuid(99)], []]) {
      const res = await edit({ ...body(), orderedIds })
      expect(res).toEqual({ status: 409, body: { error: 'The course has changed since this page read it, so the new order was not saved.' } })
    }
    expect(writes()).toEqual([])
    fail = (c) => c.method === 'GET' && c.table !== 'courses' && c.table !== 'course_lessons' && c.table !== 'course_chapters' || (c.method === 'GET' && !c.params.get('id') && c.table !== 'courses')
    expect((await edit({ ...body(), orderedIds: [a, b] })).status).toBe(500); expect(writes()).toEqual([])
  })
})

describe('a note that is not published', () => {
  it('is no note to a visitor: a course with nothing else is not published, and the last published one is not taken out', async () => {
    db.articles[0].status = 'draft'
    expect((await edit({ action: 'update_metadata', status: 'published' })).body.error).toBe('This course has no lesson with a published note yet, so it cannot be published.')
    db.articles[0].status = 'published'; db.articles[1].status = 'archived'; db.courses[0].status = 'published'
    db.course_lesson_articles.push({ id: uuid(42), lesson_id: L1, article_id: N2, article_order: 6 })
    expect((await edit({ action: 'remove_article', lessonId: L1, articleId: N1 })).status).toBe(409)
    expect((await edit({ action: 'remove_article', lessonId: L1, articleId: N2 })).status).toBe(200)
    fail = (c) => c.table === 'articles'; expect((await edit({ action: 'remove_article', lessonId: L1, articleId: N1 })).body.error).toBe('Could not check this course. Nothing was changed.')
  })
})

describe('the last note of a published course', () => {
  const ways = [{ action: 'remove_article', lessonId: L1, articleId: N1 }, { action: 'delete_lesson', lessonId: L1 }, { action: 'delete_chapter', chapterId: CH1 }]
  it.each(ways)('$action: is not taken out while visitors can read the course', async (body) => {
    db.courses[0].status = 'published'
    const res = await edit(body)
    expect([res.status, String(res.body.error)]).toEqual([409, expect.stringContaining('Set the course to draft first. Nothing was changed.')]); expect(writes()).toEqual([])
    // It cannot be told: nothing is changed either.
    for (const table of ['course_lessons', 'course_lesson_articles']) { fail = (c) => c.table === table && c.method === 'GET'; expect(await edit(body)).toEqual({ status: 500, body: { error: 'Could not check this course. Nothing was changed.' } }) }
    expect(writes()).toEqual([]); fail = () => false
    // With another note elsewhere, or as a draft, it goes.
    db.course_lessons.push({ id: uuid(22), course_id: COURSE, chapter_id: CH2, title: 'Second', slug: 's2', lesson_order: 1 }); db.course_lesson_articles.push({ id: uuid(42), lesson_id: uuid(22), article_id: N2, article_order: 1 })
    expect((await edit(body)).status).toBe(200)
  })
  it('a second note in the same lesson stays; what holds no note can go', async () => {
    db.courses[0].status = 'published'; db.course_lesson_articles.push({ id: uuid(42), lesson_id: L1, article_id: N2, article_order: 6 })
    expect((await edit({ action: 'remove_article', lessonId: L1, articleId: N2 })).status).toBe(200)
    expect((await edit({ action: 'delete_chapter', chapterId: CH2 })).status).toBe(200)
    db.course_lesson_articles = []; expect((await edit({ action: 'delete_lesson', lessonId: L1 })).status).toBe(200)
  })
  it('of a draft goes without a question', async () => { expect((await edit(ways[1])).status).toBe(200) })
})

describe('reading a course for the editor', () => {
  it('gives the course whole, and says whether it is a planned one', async () => {
    const { body } = await read()
    expect((body.course as Row).planned).toBe(false)
    expect((body.chapters as { lessons: { articles: Row[] }[] }[])[0].lessons[0].articles[0]).toMatchObject({ id: N1, title: 'Accruals' })
    db.articles[0].status = 'draft'; expect(((await read()).body.chapters as { lessons: { articles: Row[] }[] }[])[0].lessons[0].articles[0].published).toBe(false)
    db.courses[0].kind = 'planned'
    expect(((await read()).body.course as Row).planned).toBe(true)
  })
  it('a read that fails is told, whichever it is, and never looks like an empty course', async () => {
    await read()
    const count = calls.length
    expect(count).toBe(5)
    for (let at = 0; at < count; at++) {
      let n = 0
      fail = () => n++ === at
      expect([at, (await read()).status]).toEqual([at, 500])
    }
  })
  it('a course that is not there is not found', async () => {
    expect((await read(uuid(9))).status).toBe(404)
    calls = []
    expect((await read('nonsense')).status).toBe(404)
    expect(calls).toEqual([])
  })
})

describe('where the notes go, as chosen on the screen', () => {
  const chapters = [{ id: CH1, title: 'One', lessons: [{ id: L1, title: 'First' }] }]
  it('reads the choice, and falls back to new chapters when the place is gone', () => {
    expect(placeOf('chapters:', chapters, 'T')).toEqual({ into: 'chapters' })
    expect(placeOf(`new:${CH1}`, chapters, 'T')).toEqual({ into: 'new-lesson', chapterId: CH1, title: 'T' })
    expect(placeOf(`lesson:${L1}`, chapters, 'T')).toEqual({ into: 'lesson', lessonId: L1 })
    for (const gone of [`lesson:${CH1}`, `new:${L1}`, `new:${CH2}`]) expect(placeOf(gone, chapters, 'T')).toEqual({ into: 'chapters' })
  })
  it('the editor sends one change after the other, reads the course again after every answer to "Add notes", and keeps a typed title', () => {
    const editor = readFileSync(join(process.cwd(), 'app', ADMIN, 'courses', '[courseId]', 'page.tsx'), 'utf8')
    for (const part of ['const sent = line.current.then(async () => {', 'line.current = sent.catch(() => {}).then(() => setWaiting(n => n - 1))', 'const holds = notesHeld || filesHeld || waiting > 0 ||', 'const read = line.current.then(() => fetchCourse(true, back))', 'signal: AbortSignal.timeout(ANSWER_WAIT_MS),', ".catch(() => { throw new NoAnswer(NO_ANSWER) })", 'if (!res.ok) throw refusalOf(res)', 'setChapters(shown => quiet ? keepTyped(shown, read, before, back) : read)', 'setActionError(whatFailed(e, await readAgain(e instanceof Refused ? title : undefined)))', 'await changeFailed(e, chapterId)', 'await changeFailed(e, lessonId)', 'const read = await readAgain()', 'throw refusalOf(res, COURSE_MAYBE_DELETED)', 'typedTitles(chapters, savedTitles).size > 0', 'titleSaved(data.chapter.id, data.chapter.chapter_title)', 'titleSaved(data.lesson.id, data.lesson.title)']) expect([part, editor.includes(part)]).toEqual([part, true])
    expect(editor).toContain('return whatFailed(e, await readAgain())')
    // CS8: the chapter of a press whose answer was lost is on the page: the next press makes another.
    expect(editor).toContain('if (read.some(ch => ch.id === chapterPress.current)) chapterPress.current = crypto.randomUUID()')
    // The three presses that add something carry their key, and a new one is made only after an answer or for another choice.
    for (const part of ["patchAction('add_chapter', { press: chapterPress.current })\n      chapterPress.current = crypto.randomUUID()", "patchAction('add_lesson', { chapterId, title, press })", "patchAction('add_notes', { articleIds, place, press })", 'press.current = crypto.randomUUID(); setNewLessonTitle(e.target.value)']) expect([part, editor.includes(part)]).toEqual([part, true])
  })
  it('the editor asks before a status changes, sends a planned course to the planner and keeps no browser dialog', () => {
    const editor = readFileSync(join(process.cwd(), 'app', ADMIN, 'courses', '[courseId]', 'page.tsx'), 'utf8')
    expect(editor).not.toMatch(/window\.(confirm|alert)/)
    expect(editor).toContain("askAct(() => updateCourseField({ status: s }, 'status')")
    expect(editor).toContain('if (course.planned) {')
    expect(editor).toContain('onAdd={handleAddNotes} onHeld={setNotesHeld}')
  })
})
