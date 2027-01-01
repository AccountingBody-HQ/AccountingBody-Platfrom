import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { QUALITY_WORDING as W } from '@/lib/course-quality/wording'
import { COURSE, keptOf, lessonWords, openOf, qualityAnswerOf, qualityBodies, qualityErrorOf, qualityOf, reviewWords, stillReading, titleOf, type KeptCheck, type LessonRow, type QualityView } from './quality-view'

const COUNTS = { supported: 40, notSupported: 2, noSource: 1, calculationWrong: 0, aside: 2, missed: 0, look: 3 }
const STATE = {
  version: 3,
  lessons: [
    { key: 'l1', title: 'What a ratio is', state: 'fresh', at: '2026-12-28T09:10:00Z', counts: COUNTS, cost: '$0.68', why: '' },
    { key: 'l2', title: 'Days', state: 'old', at: '2026-12-27T09:10:00Z', counts: { ...COUNTS, calculationWrong: 1, missed: 4 } },
    { key: 'l3', title: 'Limits', state: 'uncited', at: '' },
    { key: 'l4', title: 'Practice', state: 'missing', at: '' },
    { key: 'l5', title: 'Cash', state: 'unchecked', at: '' },
  ],
  items: [{ key: 'a1', title: 'Terms', made: true, live: true }, { key: 'a2', title: 'Advise', made: false, live: false }],
  review: { key: 'course', state: 'old', at: '2026-12-26T09:10:00Z', lowest: 3, cost: '$0.77', why: 'Its level is no longer offered.' },
  making: { job: 'j1', check: 'claims', key: 'l2', problems: ['One.'], waits: true, why: 'Why it waits.' },
  spent: false, limit: 18, used: 4, unread: 1, costMissing: true, stale: true, staleCost: '$0.12',
  ready: false, state: 'f'.repeat(64), summary: { notSupported: 2, noSource: 1, calculationWrong: 0, missed: 4, aside: 2, lowestScore: 3, uncited: 1 },
  signoff: { id: 's1', signer: 'A Person', at: '2026-12-26T10:00:00Z', current: false },
}
const view = () => qualityOf(STATE) as QualityView

describe('the request bodies are exactly what the server reads', () => {
  it('names the action and only the fields it takes', () => {
    expect(qualityBodies.start('c', 'claims', 'l1')).toEqual({ courseId: 'c', action: 'start', check: 'claims', key: 'l1' })
    expect(qualityBodies.start('c', 'academic', 'course', true)).toEqual({ courseId: 'c', action: 'start', check: 'academic', key: 'course', again: true })
    expect(qualityBodies.step('c', 'j')).toEqual({ courseId: 'c', action: 'step', job: 'j' })
    expect(qualityBodies.prompt('c', 'j')).toEqual({ courseId: 'c', action: 'prompt', job: 'j' })
    expect(qualityBodies.answer('c', 'j', 'text')).toEqual({ courseId: 'c', action: 'answer', job: 'j', text: 'text' })
    expect(qualityBodies.cancel('c', 'j')).toEqual({ courseId: 'c', action: 'cancel', job: 'j' })
    expect(qualityBodies.sign('c', 'f', 'A Person')).toEqual({ courseId: 'c', action: 'sign', state: 'f', name: 'A Person' })
    expect(qualityBodies.withdraw('c', 's1')).toEqual({ courseId: 'c', action: 'withdraw', signoff: 's1' })
  })
})

describe('the stage\'s state as the server gave it', () => {
  it('is read field by field, with the days in words', () => {
    const v = view()
    expect(v.lessons[0]).toEqual({ key: 'l1', title: 'What a ratio is', state: 'fresh', day: '28 December 2026', counts: COUNTS, cost: '$0.68', why: '', live: false })
    expect(v.lessons.map(l => l.state)).toEqual(['fresh', 'old', 'uncited', 'missing', 'unchecked'])
    expect(v.lessons[4]).toEqual({ key: 'l5', title: 'Cash', state: 'unchecked', day: '', counts: null, cost: '', why: '', live: false })
    expect(v.items).toEqual(STATE.items)
    expect(v.review).toEqual({ state: 'old', day: '26 December 2026', lowest: 3, cost: '$0.77', why: 'Its level is no longer offered.' })
    expect(v.making).toEqual(STATE.making)
    expect([v.spent, v.limit, v.used, v.unread, v.costMissing, v.stale, v.staleCost, v.ready, v.state, v.summary]).toEqual([false, 18, 4, 1, true, true, '$0.12', false, STATE.state, STATE.summary])
    expect(v.signoff).toEqual({ id: 's1', signer: 'A Person', day: '26 December 2026', current: false, standing: false })
  })

  it('is none for an answer that is not a state', () => {
    for (const body of [null, 'x', [], {}, { error: W.noDesign }, { version: 1, lessons: [] }, { version: '1', lessons: [], review: {} }, { version: 1, review: {} }]) expect(qualityOf(body)).toBeNull()
  })

  it('takes nothing on trust: a state it does not know counts as not written, and nothing odd makes a course ready or signed', () => {
    const odd = qualityOf({ version: 1, lessons: [{ key: 'l1', state: 'passed', counts: 'many' }, 7], review: { state: 'made', lowest: -1 }, making: { job: '' }, spent: 'yes', ready: 'yes', signoff: { id: '', signer: 'X', current: true }, estimates: 'none', summary: null }) as QualityView
    expect(odd).toEqual({
      lessons: [{ key: 'l1', title: '', state: 'missing', day: '', counts: null, cost: '', why: '', live: false }], items: [], review: { state: 'missing', day: '', lowest: 0, cost: '', why: '' }, making: null, spent: false, limit: 0, used: 0, unread: 0, costMissing: false, stale: false, staleCost: '',
      ready: false, state: '', short: [], summary: { notSupported: 0, noSource: 0, calculationWrong: 0, missed: 0, aside: 0, lowestScore: 0, uncited: 0 }, signoff: null, live: { on: false, address: '' }, part: { chapters: [], next: null, live: 0 },
    })
    expect(qualityOf({ ...STATE, signoff: { ...STATE.signoff, current: 'yes' } })?.signoff?.current).toBe(false)
  })

  // Stage 7 (release B5)
  it('a live course is said only on the clear word of the server, and its link leads to the free courses only', () => {
    const live = (v: unknown) => qualityOf({ ...STATE, live: v })?.live
    expect(live({ on: true, address: '/free-courses/working-capital' })).toEqual({ on: true, address: '/free-courses/working-capital' })
    for (const address of ['https://example.org', '//example.org', '/free-courses/../x', '/free-courses/', 7]) expect(live({ on: 'yes', address })).toEqual({ on: false, address: '' })
    expect([qualityBodies.publish('c1', 'st'), qualityBodies.unpublish('c1')]).toEqual([{ courseId: 'c1', action: 'publish', state: 'st' }, { courseId: 'c1', action: 'unpublish' }])
  })

  it('names what a check speaks of', () => {
    expect([titleOf(view(), 'claims', 'l2'), titleOf(view(), 'academic', 'course'), titleOf(view(), 'claims', 'l9')]).toEqual(['Days', W.courseName, ''])
    expect(COURSE).toEqual({ check: 'academic', key: 'course', title: W.courseName })
  })

  it('a row says its lesson\'s state in the tool\'s words', () => {
    expect(view().lessons.map(lessonWords)).toEqual([
      'checked 28 December 2026 — 40 where the source says it, 2 where it does not, 1 without a source, 2 not judged on purpose',
      'changed since it was checked: check it again — 40 where the source says it, 2 where it does not, 1 without a source, 1 wrong calculation, 4 not judged, 2 not judged on purpose',
      W.stateUncited, W.stateMissing, W.stateUnchecked,
    ])
    expect(lessonWords({ ...(view().lessons[0] as LessonRow), counts: null })).toBe('checked 28 December 2026')
    expect(reviewWords(view().review)).toBe('changed since it was checked: check it again — lowest area: 3 of 5')
    expect(reviewWords({ state: 'fresh', day: '1 May 2026', lowest: 4, cost: '', why: '' })).toBe('checked 1 May 2026 — lowest area: 4 of 5')
    expect(reviewWords({ state: 'unchecked', day: '', lowest: 0, cost: '', why: '' })).toBe(W.stateUnchecked)
    expect(reviewWords({ state: 'missing', day: '', lowest: 0, cost: '', why: '' })).toBe(W.reviewMissing)
  })

  it('says everything that stands between the course and its sign-off, and nothing that does not', () => {
    expect(openOf(view())).toEqual([
      'Lesson 2: Days — changed since it was checked: check it again',
      'Lesson 4: Practice — not written yet',
      'Lesson 5: Cash — not checked yet',
      'Assessment a2: Advise (stage 5)',
      'The review of the whole course — changed since it was checked: check it again',
    ])
    const v = view()
    expect(openOf({ ...v, lessons: [v.lessons[0], v.lessons[2]], items: [v.items[0]], review: { state: 'fresh', day: '', lowest: 4, cost: '', why: '' } })).toEqual([])
  })
})

describe('what a step or a pasted answer answered', () => {
  it('saved, with what there is to look at', () => {
    expect(qualityAnswerOf(true, { state: 'saved', check: 'claims', key: 'l1', counts: { ...COUNTS, missed: 1, look: 4 } }, 'Days')).toEqual({ kind: 'saved', message: '“Days” is checked: 4 sentences to look at, 1 of them not judged by the check. Press “Read” beside it.' })
    expect(qualityAnswerOf(true, { state: 'saved', counts: { supported: 9, notSupported: 0, noSource: 1, calculationWrong: 0, missed: 0, look: 1 } }, 'Days')).toEqual({ kind: 'saved', message: '“Days” is checked: 1 sentence to look at. Press “Read” beside it.' })
    expect(qualityAnswerOf(true, { state: 'saved', counts: { supported: 9, notSupported: 0, noSource: 0, calculationWrong: 0, missed: 0, look: 0 } }, 'Days')).toEqual({ kind: 'saved', message: '“Days” is checked: nothing to look at.' })
    expect(qualityAnswerOf(true, { state: 'saved', check: 'academic', lowest: 3 }, 'x')).toEqual({ kind: 'saved', message: 'The course is reviewed. Its lowest area scores 3 of 5. Press “Read” to see why.' })
  })

  it('ONLY a success that says "retry" can be continued; everything else stops with a sentence', () => {
    expect(qualityAnswerOf(true, { state: 'running', retry: true, problems: ['One.', 2] }, 't')).toEqual({ kind: 'again', problems: ['One.'] })
    expect(qualityAnswerOf(false, { state: 'waiting', error: W.waitsTries, problems: ['One.'] }, 't')).toEqual({ kind: 'stopped', message: W.waitsTries, problems: ['One.'] })
    expect(qualityAnswerOf(false, { state: 'running', retry: true, error: W.aiFailed }, 't')).toEqual({ kind: 'stopped', message: W.aiFailed, problems: [] })
    for (const [ok, body] of [[false, { state: 'saved' }], [true, { state: 'running' }], [true, null]] as [boolean, unknown][]) expect(qualityAnswerOf(ok, body, 't')).toEqual({ kind: 'stopped', message: W.somethingWrong, problems: [] })
  })

  it('an error is the server\'s sentence, or the tool\'s own when there is none', () => {
    expect([qualityErrorOf({ error: 'A sentence.' }), qualityErrorOf({}), qualityErrorOf(null), qualityErrorOf({ error: 'Request failed with 500' })]).toEqual(['A sentence.', W.somethingWrong, W.somethingWrong, W.somethingWrong])
  })
})

describe('a kept check as the screen reads it', () => {
  const s = (at: string, verdict: string) => ({ at, section: 'x', text: `Sentence ${at}.`, cites: ['s1'], verdict, sources: ['s1'], note: 'N.' })
  it('the facts: what needs a look comes first, the wrong ones before the ones without a source', () => {
    const kept = keptOf({
      check: 'claims', key: 'l1', title: 'Days', model: 'outside-ai', at: '2026-12-28T09:10:00Z', old: false, sources: [{ id: 's1', title: 'A guide', publisher: 'A body' }, 'x'],
      result: { statements: [s('t1', 'supported'), s('t2', 'no-source'), s('t3', 'not-supported'), s('t4', 'calculation-right'), s('t5', 'calculation-wrong')], missed: [{ at: 't6', section: 'practice', text: 'Left out.' }], unlisted: 4 },
    }) as KeptCheck & { check: 'claims' }
    expect(kept.look.map(l => l.at)).toEqual(['t3', 't5', 't2'])
    expect(kept.fine.map(l => l.at)).toEqual(['t1', 't4'])
    expect(kept.look[0]).toEqual({ at: 't3', section: 'x', text: 'Sentence t3.', verdict: 'not-supported', sources: ['s1'], note: 'N.', said: '' })
    // The check's own word, where the platform put the verdict right.
    expect(keptOf({ check: 'claims', key: 'l1', result: { statements: [{ ...s('t3', 'not-supported'), said: 'no-source' }] } })).toMatchObject({ look: [{ said: 'no-source' }] })
    expect([kept.missed, kept.unlisted, kept.title, kept.model, kept.day, kept.old, kept.sources]).toEqual([[{ at: 't6', section: 'practice', text: 'Left out.' }], 4, 'Days', 'outside-ai', '28 December 2026', false, [{ id: 's1', title: 'A guide', publisher: 'A body' }]])
  })

  it('the review: the lowest area first, each finding with its places and what to do', () => {
    const kept = keptOf({
      check: 'academic', key: 'course', title: '', model: 'm', at: '2026-12-28T09:10:00Z', old: true,
      result: { overall: 'In short.', lowest: 2, areas: [{ area: 'depth', score: 4, findings: [] }, { area: 'outcomes', score: 2, findings: [{ where: ['l1', 'course'], problem: 'P.', suggestion: 'S.' }] }] },
    }) as KeptCheck & { check: 'academic' }
    expect(kept.areas.map(a => [a.area, a.score])).toEqual([['outcomes', 2], ['depth', 4]])
    expect(kept.areas[0].findings).toEqual([{ where: ['l1', 'course'], problem: 'P.', suggestion: 'S.' }])
    expect([kept.title, kept.overall, kept.old]).toEqual([W.courseName, 'In short.', true])
    expect(W.places(['l1', 'course'])).toBe('l1, the whole course')
  })

  // NZZZZZZZO (F): an open check went on showing itself after the lesson above it was written again.
  it('an open check says that its text changed as soon as the stage knows it', () => {
    const claims = keptOf({ check: 'claims', key: 'l1', old: false, sources: [{ id: 's1', title: 'A', publisher: '' }], result: { statements: [] } }) as KeptCheck
    expect(stillReading(claims, view())).toBe(claims)
    const changed = { ...view(), lessons: view().lessons.map(l => ({ ...l, state: 'old' as const })) }
    expect(stillReading(claims, changed)).toEqual({ ...claims, old: true, sources: [] })
    expect(stillReading(keptOf({ check: 'academic', key: 'course', old: false, result: {} }), view())?.old).toBe(true)
    expect([stillReading(null, view()), stillReading(claims, null)]).toEqual([null, claims])
  })

  it('is none for an answer that is not one', () => {
    for (const body of [null, {}, { key: 'l1' }, { result: {} }, { error: W.notKept }]) expect(keptOf(body)).toBeNull()
  })

  it('every verdict and every area the engine can give has a name on the screen', async () => {
    const { CLAIMS_VERDICTS } = await import('@/lib/content-engine/quality-checks')
    const { ACADEMIC_AREAS } = await import('@/lib/content-engine/packs/academic')
    expect(CLAIMS_VERDICTS.length).toBe(5)
    expect(ACADEMIC_AREAS.length).toBe(10)
    for (const v of CLAIMS_VERDICTS) expect([v, typeof W.verdicts[v]]).toEqual([v, 'string'])
    for (const a of ACADEMIC_AREAS) expect([a, typeof W.areas[a]]).toEqual([a, 'string'])
  })
})

describe('the screen itself', () => {
  const STAGE = readFileSync(join(process.cwd(), 'components/course-planner/QualityStage.tsx'), 'utf8')

  // The owner's decision D1149: a check runs only when he presses, and the cost is shown first.
  it('asks the platform\'s AI once a press, never by itself and never in a loop', () => {
    expect(STAGE.match(/qualityBodies\.step\(/g)?.length).toBe(1)
    expect(STAGE).not.toMatch(/\b(while|for) ?\(|setInterval|setTimeout/)
    expect(STAGE.match(/void run\(/g)?.length).toBe(4)
    for (const press of ['onClick={() => void run(s)}', "onClick={e => { if ((outside?.answer ?? '').trim() === '') void run(null); else askAct(() => void run(null), e.currentTarget, { text: W.pasteAsk,", 'onClick={e => askAct(() => void run(s, true), e.currentTarget']) expect(STAGE).toContain(press)
    expect(STAGE).toContain("fail(answer.kind === 'again' ? W.againNeeded : answer.message)")
    expect(W.againNeeded).toContain('it is not asked again by itself')
    // The most a press can cost stands beside its own button: a first check, a check made again and the check in hand.
    expect(STAGE.split('{W.upTo(cost)}').length - 1).toBe(2)
    expect(STAGE).toContain('{W.upTo(handCost)}')
    expect(STAGE).toContain('buttons(COURSE, view.review.state, view.review.cost, view.review.why)')
  })

  it('the second way never asks the platform\'s AI', () => {
    const second = STAGE.slice(STAGE.indexOf('const onShowPrompt = async'), STAGE.indexOf('const change = async'))
    expect(second).toContain('qualityBodies.prompt(')
    expect(second).toContain('qualityBodies.answer(')
    expect(second).not.toContain('qualityBodies.step(')
    expect(second).not.toContain('run(')
    // It still works when the design's requests are used up: its button is never off for that.
    expect(STAGE).toContain('disabled={off || why !== \'\'} aria-label={W.showPromptOf(s.title)} onClick={() => void onShowPrompt(s)}')
    expect(STAGE).toContain('disabled={off || view?.spent || why !== \'\'} aria-label={s.check === \'claims\' ? W.checkOf(s.title) : W.review} onClick={() => void run(s)}')
  })

  it('the name a voice user says holds the words the button shows', () => {
    for (const [shown, name] of [[W.check, W.checkOf('T')], [W.again, W.againOf('T')], [W.read, W.readOf('T')], [W.showPrompt, W.showPromptOf('T')]]) expect([name, name.startsWith(shown)]).toEqual([name, true])
  })

  it('signs only with a name, for exactly the state on the page, after the question', () => {
    expect(STAGE).toContain('{view.ready && !(view.signoff?.current) && (')
    expect(STAGE).toContain('disabled={off || signer.length < 2} onClick={e => askAct(() => void change(qualityBodies.sign(courseId, view.state, signer), W.signed)')
    // The name is typed by the person each time: never filled in, never kept on the device.
    expect(STAGE).toContain("const [name, setName] = useState('')")
    expect(STAGE).toContain('id="cq-name" type="text" autoComplete="off" maxLength={120}')
  })

  // NZZZZZZZO (B): "Continue" and "Show the prompt" emptied the box a pasted answer stood in, in stages 4, 5 and 6.
  // Stage 7 (release B5): both acts ask first and answer in their own part; a live course has nothing else to press.
  it('publishes only a signed course as it stands, after a question, and stands still while it is live', () => {
    expect(STAGE).toContain('view.ready && view.signoff?.current ? (')
    expect(STAGE).toContain("onClick={e => askAct(() => void change(qualityBodies.publish(courseId, view.state), W.published, false, PUBLISH).then(onChanged), e.currentTarget, { text: words ? W.partAsk(words.toLowerCase()) : W.publishAsk, go: W.publish, stay: W.notYet, after: 'cq-publish' }, PUBLISH)}")
    expect(STAGE).toContain("onClick={e => askAct(() => void change(qualityBodies.unpublish(courseId), W.unpublished, false, PUBLISH).then(onChanged), e.currentTarget, { text: W.unpublishAsk, go: W.unpublish, stay: W.keepIt, danger: true, after: 'cq-publish' }, PUBLISH)}")
    expect(STAGE).toContain('const off = locked || busy !== null || live || typed')
    expect(STAGE).toContain('disabled={keepLocked || busy !== null || typed} aria-label={W.readOf(s.title)}')
    expect(STAGE).toContain('{message && message.at !== PUBLISH && said(message)}')
    expect(STAGE).toContain('{message?.at === PUBLISH && said(message)}')
    expect(STAGE).toContain('forget([PLACE, PUBLISH])')
    expect(W.publishHelp).toContain('the name of that person is not shown')
    expect(W.publishHelp).toContain('that what its lessons say with a source was checked against that source, and that a person signed it off')
  })

  it('a pasted answer is never lost without a question, in any of the three stages', () => {
    for (const [file, act] of [['LessonsStage.tsx', 'write(false)'], ['AssessmentsStage.tsx', 'make(null)'], ['QualityStage.tsx', 'run(null)']]) {
      const text = readFileSync(join(process.cwd(), 'components/course-planner', file), 'utf8')
      expect([file, text.includes(`if ((outside?.answer ?? '').trim() === '') void ${act}; else askAct(() => void ${act}, e.currentTarget, { text: `)]).toEqual([file, true])
      expect([file, text.includes("setOutside(o => ({ job, prompt, answer: o?.job === job ? o.answer : '' }))")]).toEqual([file, true])
      // NZZZZZZZQ (D): cancelling names the paste that goes with it, no other act empties the box, and a dead box says so.
      expect([file, text.includes("Ask + ((outside?.answer ?? '').trim() === '' ? '' : ` ${PW.pasteGoes}`)")]).toEqual([file, true])
      expect([file, /ends = false(, at\?: 'publish')?\) => \{/.test(text), text.includes('if (ends) setOutside(null)'), text.split('ancelled, true), e.currentTarget').length - 1]).toEqual([file, true, true, 1])
      expect([file, text.includes('const dead = outside !== null && view !== null && unread === null && busy === null && making?.job !== outside.job'), text.includes('.pasteDead}</p>}'), text.includes('.pasteClose}</button>')]).toEqual([file, true, true, true])
      // (H): a read that failed takes nothing off the page, and a first one can be tried again.
      expect([file, text.includes('    if (found) setView(found)\n'), text.includes('    setView(found)\n    '), text.includes('{PW.loadAgain}</button>')]).toEqual([file, true, false, true])
      // NZZZZZZZS (b), (c), (e): a failed read is said in its own line; it neither replaces the message of the press before it nor calls a living answer dead.
      expect([file, text.includes('.body) : PW.notReadAgain)\n'), text.includes('if (!quiet) setMessage('), text.includes('${encodeURIComponent(courseId)}`, true)\n'), text.split('{again}').length - 1, text.includes('if (got && !found) setMessage(')]).toEqual([file, true, true, true, 2, false])
    }
    // The answer of a check that is no longer in hand cannot be read: its button goes, and the box says so and can be closed.
    expect(STAGE).toContain('const dead = outside !== null && view !== null && unread === null && busy === null && making?.job !== outside.job')
    expect(STAGE).toContain('onClick={() => setOutside(null)}>{W.pasteClose}</button>')
  })

  // NZZZZZZZQ (C), (F), (G)
  it('nothing the check left open is hidden behind a good line', () => {
    expect(STAGE).toContain('{reading.look.length === 0 && reading.missed.length === 0 && reading.aside.length === 0 && <p className="text-inherit mb-3">{W.nothingToLook}</p>}')
    expect(STAGE).toContain('{W.asideTitle(reading.aside.length)}')
    expect(STAGE).toContain('{a.score === 5 && a.findings.length > 0 && ')
    expect(STAGE).toContain('{a.more > 0 && ')
    expect(W.counts({ supported: 3, notSupported: 0, noSource: 0, calculationWrong: 0, missed: 0, aside: 2 })).toBe('3 where the source says it, 0 where it does not, 0 without a source, 2 not judged on purpose')
    const claims = keptOf({ check: 'claims', key: 'l1', title: 'T', model: 'm', at: '2026-12-28', result: { statements: [], aside: [{ at: 't2', text: 'Is it so [s1]?', why: 'no-fact' }], missed: [] } })
    expect(claims).toMatchObject({ aside: [{ at: 't2', text: 'Is it so [s1]?', why: 'no-fact' }] })
    // A check kept before this release has none: nothing breaks.
    expect(keptOf({ check: 'claims', key: 'l1', title: 'T', model: 'm', at: '2026-12-28', result: { statements: [] } })).toMatchObject({ aside: [], missed: [] })
    const f = { where: ['l1'], problem: 'P.', suggestion: 'S.' }
    const review = keptOf({ check: 'academic', key: 'course', model: 'm', at: '2026-12-28', result: { overall: 'O.', areas: [{ area: 'depth', score: 5, findings: [] }, { area: 'overview', score: 5, findings: [f], more: 2 }, { area: 'outcomes', score: 3, findings: [f] }] } })
    expect(review && review.check === 'academic' ? review.areas.map(a => [a.area, a.more]) : null).toEqual([['outcomes', 0], ['overview', 2], ['depth', 0]])
  })
})

it('MW9: the signer confirms what the public page says of him: that he read the course, not only its checks', () => {
  expect(W.signAsk('A Person')).toBe('Sign this course off as A Person? You confirm that you have read the course, its short summaries and its checks, and that you answer for it.')
  // P1Z: the short summaries stand above the name box, with the words that say whose they are.
  expect(qualityOf({ ...STATE, short: [{ key: 'l1', title: 'One', summary: 'What it says.' }, 7] })?.short).toEqual([{ key: 'l1', title: 'One', summary: 'What it says.' }])
  const stage = readFileSync(join(process.cwd(), 'components/course-planner/QualityStage.tsx'), 'utf8'); expect(stage.indexOf('view.short.map(')).toBeGreaterThan(0); expect(stage.indexOf('view.short.map(')).toBeLessThan(stage.indexOf('id="cq-name"'))
  expect(W.signHelp).toMatch(/^The person who signs has read the course and its checks, and answers for it\. The public page of the course says that a person read it and signed it off, and names nobody\. /)
})
