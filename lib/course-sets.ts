// A question set that belongs to a planned course (migration 0065: course_id,
// design_version and item_key on question_sets; lesson_key and outcome_key on
// its questions). Such a set is made, made again and later published by the
// course tools only; the set editor, the lists and the counts of ordinary sets
// leave it alone.

/** The same, said of a read: nothing was changed by it, and nothing is shown. */
export const COURSE_SET_READ_REFUSED = 'This set belongs to a course. It is read and changed in the Course Planner, not here. Nothing is shown here.'

export const COURSE_SET_REFUSED = 'This set belongs to a course. It is made and changed in the Course Planner, not here. Nothing was changed.'

/** True for a row of question_sets that is tied to a course. */
export function isCourseSet(row: { course_id?: unknown } | null | undefined): boolean {
  return row !== null && row !== undefined && row.course_id !== null && row.course_id !== undefined
}

/** True for a row of questions that keeps the lesson it tests: only a course's set has such questions. */
export function isCourseQuestion(row: { lesson_key?: unknown } | null | undefined): boolean {
  return row !== null && row !== undefined && row.lesson_key !== null && row.lesson_key !== undefined
}
