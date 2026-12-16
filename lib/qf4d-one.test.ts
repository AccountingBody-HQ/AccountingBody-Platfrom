// QF-4d (L727): the admin Subjects form shows the "AI writing rules" box for a qualification added in the list and
// the save keeps what is pasted there, so the Content Studio writes at that qualification's level with it (QF-4c,
// D554). The four built-in qualifications keep none, as before (the Studio's built-in levels use their own rules).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_SUBJECTS, SUBJECT_LIMITS, checkNewSubject, checkSubjectEdit, hasOwnWritingRules,
  subjectFromRow, subjectEditValues, subjectRowValues, type Subject,
} from './subjects-rules'
import { SUBJECTS_WORDING as W } from './subjects-wording'
import { levelFieldsOf } from './content-studio/qualification-levels'

const RULES = 'WHO THE READER IS\r\nA candidate for a US licensing exam.\r\n\r\nSTANDARDS\r\nUS GAAP only.   '
const RULES_SAVED = 'WHO THE READER IS\nA candidate for a US licensing exam.\n\nSTANDARDS\nUS GAAP only.'
const US_CPA = {
  slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'US Certified Public Accountant — three Core sections and one Discipline section.',
  sortOrder: 5, shown: false, hasMockExam: false, aiRules: RULES, market: 'us', fullName: 'Certified Public Accountant',
  pathway: ['Core: AUD, FAR and REG', 'Discipline: BAR, ISC or TCP'], colour: 'green',
}
const BUILT_IN_BODIES = BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body').map(s => s.slug)

describe('QF-4d: which rows keep AI writing rules of their own', () => {
  it('every subject; an added qualification; never ACCA, CIMA, ICAEW, AAT or the engine word', () => {
    expect(BUILT_IN_BODIES).toEqual(['acca', 'cima', 'icaew', 'aat'])
    for (const slug of ['financial-accounting', 'forensic-accounting', 'acca', '']) expect(hasOwnWritingRules('subject', slug)).toBe(true)
    for (const slug of ['us-cpa', 'cipfa', 'cpa-canada', '']) expect(hasOwnWritingRules('exam-body', slug)).toBe(true)
    for (const slug of [...BUILT_IN_BODIES, 'qualification']) expect(hasOwnWritingRules('exam-body', slug)).toBe(false)
  })
})

describe('QF-4d: the save keeps an added qualification\'s rules', () => {
  it('adding US CPA keeps its rules (line endings made plain, ends trimmed) and the row the database gets holds them', () => {
    const c = checkNewSubject(US_CPA)
    expect(c.ok).toBe(true)
    if (!c.ok) return
    expect(c.value.aiRules).toBe(RULES_SAVED)
    expect(c.value.hasMockExam).toBe(false)
    expect(subjectRowValues(c.value).ai_rules).toBe(RULES_SAVED)
  })

  it('editing US CPA keeps the new rules; emptying the box empties them', () => {
    const e = checkSubjectEdit({ ...US_CPA, aiRules: 'New rules.' })
    expect(e).toMatchObject({ ok: true, value: { slug: 'us-cpa', fields: { aiRules: 'New rules.' } } })
    if (e.ok) expect(subjectEditValues(e.value.fields).ai_rules).toBe('New rules.')
    expect(checkSubjectEdit({ ...US_CPA, aiRules: '   ' })).toMatchObject({ ok: true, value: { fields: { aiRules: '' } } })
  })

  it('rules up to the limit fit; one character over is refused', () => {
    const full = 'r'.repeat(SUBJECT_LIMITS.aiRules)
    expect(checkNewSubject({ ...US_CPA, aiRules: full })).toMatchObject({ ok: true, value: { aiRules: full } })
    expect(checkNewSubject({ ...US_CPA, aiRules: 'r'.repeat(SUBJECT_LIMITS.aiRules + 1) })).toEqual({ ok: false, problem: 'aiRulesTooLong' })
  })

  it('a built-in qualification still keeps none, whatever is sent', () => {
    for (const slug of BUILT_IN_BODIES) {
      const e = checkSubjectEdit({ ...US_CPA, slug, name: slug.toUpperCase(), market: 'uk-international', aiRules: 'Should not stay.' })
      expect(e).toMatchObject({ ok: true, value: { slug, fields: { aiRules: '' } } })
    }
  })
})

describe('QF-4d: saved rules reach the Content Studio (QF-4c)', () => {
  it('form → check → database row → list → the Studio brief holds the same rules', () => {
    const c = checkNewSubject(US_CPA)
    if (!c.ok) throw new Error('check')
    const row = { slug: c.value.slug, ...subjectRowValues(c.value) }
    const back = subjectFromRow(row) as Subject
    expect(back.aiRules).toBe(RULES_SAVED)
    expect(levelFieldsOf('us-cpa', [...BUILT_IN_SUBJECTS, back])).toEqual({
      level: 'qualification', qualificationRules: { slug: 'us-cpa', name: 'US CPA', rules: RULES_SAVED },
    })
  })
})

describe('QF-4d: the admin form', () => {
  const src = readFileSync(path.join(process.cwd(), 'components/subjects/SubjectsAdmin.tsx'), 'utf8')
  it('shows the box when the row keeps rules of its own, with the qualification help for a qualification', () => {
    expect(src).toContain('{hasOwnWritingRules(form.kind, form.slug.trim()) && (')
    expect(src).toContain('{examBody ? W.aiRulesQualificationHelp : W.aiRulesHelp}')
    const box = src.indexOf('htmlFor="subject-rules"')
    expect(src.lastIndexOf('{hasOwnWritingRules(form.kind, form.slug.trim()) && (', box)).toBeGreaterThan(src.lastIndexOf('{!examBody && (', box))
    expect(W.aiRulesLabel).toBe('AI writing rules (optional)')
    expect(W.aiRulesQualificationHelp).toBe("The standards the Content Studio follows when it writes notes and questions at this qualification's level. Leave it empty for the general professional rules.")
  })
  it('the form sends the rules for a qualification too', () => {
    expect(src).toMatch(/aiRules: f\.aiRules/)
  })
})
