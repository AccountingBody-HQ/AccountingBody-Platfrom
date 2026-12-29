import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ASSESSMENTS_WORDING as W } from '@/lib/course-assessments/wording'
import { assessmentAnswerOf, assessmentBodies, assessmentErrorOf, assessmentsOf, itemTextOf, markingPointsOf, nextItem, offWhy, optionLetter, rowWords, type AssessmentsView, type ItemRow } from './assessments-view'

const row = (over: Partial<ItemRow> = {}): ItemRow => ({ key: 'a1', kind: 'quiz', title: 'Terms', outcomes: 1, state: 'ready', missing: [], questions: 0, score: 0, old: false, blocked: '', ...over })
const STATE = {
  version: 3,
  items: [row({ state: 'made', questions: 9, score: 92, old: true }), row({ key: 'a2', kind: 'exercise', title: 'Ratios', outcomes: 2, state: 'waiting', missing: ['Lesson 3: Inventory days'] }), row({ key: 'a3', kind: 'case', title: 'Advise' })],
  made: 1, drafts: 2, earlier: 1,
  making: { job: 'j1', key: 'a3', problems: ['One.'], waits: true, why: 'Why it waits.' },
  spent: false, limit: 9, used: 4, unread: 1, costMissing: true, stale: true, staleCost: '$0.12', date: '2026-11-30', estimates: { one: '$0.15', most: '$0.75' },
}

describe('the request bodies are exactly what the server reads', () => {
  it('names the action and only the fields it takes', () => {
    expect(assessmentBodies.start('c', 'a1')).toEqual({ courseId: 'c', action: 'start', key: 'a1' })
    expect(assessmentBodies.start('c', 'a1', true)).toEqual({ courseId: 'c', action: 'start', key: 'a1', again: true })
    expect(assessmentBodies.step('c', 'j')).toEqual({ courseId: 'c', action: 'step', job: 'j' })
    expect(assessmentBodies.prompt('c', 'j')).toEqual({ courseId: 'c', action: 'prompt', job: 'j' })
    expect(assessmentBodies.answer('c', 'j', 'text')).toEqual({ courseId: 'c', action: 'answer', job: 'j', text: 'text' })
    expect(assessmentBodies.cancel('c', 'j')).toEqual({ courseId: 'c', action: 'cancel', job: 'j' })
    expect(assessmentBodies.remove('c', 'a2')).toEqual({ courseId: 'c', action: 'remove', key: 'a2' })
    expect(assessmentBodies.clear('c', 3)).toEqual({ courseId: 'c', action: 'clear', drafts: 3 })
  })
})

describe('the stage\'s state as the server gave it', () => {
  it('is read field by field, with a tax date in words', () => {
    expect(assessmentsOf(STATE)).toEqual({ ...STATE, date: '30 November 2026' })
  })

  it('is none for an answer that is not a state', () => {
    for (const body of [null, 'x', [], {}, { error: W.noDesign }, { version: 1 }, { items: [] }, { version: '1', items: [] }]) expect(assessmentsOf(body)).toBeNull()
  })

  it('takes nothing on trust: odd fields fall to nought, and an item in a state it does not know waits', () => {
    const odd = assessmentsOf({ version: 1, items: [{ key: 'a1', state: 'finished', missing: ['x', 7], questions: -2, score: 'high', old: 'yes' }, 'a2'], made: 1.5, making: { job: '' }, spent: 'yes', limit: null, estimates: 'none', date: '2026-13-45' }) as AssessmentsView
    expect(odd).toEqual({
      version: 1, items: [{ key: 'a1', kind: '', title: '', outcomes: 0, state: 'waiting', missing: ['x'], questions: 0, score: 0, old: false, blocked: '' }], made: 0, drafts: 0, earlier: 0, making: null, spent: false, limit: 0, used: 0, unread: 0,
      costMissing: false, stale: false, staleCost: '', date: '', estimates: { one: '', most: '' },
    })
  })

  it('the first item that can be made is the one the outside way starts', () => {
    const view = assessmentsOf(STATE) as AssessmentsView
    expect(nextItem(view)?.key).toBe('a3')
    expect(nextItem({ ...view, items: view.items.filter(i => i.state !== 'ready') })).toBeNull()
  })

  // FINDINGS NZZZZZZZG (5): what stops an item is read from the server and said beside its buttons.
  it('an item that cannot be made says so: it is not the one the outside way starts, and its row gives the cause', () => {
    const view = assessmentsOf({ ...STATE, making: null, items: [row({ blocked: 'It cannot be made yet: no date.' }), row({ key: 'a2' }), row({ key: 'a3', state: 'made', questions: 3, score: 90, blocked: 7 as unknown as string })] }) as AssessmentsView
    expect(view.items.map(i => i.blocked)).toEqual(['It cannot be made yet: no date.', '', ''])
    expect(nextItem(view)?.key).toBe('a2')
    expect(rowWords(view.items[0])).toBe(W.stateBlocked)
    expect(W.stateBlocked).toBe('cannot be made yet')
    // NZZZZZZZH (3): 'yet' is said only where waiting or writing a lesson helps; a prompt that cannot be built needs a new design.
    expect(rowWords(row({ blocked: W.blockedUnread }))).toBe(W.stateBlockedFor)
    expect(W.stateBlockedFor).toBe('cannot be made')
    expect(W.blockedUnread).toBe('It cannot be made: its prompt cannot be built from the approved design as it stands. Make and approve a new design (stage 3).')
    expect(offWhy(view, view.items[0])).toBe('It cannot be made yet: no date.')
    expect(offWhy(view, view.items[1])).toBe('')
    // The design's requests are used: the platform's AI is not asked, and the row says which button still works.
    const spent = { ...view, spent: true }
    // NZZZZZZZH (3): that the requests are used is said ONCE, above the list, not on every row.
    expect(offWhy(spent, spent.items[1])).toBe('')
    expect(offWhy(spent, spent.items[2])).toBe('')
    expect(offWhy(spent, spent.items[0])).toBe('It cannot be made yet: no date.')
    expect('spentRow' in W).toBe(false)
    expect(W.spentAll(21)).toBe('The assessments of this design have used their 21 requests to the platform’s AI, so it is not asked to make an item again. “Show the prompt for this item” still works for every item.')
    // An item that waits for its lessons, or is published, has no button to explain.
    expect(offWhy(spent, row({ state: 'waiting', missing: ['Lesson 3: A'] }))).toBe('')
    expect(offWhy(spent, row({ state: 'published' }))).toBe('')
  })

  // The screen itself: no button is on when its press must fail, each off button has its reason beside it, and the outside way can choose its item.
  it('the stage: a blocked item\'s buttons are off with the cause beside them, and each row can show its own prompt', () => {
    const STAGE = readFileSync(join(process.cwd(), 'components/course-planner/AssessmentsStage.tsx'), 'utf8')
    expect(STAGE).toContain("disabled={off || view.spent || item.blocked !== ''} onClick={() => void make(item)}>")
    expect(STAGE).toContain("disabled={off || item.blocked !== ''} aria-label={W.showPromptOf(item.title)} onClick={() => void onShowPrompt(item)}>{W.showPrompt}</button>")
    expect(STAGE).toContain("disabled={off || view.spent || item.blocked !== ''} onClick={e => askAct(() => void make(item, true), e.currentTarget, { text: W.makeAgainAsk(item.title)")
    // A kept item is made again by a paste only after the same question as by the platform's AI.
    expect(STAGE).toContain("disabled={off || item.blocked !== ''} aria-label={W.showPromptOf(item.title)} onClick={e => askAct(() => void onShowPrompt(item, true), e.currentTarget, { text: W.makeAgainAsk(item.title), go: W.showPrompt, stay: W.keepIt, after: 'ca-status' }, PLACE)}>{W.showPrompt}</button>")
    expect(STAGE).toContain('{!making && offWhy(view, item) !== \'\' && <span className="text-xs w-full" style={C.warningText}>{offWhy(view, item)}</span>}')
    expect(STAGE).toContain("{W.stateOld(item.state === 'made' && item.blocked === '')}")
    expect(STAGE).toContain("      const item = target ?? nextItem(view)\n      const started = item ? await send(request('POST', assessmentBodies.start(courseId, item.key, again))) : null\n")
    expect(STAGE).not.toContain('item.missing.length > 0')
    // NZZZZZZZH (1): the name a voice user says holds the words the button shows.
    expect(W.showPromptOf('Terms')).toBe('Show the prompt for this item: Terms')
    expect(W.showPromptOf('Terms').startsWith(W.showPrompt)).toBe(true)
    // NZZZZZZZH (1), the true fault: the outside box is on the page whenever a prompt is held, and the focus goes to the prompt when BOTH are there.
    expect(STAGE).toContain('          {(making || next || outside) && (\n')
    expect(STAGE).toContain('  const boxShown = Boolean(making || next || outside)\n')
    expect(STAGE).toContain("  useEffect(() => { if (outsideJob && boxShown) document.getElementById('ca-prompt')?.focus() }, [outsideJob, boxShown])\n")
    expect(STAGE).not.toContain('{(making || next) && (')
    // The requests-used sentence stands once above the list, whether items are left to make or not.
    expect(STAGE).toContain('{view.spent && <p className={`${NOTE} mb-3`} style={C.warning}>{view.made < view.items.length ? W.designSpent(view.limit) : W.spentAll(view.limit)}</p>}')
    // The owner's picture (19:14, 27 Dec 2026): a long 'waits for' line squeezed an item's title into a narrow column. The title keeps a width of its own; the line goes below it.
    expect(STAGE).toContain('<span className="text-xs text-white break-words w-full sm:w-auto sm:flex-1 sm:min-w-[20rem]">{item.title}</span>')
    expect(STAGE).not.toContain('min-w-0 sm:w-auto sm:flex-1">{item.title}')
    // The owner (19:17, 27 Dec 2026) read the count as if the platform's AI were the only way: the line says whose limit it is and that the other way has none.
    expect(W.requestsUsed(0, 21)).toBe('Requests to the platform’s AI used for the assessments of this design: 0 of 21. This limit is the platform’s AI’s only: “Show the prompt for this item” (an outside AI, its answer pasted here) costs nothing and has no limit.')
    // The count stands ABOVE this line on this screen: the sentence names no place.
    expect(W.unreadRecords(2)).toBe('2 records of an assessment’s making for this course could not be read, so their requests are not in the count of requests used.')
    expect(W.unreadRecords(1)).toBe('1 record of an assessment’s making for this course could not be read, so its requests are not in the count of requests used.')
  })

  it('a row says its item\'s state in the tool\'s words', () => {
    expect(rowWords(row())).toBe(W.stateReady)
    expect(rowWords(row({ state: 'made', questions: 9, score: 92 }))).toBe('made: 9 questions, quality score 92 of 100')
    expect(rowWords(row({ state: 'made', questions: 1, score: 80 }))).toBe('made: 1 question, quality score 80 of 100')
    expect(rowWords(row({ state: 'published', questions: 9 }))).toBe(W.statePublished)
    expect(rowWords(row({ state: 'waiting', missing: ['Lesson 3: Inventory days'] }))).toBe('waits for the lesson: Lesson 3: Inventory days.')
    expect(rowWords(row({ state: 'waiting', missing: ['Lesson 3: A', 'Lesson 4: B'] }))).toBe('waits for the lessons: Lesson 3: A; Lesson 4: B.')
  })
})

describe('what a step or a pasted answer answered', () => {
  it('saved, with what was kept', () => {
    expect(assessmentAnswerOf(true, { state: 'saved', key: 'a1', questions: 9, score: 91, warnings: ['Note.', 3] })).toEqual({ kind: 'saved', questions: 9, score: 91, warnings: ['Note.'] })
  })

  it('ONLY a success that says "retry" goes on; everything else stops with a sentence', () => {
    expect(assessmentAnswerOf(true, { state: 'running', retry: true, problems: ['One.'] })).toEqual({ kind: 'again', problems: ['One.'] })
    expect(assessmentAnswerOf(false, { state: 'waiting', error: W.waitsTries, problems: ['One.'] })).toEqual({ kind: 'stopped', message: W.waitsTries, problems: ['One.'] })
    expect(assessmentAnswerOf(false, { state: 'running', retry: true, error: W.aiFailed })).toEqual({ kind: 'stopped', message: W.aiFailed, problems: [] })
    expect(assessmentAnswerOf(false, { state: 'saved' })).toEqual({ kind: 'stopped', message: W.somethingWrong, problems: [] })
    expect(assessmentAnswerOf(true, { state: 'running' })).toEqual({ kind: 'stopped', message: W.somethingWrong, problems: [] })
    expect(assessmentAnswerOf(true, null)).toEqual({ kind: 'stopped', message: W.somethingWrong, problems: [] })
  })

  it('an error is the server\'s sentence, or the tool\'s own when there is none', () => {
    expect([assessmentErrorOf({ error: 'A sentence.' }), assessmentErrorOf({}), assessmentErrorOf(null), assessmentErrorOf({ error: 'Request failed with 500' }), assessmentErrorOf({ error: 7 })]).toEqual(['A sentence.', W.somethingWrong, W.somethingWrong, W.somethingWrong, W.somethingWrong])
  })
})

describe('a kept item as the screen reads it', () => {
  const ITEM = {
    key: 'a3', kind: 'case', title: 'Advise the owner',
    exhibit: { title: 'A slow month', text: 'First paragraph.\nSame paragraph.\n\n  \nSecond <b>paragraph</b>.' },
    questions: [
      { text: 'Which one?', options: ['One', 'Two', 'Three', 'Four'], correct: 2, explanation: 'Because.', modelAnswer: '', markingPoints: '', lesson: 'l7', outcome: 'o4', points: 2 },
      { text: 'Prepare it.', options: [], correct: null, explanation: '', modelAnswer: 'The answer.', markingPoints: '- One point.\n-  Two points.\n\nThree.', lesson: 'l8', outcome: 'o4', points: 3 },
    ],
  }

  it('its exhibit is paragraphs of plain text (a tag in it is text, never markup), its questions in order', () => {
    const item = itemTextOf(ITEM)
    expect(item?.exhibit).toEqual({ title: 'A slow month', paragraphs: ['First paragraph.\nSame paragraph.', 'Second <b>paragraph</b>.'] })
    expect(item?.questions).toEqual([
      { text: 'Which one?', options: ['One', 'Two', 'Three', 'Four'], correct: 2, explanation: 'Because.', modelAnswer: '', markingPoints: [], lesson: 'l7', outcome: 'o4', points: 2 },
      { text: 'Prepare it.', options: [], correct: null, explanation: '', modelAnswer: 'The answer.', markingPoints: ['One point.', 'Two points.', 'Three.'], lesson: 'l8', outcome: 'o4', points: 3 },
    ])
  })

  it('is none for an answer that is not an item, and holds no exhibit when none came', () => {
    for (const body of [null, {}, { key: 'a1' }, { questions: [] }, { key: '', questions: [] }, { error: W.itemNotFound }]) expect(itemTextOf(body)).toBeNull()
    expect(itemTextOf({ key: 'a1', kind: 'quiz', title: 'T', exhibit: null, questions: [{ correct: 7 }, { correct: 1.5 }, 'x'] })).toEqual({
      key: 'a1', kind: 'quiz', title: 'T', exhibit: null,
      questions: [{ text: '', options: [], correct: null, explanation: '', modelAnswer: '', markingPoints: [], lesson: '', outcome: '', points: 0 }, { text: '', options: [], correct: null, explanation: '', modelAnswer: '', markingPoints: [], lesson: '', outcome: '', points: 0 }],
    })
  })

  it('marking points are the lines without their marks; options are lettered A to D', () => {
    expect(markingPointsOf('- A.\n- B.')).toEqual(['A.', 'B.'])
    expect(markingPointsOf('')).toEqual([])
    expect(markingPointsOf('A well-known point - with a dash.')).toEqual(['A well-known point - with a dash.'])
    expect([0, 1, 2, 3, 4].map(optionLetter)).toEqual(['A', 'B', 'C', 'D', ''])
  })
})
