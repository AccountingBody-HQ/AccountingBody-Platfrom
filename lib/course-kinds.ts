// The course system's words and sentences, in one place (release A1,
// migrations/0060_course_system_records.sql).
//
// - A course is "planned" when its `kind` column says so; empty means a
//   course as before. A planned course is built by the course system, so
//   the course editor refuses to change it.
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

// A filter for a read or a write of `articles` that leaves lesson items out
// (rows with no status are kept): the older admin tools never list, link or
// change a lesson item. Used as `.or(NOT_A_LESSON_ITEM)`.
export const NOT_A_LESSON_ITEM = `status.is.null,status.not.in.(${LESSON_STATUSES.join(',')})`

// The status words an admin tool may give an article by hand.
export const ORDINARY_ARTICLE_STATUSES = ['published', 'draft', 'archived'] as const
export function isOrdinaryArticleStatus(status: unknown): boolean {
  return typeof status === 'string' && (ORDINARY_ARTICLE_STATUSES as readonly string[]).includes(status)
}

// The database's code when another record still points at the one being
// deleted (the course system's records never delete with their parent).
export const TIE_REFUSED = '23503'

// The course system's own codes (migrations/0062_course_planner.sql):
// - the database stopped a change that only the course system may make;
// - the recycle bin's restore refused a copy that belongs to a planned course;
// - one of the course system's functions refused what it was asked;
// - a published course stands still until it is taken back (migrations/0067_course_publish.sql).
export const COURSE_SYSTEM_STOP = 'CS001'
export const RESTORE_PLANNED = 'CS002'
export const COURSE_SYSTEM_REFUSED = 'CS003'
export const COURSE_STANDS_STILL = 'CS004'

/** Said of a course that is not there (any more). */
export const COURSE_GONE = 'It is not in the list of courses any more. It may be in the Recycle bin.'

export const COURSE_SYSTEM_MESSAGES = {
  plannedCourse: 'This course is planned in the Course Planner and cannot be changed here. Nothing was changed.',
  // CF1: a deleted course can be brought back from the recycle bin, but a file that has left our store cannot: the files go first, by hand.
  courseHasFiles: 'This course has files for its learners. Delete them first, in “The files of the course” on this screen: a deleted course can be brought back, a deleted file cannot. Nothing was deleted.',
  courseFilesUnread: 'The files of this course could not be read just now, so the course was not deleted. Try again. Nothing was deleted.',
  courseHasDesign: 'This course has a design in the Course Planner, so it cannot be deleted here. Open the Course Planner to delete it. Nothing was deleted.',
  articleInUse:
    'This article is linked to a source, a video or a sound file, so it cannot be deleted here. Nothing was deleted.',
  // The gate release (lib/course-guards.ts): what the older tools never do.
  lessonItem: 'This is a lesson of a course planned in the Course Planner and cannot be changed here. Nothing was changed.',
  lessonItemDelete: 'This is a lesson of a course planned in the Course Planner and cannot be deleted here. Nothing was deleted.',
  articleInPlannedCourse:
    'This article is used by a lesson of a course planned in the Course Planner, so it cannot be deleted here. Nothing was deleted.',
  lessonStatusByHand: 'Only the Course Planner can mark something as a lesson. Nothing was changed.',
  lessonItemLink: 'A lesson of a planned course cannot be added to another course here. Nothing was changed.',
  courseCheckFailed: 'Could not check whether a planned course uses this. Nothing was changed.',
  // The planner release (migrations/0062).
  plannedCourseDelete: 'This course is planned in the Course Planner and cannot be deleted here. Nothing was deleted.',
  lessonStatusPublish: 'Only the Course Planner can mark something as a lesson. Nothing was published.',
  keptByCourseSystem: 'The Course Planner keeps this record, so it cannot be changed here. Nothing was changed.',
} as const
