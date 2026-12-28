import { describe, expect, it } from 'vitest'
import { AI_WHY, CUT_BEFORE_A_WORD, NO_ANSWER, because, whyOfError } from './ai-why'
import { WORDING } from './content-studio/wording'
import { QUALITY_WORDING } from './course-quality/wording'
import { LESSONS_WORDING } from './course-lessons/wording'
import { ASSESSMENTS_WORDING } from './course-assessments/wording'
import { PLANNER_WORDING } from './course-planner/wording'

describe('why the AI gave no answer', () => {
  const said = [WORDING.aiFailed, QUALITY_WORDING.aiFailed, LESSONS_WORDING.aiFailed, ASSESSMENTS_WORDING.aiFailed, PLANNER_WORDING.aiFailed, PLANNER_WORDING.aiFailedStep]

  it('every tool\'s sentence begins with the shared words, so the cause can stand in their place; the rest of it stays', () => {
    for (const sentence of said) {
      expect(sentence.startsWith(NO_ANSWER)).toBe(true)
      for (const why of ['refused', 'empty', 'timeout', 'busy', 'account', 'error'] as const) expect(because(sentence, why)).toBe(AI_WHY[why] + sentence.slice(NO_ANSWER.length))
      expect(because(sentence)).toBe(sentence)
      expect(sentence).toContain('The provider may still have charged for the request')
    }
    expect(new Set(Object.values(AI_WHY)).size).toBe(6)
  })

  it('a failed request is told apart by its status, and by the provider\'s words only where the status does not say it', () => {
    const at = (status: number, message = 'x') => whyOfError(Object.assign(new Error(message), { status }))
    expect([401, 402, 403].map(s => at(s))).toEqual(['account', 'account', 'account'])
    expect(at(400, 'Your credit balance is too low to use this service')).toBe('account')
    expect([429, 503, 529].map(s => at(s))).toEqual(['busy', 'busy', 'busy'])
    expect([408, 504].map(s => at(s))).toEqual(['timeout', 'timeout'])
    expect([400, 404, 500].map(s => at(s))).toEqual(['error', 'error', 'error'])
    expect(whyOfError(new Error('Request timed out.'))).toBe('timeout')
    for (const odd of [new Error('Connection error.'), null, undefined, 'timed out', 7, {}]) expect(whyOfError(odd)).toBe('error')
  })

  it('a cut before the first word says that nothing was sent again', () => {
    expect(CUT_BEFORE_A_WORD).toContain('it was not sent again by itself')
  })
})
