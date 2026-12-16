// QF-4c (D525): a qualification added in the admin Subjects list is a Content
// Studio level too (as an added subject already is a subject, S-1d): its own
// AI writing rules calibrate the writing, its market picks the jurisdiction,
// and a note made at its level is saved tagged with it. Social posts name it
// from the list, and its home's jobs door finds the jobs filter's value.
// Today's six levels, their briefs and their prompts are unchanged.
import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled, validateBrief, type Brief } from '@/lib/content-engine'
import { documentOutput } from '@/lib/content-engine/fixtures/outputs'
import { findBodyNames } from '@/lib/content-engine/packs/body-names'
import { JURISDICTION_PACKS } from '@/lib/content-engine/packs/jurisdictions'
import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'
import { briefFor, parseChoices } from '@/lib/content-studio/brief'
import { documentBrief, noteRowOf, parseDocumentChoices } from '@/lib/content-studio/document'
import {
  STUDIO_LEVEL_IDS, addedLevelName, addedLevelOptions, examBodyTagOf, isAddedQualification, isStudioLevel, jurisdictionOf, levelFieldsOf,
} from '@/lib/content-studio/qualification-levels'
import { buildHashtags, hashtagOf, socialQualificationName } from '@/lib/content-studio/social-tags'
import { videoBrief, parseVideoChoices } from '@/lib/content-studio/video'
import { WORDING } from '@/lib/content-studio/wording'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const QUAL = (slug: string, name: string, extra: Partial<Subject> = {}): Subject => ({
  slug, kind: 'exam-body', name, description: `${name}.`, sortOrder: 9, shown: true, hasMockExam: false, aiRules: '',
  market: 'us', fullName: '', pathway: [], colour: 'green', ...extra,
})
const US_CPA = QUAL('us-cpa', 'US CPA', { aiRules: 'CPA calibration: Core and Discipline sections.' })
const CPA_AU = QUAL('cpa-australia', 'CPA Australia', { market: 'australia-nz', sortOrder: 8, shown: false })
const UKQ = QUAL('cert-x', 'Cert X', { market: 'uk-international', sortOrder: 10 })
const LIST: Subject[] = [...BUILT_IN_SUBJECTS, US_CPA, CPA_AU, UKQ]
const REGISTRY = { prompt_id: '0123456789abcdef', prompt_version: 'v', model: 'outside-ai', quality_score: 97 }
const NOTE = {
  contentId: 'AB-ART-00042', title: 'Revenue recognition', slug: 'revenue-recognition', category: 'financial-accounting',
  categoryTitle: 'Financial Accounting', html: '<h2>Revenue</h2><p>Revenue is recognised when control passes.</p>',
  eticpaLevel: null, eticpaModule: null, home: 'accountingbody.com',
} as unknown as Parameters<typeof briefFor>[0]

describe('the levels the Studio offers (lib/content-studio/qualification-levels.ts)', () => {
  it("today's six, then every added qualification (shown or hidden) in list order, as \"<name> level\"", () => {
    expect([...STUDIO_LEVEL_IDS]).toEqual(['acca', 'cima', 'icaew', 'aat', 'eticpa-cpa', 'eticpa-atq'])
    expect(WORDING.levelOptions.map(o => o.id)).toEqual([...STUDIO_LEVEL_IDS])
    expect(addedLevelOptions(LIST)).toEqual([
      { id: 'cpa-australia', label: 'CPA Australia level' },
      { id: 'us-cpa', label: 'US CPA level' },
      { id: 'cert-x', label: 'Cert X level' },
    ])
    expect(addedLevelOptions(BUILT_IN_SUBJECTS)).toEqual([])
    expect(addedLevelName('us-cpa', LIST)).toBe('US CPA')
    expect(addedLevelName('acca', LIST)).toBe('')
    expect(addedLevelName('us-cpa', null)).toBe('')
  })

  it('a level is one of the six or an added qualification; never the engine\'s own "qualification", a subject or an unknown text', () => {
    for (const l of [...STUDIO_LEVEL_IDS, 'us-cpa', 'cpa-australia']) expect(isStudioLevel(l, LIST)).toBe(true)
    for (const l of ['qualification', 'financial-accounting', 'mock-exams', 'nope', '', 7, null]) expect(isStudioLevel(l, LIST)).toBe(false)
    expect(isStudioLevel('us-cpa', BUILT_IN_SUBJECTS)).toBe(false)
    // a built-in exam body is never "added", even with its row present
    expect(isAddedQualification('acca', LIST)).toBe(false)
    // an added row that happens to use a level's own id stays that level
    expect(isAddedQualification('eticpa-cpa', [...LIST, QUAL('eticpa-cpa', 'Odd')])).toBe(false)
  })

  it("brief fields: today's levels unchanged; an added one is the engine's 'qualification' with its own rules", () => {
    expect(levelFieldsOf('aat', LIST)).toEqual({ level: 'aat' })
    expect(levelFieldsOf('us-cpa', LIST)).toEqual({ level: 'qualification', qualificationRules: { slug: 'us-cpa', name: 'US CPA', rules: 'CPA calibration: Core and Discipline sections.' } })
    expect(levelFieldsOf('cpa-australia', LIST).qualificationRules?.rules).toBe('')
  })

  it('jurisdiction from the market; the tag a new note gets', () => {
    expect(jurisdictionOf('us-cpa', LIST, 'uk-ifrs')).toBe('us-gaap')
    expect(jurisdictionOf('cpa-australia', LIST, 'uk-ifrs')).toBe('local-gaap')
    expect(jurisdictionOf('cert-x', LIST, 'ethiopia')).toBe('uk-ifrs')
    expect(jurisdictionOf('acca', LIST, 'ethiopia')).toBe('ethiopia')
    expect(examBodyTagOf('us-cpa', LIST)).toEqual(['us-cpa'])
    expect(examBodyTagOf('acca', LIST)).toEqual([])
  })
})

describe('the engine', () => {
  it("the 'qualification' level always comes with its rules, and only then", () => {
    const base: Brief = { contentType: 'study-note', topic: 'Leases', level: 'qualification', subject: 'financial-accounting', jurisdiction: 'us-gaap', qualificationRules: { slug: 'us-cpa', name: 'US CPA', rules: '' } }
    expect(validateBrief(base).brief).not.toBeNull()
    const { qualificationRules: _drop, ...noRules } = base
    void _drop
    expect(validateBrief(noRules).brief).toBeNull()
    expect(validateBrief({ ...base, level: 'acca' }).brief).toBeNull()
    expect(validateBrief({ ...base, qualificationRules: { slug: 'US CPA', name: 'x', rules: '' } }).brief).toBeNull()
    expect(validateBrief({ ...base, qualificationRules: { slug: 'us-cpa', name: 'x', rules: '', extra: 1 } as never }).brief).toBeNull()
  })

  it('the prompt names the qualification for the writer only, uses its rules (or the general calibration) and the US pack', () => {
    const own = compilePrompt({ contentType: 'study-note', topic: 'Leases', level: 'qualification', subject: 'financial-accounting', jurisdiction: 'us-gaap', qualificationRules: { slug: 'us-cpa', name: 'US CPA', rules: 'MY OWN CALIBRATION' } })
    if (!isCompiled(own)) throw new Error('not compiled')
    expect(own.text).toContain('Qualification (internal only; never name it): US CPA\nMY OWN CALIBRATION\n')
    expect(own.text).not.toContain('PROFESSIONAL ACCOUNTANCY QUALIFICATION (GENERAL)')
    expect(own.text).toContain(JURISDICTION_PACKS['us-gaap'])
    const general = compilePrompt({ contentType: 'practice-question-set', topic: 'Leases', level: 'qualification', subject: 'financial-accounting', jurisdiction: 'local-gaap', qualificationRules: { slug: 'cpa-australia', name: 'CPA Australia', rules: ' ' }, questionCount: 10, source: { contentId: 'AB-ART-00042', title: 'Leases', slug: 'leases', html: '<h2>Leases</h2><p>A lease conveys the right to use an asset for a period of time in exchange for payment, and the lessee recognises a right-of-use asset.</p>' } })
    if (!isCompiled(general)) throw new Error(`not compiled: ${JSON.stringify(general).slice(0, 300)}`)
    expect(general.text).toContain('QUALIFICATION CALIBRATION — PROFESSIONAL ACCOUNTANCY QUALIFICATION (GENERAL)')
    expect(general.text).toContain('QUALIFICATION PROFILE — PROFESSIONAL ACCOUNTANCY QUALIFICATION')
    expect(general.text).toContain(JURISDICTION_PACKS['local-gaap'])
  })

  it('the jurisdiction packs state rules only (no figure), and AICPA and NASBA are body names; "CPA" is not', () => {
    for (const j of ['us-gaap', 'local-gaap'] as const) expect(JURISDICTION_PACKS[j]).not.toMatch(/\d/)
    expect(findBodyNames('As the AICPA says')).toEqual(['AICPA'])
    expect(findBodyNames('a US CPA candidate')).toEqual([])
  })
})

describe('the Studio briefs and the saved note', () => {
  it('questions: an added level makes a qualification brief with the US jurisdiction; a built-in level exactly as before', () => {
    const q = briefFor(NOTE, { level: 'us-cpa', questionCount: 10 }, LIST)
    if (!q.ok) throw new Error(q.message)
    expect(q.brief).toMatchObject({ level: 'qualification', jurisdiction: 'us-gaap', qualificationRules: { slug: 'us-cpa', name: 'US CPA' } })
    const a = briefFor(NOTE, { level: 'acca', questionCount: 10 }, LIST)
    const before = briefFor(NOTE, { level: 'acca', questionCount: 10 }, [])
    expect(a).toEqual(before)
    if (!a.ok) throw new Error(a.message)
    expect('qualificationRules' in a.brief).toBe(false)
    expect(a.brief.jurisdiction).toBe('uk-ifrs')
  })

  it('choices: an added level is accepted only with the list; the engine level never', () => {
    expect(parseChoices({ level: 'us-cpa', questionCount: 10 }, LIST)).toEqual({ level: 'us-cpa', questionCount: 10 })
    expect(parseChoices({ level: 'us-cpa', questionCount: 10 })).toBeNull()
    expect(parseChoices({ level: 'qualification', questionCount: 10 }, LIST)).toBeNull()
    expect(parseVideoChoices({ level: 'us-cpa', videoLength: 'short' }, LIST)).toEqual({ level: 'us-cpa', videoLength: 'short' })
    expect(parseVideoChoices({ level: 'qualification', videoLength: 'short' }, LIST)).toBeNull()
    const v = videoBrief(NOTE, { level: 'us-cpa', videoLength: 'short' }, LIST)
    expect(v.ok && v.brief.level === 'qualification' && v.brief.jurisdiction === 'us-gaap').toBe(true)
  })

  it('a note made at an added level is saved tagged with it; at a built-in level untagged as before', () => {
    const parsed = parseDocumentChoices({ contentType: 'study-note', topic: 'Leases under US GAAP', subject: 'financial-accounting', level: 'us-cpa' }, LIST)
    if (!parsed.ok) throw new Error(parsed.message)
    const made = documentBrief(parsed.choices, null, LIST)
    if (!made.ok) throw new Error(made.message)
    expect(made.brief).toMatchObject({ level: 'qualification', jurisdiction: 'us-gaap' })
    const compiled = compilePrompt(made.brief)
    if (!isCompiled(compiled)) throw new Error('not compiled')
    const row = noteRowOf(documentOutput(compiled, 'Leases under US GAAP'), compiled, REGISTRY, new Date('2026-12-16T10:00:00Z'), 'accountingbody')
    if (!row.ok) throw new Error(row.message)
    expect(row.row.exam_body).toEqual(['us-cpa'])
    const plain = documentBrief({ contentType: 'study-note', topic: 'Accruals', subject: 'economics', level: 'aat' }, null, LIST)
    if (!plain.ok) throw new Error(plain.message)
    const pc = compilePrompt(plain.brief)
    if (!isCompiled(pc)) throw new Error('not compiled')
    const prow = noteRowOf(documentOutput(pc, 'Accruals in practice'), pc, REGISTRY, new Date(), 'accountingbody')
    expect(prow.ok && prow.row.exam_body).toEqual([])
    expect(parseDocumentChoices({ contentType: 'study-note', topic: 'Leases', subject: 'financial-accounting', level: 'qualification' }, LIST).ok).toBe(false)
  })
})

describe('social posts name the qualification from the list', () => {
  it("today's four keep their name and hashtag; an added one gets a clean hashtag; none → no qualification", () => {
    for (const t of ['acca', 'ACCA', 'cima', 'icaew', 'aat']) {
      const n = socialQualificationName([t], LIST)
      expect(n).toBe(t.toUpperCase())
      expect(buildHashtags(n, '')).toBe(`#Accounting #${t.toUpperCase()} #AccountingBody`)
    }
    expect(socialQualificationName(['us-cpa'], LIST)).toBe('US CPA')
    expect(buildHashtags('US CPA', 'Tax audit', true)).toBe('#Accounting #USCPA #AccountingBody #PracticeQuestions #Taxation')
    expect(socialQualificationName(['eticpa'], LIST)).toBe('ETICPA')
    expect(socialQualificationName([], LIST)).toBe('')
    expect(socialQualificationName(null, LIST)).toBe('')
    expect(buildHashtags('', 'audit')).toBe('#Accounting #AccountingBody #Audit')
    expect(hashtagOf('A & B')).toBe('#AB')
    expect(hashtagOf('—')).toBe('')
  })
})

describe('admin screens read the list (source)', () => {
  it('Settings lists the qualifications from the list and the real Next.js version; the Studio offers the added levels', () => {
    const settings = readFileSync(String(execAdminPath('settings/page.tsx')), 'utf8')
    // LE-1 (D566): Settings reads the list with its source (and says when the built-in list stands in).
    expect(settings).toContain('const { subjects, fromTable } = await readSubjectsWithSource()')
    expect(settings).toContain('...subjects.filter(s => s.kind === "exam-body")')
    expect(settings).toContain('value: `Next.js ${nextVersion}`')
    expect(settings).not.toContain('14.2.35')
    for (const f of ['ContentStudio', 'NotesMaker', 'ExplainMaker', 'UpgradeMaker', 'VideoMaker']) {
      const src = readFileSync(`components/content-studio/${f}.tsx`, 'utf8')
      expect([f, src.includes('levelChoices(subjects).map(o =>')]).toEqual([f, true])
      expect([f, src.includes('WORDING.levelOptions.map(')]).toEqual([f, false])
    }
    const social = readFileSync(String(execAdminPath('../api/ADMIN/studio/post-social/route.ts')), 'utf8')
    expect(social).not.toContain("?? 'ACCA'")
    expect(social).toContain('socialQualificationName(article.exam_body, subjects)')
  })
})

/** An admin file's path, found (never typed): the app/* folder whose layout calls requireAdmin. */
function execAdminPath(rest: string): string {
  const layouts = execFileSync('git', ['ls-files', 'app/*/layout.tsx'], { encoding: 'utf8' }).split('\n').filter(Boolean)
    .filter(f => readFileSync(f, 'utf8').includes('requireAdmin'))
  const admin = layouts[0].replace(/^app\//, '').replace(/\/layout\.tsx$/, '')
  return rest.startsWith('../api/ADMIN/') ? `app/api/${admin}/${rest.slice('../api/ADMIN/'.length)}` : `app/${admin}/${rest}`
}
