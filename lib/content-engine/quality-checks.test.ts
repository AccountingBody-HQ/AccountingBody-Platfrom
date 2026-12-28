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
  CHECK_LIMITS, CLAIMS_VERDICTS, checkAcademicAnswer, checkClaimsAnswer, compileAcademicPrompt, compileClaimsPrompt, isCheckPrompt, marksOf, sentencesOf,
  type CheckPrompt,
} from './quality-checks'
import { CLAIMS_OUTPUT } from './packs/claims'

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
    expect(PACKS_FINGERPRINT).toBe('b32b6110883eca89')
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
    expect(p.text).toContain('The sentences of this lesson: t1 to t7. Those that carry a source mark: t1, t2, t3. The sources of this lesson: s1, s2.')
    expect(p.text).toContain(`At most ${CHECK_LIMITS.statements} entries; a note at most ${CHECK_LIMITS.noteChars} characters.`)
    expect(p.text.trimEnd().endsWith('The verdict is one of: supported, not-supported, no-source, calculation-right, calculation-wrong. "not_facts" is the empty list [] when there is none.')).toBe(true)
    for (const v of CLAIMS_VERDICTS) expect(p.text).toContain(`"${v}"`)
  })

  it('says only what its sources can bear: judged against the passages, never from elsewhere, and never a rewrite', () => {
    expect(CLAIMS_RULES).toContain('Judge a sentence ONLY against the passages given here.')
    expect(CLAIMS_RULES).toContain('You never rewrite the lesson')
    expect(CLAIMS_RULES).toContain('the invented facts of the running case')
    expect(CLAIMS_RULES).toContain('never quote it at length: every sentence of THE LESSON carries a number (t1, t2, …), and you answer by that number.')
  })

  it('its id is tied to the lesson\'s text, its sources and the rules: a lesson written again is another check', () => {
    const a = prompt(compileClaimsPrompt(claimsInput()))
    expect(a.promptId).toMatch(/^[0-9a-f]{16}$/)
    expect(a.promptVersion).toMatch(/^claims@2\.4\.0\/rules@[0-9a-f]{16}$/)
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
    expect(bad(i => { i.sources[0].passage = '' })[0]).toContain('Every source needs an id of the form s1, s2, …, a title, the day it was read and a kept passage')
    expect(bad(i => { i.sources[0].passage = 'x'.repeat(4001) })[0]).toContain('at most 4000 characters')
    expect(bad(i => { (i.sources[0] as { readOn: unknown }).readOn = undefined })[0]).toContain('the day it was read')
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
    for (const at of ['t8', 't0', 't01', 'teaching', '']) expect(problemsOf(a => { a.statements[0].at = at })).toEqual([`Entry 1: names a sentence the lesson does not have ("${at}").`])
    expect(check(a => { a.statements.reverse() }).result?.statements.map(s => s.at)).toEqual(['t1', 't2', 't3', 't6', 't7'])
    // The same number written another way is the same number.
    for (const at of [' t1 ', 'T1', '1', 1]) expect(check(a => { (a.statements[0] as { at: unknown }).at = at }).result?.statements[0].at).toBe('t1')
  })

  it('says which sentences that cite a source it does not speak of, and how many others', () => {
    const r = check(a => { a.statements.splice(2, 1) }).result
    expect([r?.missed.map(m => [m.at, m.text, m.cites]), r?.aside, r?.unlisted]).toEqual([[['t3', 'A trader with slow stock ties up cash [s2].', ['s2']]], [], 2])
  })

  it('a small fault of form never refuses an answer that was paid for', () => {
    expect(check(a => { a.statements[0].sources = [' [S1] ', 's1'] }).result?.statements[0].sources).toEqual(['s1'])
    expect(check(a => { a.statements[0].note = 'x'.repeat(401) }).result?.statements[0].note).toHaveLength(400)
    expect(check(a => { (a as Record<string, unknown>).comment = 'x'; (a.statements[0] as Record<string, unknown>).words = 'x' }).result?.statements[0]).toEqual(check().result?.statements[0])
    expect(check(a => { a.statements[4].sources = ['s1'] }).result?.statements[4]).toMatchObject({ verdict: 'no-source', sources: [] })
    expect(check(a => { delete (a.statements[3] as Record<string, unknown>).sources; delete (a.statements[3] as Record<string, unknown>).note }).ok).toBe(true)
    expect(check(a => { a.statements.push({ ...a.statements[0] }) }).result?.counts.supported).toBe(3)
    // NZZZZZZZO (D): a capital letter, and one name in the place of a list.
    for (const word of ['Supported', ' SUPPORTED ']) expect(check(a => { a.statements[0].verdict = word }).result?.statements[0].verdict).toBe('supported')
    expect(check(a => { a.statements[4].verdict = 'No source' }).result?.statements[4].verdict).toBe('no-source')
    for (const one of ['s1', '[S1]', 's1, s2', 's1 and s2', '[s1] [s2]', 'source s1; source s2']) expect(check(a => { (a.statements[0] as { sources: unknown }).sources = one }).result?.statements[0].sources).toEqual(one.includes('2') ? ['s1', 's2'] : ['s1'])
  })

  // NZZZZZZZO (H): the database keeps neither a zero character nor half of a character of two parts.
  it('a note is cut and cleaned so that it can be kept', () => {
    const note = check(a => { a.statements[0].note = 'A\u0000B' + 'x'.repeat(397) + '\ud83d\ude00 end' }).result?.statements[0].note ?? ''
    // A note over its limit ends in "…": the cut is seen. The half character before it is gone.
    expect([note.startsWith('ABx'), note.length <= 400, note.endsWith('x…'), /[\ud800-\udfff]/.test(note), note.includes('\u0000')]).toEqual([true, true, true, false, false])
    expect(check(a => { a.statements[0].note = 'Fine \ud83d\ude00.' }).result?.statements[0].note).toBe('Fine \ud83d\ude00.')
  })

  // NZZZZZZZO (A): an answer of one sentence made a whole lesson "checked".
  // NZZZZZZZS (f): places as people write them.
  it('reads a place written out, a range and a full stop', () => {
    const input = academicInput(), at = (where: unknown) => checkAcademicAnswer(json({ ...academicAnswer(), areas: academicAnswer().areas.map((a: { area: string }) => (a.area === 'depth' ? { area: 'depth', score: 3, findings: [{ where, problem: 'P.', suggestion: 'S.' }] } : a)) }), input).result?.areas.find(a => a.area === 'depth')?.findings[0].where
    expect([at('lesson 1.'), at(['Lessons 1 and l2']), at('l1/l2'), at('l1: the start')?.includes('l1'), at('l1 to l2'), at('item 1')]).toEqual([['l1'], ['l1', 'l2'], ['l1', 'l2'], true, ['l1', 'l2'], ['a1']])
  })
  it('an answer that leaves out more than a few of the cited sentences is no check, and is told which', () => {
    const lesson = claimsInput(); lesson.sections[0].text = Array.from({ length: 20 }, (_, i) => `Fact ${i + 1} holds [s1].`).join(' ')
    const of = (n: number) => checkClaimsAnswer(json({ statements: Array.from({ length: n }, (_, i) => ({ at: `t${i + 1}`, verdict: 'supported', sources: ['s1'], note: '' })) }), lesson)
    expect(of(20).result?.missed).toEqual([])
    // A fifth of twenty may be left out: they are named in the result.
    expect(of(16).result?.missed.map(m => m.at)).toEqual(['t17', 't18', 't19', 't20'])
    const head = (judged: number, all: number) => `The answer judges ${judged} of the ${all} sentences that carry a source mark. Judge each of the others too, or name it in "not_facts" when it truly holds no fact: at least half must be judged.`
    expect(of(15)).toEqual({ ok: false, problems: [head(15, 20), 'Not judged: t16, t17, t18, t19, t20.'], result: null })
    expect(of(1).ok).toBe(false)
    expect(checkClaimsAnswer(json({ statements: [{ at: 't7', verdict: 'no-source', sources: [], note: '' }] }), claimsInput()).problems).toEqual([head(0, 3), 'Not judged: t1, t2, t3.'])
    // FINDINGS NZZZZZZZQ (B): a lesson with one or two cited sentences passed with none of them judged.
    const cites = (n: number, listed: string[], notFacts: unknown = []) => {
      const small = claimsInput(); small.sections[0].text = [...Array.from({ length: n }, (_, k) => `Fact ${k + 1} holds [s1].`), 'It is so.'].join(' ')
      return checkClaimsAnswer(json({ statements: listed.map(at => ({ at, verdict: Number(at.slice(1)) > n ? 'no-source' : 'supported', sources: Number(at.slice(1)) > n ? [] : ['s1'], note: '' })), not_facts: notFacts }), small)
    }
    // NZZZZZZZS (a): one marked heading, named as such, is no reason to refuse a lesson for ever.
    expect([cites(1, ['t2'], ['t1']).ok, cites(3, ['t4'], ['t1', 't2', 't3']).ok, cites(3, ['t4'], ['t1', 't2']).ok]).toEqual([true, true, false])
    expect([cites(1, ['t2']).ok, cites(2, ['t3']).ok, cites(1, ['t1']).ok, cites(2, ['t2']).ok, cites(3, ['t1']).ok, cites(3, ['t1', 't2']).ok]).toEqual([false, false, true, true, false, true])
    // (E): each line of numbers stands inside what a kept problem holds (300 characters), and together they name every one.
    const long = claimsInput(); long.sections[0].text = Array.from({ length: 200 }, (_, k) => `Fact ${k + 1} holds [s1].`).join(' ')
    const told = checkClaimsAnswer(json({ statements: [{ at: 't1', verdict: 'supported', sources: ['s1'], note: '' }] }), long).problems
    expect([told.length, told.every(p => p.length <= 300), told.slice(1).join(' ').match(/t[0-9]+/g)?.length]).toEqual([6, true, 199])
    // An answer that is wrong in itself is told that first.
    expect(checkClaimsAnswer(json({ statements: [{ at: 't99', verdict: 'supported', sources: ['s1'], note: '' }] }), lesson).problems).toEqual(['Entry 1: names a sentence the lesson does not have ("t99").'])
    expect(CLAIMS_RULES).toContain('An answer that leaves out more than a few of them is not accepted, and neither is one that judges too few: fewer than half of them when it leaves any out, fewer than a quarter when every other one stands in "not_facts".')
  })

  // FINDINGS NZZZZZZZQ (A), L900: the rules forbade what the gate asked for. An answer that follows every rule must pass.
  it('an obedient answer passes: a cited heading, question or sentence of the case is named in "not_facts", and the person who reads sees it', () => {
    const lesson = claimsInput(); lesson.sections[0].text = Array.from({ length: 40 }, (_, i) => `${i < 10 ? 'Is it so' : 'Fact holds'} [s1]${i < 10 ? '?' : '.'}`).join(' ')
    const answer = (notFacts: unknown) => checkClaimsAnswer(json({ statements: Array.from({ length: 30 }, (_, i) => ({ at: `t${i + 11}`, verdict: 'supported', sources: ['s1'], note: '' })), not_facts: notFacts }), lesson)
    const ten = Array.from({ length: 10 }, (_, i) => `t${i + 1}`)
    expect(answer([]).ok).toBe(false)
    const r = answer(ten)
    expect([r.ok, r.result?.missed, r.result?.aside.map(a => [a.at, a.why])]).toEqual([true, [], ten.map(at => [at, 'no-fact'])])
    for (const form of [ten.join(', '), ten.map(t => t.toUpperCase()), ten.map((_, i) => i + 1), [...ten, 't999', 't1'], ['t1, t2', 't3 to t10'], ['[t1]', 't2-t10.'], ten.map(at => ({ at })), 'sentences 1 to 10', 'sentence 1, t2–t10']) expect(answer(form).result?.aside).toHaveLength(10)
    // NZZZZZZZS (a): a lesson told through its invented case: fifteen facts of forty marks, the others named. It was refused for obeying.
    const some = (judged: number, listed: number) => checkClaimsAnswer(json({ statements: Array.from({ length: judged }, (_, i) => ({ at: `t${i + 11}`, verdict: 'supported', sources: ['s1'], note: '' })), not_facts: Array.from({ length: 40 }, (_, i) => `t${i + 1}`).filter((_, i) => i < 10 || i >= 10 + judged).slice(0, listed) }), lesson)
    expect([some(15, 25).ok, some(10, 30).ok, some(9, 31).ok, some(15, 24).ok]).toEqual([true, true, false, false])
    expect(some(9, 31).problems).toEqual(['The answer judges 9 of the 40 sentences that carry a source mark and names the others as holding no fact: at least a quarter must be judged. Look at each again, and judge every one that states a fact.'])
    // It is no way round the check: a quarter of them must be judged, and a sentence judged for a fact is not set aside.
    expect(checkClaimsAnswer(json({ statements: [{ at: 't1', verdict: 'supported', sources: ['s1'], note: '' }], not_facts: Array.from({ length: 39 }, (_, i) => `t${i + 2}`) }), lesson).ok).toBe(false)
    expect(answer([...ten, 't11']).result?.aside).toHaveLength(10)
    expect(CLAIMS_RULES).toContain('When such a sentence carries a source mark, put its number in "not_facts"')
    expect(CLAIMS_RULES).toContain('LIMITS names the sentences that carry a source mark: each of them stands in your answer')
    expect(CLAIMS_OUTPUT).toContain('"not_facts": ["t2"]')
  })

  // (G): a cited sentence judged for its sum only was counted as judged against its source.
  it('a cited sentence whose calculation alone was judged is set aside, never passed in silence', () => {
    const r = check(a => { a.statements[0].verdict = 'calculation-right'; a.statements[0].sources = [] }).result
    expect([r?.aside.map(a => [a.at, a.why]), r?.missed]).toEqual([[['t1', 'calculation']], []])
    expect(check().result?.aside).toEqual([])
  })

  it('a verdict that rests on a source names one the lesson cites', () => {
    expect(problemsOf(a => { a.statements[0].sources = [] })).toEqual(['Entry 1: a "supported" sentence names the source it was judged against.'])
    expect(problemsOf(a => { a.statements[0].sources = ['s3'] })).toEqual(['Entry 1: names a source the lesson does not cite ("s3").'])
    expect(problemsOf(a => { (a.statements[0] as { sources: unknown }).sources = [1] })).toEqual(['Entry 1: "sources" must be a list of source ids.'])
    expect(problemsOf(a => { a.statements[0].verdict = 'true' })).toEqual([`Entry 1: its verdict must be one of ${CLAIMS_VERDICTS.join(', ')}.`])
  })

  it('"supported" by another source than the one it cites says so, also when the check wrote no note', () => {
    expect(check(a => { a.statements[0].sources = ['s2'] }).result?.statements[0].note).toBe('The citation points elsewhere: the source named here states it.')
    expect(check(a => { a.statements[4].verdict = 'supported'; a.statements[4].sources = ['s2'] }).result?.statements[4].note).toBe('The sentence cites nothing; the source named here states it.')
    expect(check(a => { a.statements[0].sources = ['s2']; a.statements[0].note = 'Its own words.' }).result?.statements[0].note).toBe('Its own words.')
    expect(check(a => { a.statements[0].sources = ['s2', 's1'] }).result?.statements[0].note).toBe('')
  })

  it('what was found instead is said; a reason left out is said to be missing, and does not undo the answer', () => {
    expect(check(a => { a.statements[2].verdict = 'not-supported' }).result?.statements[2].note).toBe('The check gave no reason.')
    expect(check(a => { a.statements[2].verdict = 'not-supported'; a.statements[2].note = 'The passage speaks of stock that sells slowly, not of a trader.' }).result?.counts['not-supported']).toBe(1)
    expect(check(a => { a.statements[3].verdict = 'calculation-wrong' }).result?.statements[3].note).toBe('The check gave no reason.')
  })

  it('the shape is held: one list, nothing empty, not too many, one verdict for one thing', () => {
    expect(checkClaimsAnswer('not json', claimsInput())).toEqual({ ok: false, problems: ['The answer is not a JSON object.'], result: null })
    expect(checkClaimsAnswer('{"claims":[]}', claimsInput()).problems).toEqual(['The answer has no list "statements".'])
    expect(checkClaimsAnswer('{"statements":[]}', claimsInput()).problems).toEqual(['The list of statements is empty: a lesson states facts.'])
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
    // Money starts a sentence too, and a no-break space is white space.
    expect(of('Costs rose. \u00a35m was paid. $2m was not. \u20ac1m is due.\u00a0Tax is not.')).toEqual(['Costs rose.', '\u00a35m was paid.', '$2m was not.', '\u20ac1m is due.', 'Tax is not.'])
    expect(of('A payment falls due in note 12. The next is later.')).toEqual(['A payment falls due in note 12.', 'The next is later.'])
  })

  it('never cuts at a short form, an initial, a decimal point or a line\'s own number: a sentence that turns a mistake round stays whole', () => {
    for (const whole of [
      'It is not true that in the U.S. Stock is always valued at cost.', 'Some costs, e.g. VAT, are left out.', 'It cites i.e. The Act.', 'See para. 12 of the rule.', 'The rate is approx. 12 per cent.',
      'Add 1.5 Percent.', '2. Cash is counted last.', '- 2. Cash is counted last.', '(3. Cash is counted last)', 'It is a common mistake to think: Stock is always an asset.', 'Harbour Tiles Ltd. Holds stock.', 'Rent, rates, etc. Are left out.', 'The year ends on 31 Dec. 2026 [s1].', 'It ran from Jan. 2026 to Sept. 2026.', 'See Reg. 4 and Sch. 2 of the rules.', 'Cr. Cash 500', 'App. B and Ex. 3 show it.',
    ]) expect(of(whole)).toEqual([whole])
  })

  it('a step\'s own number inside a line stays with its step', () => {
    expect(of('Steps: 1. Take the cost. 2. Divide it. (3) Stop.')).toEqual(['Steps: 1. Take the cost.', '2. Divide it.', '(3) Stop.'])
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
  // The entries under test, and a plain verdict for each other sentence that carries a mark (an answer that leaves them out is no check).
  const answer = (...statements: { at: string; verdict: string; sources?: string[]; note?: string }[]) => {
    const rest = [{ at: 't1', verdict: 'supported', sources: ['s1'] }, { at: 't2', verdict: 'supported', sources: ['s1'] }].filter(r => !statements.some(s => s.at === r.at))
    const r = checkClaimsAnswer(json({ statements: [...statements, ...rest].map(s => ({ sources: [], note: '', ...s })) }), claimsInput())
    return r.result ? { ...r, result: { ...r.result, statements: r.result.statements.filter(s => statements.some(x => x.at === s.at)) } } : r
  }

  it('"no-source" on a sentence that carries a mark is read as "not-supported": a citation that leads nowhere is never the milder word', () => {
    const r = answer({ at: 't3', verdict: 'no-source' }, { at: 't7', verdict: 'no-source' })
    expect(r.result?.statements.map(s => [s.at, s.verdict, s.sources, s.note])).toEqual([['t3', 'not-supported', ['s2'], 'The sentence cites a source, and the check found no passage that states it.'], ['t7', 'no-source', [], '']])
    expect(r.result?.statements.map(s => s.said)).toEqual(['no-source', undefined])
    expect(r.result?.counts).toMatchObject({ 'not-supported': 1, 'no-source': 1 })
    expect(answer({ at: 't3', verdict: 'no-source', note: 'The passage speaks of cash.' }).result?.statements[0].note).toBe('The passage speaks of cash.')
  })

  it('a sentence may be judged twice: once for its fact and once for its calculation, never twice for one', () => {
    expect(answer({ at: 't2', verdict: 'supported', sources: ['s1'] }, { at: 't2', verdict: 'calculation-wrong', note: 'It gives 61.' }).result?.counts).toMatchObject({ supported: 2, 'calculation-wrong': 1 })
    expect(answer({ at: 't6', verdict: 'calculation-right' }, { at: 't6', verdict: 'calculation-wrong', note: 'It gives 61.' }).problems).toEqual(['Entry 2: gives that sentence a second verdict.'])
    expect(answer({ at: 't7', verdict: 'no-source' }, { at: 't7', verdict: 'supported', sources: ['s1'] }).problems).toEqual(['Entry 2: gives that sentence a second verdict.'])
  })

  it('a sentence without a mark that a passage contradicts is "not-supported", with that source and its note', () => {
    expect(answer({ at: 't7', verdict: 'not-supported', sources: ['s2'], note: 'The passage says weekly.' }).ok).toBe(true)
    expect(answer({ at: 't7', verdict: 'not-supported', sources: ['s2'] }).result?.statements[0].note).toBe('The check gave no reason.')
  })

  it('the rules give ONE order in which a fact is judged, and say how a calculation beside a fact is listed', () => {
    expect(CLAIMS_RULES).toContain('THE VERDICT ON A FACT — TAKE THE FIRST OF THESE THAT IS TRUE:')
    const order = ['says the OPPOSITE', 'states two facts or more', 'one alone or several together, state all of it: "supported"', 'ANOTHER source given here states it: "supported"', 'carries a mark and no passage states it: "not-supported"', 'carries no mark and no passage states it: "no-source"'].map(part => CLAIMS_RULES.indexOf(part))
    expect(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1]))).toBe(true)
    expect(CLAIMS_RULES).toContain('it is listed a second time, for the calculation, only when the calculation is wrong.')
    expect(CLAIMS_RULES).toContain('A result rounded as the lesson rounds it is right.')
    // FINDINGS NZZZZZZZM (2): the same thing in other words is stated; a calculation is a calculation, mark or no mark; what is never listed.
    expect(CLAIMS_RULES).toContain('in the same words or in OTHER words')
    expect(CLAIMS_RULES).toContain('A sentence that holds ONLY a calculation is judged as a calculation, whether or not it carries a mark.')
    expect(CLAIMS_RULES).toContain('NEVER judged, even when it carries a mark: an instruction to the learner, a question, a heading,')
    expect(CLAIMS_RULES).toContain('a journal entry at its last line')
    expect(prompt(compileClaimsPrompt(claimsInput())).text).toContain('{ "at": "t4", "verdict": "no-source", "sources": [], "note": "" }')
  })

  it('every limit in the two rule texts is the limit the check holds: one place', () => {
    expect(CLAIMS_RULES).toContain(`If more than ${CHECK_LIMITS.statements} sentences are to be listed, list the ${CHECK_LIMITS.statements} a reader would most rely on`)
    expect(CLAIMS_RULES).toContain(`one plain sentence of at most ${CHECK_LIMITS.noteChars} characters`)
    expect(ACADEMIC_RULES).toContain(`At most ${CHECK_LIMITS.areaFindings} findings for an area.`)
    expect(ACADEMIC_RULES).toContain(`a list of one to ${CHECK_LIMITS.findingPlaces} different places`)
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
    expect(p.text).toContain('ITEM a1 (quiz) — The three ratios — proves o1\nQ1. Which figure is divided by the cost of sales to find inventory days?\nA. Inventory\nB. Revenue')
    expect(p.text).toContain('Level: Introductory\n\nNeeded first: Read a simple balance sheet.\n\nThe running case: Harbour Tiles:')
    expect(p.text).toContain('ITEM a2 (exercise) — Work out the ratios for Harbour Tiles — proves o1, o2\nQ1. Work out the three ratios')
    const unmade = academicInput(); unmade.items[1].questions = []; unmade.prerequisites = []
    expect((compileAcademicPrompt(unmade) as CheckPrompt).text).toContain('proves o1, o2\nIts questions are not made yet.')
    expect((compileAcademicPrompt(unmade) as CheckPrompt).text).toContain('Needed first: nothing')
    expect(p.text).toContain('The places of this course: course, o1, o2, l1, l2, a1, a2.')
    expect(ACADEMIC_RULES).toContain('You are given every lesson\'s own text and every assessment item\'s questions with their answers: judge from them, not from the titles.')
    expect(p.promptVersion).toMatch(/^academic@1\.4\.0\/rules@[0-9a-f]{16}$/)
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
    expect(bad(i => { i.level = '' })).toEqual(['The course needs its level, in at most 300 characters.'])
    expect(bad(i => { i.prerequisites = [' '] })[0]).toContain('What a learner needs first')
    expect(bad(i => { i.runningCase = '' })[0]).toContain('The running case needs a line')
    expect(bad(i => { i.items = Array.from({ length: 6 }, (_, n) => ({ key: `a${n + 1}`, kind: 'quiz', title: 'T', outcomes: ['o1'], questions: Array.from({ length: 20 }, () => 'x'.repeat(5001)) })) })).toEqual(['The questions together are longer than 600000 characters.'])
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
    expect(r.result?.areas[2]).toEqual({ area: 'assessment', score: 3, findings: [{ where: ['o2'], problem: 'Only one item tests this outcome, and it is the longest.', suggestion: 'Add two quiz questions on what a change in a ratio means.' }], more: 0 })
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
  })

  it('a course with no assessment item yet cannot score 5 for its assessment, and the rules say the same', () => {
    const none = academicInput(); none.items = []
    const a = academicAnswer(); a.areas[2] = { area: 'assessment', score: 5, findings: [] }
    expect(checkAcademicAnswer(json(a), none).problems).toEqual(['Area 3 (assessment): a course whose assessment items or questions are not all made cannot score 5 here.'])
    const unmade = academicInput(); unmade.items[1].questions = []
    expect(checkAcademicAnswer(json(a), unmade).ok).toBe(false)
    expect(checkAcademicAnswer(json(a), academicInput()).ok).toBe(true)
    expect(ACADEMIC_RULES).toContain('If no assessment item is made yet, score "assessment" 4 or less')
  })

  it('says what the reviewer is not shown, so that it is not reported as missing', () => {
    expect(ACADEMIC_RULES).toContain('WHAT YOU ARE NOT SHOWN, AND DO NOT REPORT AS MISSING: the page a learner sees')
    expect(ACADEMIC_RULES).toContain('marks such as [s1]')
    expect(ACADEMIC_RULES).toContain("the course's own page (its hours, the order of its tests, the rule for completing it)")
    expect(ACADEMIC_RULES).not.toContain('how it runs')
  })

  it('a finding names a place of THIS course and says a problem and a suggestion; at most five an area', () => {
    expect(check(a => { a.areas[2].findings[0].where = ['l9'] }).problems).toEqual(['Area 3 (assessment), finding 1: "where" names a place this course does not have ("l9").'])
    for (const where of ['course', 'l2', 'a1', 'o1']) expect(check(a => { a.areas[2].findings[0].where = [where] }).ok).toBe(true)
    // A repeat is between two lessons: a finding may name up to three places, each once.
    expect(check(a => { a.areas[2].findings[0].where = ['l1', 'l2', 'a1'] }).result?.areas[2].findings[0].where).toEqual(['l1', 'l2', 'a1'])
    expect(check(a => { a.areas[2].findings[0].where = [] }).problems).toEqual(['Area 3 (assessment), finding 1: "where" must name one to 3 places.'])
    expect(check(a => { (a.areas[2].findings[0] as Record<string, unknown>).where = 7 }).problems).toEqual(['Area 3 (assessment), finding 1: "where" must name one to 3 places.'])
    expect(check(a => { a.areas[2].findings[0].problem = ' ' }).problems).toEqual(['Area 3 (assessment), finding 1: needs a "problem".'])
    // NZZZZZZZQ (F): what is missing, dropped or cut is said; only a finding that names no place of this course is refused.
    expect(check(a => { a.areas[2].findings[0].suggestion = '' }).result?.areas[2].findings[0].suggestion).toBe('The review gave no suggestion.')
    expect(check(a => { a.areas[2].findings[0].where = ['l1', 'l9'] }).result?.areas[2].findings[0].where).toEqual(['l1'])
  })

  // NZZZZZZZO (D): the dearest answer of the platform was refused for a capital letter.
  it('a small fault of form never refuses a review that was paid for', () => {
    const one = (change: (f: Record<string, unknown>) => void) => check(a => change(a.areas[2].findings[0] as Record<string, unknown>)).result?.areas[2].findings[0]
    expect(one(f => { f.where = ['l1', 'l2', 'a1', 'a2'] })?.where).toEqual(['l1', 'l2', 'a1'])
    expect(one(f => { f.where = ['L1', 'l1', ' Course '] })?.where).toEqual(['l1', 'course'])
    expect(one(f => { f.where = 'l2' })?.where).toEqual(['l2'])
    for (const text of ['l1 and l2', 'l1; l2', 'lesson l1, lesson l2', 'Lessons L1 & L2', '[l1], (l2)']) expect(one(f => { f.where = text })?.where).toEqual(['l1', 'l2'])
    expect(one(f => { f.where = ['the whole course'] })?.where).toEqual(['course'])
    expect(one(f => { f.problem = 'x'.repeat(401) })?.problem).toHaveLength(400)
    expect(one(f => { f.rewrite = 'x' })).toEqual({ where: ['o2'], problem: 'Only one item tests this outcome, and it is the longest.', suggestion: 'Add two quiz questions on what a change in a ratio means.' })
    expect(check(a => { a.areas[2].findings = Array.from({ length: 6 }, () => ({ where: ['course'], problem: 'P.', suggestion: 'S.' })) }).result?.areas[2]).toMatchObject({ findings: { length: 5 }, more: 1 })
    expect(one(f => { f.problem = 'x'.repeat(401) })?.problem.endsWith('x…')).toBe(true)
    expect(check(a => { a.areas[0].area = 'Overview'; a.areas[7].area = 'Worked Examples' }).ok).toBe(true)
    for (const score of ['5', '5/5', ' 5 of 5 ']) expect(check(a => { (a.areas[0] as { score: unknown }).score = score }).result?.areas[0].score).toBe(5)
    for (const score of ['4.5', '6', 'good', '', null]) expect(check(a => { (a.areas[0] as { score: unknown }).score = score }).problems).toEqual(['Area 1 (overview): its score must be a whole number from 1 to 5.'])
    // A remark beside a 5 is kept, and the score stays the reviewer's.
    expect(check(a => { a.areas[2].score = 5 }).result?.areas[2]).toMatchObject({ score: 5, findings: [{ where: ['o2'] }] })
    expect(check(a => { delete (a.areas[0] as Record<string, unknown>).findings; (a.areas[0] as Record<string, unknown>).weight = 2 }).ok).toBe(true)
    expect(check(a => { (a as Record<string, unknown>).rewrite = 'x' }).ok).toBe(true)
    expect(check(a => { a.overall = 'x'.repeat(1201) }).result?.overall).toHaveLength(1200)
  })

  it('the shape is held, and a refused answer gives no result', () => {
    expect(checkAcademicAnswer('no', academicInput())).toEqual({ ok: false, problems: ['The answer is not a JSON object.'], result: null })
    expect(checkAcademicAnswer('{"overall":"x"}', academicInput()).problems).toEqual(['The answer has no list "areas".'])
    expect(check(a => { a.overall = ' ' }).problems).toEqual(['The answer has no "overall" sentences.'])
    expect(check(a => { a.areas[0].score = 0 }).result).toBeNull()
  })
})

describe('a date is one piece', () => {
  it('no month\'s short form ends a sentence', () => {
    for (const month of ['Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Oct', 'Nov', 'Dec']) {
      const text = `It ran to 28 ${month}. 2026 in full [s1].`
      expect(sentencesOf([{ id: 'teaching', title: 'T', text }]).map(t => t.text)).toEqual([text])
    }
  })
})
