import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WORDING } from '@/lib/content-studio/wording'
import {
  afterFailedCheck,
  bodies,
  canCheck,
  canMake,
  canPublish,
  cardLines,
  choicesOf,
  clearOnChange,
  errorOf,
  generateFailure,
  foundLine,
  jsonPost,
  londonToday,
  isNoteId,
  planSearchUrl,
  planUrl,
  searchBody,
  publishedOf,
  type CheckResult,
  type MakeState,
  type NoteInfo,
} from './view'

const NOTE: NoteInfo = {
  contentId: 'AB-ART-00042', title: 'Invented note', subjectTitle: 'Financial Accounting', moduleLabel: 'Accounting Body',
  defaultLevel: 'acca', needsValidAsAt: false, setTitle: null, setMessage: null, home: 'accountingbody.com',
}
const PAYLOAD = {
  bundle: { title: 't', slug: 's', excerpt: 'e', difficulty: 'intermediate', questionType: 'multiple-choice', topic: 't', tags: [], cases: [], questions: [] },
  articleSlug: 'AB-ART-00042',
  registry: { promptId: '0123456789abcdef', promptVersion: 'v', model: 'outside-ai', qualityScore: 100 },
}
const RESULT: CheckResult = {
  card: { ok: true, score: 100, problems: [], warnings: [], notChecked: ['a'] },
  preview: [],
  publish: PAYLOAD,
  publishProblem: null,
}

function state(over: Partial<MakeState> = {}): MakeState {
  return { note: NOTE, busy: false, answer: 'x', result: RESULT, checked: { door: 'copy', answer: 'x' }, ...over }
}

describe('state rules', () => {
  it('opens the make steps only for a found note without a set', () => {
    expect(canMake(NOTE)).toBe(true)
    expect(canMake(null)).toBe(false)
    expect(canMake({ ...NOTE, setTitle: 'S', setMessage: 'Has a set' })).toBe(false)
  })

  it('checks only when open and not busy', () => {
    expect(canCheck(state())).toBe(true)
    expect(canCheck(state({ busy: true }))).toBe(false)
    expect(canCheck(state({ note: null }))).toBe(false)
  })

  it('publishes only the last ready check, while its answer is unchanged', () => {
    expect(canPublish(state())).toBe(true)
    expect(canPublish(state({ answer: 'x changed' }))).toBe(false)
    expect(canPublish(state({ busy: true }))).toBe(false)
    expect(canPublish(state({ result: { ...RESULT, publish: null } }))).toBe(false)
    expect(canPublish(state({ result: null }))).toBe(false)
    expect(canPublish(state({ checked: null }))).toBe(false)
    expect(canPublish(state({ checked: { door: 'generate', parts: ['a'] }, answer: '' }))).toBe(true)
    expect(canPublish(state({ note: { ...NOTE, setMessage: 'Has a set' } }))).toBe(false)
  })

  it('clears the prompt, the answers, the result, the notes and the publish payload on any change', () => {
    expect(clearOnChange()).toEqual({
      prompt: null, answer: '', result: null, checked: null, reviewNotes: null, reviewPaste: '', message: null, published: null,
    })
  })
})

describe('display', () => {
  it('writes the found line', () => {
    expect(foundLine(NOTE)).toBe('Found: Invented note · Financial Accounting · Accounting Body')
  })

  it('splits a scorecard for display', () => {
    expect(cardLines({ ok: false, score: 80, problems: [{ message: 'P1', path: 'x' }, { message: 'P2' }], warnings: [{ message: 'W' }], notChecked: ['N'] })).toEqual({
      score: 'Quality score: 80/100',
      verdict: WORDING.notReady,
      problemsTitle: 'Problems (2)',
      problems: ['P1', 'P2'],
      warningsTitle: 'Warnings (1)',
      warnings: ['W'],
      notChecked: ['N'],
    })
    expect(cardLines(RESULT.card).verdict).toBe(WORDING.ready)
  })

  it('gives today in London as YYYY-MM-DD', () => {
    expect(londonToday(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01')
    expect(londonToday(new Date('2026-12-31T23:30:00Z'))).toBe('2026-12-31')
    expect(londonToday(new Date('2026-03-29T00:30:00Z'))).toBe('2026-03-29')
  })

  it('builds the plan addresses', () => {
    expect(planUrl('/api/x/content-studio')).toBe('/api/x/content-studio/plan')
    expect(planUrl('/api/x/content-studio', 2, 20)).toBe('/api/x/content-studio/plan?group=2&offset=20')
    expect(planSearchUrl('/api/x/content-studio', '  deferred tax & VAT ', 10)).toBe('/api/x/content-studio/plan?q=deferred%20tax%20%26%20VAT&offset=10')
  })

  it('sends a typed note ID straight to Find and searches anything else (P-2)', () => {
    expect(isNoteId(' ab-art-42 ')).toBe(true)
    expect(isNoteId('AB-ART-00042')).toBe(true)
    for (const other of ['AB-QZ-00183', 'deferred tax', '/study/taxation/deferred-tax', 'AB-ART-', '']) expect(isNoteId(other)).toBe(false)
    expect(searchBody('  deferred tax ', 'notes')).toEqual({ mode: 'search', what: 'deferred tax', kinds: 'notes' })
    expect(searchBody('AB-QZ-1', 'notes-and-sets')).toEqual({ mode: 'search', what: 'AB-QZ-1', kinds: 'notes-and-sets' })
  })
})

describe('request bodies', () => {
  it('sends the date only for a tax note', () => {
    expect(choicesOf(NOTE, 'aat', 20, '2026-04-06')).toEqual({ noteId: 'AB-ART-00042', level: 'aat', questionCount: 20 })
    expect(choicesOf({ ...NOTE, needsValidAsAt: true }, 'aat', 10, '2026-04-06')).toEqual({ noteId: 'AB-ART-00042', level: 'aat', questionCount: 10, validAsAt: '2026-04-06' })
  })

  it('has the exact shapes the server reads', () => {
    const c = choicesOf(NOTE, 'aat', 20, '')
    expect(bodies.find('AB-ART-1')).toEqual({ mode: 'find', noteId: 'AB-ART-1' })
    expect(bodies.prompt(c)).toEqual({ mode: 'questions', ...c })
    expect(bodies.checkCopy(c, 'a')).toEqual({ mode: 'questions', ...c, door: 'copy', answer: 'a' })
    expect(bodies.checkGenerate(c, ['a', 'b'], '0123456789abcdef')).toEqual({ mode: 'questions', ...c, door: 'generate', parts: ['a', 'b'], basis: '0123456789abcdef' })
    expect(bodies.generateStep(c, 1, ['a'], '0123456789abcdef')).toEqual({ kind: 'questions', ...c, step: 1, earlier: ['a'], basis: '0123456789abcdef' })
    expect(bodies.reviewPrompt(c, { door: 'copy', answer: 'a' })).toEqual({ mode: 'review', ...c, answer: 'a' })
    expect(bodies.reviewGenerate(c, { door: 'generate', parts: ['a', 'b'] })).toEqual({ kind: 'review', ...c, parts: ['a', 'b'] })
    expect(bodies.reviewCheck('r')).toEqual({ mode: 'review', reviewAnswer: 'r' })
    expect(bodies.publish(PAYLOAD)).toEqual({ bundle: PAYLOAD.bundle, articleSlug: 'AB-ART-00042', registry: PAYLOAD.registry })
    expect(Object.keys(bodies.publish(PAYLOAD))).toEqual(['bundle', 'articleSlug', 'registry'])
  })

  it('posts JSON', () => {
    expect(jsonPost({ a: 1 })).toEqual({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' })
  })
})

describe('reading answers', () => {
  it('reads the publish route answer', () => {
    expect(publishedOf({ success: true, contentId: 'AB-QZ-00183', questionCount: 20 })).toEqual({ contentId: 'AB-QZ-00183', questionCount: 20, linkWarning: null })
    expect(publishedOf({ contentId: 'AB-QZ-1', questionCount: 10, linkWarning: 'W' })?.linkWarning).toBe('W')
    expect(publishedOf({ error: 'x' })).toBeNull()
    expect(publishedOf(null)).toBeNull()
  })

  it('takes the server error text or the fallback', () => {
    expect(errorOf({ error: 'E' }, 'F')).toBe('E')
    expect(errorOf({ error: '' }, 'F')).toBe('F')
    expect(errorOf('x', 'F')).toBe('F')
  })
})

// FINDINGS NZZZZZZZN (1): the makers threw the server's sentence away and showed their own.
describe('why "Generate here" gave nothing', () => {
  const answer = (body: unknown, said?: true) => ({ ok: false, status: 502, signedOut: false, error: null, ...(said ? { said } : {}), json: async () => body, blob: async () => new Blob() }) as unknown as Parameters<typeof generateFailure>[0]
  it('is the server\'s own sentence; the plain one when the words are the platform\'s', async () => {
    expect(await generateFailure(answer({ error: WORDING.aiCutOff }, true))).toBe(WORDING.aiCutOff)
    expect(await generateFailure(answer({ error: WORDING.aiNoKey }, true))).toBe(WORDING.aiNoKey)
    // FINDINGS NZZZZZZZP (C): a stopped server's plain text is no cause to show.
    for (const body of [{ error: 'An error occurred with your deployment' }, { error: 'Request failed (504)' }, {}]) expect(await generateFailure(answer(body))).toBe(WORDING.aiFailed)
  })
  it('an answer whose check was not made is kept while the check may yet be made, and dropped when the server refuses that answer', () => {
    const at = (status: number, signedOut = false) => afterFailedCheck({ status, signedOut }, 'generate')
    expect([at(400), at(409), at(422)]).toEqual(['drop', 'drop', 'drop'])
    // NZZZZZZZR (C): a refusal that says nothing against the answer never costs the owner a paid one.
    expect([500, 502, 403, 404, 408, 413, 429].map(s => at(s)).concat(at(401, true), at(400, true))).toEqual(Array(9).fill('keep'))
    expect([afterFailedCheck({ status: 500, signedOut: false }, 'copy'), afterFailedCheck({ status: 400, signedOut: false }, 'copy')]).toEqual(['none', 'none'])
  })
  it('every maker shows it: none answers a refused request with a sentence of its own', () => {
    const folder = join(process.cwd(), 'components/content-studio')
    for (const [file, n] of [['ContentStudio.tsx', 2], ['NotesMaker.tsx', 1], ['UpgradeMaker.tsx', 1], ['ExplainMaker.tsx', 1], ['VideoMaker.tsx', 1]] as [string, number][]) {
      const text = readFileSync(join(folder, file), 'utf8')
      expect([file, text.split('await generateFailure(res)').length - 1]).toEqual([file, n])
      expect([file, /signedOut\) set(Message|ReviewError)\([^\n]*WORDING\.aiFailed/.test(text)]).toEqual([file, false])
    }
  })
  // NZZZZZZZR (A), (C): the line says what the next press can cost, and the answer goes only by its own button, after a question.
  it('a kept answer says what comes next, and can be let go by its owner', () => {
    const folder = join(process.cwd(), 'components/content-studio'), of = (f: string) => readFileSync(join(folder, f), 'utf8')
    for (const [file, line] of [['NotesMaker.tsx', 'answerKeptShorten'], ['UpgradeMaker.tsx', 'answerKeptShorten'], ['ExplainMaker.tsx', 'answerKept'], ['VideoMaker.tsx', 'answerKept']]) {
      expect([file, of(file).includes(`<KeptLine text={WORDING.${line}} onLetGo={() => paid.drop(keptKey)} ask={ask} />`)]).toEqual([file, true])
      expect([file, of(file).includes("setBusy('shortening')")]).toEqual([file, line === 'answerKeptShorten'])
    }
    expect(of('ContentStudio.tsx')).toContain('onLetGo={() => paid.drop(keptKey)} ask={askAct} />')
    expect(of('KeptLine.tsx')).toContain('{ text: WORDING.letGoAsk, go: WORDING.letGo, stay: WORDING.letGoKeep }')
    expect(WORDING.answerKeptShorten).toContain('another paid request')
  })
  // NZZZZZZZR (B)
  it('a second opinion that was paid for is asked once: the next press only reads it', () => {
    const text = readFileSync(join(process.cwd(), 'components/content-studio/ContentStudio.tsx'), 'utf8')
    const act = text.slice(text.indexOf('const onReviewGenerate = async'), text.indexOf('const onReviewPasted = async'))
    expect(act).toContain('let raw = opinion\n'); expect(act).toContain('if (raw === null) {'); expect(act.indexOf('setOpinion(raw)')).toBeLessThan(act.indexOf('await readNotes(raw, true)'))
    expect(text).toContain("const body = res.ok ? (await res.json())")
    expect(text).toContain("if (made && (body !== null || afterFailedCheck(res, 'generate') === 'drop')) setOpinion(null)")
    expect(text).toContain('const partHeld = paid.any || opinion !== null')
    expect(text).toContain('    setMadeFor(choiceNow)\n    setOpinion(null)\n')
    expect(text).toContain('{WORDING.opinionKept}</p>')
  })
  // NZZZZZZZN (6): a set of twenty is made in two paid steps.
  it('a step that fails keeps the steps before it, for the same choices only, and the next press asks only for the rest', () => {
    const text = readFileSync(join(folder(), 'ContentStudio.tsx'), 'utf8')
    expect(text).toContain('const got: string[] = [...(paid.of(keptKey) ?? [])]')
    expect(text).toContain("const nowKey = `${choiceNow}|${prompt?.basis ?? ''}`")
    // MW7: a whole set made from an earlier text of the note is found again, and checked with ITS mark.
    expect(text).toContain("const keptKey = prompt && paid.of(nowKey) === undefined ? paid.keyOf((key, steps) => key.startsWith(`${choiceNow}|`) && steps.length === prompt.steps) ?? nowKey : nowKey")
    expect(text).toContain('await runCheck(bodies.checkGenerate(choices, got, keptKey.slice(choiceNow.length + 1)), ')
    expect(text).toContain('for (let step = got.length; step < prompt.steps; step++) {')
    // Kept the moment it is there: a sign-out, a failure or another choice after it takes nothing away.
    expect(text).toMatch(/got\.push\([^\n]*\n[^\n]*\n        paid\.put\(keptKey, \[\.\.\.got\]\)\n/)
    expect(text).toContain('setMessage(got.length < prompt.steps ? WORDING.aiFailed : WORDING.checkNotMade)')
    expect(text).toContain('if (res.status === 409) paid.drop(keptKey)')
    expect(text).toContain("if (from.door === 'generate') paid.drop(keptKey)")
    expect(text).toContain('{prompt && busy === null && keptSteps > 0 && ')
    expect(text).toContain('bodies.generateStep(choices, step, got, prompt.basis)')
    expect(text).toContain('const unsaved = makeHeld || partHeld || Object.values(held)')
  })
})
function folder(): string { return join(process.cwd(), 'components/content-studio') }

describe('MW7: a second opinion that was paid for is never dropped unasked', () => {
  const text = readFileSync(join(process.cwd(), 'components/content-studio/ContentStudio.tsx'), 'utf8')
  it('a new check or a new set asks first while an opinion is unread, and the set takes its opinion with it only then', () => {
    expect(text).toContain("if (opinion !== null) askAct(run, from, opinionWords());")
    expect(text).toContain("    setChecked(null)\n    setDropped(null)\n    setOpinion(null)\n    setBusy('generating')")
  })
  it('publishing asks first too, and then nothing unseen is held', () => {
    expect(text).toContain('onClick={e => orAskOpinion(() => void onPublish(), e.currentTarget)}')
    expect(text).toMatch(/setResult\(null\)\n      setChecked\(null\)\n      setOpinion\(null\)\n/)
  })
})

describe('MW9: the mends of the MN2 reading in the Content Studio', () => {
  const text = readFileSync(join(process.cwd(), 'components/content-studio/ContentStudio.tsx'), 'utf8')
  it('no opinion outlives the set it speaks of, so "Generate here" is never dead after another note was found', () => {
    expect(text).toMatch(/setReviewText\(null\)\n    setReviewError\(null\)\n    setOpinion\(null\)\n    setCopyState\('idle'\)/)
    // Asked with the question that is about THIS press (askAct), never with the one that needs held work to be asked.
    expect(text).not.toContain("askOf('make')(run, from, { text: WORDING.replaceOpinion")
    expect(text).toContain("const opinionWords = (): AskWords => ({ text: madeHere(checked) ? WORDING.replaceMadeOpinion : WORDING.replaceOpinion, go: WORDING.replaceMadeGo })")
    expect(text).toContain("const orAskMake = (run: () => void, from?: HTMLElement | null) => { if (opinion !== null && from) askAct(run, from, answer.trim() === '' ? opinionWords() : { text: `${partWords('make').text} ${WORDING.opinionGoesToo}`, go: WORDING.replaceGo }); else if (makeHeld)")
  })
  it('a set written from an earlier text of the note says that it can be read but not published', () => {
    expect(text).toContain('const earlierText = prompt !== null && keptKey !== nowKey')
    expect(text).toContain('earlierText ? WORDING.earlierSetKept : keptSteps < prompt.steps ?')
    expect(text).toContain('{result.publish ? WORDING.textMoved : WORDING.textMovedRefused}')
    expect(text).not.toContain('it is checked as it is (the page then says that the text moved), never paid for again')
  })
})
