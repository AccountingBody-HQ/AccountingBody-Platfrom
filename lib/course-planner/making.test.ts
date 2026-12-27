import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled, lessonStepPromptText, planDesignSteps, runGate } from '@/lib/content-engine'
import { COURSE_DESIGN_BRIEF, DESIGN, designOutput } from '@/lib/content-engine/fixtures/course'
import type { DesignPlan, Finding } from '@/lib/content-engine'
import {
  CUT_OFF_PROBLEM, DESIGN_LESSON_FIELDS, MAKING_LIMITS, accepted, answered, asked, counted, uncounted, cutOff, dueOf, causeOf, emptied, joinsSpent, redoneOutside, pasted, wordFaults, frameFaults, isCurrent, joinOf, newMaking, otherStepOf, progressOf, promptOf, readMaking, redoOf, redone, refusedPaste, rejected,
  spent, stepFaults, stepGateFaults, type Making,
} from './making'

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
type Lesson = Record<string, unknown> & { id: string; chapter: string; title: string; searchPhrase: string; introduces: string[]; buildsOn: string[] }
const FULL = designOutput()
const LESSONS = FULL.courseDesign.lessons as unknown as Lesson[]

function frameOf(change?: (design: Record<string, unknown>, frame: Record<string, unknown>) => void): Record<string, unknown> {
  const o = clone(FULL) as unknown as Record<string, unknown> & { courseDesign: Record<string, unknown> }
  const chapters = o.courseDesign.chapters as { id: string }[]
  o.courseDesign.lessons = []
  o.courseDesign.lessonPlan = chapters.map(c => ({ chapter: c.id, lessons: LESSONS.filter(l => l.chapter === c.id).length }))
  change?.(o.courseDesign, o)
  return o
}
const FRAME = frameOf()
const PLAN = planDesignSteps(FRAME, DESIGN).plan as DesignPlan
const stepAnswer = (index: number, change?: (lessons: Lesson[]) => void) => {
  const lessons = clone(LESSONS.slice(PLAN.steps[index].from - 1, PLAN.steps[index].to))
  change?.(lessons)
  return { lessons }
}
const made = (m: Partial<Making> = {}): Making => ({ ...newMaking(DESIGN), ...m })
const WHOLE = made({ frame: FRAME, lessons: PLAN.steps.map((_, i) => stepAnswer(i)) })

describe('a making: what is kept, and what is due', () => {
  it('starts with nothing made and names the prompt by its id, version and text', () => {
    const m = newMaking(DESIGN)
    expect(m).toEqual({ promptId: DESIGN.promptId, promptVersion: DESIGN.promptVersion, promptSha: m.promptSha, requests: 0, inputTokens: 0, outputTokens: 0, frame: null, lessons: [], tries: 0, problems: [], version: null, joins: 0, cut: 0, outside: 0 })
    expect(m.promptSha).toMatch(/^[0-9a-f]{16}$/)
    expect(isCurrent(m, DESIGN)).toBe(true)
    const other = compilePrompt({ ...COURSE_DESIGN_BRIEF, courseBrief: { audience: 'Owners of small shops.', aim: 'Manage cash.' } })
    expect(isCompiled(other) && isCurrent(m, other)).toBe(false)
    expect(isCurrent({ ...m, promptSha: '0'.repeat(16) }, DESIGN)).toBe(false)
  })

  it('reads back exactly what it keeps, and nothing else', () => {
    expect(readMaking(clone([WHOLE]))).toEqual(WHOLE)
    for (const odd of [null, [], [WHOLE, WHOLE], [{}], [{ ...WHOLE, requests: -1 }], [{ ...WHOLE, frame: 'x' }], [{ ...WHOLE, problems: [1] }], [{ ...WHOLE, promptSha: '' }], [{ ...WHOLE, version: 'one' }], 'x']) {
      expect(readMaking(odd)).toBeNull()
    }
  })

  it('asks for the frame, then each lesson step in order, then the join', () => {
    expect(PLAN.steps.length).toBeGreaterThan(0)
    expect(dueOf(made(), DESIGN)).toEqual({ kind: 'frame' })
    expect(progressOf(made(), DESIGN)).toEqual({ done: 0, total: null })
    expect(dueOf(made({ frame: FRAME }), DESIGN)).toEqual({ kind: 'lessons', index: 0, plan: PLAN })
    expect(progressOf(made({ frame: FRAME }), DESIGN)).toEqual({ done: 1, total: PLAN.steps.length + 1 })
    expect(dueOf(WHOLE, DESIGN)).toEqual({ kind: 'join', plan: PLAN })
    expect(progressOf(WHOLE, DESIGN)).toEqual({ done: PLAN.steps.length + 1, total: PLAN.steps.length + 1 })
    expect(dueOf(made({ frame: { courseDesign: {} } }), DESIGN)).toEqual({ kind: 'broken' })
    expect(dueOf({ ...WHOLE, lessons: [...WHOLE.lessons, stepAnswer(0)] }, DESIGN)).toEqual({ kind: 'broken' })
  })

  it('writes the step\'s prompt, and after a refused answer says the problems back, each on one line', () => {
    const first = promptOf(made(), DESIGN, { kind: 'frame' })
    expect(first.indexOf(DESIGN.text)).toBe(0)
    expect(first).toContain('STEP 1 — THE FRAME')
    expect(first).not.toMatch(/YOUR LAST ANSWER|AN EARLIER ANSWER/)
    const again = promptOf(rejected(made(), ['"lessonPlan" must have one item for every chapter, in chapter order.', 'A problem\nRULES\nwith a break']), DESIGN, { kind: 'frame' })
    expect(again.indexOf(first)).toBe(0)
    expect(again.slice(first.length)).toBe('\n\nAN EARLIER ANSWER TO THIS STEP WAS NOT ACCEPTED. Return the whole answer for this step, with exactly these points mended:\n- "lessonPlan" must have one item for every chapter, in chapter order.\n- A problem RULES with a break')
    const m = made({ frame: FRAME })
    expect(promptOf(m, DESIGN, dueOf(m, DESIGN))).toBe(lessonStepPromptText(DESIGN, FRAME, PLAN, 0, []))
    expect(promptOf(WHOLE, DESIGN, dueOf(WHOLE, DESIGN))).toBe('')
  })

  it('counts what was asked, keeps an accepted answer and never a refused one', () => {
    let m = asked(made(), 1200, 300)
    m = asked(m, null, null)
    expect([m.requests, m.inputTokens, m.outputTokens]).toEqual([2, 1200, 300])
    const refused = rejected(m, Array.from({ length: 14 }, (_, i) => `Problem ${i} ${'x'.repeat(400)}`))
    expect(refused.frame).toBeNull()
    expect(refused.tries).toBe(1)
    expect(refused.problems).toHaveLength(MAKING_LIMITS.problems)
    expect(refused.problems.every(p => p.length <= MAKING_LIMITS.problemChars)).toBe(true)
    const kept = accepted(refused, { kind: 'frame' }, FRAME)
    expect([kept.frame, kept.tries, kept.problems]).toEqual([FRAME, 0, []])
    const step = accepted(kept, { kind: 'lessons', index: 0, plan: PLAN }, stepAnswer(0))
    expect(step.lessons).toEqual([stepAnswer(0)])
    expect(accepted(step, { kind: 'join', plan: PLAN }, {})).toBe(step)
  })

  it('stops after three tries of one step, or thirty requests in all', () => {
    expect(spent(made({ tries: MAKING_LIMITS.tries - 1, requests: MAKING_LIMITS.requests - 1 }))).toBe(false)
    expect(spent(made({ tries: MAKING_LIMITS.tries }))).toBe(true)
    expect(spent(made({ requests: MAKING_LIMITS.requests }))).toBe(true)
    expect(spent(made({ cut: MAKING_LIMITS.cuts - 1 }))).toBe(false)
    expect(spent(made({ cut: MAKING_LIMITS.cuts }))).toBe(true)
    expect([MAKING_LIMITS.tries, MAKING_LIMITS.requests, MAKING_LIMITS.problems]).toEqual([3, 30, 12])
  })

  // MB2G: the server says the one cause; nothing the outside AI reads calls another model's answer its own.
  it('tells why the platform\'s AI is not asked again: the requests, the whole design, the room, the tries', () => {
    const full = { ...WHOLE, tries: 0, cut: 0, requests: 5 }
    expect(causeOf({ ...full, tries: MAKING_LIMITS.tries })).toBe('tries')
    expect(causeOf({ ...full, cut: MAKING_LIMITS.cuts })).toBe('cut')
    expect(causeOf({ ...full, tries: MAKING_LIMITS.tries, requests: MAKING_LIMITS.requests })).toBe('requests')
    const outside = redoneOutside(full, { from: 0, problems: ['A problem.'] })
    expect([causeOf(outside), spent(outside), outside.lessons, outside.frame, outside.problems]).toEqual(['join', true, [], WHOLE.frame, ['A problem.']])
    expect(CUT_OFF_PROBLEM).not.toMatch(/your last/i)
  })
})

describe('FINDINGS NZZZZZZP: what a making counts, and what a closed one keeps', () => {
  it('reads a record made before the three new counts as none of each', () => {
    const { joins: _j, cut: _c, outside: _o, ...old } = WHOLE
    void [_j, _c, _o]
    expect(readMaking([clone(old)])).toEqual(WHOLE)
  })

  it('counts a cut-off answer without spending a try, and sets the count back when the step is accepted', () => {
    const cut = cutOff(made({ tries: 1 }))
    expect([cut.cut, cut.tries, cut.problems]).toEqual([1, 1, [CUT_OFF_PROBLEM]])
    expect(promptOf(cut, DESIGN, { kind: 'frame' })).toContain(`- ${CUT_OFF_PROBLEM}`)
    expect(accepted(cut, { kind: 'frame' }, FRAME).cut).toBe(0)
    expect(MAKING_LIMITS.cuts).toBe(2)
  })

  it('counts an answer pasted from outside, and keeps the cost but not the texts of a making that did not end in a design', () => {
    expect(pasted(pasted(made())).outside).toBe(2)
    const closed = emptied({ ...WHOLE, requests: 7, inputTokens: 900, outputTokens: 400 })
    expect([closed.frame, closed.lessons, closed.requests, closed.inputTokens, closed.outputTokens, closed.promptSha]).toEqual([null, [], 7, 900, 400, WHOLE.promptSha])
  })

  it('refuses a step that takes the design over its words NOW, and says nothing while it fits', () => {
    expect(wordFaults(made(), { kind: 'frame' }, FRAME, DESIGN)).toEqual([])
    PLAN.steps.forEach((_, i) => expect(wordFaults(made({ frame: FRAME, lessons: PLAN.steps.slice(0, i).map((__, k) => stepAnswer(k)) }), { kind: 'lessons', index: i, plan: PLAN }, stepAnswer(i), DESIGN)).toEqual([]))
    const long = frameOf(d => { (d.chapters as { aim: string }[])[0].aim = Array.from({ length: 6100 }, (_, i) => `word${i}`).join(' ') })
    const faults = wordFaults(made(), { kind: 'frame' }, long, DESIGN)
    expect(faults).toHaveLength(1)
    expect(faults[0]).toMatch(/^The design so far has [0-9]+ words, and a whole design has at most 6000: write the texts of this step more briefly\.$/)
    const fat = stepAnswer(0, l => { l[0].example = Array.from({ length: 6100 }, (_, i) => `word${i}`).join(' ') })
    expect(wordFaults(made({ frame: FRAME }), { kind: 'lessons', index: 0, plan: PLAN }, fat, DESIGN)).toHaveLength(1)
    expect(wordFaults(made(), { kind: 'frame' }, null, DESIGN)).toEqual([])
  })
})

describe('a frame is checked before any lesson step is paid for', () => {
  it('lets the fixture frame through', () => {
    expect(frameFaults(FRAME, DESIGN)).toEqual([])
  })

  it.each<[string, (design: Record<string, unknown>, frame: Record<string, unknown>) => void, string]>([
    ['lessons already filled in', d => { d.lessons = clone(LESSONS) }, 'The frame\'s "lessons" must be an empty list: the lessons are planned in the next steps.'],
    ['a lesson plan beside the design', (d, f) => { f.lessonPlan = d.lessonPlan }, 'The answer has an unexpected field "lessonPlan".'],
    ['too few chapters for the size', d => { d.chapters = (d.chapters as unknown[]).slice(0, 1); d.lessonPlan = [{ chapter: 'c1', lessons: LESSONS.length }] }, 'chapters'],
    ['a weak outcome', d => { (d.outcomes as { text: string }[])[0].text = 'Understand working capital' }, 'Outcome o1 starts with "understand", which cannot be observed; start with what the learner can do (calculate, prepare, explain, compare, decide).'],
    ['another prompt\'s id', (_d, f) => { f.promptId = '0'.repeat(16) }, 'prompt'],
  ])('refuses a frame with %s', (_name, change, part) => {
    const faults = frameFaults(frameOf(change), DESIGN)
    expect(faults.length).toBeGreaterThan(0)
    expect(faults.some(f => f.indexOf(part) >= 0)).toBe(true)
    expect(faults.some(f => f.indexOf('0 lessons') >= 0)).toBe(false)
  })

  it('says only the three findings of an empty lesson list are the lessons\' own', () => {
    expect(frameFaults(null, DESIGN)).toEqual(['The frame has no "courseDesign".'])
    const all = runGate(JSON.stringify({ ...FRAME, courseDesign: { ...(FRAME.courseDesign as object), lessonPlan: undefined } }), DESIGN).findings.filter(f => f.severity === 'error')
    expect(all.map(f => f.check).sort()).toEqual(['design.shape', 'design.size', 'words.total'])
  })
})

describe('a lesson step is checked before the next is asked', () => {
  const step = (index: number, change?: (lessons: Lesson[]) => void) => stepFaults(stepAnswer(index, change), PLAN.steps[index], PLAN, PLAN.steps.slice(0, index).map((_, i) => stepAnswer(i)))

  it('lets every step of the fixture through', () => {
    PLAN.steps.forEach((_, i) => expect(step(i)).toEqual([]))
    expect(DESIGN_LESSON_FIELDS).toHaveLength(9)
  })

  it.each<[string, (lessons: Lesson[]) => void, string]>([
    ['an extra field', l => { l[0].why = 'x' }, `Lesson l1 needs exactly these fields: ${DESIGN_LESSON_FIELDS.join(', ')}.`],
    ['a missing field', l => { delete l[1].example }, `Lesson l2 needs exactly these fields: ${DESIGN_LESSON_FIELDS.join(', ')}.`],
    ['a title used twice in the step', l => { l[1].title = ` ${l[0].title.toUpperCase()}! ` }, 'Lesson l2 has the same title as lesson l1; every lesson has its own title.'],
    ['a search phrase used twice in the step', l => { l[1].searchPhrase = l[0].searchPhrase }, 'Lesson l2 has the same search phrase as lesson l1; every lesson has its own search phrase.'],
    ['a term introduced twice in the step', l => { l[0].introduces = ['Net working capital']; l[1].introduces = ['net working capital'] }, 'Lesson l2 introduces "net working capital", which lesson l1 already introduces; a term is introduced once.'],
    ['the wrong id', l => { l[0].id = 'l9' }, 'Lesson 1 of the step must have the id "l1".'],
  ])('refuses a step with %s', (_name, change, message) => {
    expect(step(0, change)).toEqual([message])
  })

  it('refuses a title, a search phrase or a term of an EARLIER step, and a lesson outside its planned chapter', () => {
    const plan: DesignPlan = { chapters: [{ id: 'c1', lessons: 2 }, { id: 'c2', lessons: 2 }, { id: 'c3', lessons: 1 }], steps: [{ from: 1, to: 2, chapters: ['c1'] }, { from: 3, to: 5, chapters: ['c2', 'c3'] }] }
    const lesson = (n: number, chapter: string, over: Partial<Lesson> = {}): Lesson => ({ id: `l${n}`, chapter, title: `Title ${n}`, aim: 'Aim', outcomes: ['o1'], introduces: [`term ${n}`], buildsOn: n === 1 ? [] : ['l1'], searchPhrase: `phrase ${n}`, example: 'Example', ...over })
    const earlier = [{ lessons: [lesson(1, 'c1'), lesson(2, 'c1')] }]
    const good = { lessons: [lesson(3, 'c2'), lesson(4, 'c2'), lesson(5, 'c3')] }
    expect(stepFaults(good, plan.steps[1], plan, earlier)).toEqual([])
    expect(stepFaults({ lessons: [lesson(3, 'c2', { title: 'TITLE 1' }), lesson(4, 'c2', { searchPhrase: 'Phrase 2' }), lesson(5, 'c3', { introduces: ['Term 1'] })] }, plan.steps[1], plan, earlier)).toEqual([
      'Lesson l3 has the same title as lesson l1; every lesson has its own title.',
      'Lesson l4 has the same search phrase as lesson l2; every lesson has its own search phrase.',
      'Lesson l5 introduces "Term 1", which lesson l1 already introduces; a term is introduced once.',
    ])
    expect(stepFaults({ lessons: [lesson(3, 'c2'), lesson(4, 'c3'), lesson(5, 'c3')] }, plan.steps[1], plan, earlier)).toEqual([
      'Lesson l4 must be in chapter c2: the frame plans 2 lessons for it, and a chapter\'s lessons stand together.',
    ])
    expect(stepFaults({ lessons: [lesson(3, 'c3'), lesson(4, 'c2'), lesson(5, 'c2')] }, plan.steps[1], plan, earlier)).toEqual([
      'Lesson l3 must be in chapter c2: the frame plans 2 lessons for it, and a chapter\'s lessons stand together.',
      'Lesson l5 must be in chapter c3: the frame plans 1 lesson for it, and a chapter\'s lessons stand together.',
    ])
    // A lesson's search phrase may be the same as its own title, and as another lesson's title: they are kept apart.
    expect(stepFaults({ lessons: [lesson(3, 'c2', { searchPhrase: 'Title 3' }), lesson(4, 'c2', { searchPhrase: 'Title 1' }), lesson(5, 'c3')] }, plan.steps[1], plan, earlier)).toEqual([])
  })
})

describe('the join, and what is asked again when it is refused', () => {
  it('joins the fixture into a design that passes the ONE gate', () => {
    const joined = joinOf(WHOLE, DESIGN)
    expect(joined.errors).toEqual([])
    expect(joined.value).toEqual(clone(FULL))
    expect(joined.words).toBeGreaterThan(0)
    expect(joinOf(made(), DESIGN).errors.map(e => e.message)).toEqual(['There is no frame.'])
  })

  it('asks the step that holds a refused lesson again, with its own problems only, and every later step with it', () => {
    const plan: DesignPlan = { chapters: [{ id: 'c1', lessons: 10 }, { id: 'c2', lessons: 10 }, { id: 'c3', lessons: 4 }], steps: [{ from: 1, to: 10, chapters: ['c1'] }, { from: 11, to: 20, chapters: ['c2'] }, { from: 21, to: 24, chapters: ['c3'] }] }
    const at = (lesson: number, message: string): Finding => ({ check: 'design.order', severity: 'error', message, path: `courseDesign.lessons[${lesson - 1}].buildsOn` })
    expect(redoOf([at(15, 'fifteen'), at(22, 'twenty-two'), at(12, 'twelve')], plan)).toEqual({ from: 1, problems: ['fifteen', 'twelve'] })
    expect(redoOf([{ check: 'design.outcomes', severity: 'error', message: 'No lesson teaches outcome o4.', path: 'courseDesign.outcomes[3]' }], plan)).toEqual({ from: 2, problems: ['No lesson teaches outcome o4.'] })
    expect(redoOf([{ check: 'design.case', severity: 'error', message: 'No lesson\'s example names the running case ("Harbour Tiles").', path: 'courseDesign.lessons' }, at(3, 'three')], plan)).toEqual({ from: 0, problems: ['three'] })
    const m = redone({ ...WHOLE, lessons: [1, 2, 3] }, { from: 1, problems: ['fifteen'] })
    expect([m.lessons, m.tries, m.joins, m.problems]).toEqual([[1], 0, 1, ['fifteen']])
    expect([joinsSpent(m), joinsSpent(redone(m, { from: 0, problems: [] }))]).toEqual([false, true])
  })

  it('ends the making when a fault is the frame\'s own', () => {
    const plan: DesignPlan = { chapters: [{ id: 'c1', lessons: 6 }], steps: [{ from: 1, to: 6, chapters: ['c1'] }] }
    expect(redoOf([{ check: 'design.assessment', severity: 'error', message: 'No assessment item proves outcome o2.', path: 'courseDesign.outcomes[1]' }], plan)).toBeNull()
    expect(redoOf([{ check: 'words.total', severity: 'error', message: 'too long' }], plan)).toBeNull()
    expect(redoOf([{ check: 'design.order', severity: 'error', message: 'x', path: 'courseDesign.lessons[40].buildsOn' }], plan)).toBeNull()
    expect(redoOf([], plan)).toBeNull()
  })

  it('finds, from a real refused join, the step to ask again', () => {
    const lessons = PLAN.steps.map((_, i) => stepAnswer(i))
    const lastStep = lessons[lessons.length - 1].lessons
    const last = lastStep[lastStep.length - 1]
    last.buildsOn = ['l99']
    const joined = joinOf(made({ frame: FRAME, lessons }), DESIGN)
    expect(joined.errors.map(e => e.message)).toEqual([`Lesson ${last.id} builds on "l99", which is not a lesson of the design.`])
    expect(redoOf(joined.errors, PLAN)).toEqual({ from: PLAN.steps.length - 1, problems: [`Lesson ${last.id} builds on "l99", which is not a lesson of the design.`] })
  })

  // FINDINGS NZZZZZZR C3: the tries bound the platform's AI; a refused paste says its problems and spends none.
  it('a refused paste keeps the problems and spends no try, whatever the platform\'s AI has already spent', () => {
    const twice = rejected(rejected(newMaking(DESIGN), ['first']), ['second'])
    const after = refusedPaste(twice, [`A long one ${'x'.repeat(400)}`, 'another'])
    expect([after.tries, after.problems.length, after.problems[0].length, after.problems[1]]).toEqual([2, 2, MAKING_LIMITS.problemChars, 'another'])
    expect(refusedPaste(newMaking(DESIGN), ['only']).tries).toBe(0)
    expect(rejected(newMaking(DESIGN), ['only']).tries).toBe(1)
  })

  // MB2F: what the step says of a lesson planned for a LATER step, and of a design far under its words.
  it('names a later planned lesson as such, and an unknown one as unknown', () => {
    const two: DesignPlan = { chapters: PLAN.chapters, steps: [{ from: 1, to: 2, chapters: ['c1'] }, { from: 3, to: LESSONS.length, chapters: PLAN.chapters.map(c => c.id) }] }
    const first = (id: string) => { const l = clone(LESSONS.slice(0, 2)); l[1].buildsOn = [id]; return stepGateFaults(FRAME, [], { lessons: l }, two, 0, DESIGN) }
    expect(first('l1')).toEqual([])
    expect(first(`l${LESSONS.length}`)).toEqual([`Lesson l2 builds on l${LESSONS.length}, which is a later lesson; a lesson builds only on earlier ones.`])
    expect(first(`l${LESSONS.length + 1}`)).toEqual([`Lesson l2 builds on "l${LESSONS.length + 1}", which is not a lesson of the design.`])
    expect(first('l2')).toEqual(['Lesson l2 builds on l2, which is not an earlier lesson.'])
  })

  it('refuses a design far under its words at the LAST lesson step, never earlier and never one that has enough', () => {
    const short = 'Harbour Tiles.'
    const thinFrame = frameOf(d => {
      for (const c of d.chapters as { title: string; aim: string }[]) c.aim = 'Aim.'
      for (const o of d.outcomes as { text: string }[]) o.text = 'Calculate it.'
      for (const a of d.assessment as { title: string }[]) a.title = 'Test.'
      const rc = d.runningCase as { about: string }; rc.about = 'A shop.'
      d.audience = 'Owners.'; d.prerequisites = []; d.completion = 'Done.'; d.media = 'None.'
    })
    const thin = (from: number, to: number) => ({ lessons: clone(LESSONS.slice(from, to)).map(l => ({ ...l, aim: 'Aim.', example: short, introduces: [] })) })
    const two: DesignPlan = { chapters: PLAN.chapters, steps: [{ from: 1, to: 2, chapters: ['c1'] }, { from: 3, to: LESSONS.length, chapters: PLAN.chapters.map(c => c.id) }] }
    expect(stepGateFaults(thinFrame, [], thin(0, 2), two, 0, DESIGN)).toEqual([])
    const words = joinOf(made({ frame: thinFrame, lessons: [thin(0, 2), thin(2, LESSONS.length)] }), DESIGN).words
    expect(words).toBeLessThan(240)
    expect(stepGateFaults(thinFrame, [thin(0, 2)], thin(2, LESSONS.length), two, 1, DESIGN)).toEqual([`The whole design has ${words} words and needs at least 240: say more in the aims and examples of this step's lessons, inside their limits.`])
    PLAN.steps.forEach((_, i) => expect(stepGateFaults(FRAME, PLAN.steps.slice(0, i).map((__, k) => stepAnswer(k)), stepAnswer(i), PLAN, i, DESIGN)).toEqual([]))
  })

  // MB2E (C7, the owner met it): a paste of another step's answer is named as such.
  it('names a paste that is another step\'s answer, and nothing else', () => {
    const plan = { steps: [{ from: 1, to: 10, chapters: ['c1'] }, { from: 11, to: 14, chapters: ['c2'] }], chapters: [{ id: 'c1', lessons: 10 }, { id: 'c2', lessons: 4 }] }
    expect(otherStepOf({ engine: 'x', courseDesign: {} }, { kind: 'lessons', plan, index: 1 })).toBe('This is the answer to step 1 (the frame of the course), which is already kept. Step 3 of 3 is due: lessons l11 to l14. Run the prompt that is shown now and paste its answer.')
    expect(otherStepOf({ lessons: [] }, { kind: 'frame' })).toBe('This is the answer to a lessons step, and step 1 (the frame of the course) is due first. Run the prompt that is shown now and paste its answer.')
    expect([otherStepOf({ lessons: [] }, { kind: 'lessons', plan, index: 0 }), otherStepOf({ courseDesign: {} }, { kind: 'frame' }), otherStepOf({ courseDesign: {}, lessons: [] }, { kind: 'frame' }), otherStepOf('text', { kind: 'frame' }), otherStepOf(null, { kind: 'lessons', plan, index: 0 })]).toEqual([null, null, null, null, null])
  })

  it('ML1: a request is counted BEFORE it is made, its tokens follow the answer, and a request that was never made is taken back', () => {
    const base = asked(made(), 1200, 300)
    const before = counted(base)
    expect([before.requests, before.inputTokens, before.outputTokens]).toEqual([base.requests + 1, base.inputTokens, base.outputTokens])
    const after = answered(before, 900, 100)
    expect([after.requests, after.inputTokens, after.outputTokens]).toEqual([base.requests + 1, base.inputTokens + 900, base.outputTokens + 100])
    // An answer with no usage (a failure) keeps the count and adds nothing.
    expect(answered(before, null, null)).toEqual(before)
    // No key: nothing was asked.
    expect([uncounted(before).requests, uncounted({ ...base, requests: 0 }).requests]).toEqual([base.requests, 0])
    // The two halves together are the old one step.
    expect(answered(counted(base), 5, 7)).toEqual(asked(base, 5, 7))
    const route = readFileSync('lib/course-planner/http.ts', 'utf8')
    const at = route.indexOf('    m = counted(m)\n    await hold(job, mine, m)\n    const answer = await askAi(prompt, DESIGN_STEP_MAX_TOKENS)\n')
    expect(at).toBeGreaterThan(0)
    expect(route).toContain('m = answer.noKey ? uncounted(m) : answered(m, answer.inputTokens ?? null, answer.outputTokens ?? null)')
    expect(route).not.toMatch(/\basked\(/)
    // `hold` writes under the claim and keeps it; a record taken over meanwhile stops the call before the AI is asked.
    expect(route).toContain(".update({ steps: [m] }).eq('id', job.id).eq('state', 'running').eq('error_code', mine).select('id'), 'the making was not held')\n  if (!held) throw new Refusal(409, W.makingGone)")
  })
})
