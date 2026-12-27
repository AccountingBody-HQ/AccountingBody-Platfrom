import { describe, expect, it } from 'vitest'
import { ASSESSMENT_LIMITS, questionRange, questionTypeOf, rangeWords } from './blueprints/course-assessment'
import { checkAssessment, type AssessmentContext } from './assessment-gate'
import type { CheckId, Finding, Severity } from './types'

// The gate part of a course's assessment item (release B3b). An item is a
// question set of ONE kind — quiz (multiple-choice), case (scenario questions
// on one exhibit) or exercise (written answers with a model answer and marking
// points) — and every question names the kept lesson and the outcome it tests.

const words = (n: number, word = 'ledger') => Array.from({ length: n }, (_, i) => (i % 9 === 8 ? `${word}.` : word)).join(' ')
const explanation = (n = 150) => `${words(n - 6)} done. Remember: check the total twice.`

const CONTEXT: AssessmentContext = {
  item: { id: 'a2', kind: 'quiz', outcomes: ['o1', 'o2'] },
  lessons: [{ id: 'l1', outcomes: ['o1'] }, { id: 'l2', outcomes: ['o1', 'o2'] }, { id: 'l3', outcomes: ['o3'] }],
}

function choice(i: number, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `q${i + 1}`, type: 'multiple-choice', lesson: i % 2 === 0 ? 'l1' : 'l2', outcome: i % 2 === 0 ? 'o1' : 'o2',
    questionText: `Which entry records sale number ${i + 1} of the month?`,
    options: [`Debit cash ${i}`, `Credit cash ${i}`, `Debit stock ${i}`, `Credit capital ${i}`], correctIndex: i % 4,
    explanation: explanation(), writingModelAnswer: null, writingExplanation: null, caseId: null,
    primaryTopic: 'Recording sales', difficulty: 'beginner', timeTargetMinutes: 2, points: 1, ...over,
  }
}
function written(i: number, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `q${i + 1}`, type: 'writing', lesson: 'l2', outcome: i === 0 ? 'o1' : 'o2',
    questionText: `Prepare the cash book of the shop for week ${i + 1} from the receipts listed.`,
    options: [], correctIndex: null, explanation: null,
    writingModelAnswer: words(200), writingExplanation: ['- Opening balance carried in.', '- Receipts on the debit side.', '- Payments on the credit side.', '- Closing balance agreed.'].join('\n'),
    caseId: null, primaryTopic: 'The cash book', difficulty: 'intermediate', timeTargetMinutes: 20, points: 4, ...over,
  }
}
const quiz = (n = 8) => ({ item: 'a2', kind: 'quiz', case: null, questions: Array.from({ length: n }, (_, i) => choice(i)) })
const caseSet = (n = 4) => ({ item: 'a2', kind: 'case', case: { caseId: 'c1', title: 'A slow month at the kitchen shop', exhibit: words(200) }, questions: Array.from({ length: n }, (_, i) => choice(i, { type: 'scenario', caseId: 'c1' })) })
const exercise = (n = 2) => ({ item: 'a2', kind: 'exercise', case: null, questions: Array.from({ length: n }, (_, i) => written(i)) })
const withKind = (kind: 'quiz' | 'case' | 'exercise'): AssessmentContext => ({ ...CONTEXT, item: { ...CONTEXT.item, kind } })

function run(part: unknown, context: AssessmentContext = CONTEXT) {
  const findings: Finding[] = []
  const add = (check: CheckId, severity: Severity, message: string, path?: string) => { findings.push(path === undefined ? { check, severity, message } : { check, severity, message, path }) }
  const result = checkAssessment(add, part as Record<string, unknown>, context)
  return { findings, errors: findings.filter(f => f.severity === 'error'), result }
}
const said = (part: unknown, context?: AssessmentContext) => run(part, context).errors.map(f => `${f.check}: ${f.message}`)

describe('the limits', () => {
  it('are these', () => {
    expect(ASSESSMENT_LIMITS).toEqual({
      questions: { quiz: { min: 8, max: 12 }, case: { min: 4, max: 6 }, exercise: { min: 1, max: 3 } },
      caseTitleChars: 120,
      exhibitWords: { min: 150, max: 400 },
      modelAnswerWords: { min: 150, max: 600 },
      markingPoints: { min: 3, max: 8 },
      markingPointChars: 240,
    })
    expect([questionTypeOf('quiz'), questionTypeOf('case'), questionTypeOf('exercise')]).toEqual(['multiple-choice', 'scenario', 'writing'])
  })
})

describe('a good item of each kind passes', () => {
  it('quiz', () => {
    const { errors, result } = run(quiz())
    expect(errors).toEqual([])
    expect(result.questions).toBe(8)
    expect(result.words).toBeGreaterThan(8 * 150)
    expect(result.texts.length).toBe(8 * 7)
  })
  it('case', () => { expect(said(caseSet(), withKind('case'))).toEqual([]) })
  it('exercise', () => { expect(said(exercise(), withKind('exercise'))).toEqual([]) })
  it('takes the most of each kind', () => {
    expect(said(quiz(12))).toEqual([])
    expect(said(caseSet(6), withKind('case'))).toEqual([])
    expect(said({ ...exercise(3), questions: [written(0), written(1), written(2, { outcome: 'o1' })] }, withKind('exercise'))).toEqual([])
  })
})

describe('the shape of the item', () => {
  it('needs exactly its four fields', () => {
    const { questions, ...rest } = quiz()
    expect(said({ ...rest })).toContain('q.shape: The assessment needs a list of questions.')
    expect(said({ ...quiz(), extra: 1 })).toContain('q.shape: The assessment has an unexpected field "extra".')
    expect(questions.length).toBe(8)
  })
  it('is the item and the kind the design planned', () => {
    expect(said({ ...quiz(), item: 'a3' })).toContain('q.shape: The assessment must be item a2 of the design; the answer says "a3".')
    expect(said({ ...quiz(), kind: 'case' })).toContain('q.shape: Item a2 is a quiz in the design; the answer says "case".')
  })
  it.each([['quiz', 7, 13, quiz], ['case', 3, 7, caseSet], ['exercise', 0, 4, exercise]] as const)('counts the questions of a %s', (kind, few, many, make) => {
    // The item of these tests proves two outcomes: an exercise then has 2 to 3 questions, the others their kind's range.
    const L = questionRange(kind, 2)
    const a = kind === 'exercise' ? 'an' : 'a'
    expect(L).toEqual({ min: Math.max(ASSESSMENT_LIMITS.questions[kind].min, 2), max: ASSESSMENT_LIMITS.questions[kind].max })
    expect(said(make(few), withKind(kind))).toContain(`q.count: There are ${few} questions; ${a} ${kind} that proves 2 outcomes has ${L.min} to ${L.max}.`)
    expect(said(make(many), withKind(kind)).filter(m => m.startsWith('q.count'))).toEqual([`q.count: There are ${many} questions; ${a} ${kind} that proves 2 outcomes has ${L.min} to ${L.max}.`])
  })
  it('wants ids in order and every field, and no other', () => {
    const set = quiz(); set.questions[2] = choice(2, { id: 'q9' })
    expect(said(set)).toContain('q.shape: Question 3: its id should be "q3".')
    const less = quiz(); delete (less.questions[0] as Record<string, unknown>).points
    expect(said(less)).toContain('q.shape: Question 1: is missing its "points" field.')
    const more = quiz(); (more.questions[0] as Record<string, unknown>).sourceSection = 's1'
    expect(said(more)).toContain('q.shape: Question 1: has an unexpected field "sourceSection".')
    const bad = quiz(); (bad.questions as unknown[])[1] = 'q2'
    expect(said(bad)).toContain('q.shape: Question 2: must be a question object.')
  })
  it('checks the small fields as the note maker does', () => {
    const set = quiz(); set.questions[0] = choice(0, { difficulty: 'hard', timeTargetMinutes: 0, points: -1, primaryTopic: ' ', questionText: '' })
    const all = said(set)
    for (const m of ['Question 1: difficulty must be beginner, intermediate or advanced.', 'Question 1: timeTargetMinutes must be a number above zero.', 'Question 1: points must be a number above zero.', 'Question 1: primaryTopic must be non-empty text.', 'Question 1: the question text must be non-empty text.']) expect(all).toContain(`q.shape: ${m}`)
  })
})

describe('the tie to the course', () => {
  it('names a kept lesson of the course', () => {
    const set = quiz(); set.questions[0] = choice(0, { lesson: 'l9' })
    expect(said(set)).toContain('q.source: Question 1: its lesson "l9" is not a lesson this item may test.')
  })
  it('names an outcome the item proves', () => {
    const set = quiz(); set.questions[0] = choice(0, { lesson: 'l3', outcome: 'o3' })
    expect(said(set)).toContain('q.source: Question 1: outcome "o3" is not one item a2 proves.')
  })
  it('names an outcome its lesson serves', () => {
    const set = quiz(); set.questions[0] = choice(0, { lesson: 'l1', outcome: 'o2' })
    expect(said(set)).toContain('q.source: Question 1: lesson l1 does not serve outcome o2.')
  })
  it('tests every outcome of the item', () => {
    const set = quiz(); set.questions = set.questions.map((q, i) => choice(i, { lesson: 'l1', outcome: 'o1' }))
    expect(said(set)).toEqual(['coverage.source: No question tests outcome o2, which item a2 proves.'])
  })
})

describe('a quiz question', () => {
  it('is multiple-choice with no case and no written parts', () => {
    const set = quiz(); set.questions[0] = choice(0, { type: 'scenario', caseId: 'c1', writingModelAnswer: 'x', writingExplanation: 'y' })
    const all = said(set)
    expect(all).toContain('q.shape: Question 1: its type must be "multiple-choice".')
    for (const key of ['writingModelAnswer', 'writingExplanation', 'caseId']) expect(all).toContain(`q.shape: Question 1: ${key} must be null.`)
    expect(said({ ...quiz(), case: { caseId: 'c1', title: 't', exhibit: words(200) } })).toContain('q.shape: A quiz has no case: "case" must be null.')
  })
  it('keeps the note maker\'s rules for options, the answer and the explanation', () => {
    const set = quiz()
    set.questions[0] = choice(0, { options: ['One', 'one', 'All of the above', ''] })
    set.questions[1] = choice(1, { correctIndex: 4 })
    set.questions[2] = choice(2, { explanation: `${words(40)} done. Remember: short.` })
    set.questions[3] = choice(3, { explanation: words(150) })
    set.questions[4] = choice(4, { questionText: 'Why is option B wrong for sale 5?' })
    const all = said(set)
    expect(all).toContain('q.options: Question 1: two options are the same.')
    expect(all).toContain('q.banned: Question 1: "All of the above" is not allowed as an option.')
    expect(all).toContain('q.options: Question 1: option 4 is empty.')
    expect(all).toContain('q.answer: Question 2: correctIndex must be a whole number from 0 to 3.')
    expect(all.some(m => /^q\.explanation: Question 3: the explanation has \d+ words; it should have 120 to 300\.$/.test(m))).toBe(true)
    expect(all).toContain('q.explanation: Question 4: the explanation\'s last sentence must start with "Remember:".')
    expect(all.some(m => m.startsWith('q.letterRefs: Question 5: the question text refers to an option by its letter or position'))).toBe(true)
  })
  it('refuses the same question twice', () => {
    const set = quiz(); set.questions[5] = choice(5, { questionText: (set.questions[1] as { questionText: string }).questionText })
    expect(said(set)).toContain('q.dupStem: Questions 2 and 6 have the same question text.')
  })
})

describe('a case', () => {
  const C = withKind('case')
  it('has one exhibit, named c1, of the right length', () => {
    expect(said({ ...caseSet(), case: null }, C)).toContain('q.shape: A case needs its exhibit: "case" with caseId "c1", a title and the exhibit text.')
    expect(said({ ...caseSet(), case: { caseId: 'c2', title: 'T', exhibit: words(200) } }, C)).toContain('q.shape: The case\'s caseId must be "c1".')
    expect(said({ ...caseSet(), case: { caseId: 'c1', title: ' ', exhibit: words(200) } }, C)).toContain('q.shape: The case needs a title of at most 120 characters.')
    expect(said({ ...caseSet(), case: { caseId: 'c1', title: 'x'.repeat(121), exhibit: words(200) } }, C)).toContain('q.shape: The case needs a title of at most 120 characters.')
    expect(said({ ...caseSet(), case: { caseId: 'c1', title: 'T', exhibit: words(149) } }, C)).toContain('q.shape: The exhibit has 149 words; it should have 150 to 400.')
    expect(said({ ...caseSet(), case: { caseId: 'c1', title: 'T', exhibit: words(401) } }, C)).toContain('q.shape: The exhibit has 401 words; it should have 150 to 400.')
    expect(said({ ...caseSet(), case: { caseId: 'c1', title: 'T', exhibit: words(200), more: 1 } }, C)).toContain('q.shape: The case has an unexpected field "more".')
  })
  it('asks scenario questions on that exhibit only', () => {
    const set = caseSet(); set.questions[0] = choice(0, { type: 'multiple-choice', caseId: 'c1' }); set.questions[1] = choice(1, { type: 'scenario', caseId: null })
    const all = said(set, C)
    expect(all).toContain('q.shape: Question 1: its type must be "scenario".')
    expect(all).toContain('q.shape: Question 2: caseId must be "c1".')
  })
  it('counts the exhibit among the texts and the words', () => {
    const { result } = run(caseSet(), C)
    expect(result.texts.map(t => t.path)).toContain('assessment.case.exhibit')
    expect(result.texts.map(t => t.path)).toContain('assessment.case.title')
    expect(result.words).toBeGreaterThan(200)
  })
})

describe('an exercise', () => {
  const E = withKind('exercise')
  it('is written: no options, no answer position, no explanation, no case', () => {
    const set = exercise(); set.questions[0] = written(0, { options: ['a', 'b', 'c', 'd'], correctIndex: 1, explanation: explanation(), caseId: 'c1', type: 'multiple-choice' })
    const all = said(set, E)
    expect(all).toContain('q.shape: Question 1: its type must be "writing".')
    expect(all).toContain('q.options: Question 1: a written question has no options: "options" must be an empty list.')
    expect(all).toContain('q.answer: Question 1: a written question has no correctIndex: it must be null.')
    expect(all).toContain('q.shape: Question 1: explanation must be null.')
    expect(all).toContain('q.shape: Question 1: caseId must be null.')
  })
  it('carries a model answer of the right length', () => {
    const set = exercise(); set.questions[0] = written(0, { writingModelAnswer: words(149) }); set.questions[1] = written(1, { writingModelAnswer: null })
    const all = said(set, E)
    expect(all).toContain('q.explanation: Question 1: the model answer has 149 words; it should have 150 to 600.')
    expect(all).toContain('q.explanation: Question 2: a written question needs its model answer.')
  })
  it('carries three to eight marking points, one a line, each starting "- "', () => {
    const set = exercise()
    set.questions[0] = written(0, { writingExplanation: '- One.\n- Two.' })
    set.questions[1] = written(1, { writingExplanation: '- One.\nTwo without a dash.\n- Three.\n- Four.' })
    const all = said(set, E)
    expect(all).toContain('q.explanation: Question 1: there are 2 marking points; a written question has 3 to 8.')
    expect(all).toContain('q.explanation: Question 2: every marking point is one line starting "- " of at most 240 characters.')
    const long = exercise(); long.questions[0] = written(0, { writingExplanation: ['- One.', '- Two.', `- ${'x'.repeat(239)}`].join('\n') })
    expect(said(long, E)).toContain('q.explanation: Question 1: every marking point is one line starting "- " of at most 240 characters.')
    const none = exercise(); none.questions[0] = written(0, { writingExplanation: null })
    expect(said(none, E)).toContain('q.explanation: Question 1: a written question needs its marking points.')
  })
  it('takes a task and a model answer set out in parts, and two options the business weighs: a written question has no options to point at', () => {
    const set = exercise()
    set.questions[0] = written(0, { questionText: 'For the shop: (a) prepare the cash book for the week; (b) state the closing balance; (c) say whether Option A or Option B costs less.', writingModelAnswer: `(a) ${words(120)} (b) ${words(40)} (c) Option B costs less. ${words(20)}` })
    expect(said(set, E)).toEqual([])
    // A question WITH options is still held to the rule.
    const q = quiz(); q.questions[0] = choice(0, { questionText: 'Which is right: (a) the debit or the credit?' })
    expect(said(q).some(m => m.startsWith('q.letterRefs: Question 1: the question text'))).toBe(true)
  })
})

describe('the number of questions follows the outcomes the item proves (FINDINGS NZZZZZZZF: an exercise of four outcomes could never pass)', () => {
  it('is the kind\'s range, and never fewer than the outcomes', () => {
    expect([1, 2, 3, 4, 5, 6].map(n => rangeWords(questionRange('exercise', n)))).toEqual(['1 to 3', '2 to 3', '3', '4', '5', '6'])
    expect([1, 4, 5, 6].map(n => rangeWords(questionRange('case', n)))).toEqual(['4 to 6', '4 to 6', '5 to 6', '6'])
    expect([1, 6].map(n => rangeWords(questionRange('quiz', n)))).toEqual(['8 to 12', '8 to 12'])
    expect(questionRange('exercise', 0)).toEqual({ min: 1, max: 3 })
  })
  it.each([1, 2, 3, 4, 5, 6])('an item of EVERY kind that proves %i outcomes has an answer that passes', n => {
    const outcomes = Array.from({ length: n }, (_, i) => `o${i + 1}`)
    for (const kind of ['quiz', 'case', 'exercise'] as const) {
      const context: AssessmentContext = { item: { id: 'a2', kind, outcomes }, lessons: [{ id: 'l1', outcomes }] }
      const count = questionRange(kind, n).min
      const over = (i: number) => ({ lesson: 'l1', outcome: outcomes[i % n] })
      const part = kind === 'exercise'
        ? { item: 'a2', kind, case: null, questions: Array.from({ length: count }, (_, i) => written(i, over(i))) }
        : kind === 'case'
          ? { ...caseSet(count), questions: Array.from({ length: count }, (_, i) => choice(i, { type: 'scenario', caseId: 'c1', ...over(i) })) }
          : { ...quiz(count), questions: Array.from({ length: count }, (_, i) => choice(i, over(i))) }
      expect(said(part, context), `${kind} ${n}`).toEqual([])
    }
  })
  it('an exercise of five outcomes with three questions is told how many it needs', () => {
    const outcomes = ['o1', 'o2', 'o3', 'o4', 'o5']
    const context: AssessmentContext = { item: { id: 'a2', kind: 'exercise', outcomes }, lessons: [{ id: 'l1', outcomes }] }
    const part = { item: 'a2', kind: 'exercise', case: null, questions: [0, 1, 2].map(i => written(i, { lesson: 'l1', outcome: outcomes[i] })) }
    expect(said(part, context)).toContain('q.count: There are 3 questions; an exercise that proves 5 outcomes has 5.')
  })
})

describe('it never throws', () => {
  it.each([[null], [[]], ['text'], [{ questions: 5 }], [{ item: 1, kind: 2, case: 3, questions: [null, 1, 'x', []] }]])('on %j', (value) => {
    expect(() => run(value)).not.toThrow()
    expect(run(value).errors.length).toBeGreaterThan(0)
  })
})

describe('the note maker\'s gate is the same code', () => {
  it('uses the shared checks and keeps no copy', async () => {
    const { readFileSync } = await import('node:fs')
    const gate = readFileSync('lib/content-engine/gate.ts', 'utf8')
    const shared = readFileSync('lib/content-engine/question-checks.ts', 'utf8')
    const own = readFileSync('lib/content-engine/assessment-gate.ts', 'utf8')
    for (const text of [gate, own]) {
      expect(text).toContain("from './question-checks'")
      expect(text).toContain('checkOptionList(')
      expect(text).toContain('checkQuestionTexts(')
      expect(text).not.toContain('is not allowed as an option')
      expect(text).not.toContain('refers to an option by its letter or position')
    }
    expect((shared.match(/is not allowed as an option/g) ?? []).length).toBe(1)
    expect((shared.match(/the explanation's last sentence must start with/g) ?? []).length).toBe(1)
  })
})
