// The planner's stage 4 (the lessons release, B3): what the screen reads from the server's answers, and the
// rules of the screen and of the two admin reads, held to their source.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getAdminPath } from '@/lib/middleware-logic'
import { LESSONS_WORDING as W } from '@/lib/course-lessons/wording'
import { lastWritten, lessonAnswerOf, lessonBodies, lessonErrorOf, lessonTextOf, lessonsOf, nextLesson, promptTextOf } from './lessons-view'

const file = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const STAGE = file('components/course-planner/LessonsStage.tsx')
const PLANNER = file('components/course-planner/CoursePlanner.tsx')

const STATE = {
  version: 2, chapters: [{ id: 'c1', title: 'One' }], written: 1,
  lessons: [{ key: 'l1', chapter: 'c1', title: 'Alpha', state: 'written', words: 900, score: 92 }, { key: 'l2', chapter: 'c1', title: 'Beta', state: 'next', words: 0, score: 0 }, { key: 'l3', chapter: 'c1', title: 'Gamma', state: 'odd' }],
  making: { job: 'j1', key: 'l2', problems: ['p'], waits: true }, estimates: { one: '$0.15', all: '$0.31', most: '$1.20' },
}

describe('the cost sentence of stage 4', () => {
  it('names the lessons still to write only when there is more than one', () => {
    expect(W.stageHelp('$0.15', '$0.60', 4, '$2.40')).toContain('about $0.15; the 4 still to write about $0.60. If the AI')
    for (const left of [1, 0]) expect(W.stageHelp('$0.15', '$0.15', left, '$2.40')).toContain('about $0.15. If the AI')
    expect(W.writeAgain).toBe('Write the last written lesson again')
  })
})

describe('what the screen reads', () => {
  it('reads the stage\'s state, and nothing from an answer that is not one', () => {
    const v = lessonsOf(STATE)
    expect(v).toMatchObject({ version: 2, written: 1, making: { job: 'j1', key: 'l2', problems: ['p'], waits: true }, estimates: { one: '$0.15', all: '$0.31', most: '$1.20' } })
    expect(v?.lessons.map(l => l.state)).toEqual(['written', 'next', 'later'])
    expect([nextLesson(v!)?.key, lastWritten(v!)?.key]).toEqual(['l2', 'l1'])
    expect([lessonsOf(null), lessonsOf({ error: W.noDesign }), lessonsOf({ lessons: [] }), lessonsOf({ ...STATE, making: { key: 'l2' } })?.making]).toEqual([null, null, null, null])
    const none = lessonsOf({ ...STATE, written: 0, lessons: STATE.lessons.map(l => ({ ...l, state: 'later' })) })
    expect([nextLesson(none!), lastWritten(none!)]).toEqual([null, null])
  })

  it('ONLY a 200 with "retry" asks again: a 422, a 409, a 502 and an unknown answer each stop the loop', () => {
    expect(lessonAnswerOf(true, { state: 'saved', number: 3, total: 12, warnings: ['w'] })).toEqual({ kind: 'saved', number: 3, total: 12, warnings: ['w'] })
    expect(lessonAnswerOf(true, { state: 'running', retry: true, problems: ['p'] })).toEqual({ kind: 'again', problems: ['p'] })
    expect(lessonAnswerOf(false, { state: 'waiting', error: W.waitsTries, problems: ['p'] })).toEqual({ kind: 'stopped', message: W.waitsTries, problems: ['p'] })
    expect(lessonAnswerOf(false, { state: 'running', retry: true, error: W.aiFailed })).toEqual({ kind: 'stopped', message: W.aiFailed, problems: [] })
    expect(lessonAnswerOf(true, { state: 'running' })).toEqual({ kind: 'stopped', message: W.somethingWrong, problems: [] })
    expect([lessonAnswerOf(false, null).kind, lessonAnswerOf(true, 'x').kind, lessonErrorOf({ error: 'Request failed (500)' })]).toEqual(['stopped', 'stopped', W.somethingWrong])
  })

  it('sends exactly the shapes the server reads', () => {
    expect([lessonBodies.start('c', 'l1'), lessonBodies.start('c', 'l2', true), lessonBodies.step('c', 'j'), lessonBodies.prompt('c', 'j'), lessonBodies.answer('c', 'j', 't'), lessonBodies.cancel('c', 'j'), lessonBodies.remove('c', 'l2'), lessonBodies.clear('c', 2)]).toEqual([
      { courseId: 'c', action: 'start', key: 'l1' }, { courseId: 'c', action: 'start', key: 'l2', again: true }, { courseId: 'c', action: 'step', job: 'j' }, { courseId: 'c', action: 'prompt', job: 'j' },
      { courseId: 'c', action: 'answer', job: 'j', text: 't' }, { courseId: 'c', action: 'cancel', job: 'j' }, { courseId: 'c', action: 'remove', key: 'l2' }, { courseId: 'c', action: 'clear', written: 2 },
    ])
  })

  it('reads a written lesson and a prompt, and nothing else as one', () => {
    expect(lessonTextOf({ key: 'l1', title: 'Alpha', sections: [{ title: 'Where we are', blocks: [{ type: 'paragraph', text: 'x' }] }] })).toEqual({ key: 'l1', title: 'Alpha', sections: [{ title: 'Where we are', blocks: [{ type: 'paragraph', text: 'x' }] }] })
    expect([lessonTextOf({ error: W.lessonNotFound }), lessonTextOf({ key: '', sections: [] }), promptTextOf({ prompt: 'P' }), promptTextOf({ prompt: '' }), promptTextOf({ error: 'x' })]).toEqual([null, null, 'P', null, null])
  })
})

describe('the rules of the screen, held to its source', () => {
  it('every text is the lessons tool\'s wording; a lesson is shown from its blocks, never as HTML; nothing is kept on the device', () => {
    expect(STAGE).not.toMatch(/dangerouslySetInnerHTML|localStorage|sessionStorage|indexedDB|document\.cookie|window\.confirm/)
    expect(STAGE).toContain('<NotePreview sections={reading.sections} />')
    expect(STAGE.match(/>[A-Z][a-z]+ [a-z]+[^<{]*</g) ?? []).toEqual([])
    for (const name of ['stageTitle', 'stageHelp', 'frozenNote', 'writeNext', 'writeAll', 'continueLesson', 'pauseAll', 'cancelLesson', 'outsideHelp', 'showPrompt', 'checkAnswer', 'removeLast', 'clearAll', 'writeAgain', 'keepThem', 'answerRefused', 'lessonSaved', 'allWritten']) expect(STAGE, name).toContain(`W.${name}`)
  })

  it('holds work by MH3\'s one rule, and tells the planner; the planner counts it and locks the stage while its plan is unsaved', () => {
    expect(STAGE).toContain("const held = holdsWork({ answer: outside?.answer, running: busy === 'writing' })")
    expect(STAGE).toContain('useEffect(() => { onHeld(held) }, [held, onHeld])')
    expect(STAGE).toContain('useEffect(() => () => onHeld(false), [onHeld])')
    expect(PLANNER).toContain(" || busy === 'finding' || lessonsHeld\n")
    expect(PLANNER).toContain("<LessonsStage apiBase={apiBase} courseId={detail.id} approved={detail.versions.some(v => v.state === 'approved')} locked={locked || blocked} onHeld={setLessonsHeld}")
    expect(PLANNER).toContain('{detail?.frozen && <p className="text-xs mb-4" style={C.warning}>{LW.frozenNote}</p>}')
  })

  it('the loop asks again only on "again", stops on anything else, and "Continue" is off while the lesson waits for a paste', () => {
    expect(STAGE).toContain("if (answer.kind === 'stopped') { fail(answer.message); break }")
    expect(STAGE).toContain('if (!saved || !all) break')
    expect(STAGE).toContain('disabled={off || making.waits} onClick={() => void write(false)}')
    // A pasted answer that is refused stays in its box.
    expect(STAGE).toContain('if (prompt) setOutside({ ...outside, prompt })')
  })

  it('each of the three acts that discard a written lesson asks on the page first, "Keep them" first and focused, with the number', () => {
    expect(STAGE).toContain('<QuestionBox key={confirming} small from={pressed.current} onStay={() => setConfirming(null)}')
    expect(STAGE.indexOf('<button type="button" autoFocus className={BUTTON} style={C.active} disabled={off} onClick={() => setConfirming(null)}>{W.keepThem}</button>')).toBeGreaterThan(0)
    expect(STAGE.indexOf('{W.keepThem}')).toBeLessThan(STAGE.indexOf('{W.againConfirm}'))
    expect(STAGE).toContain('lessonBodies.clear(courseId, view.written)')
    expect([W.clearHelp(1), W.clearConfirm(3)]).toEqual(['This deletes all 1 written lesson of this course for good. The plan, the design, the sources and the record of what the lessons cost are kept; afterwards the plan and the design can be changed again.', 'Yes, take all 3 away'])
  })
})

describe('R2: the admin screens that list and count notes leave a lesson item out', () => {
  it('every read of articles on the Articles page and the Command Centre that names no status carries the rule', () => {
    for (const path of [`app/${getAdminPath()}/articles/page.tsx`, `app/${getAdminPath()}/page.tsx`]) {
      const source = file(path)
      // Each read: from its "from('articles')" to the next read of any table.
      const reads = source.split(/\.from\(['"]articles['"]\)/).slice(1).map(part => part.split('.from(')[0])
      expect(reads.length, path.replace(getAdminPath(), 'admin')).toBeGreaterThan(1)
      for (const read of reads) expect([read.slice(0, 80), /\.eq\(['"]status['"]/.test(read) || read.indexOf('.or(NOT_A_LESSON_ITEM)') >= 0]).toEqual([read.slice(0, 80), true])
    }
  })
})
