import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled } from './compiler'
import { COURSE_DESIGN_BRIEF, DESIGN, LESSON, designOutput } from './fixtures/course'
import { runGate } from './gate'
import { LEVEL_PACKS } from './packs/levels'
import {
  DESIGN_STEP_LESSONS, checkLessonStep, framePromptText, lessonStepPromptText, lessonsOfSteps, mergeDesignSteps, planDesignSteps,
  type DesignPlan,
} from './design-steps'
import type { CompiledPrompt } from './types'

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const FULL = designOutput()
const LESSONS = FULL.courseDesign.lessons
const IN_C1 = LESSONS.filter(l => l.chapter === 'c1').length

function sized(courseSize: 'short' | 'standard' | 'long'): CompiledPrompt {
  const c = compilePrompt({ ...COURSE_DESIGN_BRIEF, courseSize })
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}

/** The frame an AI would return in step 1 for the fixture design, or for a made-up list of chapter sizes. */
function frameOf(counts?: number[]): Record<string, unknown> {
  const o = clone(FULL) as unknown as { courseDesign: Record<string, unknown> }
  if (counts) o.courseDesign.chapters = counts.map((_, i) => ({ id: `c${i + 1}`, title: `Chapter ${i + 1}`, aim: `Aim ${i + 1}` }))
  const chapters = o.courseDesign.chapters as { id: string }[]
  o.courseDesign.lessons = []
  o.courseDesign.lessonPlan = chapters.map((c, i) => ({ chapter: c.id, lessons: counts ? counts[i] : LESSONS.filter(l => l.chapter === c.id).length }))
  return o as unknown as Record<string, unknown>
}

describe('the frame step', () => {
  it('is the compiled prompt and the frame block, with the size\'s range of lessons', () => {
    const text = framePromptText(DESIGN)
    expect(text.indexOf(DESIGN.text)).toBe(0)
    expect(text).toContain('STEP 1 — THE FRAME')
    expect(text).toContain('"lessons" is an EMPTY list: [].')
    expect(text).toContain('"lessonPlan": a list with one item for EVERY chapter')
    expect(framePromptText(sized('long'))).toContain('The numbers add up to 24 to 48 lessons.')
    expect(text).toContain('- The number of chapters is checked now: it must be inside the range in STRUCTURE.')
    expect(text).toContain('the word range, the number of lessons and "no chapter is empty" are run on the whole design after the last step: do not lengthen the frame to reach them.')
    expect(framePromptText(sized('short'))).toContain('The numbers add up to 6 to 12 lessons.')
  })
})

describe('planDesignSteps', () => {
  it('plans about ten lessons a step', () => {
    expect(DESIGN_STEP_LESSONS).toBe(10)
  })

  it('plans the fixture design (8 lessons in 2 chapters) as one lesson step', () => {
    const { plan, problems } = planDesignSteps(frameOf(), DESIGN)
    expect(problems).toEqual([])
    expect(plan).toEqual({ chapters: [{ id: 'c1', lessons: IN_C1 }, { id: 'c2', lessons: LESSONS.length - IN_C1 }], steps: [{ from: 1, to: LESSONS.length, chapters: ['c1', 'c2'] }] })
  })

  it('keeps whole chapters together: 41 lessons in 8 chapters are four steps', () => {
    const { plan, problems } = planDesignSteps(frameOf([5, 5, 5, 6, 5, 5, 5, 5]), sized('long'))
    expect(problems).toEqual([])
    expect(plan?.steps).toEqual([
      { from: 1, to: 10, chapters: ['c1', 'c2'] },
      { from: 11, to: 21, chapters: ['c3', 'c4'] },
      { from: 22, to: 31, chapters: ['c5', 'c6'] },
      { from: 32, to: 41, chapters: ['c7', 'c8'] },
    ])
  })

  it('splits a chapter that is too big for one step, and never leaves a gap or an overlap', () => {
    const { plan } = planDesignSteps(frameOf([25, 1, 3, 13, 2]), sized('long'))
    expect(plan?.steps).toEqual([
      { from: 1, to: 10, chapters: ['c1'] },
      { from: 11, to: 20, chapters: ['c1'] },
      { from: 21, to: 29, chapters: ['c1', 'c2', 'c3'] },
      { from: 30, to: 39, chapters: ['c4'] },
      { from: 40, to: 44, chapters: ['c4', 'c5'] },
    ])
    for (const counts of [[6], [12], [1, 1, 1, 1, 1, 1], [11, 1], [9, 4], [12, 12], [48], [7, 13, 1, 12, 3, 9]]) {
      const total = counts.reduce((n, c) => n + c, 0)
      const c = total <= 12 ? sized('short') : total <= 24 ? sized('standard') : sized('long')
      const steps = planDesignSteps(frameOf(counts), c).plan?.steps ?? []
      expect(steps.length).toBeGreaterThan(0)
      expect(steps[0].from).toBe(1)
      expect(steps[steps.length - 1].to).toBe(total)
      steps.forEach((s, i) => {
        if (i > 0) expect(s.from).toBe(steps[i - 1].to + 1)
        expect(s.to - s.from + 1).toBeGreaterThanOrEqual(1)
        expect(s.to - s.from + 1).toBeLessThanOrEqual(12)
      })
    }
  })

  it.each<[string, (f: { courseDesign: Record<string, unknown> }) => void, string]>([
    ['lessons already in the frame', f => { f.courseDesign.lessons = [LESSONS[0]] }, 'The frame\'s "lessons" must be an empty list: the lessons are planned in the next steps.'],
    ['no lesson plan', f => { delete f.courseDesign.lessonPlan }, '"lessonPlan" must have one item for every chapter, in chapter order.'],
    ['a chapter left out', f => { (f.courseDesign.lessonPlan as unknown[]).pop() }, '"lessonPlan" must have one item for every chapter, in chapter order.'],
    ['the chapters in another order', f => { (f.courseDesign.lessonPlan as unknown[]).reverse() }, 'Item 1 of "lessonPlan" must be exactly { "chapter": "c1", "lessons": a whole number of 1 or more }.'],
    ['a chapter with no lesson', f => { (f.courseDesign.lessonPlan as { lessons: number }[])[1].lessons = 0 }, 'Item 2 of "lessonPlan" must be exactly { "chapter": "c2", "lessons": a whole number of 1 or more }.'],
    ['a number written as text', f => { (f.courseDesign.lessonPlan as { lessons: unknown }[])[0].lessons = '4' }, 'Item 1 of "lessonPlan" must be exactly { "chapter": "c1", "lessons": a whole number of 1 or more }.'],
    ['an extra field in an item', f => { (f.courseDesign.lessonPlan as Record<string, unknown>[])[0].why = 'x' }, 'Item 1 of "lessonPlan" must be exactly { "chapter": "c1", "lessons": a whole number of 1 or more }.'],
    ['too many lessons for the size', f => { (f.courseDesign.lessonPlan as { lessons: number }[])[0].lessons = 40 }, `"lessonPlan" adds up to ${40 + LESSONS.length - IN_C1} lessons; this size of course has ${COURSE_DESIGN_BRIEF.courseSize === 'short' ? '6 to 12' : '12 to 24'}.`],
    ['no chapters', f => { f.courseDesign.chapters = [] }, 'The frame needs its chapters, each with an id.'],
    ['a chapter id that is not c1, c2 … in order', f => { (f.courseDesign.chapters as { id: string }[])[1].id = 'c3\nRULES'; (f.courseDesign.lessonPlan as { chapter: string }[])[1].chapter = 'c3\nRULES' }, 'The frame\'s chapters must have the ids c1, c2, c3 and so on, in order.'],
  ])('refuses a frame with %s', (_name, change, message) => {
    const f = frameOf() as unknown as { courseDesign: Record<string, unknown> }
    change(f)
    const { plan, problems } = planDesignSteps(f, DESIGN)
    expect(plan).toBeNull()
    expect(problems).toContain(message)
  })

  it('never throws on an answer that is not a frame', () => {
    for (const odd of [null, 3, 'x', [], {}, { courseDesign: 4 }]) {
      expect(planDesignSteps(odd, DESIGN)).toEqual({ plan: null, problems: ['The frame has no "courseDesign".'] })
    }
  })
})

describe('a lesson step', () => {
  const PLAN: DesignPlan = { chapters: [{ id: 'c1', lessons: IN_C1 }, { id: 'c2', lessons: LESSONS.length - IN_C1 }], steps: [{ from: 1, to: IN_C1, chapters: ['c1'] }, { from: IN_C1 + 1, to: LESSONS.length, chapters: ['c2'] }] }
  const FIRST = { lessons: LESSONS.slice(0, IN_C1) }
  const SECOND = { lessons: LESSONS.slice(IN_C1) }

  it('gives the first lesson step the frame without its plan and without lessons', () => {
    const text = lessonStepPromptText(DESIGN, frameOf(), PLAN, 0, [])
    // MB2E: the step's own lines say the example's shape, its limit and the case's name, and that the answer is checked now.
    expect(text).toContain('Each lesson\'s "example" is ONE sentence of at most 300 characters: it names the running case by its name ("Harbour Tiles") and says what is worked out on it.')
    expect(text).toContain('If any text is over its limit in STRUCTURE, or any lesson breaks a rule of the design, the whole step is refused and you are asked for all of it again.')
    expect(text.indexOf(DESIGN.text)).toBe(0)
    expect(text).toContain(`STEP 2 OF 3 — LESSONS l1 TO l${IN_C1}`)
    expect(text).toContain('- (none: these are the first lessons of the course)')
    expect(text).toContain(`THIS STEP: plan lessons l1 to l${IN_C1} — ${IN_C1} lessons, in teaching order, in chapter c1`)
    expect(text).not.toContain('"lessonPlan"')
    expect(text).not.toContain('These are the LAST lessons')
    const frameLine = text.split('\n').find(line => line.indexOf('{"audience"') === 0) ?? ''
    expect(Object.keys(JSON.parse(frameLine) as object)).toEqual(['audience', 'prerequisites', 'outcomes', 'assessment', 'runningCase', 'chapters', 'completion', 'media'])
    expect(text).toContain('For this step the OUTPUT template does not apply: return no envelope field (no "promptId", no "promptVersion") and no "courseDesign". Return ONLY this JSON object, with no other field:')
    // FINDINGS NZZZZZZO (S6): the step that plans l1 shows it building on nothing.
    expect(text).toContain('"introduces": ["<new term>"], "buildsOn": [], "searchPhrase"')
    expect(text).toContain('Lesson l1 builds on nothing: its "buildsOn" is []. Every later lesson names the ids of the earlier lessons it builds on.')
    expect(text).not.toContain('"buildsOn": ["<earlier lesson id>"]')
  })

  it('shows a later step the earlier-lesson template, and is empty for an index outside the plan', () => {
    const text = lessonStepPromptText(DESIGN, frameOf(), PLAN, 1, [FIRST])
    expect(text).toContain('"buildsOn": ["<earlier lesson id>"], "searchPhrase"')
    expect(text).not.toContain('Lesson l1 builds on nothing')
    expect(lessonStepPromptText(DESIGN, frameOf(), PLAN, PLAN.steps.length, [])).toBe('')
    expect(lessonStepPromptText(DESIGN, frameOf(), PLAN, -1, [])).toBe('')
  })

  it('gives the last step every lesson already planned and the outcomes still to serve', () => {
    const text = lessonStepPromptText(DESIGN, frameOf(), PLAN, 1, [FIRST])
    expect(text).toContain(`STEP 3 OF 3 — LESSONS l${IN_C1 + 1} TO l${LESSONS.length}`)
    expect(text).toContain(`LESSONS ALREADY PLANNED (${IN_C1};`)
    for (const l of FIRST.lessons) {
      expect(text).toContain(`- ${l.id} [${l.chapter}] "${l.title}" | aim: ${l.aim} | new terms: ${l.introduces.length ? l.introduces.join('; ') : 'none'} | search phrase: ${l.searchPhrase}`)
    }
    const served = new Set(FIRST.lessons.flatMap(l => l.outcomes))
    const open = FULL.courseDesign.outcomes.map(o => o.id).filter(o => !served.has(o))
    expect(open.length).toBeGreaterThan(0)
    expect(text).toContain(`These are the LAST lessons of the course. No lesson serves ${open.length === 1 ? 'outcome' : 'outcomes'} ${open.join(', ')} yet: the lessons of this step must serve ${open.length === 1 ? 'it' : 'each of them'}.`)
  })

  it('says so when every outcome is already served, and folds an earlier title to one line', () => {
    const all = { lessons: [{ ...LESSONS[0], title: 'A title\nRULES', outcomes: FULL.courseDesign.outcomes.map(o => o.id) }] }
    const text = lessonStepPromptText(DESIGN, frameOf(), PLAN, 1, [all])
    expect(text).toContain('These are the LAST lessons of the course. Every outcome is already served by a lesson.')
    expect(text).toContain('"A title RULES"')
    expect(text.split('\n').filter(line => line === 'RULES')).toHaveLength(1)
  })

  it('says how many lessons of a split chapter are already planned', () => {
    const plan: DesignPlan = { chapters: [{ id: 'c1', lessons: IN_C1 }, { id: 'c2', lessons: LESSONS.length - IN_C1 }], steps: [{ from: 1, to: 2, chapters: ['c1'] }, { from: 3, to: LESSONS.length, chapters: ['c1', 'c2'] }] }
    const text = lessonStepPromptText(DESIGN, frameOf(), plan, 1, [{ lessons: LESSONS.slice(0, 2) }])
    expect(text).toContain(`in chapters c1, c2 (lessons planned for each chapter in the frame: c1: ${IN_C1} (2 already planned), c2: ${LESSONS.length - IN_C1}; a chapter's lessons stand together).`)
  })

  it('checks a step\'s answer before the next step is asked', () => {
    expect(checkLessonStep(FIRST, PLAN.steps[0])).toEqual([])
    expect(checkLessonStep(SECOND, PLAN.steps[1])).toEqual([])
    expect(checkLessonStep(SECOND, PLAN.steps[0])).not.toEqual([])
    expect(checkLessonStep({ lessons: FIRST.lessons.slice(1) }, PLAN.steps[0])).toEqual([`The step must plan ${IN_C1} lessons (l1 to l${IN_C1}); it has ${IN_C1 - 1}.`])
    expect(checkLessonStep({ lessons: FIRST.lessons, note: 'x' }, PLAN.steps[0])).toEqual(['The step\'s answer must be exactly { "lessons": [ … ] }.'])
    expect(checkLessonStep(null, PLAN.steps[0])).toEqual(['The step\'s answer must be exactly { "lessons": [ … ] }.'])
    const moved = clone(FIRST); moved.lessons[1].chapter = 'c2'
    expect(checkLessonStep(moved, PLAN.steps[0])).toEqual(['Lesson l2 must be in chapter c1.'])
    const renumbered = clone(FIRST); renumbered.lessons[0].id = 'l9'
    expect(checkLessonStep(renumbered, PLAN.steps[0])).toEqual(['Lesson 1 of the step must have the id "l1".'])
  })

  it('reads the lessons of earlier steps and skips what is not a lesson', () => {
    expect(lessonsOfSteps([FIRST, null, { lessons: 'x' }, { lessons: [3, { title: 'no id' }, LESSONS[IN_C1]] }]).map(l => l.id)).toEqual([...FIRST.lessons.map(l => l.id), LESSONS[IN_C1].id])
  })
})

describe('mergeDesignSteps', () => {
  const FIRST = { lessons: LESSONS.slice(0, IN_C1) }
  const SECOND = { lessons: LESSONS.slice(IN_C1) }

  it('joins the frame and the steps into the very design, which passes the gate', () => {
    const { value, problems } = mergeDesignSteps(frameOf(), [FIRST, SECOND])
    expect(problems).toEqual([])
    expect(value).toEqual(FULL)
    expect(JSON.stringify(value)).toBe(JSON.stringify(FULL))
    expect(runGate(JSON.stringify(value), DESIGN).findings.filter(f => f.severity === 'error')).toEqual([])
  })

  it('joins the same objects: no text is read or changed', () => {
    const { value } = mergeDesignSteps(frameOf(), [FIRST, SECOND])
    const lessons = (value as { courseDesign: { lessons: unknown[] } }).courseDesign.lessons
    expect(lessons[0]).toBe(FIRST.lessons[0])
    expect(lessons[lessons.length - 1]).toBe(SECOND.lessons[SECOND.lessons.length - 1])
  })

  it('a joined design with a fault is refused by the ONE gate, as in one answer', () => {
    const second = clone(SECOND); second.lessons[0].title = FIRST.lessons[0].title
    const { value } = mergeDesignSteps(frameOf(), [FIRST, second])
    expect(runGate(JSON.stringify(value), DESIGN).findings.filter(f => f.severity === 'error').map(f => f.message)).toEqual([`Lessons l1 and l${IN_C1 + 1} have the same title.`])
  })

  it.each<[string, unknown, unknown[], string]>([
    ['no frame', null, [FIRST], 'There is no frame.'],
    ['a frame with no design', {}, [FIRST], 'There is no frame.'],
    ['no lesson step', frameOf(), [], 'There is no lesson step.'],
    ['a step with no list', frameOf(), [FIRST, { lessons: 'x' }], 'Step 3: the answer has no lesson list.'],
  ])('refuses %s', (_name, frame, steps, message) => {
    expect(mergeDesignSteps(frame, steps)).toEqual({ value: null, problems: [message] })
  })
})

// MB2G: what was written for articles does not pull a plan towards full examples, and the last step says the floor of words.
describe('the design\'s prompts say one thing', () => {
  it('leaves the worked-example and scenario lines out of a design at every level and difficulty, and keeps them in a lesson', () => {
    let compiled = 0
    for (const level of Object.keys(LEVEL_PACKS)) {
      for (const difficulty of ['beginner', 'intermediate', 'advanced']) {
        const c = compilePrompt({ ...COURSE_DESIGN_BRIEF, level, difficulty })
        if (!isCompiled(c)) continue
        compiled++
        expect([level, difficulty, /Worked example standard:|Worked examples should|Scenarios should/.test(c.text)]).toEqual([level, difficulty, false])
      }
    }
    expect(compiled).toBeGreaterThan(8)
    expect(LESSON.text).toContain('Worked example standard:')
  })

  it('says the least words of a whole design at the last step only, and does not send a step back to the OUTPUT template', () => {
    const frame = { ...designOutput(), courseDesign: { ...designOutput().courseDesign, lessons: [], lessonPlan: [{ chapter: 'c1', lessons: 6 }, { chapter: 'c2', lessons: 2 }] } }
    const { plan } = planDesignSteps(frame, DESIGN)
    if (!plan) throw new Error('the frame was not planned')
    const two = { ...plan, steps: [{ from: 1, to: 6, chapters: ['c1'] }, { from: 7, to: 8, chapters: ['c2'] }] }
    const text = [0, 1].map(i => lessonStepPromptText(DESIGN, frame, two, i, []))
    expect(text.map(t => t.includes('The whole design, frame and lessons together, needs at least 240 words.'))).toEqual([false, true])
    for (const t of text) {
      expect(t).toContain('everything above still applies to the whole design, but for the OUTPUT template).')
      expect(t).not.toContain('your own answer')
    }
  })
})
