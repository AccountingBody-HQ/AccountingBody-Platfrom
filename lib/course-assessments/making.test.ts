import { describe, expect, it } from 'vitest'
import { answered, counted, cutOff, refusedPaste, rejected, requestsCounted, unanswered, uncounted, unpaid, type LessonMaking, newLessonMaking, LESSON_MAKING_LIMITS } from '@/lib/course-lessons/making'
import {
  ASSESSMENT_CUT_OFF_PROBLEM, ASSESSMENT_MAKING_LIMITS, assessmentPromptOf, assessmentSpent, assessmentsCounted, isCurrentAssessment, newAssessmentMaking, readAssessmentMaking,
  type AssessmentMaking,
} from './making'

const fresh = () => newAssessmentMaking('a2', 3, 'abcdef0123456789', null)

describe('the making of an assessment item', () => {
  it('starts at nought, of one item of one design version and one brief', () => {
    expect(fresh()).toEqual({ kind: 'assessment', key: 'a2', version: 3, brief: 'abcdef0123456789', date: null, requests: 0, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] })
    expect(isCurrentAssessment(fresh(), 3, 'abcdef0123456789')).toBe(true)
    expect(isCurrentAssessment(fresh(), 4, 'abcdef0123456789')).toBe(false)
    expect(isCurrentAssessment(fresh(), 3, 'another')).toBe(false)
  })

  it('is counted by the lessons tool\'s own functions, and stays an assessment making (one piece, not a copy)', () => {
    let m: AssessmentMaking = counted(fresh())
    m = answered(m, 1200, 800)
    m = unpaid(unanswered(counted(m)))
    m = rejected(m, ['  one   problem  ', ''])
    expect(m).toEqual({ ...fresh(), requests: 2, inputTokens: 1200, outputTokens: 800, failed: 1, unpaid: 1, tries: 1, problems: ['one problem'], pasted: undefined })
    expect(uncounted(m).requests).toBe(1)
    expect(refusedPaste(m, ['p'])).toMatchObject({ kind: 'assessment', key: 'a2', outside: 1, tries: 1, pasted: true, problems: ['p'] })
    expect(cutOff(m, ASSESSMENT_CUT_OFF_PROBLEM)).toMatchObject({ kind: 'assessment', cut: 1, tries: 1, problems: [ASSESSMENT_CUT_OFF_PROBLEM] })
  })

  it('the lessons tool counts as before: its own making, its own cut-off sentence', () => {
    const lesson: LessonMaking = cutOff(counted(newLessonMaking('l1', 1, 'b', null, ['s'])))
    expect(lesson).toMatchObject({ kind: 'lesson', key: 'l1', requests: 1, cut: 1, sources: ['s'] })
    expect(lesson.problems[0]).toContain('An earlier answer to this lesson was cut off')
    expect(requestsCounted([{ requests: 5, failed: 4 }, { requests: 2 }])).toBe(7 - LESSON_MAKING_LIMITS.unanswered)
  })

  it('is read back from a job record only when it is one', () => {
    const m = { ...counted(fresh()), date: '2026-12-01', failed: 0, unpaid: 0, pasted: false }
    expect(readAssessmentMaking([m])).toEqual(m)
    for (const bad of [null, [], [m, m], [{ ...m, kind: 'lesson' }], [{ ...m, key: 'l1' }], [{ ...m, key: 'a0' }], [{ ...m, version: -1 }], [{ ...m, brief: '' }], [{ ...m, date: '1 Dec' }], [{ ...m, requests: 1.5 }],
      [{ ...m, problems: [1] }], [{ ...m, failed: 'x' }], [{ ...m, pasted: 1 }], [{ ...m, unpaid: -1 }], 'x', [7]]) {
      expect(readAssessmentMaking(bad)).toBeNull()
    }
  })

  it('counts a design\'s requests less the unanswered ones, up to three', () => {
    expect(ASSESSMENT_MAKING_LIMITS).toEqual({ tries: 3, cuts: 2, requestsEachItem: 3, unanswered: 3 })
    expect([assessmentsCounted(0, 0), assessmentsCounted(7, 2), assessmentsCounted(7, 3), assessmentsCounted(7, 9), assessmentsCounted(2, 9)]).toEqual([0, 5, 4, 4, 0])
  })

  it('names the ONE cause the platform\'s AI is not asked again: the design\'s ceiling first, then a second cut-off, then three failed answers', () => {
    expect(assessmentSpent({ cut: 0, tries: 0 }, 11, 4)).toBeNull()
    expect(assessmentSpent({ cut: 2, tries: 3 }, 12, 4)).toBe('design')
    expect(assessmentSpent({ cut: 2, tries: 3 }, 11, 4)).toBe('cut')
    expect(assessmentSpent({ cut: 1, tries: 3 }, 11, 4)).toBe('tries')
    expect(assessmentSpent({ cut: 1, tries: 2 }, 11, 4)).toBeNull()
  })

  it('ends the prompt with the problems to mend, and never tells the platform\'s AI a pasted answer\'s faults as its own', () => {
    expect(assessmentPromptOf(fresh(), 'PROMPT')).toBe('PROMPT')
    const refused = rejected(fresh(), ['One.', 'Two.'])
    expect(assessmentPromptOf(refused, 'PROMPT', true)).toBe('PROMPT\n\nAN EARLIER ANSWER TO THIS ITEM WAS NOT ACCEPTED. Return the whole item again, with exactly these points mended:\n- One.\n- Two.')
    const pasted = refusedPaste(fresh(), ['One.'])
    expect(assessmentPromptOf(pasted, 'PROMPT', true)).toBe('PROMPT')
    expect(assessmentPromptOf(pasted, 'PROMPT')).toContain('- One.')
  })
})
