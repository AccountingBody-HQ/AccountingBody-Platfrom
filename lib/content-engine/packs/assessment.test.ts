import { describe, expect, it } from 'vitest'
import {
  ANSWER_BALANCE,
  BANNED_OPTIONS,
  DISTRACTOR_LIBRARY,
  EXPLANATION_STANDARDS,
  LETTER_REFERENCE_PATTERNS,
  LETTER_REFERENCE_WARNING_PATTERNS,
  OPTION_REFERENCES,
  SCENARIO_ENGINEERING,
  STUDIO_QUESTION_STANDARD,
  SUMMARY_COUNT_PATTERN,
  SUMMARY_NO_COUNT,
} from './assessment'
import { findBodyNames } from './body-names'

const TEXTS = { DISTRACTOR_LIBRARY, EXPLANATION_STANDARDS, SCENARIO_ENGINEERING, STUDIO_QUESTION_STANDARD, ANSWER_BALANCE, OPTION_REFERENCES, SUMMARY_NO_COUNT }

describe('assessment pack', () => {
  it('every text is non-empty and names no professional body', () => {
    for (const text of Object.values(TEXTS)) {
      expect(text.trim().length).toBeGreaterThan(50)
      expect(findBodyNames(text)).toEqual([])
    }
  })

  it('keeps the option-reference sentence exactly', () => {
    expect(OPTION_REFERENCES).toBe('Refer to every option by its content, never by its letter or position (the site shuffles options).')
  })

  it('the Studio standard has no fixed question count, no JSON template and no import step', () => {
    expect(STUDIO_QUESTION_STANDARD).not.toMatch(/exactly 25|q1 through q25|"questions"|AFTER IMPORTING|Linked Article ID/)
    expect(STUDIO_QUESTION_STANDARD).toContain('COMPONENT 5 — LEARNING TAKEAWAY')
    expect(STUDIO_QUESTION_STANDARD).toContain('Minimum explanation length: 120 words. Maximum: 300 words.')
  })

  it('the explanation template names wrong options by content, not by letter', () => {
    for (const pattern of LETTER_REFERENCE_PATTERNS) {
      expect(pattern.test(EXPLANATION_STANDARDS)).toBe(false)
    }
  })

  it('keeps the five letter-reference patterns exactly (D380: narrowed; the E4 repair count uses the same rule)', () => {
    expect(LETTER_REFERENCE_PATTERNS.map(p => `/${p.source}/${p.flags}`)).toEqual([
      '/\\b(?:[Oo]ption|[Aa]nswer|[Cc]hoice|OPTION|ANSWER|CHOICE)(?:\\s*\\(\\s*[a-dA-D]\\s*\\)|\\s+[A-D]\\b|\\s+[b-d]\\b|\\s+a(?=[).:;,]|$))/',
      '/\\(([a-d])\\)\\s/i',
      '/\\b([a-d])\\)\\s/i',
      '/\\b(?:[Ff]irst|[Ss]econd|[Tt]hird|[Ff]ourth|[Ll]ast|[Ff]inal|FIRST|SECOND|THIRD|FOURTH|LAST|FINAL)\\s+(?:(?:[Oo]ption|OPTION)s?\\b|(?:[Aa]nswer|ANSWER)(?:\\s*\\(\\s*[a-dA-D]\\s*\\)|\\s+[A-D]\\b|\\s+[b-d]\\b|\\s+a(?=[).:;,]|$)))/',
      '/\\boptions?\\s+[a-d]\\s+(and|or)\\s+[a-d]\\b/i',
    ])
  })

  it('keeps the two earlier, wider forms as warning patterns for P1 and P4 (D380)', () => {
    expect(Object.keys(LETTER_REFERENCE_WARNING_PATTERNS)).toEqual(['1', '4'])
    expect(`/${LETTER_REFERENCE_WARNING_PATTERNS[1].source}/${LETTER_REFERENCE_WARNING_PATTERNS[1].flags}`).toBe('/\\b(option|answer|choice)\\s*\\(?[a-d]\\)?(\\b|[.,:;)])/i')
    expect(`/${LETTER_REFERENCE_WARNING_PATTERNS[4].source}/${LETTER_REFERENCE_WARNING_PATTERNS[4].flags}`).toBe('/\\b(first|second|third|fourth|last|final)\\s+(option|answer|choice)/i')
  })

  it('the explanation template matches no warning pattern either', () => {
    for (const pattern of Object.values(LETTER_REFERENCE_WARNING_PATTERNS)) {
      expect(pattern.test(EXPLANATION_STANDARDS)).toBe(false)
    }
  })

  it('keeps the no-count summary rule and its pattern exactly (D381)', () => {
    expect(SUMMARY_NO_COUNT).toBe('SUMMARY OF A QUESTION SET: Never state how many questions the set has (not "Twenty questions", "20 questions" or similar), because the site shows a few questions at a time. Say what the questions cover instead.')
    expect(`/${SUMMARY_COUNT_PATTERN.source}/${SUMMARY_COUNT_PATTERN.flags}`).toBe('/\\b(?:\\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)(?:-(?:one|two|three|four|five|six|seven|eight|nine))?(?:-|(?:\\s+(?!of\\b|the\\b)[a-z][a-z-]*){0,3}\\s+)questions?\\b/i')
  })

  it('the summary pattern finds a number of questions and nothing else (D381)', () => {
    const COUNTS = [
      'Twenty applied questions on business transactions: recognition, the accounting equation and accruals.',
      '20 questions on accruals and prepayments.',
      'Ten practice questions on depreciation.',
      'Twenty-five exam-style questions on payroll.',
      'A 10-question set on petty cash.',
      'These 15 multiple-choice questions test the cash book.',
      'One hundred questions on the trial balance.',
      'TWELVE QUESTIONS ON VAT.',
      'Practise with 8 short applied questions on bank reconciliations.',
    ]
    const CLEAN = [
      'Applied questions on business transactions: recognition, the accounting equation, accruals, payroll and controls.',
      'Questions on accruals, prepayments and the matching of costs to periods.',
      'Two-step questions that test how a discount changes the cash paid.',
      'Three of the questions use a payroll scenario.',
      'Questions about one business across its first year of trading.',
      'Covers the 2026 rules for depreciation in questions on fixed assets.',
      'Practise the questions often, until every step is clear.',
      'A question set on the cash book and the bank reconciliation.',
    ]
    for (const text of COUNTS) expect([text, SUMMARY_COUNT_PATTERN.test(text)]).toEqual([text, true])
    for (const text of CLEAN) expect([text, SUMMARY_COUNT_PATTERN.test(text)]).toEqual([text, false])
  })

  it('the summary pattern stays fast on a long text (D381)', () => {
    const text = 'twenty applied practice exam '.repeat(20000)
    const started = Date.now()
    expect(SUMMARY_COUNT_PATTERN.test(text)).toBe(false)
    expect(Date.now() - started).toBeLessThan(1000)
  })

  it('lists the nine banned options in lower case', () => {
    expect(BANNED_OPTIONS).toHaveLength(9)
    for (const option of BANNED_OPTIONS) expect(option).toBe(option.toLowerCase().trim())
  })
})
