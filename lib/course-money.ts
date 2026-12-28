// The money of the course tools, in ONE place: the design (the Course
// Planner), the lessons, the assessments and the quality checks record what a
// paid AI request cost through this piece, so they cannot drift apart.
import { reportServerError } from '@/lib/report-error'

export const COURSE_TOOLS = ['course planner', 'course lessons', 'course assessments', 'course checks'] as const
export type CourseTool = (typeof COURSE_TOOLS)[number]

/**
 * What a request cost is ADDED to its record in the database the moment the answer is back — never a total written
 * later, so no later write can overwrite it and a lost claim, a refused save or a call that dies afterwards cannot
 * lose it. `add` is the tool's own call of the database's `job_cost_add`; it answers false when the record itself is
 * gone (the course was deleted meanwhile). The answer here is false when the cost could NOT be added: logged and
 * reported once under the tool's name, never thrown — the making then says so (`unpaid`).
 */
export async function costAdded(tool: CourseTool, micros: number, add: () => Promise<unknown>): Promise<boolean> {
  if (micros <= 0) return true
  try {
    if ((await add()) !== false) return true
    console.error(`${tool}: a paid request was not added to its record`, 'no record')
    reportServerError(`${tool} cost not added`, new Error(`${tool} cost not added`), { area: 'admin', code: 'no-record' })
  } catch {
    console.error(`${tool}: a paid request was not added to its record`, 'the add failed')
    reportServerError(`${tool} cost not added`, new Error(`${tool} cost not added`), { area: 'admin', code: 'add-failed' })
  }
  return false
}
