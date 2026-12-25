// The course system's words and sentences, in one place (release A1,
// migrations/0060_course_system_records.sql).
//
// - A course is "planned" when its `kind` column says so; empty means a
//   course as before. A planned course is built by the course system, so
//   the Course Factory and the course editor refuse to change it.
// - A lesson written by the course system is a row of `articles` with a
//   status word of its own, so no reader of published articles shows it.
// - No import and no database call: safe on the server and in the browser.

export const COURSE_KIND_PLANNED = 'planned'

export const LESSON_STATUS_DRAFT = 'lesson-draft'
export const LESSON_STATUS_LIVE = 'lesson'
export const LESSON_STATUSES = [LESSON_STATUS_DRAFT, LESSON_STATUS_LIVE] as const
export type LessonStatus = (typeof LESSON_STATUSES)[number]

// True only for a course row whose `kind` is the planned word. A row read
// before the column existed has no `kind` and is a course as before.
export function isPlannedCourse(course: unknown): boolean {
  return typeof course === 'object' && course !== null && (course as { kind?: unknown }).kind === COURSE_KIND_PLANNED
}

export function isLessonStatus(status: unknown): status is LessonStatus {
  return typeof status === 'string' && (LESSON_STATUSES as readonly string[]).includes(status)
}

// The database's code when another record still points at the one being
// deleted (the course system's records never delete with their parent).
export const TIE_REFUSED = '23503'

export const COURSE_SYSTEM_MESSAGES = {
  plannedCourse: 'This course is planned in the course system and cannot be changed here. Nothing was changed.',
  courseHasDesign: 'This course has a course design in the course system, so it cannot be deleted here. Nothing was deleted.',
  articleInUse:
    'This article has a source or a media item in the course system, so it cannot be deleted here. Nothing was deleted.',
} as const
