// The kept topic headings of lessons (ED1, migration 0090): the ones a lesson was given after it was approved, beside its
// text and never in it, so that no word a person signed is touched. A lesson written since brings its headings itself.
import { topicsFrom, type TopicHeading } from '@/lib/lesson-form'
import { errorCode } from '@/lib/recycle-bin'
import { getServerSupabase } from '@/lib/supabase-server'

/** The headings of each lesson item, in order; a lesson without any is not in the map. A failed read throws. */
export async function readTopics(articleIds: readonly string[], reader: 'publicRead' | 'admin'): Promise<Map<string, TopicHeading[]>> {
  if (articleIds.length === 0) return new Map()
  const { data, error } = await getServerSupabase(reader).from('course_lesson_topics').select('article_id, place, opens, heading, lead').in('article_id', [...articleIds]).limit(1000)
  if (error) throw new Error(`lesson topics: the headings could not be read (${errorCode(error)})`)
  const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[]
  return new Map(Array.from(new Set(rows.map(r => String(r.article_id))), id => [id, topicsFrom(rows.filter(r => r.article_id === id))] as const))
}
