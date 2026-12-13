// S-1d (D442, D450): the Content Studio follows the admin Subjects list.
// Day one (today's list, every AI rules box empty) changes no brief, no prompt
// and no prompt id; a subject added in the list is offered after today's ten,
// written with its own rules (or the general rules) and filed under itself; a
// filled box on a built-in subject replaces its built-in rules.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled, subjectContext, validateBrief, type Brief, type CompiledPrompt } from '@/lib/content-engine'
import { SUBJECT_RULES_LIMITS } from '@/lib/content-engine/brief'
import { documentOutput, scriptOutput } from '@/lib/content-engine/fixtures/outputs'
import { BUILT_IN_SUBJECTS, SUBJECT_LIMITS, type Subject } from '@/lib/subjects-rules'
import { subjectChoices, whereLine } from '@/components/content-studio/notes-view'
import { briefFor } from './brief'
import { DOCUMENT_TYPES, NOTE_SUBJECTS, documentBrief, noteRowOf, parseDocumentChoices, type DocumentChoices } from './document'
import { explainerBrief } from './explainer'
import { ETICPA_ROW, NOTE_ROW, TAX_ROW, noteOf } from './fixtures/notes'
import { blueprintFor } from '@/lib/content-engine'
import { addedNoteSubjects, isAddedSubject, subjectRulesOf } from './subject-rules'
import { upgradeBrief } from './upgrade'
import { SERIES_NAMES, productionPrompt, seriesOf, videoBrief } from './video'
import { SUBJECT_OPTIONS } from './wording'

const TODAY: Subject[] = [...BUILT_IN_SUBJECTS]

function added(slug: string, name: string, extra: Partial<Subject> = {}): Subject {
  return { slug, kind: 'subject', name, description: 'An added subject.', sortOrder: 20, shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [], colour: '', ...extra }
}

const FORENSIC = added('forensic-accounting', 'Forensic Accounting', { sortOrder: 13 })
const PUBLIC_SECTOR = added('public-sector-accounting', 'Public Sector Accounting', { sortOrder: 12, aiRules: 'IPSAS 1 to IPSAS 48 are the framework.' })
const HIDDEN = added('hidden-subject', 'Hidden Subject', { shown: false })
const BODY = { ...added('cipfa', 'CIPFA'), kind: 'exam-body' as const }
const ETHICS = added('ethics-professional-standards', 'Ethics and Professional Standards')
const LIST: Subject[] = [...TODAY, FORENSIC, PUBLIC_SECTOR, HIDDEN, BODY, ETHICS]

function compiled(brief: Brief): CompiledPrompt {
  const c = compilePrompt(brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}

function noteBrief(choices: Record<string, unknown>, list: readonly Subject[]): Brief {
  const parsed = parseDocumentChoices(choices, list)
  if (!parsed.ok) throw new Error(parsed.message)
  const made = documentBrief(parsed.choices, null, list)
  if (!made.ok) throw new Error(made.message)
  return made.brief
}

function choicesFor(type: string, subject: string): Record<string, unknown> {
  const preset = blueprintFor(type as DocumentChoices['contentType']).preset
  const s = preset?.subject ?? subject
  return { contentType: type, topic: 'Accruals at the year end', subject: s, level: 'acca', ...(s === 'taxation' || type === 'tax-guide' ? { validAsAt: '2026-12-01' } : {}) }
}

const NOTES = [NOTE_ROW, TAX_ROW, ETICPA_ROW].map(r => noteOf(r))
const ODD_NOTES = [
  { ...noteOf(NOTE_ROW), category: 'cryptocurrency', categoryTitle: 'Cryptocurrency' },
  { ...noteOf(NOTE_ROW), category: 'acca', categoryTitle: 'ACCA' },
  { ...noteOf(NOTE_ROW), category: 'tools-templates', categoryTitle: 'Tools & Templates' },
]
const QUESTION = { questionText: 'Which entry records an accrued expense?', options: ['Dr expense, Cr accruals', 'Dr accruals, Cr expense', 'Dr cash, Cr expense', 'Dr expense, Cr cash'], correctIndex: 0, explanation: 'An accrual is an expense owed.' }

describe('day one: today\'s list changes nothing (S-1d)', () => {
  it('every note type and subject makes the same brief, prompt and id with today\'s list as with none', () => {
    let n = 0
    for (const type of DOCUMENT_TYPES) {
      for (const s of SUBJECT_OPTIONS) {
        const choices = choicesFor(type, s.id)
        const without = noteBrief(choices, [])
        const withList = noteBrief(choices, TODAY)
        expect(withList).toEqual(without)
        expect('subjectRules' in withList).toBe(false)
        expect(compiled(withList).promptId).toBe(compiled(without).promptId)
        expect(compiled(withList).text).toBe(compiled(without).text)
        // exactly the built-in rules block, as before S-1d (no subject line)
        expect(compiled(withList).text).toContain(`SUBJECT STANDARDS:\n${subjectContext(withList.subject === 'general' ? 'general' : (blueprintFor(withList.contentType).preset?.subject ?? withList.subject))}\n\n`)
        expect(compiled(withList).text).not.toContain('\nSubject: ')
        n++
      }
    }
    expect(n).toBe(DOCUMENT_TYPES.length * 10)
  })

  it('questions, explainers, scripts and upgrades from any note are unchanged too', () => {
    for (const note of [...NOTES, ...ODD_NOTES]) {
      const validAsAt = '2026-12-01'
      const pairs: [unknown, unknown][] = [
        [briefFor(note, { level: 'acca', questionCount: 20, validAsAt }), briefFor(note, { level: 'acca', questionCount: 20, validAsAt }, TODAY)],
        [explainerBrief(note, QUESTION, 'beginner', { level: 'acca', validAsAt }), explainerBrief(note, QUESTION, 'beginner', { level: 'acca', validAsAt }, TODAY)],
        [videoBrief(note, { level: 'acca', videoLength: 'standard', validAsAt }), videoBrief(note, { level: 'acca', videoLength: 'standard', validAsAt }, TODAY)],
        [upgradeBrief(note, { level: 'acca', validAsAt }), upgradeBrief(note, { level: 'acca', validAsAt }, TODAY)],
      ]
      for (const [without, withList] of pairs) {
        expect(withList).toEqual(without)
        expect(JSON.stringify(withList)).not.toContain('subjectRules')
      }
    }
  })

  it('the Subject list is today\'s ten, in today\'s order, until the list arrives or when it cannot be read', () => {
    expect(subjectChoices(null)).toEqual([...SUBJECT_OPTIONS])
    expect(subjectChoices(TODAY)).toEqual([...SUBJECT_OPTIONS])
    expect(subjectChoices(null).map(s => s.label)).toEqual([
      'Financial Accounting', 'Management Accounting', 'Financial Management', 'Audit and Assurance', 'Taxation',
      'Business Management', 'Economics', 'Financial Market', 'Ethics and Professional Standards', 'Business Law and Regulation',
    ])
  })

  it('the thumbnail labels of today\'s subjects are unchanged', () => {
    for (const [slug, name] of Object.entries(SERIES_NAMES)) expect([slug, seriesOf(slug, LIST)]).toEqual([slug, name])
  })
})

describe('a subject added in the Subjects list (S-1d)', () => {
  it('is offered after today\'s ten in list order when shown; hidden, exam-body, Mock Exams and engine-key rows are not', () => {
    expect(addedNoteSubjects(LIST)).toEqual([
      { id: 'public-sector-accounting', label: 'Public Sector Accounting' },
      { id: 'forensic-accounting', label: 'Forensic Accounting' },
    ])
    expect(subjectChoices(LIST)).toEqual([...SUBJECT_OPTIONS, ...addedNoteSubjects(LIST)])
    // (an added row with an engine key, e.g. ethics, stays today's own choice, not a second one)
    for (const slug of ['hidden-subject', 'cipfa', 'mock-exams', 'unknown-subject']) {
      expect([slug, parseDocumentChoices(choicesFor('study-note', slug), LIST).ok]).toEqual([slug, false])
    }
    expect(isAddedSubject('hidden-subject', LIST)).toBe(true)
    expect(isAddedSubject('ethics-professional-standards', LIST)).toBe(false)
    expect(isAddedSubject('taxation', LIST)).toBe(false)
  })

  it('is written as the general subject, named, with the general rules when its box is empty', () => {
    const brief = noteBrief(choicesFor('study-note', 'forensic-accounting'), LIST)
    expect(brief.subject).toBe('general')
    expect(brief.subjectRules).toEqual({ slug: 'forensic-accounting', name: 'Forensic Accounting', rules: '' })
    const text = compiled(brief).text
    expect(text).toContain(`SUBJECT STANDARDS:\nSubject: Forensic Accounting\n${subjectContext('general')}`)
  })

  it('is written with its own rules when its box is filled, and its notes are filed under it', () => {
    const brief = noteBrief(choicesFor('study-note', 'public-sector-accounting'), LIST)
    const c = compiled(brief)
    expect(c.text).toContain('SUBJECT STANDARDS:\nSubject: Public Sector Accounting\nIPSAS 1 to IPSAS 48 are the framework.')
    expect(c.text).not.toContain(subjectContext('general'))
    const made = noteRowOf(documentOutput(c), c, { prompt_id: c.promptId, prompt_version: c.promptVersion, model: 'm', quality_score: 90 }, new Date('2026-12-09T10:00:00Z'), 'accountingbody')
    if (!made.ok) throw new Error(made.message)
    expect([made.row.category, made.row.category_title]).toEqual(['public-sector-accounting', 'Public Sector Accounting'])
    expect(whereLine({ type: 'study-note', subject: 'public-sector-accounting' }, LIST)).toBe('Study › Public Sector Accounting · both sites')
  })

  it('a rules edit changes the prompt id (an older copied prompt is refused, as today)', () => {
    const before = compiled(noteBrief(choicesFor('study-note', 'forensic-accounting'), LIST)).promptId
    const edited = LIST.map(s => s.slug === 'forensic-accounting' ? { ...s, aiRules: 'ISA 240 and fraud indicators.' } : s)
    expect(compiled(noteBrief(choicesFor('study-note', 'forensic-accounting'), edited)).promptId).not.toBe(before)
  })

  it('questions, explainers, scripts and upgrades from its notes carry its rules; the thumbnail shows its name', () => {
    const note = { ...noteOf(NOTE_ROW), category: 'public-sector-accounting', categoryTitle: 'Public Sector Accounting' }
    const rules = { slug: 'public-sector-accounting', name: 'Public Sector Accounting', rules: 'IPSAS 1 to IPSAS 48 are the framework.' }
    const made = [
      briefFor(note, { level: 'acca', questionCount: 20 }, LIST),
      explainerBrief(note, QUESTION, 'beginner', { level: 'acca' }, LIST),
      videoBrief(note, { level: 'acca', videoLength: 'standard' }, LIST),
      upgradeBrief(note, { level: 'acca' }, LIST),
    ]
    for (const m of made) {
      if (!m.ok) throw new Error(m.message)
      expect([m.brief.subject, m.brief.subjectRules]).toEqual(['general', rules])
      expect(compiled(m.brief).text).toContain('Subject: Public Sector Accounting\nIPSAS 1 to IPSAS 48 are the framework.')
    }
    expect(seriesOf('public-sector-accounting', LIST)).toBe('Public Sector Accounting')
    expect(seriesOf('hidden-subject', LIST)).toBe('Hidden Subject')
    expect(seriesOf('cipfa', LIST)).toBe('')
    expect(seriesOf('forensic-accounting')).toBe('')
    const video = made[2]
    if (!video.ok) throw new Error('no brief')
    const c = compiled(video.brief)
    const prompt = productionPrompt(scriptOutput(c), note, 'af_heart', 'standard', LIST)
    expect(JSON.parse(prompt.split('=====BEGIN script.json=====\n')[1].split('\n=====END script.json=====')[0]).series).toBe('Public Sector Accounting')
  })
})

describe('a built-in subject with its AI rules box filled (S-1d)', () => {
  const TAX_RULES = 'UK tax only: name the Finance Act year.'
  const FILLED = LIST.map(s => s.slug === 'taxation' ? { ...s, aiRules: `  ${TAX_RULES}  ` } : s)

  it('replaces its built-in rules and changes its prompt id; its notes stay under Taxation', () => {
    const brief = noteBrief(choicesFor('study-note', 'taxation'), FILLED)
    expect(brief.subject).toBe('taxation')
    expect(brief.subjectRules).toEqual({ slug: 'taxation', name: 'Tax', rules: TAX_RULES })
    const c = compiled(brief)
    expect(c.text).toContain(`SUBJECT STANDARDS:\nSubject: Tax\n${TAX_RULES}`)
    expect(c.text).not.toContain(subjectContext('taxation'))
    expect(c.promptId).not.toBe(compiled(noteBrief(choicesFor('study-note', 'taxation'), TODAY)).promptId)
    const made = noteRowOf(documentOutput(c), c, { prompt_id: c.promptId, prompt_version: c.promptVersion, model: 'm', quality_score: 90 }, new Date('2026-12-09T10:00:00Z'), 'accountingbody')
    if (!made.ok) throw new Error(made.message)
    expect([made.row.category, made.row.category_title]).toEqual(['taxation', NOTE_SUBJECTS.find(s => s.key === 'taxation')?.title])
  })

  it('applies to notes in that category only; other subjects and ethics keep their rules', () => {
    expect(subjectRulesOf('taxation', FILLED)?.rules).toBe(TAX_RULES)
    expect(subjectRulesOf('financial-accounting', FILLED)).toBeUndefined()
    expect(noteBrief(choicesFor('study-note', 'ethics-professional-standards'), FILLED)).toEqual(noteBrief(choicesFor('study-note', 'ethics-professional-standards'), []))
    const tax = briefFor(noteOf(TAX_ROW), { level: 'acca', questionCount: 20, validAsAt: '2026-12-01' }, FILLED)
    if (!tax.ok) throw new Error(tax.message)
    expect(tax.brief.subjectRules?.rules).toBe(TAX_RULES)
  })
})

describe('the brief check of subjectRules (engine)', () => {
  const base = noteBrief(choicesFor('study-note', 'forensic-accounting'), LIST)

  it('uses the Subjects list\'s own limits', () => {
    expect(SUBJECT_RULES_LIMITS).toEqual({ slug: SUBJECT_LIMITS.slug, name: SUBJECT_LIMITS.name, rules: SUBJECT_LIMITS.aiRules })
  })

  it('refuses any other shape', () => {
    const bad: unknown[] = [
      { slug: 'forensic-accounting', name: 'Forensic Accounting' },
      { slug: 'forensic-accounting', name: 'Forensic Accounting', rules: '', extra: 1 },
      { slug: 'Forensic Accounting', name: 'Forensic Accounting', rules: '' },
      { slug: 'forensic-accounting', name: '  ', rules: '' },
      { slug: 'forensic-accounting', name: 'x'.repeat(61), rules: '' },
      { slug: 'forensic-accounting', name: 'Forensic Accounting', rules: 'x'.repeat(20001) },
      { slug: 'forensic-accounting', name: 'Forensic Accounting', rules: 7 },
      'forensic-accounting',
    ]
    for (const subjectRules of bad) {
      expect(validateBrief({ ...base, subjectRules }).brief).toBeNull()
    }
    expect(validateBrief({ ...base, subjectRules: { slug: 'a'.repeat(60), name: 'x'.repeat(60), rules: 'x'.repeat(20000) } }).brief).not.toBeNull()
  })
})

describe('the notes screen reads the list (S-1d)', () => {
  it('fetches it through the admin Subjects route the Content Studio page names', () => {
    const maker = readFileSync(path.join(process.cwd(), 'components/content-studio/NotesMaker.tsx'), 'utf8')
    expect(maker).toContain('const subjects = useSubjectsList(subjectsUrl)')
    expect(maker).toContain('{subjectChoices(subjects).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}')
    expect(maker).not.toContain('WORDING.subjectOptions.map')
    const admin = readdirSync(path.join(process.cwd(), 'app'), { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => path.join(process.cwd(), 'app', d.name, 'content-studio', 'page.tsx'))
      .filter(f => { try { readFileSync(f); return true } catch { return false } })
    expect(admin).toHaveLength(1)
    const page = readFileSync(admin[0], 'utf8')
    const folder = path.basename(path.dirname(path.dirname(admin[0])))
    expect(page).toContain(`subjectsUrl="/api/${folder}/subjects"`)
  })
})
