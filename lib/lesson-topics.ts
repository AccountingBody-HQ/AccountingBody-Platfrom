// What stands beside a lesson's text and not in it (ED1, ED2): the topic headings a lesson was given after it was approved
// (migration 0090), so that no word a person signed is touched, and the names of the lessons just before and just after
// it in its course. A lesson written since brings its headings itself.
import { topicsFrom, type Beside } from '@/lib/lesson-form'
import { errorCode } from '@/lib/recycle-bin'
import { getServerSupabase } from '@/lib/supabase-server'

type Row = Record<string, unknown>
const place = (key: unknown): number => Number(/^l([1-9][0-9]{0,2})$/.exec(String(key))?.[1] ?? 0)

/** What stands beside each lesson item. An item that is no lesson of a course has neither headings nor neighbours. A failed read throws. */
export async function readBeside(articleIds: readonly string[], reader: 'publicRead' | 'admin'): Promise<Map<string, Beside>> {
  if (articleIds.length === 0) return new Map()
  const db = getServerSupabase(reader)
  const rows = async (what: string, read: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> => {
    const { data, error } = await read
    if (error) throw new Error(`beside a lesson: ${what} could not be read (${errorCode(error)})`)
    return (Array.isArray(data) ? data : []) as Row[]
  }
  const [kept, links] = await Promise.all([
    rows('the headings', db.from('course_lesson_topics').select('article_id, place, opens, heading, lead').in('article_id', [...articleIds]).limit(1000)),
    rows('the links', db.from('course_lesson_articles').select('lesson_id, article_id').in('article_id', [...articleIds]).limit(1000)),
  ])
  const own = links.length ? await rows('the lessons', db.from('course_lessons').select('id, course_id, lesson_key').in('id', links.map(l => l.lesson_id)).limit(1000)) : []
  const all = own.length ? await rows('the neighbours', db.from('course_lessons').select('course_id, lesson_key, title').in('course_id', Array.from(new Set(own.map(l => l.course_id)))).limit(1000)) : []
  return new Map(articleIds.map(id => {
    const lesson = own.find(l => links.some(k => k.article_id === id && k.lesson_id === l.id)), at = place(lesson?.lesson_key)
    const title = (n: number) => (at > 0 && n > 0 ? String(all.find(l => l.course_id === lesson?.course_id && place(l.lesson_key) === n)?.title ?? '') : '')
    return [id, { topics: topicsFrom(kept.filter(r => r.article_id === id)), before: title(at - 1), after: title(at + 1) }] as const
  }))
}
