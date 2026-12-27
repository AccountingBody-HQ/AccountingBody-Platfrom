// The making of ONE assessment item of a planned course (release B3b), kept
// on the server. An item is one answer: the platform's AI's or one pasted
// from an outside AI. The record keeps which item of which design version it
// is for, the fingerprint of the item's OWN brief (its kept lessons' text is
// part of it), the date a tax item states, the tries spent and the tokens
// used. An answer that fails a check is never kept; an accepted one is saved
// at once by the database function, which closes this record in the same
// step. The counting itself is the lessons tool's (one piece, never a copy).
// Pure: reads and returns values, asks nothing and saves nothing.
import { LESSON_MAKING_LIMITS, type MakingCounts } from '@/lib/course-lessons/making'

export const ASSESSMENT_MAKING_LIMITS = {
  /** As a lesson: three answers that fail end one try; a second cut-off ends the asking. */
  tries: LESSON_MAKING_LIMITS.tries,
  cuts: LESSON_MAKING_LIMITS.cuts,
  /** A design's assessment items together ask the platform's AI at most this many times for each item. */
  requestsEachItem: 3,
  /** Of those requests, at most this many that were NEVER ANSWERED are left out of the count. */
  unanswered: LESSON_MAKING_LIMITS.unanswered,
} as const

export interface AssessmentMaking extends MakingCounts {
  kind: 'assessment'
  /** The item of the design: a1, a2, … */
  key: string
  /** The approved design's version and the fingerprint of the item's own brief: the making is of exactly these. */
  version: number
  brief: string
  /** The "valid as at" date fixed when the making started (a tax course), or null. */
  date: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1000000000

export function newAssessmentMaking(key: string, version: number, brief: string, date: string | null): AssessmentMaking {
  return { kind: 'assessment', key, version, brief, date, requests: 0, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] }
}

/** The making a job record keeps (its "steps" hold exactly one), or null when the record is not one. Never throws. */
export function readAssessmentMaking(steps: unknown): AssessmentMaking | null {
  const m = Array.isArray(steps) && steps.length === 1 ? steps[0] : null
  if (!isRecord(m) || m.kind !== 'assessment') return null
  if (typeof m.key !== 'string' || !/^a[1-9][0-9]?$/.test(m.key) || !count(m.version) || typeof m.brief !== 'string' || m.brief === '') return null
  if (m.date !== null && (typeof m.date !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(m.date))) return null
  if (!count(m.requests) || !count(m.inputTokens) || !count(m.outputTokens) || !count(m.tries) || !count(m.cut) || !count(m.outside)) return null
  if (!Array.isArray(m.problems) || !m.problems.every(p => typeof p === 'string')) return null
  if (m.failed !== undefined && !count(m.failed)) return null
  if (m.pasted !== undefined && typeof m.pasted !== 'boolean') return null
  if (m.unpaid !== undefined && !count(m.unpaid)) return null
  return m as unknown as AssessmentMaking
}

/** True while the making is still of this design version and of this brief (a lesson written again makes another brief). */
export function isCurrentAssessment(m: AssessmentMaking, version: number, brief: string): boolean {
  return m.version === version && m.brief === brief
}

/**
 * What the makings of ONE design version's items count toward the design's ceiling: every request, less the
 * unanswered ones up to the limit. `requests` and `failed` are the database's own sums (`course_requests`).
 */
export function assessmentsCounted(requests: number, failed: number): number {
  return Math.max(0, requests - Math.min(failed, ASSESSMENT_MAKING_LIMITS.unanswered))
}

/** Why the platform's AI is not asked again for this item: the ONE cause that is said. */
export type AssessmentSpent = 'design' | 'cut' | 'tries' | null
export function assessmentSpent(m: Pick<MakingCounts, 'cut' | 'tries'>, designRequests: number, items: number): AssessmentSpent {
  if (designRequests >= items * ASSESSMENT_MAKING_LIMITS.requestsEachItem) return 'design'
  if (m.cut >= ASSESSMENT_MAKING_LIMITS.cuts) return 'cut'
  return m.tries >= ASSESSMENT_MAKING_LIMITS.tries ? 'tries' : null
}

export const ASSESSMENT_CUT_OFF_PROBLEM = 'An earlier answer to this item was cut off before its end because it was too long. Write the item inside its limits, and return the whole answer.'

/**
 * The prompt of the item; after a refused answer it ends with the problems to mend. `platform` is true when the
 * prompt goes to the platform's AI: the problems of a PASTED answer (another AI's text, which it never saw) are then
 * left out. The prompt SHOWN for an outside AI always names the last problems.
 */
export function assessmentPromptOf(m: Pick<MakingCounts, 'problems' | 'pasted'>, promptText: string, platform = false): string {
  if (m.problems.length === 0 || (platform && m.pasted === true)) return promptText
  return `${promptText}\n\nAN EARLIER ANSWER TO THIS ITEM WAS NOT ACCEPTED. Return the whole item again, with exactly these points mended:\n${m.problems.map(p => `- ${p}`).join('\n')}`
}
