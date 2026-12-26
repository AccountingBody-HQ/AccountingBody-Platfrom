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
  problems: 12,
  problemChars: 300,
} as const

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
  requests: number
  inputTokens: number
  outputTokens: number
  tries: number
  cut: number
  outside: number
  problems: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1000000000

export function said(problems: readonly string[]): string[] {
  return problems.slice(0, LESSON_MAKING_LIMITS.problems).map(p => p.replace(/\s+/g, ' ').trim().slice(0, LESSON_MAKING_LIMITS.problemChars)).filter(Boolean)
}

export function newLessonMaking(key: string, version: number, brief: string, date: string | null, sources: readonly string[]): LessonMaking {
  return { kind: 'lesson', key, version, brief, date, sources: [...sources], requests: 0, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] }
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
  return m as unknown as LessonMaking
}

/** True while the making is still of this design version and of this brief (a changed earlier lesson or source list makes another brief). */
export function isCurrentLesson(m: LessonMaking, version: number, brief: string): boolean {
  return m.version === version && m.brief === brief
}

/** After one request to the AI, whatever it answered. */
export function asked(m: LessonMaking, inputTokens: number | null, outputTokens: number | null): LessonMaking {
  return { ...m, requests: m.requests + 1, inputTokens: m.inputTokens + (inputTokens ?? 0), outputTokens: m.outputTokens + (outputTokens ?? 0) }
}

/** The platform's answer failed its checks: one more try is spent and the problems are said back. */
export function rejected(m: LessonMaking, problems: readonly string[]): LessonMaking {
  return { ...m, tries: m.tries + 1, problems: said(problems) }
}

/** A PASTED answer failed its checks: no try is spent (a paste costs the platform nothing and can be pasted again). */
export function refusedPaste(m: LessonMaking, problems: readonly string[]): LessonMaking {
  return { ...m, outside: m.outside + 1, problems: said(problems) }
}

export const CUT_OFF_PROBLEM = 'An earlier answer to this lesson was cut off before its end because it was too long. Write the lesson inside its word ranges, and return the whole answer.'

/** The platform's AI ran out of answer room: no try is spent; the lesson is asked again once, more briefly. */
export function cutOff(m: LessonMaking): LessonMaking {
  return { ...m, cut: m.cut + 1, problems: [CUT_OFF_PROBLEM] }
}

/** Why the platform's AI is not asked again for this lesson: the ONE cause that is said. */
export type LessonSpent = 'course' | 'cut' | 'tries' | null
export function spentCause(m: LessonMaking, courseRequests: number, lessons: number): LessonSpent {
  if (courseRequests >= lessons * LESSON_MAKING_LIMITS.requestsEachLesson) return 'course'
  if (m.cut >= LESSON_MAKING_LIMITS.cuts) return 'cut'
  return m.tries >= LESSON_MAKING_LIMITS.tries ? 'tries' : null
}

/** The prompt of the lesson; after a refused answer it ends with the problems to mend. The same words go to the platform's AI and to an outside one. */
export function lessonPromptOf(m: LessonMaking, promptText: string): string {
  if (m.problems.length === 0) return promptText
  return `${promptText}\n\nAN EARLIER ANSWER TO THIS LESSON WAS NOT ACCEPTED. Return the whole lesson again, with exactly these points mended:\n${m.problems.map(p => `- ${p}`).join('\n')}`
}
