import { describe, expect, it } from 'vitest'
import {
  canExplain,
  canPublishExplainer,
  choicesReady,
  explainBodies,
  explainChoicesOf,
  foundSetOf,
  markExplained,
  publishedExplainerOf,
  shortText,
  type ExplainCheckResult,
  type ExplainSet,
} from './explain-view'

const Q = { id: 'q1', number: 1, text: 'What is an accrual?', options: ['a', 'b', 'c', 'd'], correctIndex: 0, suitable: true, explainedPath: null }
const SET: ExplainSet = { contentId: 'AB-QZ-00001', title: 'T', slug: 't', home: 'accountingbody.com', defaultLevel: 'acca', needsValidAsAt: false, problem: null, questions: [Q] }
const READY: ExplainCheckResult = { card: { ok: true, score: 95, problems: [], warnings: [], notChecked: [] }, preview: null, ready: true, publishProblem: null }

describe('the explain tab rules (E4b-2)', () => {
  it('sends the date only when the set needs one, and the exact bodies', () => {
    expect(explainChoicesOf(SET, 'q1', 'aat', '2026-12-04')).toEqual({ questionId: 'q1', level: 'aat' })
    const tax = { ...SET, needsValidAsAt: true }
    const c = explainChoicesOf(tax, 'q1', 'aat', '2026-12-04')
    expect(c).toEqual({ questionId: 'q1', level: 'aat', validAsAt: '2026-12-04' })
    expect(explainBodies.findSet('AB-QZ-1')).toEqual({ mode: 'find-set', set: 'AB-QZ-1' })
    expect(explainBodies.prompt(c)).toEqual({ mode: 'explainer', ...c })
    expect(explainBodies.check(c, { door: 'copy', answer: 'A' })).toEqual({ mode: 'explainer', ...c, door: 'copy', answer: 'A' })
    expect(explainBodies.generate(c)).toEqual({ kind: 'explainer', ...c })
    expect(explainBodies.publish(c, { door: 'generate', answer: 'A' })).toEqual({ ...c, door: 'generate', answer: 'A' })
    expect(choicesReady(tax, 'q1', '')).toBe(false)
    expect(choicesReady(tax, 'q1', '2026-12-04')).toBe(true)
    expect(choicesReady(SET, null, '')).toBe(false)
  })

  it('only a suitable, unexplained question of a set with a note can be chosen', () => {
    expect(canExplain(SET, Q)).toBe(true)
    expect(canExplain(SET, { ...Q, suitable: false })).toBe(false)
    expect(canExplain(SET, { ...Q, explainedPath: '/practice-questions/t/explained/x' })).toBe(false)
    expect(canExplain({ ...SET, problem: 'no note' }, Q)).toBe(false)
  })

  it('publishes only the checked, ready output that is still in the box', () => {
    const base = { busy: false, answer: 'A', result: READY, checked: { door: 'copy' as const, answer: 'A' } }
    expect(canPublishExplainer(base)).toBe(true)
    expect(canPublishExplainer({ ...base, answer: 'B' })).toBe(false)
    expect(canPublishExplainer({ ...base, answer: 'B', checked: { door: 'generate', answer: 'G' } })).toBe(true)
    expect(canPublishExplainer({ ...base, busy: true })).toBe(false)
    expect(canPublishExplainer({ ...base, result: { ...READY, ready: false } })).toBe(false)
    expect(canPublishExplainer({ ...base, checked: null })).toBe(false)
  })

  it('reads the server answers and marks a published question', () => {
    expect(foundSetOf({ set: SET })).toEqual({ set: SET })
    expect(foundSetOf({ matches: [{ contentId: 'AB-QZ-00001', title: 'T' }, { x: 1 }] })).toEqual({ matches: [{ contentId: 'AB-QZ-00001', title: 'T' }], more: false })
    expect(foundSetOf({ matches: [] })).toBeNull()
    expect(foundSetOf({ set: { title: 'T' } })).toBeNull()
    expect(publishedExplainerOf({ slug: 's', path: '/practice-questions/t/explained/s', home: 'ethiotax.com' })).toEqual({ path: '/practice-questions/t/explained/s', home: 'ethiotax.com' })
    expect(publishedExplainerOf({ path: 'https://evil.example/x', home: 'x' })).toBeNull()
    expect(markExplained(SET, 'q1', '/p').questions[0].explainedPath).toBe('/p')
  })

  it('shortens a long question at a word, with an ellipsis', () => {
    expect(shortText('Short  question?')).toBe('Short question?')
    const long = `${'word '.repeat(50)}end`
    const cut = shortText(long, 40)
    expect(cut.endsWith('…')).toBe(true)
    expect(cut.length).toBeLessThanOrEqual(41)
    expect(cut).not.toMatch(/ …$/)
  })
})
