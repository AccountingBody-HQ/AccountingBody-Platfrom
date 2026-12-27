// The making of a course design, kept on the server step by step (the
// planner release, B2; FINDINGS NZZZZZZO). The browser only says "next step":
// the frame, each accepted lesson step, the tries spent and what the AI's
// tokens cost are kept in the making's job record, so a closed tab or a time
// limit loses one step, never the design. Everything here is pure: it reads
// and returns values, asks nothing and saves nothing (lib/course-planner/
// http.ts does both). An answer that failed a check is never kept.
import {
  checkLessonStep, designKey, framePromptText, lessonStepPromptText, lessonsOfSteps, mergeDesignSteps, planDesignSteps, runGate,
} from '@/lib/content-engine'
import { DESIGN_WORDS } from '@/lib/content-engine/blueprints/course-design'
import { FAR_UNDER } from '@/lib/content-engine/word-limits'
import { sha16 } from '@/lib/content-engine/canonical'
import type { CompiledPrompt, DesignLessonStep, DesignPlan, Finding } from '@/lib/content-engine'

export const MAKING_LIMITS = {
  /** The platform's AI is asked for one step at most this many times in a row (the first ask and two more, each with the problems). */
  tries: 3,
  /** The whole making asks the AI at most this many times. */
  requests: 30,
  /** MM1: ALL the makings of one plan (the same prompt text: the same plan and sources) ask the AI at most this many times together — three designs' worth. A changed plan is another text and starts its own count. */
  requestsEachPlan: 90,
  /** After the joined design was refused for its lessons this many times, the platform's AI is not asked for them again: the design waits for a paste. */
  joins: 2,
  /** An answer cut off by its room is asked again once, more briefly; after a second one the platform's AI is not asked for that step. */
  cuts: 2,
  /** At most this many problems are kept and said back, each cut to `problemChars`: one for each lesson of the longest step. */
  problems: 12,
  problemChars: 300,
} as const

/** The nine fields of a lesson of a design, as the design gate wants them. */
export const DESIGN_LESSON_FIELDS = ['id', 'chapter', 'title', 'aim', 'outcomes', 'introduces', 'buildsOn', 'searchPhrase', 'example'] as const

/** What the job record keeps of one making. */
export interface Making {
  /** Which prompt made it: the id, the version and the fingerprint of the prompt TEXT (the id alone does not say which text). */
  promptId: string
  promptVersion: string
  promptSha: string
  requests: number
  inputTokens: number
  outputTokens: number
  /** The accepted frame as parsed, or null while it is still to be made. */
  frame: unknown
  /** The accepted lesson steps' answers as parsed, in order. */
  lessons: unknown[]
  /** Tries already spent on the step now due, and what its last answer got wrong. */
  tries: number
  problems: string[]
  /** The saved design's version, once it is saved. */
  version: number | null
  /** How often the joined design was refused for its lessons; how often the step now due was cut off; answers pasted from an outside AI. */
  joins: number
  cut: number
  outside: number
  /** MM1: how many answers' costs could NOT be added to the record (each was reported): the record's cost is too low by them. */
  unpaid?: number
}

export type Due =
  | { kind: 'frame' }
  | { kind: 'lessons'; index: number; plan: DesignPlan }
  | { kind: 'join'; plan: DesignPlan }
  | { kind: 'broken' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1000000000

function said(problems: readonly string[]): string[] {
  return problems.slice(0, MAKING_LIMITS.problems).map(p => p.replace(/\s+/g, ' ').trim().slice(0, MAKING_LIMITS.problemChars)).filter(Boolean)
}

export function newMaking(compiled: CompiledPrompt): Making {
  return {
    promptId: compiled.promptId, promptVersion: compiled.promptVersion, promptSha: sha16(compiled.text),
    requests: 0, inputTokens: 0, outputTokens: 0, frame: null, lessons: [], tries: 0, problems: [], version: null, joins: 0, cut: 0, outside: 0,
  }
}

/** The making a job record keeps (its "steps" hold exactly one), or null when the record is not one. Never throws. */
export function readMaking(steps: unknown): Making | null {
  const m = Array.isArray(steps) && steps.length === 1 ? steps[0] : null
  if (!isRecord(m)) return null
  const texts = [m.promptId, m.promptVersion, m.promptSha]
  if (!texts.every(t => typeof t === 'string' && t !== '')) return null
  if (!count(m.requests) || !count(m.inputTokens) || !count(m.outputTokens) || !count(m.tries)) return null
  if (!Array.isArray(m.lessons) || !Array.isArray(m.problems) || !m.problems.every(p => typeof p === 'string')) return null
  if (m.frame !== null && !isRecord(m.frame)) return null
  if (m.version !== null && !count(m.version)) return null
  if (m.unpaid !== undefined && !count(m.unpaid)) return null
  // A record made before these three were kept reads as none of each.
  return { ...(m as unknown as Making), joins: count(m.joins) ? m.joins : 0, cut: count(m.cut) ? m.cut : 0, outside: count(m.outside) ? m.outside : 0 }
}

/** MM1: the cost of the answer just counted could not be added to the record. */
export function unpaid(m: Making): Making {
  return { ...m, unpaid: (m.unpaid ?? 0) + 1 }
}

/** MM1: how often the platform's AI was asked by the makings of ONE prompt text (a plan and its sources), over every making of the course. */
export function planRequests(makings: readonly Making[], promptSha: string): number {
  return makings.reduce((n, m) => n + (m.promptSha === promptSha ? m.requests : 0), 0)
}

/** True while the plan and its sources still compile to the prompt this making was started with. */
export function isCurrent(m: Making, compiled: CompiledPrompt): boolean {
  return m.promptId === compiled.promptId && m.promptVersion === compiled.promptVersion && m.promptSha === sha16(compiled.text)
}

/** What the making needs next. "broken" only when the kept frame can no longer be planned (it was checked when it was accepted). */
export function dueOf(m: Making, compiled: CompiledPrompt): Due {
  if (m.frame === null) return { kind: 'frame' }
  const { plan } = planDesignSteps(m.frame, compiled)
  if (!plan || m.lessons.length > plan.steps.length) return { kind: 'broken' }
  return m.lessons.length < plan.steps.length ? { kind: 'lessons', index: m.lessons.length, plan } : { kind: 'join', plan }
}

/** How far the making is: steps done, and the number of steps once the frame says it. */
export function progressOf(m: Making, compiled: CompiledPrompt): { done: number; total: number | null } {
  const due = dueOf(m, compiled)
  const total = due.kind === 'lessons' || due.kind === 'join' ? due.plan.steps.length + 1 : null
  return { done: (m.frame === null ? 0 : 1) + m.lessons.length, total }
}

/**
 * The prompt of the step now due; after a refused answer it ends with the problems to mend. '' when no step asks
 * the AI. The same words go to the platform's AI and to an outside one, which may not have given that answer.
 */
export function promptOf(m: Making, compiled: CompiledPrompt, due: Due): string {
  const text = due.kind === 'frame' ? framePromptText(compiled)
    : due.kind === 'lessons' ? lessonStepPromptText(compiled, m.frame, due.plan, due.index, m.lessons) : ''
  if (text === '' || m.problems.length === 0) return text
  return `${text}\n\nAN EARLIER ANSWER TO THIS STEP WAS NOT ACCEPTED. Return the whole answer for this step, with exactly these points mended:\n${m.problems.map(p => `- ${p}`).join('\n')}`
}

/** The three findings a frame raises only because its lessons are still to come. */
function onlyForNoLessons(f: Finding): boolean {
  return f.check === 'words.total' ||
    (f.check === 'design.shape' && f.message.indexOf('There are 0 lessons') === 0) ||
    (f.check === 'design.size' && f.message.indexOf('The course has 0 lessons') === 0)
}

/**
 * What is wrong with a frame, BEFORE any lesson step is paid for: its lesson plan, and every error the ONE design
 * gate raises on the frame joined with no lessons, but for the three an empty lesson list causes. [] when it stands.
 */
export function frameFaults(value: unknown, compiled: CompiledPrompt): string[] {
  const { plan, problems } = planDesignSteps(value, compiled)
  if (!plan) return said(problems)
  const joined = mergeDesignSteps(value, [{ lessons: [] }])
  if (!joined.value) return said(joined.problems)
  return said(runGate(JSON.stringify(joined.value), compiled).findings.filter(f => f.severity === 'error' && !onlyForNoLessons(f)).map(f => f.message))
}

/**
 * What is wrong with one lesson step's answer, before the next step is asked: the library's own check, then nine
 * fields in each lesson, each lesson in the chapter the frame plans for it, and no title, search phrase or new
 * term that an earlier lesson (or an earlier lesson of this step) already has. [] when it stands.
 */
export function stepFaults(value: unknown, step: DesignLessonStep, plan: DesignPlan, earlier: readonly unknown[]): string[] {
  const basic = checkLessonStep(value, step)
  if (basic.length) return said(basic)
  const lessons = (value as { lessons: Record<string, unknown>[] }).lessons
  const problems: string[] = []
  const done = lessonsOfSteps(earlier)
  for (const l of lessons) {
    if (Object.keys(l).length !== DESIGN_LESSON_FIELDS.length || !DESIGN_LESSON_FIELDS.every(f => f in l)) {
      problems.push(`Lesson ${String(l.id)} needs exactly these fields: ${DESIGN_LESSON_FIELDS.join(', ')}.`)
    }
  }
  const expected: { id: string; lessons: number }[] = []
  for (const c of plan.chapters) {
    if (step.chapters.indexOf(c.id) < 0) continue
    const left = c.lessons - done.filter(l => l.chapter === c.id).length
    for (let i = 0; i < left && expected.length < lessons.length; i++) expected.push(c)
  }
  lessons.forEach((l, i) => {
    const want = expected[i]
    if (want && l.chapter !== want.id) problems.push(`Lesson ${String(l.id)} must be in chapter ${want.id}: the frame plans ${want.lessons} ${want.lessons === 1 ? 'lesson' : 'lessons'} for it, and a chapter's lessons stand together.`)
  })
  const titles = new Map<string, string>()
  const phrases = new Map<string, string>()
  const terms = new Map<string, string>()
  const keyOf = (text: unknown) => (typeof text === 'string' ? designKey(text) : '')
  const note = (l: Record<string, unknown>, fresh: boolean) => {
    const id = String(l.id)
    const title = keyOf(l.title)
    if (title !== '') {
      const first = titles.get(title)
      if (first && fresh) problems.push(`Lesson ${id} has the same title as lesson ${first}; every lesson has its own title.`)
      else if (!first) titles.set(title, id)
    }
    const phrase = keyOf(l.searchPhrase)
    if (phrase !== '') {
      const first = phrases.get(phrase)
      if (first && fresh) problems.push(`Lesson ${id} has the same search phrase as lesson ${first}; every lesson has its own search phrase.`)
      else if (!first) phrases.set(phrase, id)
    }
    for (const t of Array.isArray(l.introduces) ? l.introduces : []) {
      const term = keyOf(t)
      if (term === '') continue
      const first = terms.get(term)
      if (first && fresh) problems.push(`Lesson ${id} introduces "${String(t).slice(0, 60)}", which lesson ${first} already introduces; a term is introduced once.`)
      else if (!first) terms.set(term, id)
    }
  }
  for (const l of done) note(l, false)
  for (const l of lessons) note(l, true)
  return said(problems)
}

/**
 * The words of the design so far, with this step's answer: over the most a whole design may have, the step is
 * refused NOW and not at the join, after every later step was paid for. [] when it fits.
 */
export function wordFaults(m: Making, due: Due, value: unknown, compiled: CompiledPrompt): string[] {
  const frame = due.kind === 'frame' ? value : m.frame
  const lessons = due.kind === 'lessons' ? [...m.lessons, value] : m.lessons
  const merged = mergeDesignSteps(frame, lessons.length ? lessons : [{ lessons: [] }])
  if (!merged.value) return []
  const words = runGate(JSON.stringify(merged.value), compiled).stats.words
  return words > DESIGN_WORDS.max ? [`The design so far has ${words} words, and a whole design has at most ${DESIGN_WORDS.max}: write the texts of this step more briefly.`] : []
}

/** The frame and every lesson step joined into one design, and what the ONE design gate says of it. */
export function joinOf(m: Making, compiled: CompiledPrompt): { value: unknown; errors: Finding[]; warnings: Finding[]; words: number } {
  const merged = mergeDesignSteps(m.frame, m.lessons)
  if (!merged.value) return { value: null, errors: merged.problems.map(message => ({ check: 'parse.json' as const, severity: 'error' as const, message })), warnings: [], words: 0 }
  const card = runGate(JSON.stringify(merged.value), compiled)
  return {
    value: merged.value,
    errors: card.findings.filter(f => f.severity === 'error'),
    warnings: card.findings.filter(f => f.severity === 'warning'),
    words: card.stats.words,
  }
}

/** The faults of a whole design that only the last lessons can mend: an outcome no lesson teaches, a case no example names. */
function forTheLastStep(f: Finding): boolean {
  return (f.check === 'design.outcomes' && f.message.indexOf('No lesson teaches outcome') === 0) || (f.check === 'design.case' && f.path === 'courseDesign.lessons')
}

/**
 * What the ONE design gate says of a lesson step's answer BEFORE it is kept: the design is joined as far as it
 * exists (the frame, the steps already kept and this one) and the gate's errors that are this step's own are
 * said back — a text over its limit, an outcome that is not in the design, a lesson that builds on a later one —
 * and, at the LAST step, the faults of the whole design that only lessons can mend. So an answer that would be
 * refused when the whole design is checked is asked again at once. No rule lives here: every one is the gate's.
 */
export function stepGateFaults(frame: unknown, earlier: readonly unknown[], value: unknown, plan: DesignPlan, index: number, compiled: CompiledPrompt): string[] {
  const step = plan.steps[index]
  const merged = mergeDesignSteps(frame, [...earlier, value])
  if (!step || !merged.value) return said(merged.problems)
  const last = index === plan.steps.length - 1
  const card = runGate(JSON.stringify(merged.value), compiled)
  const own = card.findings.filter(f => {
    if (f.severity !== 'error') return false
    const lesson = /^courseDesign\.lessons\[([0-9]+)\]/.exec(f.path ?? '')
    if (lesson) return Number(lesson[1]) + 1 >= step.from && Number(lesson[1]) + 1 <= step.to
    return last && forTheLastStep(f)
  })
  const problems = own.map(f => laterLesson(f.message, step.to, plan))
  // A whole design far under its words is refused at the join, and only lessons can still add any: said at the last step.
  const least = Math.ceil(FAR_UNDER * DESIGN_WORDS.min)
  if (last && card.stats.words < least) {
    problems.push(`The whole design has ${card.stats.words} words and needs at least ${least}: say more in the aims and examples of this step's lessons, inside their limits.`)
  }
  return said(problems)
}

/** The gate reads the design as far as it exists, so a lesson planned for a LATER step is unknown to it: said here as what it is. */
function laterLesson(message: string, to: number, plan: DesignPlan): string {
  const m = /^Lesson (l[0-9]+) builds on "(l([1-9][0-9]*))", which is not a lesson of the design\.$/.exec(message)
  const total = plan.chapters.reduce((n, c) => n + c.lessons, 0)
  return m && Number(m[3]) > to && Number(m[3]) <= total ? `Lesson ${m[1]} builds on ${m[2]}, which is a later lesson; a lesson builds only on earlier ones.` : message
}

/**
 * A pasted answer that belongs to ANOTHER step, named as such (the checks of the step that is due would only
 * say that its shape is wrong): the frame pasted where lessons are due, or lessons where the frame is due.
 * null when the answer is not recognisably another step's.
 */
export function otherStepOf(value: unknown, due: { kind: 'frame' } | { kind: 'lessons'; plan: DesignPlan; index: number }): string | null {
  if (!isRecord(value)) return null
  if (due.kind === 'lessons' && 'courseDesign' in value) {
    const step = due.plan.steps[due.index]
    return `This is the answer to step 1 (the frame of the course), which is already kept. Step ${due.index + 2} of ${due.plan.steps.length + 1} is due: lessons l${step.from} to l${step.to}. Run the prompt that is shown now and paste its answer.`
  }
  if (due.kind === 'frame' && !('courseDesign' in value) && Array.isArray(value.lessons)) {
    return 'This is the answer to a lessons step, and step 1 (the frame of the course) is due first. Run the prompt that is shown now and paste its answer.'
  }
  return null
}

/**
 * When the joined design is refused: the lesson step to ask again (it and every later step are made again) with
 * the problems that are its own, or null when a fault is the frame's — then the making ends and is started again.
 */
export function redoOf(errors: readonly Finding[], plan: DesignPlan): { from: number; problems: string[] } | null {
  const last = plan.steps.length - 1
  const at: number[] = []
  for (const f of errors) {
    const lesson = /^courseDesign\.lessons\[([0-9]+)\]/.exec(f.path ?? '')
    if (lesson) {
      const n = Number(lesson[1]) + 1
      const step = plan.steps.findIndex(s => n >= s.from && n <= s.to)
      if (step < 0) return null
      at.push(step)
    } else if (forTheLastStep(f)) at.push(last)
    else return null
  }
  if (at.length === 0) return null
  const from = Math.min(...at)
  return { from, problems: said(errors.filter((_, i) => at[i] === from).map(f => f.message)) }
}

/** ML1: BEFORE a request to the AI is made it is counted, and the count is written under the claim — a call that dies while the AI answers has still spent it. */
export function counted(m: Making): Making {
  return { ...m, requests: m.requests + 1 }
}

/** After the AI answered (also with an empty text): the tokens it used. The request itself was counted before. */
export function answered(m: Making, inputTokens: number | null, outputTokens: number | null): Making {
  return { ...m, inputTokens: m.inputTokens + (inputTokens ?? 0), outputTokens: m.outputTokens + (outputTokens ?? 0) }
}

/** The request that was counted was never made (no key is set): the count is taken back. */
export function uncounted(m: Making): Making {
  return { ...m, requests: Math.max(0, m.requests - 1) }
}

/** One request and its tokens in one step. No route calls it since ML1 (a request is `counted` before it is made and `answered` after): it stands for the test that holds those two equal to it. */
export function asked(m: Making, inputTokens: number | null, outputTokens: number | null): Making {
  return { ...m, requests: m.requests + 1, inputTokens: m.inputTokens + (inputTokens ?? 0), outputTokens: m.outputTokens + (outputTokens ?? 0) }
}

/** The step's answer stood its checks: it is kept, and the next step starts with no tries spent. */
export function accepted(m: Making, due: Due, value: unknown): Making {
  if (due.kind === 'frame') return { ...m, frame: value, tries: 0, cut: 0, problems: [] }
  if (due.kind === 'lessons') return { ...m, lessons: [...m.lessons, value], tries: 0, cut: 0, problems: [] }
  return m
}

/** The step's answer failed its checks: it is NOT kept; one more try is spent and the problems are said back. */
export function rejected(m: Making, problems: readonly string[]): Making {
  return { ...m, tries: m.tries + 1, problems: said(problems) }
}

/**
 * A PASTED answer failed its checks: it is NOT kept and the problems are said back. No try is spent: the tries
 * bound what the platform's AI may be asked, and a paste costs the platform nothing and can be pasted again.
 */
export function refusedPaste(m: Making, problems: readonly string[]): Making {
  return { ...m, problems: said(problems) }
}

/** The joined design was refused for lessons: the steps from `from` on are dropped and that step is asked again. */
export function redone(m: Making, redo: { from: number; problems: string[] }): Making {
  return { ...m, lessons: m.lessons.slice(0, redo.from), tries: 0, cut: 0, joins: m.joins + 1, problems: said(redo.problems) }
}

/**
 * The joined design was refused for its lessons once too often: that step waits for an outside AI. One more than
 * all the tries is spent (no refused answer can reach that number), so that the cause can be told from three refusals.
 */
export function redoneOutside(m: Making, redo: { from: number; problems: string[] }): Making {
  return { ...redone(m, redo), tries: MAKING_LIMITS.tries + 1 }
}

/** Why the platform's AI is not asked again for the step now due: the ONE cause that is said. */
export type SpentCause = 'requests' | 'join' | 'cut' | 'tries'
export function causeOf(m: Making): SpentCause {
  if (m.requests >= MAKING_LIMITS.requests) return 'requests'
  if (m.tries > MAKING_LIMITS.tries) return 'join'
  return m.cut >= MAKING_LIMITS.cuts ? 'cut' : 'tries'
}

/** True when the joined design has been refused for its lessons as often as it may be. */
export function joinsSpent(m: Making): boolean {
  return m.joins >= MAKING_LIMITS.joins
}

export const CUT_OFF_PROBLEM = 'An earlier answer to this step was cut off before its end because it was too long. Write every text of this step briefly, and return the whole answer.'

/** The platform's AI ran out of answer room: no try is spent; the step is asked again once, more briefly. */
export function cutOff(m: Making): Making {
  return { ...m, cut: m.cut + 1, problems: [CUT_OFF_PROBLEM] }
}

/** One answer was pasted from an outside AI: it is counted, and costs the platform nothing. */
export function pasted(m: Making): Making {
  return { ...m, outside: m.outside + 1 }
}

/** What a closed record keeps of a making that did not end in a design: what it cost, not its texts. */
export function emptied(m: Making): Making {
  return { ...m, frame: null, lessons: [] }
}

/**
 * True when the platform's AI is not asked again for the step now due: it has had all its tries, its answer was
 * cut off as often as it may be, or the whole making has had all its requests. The making itself goes on (an
 * accepted paste sets the tries back) unless nothing is kept yet. The join asks nothing and never looks at it.
 */
export function spent(m: Making): boolean {
  return m.tries >= MAKING_LIMITS.tries || m.cut >= MAKING_LIMITS.cuts || m.requests >= MAKING_LIMITS.requests
}
