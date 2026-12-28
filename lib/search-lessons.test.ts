import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Release B5: the lessons of published planned courses in the site search. The database is a small table of rows.
type Row = Record<string, unknown>
const D = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: '', asked: [] as string[], reports: [] as unknown[], slow: '', limits: [] as unknown[] }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn }))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_key: string[], fn: unknown) => fn }))
vi.mock('@/lib/jobs', () => ({ getActiveDirectJobs: async (o: { countOnly?: boolean }) => (o.countOnly ? 0 : []), buildSimilarQuery: () => null }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { D.reports.push(a) } }))
vi.mock('@/lib/supabase-server', () => {
  const words = (or: string) => or.split(',').map(p => { const [field, , like] = p.split('.'); return [field, like.replace(/%/g, '')] })
  const from = (table: string) => {
    D.asked.push(table)
    let rows = [...(D.tables[table] ?? [])]
    const q = {
      select: () => q, limit: (n: number) => { D.limits.push([table, n]); return q }, order: () => q,
      eq: (f: string, v: unknown) => { rows = rows.filter(r => r[f] === v); return q },
      in: (f: string, v: unknown[]) => { rows = rows.filter(r => v.includes(r[f])); return q },
      or: (o: string) => { rows = rows.filter(r => words(o).some(([f, w]) => String(r[f] ?? '').toLowerCase().includes(w))); return q },
      ilike: (f: string, w: string) => { rows = rows.filter(r => String(r[f] ?? '').toLowerCase().includes(w.replace(/%/g, ''))); return q },
      contains: (f: string, v: unknown[]) => { rows = rows.filter(r => v.every(x => (r[f] as unknown[] ?? []).includes(x))); return q },
      then: (done: (r: unknown) => unknown) => (D.slow === table ? new Promise<void>(() => {}) : Promise.resolve()).then(() => D.fail === table ? { data: null, error: { code: '57014' } } : { data: rows, error: null }).then(done),
    }
    return q
  }
  return { getServerSupabase: () => ({ from }) }
})
import { GET } from '@/app/api/search/route'
import { LESSONS_MOST, LESSONS_READ, LESSONS_WAIT_MS, findLessons } from './search-lessons'

let n = 0
const search = async (q: string, et = false) => ((await (await GET(new NextRequest(`https://example.test/api/search?q=${encodeURIComponent(q)}`, { headers: { 'x-forwarded-for': `10.0.0.${n++}`, ...(et ? { 'x-et-platform': 'ethiotax' } : {}) } }))).json()) as { results: Row[] }).results
beforeEach(() => {
  D.fail = ''; D.slow = ''; D.limits = []; D.asked = []; D.reports = []; vi.spyOn(console, 'error').mockImplementation(() => {})
  D.tables = {
    articles: [
      { id: 'n1', title: 'Trade credit explained', slug: 'trade-credit', excerpt: 'A note.', status: 'published' },
      { id: 'i1', title: 'What trade credit costs', slug: 'item-1', excerpt: 'A lesson.', status: 'lesson' },
      { id: 'i2', title: 'Trade credit in a draft', slug: 'item-2', excerpt: 'Not ready.', status: 'lesson-draft' },
      { id: 'i3', title: 'Trade credit of a course taken back', slug: 'item-3', excerpt: 'Hidden.', status: 'lesson' },
      { id: 'i4', title: 'Trade credit without a place', slug: 'item-4', excerpt: 'Lost.', status: 'lesson' },
    ],
    course_lesson_articles: [{ lesson_id: 'L1', article_id: 'i1' }, { lesson_id: 'L3', article_id: 'i3' }, { lesson_id: 'L2', article_id: 'i2' }],
    course_lessons: [{ id: 'L1', slug: 'books-l1', course_id: 'C1' }, { id: 'L3', slug: 'other-l1', course_id: 'C3' }, { id: 'L2', slug: 'books-l2', course_id: 'C1' }],
    courses: [{ id: 'C1', slug: 'books', title: 'Books of a Small Firm', description: 'Trade credit too.', kind: 'planned', status: 'published', show_on_sites: ['ab'] }, { id: 'C3', slug: 'other', title: 'Other', description: '', kind: 'planned', status: 'draft', show_on_sites: ['ab', 'et'] }],
    question_sets: [],
  }
})

describe('lessons in the site search', () => {
  it('a lesson of a published course leads to its page inside the course; a note, a draft and a course taken back are no lesson', async () => {
    const found = await search('trade credit')
    expect(found.map(r => [r._type, r.slug])).toEqual([['article', 'trade-credit'], ['lesson', '/free-courses/books/learn/books-l1'], ['course', 'books']])
    expect(found[1]).toEqual({ _id: 'i1', _type: 'lesson', title: 'What trade credit costs', slug: '/free-courses/books/learn/books-l1', excerpt: 'A lesson.', category: 'Books of a Small Firm' })
  })
  it('is shown on the sites of its course only', async () => {
    expect((await search('trade credit', true)).map(r => r._type)).toEqual(['article'])
  })
  it('while no planned course is live on the site the search asks for no lesson at all, and the notes are asked for as they always were', async () => {
    D.tables.courses = D.tables.courses.filter(c => c.id !== 'C1')
    expect((await search('trade credit')).map(r => r._type)).toEqual(['article'])
    // The list of the News pages is asked for beside them (D1D; kept for an hour outside this test).
    expect(D.asked.filter(t => t !== 'courses' && t !== 'news_items').sort()).toEqual(['articles', 'question_sets'])
    expect(D.limits).toContainEqual(['articles', 100])
  })
  it('a hundred lessons can push no note out: they have a query and a limit of their own', async () => {
    await search('trade credit')
    expect(D.limits.filter(l => (l as unknown[])[0] === 'articles')).toEqual(expect.arrayContaining([['articles', 100], ['articles', LESSONS_READ]]))
    expect([LESSONS_MOST, LESSONS_READ]).toEqual([20, 100])
    expect(D.limits.filter(l => (l as unknown[])[0] === 'articles')).toEqual([['articles', 100], ['articles', LESSONS_READ]])
  })
  it('lessons that belong to no live course of the site use up no place of those that do', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, title: `Trade credit elsewhere ${i}`, slug: `x-${i}`, excerpt: '', status: 'lesson' }))
    D.tables.articles = [...many, ...D.tables.articles]
    D.tables.course_lesson_articles = [...many.map((m, i) => ({ lesson_id: `X${i}`, article_id: m.id })), ...D.tables.course_lesson_articles]
    D.tables.course_lessons = [...many.map((_, i) => ({ id: `X${i}`, slug: `x-${i}`, course_id: 'C3' })), ...D.tables.course_lessons]
    expect((await search('trade credit')).filter(r => r._type === 'lesson').map(r => r._id)).toEqual(['i1'])
    D.tables.course_lessons = D.tables.course_lessons.map(l => ({ ...l, course_id: 'C1' }))
    expect((await findLessons(['trade'], 'ab')).length).toBe(LESSONS_MOST)
  })
  it('a lesson lookup that hangs is waited for no longer than its own time; the other results come, and it is reported', async () => {
    vi.useFakeTimers()
    try {
      D.slow = 'course_lessons'
      const answer = search('trade credit')
      await vi.advanceTimersByTimeAsync(LESSONS_WAIT_MS + 5)
      expect((await answer).map(r => r._type)).toEqual(['article', 'course'])
      expect(D.reports.map(r => (r as unknown[])[0])).toEqual(['search lessons timed out'])
    } finally { vi.useRealTimers() }
  })
  it('a place that cannot be read takes the lessons away and nothing else, and is reported with the database\'s own code', async () => {
    for (const table of ['course_lesson_articles', 'course_lessons']) { D.fail = table; expect((await search('trade credit')).map(r => r._type)).toEqual(['article', 'course']) }
    expect(D.reports).toHaveLength(2)
    expect(vi.mocked(console.error).mock.calls).toEqual([['[search] lesson lookup failed:', '57014'], ['[search] lesson lookup failed:', '57014']])
  })
  it('a failed read of the notes is reported, and the rest is shown', async () => {
    D.fail = 'articles'
    expect((await search('trade credit')).map(r => r._type)).toEqual(['course'])
    expect(D.reports.map(r => (r as unknown[])[0]).sort()).toEqual(['search articles read failed', 'search lesson lookup failed'])
    // A fixed name and the database's code: its own message could quote the words searched for.
    const said = D.reports.find(r => (r as unknown[])[0] === 'search articles read failed') as [string, Error, { code?: string }]
    expect([said[1].message, said[2].code]).toEqual(['articles could not be read', '57014'])
  })
})
