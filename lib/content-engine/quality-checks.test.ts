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
  CHECK_LIMITS, CLAIMS_VERDICTS, checkAcademicAnswer, checkClaimsAnswer, claimsCheckable, compileAcademicPrompt, compileClaimsPrompt, isCheckPrompt, marksOf, sentencesOf,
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
    expect([PRICE_INPUT_USD_PER_MTOK, PRICE_OUTPUT_USD_PER_MTOK]).toEqual([2, 10])
    // The checking model's own thinking counts toward this limit (the provider's rule for its current models): room for it and for the answer.
    expect(MAX_OUTPUT_TOKENS_CHECK).toBe(32000)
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
    expect(p.text).toContain('SECTION — The teaching\nt1: Inventory days measure how long stock is held before it is sold [s1].\nt2: The measure divides')
    expect(p.text).toContain('SECTION — Summary\nt7: Most traders review their stock every month.')
    expect(p.text).toContain('[s1] Working capital measures — An invented publisher, read on 2026-11-30\nPASSAGE:\nInventory days show the average time stock is held before sale.')
    expect(p.text).toContain('[s2] Cash and stock — Publisher not recorded, read on 2026-11-30')
    expect(p.text).not.toContain('NEVER GIVEN TO THE CHECK')
    expect(p.text).toContain('The sentences of this lesson: t1 to t7. The sources of this lesson: s1, s2.')
    expect(p.text).toContain(`At most ${CHECK_LIMITS.statements} entries; a note at most ${CHECK_LIMITS.noteChars} characters.`)
    expect(p.text.trimEnd().endsWith('The verdict is one of: supported, not-supported, no-source, calculation-right, calculation-wrong.')).toBe(true)
    for (const v of CLAIMS_VERDICTS) expect(p.text).toContain(`"${v}"`)
  })

  it('says only what its sources can bear: judged against the passages, never from elsewhere, and never a rewrite', () => {
    expect(CLAIMS_RULES).toContain('Judge a sentence ONLY against the passages given here.')
    expect(CLAIMS_RULES).toContain('You never rewrite the lesson')
    expect(CLAIMS_RULES).toContain('the invented facts of the running case')
    expect(CLAIMS_RULES).toContain('never return any of its words: every sentence of THE LESSON carries a number (t1, t2, …), and you answer by that number.')
  })

  it('its id is tied to the lesson\'s text, its sources and the rules: a lesson written again is another check', () => {
    const a = prompt(compileClaimsPrompt(claimsInput()))
    expect(a.promptId).toMatch(/^[0-9a-f]{16}$/)
    expect(a.promptVersion).toMatch(/^claims@2\.0\.0\/rules@[0-9a-f]{16}$/)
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
    expect(bad(i => { i.sections[0].text = 'A fact [s1]. ' + 'It is so. '.repeat(CHECK_LIMITS.sentences); i.sources = i.sources.slice(0, 1) })).toEqual([`The lesson has more than ${CHECK_LIMITS.sentences} sentences.`])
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
    // The words shown to a reader are the lesson's own, looked up by the number; the answer holds none.
    expect(r.result?.statements[0]).toEqual({ at: 't1', section: 'teaching', text: 'Inventory days measure how long stock is held before it is sold [s1].', cites: ['s1'], verdict: 'supported', sources: ['s1'], note: '' })
    expect(r.result?.missed).toEqual([])
  })

  it('reads an answer wrapped in a code fence or in words around it', () => {
    expect(checkClaimsAnswer('```json\n' + json(claimsAnswer()) + '\n```', claimsInput()).ok).toBe(true)
    expect(checkClaimsAnswer('Here it is: ' + json(claimsAnswer()) + ' Done.', claimsInput()).ok).toBe(true)
  })

  it('names sentences by their number: one the lesson does not have is refused, and the result stands in the lesson\'s order', () => {
    for (const at of ['t8', 't0', 't01', 'T1', '1', 'teaching', '']) expect(problemsOf(a => { a.statements[0].at = at })).toEqual([`Entry 1: names a sentence the lesson does not have ("${at}").`])
    expect(check(a => { a.statements.reverse() }).result?.statements.map(s => s.at)).toEqual(['t1', 't2', 't3', 't6', 't7'])
    expect(check(a => { a.statements[0].at = ' t1 ' }).ok).toBe(true)
  })

  it('says which sentences that cite a source the answer does not speak of', () => {
    expect(check(a => { a.statements.splice(1, 2) }).result?.missed).toEqual(['t2', 't3'])
  })

  it('a verdict that rests on a source names one the lesson cites; the others name none', () => {
    expect(problemsOf(a => { a.statements[0].sources = [] })).toEqual(['Entry 1: a "supported" sentence names the source it was judged against.'])
    expect(problemsOf(a => { a.statements[0].sources = ['s3'] })).toEqual(['Entry 1: names a source the lesson does not cite ("s3").'])
    expect(problemsOf(a => { a.statements[0].sources = ['s1', 's1'] })).toEqual(['Entry 1: names a source twice.'])
    expect(problemsOf(a => { a.statements[4].sources = ['s1'] })).toEqual(['Entry 5: a "no-source" sentence names no source.'])
    expect(problemsOf(a => { a.statements[3].sources = ['s1'] })).toEqual(['Entry 4: a "calculation-right" sentence names no source.'])
    expect(problemsOf(a => { a.statements[0].verdict = 'true' })).toEqual([`Entry 1: its verdict must be one of ${CLAIMS_VERDICTS.join(', ')}.`])
  })

  it('what was found instead is said: a statement that is not supported, or a calculation that is wrong, carries its note', () => {
    expect(problemsOf(a => { a.statements[2].verdict = 'not-supported' })).toEqual(['Entry 3: a "not-supported" sentence says in its note what was found instead.'])
    expect(check(a => { a.statements[2].verdict = 'not-supported'; a.statements[2].note = 'The passage speaks of stock that sells slowly, not of a trader.' }).result?.counts['not-supported']).toBe(1)
    expect(problemsOf(a => { a.statements[3].verdict = 'calculation-wrong' })).toEqual(['Entry 4: a "calculation-wrong" sentence says in its note what was found instead.'])
    expect(problemsOf(a => { a.statements[0].note = 'x'.repeat(401) })).toEqual(['Entry 1: its note is longer than 400 characters.'])
  })

  it('the shape is held: one list, known fields, nothing twice, nothing empty, not too many', () => {
    expect(checkClaimsAnswer('not json', claimsInput())).toEqual({ ok: false, problems: ['The answer is not a JSON object.'], result: null })
    expect(checkClaimsAnswer('{"claims":[]}', claimsInput()).problems).toEqual(['The answer has an unexpected field "claims".', 'The answer has no list "statements".'])
    expect(checkClaimsAnswer('{"statements":[]}', claimsInput()).problems).toEqual(['The list of statements is empty: a lesson states facts.'])
    expect(problemsOf(a => { a.statements.push({ ...a.statements[0] }) })).toEqual(['Entry 6: is listed twice.'])
    expect(problemsOf(a => { (a.statements[0] as Record<string, unknown>).rewrite = 'A better sentence.' })).toEqual(['Entry 1: has an unexpected field "rewrite".'])
    expect(problemsOf(a => { delete (a.statements[0] as Record<string, unknown>).note })).toEqual(['Entry 1: is missing its "note" field.', 'Entry 1: "note" must be text (it may be empty).'])
    expect(problemsOf(a => { (a.statements as unknown[])[1] = 'a sentence' })).toEqual(['Entry 2: must be an object.'])
    const many = { statements: Array.from({ length: 251 }, () => claimsAnswer().statements[4]) }
    expect(checkClaimsAnswer(json(many), claimsInput()).problems[0]).toBe('The answer lists 251 sentences; the most is 250.')
  })

  it('a refused answer gives no result at all: nothing half-read is ever kept', () => {
    const r = check(a => { a.statements[0].sources = [] })
    expect([r.ok, r.result]).toEqual([false, null])
  })
})

// FINDINGS NZZZZZZZK, D1161: the platform numbers the sentences, so no words are copied and no fragment can be reported.
describe('the lesson\'s sentences, numbered by the platform', () => {
  const of = (text: string) => sentencesOf([{ id: 'teaching', title: 'T', text }]).map(s => s.text)

  it('numbers them through the sections in order, each with its section and the sources it cites', () => {
    const all = sentencesOf(claimsInput().sections)
    expect(all.map(s => [s.at, s.section, s.cites.join()])).toEqual([['t1', 'teaching', 's1'], ['t2', 'teaching', 's1'], ['t3', 'teaching', 's2'], ['t4', 'teaching', ''], ['t5', 'worked-example', ''], ['t6', 'worked-example', ''], ['t7', 'summary', '']])
    expect(all[5].text).toBe('Its inventory days are 41,370 ÷ 251,650 × 365 = 60 days.')
  })

  it('a mark stays with its sentence, before the stop or after it, alone or in a run', () => {
    expect(of('Stock is counted [s1]. Cash is not [s2], [s3].')).toEqual(['Stock is counted [s1].', 'Cash is not [s2], [s3].'])
    expect(of('Stock is counted. [s1] Cash is not. [s2] [s3] Then it is valued.')).toEqual(['Stock is counted. [s1]', 'Cash is not. [s2] [s3]', 'Then it is valued.'])
  })

  it('ends a sentence after a closing quote or bracket, and starts one at a quote, a bracket or a figure', () => {
    expect(of('The rule is "count at cost." Stock is an asset.')).toEqual(['The rule is "count at cost."', 'Stock is an asset.'])
    expect(of('(See the standard.) Stock is an asset. 12 per cent is lost. \u201cCost\u201d is a price. (Tax is not.)')).toEqual(['(See the standard.)', 'Stock is an asset.', '12 per cent is lost.', '\u201cCost\u201d is a price.', '(Tax is not.)'])
    expect(of('Is it an asset? Yes! It is. Is the firm a Ltd? It is not.')).toEqual(['Is it an asset?', 'Yes!', 'It is.', 'Is the firm a Ltd?', 'It is not.'])
  })

  it('never cuts at a short form, an initial, a decimal point or a line\'s own number: a sentence that turns a mistake round stays whole', () => {
    for (const whole of [
      'It is not true that in the U.S. Stock is always valued at cost.', 'Some costs, e.g. VAT, are left out.', 'It cites i.e. The Act.', 'See para. 12 of the rule.', 'The rate is approx. 12 per cent.',
      'Add 1.5 Percent.', '2. Cash is counted last.', '- 2. Cash is counted last.', '(3. Cash is counted last)', 'It is a common mistake to think: Stock is always an asset.', 'Harbour Tiles Ltd. Holds stock.', 'Rent, rates, etc. Are left out.',
    ]) expect(of(whole)).toEqual([whole])
  })

  it('a line of the lesson is never joined to the next, and an empty line is no sentence', () => {
    expect(of('Two rules\n\n- Stock is counted at cost.\r\nSales 4,870\n  Total: 60  ')).toEqual(['Two rules', '- Stock is counted at cost.', 'Sales 4,870', 'Total: 60'])
  })

  it('loses no word of the lesson, whatever its text', () => {
    const text = claimsInput().sections.map(s => s.text).join('\n') + '\nIn the U.K. "It is so." [s1] No. 4 applies... Then? (Yes.) [s2]'
    expect(of(text).join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' '))
  })
})

describe('the claims check: the verdicts', () => {
  const answer = (...statements: { at: string; verdict: string; sources?: string[]; note?: string }[]) => checkClaimsAnswer(json({ statements: statements.map(s => ({ sources: [], note: '', ...s })) }), claimsInput())

  it('"no-source" on a sentence that carries a mark is read as "not-supported": a citation that leads nowhere is never the milder word', () => {
    const r = answer({ at: 't3', verdict: 'no-source' }, { at: 't7', verdict: 'no-source' })
    expect(r.result?.statements.map(s => [s.at, s.verdict, s.sources, s.note])).toEqual([['t3', 'not-supported', ['s2'], 'The sentence cites a source, and the check found no passage that states it.'], ['t7', 'no-source', [], '']])
    expect(r.result?.counts).toMatchObject({ 'not-supported': 1, 'no-source': 1 })
    expect(answer({ at: 't3', verdict: 'no-source', note: 'The passage speaks of cash.' }).result?.statements[0].note).toBe('The passage speaks of cash.')
  })

  it('a sentence may be judged twice: once for its fact and once for its calculation, never twice for one', () => {
    expect(answer({ at: 't2', verdict: 'supported', sources: ['s1'] }, { at: 't2', verdict: 'calculation-wrong', note: 'It gives 61.' }).result?.counts).toMatchObject({ supported: 1, 'calculation-wrong': 1 })
    expect(answer({ at: 't6', verdict: 'calculation-right' }, { at: 't6', verdict: 'calculation-wrong', note: 'It gives 61.' }).problems).toEqual(['Entry 2: is listed twice.'])
    expect(answer({ at: 't7', verdict: 'no-source' }, { at: 't7', verdict: 'supported', sources: ['s1'] }).problems).toEqual(['Entry 2: is listed twice.'])
  })

  it('a sentence without a mark that a passage contradicts is "not-supported", with that source and its note', () => {
    expect(answer({ at: 't7', verdict: 'not-supported', sources: ['s2'], note: 'The passage says weekly.' }).ok).toBe(true)
    expect(answer({ at: 't7', verdict: 'not-supported', sources: ['s2'] }).problems).toEqual(['Entry 1: a "not-supported" sentence says in its note what was found instead.'])
  })

  it('the rules give ONE order in which a fact is judged, and say how a calculation beside a fact is listed', () => {
    expect(CLAIMS_RULES).toContain('THE VERDICT ON A FACT — TAKE THE FIRST OF THESE THAT IS TRUE:')
    const order = ['says the OPPOSITE', 'states two facts or more', 'a source the sentence cites states it: "supported"', 'ANOTHER source given here states it: "supported"', 'carries a mark and no passage states it: "not-supported"', 'carries no mark and no passage states it: "no-source"'].map(part => CLAIMS_RULES.indexOf(part))
    expect(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]))).toBe(true)
    expect(CLAIMS_RULES).toContain('it is listed a second time, for the calculation, only when the calculation is wrong.')
    expect(CLAIMS_RULES).toContain('A result rounded as the lesson rounds it is right.')
    expect(prompt(compileClaimsPrompt(claimsInput())).text).toContain('{ "at": "t4", "verdict": "no-source", "sources": [], "note": "" }')
  })

  it('every limit in the two rule texts is the limit the check holds: one place', () => {
    expect(CLAIMS_RULES).toContain(`If more than ${CHECK_LIMITS.statements} sentences are to be listed, list the ${CHECK_LIMITS.statements} a reader would most rely on`)
    expect(CLAIMS_RULES).toContain(`one plain sentence of at most ${CHECK_LIMITS.noteChars} characters`)
    expect(ACADEMIC_RULES).toContain(`At most ${CHECK_LIMITS.areaFindings} findings for an area.`)
    expect(ACADEMIC_RULES).toContain(`a list of one to ${CHECK_LIMITS.findingPlaces} places`)
    expect(ACADEMIC_RULES).toContain('A score of 5 has no finding. A score of 4 or less has at least one finding that says why.')
    for (const file of ['claims', 'academic']) expect(readFileSync(join(process.cwd(), `lib/content-engine/packs/${file}.ts`), 'utf8')).toContain("import { CHECK_LIMITS as L } from '../check-limits'")
    expect(readFileSync(join(process.cwd(), 'lib/content-studio/config.ts'), 'utf8')).toContain('never judged by the platform\'s own writer')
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
    expect(p.text.indexOf('LESSON l1 — Cash and profit are not the same')).toBeLessThan(p.text.indexOf('LESSON l2 — Inventory days'))
    // FINDINGS NZZZZZZZJ (4): the review is shown what it must judge — each lesson's own text and each item's questions.
    expect(p.text).toContain('LESSON l2 — Inventory days\nInventory days measure how long stock is held. Practice: work out the inventory days of a trader')
    expect(p.text).toContain('ITEM a1 (quiz) — The three ratios — proves o1\nQ1. Which figure is divided by the cost of sales to find inventory days?')
    expect(p.text).toContain('ITEM a2 (exercise) — Work out the ratios for Harbour Tiles — proves o1, o2\nIts questions are not made yet.')
    expect(p.text).toContain('The places of this course: course, o1, o2, l1, l2, a1, a2.')
    expect(ACADEMIC_RULES).toContain('You are given every lesson\'s own text and every assessment item\'s questions with their answers: judge from them, not from the titles.')
    expect(p.promptVersion).toMatch(/^academic@1\.2\.0\/rules@[0-9a-f]{16}$/)
    const changed = academicInput(); changed.lessons[1].text += ' More.'
    expect((compileAcademicPrompt(changed) as CheckPrompt).promptId).not.toBe(p.promptId)
    const none = academicInput(); none.items = []
    expect((compileAcademicPrompt(none) as CheckPrompt).text).toContain('ASSESSMENT ITEMS\nNone is made yet.')
  })

  it('refuses a course it cannot review, and says why', () => {
    const bad = (change: (i: ReturnType<typeof academicInput>) => void) => { const i = academicInput(); change(i); const p = compileAcademicPrompt(i); return isCheckPrompt(p) ? [] : p.problems }
    expect(bad(i => { i.courseTitle = '' })).toEqual(['The course needs a title of at most 300 characters.'])
    expect(bad(i => { i.courseTitle = 'x'.repeat(301) })).toEqual(['The course needs a title of at most 300 characters.'])
    expect(bad(i => { i.audience = ' ' })).toEqual(['The course needs a line of at most 2000 characters that says who it is for.'])
    expect(bad(i => { i.audience = 'x'.repeat(2001) })).toHaveLength(1)
    expect(bad(i => { i.outcomes[0].text = 'x'.repeat(2001) })[0]).toContain('A course is reviewed with 1 to 12 outcomes')
    expect(bad(i => { i.lessons[0].title = 'x'.repeat(301) })[0]).toContain('written lessons')
    expect(bad(i => { i.items[0].title = 'x'.repeat(301) })[0]).toContain('assessment items')
    expect(bad(i => { i.outcomes = [] })[0]).toContain('A course is reviewed with 1 to 12 outcomes')
    expect(bad(i => { i.lessons = [] })[0]).toContain('A course is reviewed with 1 to 60 written lessons')
    expect(bad(i => { i.lessons[1].key = 'l1' })[0]).toContain('each with its own key')
    expect(bad(i => { i.lessons[0].text = 'x'.repeat(60001) })[0]).toContain('its text of at most 60000 characters')
    expect(bad(i => { i.lessons = Array.from({ length: 16 }, (_, n) => ({ key: `l${n + 1}`, title: 'T', text: 'x'.repeat(60000) })) })).toEqual(['The lessons\' text together is longer than 900000 characters.'])
    expect(bad(i => { i.items[0].outcomes = ['o9'] })).toEqual(['Item a1 proves an outcome this course does not have ("o9").'])
    expect(bad(i => { i.items[0].questions = Array.from({ length: 21 }, () => 'Q?') })[0]).toContain('at most 20 questions of at most 6000 characters')
    expect(bad(i => { i.items[0].questions = [' '] })[0]).toContain('at most 20 questions')
    expect(bad(i => { i.items[0].key = 'q1' })[0]).toContain('at most 12 assessment items')
  })

  it('a good answer is taken whole, in the rubric\'s order, with its lowest score', () => {
    const r = check(a => { a.areas.reverse() })
    expect(r.ok).toBe(true)
    expect(r.result?.areas.map(a => a.area)).toEqual([...ACADEMIC_AREAS])
    expect(r.result?.lowest).toBe(3)
    expect(r.result?.areas[2]).toEqual({ area: 'assessment', score: 3, findings: [{ where: ['o2'], problem: 'Only one item tests this outcome, and it is the longest.', suggestion: 'Add two quiz questions on what a change in a ratio means.' }] })
    expect(r.result?.overall).toContain('The second outcome needs more testing before sign-off.')
  })

  it('every area once, a whole score from 1 to 5, and a low score says why', () => {
    expect(check(a => { a.areas.pop() }).problems).toEqual(['The area "practical-use" is not reported.'])
    expect(check(a => { a.areas[1].area = 'overview' }).problems).toEqual(['Area 2: the area "overview" is reported twice.', 'The area "outcomes" is not reported.'])
    expect(check(a => { a.areas[0].area = 'style' }).problems[0]).toContain('Area 1: its area must be one of overview, outcomes')
    expect(check(a => { a.areas[0].score = 4.5 }).problems).toEqual(['Area 1 (overview): its score must be a whole number from 1 to 5.'])
    expect(check(a => { a.areas[0].score = 6 }).problems).toEqual(['Area 1 (overview): its score must be a whole number from 1 to 5.'])
    expect(check(a => { a.areas[0].score = 2 }).problems).toEqual(['Area 1 (overview): a score of 2 needs a finding that says why.'])
    // FINDINGS NZZZZZZZJ (4): 5 means nothing to change; anything less says why.
    expect(check(a => { a.areas[0].score = 4 }).problems).toEqual(['Area 1 (overview): a score of 4 needs a finding that says why.'])
    expect(check(a => { a.areas[2].score = 5 }).problems).toEqual(['Area 3 (assessment): a score of 5 means nothing to change, so it has no finding.'])
  })

  it('a course with no assessment item yet cannot score 5 for its assessment, and the rules say the same', () => {
    const none = academicInput(); none.items = []
    const a = academicAnswer(); a.areas[2] = { area: 'assessment', score: 5, findings: [] }
    expect(checkAcademicAnswer(json(a), none).problems).toEqual(['Area 3 (assessment): a course with no assessment item yet cannot score 5 here.'])
    expect(checkAcademicAnswer(json(a), academicInput()).ok).toBe(true)
    expect(ACADEMIC_RULES).toContain('If no assessment item is made yet, score "assessment" 4 or less')
  })

  it('says what the reviewer is not shown, so that it is not reported as missing', () => {
    expect(ACADEMIC_RULES).toContain('WHAT YOU ARE NOT SHOWN, AND DO NOT REPORT AS MISSING: the page a learner sees')
    expect(ACADEMIC_RULES).toContain('marks such as [s1]')
  })

  it('a finding names a place of THIS course and says a problem and a suggestion; at most five an area', () => {
    expect(check(a => { a.areas[2].findings[0].where = ['l9'] }).problems).toEqual(['Area 3 (assessment), finding 1: "where" names a place this course does not have ("l9").'])
    for (const where of ['course', 'l2', 'a1', 'o1']) expect(check(a => { a.areas[2].findings[0].where = [where] }).ok).toBe(true)
    // A repeat is between two lessons: a finding may name up to three places, each once.
    expect(check(a => { a.areas[2].findings[0].where = ['l1', 'l2', 'a1'] }).result?.areas[2].findings[0].where).toEqual(['l1', 'l2', 'a1'])
    expect(check(a => { a.areas[2].findings[0].where = ['l1', 'l2', 'a1', 'a2'] }).problems).toEqual(['Area 3 (assessment), finding 1: "where" must be a list of one to 3 different places.'])
    expect(check(a => { a.areas[2].findings[0].where = ['l1', 'l1'] }).problems).toEqual(['Area 3 (assessment), finding 1: "where" must be a list of one to 3 different places.'])
    expect(check(a => { a.areas[2].findings[0].where = [] }).problems).toEqual(['Area 3 (assessment), finding 1: "where" must be a list of one to 3 different places.'])
    expect(check(a => { (a.areas[2].findings[0] as Record<string, unknown>).where = 'l2' }).problems).toEqual(['Area 3 (assessment), finding 1: "where" must be a list of one to 3 different places.'])
    expect(check(a => { a.areas[2].findings[0].suggestion = '' }).problems).toEqual(['Area 3 (assessment), finding 1: needs "problem" and "suggestion".'])
    expect(check(a => { a.areas[2].findings[0].problem = 'x'.repeat(401) }).problems).toEqual(['Area 3 (assessment), finding 1: a sentence is longer than 400 characters.'])
    expect(check(a => { a.areas[2].findings = Array.from({ length: 6 }, () => ({ where: ['course'], problem: 'P.', suggestion: 'S.' })) }).problems).toEqual(['Area 3 (assessment): has 6 findings; the most is 5.'])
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
