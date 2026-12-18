import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  BADGE_COLOURS, BUILT_IN_SUBJECTS, MARKETS, SUBJECT_COLUMNS, checkNewSubject, checkSubjectEdit,
  subjectEditValues, subjectFromRow, subjectRowValues, type Subject,
} from './subjects-rules'
import { ETICPA_EXAM_BODY, examBodyChoices } from './subject-choices'
import { BADGE_COLOUR_STYLES, DEFAULT_STUDY_STYLE, studyStyle } from './study-styles'
import { SUBJECTS_WORDING as W } from './subjects-wording'

// QF-1 (D516, D518, D523): a qualification (exam-body row) carries its market,
// full name, pathway stages and badge colour, set in the admin Subjects
// screen; every admin list of exam bodies follows the list.
const ROOT = process.cwd()
const read = (...p: string[]) => readFileSync(path.join(ROOT, ...p), 'utf8')
const admin = readdirSync(path.join(ROOT, 'app')).find(d => {
  try { return read('app', d, 'layout.tsx').includes('requireAdmin') } catch { return false }
})!

const BODY = { slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'Uniform CPA Examination.', sortOrder: 5, shown: true, hasMockExam: false, aiRules: '',
  market: 'us', fullName: 'American Institute of Certified Public Accountants', pathway: ['Core: AUD', 'Core: FAR', 'Core: REG', 'Discipline: BAR, ISC or TCP'], colour: 'green' }
const US_CPA = BODY as Subject

describe('the qualification fields: rules (the screen and the server use the same)', () => {
  it('accepts a full exam body and tidies its text', () => {
    const c = checkNewSubject({ ...BODY, fullName: '  American   Institute ', pathway: [' Core: AUD ', '', '  ', 'Core:  FAR'] })
    expect(c).toEqual({ ok: true, value: { ...BODY, fullName: 'American Institute', pathway: ['Core: AUD', 'Core: FAR'] } })
  })

  it('needs a known market for an exam body', () => {
    expect(checkNewSubject({ ...BODY, market: '' })).toEqual({ ok: false, problem: 'marketNeeded' })
    expect(checkNewSubject({ ...BODY, market: 'uk' })).toEqual({ ok: false, problem: 'marketNeeded' })
    const { market: _m, ...noMarket } = BODY
    void _m
    expect(checkNewSubject(noMarket)).toEqual({ ok: false, problem: 'marketNeeded' })
    for (const m of MARKETS) expect(checkNewSubject({ ...BODY, market: m }).ok).toBe(true)
  })

  it('limits the full name, the stages and the colour', () => {
    expect(checkNewSubject({ ...BODY, fullName: 'a'.repeat(120) }).ok).toBe(true)
    expect(checkNewSubject({ ...BODY, fullName: 'a'.repeat(121) })).toEqual({ ok: false, problem: 'fullNameTooLong' })
    expect(checkNewSubject({ ...BODY, fullName: 7 })).toEqual({ ok: false, problem: 'fullNameTooLong' })
    expect(checkNewSubject({ ...BODY, pathway: Array.from({ length: 8 }, (_, i) => `S${i}`) }).ok).toBe(true)
    expect(checkNewSubject({ ...BODY, pathway: Array.from({ length: 9 }, (_, i) => `S${i}`) })).toEqual({ ok: false, problem: 'pathwayBad' })
    expect(checkNewSubject({ ...BODY, pathway: ['a'.repeat(80)] }).ok).toBe(true)
    expect(checkNewSubject({ ...BODY, pathway: ['a'.repeat(81)] })).toEqual({ ok: false, problem: 'pathwayBad' })
    expect(checkNewSubject({ ...BODY, pathway: ['a' + String.fromCharCode(31) + 'b'] })).toEqual({ ok: false, problem: 'pathwayBad' })
    expect(checkNewSubject({ ...BODY, pathway: 'Core' })).toEqual({ ok: false, problem: 'pathwayBad' })
    expect(checkNewSubject({ ...BODY, pathway: [1] })).toEqual({ ok: false, problem: 'pathwayBad' })
    expect(checkNewSubject({ ...BODY, colour: 'pink' })).toEqual({ ok: false, problem: 'colourBad' })
    for (const c of ['', ...BADGE_COLOURS]) expect(checkNewSubject({ ...BODY, colour: c }).ok).toBe(true)
  })

  it('a subject never keeps a market, full name, stages or colour', () => {
    const c = checkNewSubject({ ...BODY, slug: 'forensic-accounting', kind: 'subject', name: 'Forensic Accounting' })
    expect(c).toMatchObject({ ok: true, value: { kind: 'subject', market: '', fullName: '', pathway: [], colour: '' } })
  })

  it('an edit carries the four fields and writes them', () => {
    const e = checkSubjectEdit({ ...BODY, slug: 'acca', name: 'ACCA', market: 'uk-international' })
    expect(e.ok).toBe(true)
    if (!e.ok) return
    expect(subjectEditValues(e.value.fields)).toMatchObject({ market: 'uk-international', full_name: BODY.fullName, pathway: BODY.pathway, badge_colour: 'green' })
    expect(subjectRowValues(e.value.fields)).toMatchObject({ kind: 'exam-body', market: 'uk-international', badge_colour: 'green' })
    expect(checkSubjectEdit({ ...BODY, slug: 'acca', extra: 1 })).toEqual({ ok: false, problem: 'unexpectedField' })
  })
})

describe('the qualification fields: rows', () => {
  it('reads the four columns', () => {
    expect(SUBJECT_COLUMNS).toBe('slug, kind, name, description, sort_order, shown, has_mock_exam, ai_rules, market, full_name, pathway, badge_colour')
    const row = { slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'Uniform CPA Examination.', sort_order: 5, shown: true, has_mock_exam: false, ai_rules: '',
      market: 'us', full_name: BODY.fullName, pathway: BODY.pathway, badge_colour: 'green' }
    expect(subjectFromRow(row)).toEqual(US_CPA)
  })

  it('a row without the columns reads as empty; a row with a wrong value is left out', () => {
    const base = { slug: 'acca', kind: 'exam-body', name: 'ACCA', description: '', sort_order: 1, shown: true, has_mock_exam: false, ai_rules: '' }
    expect(subjectFromRow(base)).toMatchObject({ market: '', fullName: '', pathway: [], colour: '' })
    expect(subjectFromRow({ ...base, market: 'uk' })).toBeNull()
    expect(subjectFromRow({ ...base, badge_colour: 'pink' })).toBeNull()
    expect(subjectFromRow({ ...base, pathway: 'a' })).toBeNull()
    expect(subjectFromRow({ ...base, pathway: [1] })).toBeNull()
    expect(subjectFromRow({ ...base, full_name: 3 })).toBeNull()
  })

  it('today\'s four exam bodies carry their market, full name, three stages and today\'s colours', () => {
    const bodies = BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body')
    expect(bodies.map(b => [b.slug, b.market, b.colour, b.pathway.length])).toEqual([
      ['acca', 'uk-international', 'blue', 3], ['cima', 'uk-international', 'sky', 3], ['icaew', 'uk-international', 'red', 3], ['aat', 'uk-international', 'teal', 3]])
    for (const s of BUILT_IN_SUBJECTS.filter(x => x.kind === 'subject')) expect([s.slug, s.market, s.fullName, s.pathway, s.colour]).toEqual([s.slug, '', '', [], ''])
  })
})

describe('the exam-body buttons of the admin screens follow the list', () => {
  const FOUR = ['acca', 'cima', 'icaew', 'aat']
  it('unread list: today\'s five buttons, as before', () => {
    expect(examBodyChoices(null)).toEqual([...FOUR.map(slug => ({ slug, label: slug })), { slug: 'eticpa', label: 'eticpa' }])
  })
  it('today\'s list: the same five buttons', () => {
    expect(examBodyChoices([...BUILT_IN_SUBJECTS])).toEqual(examBodyChoices(null))
  })
  it('an added exam body comes after the four under its name; ETICPA stays last; subjects never appear', () => {
    const list = examBodyChoices([...BUILT_IN_SUBJECTS, US_CPA])
    expect(list.map(c => c.label)).toEqual(['acca', 'cima', 'icaew', 'aat', 'US CPA', 'eticpa'])
    expect(list[list.length - 1]).toEqual(ETICPA_EXAM_BODY)
  })
  it('a hidden exam body is offered only on an item that already has it', () => {
    const hidden = [...BUILT_IN_SUBJECTS.map(s => (s.slug === 'aat' ? { ...s, shown: false } : s)), { ...US_CPA, shown: false }]
    expect(examBodyChoices(hidden).map(c => c.slug)).toEqual(['acca', 'cima', 'icaew', 'eticpa'])
    expect(examBodyChoices(hidden, ['aat', 'us-cpa']).map(c => c.slug)).toEqual(['acca', 'cima', 'icaew', 'aat', 'us-cpa', 'eticpa'])
  })
  it('the article editor, the article import and the question import keep no list of their own', () => {
    for (const file of [['articles', '[articleId]', 'page.tsx'], ['articles', 'import', 'page.tsx'], ['questions', 'import', 'page.tsx']]) {
      const src = read('app', admin, ...file)
      expect([file.join('/'), src.includes("'acca', 'cima', 'icaew', 'aat', 'eticpa'")]).toEqual([file.join('/'), false])
      expect([file.join('/'), src.includes('examBodyChoices(subjects, ')]).toEqual([file.join('/'), true])
      // TP-1: the article editor reads the same answer with its topics (useSubjectsAndTopics).
      expect([file.join('/'), src.includes(`useSubjectsList('/api/${admin}/subjects')`) || src.includes(`useSubjectsAndTopics('/api/${admin}/subjects')`)]).toEqual([file.join('/'), true])
    }
  })
})

describe('the badge colours', () => {
  it('today\'s four keep exactly their colours, with or without the list', () => {
    for (const [slug, colour] of [['acca', 'blue'], ['cima', 'sky'], ['icaew', 'red'], ['aat', 'teal']] as const) {
      expect(studyStyle(slug, colour)).toEqual(studyStyle(slug))
      expect(studyStyle(slug)).not.toEqual(DEFAULT_STUDY_STYLE)
    }
  })
  it('a colour picks its style; no colour is the navy look; a subject without a row stays navy', () => {
    expect(studyStyle('us-cpa', 'green')).toEqual(BADGE_COLOUR_STYLES.green)
    expect(studyStyle('us-cpa', '')).toEqual(DEFAULT_STUDY_STYLE)
    expect(studyStyle('acca', '')).toEqual(DEFAULT_STUDY_STYLE)
    expect(studyStyle('us-cpa')).toEqual(DEFAULT_STUDY_STYLE)
    expect(studyStyle('taxation')).toEqual(DEFAULT_STUDY_STYLE)
    expect(Object.keys(BADGE_COLOUR_STYLES)).toEqual([...BADGE_COLOURS])
  })
  it('the study pages pass the row\'s colour', () => {
    expect(read('app', 'study', '[category]', 'page.tsx')).toContain("studyStyle(slug, row?.kind === 'exam-body' ? row.colour : undefined)")
    expect(read('app', 'study', 'page.tsx')).toContain('...studyStyle(b.slug, b.colour) }))')
  })
})

describe('the admin wording', () => {
  it('names every market and colour and explains every new problem', () => {
    expect(Object.keys(W.markets)).toEqual([...MARKETS])
    expect(Object.keys(W.colours)).toEqual(['', ...BADGE_COLOURS])
    expect(W.problems.marketNeeded).toBe('Choose the market the qualification belongs to.')
    expect(W.problems.pathwayBad).toBe('The pathway can have up to 8 stages, each up to 80 characters.')
    expect(W.stages(1)).toBe('1 stage')
    expect(W.stages(4)).toBe('4 stages')
  })
})
