// CS6: which lessons of the free courses hold something for a visitor: a note that visitors can read, a film, a sound file
// or a quiz. The course's page leaves the others out; the course list and the sitemap ask here, so that neither counts nor
// names a lesson that nobody can open.
//
// Server only. Two flat reads in parts of a hundred ids: one answer of the database holds at most 1,000 rows, and a long
// list of ids would make an address that it refuses.
import type { SupabaseClient } from '@supabase/supabase-js'

export interface LessonToShow { id: string; video_url?: string | null; audio_url?: string | null; external_quiz_url?: string | null }

/** The columns this needs of `course_lessons`. */
export const LESSON_MEDIA = 'video_url, audio_url, external_quiz_url'
/** The states of a note that visitors can read (one without a text is none, CS8): an ordinary one, and a lesson of a planned course that is published. */
export const SHOWN_IN_COURSE = ['published', 'lesson']
const PART = 100
const parts = (ids: string[]): string[][] => Array.from({ length: Math.ceil(ids.length / PART) }, (_, i) => ids.slice(i * PART, (i + 1) * PART))

/** The ids of the lessons that hold something. A failed read throws what `problem` makes of it. */
export async function lessonsShown(supabase: SupabaseClient, lessons: readonly LessonToShow[], problem: (table: string, status: number, error: { code?: unknown }) => Error): Promise<Set<string>> {
  const shown = new Set(lessons.filter(l => l.video_url || l.audio_url || l.external_quiz_url).map(l => l.id))
  const links: { lesson_id: string; article_id: string }[] = []
  for (const ids of parts(lessons.map(l => l.id).filter(id => !shown.has(id)))) {
    const { data, error, status } = await supabase.from('course_lesson_articles').select('lesson_id, article_id').in('lesson_id', ids)
    if (error) throw problem('course_lesson_articles', status, error)
    links.push(...((data as typeof links | null) ?? []))
  }
  const read = new Set<string>()
  for (const ids of parts(Array.from(new Set(links.map(k => k.article_id))))) {
    const { data, error, status } = await supabase.from('articles').select('id').in('id', ids).in('status', SHOWN_IN_COURSE).neq('content', '')
    if (error) throw problem('articles', status, error)
    for (const note of (data as { id: string }[] | null) ?? []) read.add(note.id)
  }
  for (const k of links) if (read.has(k.article_id)) shown.add(k.lesson_id)
  return shown
}
