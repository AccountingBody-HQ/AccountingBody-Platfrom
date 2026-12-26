import { describe, expect, it } from 'vitest'
import { compilePrompt, isCompiled } from '@/lib/content-engine'
import { PLAN_LIMITS, choicesOfPlan, designBriefOf, isCourseSlug, isPlanSubject, keptSourcesOf, parsePlanChoices, planBriefOf, slugOfTitle, type PlanChoices, type PlanSource } from './plan'
import { PLANNER_WORDING as W } from './wording'

const BODY = {
  title: '  Financial   modelling ',
  description: 'Build, test and present a three-statement model.',
  audience: 'Finance analysts and newly qualified accountants who must build a forecast.',
  aim: 'Take a learner from a blank spreadsheet to a tested three-statement model of one business.',
  size: 'long',
  level: 'acca',
  subject: 'financial-management',
  difficulty: 'intermediate',
}
const CHOICES = (parsePlanChoices(BODY) as { ok: true; choices: PlanChoices }).choices
const SOURCE: PlanSource = { title: 'A modelling code', publisher: 'A professional institute', readOn: '2026-12-25', passage: 'Good practice asks that inputs stand apart from calculations, and that every model is reviewed by someone who did not build it.' }

describe('the planner brief: what a course is asked for', () => {
  it('takes a complete body, with spaces folded', () => {
    expect(parsePlanChoices(BODY)).toEqual({ ok: true, choices: { ...BODY, title: 'Financial modelling' } })
    expect(parsePlanChoices({ ...BODY, description: undefined })).toMatchObject({ ok: true, choices: { description: '' } })
    expect(parsePlanChoices({ ...BODY, subject: 'general', level: 'eticpa-atq', size: 'short', difficulty: 'beginner' }).ok).toBe(true)
  })

  it.each<[string, Record<string, unknown>, string]>([
    ['a title of two characters', { title: 'FM' }, W.titleNeeded],
    ['a title of 121 characters', { title: 'a'.repeat(121) }, W.titleNeeded],
    ['an audience of nine characters', { audience: 'Analysts.' }, W.audienceNeeded],
    ['an audience of 601 characters', { audience: 'a'.repeat(601) }, W.audienceNeeded],
    ['an aim of nine characters', { aim: 'Build it.' }, W.aimNeeded],
    ['a description of 601 characters', { description: 'a'.repeat(601) }, W.descriptionTooLong],
    ['a size that is not one', { size: 'huge' }, W.somethingWrong],
    ['a difficulty that is not one', { difficulty: 'expert' }, W.somethingWrong],
    ['a level that is not one', { level: 'phd' }, W.somethingWrong],
    ['a subject that is not one', { subject: 'astrology' }, W.somethingWrong],
    ['a title that is not text', { title: 7 }, W.somethingWrong],
  ])('refuses %s with the sentence that says what to mend', (_name, change, message) => {
    expect(parsePlanChoices({ ...BODY, ...change })).toEqual({ ok: false, message })
  })

  it('takes the limits themselves', () => {
    expect(parsePlanChoices({ ...BODY, title: 'abc', audience: 'a'.repeat(10), aim: 'a'.repeat(600), description: 'a'.repeat(600) }).ok).toBe(true)
    expect(parsePlanChoices({ ...BODY, title: 'a'.repeat(120) }).ok).toBe(true)
  })

  it('never throws on a body that is not one', () => {
    for (const odd of [null, undefined, 3, 'x', [], [BODY]]) expect(parsePlanChoices(odd)).toEqual({ ok: false, message: W.somethingWrong })
  })

  it('offers the study subjects and "general", and nothing made up', () => {
    expect(['financial-management', 'taxation', 'general'].map(s => isPlanSubject(s, []))).toEqual([true, true, true])
    expect(['', 'General', 'astrology', null, 7].map(s => isPlanSubject(s, []))).toEqual([false, false, false, false, false])
  })

  it('keeps six words of the choices as the plan, and reads them back with the course\'s own title', () => {
    const brief = planBriefOf(CHOICES)
    expect(Object.keys(brief)).toEqual(['audience', 'aim', 'size', 'level', 'subject', 'difficulty'])
    expect(choicesOfPlan({ title: 'Financial modelling', description: BODY.description }, brief)).toEqual(CHOICES)
    expect(choicesOfPlan({ title: 'Financial modelling', description: null }, brief)).toEqual({ ...CHOICES, description: '' })
    expect(choicesOfPlan({ title: 'Financial modelling' }, { ...brief, size: 'huge' })).toBeNull()
    expect(choicesOfPlan({ title: 'Financial modelling' }, [])).toBeNull()
    expect(choicesOfPlan({ title: 'Financial modelling' }, null)).toBeNull()
  })
})

describe('a course address made from its title', () => {
  it.each<[string, string]>([
    ['Financial Modelling', 'financial-modelling'],
    ['  A & B: C!! ', 'a-b-c'],
    ['Caf\u00e9 accounts 101', 'cafe-accounts-101'],
    ['IFRS 16 \u2014 leases', 'ifrs-16-leases'],
    ['!!', ''],
    ['ab', ''],
    ['\u12e8\u1270\u121d\u1205\u122d\u1275', ''],
  ])('reads "%s" as "%s"', (title, slug) => {
    expect(slugOfTitle(title)).toBe(slug)
  })

  it('cuts a long title to the limit and never ends on a hyphen', () => {
    const slug = slugOfTitle(`${'word '.repeat(15)}tail and more words`)
    expect(slug.length).toBeLessThanOrEqual(PLAN_LIMITS.slug.max)
    expect(isCourseSlug(slug)).toBe(true)
  })

  it('knows an address', () => {
    expect(['abc', 'financial-modelling', 'ifrs-16', 'a'.repeat(80)].map(isCourseSlug)).toEqual([true, true, true, true])
    expect(['ab', 'Abc', 'a--b', '-abc', 'abc-', 'a b', 'a/b', 'a'.repeat(81), '', null, 3].map(isCourseSlug)).toEqual(Array(11).fill(false))
  })
})

describe('the engine brief of a course design', () => {
  it('holds the plan\'s words and compiles to a design prompt', () => {
    const made = designBriefOf(CHOICES, [])
    expect(made.ok).toBe(true)
    if (!made.ok) return
    expect(made.brief).toMatchObject({ contentType: 'course-design', topic: 'Financial modelling', level: 'acca', subject: 'financial-management', jurisdiction: 'uk-ifrs', difficulty: 'intermediate', courseSize: 'long', courseBrief: { audience: CHOICES.audience, aim: CHOICES.aim } })
    expect('sources' in made.brief).toBe(false)
    const compiled = compilePrompt(made.brief)
    expect(isCompiled(compiled)).toBe(true)
    if (!isCompiled(compiled)) return
    expect(compiled.text).toContain(`Who the course is for (the words of the person who asked for it; plan for exactly this learner): ${CHOICES.audience}`)
    expect(compiled.text).toContain('24 to 48 lessons')
    expect(compiled.text).not.toContain('THE RESEARCH PACK')
  })

  it('carries the research pack when sources are kept, numbered in order', () => {
    const made = designBriefOf(CHOICES, [SOURCE, { ...SOURCE, title: 'Second', publisher: null }])
    expect(made.ok && made.brief.sources?.map(s => `${s.id} ${s.title} ${s.publisher}`)).toEqual(['s1 A modelling code A professional institute', 's2 Second Publisher not recorded'])
    const compiled = made.ok ? compilePrompt(made.brief) : null
    expect(compiled && isCompiled(compiled) && compiled.text.includes('THE RESEARCH PACK')).toBe(true)
  })

  it('leaves out a source with no note, and keeps at most twelve', () => {
    expect(keptSourcesOf([{ ...SOURCE, passage: null }, { ...SOURCE, passage: '  ' }, SOURCE]).map(s => s.id)).toEqual(['s1'])
    expect(keptSourcesOf(Array.from({ length: 15 }, () => SOURCE))).toHaveLength(12)
    expect(PLAN_LIMITS.sources).toBe(12)
  })

  it('a course on Ethiopian levels is planned for Ethiopia, and "general" is a subject of its own', () => {
    const et = designBriefOf({ ...CHOICES, level: 'eticpa-atq', subject: 'general' }, [])
    expect(et.ok && [et.brief.jurisdiction, et.brief.subject]).toEqual(['ethiopia', 'general'])
  })

  it('refuses a subject that is neither known nor added', () => {
    expect(designBriefOf({ ...CHOICES, subject: 'astrology' }, [])).toEqual({ ok: false, message: W.somethingWrong })
  })
})

describe('the planner\'s sentences', () => {
  it('each ends as a sentence and names no table, code or internal word', () => {
    // The server's sentences stand before the screen's labels (from "menuLabel" on).
    const keys = Object.keys(W)
    const server = keys.slice(0, keys.indexOf('menuLabel'))
    expect(server.length).toBeGreaterThan(15)
    for (const key of server) {
      const value = (W as Record<string, unknown>)[key]
      expect(typeof value === 'function' ? (value as (...a: string[]) => string)('x', 'y') : value).toMatch(/[.]$/)
    }
    const all: string[] = []
    const gather = (value: unknown): void => {
      if (typeof value === 'string') all.push(value)
      else if (typeof value === 'object' && value !== null) Object.values(value).forEach(gather)
    }
    gather(W)
    expect(all.length).toBeGreaterThan(100)
    for (const sentence of all) expect(sentence).not.toMatch(/[_{}<>]|database|table|constraint|null|undefined|JSON|rpc|\bid\b/i)
  })

  it('a refusal that changed nothing says so', () => {
    for (const key of ['somethingWrong', 'addressTaken', 'refused', 'holdsLessons', 'tooManySources', 'aiFailed', 'stepUnreadable'] as const) {
      expect(W[key]).toMatch(/Nothing was (saved|changed|deleted|added)\./)
    }
  })
})
