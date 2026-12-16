import { describe, expect, it } from 'vitest'
import { BODY_NAMES, BODY_NAME_RULE, findBodyNames } from './body-names'

describe('body names', () => {
  // QF-4c (D373, adviser call): the US bodies behind the CPA qualification join the list.
  it('lists the six bodies and their full names', () => {
    expect(BODY_NAMES).toHaveLength(12)
    expect(BODY_NAMES.slice(0, 4)).toEqual(['ACCA', 'CIMA', 'ICAEW', 'AAT'])
    expect(BODY_NAMES.slice(8)).toEqual(['AICPA', 'NASBA', 'American Institute of Certified Public Accountants', 'National Association of State Boards of Accountancy'])
  })

  it('the rule sentence is exact', () => {
    expect(BODY_NAME_RULE).toBe('Never name ACCA, CIMA, ICAEW, AAT, AICPA or NASBA (or their full names) in the content; write for the level described, not for a named body.')
    // "CPA" alone is not a body name (ETICPA CPA, the jobs filter): never matched.
    expect(findBodyNames('A CPA candidate (US CPA, ETICPA CPA).')).toEqual([])
    expect(findBodyNames('the AICPA and the national association of state boards of accountancy')).toEqual(['AICPA', 'National Association of State Boards of Accountancy'])
  })

  it('matches acronyms as whole words, case-sensitively', () => {
    expect(findBodyNames('Study for ACCA exams.')).toEqual(['ACCA'])
    expect(findBodyNames('(CIMA)')).toEqual(['CIMA'])
    expect(findBodyNames('acca students')).toEqual([])
    expect(findBodyNames('ACCAS')).toEqual([])
    expect(findBodyNames('MAAT and AATX')).toEqual([])
  })

  it('matches full names in any case and across line breaks', () => {
    expect(findBodyNames('the association of chartered certified accountants')).toEqual(['Association of Chartered Certified Accountants'])
    expect(findBodyNames('Institute of Chartered Accountants\nin England and Wales')).toEqual(['Institute of Chartered Accountants in England and Wales'])
  })

  it('allows ETICPA and the Ethiopian institute', () => {
    expect(findBodyNames('ETICPA level 2 and the Institute of Certified Public Accountants of Ethiopia')).toEqual([])
  })

  it('finds every name once, in list order', () => {
    expect(findBodyNames('AAT then ACCA then ACCA')).toEqual(['ACCA', 'AAT'])
  })
})
