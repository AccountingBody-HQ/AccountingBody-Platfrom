// The making of ONE lesson, kept on the server (the lessons release, B3). A
// lesson is one answer: the platform's AI's or one pasted from an outside AI.
// The record keeps which lesson of which design version it is for, the
// fingerprint of the lesson's OWN brief, the date and the order of the
// sources it was started with, the tries spent and what the tokens cost. An
// answer that fails a check is never kept; an accepted one is saved at once
// by the database function, which closes this record in the same step.
// Pure: reads and returns values, asks nothing and saves nothing.

export const LESSON_MAKING_LIMITS = {
  /** The platform's AI is asked for one lesson at most this many times in a row (the first ask and two more, each with the problems). */
  tries: 3,
  /** An answer cut off by its room is asked again once, more briefly; after a second one the platform's AI is not asked for that lesson. */
  cuts: 2,
  /** A course's lessons together ask the platform's AI at most this many times for each lesson of the design. */
  requestsEachLesson: 3,
  /** Of the requests of ONE design version's lessons — over ALL their makings (M64; it was each making's own, so cancelling and starting again asked without end) — at most this many that were NEVER ANSWERED are left out of the course's count. */
  unanswered: 3,
  problems: 12,
  problemChars: 300,
} as const

/** The numbers EVERY making of the course system keeps (a lesson's, an assessment item's): the counting functions below take any record that holds them. */
export interface MakingCounts {
  requests: number
  failed?: number
  inputTokens: number
  outputTokens: number
  tries: number
  cut: number
  outside: number
  problems: string[]
  pasted?: boolean
  unpaid?: number
}

export interface LessonMaking {
  kind: 'lesson'
  key: string
  /** The approved design's version and the fingerprint of the lesson's own brief: the making is of exactly these. */
  version: number
  brief: string
  /** The "valid as at" date fixed when the making started (a tax course), or null. */
  date: string | null
  /** The kept sources' ids in the order of their marks: sources[0] is s1. */
  sources: string[]
  /** The content ID of the note of our own that the lesson is adapted from, when there is one. */
  note?: string
  requests: number
  /** ML1: how many of `requests` were never answered. A record written before ML1 has no such field: none. */
  failed?: number
  inputTokens: number
  outputTokens: number
  tries: number
  cut: number
  outside: number
  problems: string[]
  /** ML1: `problems` are those of a PASTED answer (an outside AI's), not of the platform's own. */
  pasted?: boolean
  /** MM1: how many answers' costs could NOT be added to the record (each was reported): the record's cost is too low by them; their tokens are in `inputTokens` and `outputTokens`. */
  unpaid?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1000000000

export function said(problems: readonly string[]): string[] {
  return problems.slice(0, LESSON_MAKING_LIMITS.problems).map(p => p.replace(/\s+/g, ' ').trim().slice(0, LESSON_MAKING_LIMITS.problemChars)).filter(Boolean)
}

export function newLessonMaking(key: string, version: number, brief: string, date: string | null, sources: readonly string[], note: string | null = null): LessonMaking {
  return { kind: 'lesson', key, version, brief, date, sources: [...sources], ...(note ? { note } : {}), requests: 0, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] }
}

/** The making a job record keeps (its "steps" hold exactly one), or null when the record is not one. Never throws. */
export function readLessonMaking(steps: unknown): LessonMaking | null {
  const m = Array.isArray(steps) && steps.length === 1 ? steps[0] : null
  if (!isRecord(m) || m.kind !== 'lesson') return null
  if (typeof m.key !== 'string' || !/^l[1-9][0-9]?$/.test(m.key) || !count(m.version) || typeof m.brief !== 'string' || m.brief === '') return null
  if (m.date !== null && (typeof m.date !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(m.date))) return null
  if (!Array.isArray(m.sources) || !m.sources.every(s => typeof s === 'string')) return null
  if (!count(m.requests) || !count(m.inputTokens) || !count(m.outputTokens) || !count(m.tries) || !count(m.cut) || !count(m.outside)) return null
  if (!Array.isArray(m.problems) || !m.problems.every(p => typeof p === 'string')) return null
  if (m.note !== undefined && (typeof m.note !== 'string' || !/^AB-ART-[0-9]{1,10}$/.test(m.note))) return null
  if (m.failed !== undefined && !count(m.failed)) return null
  if (m.pasted !== undefined && typeof m.pasted !== 'boolean') return null
  if (m.unpaid !== undefined && !count(m.unpaid)) return null
  return m as unknown as LessonMaking
}

/** True while the making is still of this design version and of this brief (a changed earlier lesson or source list makes another brief). */
export function isCurrentLesson(m: LessonMaking, version: number, brief: string): boolean {
  return m.version === version && m.brief === brief
}

/** ML1: BEFORE a request to the AI is made it is counted, and the count is written under the claim — a call that dies while the AI answers has still spent it. */
export function counted<M extends MakingCounts>(m: M): M {
  return { ...m, requests: m.requests + 1 }
}

/** After the AI answered (also with an empty text): the tokens it used. The request itself was counted before. */
export function answered<M extends MakingCounts>(m: M, inputTokens: number | null, outputTokens: number | null): M {
  return { ...m, inputTokens: m.inputTokens + (inputTokens ?? 0), outputTokens: m.outputTokens + (outputTokens ?? 0) }
}

/** The request that was counted got no answer at all (no text and no tokens came back). */
export function unanswered<M extends MakingCounts>(m: M): M {
  return { ...m, failed: (m.failed ?? 0) + 1 }
}

/** What the makings of ONE design version count toward the course's ceiling: every request, less the unanswered ones up to the limit — once for the course, however many makings they are spread over. */
export function requestsCounted(makings: readonly Pick<MakingCounts, 'requests' | 'failed'>[]): number {
  const asked = makings.reduce((n, m) => n + m.requests, 0)
  const failed = makings.reduce((n, m) => n + (m.failed ?? 0), 0)
  return asked - Math.min(failed, LESSON_MAKING_LIMITS.unanswered)
}

/** MM1: the cost of the answer just counted could not be added to the record. */
export function unpaid<M extends MakingCounts>(m: M): M {
  return { ...m, unpaid: (m.unpaid ?? 0) + 1 }
}

/** The request that was counted was never made (no key is set): the count is taken back. */
export function uncounted<M extends MakingCounts>(m: M): M {
  return { ...m, requests: Math.max(0, m.requests - 1) }
}

/** The platform's answer failed its checks: one more try is spent and the problems are said back. */
export function rejected<M extends MakingCounts>(m: M, problems: readonly string[]): M {
  return { ...m, tries: m.tries + 1, problems: said(problems), pasted: undefined }
}

/** A PASTED answer failed its checks: no try is spent (a paste costs the platform nothing and can be pasted again). */
export function refusedPaste<M extends MakingCounts>(m: M, problems: readonly string[]): M {
  return { ...m, outside: m.outside + 1, problems: said(problems), pasted: true }
}

export const CUT_OFF_PROBLEM = 'An earlier answer to this lesson was cut off before its end because it was too long. Write the lesson inside its word ranges, and return the whole answer.'

/** The platform's AI ran out of answer room: no try is spent; the lesson is asked again once, more briefly. */
export function cutOff<M extends MakingCounts>(m: M, problem: string = CUT_OFF_PROBLEM): M {
  return { ...m, cut: m.cut + 1, problems: [problem], pasted: undefined }
}

/** Why the platform's AI is not asked again for this lesson: the ONE cause that is said. */
export type LessonSpent = 'course' | 'cut' | 'tries' | null
export function spentCause(m: LessonMaking, courseRequests: number, lessons: number): LessonSpent {
  if (courseRequests >= lessons * LESSON_MAKING_LIMITS.requestsEachLesson) return 'course'
  if (m.cut >= LESSON_MAKING_LIMITS.cuts) return 'cut'
  return m.tries >= LESSON_MAKING_LIMITS.tries ? 'tries' : null
}

/**
 * The prompt of the lesson; after a refused answer it ends with the problems to mend. ML1: `platform` is true when the
 * prompt goes to the platform's AI — the problems of a PASTED answer (another AI's text, which it never saw) are then
 * left out: it is not told another's faults as its own. The prompt SHOWN for an outside AI always names the last problems.
 */
export function lessonPromptOf(m: LessonMaking, promptText: string, platform = false): string {
  if (m.problems.length === 0 || (platform && m.pasted === true)) return promptText
  return `${promptText}\n\nAN EARLIER ANSWER TO THIS LESSON WAS NOT ACCEPTED. Return the whole lesson again, with exactly these points mended:\n${m.problems.map(p => `- ${p}`).join('\n')}`
}
