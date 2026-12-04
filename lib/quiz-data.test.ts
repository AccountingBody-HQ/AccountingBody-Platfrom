import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Question } from '@/lib/db'
import { buildQuizJson, namesOptionByPlace, selfLabelled } from './quiz-data'

// D390: a question whose explanation names an option by letter or place, or
// whose options carry their own A-D labels, keeps its option order.

function question(over: Partial<Question>): Question {
  return {
    id: 'q', set_id: 's', question_order: 1, type: 'multiple-choice', question_text: 'Q?',
    option_a: 'Alpha', option_b: 'Beta', option_c: 'Gamma', option_d: 'Delta', correct_index: 3,
    explanation: 'Because.', writing_model_answer: null, writing_explanation: null, case_id: null,
    primary_topic: 'Topic', difficulty: null, time_target_minutes: null, points: null, created_at: '',
    ...over,
  } as Question
}

const firstQuestion = (q: Question) => (JSON.parse(buildQuizJson(undefined, [q], [])) as { questions: Record<string, unknown>[] }).questions[0]

describe('which questions keep their option order (D390)', () => {
  it('names an option by letter or place — the engine\'s rule', () => {
    for (const e of [
      'Therefore, the correct answer is option D ($13,500).',
      'Net relevant benefit is $50,000, which matches option A.',
      'A complete omission (Option A) means neither entry is recorded.',
      'Therefore, the fourth option is correct.',
      'The only option that reflects both is the first option.',
      'Options b and c both ignore the accrual.',
      'Identify whether the issue is (a) the driver itself, (b) rounding.',
    ]) expect(namesOptionByPlace(e), e).toBe(true)
    for (const e of ['', 'The cost is recognised when incurred.', 'Answer: the accrual is $3,050.', 'Option pricing uses volatility.']) {
      expect(namesOptionByPlace(e), e).toBe(false)
    }
  })

  it('labels its options A, B, C, D in order — not divisions or other letters', () => {
    expect(selfLabelled(['A) £1', 'B) £2', 'C) £3', 'D) £4'])).toBe(true)
    expect(selfLabelled(['A. one', 'B: two', 'C) three'])).toBe(true)
    expect(selfLabelled(['A: £180,000; B: £90,000', 'A: £190,000; B: £80,000', 'A: £170,000', 'A: £160,000'])).toBe(false)
    expect(selfLabelled(['A) one', 'C) two', 'B) three', 'D) four'])).toBe(false)
    expect(selfLabelled(['A) one', 'B) two', 'C) three', 'four'])).toBe(false)
    expect(selfLabelled(['A)one', 'B)two'])).toBe(false)
    expect(selfLabelled(['A) only'])).toBe(false)
  })
})

describe('the quiz data', () => {
  it('marks a letter-naming question, and leaves every other question exactly as before', () => {
    expect(firstQuestion(question({ explanation: 'The answer is option D.' }))).toMatchObject({ keepOrder: true, correct: 'Delta' })
    const plain = firstQuestion(question({}))
    expect('keepOrder' in plain).toBe(false)
    expect(plain.options).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta'].map(o => ({ label: o, value: o })))
  })

  it('takes the own labels off self-labelled options, keeps their order and the right answer', () => {
    const q = firstQuestion(question({ option_a: 'A) £1,200', option_b: 'B) £1,350', option_c: 'C) £1,500', option_d: 'D) £1,650', correct_index: 2 }))
    expect(q.options).toEqual(['£1,200', '£1,350', '£1,500', '£1,650'].map(o => ({ label: o, value: o })))
    expect(q).toMatchObject({ keepOrder: true, correct: '£1,500', correctIndex: 2 })
  })

  it('does not touch options that only look labelled', () => {
    const q = firstQuestion(question({ option_a: 'A: £180,000; B: £90,000', option_b: 'A: £190,000; B: £80,000', option_c: 'A: £170,000; B: £100,000', option_d: 'A: £160,000; B: £110,000', correct_index: 0 }))
    expect(q.options).toEqual(['A: £180,000; B: £90,000', 'A: £190,000; B: £80,000', 'A: £170,000; B: £100,000', 'A: £160,000; B: £110,000'].map(o => ({ label: o, value: o })))
    expect('keepOrder' in q).toBe(false)
    expect(q.correct).toBe('A: £180,000; B: £90,000')
  })

  it('the quiz shows a keep-order question exactly in its stored order', () => {
    const src = readFileSync(path.join(process.cwd(), 'components', 'QuizRenderer.tsx'), 'utf8')
    expect(src).toContain('const shuf       = !hasBothAB(opts) && !q.keepOrder ? shuffle(opts) : opts')
    expect(src).toContain('return { orig: i, q, opts: q.keepOrder ? opts : pinSpecial(shuf), correctLabel }')
    expect(src).toContain('  keepOrder?:   boolean')
    expect(src).toContain("{isThisRight ? '✓' : isThisWrong ? '✗' : String.fromCharCode(65 + oi)}")
  })
})

describe('the explainer page link of a question (E4b-3, D401)', () => {
  it('a question with a published explainer carries its address; the others and the note questions carry none', () => {
    const qs = [question({ id: 'q-1' }), question({ id: 'q-2' })]
    const withLinks = JSON.parse(buildQuizJson(undefined, qs, [], { 'q-2': '/practice-questions/s/explained/e' })) as { questions: Record<string, unknown>[] }
    expect(withLinks.questions.map(q => q.explainer_href)).toEqual([undefined, '/practice-questions/s/explained/e'])
    expect(buildQuizJson(undefined, qs, [])).toBe(buildQuizJson(undefined, qs, [], {}))
    expect(buildQuizJson(undefined, qs, [])).not.toContain('explainer_href')
    expect(JSON.parse(buildQuizJson(undefined, [question({ id: 'toString' })], [], {})).questions[0].explainer_href).toBeUndefined()
  })
})
