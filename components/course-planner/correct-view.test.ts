// The box that puts a part of a lesson right (release CS5): which part a press means, the body the server reads, and
// what the two stages do with it.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LESSONS_WORDING as W } from '@/lib/course-lessons/wording'
import { QUALITY_WORDING as QW } from '@/lib/course-quality/wording'
import { correctBody, openedOf, rowsFor, savedOf, typedOver } from './correct-view'
import type { LessonText } from './lessons-view'

const LESSON: LessonText = { key: 'l1', title: 'Days', summary: 'A short summary.', started: [], beside: { topics: [], before: '', after: '' }, sections: [
  { id: 'teaching', title: 'The teaching', blocks: [{ type: 'paragraph', text: 'Goods wait.' }, { type: 'list', style: 'bullet', items: ['Count them [s1].', 'Weigh them.'] }] },
] }
const file = (name: string) => readFileSync(join(process.cwd(), 'components/course-planner', name), 'utf8')

describe('the part a press means', () => {
  it('opens a part by its place, by a sentence that stands in it, or the short summary; none is null', () => {
    expect(openedOf(LESSON, { section: 'teaching', block: 0 })).toEqual({ section: 'teaching', block: 0, whole: false, twice: false, was: { text: 'Goods wait.' }, fields: [{ path: 'text', kind: 'text', value: 'Goods wait.' }] })
    expect(openedOf(LESSON, { section: 'teaching', sentence: 'Count them [s1].' })).toMatchObject({ block: 1, was: { 'items.0': 'Count them [s1].', 'items.1': 'Weigh them.' } })
    expect(openedOf(LESSON, { section: 'short-summary', block: 0 })).toMatchObject({ block: 0, whole: true, was: { text: 'A short summary.' } })
    expect([openedOf(LESSON, { section: 'teaching', sentence: 'Gone.' }), openedOf(LESSON, { section: 'teaching', block: 7 }), openedOf(LESSON, { section: 'teaching' }), openedOf(LESSON, { section: 'none', block: 0 })]).toEqual([null, null, null, null])
  })
  it('CS7: says when a sentence stands in more than one part, and opens the first', () => {
    const p = { type: 'paragraph' as const, text: 'Goods wait. Cash does not.' }, l = { ...LESSON, sections: [{ id: 'teaching', title: 'T', blocks: [{ type: 'paragraph' as const, text: 'Other.' }, p, p] }] }
    expect([openedOf(l, { section: 'teaching', sentence: 'Goods wait.' }), openedOf(l, { section: 'teaching', sentence: 'Other.' })].map(o => [o?.block, o?.twice])).toEqual([[1, true], [0, false]])
  })
  it('CS7: what is said after a correction: the assessments and the later lessons that did not follow; of the short summary neither', () => {
    const body = { warnings: ['w', 1], items: ['Quiz', 2], later: true }
    expect([savedOf(body, false), savedOf(body, true), savedOf(null, false)]).toEqual([{ warnings: ['w'], whole: false, items: ['Quiz'], unread: false, later: true }, { warnings: ['w'], whole: true, items: [], unread: false, later: false }, { warnings: [], whole: false, items: [], unread: false, later: false }])
    // P1Z: a look-up that failed is said, and not told as none.
    expect([savedOf({ items: null }, false).unread, savedOf({ items: null }, true).unread]).toEqual([true, false])
    expect([W.correctItems('“Quiz”', true), W.correctItems('“A”, “B”', false).startsWith('Assessments were made from this lesson and did not change: “A”, “B”.')]).toEqual(['An assessment was made from this lesson and did not change: “Quiz”. If the correction changes what is right, make it again (stage 5).', true])
    expect([W.correctEnds(true, false), W.correctEnds(false, true), W.correctEnds(true, true)].map(s => s.split('.')[0])).toEqual(['A check is started and not finished', 'An assessment is started and not finished', 'An assessment and a check are started and not finished'])
    expect(W.correctSavedSummary).toContain('Only the sign-off has to be made again')
  })
  it('sends every text of the part, as it was and as it is now, and knows when something was typed', () => {
    const open = openedOf(LESSON, { section: 'teaching', block: 1 })
    if (!open) throw new Error('no part')
    expect(correctBody('c', 'l1', open, { 'items.1': 'Weigh each.' })).toEqual({ courseId: 'c', action: 'correct', key: 'l1', section: 'teaching', block: 1, was: { 'items.0': 'Count them [s1].', 'items.1': 'Weigh them.' }, now: { 'items.0': 'Count them [s1].', 'items.1': 'Weigh each.' } })
    expect([typedOver(open.fields, {}), typedOver(open.fields, open.was), typedOver(open.fields, { 'items.1': 'x' })]).toEqual([false, false, true])
    expect([rowsFor(''), rowsFor('x'.repeat(200)), rowsFor('x'.repeat(5000))]).toEqual([1, 3, 10])
  })
  it('names every text of a part in plain words', () => {
    expect(['text', 'step', 'debit', 'cell', 'unknown'].map(k => W.correctField(k, 2, 3))).toEqual(['The text', 'Step 2', 'Line 2: debit', 'Row 2, column 3', 'The text'])
  })
})

describe('in the two stages', () => {
  const box = file('CorrectBox.tsx'), four = file('LessonsStage.tsx'), six = file('QualityStage.tsx'), planner = file('CoursePlanner.tsx')
  it('words that are not saved hold the page and turn the stage’s other presses off', () => {
    for (const stage of [four, six]) expect([stage.includes('checked: typed })'), /const off = locked \|\| busy !== null( \|\| live)? \|\| typed/.test(stage)]).toEqual([true, true])
    expect(box).toContain('{typed ? W.correctCloseTyped : W.correctClose}')
    // An answer that never came is not called a failure: the correction may stand.
    expect(box).toContain('setError(W.correctUnsure)')
    expect(W.correctUnsure).toContain('it is not known whether this correction was saved')
  })
  it('a published course offers no correction, and a lesson or a check in hand comes first', () => {
    expect(four).toContain('{!shut && <button type="button" className={BUTTON} style={C.idle} aria-pressed={correcting} disabled={off || making !== null}')
    expect(four).toContain('{!shut && making && <p className="text-xs mb-2" style={C.muted}>{W.correctWaits}</p>}')
    expect(six).toContain("if (live || reading?.check !== 'claims' || view?.lessons.find(l => l.key === key)?.live) return null")
    expect(six).toContain('disabled={off || making !== null} aria-label={LW.correctSentenceNamed(l.text)}')
  })
  it('stage 6 offers it beside each sentence to look at, not beside those the source says, and the help names the press', () => {
    expect(six.split('correct(m, reading.key)').length - 1).toBe(2)
    expect(six).toContain('.map(l => line(l, reading.key))}</ul>')
    expect(six).toContain('{reading.fine.map(l => line(l))}</ul>')
    for (const v of ['not-supported', 'calculation-wrong', 'no-source']) expect(QW.verdictHelp[v]).toContain(`“${W.correctPart}” below the sentence`)
  })
  it('a correction in one stage is read again by the others', () => {
    expect(six).toContain('onCorrected(); void load().then(onChanged)')
    expect(planner).toContain('tick={correctedTick} onHeld={setLessonsHeld}')
    expect(four).toContain('if (seen.current === tick) return')
    // CS7: words that are not saved outlive it, and the box of each stage has names of its own.
    expect(four).toContain('if (!typedNow.current) { setReading(null); setCorrecting(false); setPart(null); setPut(null) }')
    expect([four.includes('place="cl"'), six.includes('place="cq"'), /id="cc-|'cc-/.test(box), box.includes('const id = `${place}-cc-'), box.includes('<h4 id={`${place}-cc-title`}'), box.includes('aria-labelledby={`${place}-cc-title`}')]).toEqual([true, true, false, true, true, true])
    expect(box).toContain('{open?.twice && ')
    expect(box).toContain('{open && !open.whole && started.length > 0 && ')
    expect(box).toContain('{saved.whole ? W.correctSavedSummary : W.correctSaved}')
    expect(box).toContain('onSaved(savedOf(body, open.whole))')
  })
})
