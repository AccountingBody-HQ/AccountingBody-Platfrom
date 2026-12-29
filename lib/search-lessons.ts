// The site search's lessons (release B5; MB5F): a lesson of a published planned course is a result of its own, and leads
// to its page inside the course. The lessons have a query, a limit and a deadline of their own, beside the others: they
// push no note out and hold an answer up for 1.5 seconds at most. While no planned course is live on the site only the list
// of live courses is asked for, about once an hour.
// Never throws.
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { COURSE_KIND_PLANNED } from '@/lib/course-kinds'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

/** The most lessons one search shows; how many it looks at for them (some may belong to another site, or to a course taken back); how long it waits. */
export const LESSONS_MOST = 20, LESSONS_READ = 100, LESSONS_WAIT_MS = 1500
export interface PlacedLesson { id: string; title: string; excerpt: string; href: string; course: string }
type Row = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const read = async (what: string, query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> => {
  const { data, error } = await query
  if (error) throw Object.assign(new Error(`${what} could not be read (${errorCode(error)})`), { code: errorCode(error) })
  return Array.isArray(data) ? (data as Row[]) : []
}

/** The planned courses that visitors of the site can read now; kept for an hour and renewed when a course goes live or is taken back. */
async function readLiveCourses(platform: 'ab' | 'et'): Promise<{ id: string; slug: string; title: string }[]> {
  const courses = await read('live courses', getServerSupabase('publicRead').from('courses').select('id, slug, title').eq('kind', COURSE_KIND_PLANNED).eq('status', 'published').contains('show_on_sites', [platform]).limit(200))
  return courses.map(c => ({ id: str(c.id), slug: str(c.slug), title: str(c.title) }))
}
const KEY = ['public-search-live-courses']
const liveCourses = guardCachedRead(KEY, (platform: 'ab' | 'et') => unstable_cache(readLiveCourses, KEY, { revalidate: 3600, tags: ['courses'] })(platform))

async function lessonsFor(words: readonly string[], platform: 'ab' | 'et'): Promise<PlacedLesson[]> {
  const courses = await liveCourses(platform)
  if (courses.length === 0) return []
  const db = getServerSupabase('publicRead')
  let query = db.from('articles').select('id, title, excerpt').eq('status', 'lesson')
  for (const word of words) query = query.or(`title.ilike.%${word}%,excerpt.ilike.%${word}%`)
  const items = await read('lessons', query.order('published_at', { ascending: false, nullsFirst: false }).limit(LESSONS_READ))
  if (items.length === 0) return []
  const links = await read('lesson links', db.from('course_lesson_articles').select('lesson_id, article_id').in('article_id', items.map(i => i.id)).limit(100))
  const lessons = links.length ? await read('lesson rows', db.from('course_lessons').select('id, slug, course_id').in('id', links.map(l => l.lesson_id)).limit(100)) : []
  return items.flatMap(item => {
    const lesson = lessons.find(l => l.id === links.find(k => k.article_id === item.id)?.lesson_id)
    const course = courses.find(c => c.id === lesson?.course_id)
    return lesson && course ? [{ id: str(item.id), title: str(item.title), excerpt: str(item.excerpt), href: `/free-courses/${course.slug}/learn/${str(lesson.slug)}`, course: course.title }] : []
  }).slice(0, LESSONS_MOST)
}

/** `words`: already made safe for a pattern by the search. `onFail`: called when the lessons could not be read, or not in time. */
export async function findLessons(words: readonly string[], platform: 'ab' | 'et', onFail: () => void = () => {}): Promise<PlacedLesson[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>(done => { timer = setTimeout(() => done(null), LESSONS_WAIT_MS) })
  const found = lessonsFor(words, platform).catch(error => {
    console.error('[search] lesson lookup failed:', errorCode(error))
    reportServerError('search lesson lookup failed', error, { area: 'public' })
    onFail()
    return [] as PlacedLesson[]
  })
  const first = await Promise.race([found, late])
  clearTimeout(timer)
  if (first !== null) return first
  console.error('[search] lessons timed out')
  reportServerError('search lessons timed out', new Error('lessons not found in time'), { area: 'public' })
  onFail()
  return []
}
