import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Release B5: the lessons of published planned courses in the site search. The database is a small table of rows.
type Row = Record<string, unknown>
const D = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: '', asked: [] as string[], reports: [] as unknown[] }))
vi.mock('@/lib/jobs', () => ({ getActiveDirectJobs: async (o: { countOnly?: boolean }) => (o.countOnly ? 0 : []), buildSimilarQuery: () => null }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { D.reports.push(a) } }))
vi.mock('@/lib/supabase-server', () => {
  const words = (or: string) => or.split(',').map(p => { const [field, , like] = p.split('.'); return [field, like.replace(/%/g, '')] })
  const from = (table: string) => {
    D.asked.push(table)
    let rows = [...(D.tables[table] ?? [])]
    const q = {
      select: () => q, limit: () => q, order: () => q,
      eq: (f: string, v: unknown) => { rows = rows.filter(r => r[f] === v); return q },
      in: (f: string, v: unknown[]) => { rows = rows.filter(r => v.includes(r[f])); return q },
      or: (o: string) => { rows = rows.filter(r => words(o).some(([f, w]) => String(r[f] ?? '').toLowerCase().includes(w))); return q },
      ilike: (f: string, w: string) => { rows = rows.filter(r => String(r[f] ?? '').toLowerCase().includes(w.replace(/%/g, ''))); return q },
      contains: (f: string, v: unknown[]) => { rows = rows.filter(r => v.every(x => (r[f] as unknown[] ?? []).includes(x))); return q },
      then: (done: (r: unknown) => unknown) => Promise.resolve(D.fail === table ? { data: null, error: { code: '57014' } } : { data: rows, error: null }).then(done),
    }
    return q
  }
  return { getServerSupabase: () => ({ from }) }
})
import { GET } from '@/app/api/search/route'

let n = 0
const search = async (q: string, et = false) => ((await (await GET(new NextRequest(`https://example.test/api/search?q=${encodeURIComponent(q)}`, { headers: { 'x-forwarded-for': `10.0.0.${n++}`, ...(et ? { 'x-et-platform': 'ethiotax' } : {}) } }))).json()) as { results: Row[] }).results
beforeEach(() => {
  D.fail = ''; D.asked = []; D.reports = []; vi.spyOn(console, 'error').mockImplementation(() => {})
  D.tables = {
    articles: [
      { id: 'n1', title: 'Trade credit explained', slug: 'trade-credit', excerpt: 'A note.', status: 'published' },
      { id: 'i1', title: 'What trade credit costs', slug: 'item-1', excerpt: 'A lesson.', status: 'lesson' },
      { id: 'i2', title: 'Trade credit in a draft', slug: 'item-2', excerpt: 'Not ready.', status: 'lesson-draft' },
      { id: 'i3', title: 'Trade credit of a course taken back', slug: 'item-3', excerpt: 'Hidden.', status: 'lesson' },
      { id: 'i4', title: 'Trade credit without a place', slug: 'item-4', excerpt: 'Lost.', status: 'lesson' },
    ],
    course_lesson_articles: [{ lesson_id: 'L1', article_id: 'i1' }, { lesson_id: 'L3', article_id: 'i3' }],
    course_lessons: [{ id: 'L1', slug: 'books-l1', course_id: 'C1' }, { id: 'L3', slug: 'other-l1', course_id: 'C3' }],
    courses: [{ id: 'C1', slug: 'books', title: 'Books of a Small Firm', description: 'Trade credit too.', status: 'published', show_on_sites: ['ab'] }, { id: 'C3', slug: 'other', title: 'Other', description: '', status: 'draft', show_on_sites: ['ab', 'et'] }],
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
  it('costs the database nothing more when no lesson matches', async () => {
    D.tables.articles = D.tables.articles.filter(a => a.status === 'published')
    await search('trade credit')
    expect(D.asked).toEqual(['articles', 'question_sets', 'courses'])
  })
  it('a place that cannot be read takes the lessons away and nothing else, and is reported', async () => {
    for (const table of ['course_lesson_articles', 'course_lessons']) { D.fail = table; expect((await search('trade credit')).map(r => r._type)).toEqual(['article', 'course']) }
    expect(D.reports).toHaveLength(2)
  })
})
