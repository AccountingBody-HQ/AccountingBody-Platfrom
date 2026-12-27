// Release B4, part a: the two quality checks of a planned course — their prompts and the rules their answers are read by.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CHECK_MODEL, CHECK_PRICE_INPUT_USD_PER_MTOK, CHECK_PRICE_OUTPUT_USD_PER_MTOK, MAX_OUTPUT_TOKENS_CHECK, PRICE_INPUT_USD_PER_MTOK, PRICE_OUTPUT_USD_PER_MTOK, STUDIO_MODEL } from '@/lib/content-studio/config'
import { academicAnswer, academicInput, claimsAnswer, claimsInput } from './fixtures/quality-checks'
import { ACADEMIC_AREAS, ACADEMIC_RULES } from './packs/academic'
import { findBodyNames } from './packs/body-names'
import { CLAIMS_RULES } from './packs/claims'
import { PACKS_FINGERPRINT } from './packs/index'
import {
  CHECK_LIMITS, CLAIMS_VERDICTS, checkAcademicAnswer, checkClaimsAnswer, claimsCheckable, compileAcademicPrompt, compileClaimsPrompt, isCheckPrompt, marksOf,
  type CheckPrompt,
} from './quality-checks'

const json = (value: unknown) => JSON.stringify(value)
const prompt = (made: ReturnType<typeof compileClaimsPrompt>): CheckPrompt => { if (!isCheckPrompt(made)) throw new Error(made.problems.join(' ')); return made }

describe('the checking model is not the writer\'s (the owner\'s decision D1150)', () => {
  it('is another model of the same provider, with prices of its own', () => {
    expect(CHECK_MODEL).toBe('claude-opus-5-6')
    expect(CHECK_MODEL).not.toBe(STUDIO_MODEL)
    expect([CHECK_PRICE_INPUT_USD_PER_MTOK, CHECK_PRICE_OUTPUT_USD_PER_MTOK]).toEqual([4, 20])
    // The writer's prices are untouched: a check is never costed at the writer's rate, nor a lesson at the checker's.
    expect([PRICE_INPUT_USD_PER_MTOK, PRICE_OUTPUT_USD_PER_MTOK]).toEqual([3, 15])
    expect(MAX_OUTPUT_TOKENS_CHECK).toBe(16000)
  })

  it('the rules of the two checks are no part of the writer\'s packs: adding them changed no writer\'s prompt', () => {
    const index = readFileSync(join(process.cwd(), 'lib/content-engine/packs/index.ts'), 'utf8')
    expect(index).not.toMatch(/claims|academic/)
    expect(PACKS_FINGERPRINT).toBe('c83e79f912981db1')
  })

  it('neither rule text names a professional body', () => {
    expect(findBodyNames(CLAIMS_RULES)).toEqual([])
    expect(findBodyNames(ACADEMIC_RULES)).toEqual([])
  })
})

describe('the claims check: its prompt', () => {
  it('holds the rules, the lesson by section with its marks, and ONLY the passages the lesson cites', () => {
    const p = prompt(compileClaimsPrompt(claimsInput()))
    expect(p.text.startsWith('ROLE\nYOU ARE THE CLAIMS CHECKER FOR ACCOUNTINGBODY.')).toBe(true)
    expect(p.text).toContain('Lesson l3: Inventory days')
    expect(p.text).toContain('SECTION teaching — The teaching\nInventory days measure how long stock is held before it is sold [s1].')
    expect(p.text).toContain('[s1] Working capital measures — An invented publisher, read on 2026-11-30\nPASSAGE:\nInventory days show the average time stock is held before sale.')
    expect(p.text).toContain('[s2] Cash and stock — Publisher not recorded, read on 2026-11-30')
    expect(p.text).not.toContain('NEVER GIVEN TO THE CHECK')
    expect(p.text).toContain('The section ids of this lesson: teaching, worked-example, summary. The sources of this lesson: s1, s2.')
    expect(p.text).toContain(`At most ${CHECK_LIMITS.statements} statements; a statement at most ${CHECK_LIMITS.statementChars} characters`)
    expect(p.text.trimEnd().endsWith('}')).toBe(true)
    for (const v of CLAIMS_VERDICTS) expect(p.text).toContain(`"${v}"`)
  })

  it('says only what its sources can bear: judged against the passages, never from elsewhere, and never a rewrite', () => {
    expect(CLAIMS_RULES).toContain('Judge a statement ONLY against the passages given here.')
    expect(CLAIMS_RULES).toContain('You never rewrite the lesson')
    expect(CLAIMS_RULES).toContain('the invented facts of the running case')
    expect(CLAIMS_RULES).toContain('Copy each statement\'s words EXACTLY as they stand in the lesson')
  })

  it('its id is tied to the lesson\'s text, its sources and the rules: a lesson written again is another check', () => {
    const a = prompt(compileClaimsPrompt(claimsInput()))
    expect(a.promptId).toMatch(/^[0-9a-f]{16}$/)
    expect(a.promptVersion).toMatch(/^claims@1\.0\.0\/rules@[0-9a-f]{16}$/)
    expect(prompt(compileClaimsPrompt(claimsInput())).promptId).toBe(a.promptId)
    const changed = claimsInput(); changed.sections[2].text += ' One more sentence.'
    expect(prompt(compileClaimsPrompt(changed)).promptId).not.toBe(a.promptId)
    const passage = claimsInput(); passage.sources[1].passage += ' More.'
    expect(prompt(compileClaimsPrompt(passage)).promptId).not.toBe(a.promptId)
    // A source the lesson does not cite is no part of the check.
    const uncited = claimsInput(); uncited.sources[2].passage = 'Changed.'
    expect(prompt(compileClaimsPrompt(uncited)).promptId).toBe(a.promptId)
  })

  it('a lesson that cites nothing is not sent to be checked: there is nothing to check it against', () => {
    const none = claimsInput(); for (const s of none.sections) s.text = s.text.replace(/ \[s[0-9]\]/g, '')
    expect(marksOf(none.sections)).toEqual([])
    expect(claimsCheckable(none)).toBe(false)
    expect(claimsCheckable(claimsInput())).toBe(true)
    expect(compileClaimsPrompt(none)).toEqual({ problems: ['The lesson cites no source, so there is nothing to check it against.'] })
    expect(marksOf(claimsInput().sections)).toEqual(['s1', 's2'])
  })

  it('refuses a lesson it cannot check, and says why', () => {
    const bad = (change: (i: ReturnType<typeof claimsInput>) => void) => { const i = claimsInput(); change(i); const made = compileClaimsPrompt(i); return isCheckPrompt(made) ? [] : made.problems }
    expect(bad(i => { i.lessonKey = 'lesson 3' })).toEqual(['The lesson has no key of the form l1, l2, ….'])
    expect(bad(i => { i.title = ' ' })).toEqual(['The lesson has no title.'])
    expect(bad(i => { i.sections = [] })[0]).toBe('A lesson is checked in 1 to 12 sections.')
    expect(bad(i => { i.sections[1].id = 'teaching' })).toEqual(['Two sections of the lesson have the same id.'])
    expect(bad(i => { i.sections[0].text = 'x'.repeat(CHECK_LIMITS.lessonChars + 1) })).toContain(`The lesson's text is longer than ${CHECK_LIMITS.lessonChars} characters.`)
    expect(bad(i => { i.sources[0].passage = '' })[0]).toContain('Every source needs an id of the form s1, s2, …, a title and a kept passage')
    expect(bad(i => { i.sources[0].passage = 'x'.repeat(4001) })[0]).toContain('at most 4000 characters')
    expect(bad(i => { i.sources[1].id = 's1' })).toEqual(['Two sources have the same id.'])
    expect(bad(i => { i.sources = i.sources.slice(0, 1) })).toEqual(['The lesson cites [s2], and no such source was given.'])
  })
})

describe('the claims check: its answer is read by rule', () => {
  const check = (change?: (a: ReturnType<typeof claimsAnswer>) => void, input = claimsInput()) => { const a = claimsAnswer(); change?.(a); return checkClaimsAnswer(json(a), input) }
  const problemsOf = (change: (a: ReturnType<typeof claimsAnswer>) => void) => check(change).problems

  it('a good answer is taken whole, with its counts by verdict', () => {
    const r = check()
    expect(r.ok).toBe(true)
    expect(r.problems).toEqual([])
    expect(r.result?.statements).toHaveLength(5)
    expect(r.result?.counts).toEqual({ supported: 3, 'not-supported': 0, 'no-source': 1, 'calculation-right': 1, 'calculation-wrong': 0 })
    expect(r.result?.statements[0]).toEqual({ section: 'teaching', statement: 'Inventory days measure how long stock is held before it is sold', verdict: 'supported', sources: ['s1'], note: '' })
  })

  it('reads an answer wrapped in a code fence or in words around it', () => {
    expect(checkClaimsAnswer('```json\n' + json(claimsAnswer()) + '\n```', claimsInput()).ok).toBe(true)
    expect(checkClaimsAnswer('Here it is: ' + json(claimsAnswer()) + ' Done.', claimsInput()).ok).toBe(true)
  })

  it('a statement must stand in the lesson, word for word, in the section it names (marks, curly quotes and spacing aside)', () => {
    expect(problemsOf(a => { a.statements[0].statement = 'Inventory days measure how long stock is held before it is bought' })).toEqual(['Statement 1: its statement does not stand in that section of the lesson, word for word.'])
    expect(problemsOf(a => { a.statements[0].section = 'summary' })).toEqual(['Statement 1: its statement does not stand in that section of the lesson, word for word.'])
    expect(problemsOf(a => { a.statements[0].section = 'practice' })).toEqual(['Statement 1: names a section the lesson does not have ("practice").'])
    // A statement that runs across a mark is found: the mark is no part of the words.
    expect(check(a => { a.statements[0].statement = 'it is sold. The measure divides inventory' }).ok).toBe(true)
    expect(check(a => { a.statements[0].statement = '  Inventory   days measure how long stock is held ' }).ok).toBe(true)
    const curly = claimsInput(); curly.sections[2].text = 'A trader\u2019s \u201cslow\u201d stock costs cash.'
    expect(check(a => { a.statements[4].statement = 'A trader\'s "slow" stock costs cash.' }, curly).ok).toBe(true)
  })

  it('a verdict that rests on a source names one the lesson cites; the others name none', () => {
    expect(problemsOf(a => { a.statements[0].sources = [] })).toEqual(['Statement 1: a "supported" statement names the source it was judged against.'])
    expect(problemsOf(a => { a.statements[0].sources = ['s3'] })).toEqual(['Statement 1: names a source the lesson does not cite ("s3").'])
    expect(problemsOf(a => { a.statements[0].sources = ['s1', 's1'] })).toEqual(['Statement 1: names a source twice.'])
    expect(problemsOf(a => { a.statements[4].sources = ['s1'] })).toEqual(['Statement 5: a "no-source" statement names no source.'])
    expect(problemsOf(a => { a.statements[3].sources = ['s1'] })).toEqual(['Statement 4: a "calculation-right" statement names no source.'])
    expect(problemsOf(a => { a.statements[0].verdict = 'true' })).toEqual([`Statement 1: its verdict must be one of ${CLAIMS_VERDICTS.join(', ')}.`])
  })

  it('what was found instead is said: a statement that is not supported, or a calculation that is wrong, carries its note', () => {
    expect(problemsOf(a => { a.statements[2].verdict = 'not-supported' })).toEqual(['Statement 3: a "not-supported" statement says in its note what was found instead.'])
    expect(check(a => { a.statements[2].verdict = 'not-supported'; a.statements[2].note = 'The passage speaks of stock that sells slowly, not of a trader.' }).result?.counts['not-supported']).toBe(1)
    expect(problemsOf(a => { a.statements[3].verdict = 'calculation-wrong' })).toEqual(['Statement 4: a "calculation-wrong" statement says in its note what was found instead.'])
    expect(problemsOf(a => { a.statements[0].note = 'x'.repeat(401) })).toEqual(['Statement 1: its note is longer than 400 characters.'])
  })

  it('the shape is held: one list, known fields, nothing twice, nothing empty, not too many', () => {
    expect(checkClaimsAnswer('not json', claimsInput())).toEqual({ ok: false, problems: ['The answer is not a JSON object.'], result: null })
    expect(checkClaimsAnswer('{"claims":[]}', claimsInput()).problems).toEqual(['The answer has an unexpected field "claims".', 'The answer has no list "statements".'])
    expect(checkClaimsAnswer('{"statements":[]}', claimsInput()).problems).toEqual(['The list of statements is empty: a lesson states facts.'])
    expect(problemsOf(a => { a.statements.push({ ...a.statements[0] }) })).toEqual(['Statement 6: is listed twice.'])
    expect(problemsOf(a => { (a.statements[0] as Record<string, unknown>).rewrite = 'A better sentence.' })).toEqual(['Statement 1: has an unexpected field "rewrite".'])
    expect(problemsOf(a => { delete (a.statements[0] as Record<string, unknown>).note })).toEqual(['Statement 1: is missing its "note" field.', 'Statement 1: "note" must be text (it may be empty).'])
    expect(problemsOf(a => { a.statements[0].statement = ' ' })).toEqual(['Statement 1: has no statement.'])
    expect(problemsOf(a => { a.statements[0].statement = 'x'.repeat(401) })).toEqual(['Statement 1: its statement is longer than 400 characters.'])
    expect(problemsOf(a => { (a.statements as unknown[])[1] = 'a sentence' })).toEqual(['Statement 2: must be an object.'])
    const many = { statements: Array.from({ length: 201 }, () => claimsAnswer().statements[4]) }
    expect(checkClaimsAnswer(json(many), claimsInput()).problems[0]).toBe('The answer lists 201 statements; the most is 200.')
  })

  it('a refused answer gives no result at all: nothing half-read is ever kept', () => {
    const r = check(a => { a.statements[0].sources = [] })
    expect([r.ok, r.result]).toEqual([false, null])
  })
})

describe('the academic review', () => {
  const made = (): CheckPrompt => { const p = compileAcademicPrompt(academicInput()); if (!isCheckPrompt(p)) throw new Error(p.problems.join(' ')); return p }
  const check = (change?: (a: ReturnType<typeof academicAnswer>) => void) => { const a = academicAnswer(); change?.(a); return checkAcademicAnswer(json(a), academicInput()) }

  it('its prompt holds the rubric\'s ten areas and the course: its outcomes, its lessons in order with their summaries, its items', () => {
    const p = made()
    expect(ACADEMIC_AREAS).toEqual(['overview', 'outcomes', 'assessment', 'materials', 'activities', 'accessibility', 'depth', 'worked-examples', 'originality', 'practical-use'])
    for (const area of ACADEMIC_AREAS) expect(ACADEMIC_RULES).toContain(`- "${area}":`)
    expect(p.text.startsWith('ROLE\nYOU ARE THE ACADEMIC REVIEWER FOR ACCOUNTINGBODY.')).toBe(true)
    expect(p.text).toContain('Title: Working capital for a small trader')
    expect(p.text).toContain('o2: Explain what a change in each ratio means for cash.')
    expect(p.text.indexOf('l1: Cash and profit are not the same')).toBeLessThan(p.text.indexOf('l2: Inventory days'))
    expect(p.text).toContain('a2 (exercise): Work out the ratios for Harbour Tiles — proves o1, o2')
    expect(p.promptVersion).toMatch(/^academic@1\.0\.0\/rules@[0-9a-f]{16}$/)
    const changed = academicInput(); changed.lessons[1].summary += ' More.'
    expect((compileAcademicPrompt(changed) as CheckPrompt).promptId).not.toBe(p.promptId)
    const none = academicInput(); none.items = []
    expect((compileAcademicPrompt(none) as CheckPrompt).text).toContain('ASSESSMENT ITEMS\nNone is made yet.')
  })

  it('refuses a course it cannot review, and says why', () => {
    const bad = (change: (i: ReturnType<typeof academicInput>) => void) => { const i = academicInput(); change(i); const p = compileAcademicPrompt(i); return isCheckPrompt(p) ? [] : p.problems }
    expect(bad(i => { i.courseTitle = '' })).toEqual(['The course has no title.'])
    expect(bad(i => { i.audience = ' ' })).toEqual(['The course does not say who it is for.'])
    expect(bad(i => { i.outcomes = [] })[0]).toContain('A course is reviewed with 1 to 12 outcomes')
    expect(bad(i => { i.lessons = [] })[0]).toContain('A course is reviewed with 1 to 60 written lessons')
    expect(bad(i => { i.lessons[1].key = 'l1' })[0]).toContain('each with its own key')
    expect(bad(i => { i.lessons[0].summary = 'x'.repeat(1501) })[0]).toContain('at most 1500 characters')
    expect(bad(i => { i.items[0].key = 'q1' })[0]).toContain('at most 12 assessment items')
  })

  it('a good answer is taken whole, in the rubric\'s order, with its lowest score', () => {
    const r = check(a => { a.areas.reverse() })
    expect(r.ok).toBe(true)
    expect(r.result?.areas.map(a => a.area)).toEqual([...ACADEMIC_AREAS])
    expect(r.result?.lowest).toBe(3)
    expect(r.result?.areas[2]).toEqual({ area: 'assessment', score: 3, findings: [{ where: 'o2', problem: 'Only one item tests this outcome, and it is the longest.', suggestion: 'Add two quiz questions on what a change in a ratio means.' }] })
    expect(r.result?.overall).toContain('The second outcome needs more testing before sign-off.')
  })

  it('every area once, a whole score from 1 to 5, and a low score says why', () => {
    expect(check(a => { a.areas.pop() }).problems).toEqual(['The area "practical-use" is not reported.'])
    expect(check(a => { a.areas[1].area = 'overview' }).problems).toEqual(['Area 2: the area "overview" is reported twice.', 'The area "outcomes" is not reported.'])
    expect(check(a => { a.areas[0].area = 'style' }).problems[0]).toContain('Area 1: its area must be one of overview, outcomes')
    expect(check(a => { a.areas[0].score = 4.5 }).problems).toEqual(['Area 1 (overview): its score must be a whole number from 1 to 5.'])
    expect(check(a => { a.areas[0].score = 6 }).problems).toEqual(['Area 1 (overview): its score must be a whole number from 1 to 5.'])
    expect(check(a => { a.areas[0].score = 2 }).problems).toEqual(['Area 1 (overview): a score of 2 needs a finding that says why.'])
    expect(check(a => { a.areas[0].score = 4 }).ok).toBe(true)
  })

  it('a finding names a place of THIS course and says a problem and a suggestion; at most five an area', () => {
    expect(check(a => { a.areas[2].findings[0].where = 'l9' }).problems).toEqual(['Area 3 (assessment), finding 1: "where" names a place this course does not have ("l9").'])
    for (const where of ['course', 'l2', 'a1', 'o1']) expect(check(a => { a.areas[2].findings[0].where = where }).ok).toBe(true)
    expect(check(a => { a.areas[2].findings[0].suggestion = '' }).problems).toEqual(['Area 3 (assessment), finding 1: needs "where", "problem" and "suggestion".'])
    expect(check(a => { a.areas[2].findings[0].problem = 'x'.repeat(401) }).problems).toEqual(['Area 3 (assessment), finding 1: a sentence is longer than 400 characters.'])
    expect(check(a => { a.areas[2].findings = Array.from({ length: 6 }, () => ({ where: 'course', problem: 'P.', suggestion: 'S.' })) }).problems).toEqual(['Area 3 (assessment): has 6 findings; the most is 5.'])
    expect(check(a => { (a.areas[2].findings[0] as Record<string, unknown>).rewrite = 'x' }).problems).toEqual(['Area 3 (assessment), finding 1: has an unexpected field "rewrite".'])
  })

  it('the shape is held, and a refused answer gives no result', () => {
    expect(checkAcademicAnswer('no', academicInput())).toEqual({ ok: false, problems: ['The answer is not a JSON object.'], result: null })
    expect(checkAcademicAnswer('{"overall":"x"}', academicInput()).problems).toEqual(['The answer has no list "areas".'])
    expect(check(a => { a.overall = ' ' }).problems).toEqual(['The answer has no "overall" sentences.'])
    expect(check(a => { a.overall = 'x'.repeat(1201) }).problems).toEqual(['"overall" is longer than 1200 characters.'])
    expect(check(a => { (a as Record<string, unknown>).rewrite = 'x' }).problems).toEqual(['The answer has an unexpected field "rewrite".'])
    expect(check(a => { a.areas[0].score = 0 }).result).toBeNull()
  })
})
