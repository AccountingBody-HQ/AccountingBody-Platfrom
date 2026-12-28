// The site search's lessons (release B5): a lesson of a published planned course is a result of its own, and leads to
// its page inside the course. The search reads lesson items with the notes, in one query; this finds each one's place.
// A lesson whose course is not published, or not shown on this site, is no result. Never throws: lessons can never
// hold up or break the other results.
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import type { getServerSupabase } from '@/lib/supabase-server'

export const LESSON_ITEM = 'lesson'
export interface PlacedLesson { id: string; title: string; excerpt: string; href: string; course: string }
type Row = Record<string, unknown>
type Db = Pick<ReturnType<typeof getServerSupabase>, 'from'>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

export async function placeLessons(db: Db, items: readonly Row[], platform: 'ab' | 'et'): Promise<PlacedLesson[]> {
  // Asked only when a lesson matched: every other search costs the database nothing more.
  if (items.length === 0) return []
  try {
    const read = async (query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> => {
      const { data, error } = await query
      if (error) throw new Error(`lesson places could not be read (${errorCode(error)})`)
      return Array.isArray(data) ? (data as Row[]) : []
    }
    const links = await read(db.from('course_lesson_articles').select('lesson_id, article_id').in('article_id', items.map(i => i.id)).limit(100))
    const lessons = links.length ? await read(db.from('course_lessons').select('id, slug, course_id').in('id', links.map(l => l.lesson_id)).limit(100)) : []
    const courses = lessons.length ? await read(db.from('courses').select('id, slug, title').in('id', Array.from(new Set(lessons.map(l => l.course_id)))).eq('status', 'published').contains('show_on_sites', [platform]).limit(100)) : []
    return items.flatMap(item => {
      const lesson = lessons.find(l => l.id === links.find(k => k.article_id === item.id)?.lesson_id)
      const course = courses.find(c => c.id === lesson?.course_id)
      return lesson && course ? [{ id: str(item.id), title: str(item.title), excerpt: str(item.excerpt), href: `/free-courses/${str(course.slug)}/learn/${str(lesson.slug)}`, course: str(course.title) }] : []
    })
  } catch (error) {
    console.error('[search] lesson places failed:', errorCode(error))
    reportServerError('search lesson lookup failed', error, { area: 'public' })
    return []
  }
}
