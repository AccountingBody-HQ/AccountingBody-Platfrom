import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { pickQualification, practiceQualifications } from './practice-list'
import { BUILT_IN_SUBJECTS } from './subjects-rules'
import { buildPracticeQuestionsUrl } from '@/app/practice-questions/buildUrl'

// QF-2 (D539): the qualification filter on /practice-questions.
const PAGE = readFileSync(path.join(process.cwd(), 'app', 'practice-questions', 'page.tsx'), 'utf8')

describe('the qualifications of the filter', () => {
  it('are the shown exam bodies with a market, in the list order, under their names', () => {
    expect(practiceQualifications(BUILT_IN_SUBJECTS)).toEqual([
      { slug: 'acca', name: 'ACCA', market: 'uk-international' },
      { slug: 'cima', name: 'CIMA', market: 'uk-international' },
      { slug: 'icaew', name: 'ICAEW', market: 'uk-international' },
      { slug: 'aat', name: 'AAT', market: 'uk-international' },
    ])
  })
  it('leave out hidden rows, subjects and exam bodies without a market', () => {
    const rows = [
      { slug: 'acca', name: 'ACCA', kind: 'exam-body', shown: false, market: 'uk-international' },
      { slug: 'taxation', name: 'Tax', kind: 'subject', shown: true, market: '' },
      { slug: 'x', name: 'X', kind: 'exam-body', shown: true, market: '' },
      { slug: 'us-cpa', name: 'US CPA', kind: 'exam-body', shown: true, market: 'us' },
    ]
    expect(practiceQualifications(rows)).toEqual([{ slug: 'us-cpa', name: 'US CPA', market: 'us' }])
  })
  it('only a known slug is picked (any case, trimmed); anything else is no filter', () => {
    const list = practiceQualifications(BUILT_IN_SUBJECTS)
    expect(pickQualification(list, ' ACCA ')?.slug).toBe('acca')
    expect(pickQualification(list, 'nope')).toBeUndefined()
    expect(pickQualification(list, ['acca'])).toBeUndefined()
    expect(pickQualification(list, undefined)).toBeUndefined()
  })
})

describe('the page and its links', () => {
  it('keeps the qualification in every filter link; "All qualifications" drops it', () => {
    const state = { difficulty: '', search: '', letter: '', sort: 'alpha', category: 'audit-assurance', qualification: 'acca', page: 3 }
    expect(buildPracticeQuestionsUrl(state, { letter: 'B' })).toBe('/practice-questions?category=audit-assurance&qualification=acca&page=3&letter=B')
    expect(buildPracticeQuestionsUrl(state, { qualification: '', page: 0 })).toBe('/practice-questions?category=audit-assurance')
    expect(buildPracticeQuestionsUrl({ ...state, qualification: undefined }, {})).toBe('/practice-questions?category=audit-assurance&page=3')
  })
  it('passes the market of a picked qualification to the read, and shows the panel and the "for …" line', () => {
    expect(PAGE).toContain('market:     qual?.market,')
    expect(PAGE).toContain("'All qualifications'")
    expect(PAGE).toContain('· for {qual.name}')
    expect(PAGE).toContain('{qual && <input type="hidden" name="qualification" value={qual.slug} />}')
  })
})
