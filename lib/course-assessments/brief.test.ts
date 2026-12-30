import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled, runGate } from '@/lib/content-engine'
import type { AssessmentOutput, CompiledPrompt } from '@/lib/content-engine'
import { ASSESSMENT_BRIEF_LIMITS } from '@/lib/content-engine/blueprints/course-assessment'
import { CASE, EXERCISE, QUIZ, caseOutput, exerciseOutput, quizOutput } from '@/lib/content-engine/fixtures/assessment'
import { readDesign, type ApprovedDesign } from '@/lib/course-lessons/brief'
import type { PlanChoices } from '@/lib/course-planner/plan'
import { checkedSections } from '@/lib/course-quality/brief'
import { assessmentBriefOf, assessmentSha, exhibitHtml, itemDateOf, lessonTextOf, readItems, servingKeys, storedOf, type DesignItem } from './brief'

const SAVED = {
  title: 'Working capital for a small trader',
  courseDesign: {
    audience: 'Owners and bookkeepers of small trading businesses.',
    prerequisites: [],
    outcomes: [{ id: 'o1', text: 'Explain what working capital is' }, { id: 'o2', text: 'Calculate inventory, receivable and payable days' }, { id: 'o3', text: 'Calculate and interpret the cash conversion cycle' }],
    assessment: [
      { id: 'a1', kind: 'quiz', title: 'The three ratios and the cycle', outcomes: ['o2', 'o3'] },
      { id: 'a2', kind: 'exercise', title: 'Work out the three ratios', outcomes: ['o2'] },
      { id: 'a3', kind: 'case', title: 'Advise the owner on a slow month', outcomes: ['o1', 'o3'] },
    ],
    runningCase: { name: 'Harbour Tiles', about: 'A small business that buys floor tiles and sells them to builders on credit.', figures: [{ label: 'Inventory', value: '£140,000' }] },
    chapters: [{ id: 'c1', title: 'Seeing the cash', aim: 'a' }],
    lessons: [
      { id: 'l1', chapter: 'c1', title: 'What working capital is', aim: 'a', outcomes: ['o1'], introduces: [], example: 'e' },
      { id: 'l2', chapter: 'c1', title: 'Measuring inventory days', aim: 'a', outcomes: ['o2'], introduces: [], example: 'e' },
      { id: 'l3', chapter: 'c1', title: 'Measuring receivable days', aim: 'a', outcomes: ['o2', 'o1'], introduces: [], example: 'e' },
      { id: 'l4', chapter: 'c1', title: 'The cash conversion cycle', aim: 'a', outcomes: ['o3'], introduces: [], example: 'e' },
    ],
  },
}
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const changed = (change: (d: any) => void) => { const s = clone(SAVED) as any; change(s.courseDesign); return s } // eslint-disable-line @typescript-eslint/no-explicit-any
const DESIGN = readDesign(2, SAVED) as ApprovedDesign
const ITEMS = readItems(SAVED) as DesignItem[]
const CHOICES = { title: 'Working capital', description: 'd', audience: 'a', aim: 'a', size: 'short', level: 'acca', subject: 'financial-management', difficulty: 'intermediate' } as unknown as PlanChoices
const TEXT = 'Inventory days show how long goods wait before they are sold. Divide the inventory held by the cost of sales for the year and multiply by the days in the year.'
const kept = (keys: string[]) => keys.map(key => ({ key, text: `${key}: ${TEXT}` }))

describe('the assessment items of an approved design', () => {
  it('are read in order, each with its kind, title and outcomes', () => {
    expect(ITEMS).toEqual([
      { key: 'a1', kind: 'quiz', title: 'The three ratios and the cycle', outcomes: ['o2', 'o3'] },
      { key: 'a2', kind: 'exercise', title: 'Work out the three ratios', outcomes: ['o2'] },
      { key: 'a3', kind: 'case', title: 'Advise the owner on a slow month', outcomes: ['o1', 'o3'] },
    ])
  })

  it('are not read from a design that does not hold them as planned', () => {
    for (const saved of [null, {}, { courseDesign: {} }, changed(d => { d.assessment = [] }), changed(d => { d.assessment[1].id = 'a3' }), changed(d => { d.assessment[0].kind = 'test' }), changed(d => { d.assessment[0].title = ' ' }),
      changed(d => { d.assessment[0].outcomes = [] }), changed(d => { d.assessment[0].outcomes = ['o2', 'o2'] }), changed(d => { d.assessment[0].outcomes = ['o9'] }), changed(d => { d.assessment[0].outcomes = ['o2', 7] }), changed(d => { d.assessment[2] = 'a3' }),
      changed(d => { delete d.outcomes })]) {
      expect(readItems(saved)).toBeNull()
    }
  })

  it('an item is set on every lesson that serves one of its outcomes, in the course\'s order', () => {
    expect(ITEMS.map(i => servingKeys(DESIGN, i))).toEqual([['l2', 'l3', 'l4'], ['l2', 'l3'], ['l1', 'l3', 'l4']])
  })
})

describe('the brief of an item', () => {
  it('holds the item, the outcomes\' own words, the running case and the kept lessons with only the outcomes the item proves', () => {
    const made = assessmentBriefOf(CHOICES, [], DESIGN, ITEMS[2], kept(['l1', 'l3', 'l4']), null)
    if (!made.ok) throw new Error('not made')
    expect(made.brief).toMatchObject({ contentType: 'course-assessment', topic: 'Advise the owner on a slow month', level: 'acca', subject: 'financial-management', difficulty: 'intermediate' })
    expect(made.brief.assessment).toEqual({
      courseTitle: 'Working capital for a small trader',
      audience: 'Owners and bookkeepers of small trading businesses.',
      item: { id: 'a3', kind: 'case', title: 'Advise the owner on a slow month', outcomes: [{ id: 'o1', text: 'Explain what working capital is' }, { id: 'o3', text: 'Calculate and interpret the cash conversion cycle' }] },
      runningCase: SAVED.courseDesign.runningCase,
      lessons: [
        { id: 'l1', title: 'What working capital is', outcomes: ['o1'], text: `l1: ${TEXT}` },
        { id: 'l3', title: 'Measuring receivable days', outcomes: ['o1'], text: `l3: ${TEXT}` },
        { id: 'l4', title: 'The cash conversion cycle', outcomes: ['o3'], text: `l4: ${TEXT}` },
      ],
    })
    expect('validAsAt' in made.brief).toBe(false)
    const compiled = compilePrompt(made.brief)
    expect(isCompiled(compiled)).toBe(true)
  })

  it('is not made while a lesson that serves the item is missing, empty, out of order or one too many', () => {
    for (const lessons of [kept(['l2', 'l3']), kept(['l2', 'l4', 'l3']), kept(['l1', 'l2', 'l3', 'l4']), [...kept(['l2', 'l3']), { key: 'l4', text: '  ' }], []]) {
      expect(assessmentBriefOf(CHOICES, [], DESIGN, ITEMS[0], lessons, null)).toEqual({ ok: false })
    }
    expect(assessmentBriefOf({ ...CHOICES, subject: 'no-such-subject' } as PlanChoices, [], DESIGN, ITEMS[0], kept(['l2', 'l3', 'l4']), null)).toEqual({ ok: false })
    // Every lesson that serves the item, not only enough of them: l2 alone serves o2, and l3 serves it too.
    expect(assessmentBriefOf(CHOICES, [], DESIGN, ITEMS[1], kept(['l2']), null)).toEqual({ ok: false })
    expect(assessmentBriefOf(CHOICES, [], DESIGN, ITEMS[1], kept(['l2', 'l3']), null).ok).toBe(true)
  })

  it('a tax item carries its date, and is not made without one', () => {
    const tax = { ...CHOICES, subject: 'taxation' } as PlanChoices
    expect(assessmentBriefOf(tax, [], DESIGN, ITEMS[1], kept(['l2', 'l3']), null)).toEqual({ ok: false })
    const made = assessmentBriefOf(tax, [], DESIGN, ITEMS[1], kept(['l2', 'l3']), '2026-12-01')
    expect(made.ok && made.brief.validAsAt).toBe('2026-12-01')
    expect([itemDateOf([]), itemDateOf([null, '2026-13-45']), itemDateOf(['2026-11-30', null, '2026-12-01', '2026-10-01'])]).toEqual([null, null, '2026-12-01'])
  })

  it('its fingerprint changes when a lesson\'s text changes, and with nothing else', () => {
    const sha = (lessons: { key: string; text: string }[]) => { const m = assessmentBriefOf(CHOICES, [], DESIGN, ITEMS[1], lessons, null); if (!m.ok) throw new Error('not made'); return assessmentSha(m.brief) }
    expect(sha(kept(['l2', 'l3']))).toBe(sha(kept(['l2', 'l3'])))
    expect(sha(kept(['l2', 'l3']))).toMatch(/^[0-9a-f]{16}$/)
    expect(sha([{ key: 'l2', text: `l2: ${TEXT}` }, { key: 'l3', text: `l3: ${TEXT} More.` }])).not.toBe(sha(kept(['l2', 'l3'])))
  })
})

describe('a written lesson\'s text', () => {
  const para = (text: string) => ({ type: 'paragraph', text })
  const sections = [
    { id: 'summary', blocks: [{ type: 'takeaway', points: ['First point.', 'Second point.'] }] },
    { id: 'teaching', blocks: [para('Taught first.'), para('Taught second.')] },
    { id: 'whats-next', blocks: [para('The next lesson covers payables.')] },
    { id: 'sources-used', blocks: [para('A source list.')] },
    { id: 'no-such-section', blocks: [para('Never shown.')] },
    { id: 'practice', blocks: [] },
  ]

  it('is the heading and the blocks\' text of each section that teaches, in the page\'s order', () => {
    const text = lessonTextOf(sections)
    expect(text.indexOf('Taught first.\nTaught second.')).toBeGreaterThan(0)
    expect(text.indexOf('Taught first.')).toBeLessThan(text.indexOf('First point.\nSecond point.'))
    expect(text.split('\n\n')).toHaveLength(2)
    expect(text.split('\n')[0]).not.toBe('Taught first.')
  })

  it('keeps the sides and amounts of a journal and names a mistake as one, here and in the text a claims check reads (E1)', () => {
    const own = [{ id: 'teaching', blocks: [{ type: 'journal_entry', title: 'June', lines: [{ account: 'Tests', debit: 522, credit: null }, { account: 'Accruals', debit: null, credit: 522 }] }, { type: 'common_mistake', mistake: 'July, by the bill.', correction: 'June, by the work.' }] }]
    const said = 'June\nDebit Tests 522.00\nCredit Accruals 522.00\nCommon mistake: July, by the bill.\nPut right: June, by the work.'
    expect(lessonTextOf(own)).toContain(said); expect(checkedSections(own).map(s => s.text)).toEqual([said])
  })

  it('leaves out what comes next, the list of sources, an unknown section and an empty one', () => {
    const text = lessonTextOf(sections)
    for (const gone of ['The next lesson covers payables.', 'A source list.', 'Never shown.']) expect(text).not.toContain(gone)
    expect([lessonTextOf(null), lessonTextOf('x'), lessonTextOf([]), lessonTextOf([{ id: 'whats-next', blocks: [para('Only this.')] }])]).toEqual(['', '', '', ''])
  })

  it('ends at a whole line when it is longer than the brief allows', () => {
    const long = [{ id: 'teaching', blocks: Array.from({ length: 300 }, (_, i) => para(`Point ${i} ${'word '.repeat(12).trim()}.`)) }]
    const text = lessonTextOf(long)
    expect(text.length).toBeLessThanOrEqual(ASSESSMENT_BRIEF_LIMITS.lessonTextChars)
    expect(text.length).toBeGreaterThan(ASSESSMENT_BRIEF_LIMITS.lessonTextChars - 200)
    expect(text.endsWith('.')).toBe(true)
  })
})

describe('what is stored of a checked answer', () => {
  const stored = (make: (c?: CompiledPrompt) => AssessmentOutput, compiled: CompiledPrompt) => { const output = make(compiled); expect(runGate(output, compiled).ok).toBe(true); return { output, s: storedOf(output, compiled, 'outside', 90.6) } }

  it('a quiz: the set\'s fields, no case, the questions as the engine made them', () => {
    const { output, s } = stored(quizOutput, QUIZ)
    expect(s.set).toEqual({ title: output.title, excerpt: output.summary, difficulty: 'intermediate', topic: output.assessment.questions[0].primaryTopic, prompt_id: QUIZ.promptId, prompt_version: QUIZ.promptVersion, model: 'outside', quality_score: 91 })
    expect(s.case).toBeNull()
    expect(s.questions).toBe(output.assessment.questions)
    expect(Object.keys(s.questions[0]).sort()).toEqual(['caseId', 'correctIndex', 'difficulty', 'explanation', 'id', 'lesson', 'options', 'outcome', 'points', 'primaryTopic', 'questionText', 'timeTargetMinutes', 'type', 'writingExplanation', 'writingModelAnswer'].sort())
  })

  // FINDINGS NZZZZZZZG (1a): the database's function (migration 0065) asks for "correctIndex" as a JSON null on a written
  // question, for an empty list of options, and for the case's id on every question of a case (none on any other). The reader
  // asked whether a good answer could leave one of them out and be refused AFTER it passed. It cannot: the gate refuses an
  // answer that leaves a field out, and what passes carries each of them written out — through JSON too.
  it('what passes the gate carries every field the database asks for, written out; an answer that leaves one out never reaches it', () => {
    for (const [make, compiled, field] of [[exerciseOutput, EXERCISE, 'correctIndex'], [exerciseOutput, EXERCISE, 'options'], [exerciseOutput, EXERCISE, 'caseId'], [caseOutput, CASE, 'caseId'], [quizOutput, QUIZ, 'caseId'], [quizOutput, QUIZ, 'correctIndex']] as const) {
      const output = make(compiled)
      delete (output.assessment.questions[0] as unknown as Record<string, unknown>)[field]
      const card = runGate(JSON.stringify(output), compiled)
      expect([field, card.ok, card.findings.some(f => f.severity === 'error' && f.message.includes(`is missing its "${field}" field`))]).toEqual([field, false, true])
    }
    const sent = (make: (c?: CompiledPrompt) => AssessmentOutput, compiled: CompiledPrompt) => JSON.parse(JSON.stringify(stored(make, compiled).s.questions)) as Record<string, unknown>[]
    for (const q of sent(exerciseOutput, EXERCISE)) expect(['correctIndex' in q && q.correctIndex === null, q.options, 'caseId' in q && q.caseId === null]).toEqual([true, [], true])
    for (const q of sent(caseOutput, CASE)) expect([q.caseId, typeof q.correctIndex, (q.options as unknown[]).length]).toEqual(['c1', 'number', 4])
    for (const q of sent(quizOutput, QUIZ)) expect(['caseId' in q && q.caseId === null, typeof q.correctIndex, (q.options as unknown[]).length]).toEqual([true, 'number', 4])
  })

  it('a case: its one exhibit as safe HTML; an exercise: no case', () => {
    const c = stored(caseOutput, CASE)
    expect(c.s.case).toMatchObject({ caseId: 'c1', title: c.output.assessment.case?.title })
    expect(c.s.case?.exhibit_html.startsWith('<p>')).toBe(true)
    expect(stored(exerciseOutput, EXERCISE).s.case).toBeNull()
    expect(storedOf(quizOutput(QUIZ), QUIZ, 'm', 140).set.quality_score).toBe(100)
    expect(storedOf(quizOutput(QUIZ), QUIZ, 'm', -3).set.quality_score).toBe(0)
  })

  it('an exhibit is escaped first: a paragraph for each block of lines, bold and italic marks, and no tag of its own gets through', () => {
    expect(exhibitHtml('Sales **rose** in *May*.\nCosts fell.\n\n  Second <script>alert(1)</script> & "more"  \r\n\r\n\n')).toBe(
      '<p>Sales <strong>rose</strong> in <em>May</em>.<br />Costs fell.</p><p>Second &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;more&quot;</p>')
    expect([exhibitHtml(''), exhibitHtml(' \n \n')]).toEqual(['', ''])
  })
})
