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
    expect(offWhy(view, view.items[0])).toBe('It cannot be made yet: no date.')
    expect(offWhy(view, view.items[1])).toBe('')
    // The design's requests are used: the platform's AI is not asked, and the row says which button still works.
    const spent = { ...view, spent: true }
    expect(offWhy(spent, spent.items[1])).toBe(W.spentRow)
    expect(offWhy(spent, spent.items[2])).toBe(W.spentRow)
    expect(offWhy(spent, spent.items[0])).toBe('It cannot be made yet: no date.')
    expect(W.spentRow).toBe('The platform’s AI is not asked again for this design: its requests are used. “Show the prompt for this item” still works.')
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
    expect(STAGE).toContain('{!making && offWhy(view, item) !== \'\' && <span className="text-xs w-full" style={C.warning}>{offWhy(view, item)}</span>}')
    expect(STAGE).toContain("{W.stateOld(item.state === 'made' && item.blocked === '')}")
    expect(STAGE).toContain("      const item = target ?? nextItem(view)\n      const started = item ? await send(request('POST', assessmentBodies.start(courseId, item.key, again))) : null\n")
    expect(STAGE).not.toContain('item.missing.length > 0')
    expect(W.showPromptOf('Terms')).toBe('Show the prompt for “Terms”')
  })

  it('a row says its item\'s state in the tool\'s words', () => {
    expect(rowWords(row())).toBe(W.stateReady)
    expect(rowWords(row({ state: 'made', questions: 9, score: 92 }))).toBe('made: 9 questions, score 92')
    expect(rowWords(row({ state: 'made', questions: 1, score: 80 }))).toBe('made: 1 question, score 80')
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
