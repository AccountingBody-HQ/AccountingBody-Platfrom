// The box that opens first on a planned course (CW5): what it says is next, what is read and in which order, and that the
// signature always comes before the publishing, for exactly the texts shown.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { QUALITY_WORDING as W } from '@/lib/course-quality/wording'
import ItemReading from './ItemReading'
import OwnerStep from './OwnerStep'
import { ownerStep, partName, readingOf } from './owner-view'
import { qualityOf, type QualityView } from './quality-view'

vi.stubGlobal('React', React)
const lesson = (n: number, live: boolean) => ({ key: `l${n}`, title: `Lesson ${n}`, state: 'fresh', at: '2027-01-01', live })
const BODY = {
  version: 1, lessons: [lesson(1, true), lesson(2, false), lesson(3, false)],
  items: [{ key: 'a1', title: 'Old test', made: true, live: true }, { key: 'a2', title: 'New test', made: true, live: false }, { key: 'a3', title: 'Not made', made: false, live: false }],
  review: { state: 'fresh', lowest: 4 }, ready: true, state: 'stamp-1', short: [{ key: 'l1', title: 'Lesson 2', summary: 'Of another.' }, { key: 'l2', title: 'Lesson 2', summary: 'What it says.' }],
  part: { chapters: ['Start', 'Records', 'Tax', 'Plans'], next: 2, live: 1 }, live: { on: false, address: '/free-courses/small' },
}
const view = (over: Record<string, unknown> = {}): QualityView => qualityOf({ ...BODY, ...over }) as QualityView
const signoff = (current: boolean) => ({ id: 's', signer: 'AB Editorial Team', at: '2027-01-01', current, standing: !current })
const none = () => undefined
const html = (v: QualityView | null, unread = false) => renderToStaticMarkup(createElement(OwnerStep, { apiBase: '/api/x/course-planner', courseId: 'c', title: 'Accounting for Small Businesses', view: v, unread, off: false, onChanged: none, askAct: none, forget: none, questionAt: () => null }))
const SOURCE = readFileSync(path.join(process.cwd(), 'components', 'course-planner', 'OwnerStep.tsx'), 'utf8')
const PLANNER = readFileSync(path.join(process.cwd(), 'components', 'course-planner', 'CoursePlanner.tsx'), 'utf8')

describe('the owner\'s next step', () => {
  it('is one of five things, and a signature that no longer stands is asked for again', () => {
    expect(ownerStep(view())).toBe('read')
    expect(ownerStep(view({ signoff: signoff(false) }))).toBe('read')
    expect(ownerStep(view({ signoff: signoff(true) }))).toBe('publish')
    expect(ownerStep(view({ ready: false }))).toBe('rest')
    expect(ownerStep(view({ ready: false, part: { ...BODY.part, live: 0 } }))).toBe('making')
    expect(ownerStep(view({ live: { on: true, address: '' }, part: { ...BODY.part, next: 1 } }))).toBe('rest')
    expect(ownerStep(view({ live: { on: true, address: '' }, part: { ...BODY.part, next: null, live: 4 } }))).toBe('live')
  })

  it('names what goes out next: the new chapters, not those that visitors have', () => {
    const name = (next: number | null, live: number) => partName(view({ part: { ...BODY.part, next, live } }))
    expect([name(1, 0), name(2, 1), name(3, 1), name(3, 0), name(null, 3), name(null, 2), name(null, 0)]).toEqual(['Chapter 1: Start', 'Chapter 2: Records', 'Chapters 2 to 3', 'Chapters 1 to 3', 'Chapter 4: Plans', 'Chapters 3 to 4', null])
  })

  it('reads the new lessons and then the new tests, in order, and nothing that visitors have or that is not made', () => {
    expect(readingOf(view())).toEqual([
      { kind: 'lesson', key: 'l2', title: 'Lesson 2', summary: 'What it says.' }, { kind: 'lesson', key: 'l3', title: 'Lesson 3', summary: '' }, { kind: 'test', key: 'a2', title: 'New test', summary: '' },
    ])
  })

  it('shows the reading list, the signature and one press when a part is ready', () => {
    const page = html(view({ signoff: signoff(false) }))
    for (const text of [W.ownReady('Chapter 2: Records'), W.ownStart, 'Lesson 2', 'New test', W.ownSignTitle, W.ownNotOpened(3), W.ownGo, 'value="AB Editorial Team"']) expect(page).toContain(text)
    for (const text of ['Old test', 'Not made', 'Lesson 1<', W.ownPublish + '<']) expect(page).not.toContain(text)
    // Without a name nothing can be signed.
    expect(html(view())).toMatch(/<button type="button"[^>]* disabled=""[^>]*>(?:(?!<button).)*Sign and publish<\/button>/)
    expect(page).not.toMatch(/<button type="button"[^>]* disabled=""/)
  })

  it('asks for one press when it is signed, and for none when nothing waits', () => {
    const signed = html(view({ signoff: signoff(true) }))
    expect([signed.includes(W.ownSigned('Chapter 2: Records')), signed.includes('ow-name'), (signed.match(/<button/g) ?? []).length]).toEqual([true, false, 1])
    const rest = html(view({ ready: false }))
    expect([rest.includes(W.ownRest('Chapter 1', 4)), rest.includes('href="/free-courses/small"'), rest.includes('<button')]).toEqual([true, true, false])
    expect(W.ownRest('Chapter 1', 4)).toContain('Chapter 1 of 4 is on the site.'); expect(W.ownRest('Chapters 1 to 2', 4)).toContain('Chapters 1 to 2 of 4 are on the site.')
    const making = html(view({ ready: false, part: { ...BODY.part, live: 0 } }))
    expect([making.includes(W.ownMaking), making.includes('<a ')]).toEqual([true, false])
    expect([html(null).includes(W.ownLoading), html(null, true).includes(W.ownUnread), html(view(), true).includes(W.ownUnread), html(view()).includes(W.ownUnread)]).toEqual([true, true, true, false])
  })

  it('signs first and publishes only after the signature, both for the texts this page shows, and only after the question', () => {
    expect(SOURCE).toContain("const signed = by === null ? '' : await act(qualityBodies.sign(courseId, stamp, by), W.ownLostSign)")
    expect(SOURCE).toContain("const out = signed === '' ? await act(qualityBodies.publish(courseId, stamp), W.ownLostPublish) : signed")
    // No answer is not a refusal: nothing is said to have failed that may have been done (the reading of CW5).
    expect(SOURCE).toContain('catch { return lost }'); expect(SOURCE).toContain('out !== W.ownLostPublish ?')
    for (const said of [W.ownLostSign, W.ownLostPublish]) expect(said).toContain('it is not known whether')
    expect([SOURCE.split('void go(').length - 1, SOURCE.split('askAct(() => void go(view.state, ').length - 1]).toEqual([2, 2])
    // Another text than the one opened is not "opened", and a press that succeeded is not made twice on the same account.
    expect(SOURCE).toContain("if (seen.current !== '') { setOpened([]); setShown(null); forget([PLACE]) }")
    expect(SOURCE).toContain('(view !== null && spent === view)')
  })

  it('a test is read with its right answers, explanations and marking points', () => {
    const page = renderToStaticMarkup(createElement(ItemReading, { item: { key: 'a2', kind: 'quiz', title: 'T', exhibit: { title: 'Ledger', paragraphs: ['Cash 10'] }, questions: [{ text: 'Which?', options: ['One', 'Two'], correct: 1, explanation: 'Because.', modelAnswer: 'So.', markingPoints: ['A point'], lesson: 'L', outcome: 'O', points: 2 }] } }))
    for (const text of ['Ledger', 'Cash 10', 'Which?', 'B. Two (', 'Because.', 'So.', 'A point']) expect(page).toContain(text)
    expect(page).toContain('<li class="font-bold">B. Two')
  })
})

describe('the parts of the planner\'s page (CW5)', () => {
  it('stay on the page while another part is shown, so nothing typed or running is lost', () => {
    for (const [part, tag] of [['own', '<OwnerStep '], ['lessons', '<LessonsStage '], ['items', '<AssessmentsStage '], ['files', '<FilesStage '], ['checks', '<QualityStage ']]) expect([part, new RegExp(`<div hidden=\\{part !== '${part}'\\}>\\s+${tag}`).test(PLANNER)]).toEqual([part, true])
    expect(PLANNER).toContain("<div hidden={part !== 'plan'}>")
  })
  it('open on the next step once a design is approved, and on the plan before that or when the plan is broken', () => {
    expect(PLANNER).toContain("const first: Part = approved && detail?.unusable !== true ? 'own' : 'plan'")
  })
})
