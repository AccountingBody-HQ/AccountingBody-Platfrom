import { describe, it, expect, vi, beforeEach } from 'vitest'
import { getServerSupabase } from './supabase-server'
import { reportServerError } from './report-error'
import { resetCacheGuard } from './cache-guard'
import { getCourseBySlug, getPublishedCoursesOrThrow } from './coursesNew'

vi.mock('./supabase-server', () => ({ getServerSupabase: vi.fn() }))
vi.mock('./report-error', () => ({ reportServerError: vi.fn() }))
// Pass-through: lib/coursesNew.ts uses React cache() and Next's incremental
// cache, which do not exist outside a Next server.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}))

type Result = { data: unknown; error: unknown; status: number }

// A fake client in the style of lib/featured-articles.test.ts: every chain
// method returns the builder and awaiting it gives the scripted answer for
// that table.
function use(answers: Record<string, Result>) {
  const tables: string[] = []
  const client = {
    from: (table: string) => {
      tables.push(table)
      const builder: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'in', 'order', 'contains']) {
        builder[m] = () => builder
      }
      const result = answers[table] ?? { data: null, error: { code: 'TEST' }, status: 500 }
      builder.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
      return builder
    },
  }
  vi.mocked(getServerSupabase).mockImplementation((() => client) as unknown as typeof getServerSupabase)
  return { tables }
}

const SEED = /seed detail|seed-person/
const DB_PROBLEM = { code: 'XX000', message: 'seed detail seed-person@example.com', details: 'seed detail', hint: null }
const FAILED: Result = { data: null, error: DB_PROBLEM, status: 500 }

const COURSES = [
  { id: 'c1', title: 'Bookkeeping', slug: 'bookkeeping', description: 'Seed', level: 'Beginner', status: 'published', is_featured: true, show_on_sites: ['ab'], canonical_owner: 'ab' },
  { id: 'c2', title: 'Tax', slug: 'tax', description: null, level: null, status: 'published', is_featured: false, show_on_sites: ['ab'], canonical_owner: 'ab' },
]
const CHAPTERS = [
  { id: 'h1', course_id: 'c1' },
  { id: 'h2', course_id: 'c1' },
  { id: 'h3', course_id: 'c2' },
]
const LESSONS = [
  { id: 'l1', chapter_id: 'h1' },
  { id: 'l2', chapter_id: 'h1', video_url: 'https://example.org/v' },
  { id: 'l3', chapter_id: 'h1' },
  { id: 'l4', chapter_id: 'h2' },
]
const OK = {
  courses:         { data: COURSES, error: null, status: 200 },
  course_chapters: { data: CHAPTERS, error: null, status: 200 },
  course_lessons:  { data: LESSONS, error: null, status: 200 },
  // l2 holds no note, but a video of its own; l3 holds a note that is a draft, l4 nothing.
  course_lesson_articles: { data: [{ lesson_id: 'l1', article_id: 'a1' }, { lesson_id: 'l1', article_id: 'a2' }, { lesson_id: 'l3', article_id: 'a9' }], error: null, status: 200 },
  articles: { data: [{ id: 'a1' }, { id: 'a2' }], error: null, status: 200 },
}
const EXPECTED = [
  { id: 'c1', title: 'Bookkeeping', slug: 'bookkeeping', description: 'Seed', level: 'Beginner', status: 'published', isFeatured: true, showOnSites: ['ab'], canonicalOwner: 'ab', chapterCount: 1, lessonCount: 2 },
  { id: 'c2', title: 'Tax', slug: 'tax', description: undefined, level: undefined, status: 'published', isFeatured: false, showOnSites: ['ab'], canonicalOwner: 'ab', chapterCount: 0, lessonCount: 0 },
]

beforeEach(() => {
  vi.mocked(getServerSupabase).mockReset()
  vi.mocked(reportServerError).mockReset()
  resetCacheGuard()
})

async function thrown(p: Promise<unknown>): Promise<Error & { code?: string }> {
  try {
    await p
  } catch (e) {
    return e as Error & { code?: string }
  }
  throw new Error('expected a throw')
}

describe('getPublishedCoursesOrThrow', () => {
  it('a courses error throws fixed text with the short code only', async () => {
    use({ courses: FAILED })
    const e = await thrown(getPublishedCoursesOrThrow('ab'))
    expect(e.message).toBe('getPublishedCourses: courses query failed (status 500)')
    expect(e.code).toBe('XX000')
    expect(e.message).not.toMatch(SEED)
  })

  it('a course_chapters error throws', async () => {
    use({ ...OK, course_chapters: FAILED })
    const e = await thrown(getPublishedCoursesOrThrow('ab'))
    expect(e.message).toBe('getPublishedCourses: course_chapters query failed (status 500)')
    expect(e.code).toBe('XX000')
    expect(e.message).not.toMatch(SEED)
  })

  it('a course_lessons error throws', async () => {
    use({ ...OK, course_lessons: FAILED })
    const e = await thrown(getPublishedCoursesOrThrow('ab'))
    expect(e.message).toBe('getPublishedCourses: course_lessons query failed (status 500)')
    expect(e.code).toBe('XX000')
    expect(e.message).not.toMatch(SEED)
  })

  it('a course_lesson_articles error throws', async () => {
    use({ ...OK, course_lesson_articles: FAILED })
    expect((await thrown(getPublishedCoursesOrThrow('ab'))).message).toBe('getPublishedCourses: course_lesson_articles query failed (status 500)')
  })

  it('success returns the course summaries; a lesson that holds nothing, and its chapter, are not counted', async () => {
    const { tables } = use(OK)
    expect(await getPublishedCoursesOrThrow('ab')).toStrictEqual(EXPECTED)
    expect(tables).toEqual(['courses', 'course_chapters', 'course_lessons', 'course_lesson_articles', 'articles'])
    expect(reportServerError).not.toHaveBeenCalled()
  })

  it('a genuine empty result is an empty list', async () => {
    use({ courses: { data: [], error: null, status: 200 } })
    expect(await getPublishedCoursesOrThrow('ab')).toStrictEqual([])
    use({ courses: { data: null, error: null, status: 204 } })
    expect(await getPublishedCoursesOrThrow()).toStrictEqual([])
    expect(reportServerError).not.toHaveBeenCalled()
  })
})

describe('CS4: what visitors read inside a course', () => {
  it('asks only for published notes and the lessons of a planned course; the team\'s own reading asks for all', async () => {
    const asked: unknown[][] = []
    const rows: Record<string, unknown> = {
      courses: { ...COURSES[0] }, course_chapters: [{ id: 'h1', chapter_title: 'One', chapter_order: 1 }],
      course_lessons: [{ id: 'l1', title: 'First', slug: 'first', lesson_order: 1, chapter_id: 'h1' }], course_lesson_articles: [{ lesson_id: 'l1', article_order: 1, article_id: 'a1' }], articles: [],
    }
    const client = { from: (table: string) => {
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'order', 'single']) b[m] = () => b
      b.in = (column: string, values: unknown) => { if (table === 'articles') asked.push([column, values]); return b }
      b.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve({ data: rows[table], error: null, status: 200 }).then(res, rej)
      return b
    } }
    vi.mocked(getServerSupabase).mockImplementation((() => client) as unknown as typeof getServerSupabase)
    // Its one note is a draft: the lesson holds nothing for a visitor, and neither it nor its chapter is met (CS6).
    expect((await getCourseBySlug('bookkeeping'))?.chapters).toEqual([])
    expect(asked).toEqual([['id', ['a1']], ['status', ['published', 'lesson']]])
    asked.length = 0; expect((await getCourseBySlug('bookkeeping', true))?.chapters[0].lessons[0].articles).toEqual([]); expect(asked).toEqual([['id', ['a1']]])
  })
})
