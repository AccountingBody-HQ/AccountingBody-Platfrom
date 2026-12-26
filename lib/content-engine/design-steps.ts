// The planner (B2) asks the AI for a course design IN STEPS, so that no single
// request runs out of answer room or of time (a long design is about 14,000
// tokens): step 1 is THE FRAME — everything but the lessons, with the number
// of lessons each chapter will have — and each later step plans about ten
// lessons, whole chapters together where they fit, knowing the frame and
// every lesson already planned. The steps' answers are only JOINED
// (mergeDesignSteps): no word of any answer is read or changed, and the ONE
// design gate checks the joined design as if it had come in one answer.
// A design small enough for one answer is still made this way: one way only.
import { isRecord } from './blocks'
import { courseSizeOf, DESIGN_LIMITS, DESIGN_WORDS } from './blueprints/course-design'
import type { CompiledPrompt } from './types'
import { FAR_UNDER } from './word-limits'

/** About this many lessons are planned in one step. */
export const DESIGN_STEP_LESSONS = 10
/** A chapter with more lessons than this is planned over more than one step. */
const STEP_MAX = 12
const TEXT_MAX = 200

/** The lessons one step plans: 1-based lesson numbers, inclusive, and the chapters they sit in. */
export interface DesignLessonStep { from: number; to: number; chapters: string[] }

export interface DesignPlan {
  /** How many lessons each chapter has, in chapter order. */
  chapters: { id: string; lessons: number }[]
  /** The lesson steps, in order; the whole making has `steps.length + 1` steps. */
  steps: DesignLessonStep[]
}

function oneLine(text: unknown): string {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX) : ''
}

function designOf(value: unknown): Record<string, unknown> | null {
  return isRecord(value) && isRecord(value.courseDesign) ? value.courseDesign : null
}

/** The prompt of step 1: the compiled prompt and the frame block. */
export function framePromptText(compiled: CompiledPrompt): string {
  const size = courseSizeOf(compiled.brief)
  const lines = [
    'STEP 1 — THE FRAME (the site asks for this design in steps; everything above still applies to the whole design).',
    '- Return the complete JSON exactly as the OUTPUT section says, with every envelope field and every field of "courseDesign", with TWO differences in this step only:',
    '  1. "lessons" is an EMPTY list: []. The lessons are planned in the next steps, by you, from this frame.',
    `  2. "courseDesign" has ONE extra field, "lessonPlan": a list with one item for EVERY chapter, in chapter order, each exactly { "chapter": "<the chapter's id>", "lessons": <how many lessons that chapter will have, 1 or more> }. The numbers add up to ${size.lessons.min} to ${size.lessons.max} lessons.`,
    '- Plan the whole journey now, in your head, before you write the frame: the outcomes, the assessment plan and the chapters must be the ones the lessons will need. They cannot be changed in the later steps.',
    '- The number of chapters is checked now: it must be inside the range in STRUCTURE.',
    '- The checks on lessons (every outcome taught, the running case used, the terms), the word range, the number of lessons and "no chapter is empty" are run on the whole design after the last step: do not lengthen the frame to reach them.',
  ]
  return compiled.text + '\n\n' + lines.join('\n')
}

/**
 * Reads the frame's "lessonPlan" and plans the lesson steps: whole chapters together up to about
 * DESIGN_STEP_LESSONS lessons a step; a chapter of more than STEP_MAX lessons is split. Never throws.
 */
export function planDesignSteps(frame: unknown, compiled: CompiledPrompt): { plan: DesignPlan | null; problems: string[] } {
  const problems: string[] = []
  const design = designOf(frame)
  if (!design) return { plan: null, problems: ['The frame has no "courseDesign".'] }
  const chapterIds = Array.isArray(design.chapters) ? design.chapters.map(c => (isRecord(c) && typeof c.id === 'string' ? c.id : '')) : []
  if (chapterIds.length === 0 || chapterIds.some(id => id === '')) problems.push('The frame needs its chapters, each with an id.')
  else if (chapterIds.some((id, i) => id !== `c${i + 1}`)) problems.push('The frame\'s chapters must have the ids c1, c2, c3 and so on, in order.')
  if (!Array.isArray(design.lessons) || design.lessons.length !== 0) problems.push('The frame\'s "lessons" must be an empty list: the lessons are planned in the next steps.')
  const raw = design.lessonPlan
  const chapters: { id: string; lessons: number }[] = []
  if (!Array.isArray(raw) || raw.length !== chapterIds.length) {
    problems.push('"lessonPlan" must have one item for every chapter, in chapter order.')
  } else {
    raw.forEach((item, i) => {
      const ok = isRecord(item) && Object.keys(item).sort().join(',') === 'chapter,lessons' && item.chapter === chapterIds[i] &&
        typeof item.lessons === 'number' && Number.isInteger(item.lessons) && item.lessons >= 1 && item.lessons <= 60
      if (ok) chapters.push({ id: chapterIds[i], lessons: (item as { lessons: number }).lessons })
      else problems.push(`Item ${i + 1} of "lessonPlan" must be exactly { "chapter": "${chapterIds[i] ?? ''}", "lessons": a whole number of 1 or more }.`)
    })
  }
  if (problems.length) return { plan: null, problems }
  const total = chapters.reduce((n, c) => n + c.lessons, 0)
  const size = courseSizeOf(compiled.brief)
  if (total < size.lessons.min || total > size.lessons.max) {
    return { plan: null, problems: [`"lessonPlan" adds up to ${total} lessons; this size of course has ${size.lessons.min} to ${size.lessons.max}.`] }
  }
  const steps: DesignLessonStep[] = []
  let next = 1
  let open: DesignLessonStep | null = null
  for (const c of chapters) {
    let left = c.lessons
    if (open && open.to - open.from + 1 + left > STEP_MAX) { steps.push(open); open = null }
    while (left > STEP_MAX) {
      steps.push({ from: next, to: next + DESIGN_STEP_LESSONS - 1, chapters: [c.id] })
      next += DESIGN_STEP_LESSONS
      left -= DESIGN_STEP_LESSONS
    }
    if (open) { open.to += left; open.chapters.push(c.id) } else open = { from: next, to: next + left - 1, chapters: [c.id] }
    next += left
    if (open.to - open.from + 1 >= DESIGN_STEP_LESSONS) { steps.push(open); open = null }
  }
  if (open) steps.push(open)
  return { plan: { chapters, steps }, problems: [] }
}

/** The lessons of the earlier steps' answers that have an id, in order. Never throws. */
export function lessonsOfSteps(values: readonly unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  for (const v of values) {
    if (!isRecord(v) || !Array.isArray(v.lessons)) continue
    for (const l of v.lessons) if (isRecord(l) && typeof l.id === 'string') out.push(l)
  }
  return out
}

/** The frame as the later steps and the joined design hold it: without "lessonPlan" and without lessons. */
function frameDesign(frame: unknown): Record<string, unknown> {
  const design = designOf(frame) ?? {}
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(design)) if (key !== 'lessonPlan' && key !== 'lessons') out[key] = design[key]
  return out
}

/**
 * The prompt of a lesson step (index 0 is the first lesson step): the compiled prompt, the frame, the lessons
 * already planned and what this step plans. '' when the index is not a step of the plan. Never throws.
 */
export function lessonStepPromptText(compiled: CompiledPrompt, frame: unknown, plan: DesignPlan, index: number, earlier: readonly unknown[]): string {
  const step = plan.steps[index]
  if (!step) return ''
  const total = plan.steps.length + 1
  const first = step.from === 1
  const done = lessonsOfSteps(earlier)
  const design = designOf(frame) ?? {}
  const outcomeIds = Array.isArray(design.outcomes) ? design.outcomes.map(o => (isRecord(o) && typeof o.id === 'string' ? o.id : '')).filter(Boolean) : []
  const served = new Set<string>()
  for (const l of done) if (Array.isArray(l.outcomes)) for (const o of l.outcomes) if (typeof o === 'string') served.add(o)
  const open = outcomeIds.filter(o => !served.has(o))
  const last = index === plan.steps.length - 1
  const planned = (id: string) => done.filter(l => l.chapter === id).length
  const runningCase = isRecord(design.runningCase) && typeof design.runningCase.name === 'string' ? oneLine(design.runningCase.name) : ''
  const perChapter = plan.chapters.filter(c => step.chapters.indexOf(c.id) >= 0)
    .map(c => `${c.id}: ${c.lessons}${planned(c.id) ? ` (${planned(c.id)} already planned)` : ''}`).join(', ')
  const lines = [
    `STEP ${index + 2} OF ${total} — LESSONS l${step.from} TO l${step.to} (the site asks for this design in steps; everything above still applies to the whole design, but for the OUTPUT template).`,
    'THE FRAME (the accepted answer to step 1; it is fixed: plan the lessons for exactly these outcomes, this running case and these chapters):',
    JSON.stringify(frameDesign(frame)),
    '',
    `LESSONS ALREADY PLANNED (${done.length}; never repeat a title, a search phrase or a new term of these, and build on them by id):`,
    ...(done.length
      ? done.map(l => `- ${oneLine(l.id)} [${oneLine(l.chapter)}] "${oneLine(l.title)}" | aim: ${oneLine(l.aim)} | new terms: ${Array.isArray(l.introduces) && l.introduces.length ? l.introduces.map(oneLine).join('; ') : 'none'} | search phrase: ${oneLine(l.searchPhrase)}`)
      : ['- (none: these are the first lessons of the course)']),
    '',
    `THIS STEP: plan lessons l${step.from} to l${step.to} — ${step.to - step.from + 1} lessons, in teaching order, in ${step.chapters.length === 1 ? 'chapter' : 'chapters'} ${step.chapters.join(', ')} (lessons planned for each chapter in the frame: ${perChapter}; a chapter's lessons stand together).`,
    last
      ? (open.length
        ? `These are the LAST lessons of the course. No lesson serves ${open.length === 1 ? 'outcome' : 'outcomes'} ${open.join(', ')} yet: the lessons of this step must serve ${open.length === 1 ? 'it' : 'each of them'}.`
        : 'These are the LAST lessons of the course. Every outcome is already served by a lesson.')
      : (open.length ? `Outcomes no lesson serves yet: ${open.join(', ')} (a later step may serve them).` : 'Every outcome is already served by a lesson.'),
    'For this step the OUTPUT template does not apply: return no envelope field (no "promptId", no "promptVersion") and no "courseDesign". Return ONLY this JSON object, with no other field:',
    `{ "lessons": [ { "id": "l${step.from}", "chapter": "<chapter id>", "title": "…", "aim": "…", "outcomes": ["<outcome id>"], "introduces": ["<new term>"], "buildsOn": ${first ? '[]' : '["<earlier lesson id>"]'}, "searchPhrase": "…", "example": "…" } … l${step.to} ] }`,
    ...(first ? ['Lesson l1 builds on nothing: its "buildsOn" is []. Every later lesson names the ids of the earlier lessons it builds on.'] : []),
    'Each lesson has exactly the nine fields of a lesson in the OUTPUT template, within the limits in STRUCTURE. No markdown fences, no text before or after the JSON.',
    `Each lesson's "example" is ONE sentence of at most ${DESIGN_LIMITS.exampleChars} characters: it names the running case by its name${runningCase ? ` ("${runningCase}")` : ''} and says what is worked out on it. The lesson itself, not this plan, carries the worked example in full.`,
    ...(last ? [`The whole design, frame and lessons together, needs at least ${Math.ceil(FAR_UNDER * DESIGN_WORDS.min)} words.`] : []),
    'This answer is checked as soon as it arrives. If any text is over its limit in STRUCTURE, or any lesson breaks a rule of the design, the whole step is refused and you are asked for all of it again.',
  ]
  return compiled.text + '\n\n' + lines.join('\n')
}

/** What must hold of one lesson step's answer before the next step is asked: the right ids in order, each in a chapter of the step. Never throws. */
export function checkLessonStep(value: unknown, step: DesignLessonStep): string[] {
  if (!isRecord(value) || Object.keys(value).join(',') !== 'lessons' || !Array.isArray(value.lessons)) return ['The step\'s answer must be exactly { "lessons": [ … ] }.']
  const want = step.to - step.from + 1
  if (value.lessons.length !== want) return [`The step must plan ${want} lessons (l${step.from} to l${step.to}); it has ${value.lessons.length}.`]
  const problems: string[] = []
  value.lessons.forEach((l, i) => {
    const id = `l${step.from + i}`
    if (!isRecord(l) || l.id !== id) problems.push(`Lesson ${i + 1} of the step must have the id "${id}".`)
    else if (typeof l.chapter !== 'string' || step.chapters.indexOf(l.chapter) < 0) problems.push(`Lesson ${id} must be in ${step.chapters.length === 1 ? 'chapter' : 'one of the chapters'} ${step.chapters.join(', ')}.`)
  })
  return problems.slice(0, 5)
}

/**
 * Joins the frame and the lesson steps' answers, in step order, into one design answer: the frame's
 * envelope and design (without "lessonPlan") and every step's lessons, the same objects in order.
 * It never reads or edits any text. The result goes through the design gate like any answer.
 */
export function mergeDesignSteps(frame: unknown, lessonSteps: readonly unknown[]): { value: unknown; problems: string[] } {
  if (!isRecord(frame) || !designOf(frame)) return { value: null, problems: ['There is no frame.'] }
  const problems: string[] = []
  const lists: unknown[][] = []
  lessonSteps.forEach((v, i) => {
    if (isRecord(v) && Array.isArray(v.lessons)) lists.push(v.lessons)
    else problems.push(`Step ${i + 2}: the answer has no lesson list.`)
  })
  if (lessonSteps.length === 0) problems.push('There is no lesson step.')
  if (problems.length) return { value: null, problems }
  const merged: Record<string, unknown> = {}
  for (const key of Object.keys(frame)) if (key !== 'courseDesign') merged[key] = frame[key]
  const design: Record<string, unknown> = {}
  const source = designOf(frame) as Record<string, unknown>
  for (const key of Object.keys(source)) {
    if (key === 'lessonPlan') continue
    design[key] = key === 'lessons' ? ([] as unknown[]).concat(...lists) : source[key]
  }
  if (!('lessons' in design)) design.lessons = ([] as unknown[]).concat(...lists)
  merged.courseDesign = design
  return { value: merged, problems: [] }
}
