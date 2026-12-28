import { describe, expect, it } from 'vitest'
import { AI_WHY, CUT_BEFORE_A_WORD, CUT_BEFORE_A_WORD_PROBLEM, NO_ANSWER, because, cutProblem, whyOfError } from './ai-why'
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
      for (const why of ['refused', 'empty', 'timeout', 'notdone', 'error'] as const) expect(because(sentence, why)).toBe(AI_WHY[why] + sentence.slice(NO_ANSWER.length))
      expect(because(sentence)).toBe(sentence)
      expect(sentence).toContain('The provider may still have charged for the request')
    }
    expect(new Set(Object.values(AI_WHY)).size).toBe(7)
  })

  // NZZZZZZZR (F)
  it('no money line follows a provider that was too busy or did not take the key; nothing else of the sentence goes', () => {
    for (const sentence of said) for (const why of ['busy', 'account'] as const) {
      const told = because(sentence, why)
      expect(told.startsWith(AI_WHY[why])).toBe(true); expect(told).not.toMatch(/charged|costs show/)
      expect(told.length).toBeGreaterThan(AI_WHY[why].length + 15); expect(told).not.toMatch(/ {2}|\.\./)
    }
    expect(because(QUALITY_WORDING.aiFailed, 'busy')).toBe(AI_WHY.busy + ' Nothing was saved, and every check already kept stays. Continue to try again if the button is on; if it is off, the line beside it says why.')
  })

  // NZZZZZZZR (E)
  it('an answer cut before its first word is not told that it was too long', () => {
    expect([cutProblem(' \n', 'TOO LONG'), cutProblem('x', 'TOO LONG')]).toEqual([CUT_BEFORE_A_WORD_PROBLEM, 'TOO LONG'])
    expect(CUT_BEFORE_A_WORD_PROBLEM).not.toContain('too long')
    for (const w of [QUALITY_WORDING.waitsCut, LESSONS_WORDING.waitsCut, ASSESSMENTS_WORDING.waitsCut, PLANNER_WORDING.stepWaitsCut, PLANNER_WORDING.cutOff]) { expect(w).toContain('ran out of room twice'); expect(w).not.toContain('too long') }
  })

  it('a failed request is told apart by its status, and by the provider\'s words only where the status does not say it', () => {
    const at = (status: number, message = 'x') => whyOfError(Object.assign(new Error(message), { status }))
    expect([401, 402, 403].map(s => at(s))).toEqual(['account', 'account', 'account'])
    expect(at(400, 'Your credit balance is too low to use this service')).toBe('account')
    expect([429, 503, 529].map(s => at(s))).toEqual(['busy', 'busy', 'busy'])
    expect([408, 504].map(s => at(s))).toEqual(['timeout', 'timeout'])
    expect([400, 404, 500].map(s => at(s))).toEqual(['notdone', 'notdone', 'notdone'])
    expect(whyOfError(new Error('Request timed out.'))).toBe('timeout')
    for (const odd of [new Error('Connection error.'), null, undefined, 'timed out', 7, {}]) expect(whyOfError(odd)).toBe('error')
  })

  it('a cut before the first word says that nothing was sent again', () => {
    expect(CUT_BEFORE_A_WORD).toContain('it was not sent again by itself')
  })
})
