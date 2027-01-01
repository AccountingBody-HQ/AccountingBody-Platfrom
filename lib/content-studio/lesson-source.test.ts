// A lesson of a published course as the source of a video (release YL1), through the Studio's own request; only the database is played.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
type Row = Record<string, unknown>
const DB = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: '' }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => true, signedOutResponse: () => new Response(null, { status: 401 }) }))
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f, revalidateTag: () => {} }))
vi.mock('@/lib/subjects', () => ({ readSubjects: async () => [] }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => {
  let rows = DB.tables[table] ?? [], one = false; const q: Record<string, unknown> = {}
  const keep = (f: (r: Row) => boolean) => { rows = rows.filter(f); return q }
  Object.assign(q, { select: () => q, order: () => q, limit: (n: number) => { if (table === 'articles') rows = rows.slice(0, n); return q }, or: () => q, maybeSingle: () => { one = true; return q }, eq: (k: string, v: unknown) => keep(r => r[k] === v), in: (k: string, v: unknown[]) => keep(r => v.includes(r[k])), ilike: (k: string, v: string) => keep(r => String(r[k]).toLowerCase().includes(v.replace(/%/g, ''))) })
  q.then = (done: (r: unknown) => unknown) => Promise.resolve(DB.fail === table ? { data: null, error: { code: 'XX000' } } : { data: one ? rows[0] ?? null : rows, error: null }).then(done)
  return q
} }) }))
import { handlePrompt } from './http'
import { lessonAddressOf, lessonIdOf, readLessonSource } from './lesson-source'
import { WORDING } from './wording'
import { HONEST_LINE, LESSON_LINE, episodeFile, makerFile, taggedLink } from './video'
import type { StudyNote } from './note'

const ID = '12345678-1234-4234-8234-123456789012', DRAFT = '22345678-1234-4234-8234-123456789012', HIDDEN = '32345678-1234-4234-8234-123456789012'
const ask = async (body: object) => { const r = await handlePrompt(new NextRequest('http://localhost/x/prompt', { method: 'POST', body: JSON.stringify(body) })); return [r.status, await r.json()] as [number, Row] }
beforeEach(() => {
  DB.fail = ''
  DB.tables = {
    articles: [{ id: ID, title: 'What working capital is', slug: 'lesson-wc-l1', content: '<p>Goods wait before they are sold [s2].</p>\n<h2>Sources used</h2>\n<p>[s2] What a guide says of stock.</p>', status: 'lesson', canonical_owner: 'accountingbody', content_id: null }, { id: DRAFT, title: 'What a working draft is', slug: 'd', content: '<p>x</p>', status: 'lesson-draft' },
      { id: HIDDEN, title: 'What a working hidden lesson is', slug: 'h', content: '<p>x</p>', status: 'lesson' }, { id: 'n', title: 'What working time is', content_id: 'AB-ART-00007', category_title: 'Costing', status: 'published' }],
    course_lesson_articles: [{ lesson_id: 'l1', article_id: ID }, { lesson_id: 'l2', article_id: DRAFT }, { lesson_id: 'l3', article_id: HIDDEN }],
    course_lessons: [{ id: 'l1', slug: 'what-it-is', course_id: 'c1' }, { id: 'l2', slug: 'draft', course_id: 'c1' }, { id: 'l3', slug: 'hidden', course_id: 'c2' }],
    courses: [{ id: 'c1', slug: 'working-capital', title: 'Working capital', kind: 'planned', status: 'published' }, { id: 'c2', slug: 'other', title: 'Other', kind: 'planned', status: 'draft' }],
    course_plans: [{ course_id: 'c1', brief: { level: 'cima', subject: 'management-accounting' } }],
  }
})
describe('a lesson as a source', () => {
  it('is found by words beside the notes, and by its own address; a draft and a lesson of a hidden course are not', async () => {
    const lesson = { contentId: `LESSON-${ID}`, title: 'What working capital is', kind: 'lesson', subjectTitle: 'Working capital' }
    expect((await ask({ mode: 'search', kinds: 'notes-and-lessons', what: 'what working' }))[1].matches).toEqual([{ contentId: 'AB-ART-00007', title: 'What working time is', kind: 'note', subjectTitle: 'Costing' }, lesson])
    expect((await ask({ mode: 'search', kinds: 'notes-and-lessons', what: 'https://accountingbody.com/free-courses/working-capital/learn/what-it-is?x=1' }))[1].matches).toEqual([lesson])
    for (const what of ['/free-courses/other/learn/hidden', '/free-courses/working-capital/learn/draft', '/free-courses/working-capital/learn/none']) expect((await ask({ mode: 'search', kinds: 'notes-and-lessons', what }))[1].matches).toEqual([])
    expect(((await ask({ mode: 'search', kinds: 'notes', what: 'what working' }))[1].matches as Row[]).map(m => m.kind)).toEqual(['note'])
  })
  it('is found behind many lessons of hidden courses with the same word, and a list that was cut says so (E1A)', async () => {
    const hidden = Array.from({ length: 30 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, title: 'What working hidden is', slug: 'h', content: 'x', status: 'lesson' }))
    DB.tables.articles = [...hidden, ...DB.tables.articles]; const ask1 = async () => (await ask({ mode: 'search', kinds: 'notes-and-lessons', what: 'what working' }))[1] as { matches: Row[]; more: boolean }
    const l = await ask1(); expect([l.matches.some(m => m.contentId === `LESSON-${ID}`), l.more]).toEqual([true, false])
    DB.tables.articles = [...Array.from({ length: 7 }, () => hidden).flat(), ...DB.tables.articles]; expect((await ask1()).more).toBe(true)
  })
  it('is read whole, with its course, its page and the level of the course', async () => {
    const [status, body] = await ask({ mode: 'find', noteId: `LESSON-${ID}` }); expect([status, body.note]).toEqual([200, expect.objectContaining({ contentId: `LESSON-${ID}`, subjectTitle: 'Working capital', defaultLevel: 'cima', home: 'accountingbody.com', setTitle: null })])
    expect(await readLessonSource(ID)).toMatchObject({ kind: 'found', note: { category: 'management-accounting', html: '<p>Goods wait before they are sold.</p>', lesson: { path: '/free-courses/working-capital/learn/what-it-is' } } })
    for (const id of [DRAFT, HIDDEN]) expect(await ask({ mode: 'find', noteId: `LESSON-${id}` })).toEqual([404, { error: WORDING.lessonNotFound }])
  })
  it('a read that fails is said, never told as a lesson that is not there', async () => {
    for (const table of ['articles', 'course_lesson_articles', 'course_lessons', 'courses', 'course_plans']) { DB.fail = table; expect([table, (await readLessonSource(ID)).kind]).toEqual([table, 'error']) }
    DB.fail = 'courses'; expect((await ask({ mode: 'search', kinds: 'notes-and-lessons', what: '/free-courses/working-capital/learn/what-it-is' }))[0]).toBe(500); DB.fail = 'course_lessons'; expect((await ask({ mode: 'search', kinds: 'notes-and-lessons', what: 'what working' }))[0]).toBe(500)
  })
  it('its number and its address have one form each', () => {
    expect([lessonIdOf(`LESSON-${ID}`), lessonIdOf(`lesson-${ID}`), lessonIdOf('LESSON-1'), lessonIdOf(7)]).toEqual([ID, null, null, null]); expect([lessonAddressOf('/free-courses/a/learn/b/'), lessonAddressOf('/free-courses/a'), lessonAddressOf('x')]).toEqual([{ course: 'a', lesson: 'b' }, null, null])
  })
  it('its film and its episode invite to the course and say where they come from', () => {
    const note = { contentId: `LESSON-${ID}`, title: 'T', slug: 's', category: 'management-accounting', lesson: { course: 'Working capital', path: '/free-courses/working-capital/learn/what-it-is', level: 'cima' } } as StudyNote
    expect(taggedLink(note, 'youtube')).toBe(`https://accountingbody.com/free-courses/working-capital/learn/what-it-is?utm_source=youtube&utm_medium=video&utm_campaign=lesson-${ID}`)
    const script = { title: 'A film', script: { thumbnailText: 'x', description: 'd', tags: ['a'], scenes: [] } } as unknown as Parameters<typeof makerFile>[0], film = JSON.parse(makerFile(script, note, 'bf_isabella', 'standard').text)
    expect([film.fromLesson, film.madeFrom, film.pack.youtube.honest, film.pack.podcast.honest]).toEqual([true, `LESSON-${ID}`, LESSON_LINE.video, LESSON_LINE.episode]); expect(film.pack.youtube.read).toMatch(/^Take the free course “Working capital”: https/)
    const plain = JSON.parse(makerFile(script, { ...note, lesson: undefined, category: 'x' }, 'bf_isabella', 'standard').text); expect([plain.fromLesson, plain.pack.youtube.honest]).toEqual([undefined, HONEST_LINE.video])
    expect(JSON.parse(episodeFile({ title: 'E', episode: { description: 'd', tags: [], parts: [] } } as unknown as Parameters<typeof episodeFile>[0], note, 'bm_fable').text)).toMatchObject({ fromLesson: true, voices: { A: 'bm_fable', B: 'bf_isabella' }, pack: { podcast: { honest: LESSON_LINE.episode } } })
  })
})
