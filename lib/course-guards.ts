// The course system's guards for the older admin tools (the gate release,
// migrations/0061_course_system_gate.sql): what those tools must never do to
// a course planned in the course system or to one of its lessons.
//
// - Server only. Every helper takes the route's own client; none creates one.
// - Reads are flat and checked with checkRead. null means "a read failed":
//   the caller then changes nothing (fail closed).
// - Logs carry short error codes only, never messages or row data.
// - The recycle bin's restore has its own guard inside the database function
//   (migrations/0061): it refuses a copy that belongs to a planned course.

import type { SupabaseClient } from '@supabase/supabase-js'
import { COURSE_KIND_PLANNED, isLessonStatus } from './course-kinds'
import { checkRead } from './db-check'
import { errorCode } from './recycle-bin'
import { shownNotes } from './course-build'

type Row = Record<string, unknown>

const IN_CHUNK = 100 // ids per .in() list
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// The valid ids in `column` of `rows`, each once.
function idsIn(rows: unknown, column: string): string[] {
  const found = new Set<string>()
  for (const row of Array.isArray(rows) ? rows : []) {
    const value = typeof row === 'object' && row !== null ? (row as Row)[column] : undefined
    if (typeof value === 'string' && UUID_RE.test(value)) found.add(value)
  }
  return Array.from(found)
}

const validIds = (values: readonly unknown[]) => idsIn(values.map((id) => ({ id })), 'id')

// The rows of `table` whose `key` is one of `values`, in chunks of 100.
async function readIn(supabase: SupabaseClient, table: string, columns: string, key: string, values: string[], label: string): Promise<Row[] | null> {
  const rows: Row[] = []
  for (let start = 0; start < values.length; start += IN_CHUNK) {
    const read = checkRead(await supabase.from(table).select(columns).in(key, values.slice(start, start + IN_CHUNK)), label)
    if (!read.ok) return null
    rows.push(...((read.data as unknown as Row[] | null) ?? []))
  }
  return rows
}

export type CourseParts = { courseIds?: readonly unknown[]; chapterIds?: readonly unknown[]; lessonIds?: readonly unknown[] }

// True when one of the named courses, or the course of one of the named
// chapters or lessons, is planned in the course system. Rows that no longer
// exist are no one's: they count as not planned.
export async function plannedCourseAmong(supabase: SupabaseClient, parts: CourseParts, label: string): Promise<boolean | null> {
  const courseIds = new Set(validIds(parts.courseIds ?? []))
  const lessonIds = validIds(parts.lessonIds ?? [])
  if (lessonIds.length > 0) {
    const lessons = await readIn(supabase, 'course_lessons', 'id, course_id', 'id', lessonIds, `${label}: lessons`)
    if (!lessons) return null
    idsIn(lessons, 'course_id').forEach((id) => courseIds.add(id))
  }
  const chapterIds = validIds(parts.chapterIds ?? [])
  if (chapterIds.length > 0) {
    const chapters = await readIn(supabase, 'course_chapters', 'id, course_id', 'id', chapterIds, `${label}: chapters`)
    if (!chapters) return null
    idsIn(chapters, 'course_id').forEach((id) => courseIds.add(id))
  }
  if (courseIds.size === 0) return false
  const courses = await readIn(supabase, 'courses', 'id, kind', 'id', Array.from(courseIds), `${label}: courses`)
  if (!courses) return null
  return courses.some((course) => course.kind === COURSE_KIND_PLANNED)
}

// True when an article is linked into a lesson of a planned course.
export async function articleInPlannedCourse(supabase: SupabaseClient, articleId: string, label: string): Promise<boolean | null> {
  if (!UUID_RE.test(articleId)) return false
  const links = checkRead(await supabase.from('course_lesson_articles').select('lesson_id').eq('article_id', articleId), `${label}: lesson links`)
  if (!links.ok) return null
  const lessonIds = idsIn(links.data, 'lesson_id')
  return lessonIds.length === 0 ? false : plannedCourseAmong(supabase, { lessonIds }, label)
}

// True when one of the articles is a lesson written by the course system.
// The status is read and tested here, not filtered by the database, so one
// rule (isLessonStatus) decides everywhere.
export async function lessonItemsAmong(supabase: SupabaseClient, articleIds: readonly unknown[], label: string): Promise<boolean | null> {
  const ids = validIds(articleIds)
  if (ids.length === 0) return false
  const articles = await readIn(supabase, 'articles', 'id, status', 'id', ids, label)
  if (!articles) return null
  return articles.some((article) => isLessonStatus(article.status))
}

export const LAST_NOTE_OF_A_COURSE = 'This is the last note of a published course, and visitors would find the course empty. Put another published note into the course first, or set the course to draft. Nothing was changed.'
// True when a published course (not a planned one: its own system holds it) shows visitors this note and no other (CS6): the
// note is then neither deleted nor taken off the site.
export async function lastNoteOfACourse(supabase: SupabaseClient, articleId: string, label: string): Promise<boolean | null> {
  if (!UUID_RE.test(articleId)) return false
  const links = checkRead(await supabase.from('course_lesson_articles').select('lesson_id').eq('article_id', articleId), `${label}: lesson links`)
  if (!links.ok) return null
  const lessonIds = idsIn(links.data, 'lesson_id')
  if (lessonIds.length === 0) return false
  const lessons = await readIn(supabase, 'course_lessons', 'id, course_id', 'id', lessonIds, `${label}: lessons`)
  const courses = lessons && await readIn(supabase, 'courses', 'id, kind, status', 'id', idsIn(lessons, 'course_id'), `${label}: courses`)
  if (!courses) return null
  for (const course of courses.filter((c) => c.status === 'published' && c.kind !== COURSE_KIND_PLANNED)) {
    const shown = await shownNotes(supabase, String(course.id))
    if (shown === null) return null
    if (shown.length > 0 && shown.every((n) => n.article_id === articleId)) return true
  }
  return false
}

// After a course, an article or a media item is deleted: the course system's
// rows that name it by id (they have no tie to it) are removed. Best effort:
// never throws, never changes the caller's answer.
export async function clearCourseSystemRows(supabase: SupabaseClient, kind: 'course' | 'article' | 'media', id: string): Promise<void> {
  if (!UUID_RE.test(id)) return
  try {
    const links = await supabase.from('content_family_links').delete().eq('item_kind', kind).eq('item_id', id)
    if (links.error) console.error('course system: family links not cleared', errorCode(links.error))
    const jobs = await supabase.from('production_jobs').delete().eq('subject_kind', kind).eq('subject_id', id)
    if (jobs.error) console.error('course system: jobs not cleared', errorCode(jobs.error))
  } catch (error) {
    console.error('course system: rows not cleared', errorCode(error))
  }
}
