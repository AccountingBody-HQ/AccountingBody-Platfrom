// The making of ONE quality check of a planned course, kept on the server (release B4). A check is one answer: the
// platform's checking model's, or one pasted from an outside AI. The record keeps what is checked, of which design
// version, the id of the exact prompt and the database's fingerprint of the text it was made from (an answer speaks
// of sentence numbers: it means nothing for another text), the tries spent and the tokens used. An answer that
// fails its reading is never kept. The counting is the lessons tool's (one piece, never a copy). Pure.
import { LESSON_MAKING_LIMITS, type MakingCounts } from '@/lib/course-lessons/making'

export type CheckKind = 'claims' | 'academic'
/** The academic review's one subject. */
export const COURSE_KEY = 'course'

export const CHECK_MAKING_LIMITS = {
  tries: LESSON_MAKING_LIMITS.tries,
  cuts: LESSON_MAKING_LIMITS.cuts,
  /** A course's checks together ask the checking model at most this many times for each lesson and for the course. */
  requestsEach: 3,
  unanswered: LESSON_MAKING_LIMITS.unanswered,
} as const

export interface CheckMaking extends MakingCounts {
  kind: 'check'
  check: CheckKind
  key: string
  version: number
  /** The id of the prompt this check was started with, and the database's fingerprint of what it reads. */
  prompt: string
  stamp: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1000000000

/** True for a check that can exist: a lesson's claims check, or the review of the course. */
export function isSubject(check: unknown, key: unknown): check is CheckKind {
  return check === 'academic' ? key === COURSE_KEY : check === 'claims' && typeof key === 'string' && /^l[1-9][0-9]?$/.test(key)
}

export function newCheckMaking(check: CheckKind, key: string, version: number, prompt: string, stamp: string): CheckMaking {
  return { kind: 'check', check, key, version, prompt, stamp, requests: 0, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] }
}

/** The making a job record keeps (its "steps" hold exactly one), or null when the record is not one. Never throws. */
export function readCheckMaking(steps: unknown): CheckMaking | null {
  const m = Array.isArray(steps) && steps.length === 1 ? steps[0] : null
  if (!isRecord(m) || m.kind !== 'check' || !isSubject(m.check, m.key) || !count(m.version)) return null
  if (typeof m.prompt !== 'string' || m.prompt === '' || typeof m.stamp !== 'string' || m.stamp === '') return null
  if (![m.requests, m.inputTokens, m.outputTokens, m.tries, m.cut, m.outside].every(count)) return null
  if (!Array.isArray(m.problems) || !m.problems.every(p => typeof p === 'string')) return null
  if ((m.failed !== undefined && !count(m.failed)) || (m.unpaid !== undefined && !count(m.unpaid)) || (m.pasted !== undefined && typeof m.pasted !== 'boolean')) return null
  return m as unknown as CheckMaking
}

/** True while the making is still of this design version, this exact prompt and this exact text. */
export function isCurrentCheck(m: CheckMaking, version: number, prompt: string, stamp: string): boolean {
  return m.version === version && m.prompt === prompt && m.stamp === stamp
}

export const checksMost = (lessons: number): number => (lessons + 1) * CHECK_MAKING_LIMITS.requestsEach

/** What the checks of ONE design version count toward its ceiling: every request, less the unanswered ones up to the limit. */
export function checksCounted(requests: number, failed: number): number {
  return Math.max(0, requests - Math.min(failed, CHECK_MAKING_LIMITS.unanswered))
}

/** Why the checking model is not asked again: the ONE cause that is said. */
export type CheckSpent = 'design' | 'cut' | 'tries' | null
export function checkSpent(m: Pick<MakingCounts, 'cut' | 'tries'>, used: number, lessons: number): CheckSpent {
  if (used >= checksMost(lessons)) return 'design'
  if (m.cut >= CHECK_MAKING_LIMITS.cuts) return 'cut'
  return m.tries >= CHECK_MAKING_LIMITS.tries ? 'tries' : null
}

export const CHECK_CUT_OFF_PROBLEM = 'An earlier answer was cut off before its end because it was too long. Keep every note to one short sentence, and return the whole answer.'

/** The prompt of the check; after a refused answer it ends with the problems to mend. `platform`: the problems of a PASTED answer are left out (the checking model never saw it). */
export function checkPromptOf(m: Pick<MakingCounts, 'problems' | 'pasted'>, promptText: string, platform = false): string {
  if (m.problems.length === 0 || (platform && m.pasted === true)) return promptText
  return `${promptText}\n\nAN EARLIER ANSWER WAS NOT ACCEPTED. Return the whole answer again, with exactly these points mended:\n${m.problems.map(p => `- ${p}`).join('\n')}`
}
