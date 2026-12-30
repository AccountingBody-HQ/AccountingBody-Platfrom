import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COURSE_SIZES, COURSE_SIZE_IDS } from '@/lib/content-engine'
import { DIFFICULTIES } from '@/lib/content-engine/types'
import { designOutput } from '@/lib/content-engine/fixtures/course'
import { parsePlanChoices } from '@/lib/course-planner/plan'
import { PLANNER_WORDING as W } from '@/lib/course-planner/wording'
import {
  EMPTY_FORM, alreadyKeptOf, bodies, promptOfBody, dayOf, detailOf, designView, discardedBy, errorOf, formChanged, formReady, levelOptions, namedOf, pasteStays, proposalsOf, wasCut, request, stagesShown, stateName, stepOf,
  subjectOptions, withSaved, workingLine, type PlanForm,
} from './planner-view'

const FORM: PlanForm = {
  title: 'Working capital for a small trader', slug: '', description: '', audience: 'Owners of small trading businesses.', aim: 'Manage the cash tied up in stock.',
  size: 'short', level: 'acca', subject: 'financial-management', difficulty: 'intermediate',
}
const ID = '00000000-0000-4000-8000-000000000001'

const PLANNER_SOURCE = readFileSync(join(process.cwd(), 'components/course-planner/CoursePlanner.tsx'), 'utf8')

describe('the planner form', () => {
  it('starts with choices the server takes', () => {
    expect(parsePlanChoices({ ...bodies.make({ ...EMPTY_FORM, title: 'A title', audience: 'a'.repeat(10), aim: 'a'.repeat(10) }) }).ok).toBe(true)
    expect(subjectOptions(null)[0]).toEqual({ id: 'general', label: W.subjectGeneral })
    expect(subjectOptions(null).some(o => o.id === 'financial-management')).toBe(true)
    expect(levelOptions(null).some(o => o.id === 'acca')).toBe(true)
  })

  it('offers exactly the engine\'s sizes and difficulties, with the engine\'s own lesson ranges', () => {
    expect(W.sizeOptions.map(o => o.id)).toEqual([...COURSE_SIZE_IDS])
    for (const o of W.sizeOptions) expect(o.label).toContain(`${COURSE_SIZES[o.id].lessons.min} to ${COURSE_SIZES[o.id].lessons.max} lessons`)
    expect(W.difficultyOptions.map(o => o.id)).toEqual([...DIFFICULTIES])
  })

  it('shows a saved value that is no longer offered as such, first, and changes nothing when it is offered', () => {
    const options = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]
    expect(withSaved(options, 'b')).toEqual(options)
    expect(withSaved(options, 'gone')).toEqual([{ id: 'gone', label: W.notOffered }, ...options])
    expect(detailOf({ course: { id: ID }, choices: {}, unusable: true })?.unusable).toBe(true)
    expect(detailOf({ course: { id: ID }, choices: {} })?.unusable).toBe(false)
    // Only a clear "true" says the plan stands still under written lessons.
    expect([detailOf({ course: { id: ID }, choices: {}, frozen: true })?.frozen, detailOf({ course: { id: ID }, choices: {}, frozen: 'yes' })?.frozen, detailOf({ course: { id: ID }, choices: {} })?.frozen]).toEqual([true, false, false])
    expect([detailOf({ course: { id: ID }, choices: {}, assessments: true })?.assessments, detailOf({ course: { id: ID }, choices: {}, assessments: 1 })?.assessments]).toEqual([true, false])
    // FINDINGS NZZZZZZR C1: only the server's own `true` says a part-made design of an earlier plan stands.
    expect(detailOf({ course: { id: ID }, choices: {}, stale: true })?.stale).toBe(true)
    expect([detailOf({ course: { id: ID }, choices: {} })?.stale, detailOf({ course: { id: ID }, choices: {}, stale: 'yes' })?.stale]).toEqual([false, false])
  })

  it('is ready only inside the limits the server checks again', () => {
    expect(formReady(FORM)).toBe(true)
    expect(formReady({ ...FORM, title: 'ab' })).toBe(false)
    expect(formReady({ ...FORM, title: '  a     ' })).toBe(false)
    expect(formReady({ ...FORM, title: '  a   b ' })).toBe(true)
    expect(formReady({ ...FORM, audience: 'too short' })).toBe(false)
    expect(formReady({ ...FORM, aim: 'a'.repeat(601) })).toBe(false)
    expect(formReady({ ...FORM, description: 'a'.repeat(601) })).toBe(false)
    expect(formReady(EMPTY_FORM)).toBe(false)
  })

  it('knows a changed plan, and does not count the address', () => {
    expect(formChanged(FORM, FORM)).toBe(false)
    expect(formChanged({ ...FORM, slug: 'x' }, FORM)).toBe(false)
    expect(formChanged({ ...FORM, aim: 'Another aim for the course.' }, FORM)).toBe(true)
  })

  it('reads the named sources one on each line, and refuses six or one that is too long', () => {
    expect(namedOf(' The  Code \n\n A standard ')).toEqual(['The Code', 'A standard'])
    expect(namedOf('')).toEqual([])
    expect(namedOf('a\nb\nc\nd\ne\nf')).toBeNull()
    expect(namedOf('a'.repeat(201))).toBeNull()
  })
})

describe('the request bodies are the shapes the server reads', () => {
  it('sends the address only when one was typed, and never a field the server would refuse', () => {
    expect(bodies.make(FORM)).toEqual({ title: FORM.title, description: '', audience: FORM.audience, aim: FORM.aim, size: 'short', level: 'acca', subject: 'financial-management', difficulty: 'intermediate' })
    expect(bodies.make({ ...FORM, slug: ' working-capital ' })).toMatchObject({ slug: 'working-capital' })
    expect(Object.keys(bodies.change(ID, FORM)).sort()).toEqual(['aim', 'audience', 'courseId', 'description', 'difficulty', 'level', 'size', 'subject', 'title'])
    expect(bodies.remove(ID)).toEqual({ courseId: ID })
    expect(bodies.addSource(ID, { title: 'T', publisher: 'P', address: ' ', note: 'N' })).toEqual({ courseId: ID, title: 'T', publisher: 'P', note: 'N' })
    expect(bodies.addSource(ID, { title: 'T', publisher: 'P', address: ' https://example.org/a ', note: 'N' })).toEqual({ courseId: ID, title: 'T', publisher: 'P', note: 'N', address: 'https://example.org/a' })
    expect(bodies.removeSource(ID, 's')).toEqual({ courseId: ID, sourceId: 's' })
    expect(bodies.research(ID, [])).toEqual({ courseId: ID })
    expect(bodies.research(ID, ['A'])).toEqual({ courseId: ID, named: ['A'] })
    expect(bodies.start(ID)).toEqual({ courseId: ID, action: 'start' })
    expect(bodies.start(ID, true)).toEqual({ courseId: ID, action: 'start', replace: true })
    expect(bodies.prompt(ID, 'j')).toEqual({ courseId: ID, action: 'prompt', job: 'j' })
    expect(bodies.answer(ID, 'j', 'the answer')).toEqual({ courseId: ID, action: 'answer', job: 'j', text: 'the answer' })
    expect(bodies.researchPrompt(ID, [])).toEqual({ courseId: ID, action: 'prompt' })
    expect(bodies.researchPrompt(ID, ['A'])).toEqual({ courseId: ID, named: ['A'], action: 'prompt' })
    expect(bodies.researchAnswer(ID, 'the answer')).toEqual({ courseId: ID, action: 'answer', text: 'the answer' })
    expect(bodies.step(ID, 'j')).toEqual({ courseId: ID, action: 'step', job: 'j' })
    expect(bodies.join(ID, 'j')).toEqual({ courseId: ID, action: 'join', job: 'j' })
    expect(bodies.cancel(ID, 'j')).toEqual({ courseId: ID, action: 'cancel', job: 'j' })
    expect(bodies.approve(ID, 2)).toEqual({ courseId: ID, action: 'approve', version: 2 })
    expect(request('PATCH', { a: 1 })).toEqual({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' })
  })
})

describe('reading the server\'s answers', () => {
  it('shows the server\'s own sentence, or the plain one', () => {
    expect(errorOf({ error: W.addressTaken })).toBe(W.addressTaken)
    expect(errorOf({ error: 'Request failed (500)' })).toBe(W.somethingWrong)
    expect(errorOf(null)).toBe(W.somethingWrong)
    expect(errorOf({ error: 7 })).toBe(W.somethingWrong)
  })

  it('reads a day, or nothing', () => {
    expect(dayOf('not a date')).toBe('')
    expect(dayOf(7)).toBe('')
  })

  it('reads one course whole, and nothing from an answer that is not one', () => {
    const detail = detailOf({
      course: { id: ID, title: 'A', slug: 'a' },
      choices: { ...FORM },
      sources: [{ id: 's1', title: 'T', publisher: 'P', address: 'https://example.org/a', readOn: '2026-12-25', note: 'N' }, { id: 's2', title: 'U', publisher: null, address: 'javascript:alert(1)', readOn: 'x', note: null }],
      designs: [{ version: 2, state: 'draft', created_at: '2026-12-25T10:00:00Z' }, { version: 1, state: 'replaced', created_at: '2026-12-24T10:00:00Z' }],
      design: { version: 2, state: 'draft', design: designOutput() },
      making: { job: 'j', done: 1, total: 3 },
      estimates: { design: '$1.20', research: '$0.15' },
    })
    expect(detail).toMatchObject({ id: ID, slug: 'a', form: { ...FORM, slug: '' }, making: { job: 'j', done: 1, total: 3 }, estimates: { design: '$1.20', designMost: '', research: '$0.15' } })
    expect(detail?.sources).toEqual([
      { id: 's1', title: 'T', publisher: 'P', address: 'https://example.org/a', readOn: '25 Dec 2026', note: 'N' },
      { id: 's2', title: 'U', publisher: null, address: null, readOn: '', note: null },
    ])
    expect(detail?.versions).toEqual([{ version: 2, state: 'draft', createdAt: '25 Dec 2026' }, { version: 1, state: 'replaced', createdAt: '24 Dec 2026' }])
    expect(detail?.design?.view?.lessonCount).toBe(designOutput().courseDesign.lessons.length)
    expect(detailOf({ course: { id: ID }, choices: {}, making: { job: '', done: 0 } })).toMatchObject({ making: null, design: null, sources: [], versions: [] })
    expect(detailOf(null)).toBeNull()
    expect(detailOf({ course: {} })).toBeNull()
  })

  it('keeps only proposals with a title and an https address', () => {
    const good = { title: 'T', publisher: 'P', address: 'https://example.org/a', note: 'N' }
    expect(proposalsOf({ proposals: [good, { ...good, address: 'http://example.org/a' }, { ...good, title: '' }, 'x'] })).toEqual([good])
    expect(proposalsOf({})).toEqual([])
  })

  // MB2G: a change of the plan or of its sources is asked about only when it would discard kept steps.
  it('counts the kept steps a change would discard', () => {
    const detail = (making: unknown) => detailOf({ course: { id: ID, title: 'A', slug: 'a' }, choices: { ...FORM }, sources: [], designs: [], making, estimates: {} })
    const made = detail({ job: 'j', done: 2, total: 3 })
    expect([discardedBy(null), discardedBy(detail(null)), discardedBy(detail({ job: 'j', done: 0, total: null })), discardedBy(made)]).toEqual([0, 0, 0, 2])
    expect(discardedBy(made, { ...made!.form, aim: 'Another aim.' })).toBe(2)
    expect(discardedBy(made, { ...made!.form, description: 'Another description.' })).toBe(0)
    expect([W.discardMaking(1), W.discardMaking(2)].map(t => /1 step kept.*discards it,|2 steps kept.*discards them,/.test(t))).toEqual([true, true])
  })

  it('keeps a paste that only came too early, and closes the box of a design that is over', () => {
    expect([W.stepBusy, W.makingLost, W.somethingWrong].map(pasteStays)).toEqual([true, true, true])
    expect([W.planChanged, W.makingOver, W.nothingToAsk, W.stepBroken].map(pasteStays)).toEqual([false, false, false, false])
  })

  it('reads what a step answered', () => {
    expect(stepOf(true, { state: 'running', done: 1, total: 3, retry: false })).toEqual({ kind: 'running', done: 1, total: 3, problems: [] })
    expect(stepOf(true, { state: 'running', done: 0, total: null, retry: true, problems: ['A problem.'] })).toEqual({ kind: 'running', done: 0, total: null, problems: ['A problem.'] })
    expect(stepOf(true, { state: 'saved', version: 2, warnings: [{ message: 'A note.', path: 'x' }], words: 900 })).toEqual({ kind: 'saved', version: 2, warnings: [{ message: 'A note.' }] })
    expect(stepOf(false, { state: 'failed', error: W.gaveUp, problems: ['Last problem.'] })).toEqual({ kind: 'stopped', message: W.gaveUp, problems: ['Last problem.'] })
    expect(stepOf(false, { state: 'failed', error: W.designRefused, errors: [{ message: 'An error.', path: '' }], warnings: [] })).toEqual({ kind: 'stopped', message: W.designRefused, problems: ['An error.'] })
    expect(stepOf(false, { state: 'running', done: 1, total: 3, error: W.aiFailedStep })).toEqual({ kind: 'stopped', message: W.aiFailedStep, problems: [] })
    expect(stepOf(false, { error: W.planChanged })).toEqual({ kind: 'stopped', message: W.planChanged, problems: [] })
    expect(stepOf(true, {})).toEqual({ kind: 'stopped', message: W.somethingWrong, problems: [] })
  })

  it('reads the prompt of a step, the word that every step is made, and the note of a source already kept', () => {
    expect(promptOfBody({ state: 'running', prompt: 'THE PROMPT' })).toBe('THE PROMPT')
    expect(promptOfBody({ state: 'running', prompt: null })).toBeNull()
    expect(promptOfBody({ state: 'running' })).toBeUndefined()
    expect(promptOfBody({ prompt: '' })).toBeUndefined()
    expect(promptOfBody(null)).toBeUndefined()
    expect(alreadyKeptOf({ id: 's', already: true, message: 'Already kept.' })).toBe('Already kept.')
    expect(alreadyKeptOf({ id: 's' })).toBe('')
    expect(alreadyKeptOf(null)).toBe('')
  })

  it('says where the making is', () => {
    expect(workingLine(0, null)).toBe(W.workingFrame)
    expect(workingLine(1, 5)).toBe(W.workingStep(2, 5))
    expect(workingLine(5, 5)).toBe(W.workingJoin)
  })
})

describe('a saved design as lines to show', () => {
  const FULL = designOutput()
  const view = designView(FULL)

  it('shows every chapter with its own lessons, in order, and every outcome', () => {
    expect(view?.chapters.map(c => c.id)).toEqual(FULL.courseDesign.chapters.map(c => c.id))
    expect(view?.chapters.flatMap(c => c.lessons.map(l => l.id))).toEqual(FULL.courseDesign.lessons.map(l => l.id))
    expect(view?.outcomes).toEqual(FULL.courseDesign.outcomes.map(o => ({ id: o.id, text: o.text })))
    expect(view?.caseName).toBe(FULL.courseDesign.runningCase.name)
    expect(view?.figures).toEqual(FULL.courseDesign.runningCase.figures)
    expect(view?.assessment).toHaveLength(FULL.courseDesign.assessment.length)
  })

  it('writes a lesson\'s lines from the wording, and leaves out an empty one', () => {
    const first = FULL.courseDesign.lessons[0]
    const lines = view?.chapters[0].lessons[0].lines ?? []
    // CS4: numbers as they stand on the page, never the design's own ids.
    expect(lines).toContain(W.lessonServes(first.outcomes.map(id => FULL.courseDesign.outcomes.findIndex(o => o.id === id) + 1).join(', ')))
    expect(JSON.stringify([view?.chapters.flatMap(c => c.lessons.flatMap(l => l.lines)), view?.assessment.map(a => a.line)])).not.toMatch(/\b[ol]\d+\b/)
    const all = view?.chapters.flatMap(c => c.lessons) ?? [], builds = FULL.courseDesign.lessons.find(l => l.buildsOn.length > 0), at = all.findIndex(l => l.id === builds?.id)
    expect(all[at].lines).toContain(W.lessonBuildsOn((builds?.buildsOn ?? []).map(id => all.findIndex(l => l.id === id) + 1).sort((a, b) => a - b).join(', ')))
    expect(lines).toContain(W.lessonExample(first.example))
    expect(lines.some(l => l.indexOf('Builds on') === 0)).toBe(first.buildsOn.length > 0)
  })

  it('is null for anything that is not a design, and never throws on a broken one', () => {
    expect(designView(null)).toBeNull()
    expect(designView({})).toBeNull()
    expect(designView({ courseDesign: { chapters: 'x', lessons: [7, { id: 'l1', chapter: 'c9' }], outcomes: null } })).toMatchObject({ chapters: [], outcomes: [], lessonCount: 1, caseName: '' })
  })

  it('names the three states', () => {
    expect(stateName('draft')).toBe(W.designStates.draft)
    expect(stateName('approved')).toBe('approved')
    expect(stateName('other')).toBe('other')
  })

  it('ML1: the sentences for a design refused as a whole share one frame, and each way out names what to press', () => {
    const frame = 'The step that holds those lessons, and every step after it, must be made again; the steps before it are kept. Free: '
    for (const key of ['joinRefused', 'joinRedoFree', 'joinRedo'] as const) expect([key, W[key].includes(frame)]).toEqual([key, true])
    expect(W.joinRedo).toContain('Paid: press “Continue the design”.')
    expect(W.joinRefused).toContain('Or press “Cancel this design” and start again.')
    expect(W.joinRefused).toContain(`“${W.cancelDesign}”`)
  })

  it('CS4: no state of a course holds a person fast', () => {
    const read = (f: string) => readFileSync(join(process.cwd(), 'components/course-planner', f), 'utf8')
    const at = (unusable: boolean, frozen: boolean, live: boolean, assessments = false) => stagesShown({ unusable, frozen, live, assessments })
    expect([at(false, false, false), at(true, false, false), at(true, true, false), at(true, false, true), at(true, true, true), at(true, false, false, true)]).toEqual([true, false, true, true, true, true])
    expect(PLANNER_SOURCE.match(/\{detail && stages && \(/g)).toHaveLength(3)
    // A published plan is read and not typed into, and the course can be taken back at the top of the page, whatever else cannot be read.
    expect(PLANNER_SOURCE).toMatch(/<fieldset disabled=\{live \|\| detail\?\.frozen === true\}[\s\S]*id="cp-title"[\s\S]*id="cp-description"[\s\S]*<\/fieldset>/)
    expect(PLANNER_SOURCE).toContain("disabled={waiting} onClick={e => askAct(() => void onTakeBack(), e.currentTarget, { text: QW.unpublishAsk, go: QW.unpublish, stay: W.keepIt, danger: true, after: 'cp-status' }, 'takeback')}")
    expect(PLANNER_SOURCE).toContain("await adminFetch(`${apiBase}/quality`, request('POST', qualityBodies.unpublish(detail.id)))")
    expect(PLANNER_SOURCE).toContain('{detail?.unusable && !live && <p className={`${NOTE} mt-2`} style={C.danger}>{detail.frozen ? W.planBrokenHeld : detail.assessments ? `${W.planBroken} ${W.planBrokenSets}` : W.planBroken}</p>}')
    // What takes something away stays open while the plan can no longer be used; what makes something does not.
    expect(PLANNER_SOURCE.match(/keepLocked=\{waiting \|\| unsaved\}/g)).toHaveLength(3)
    for (const act of ['cancel', 'remove', 'clear']) expect(read('LessonsStage.tsx')).toContain(`disabled={awayOff} onClick={e => askAct(() => void change(lessonBodies.${act}`)
    expect(read('AssessmentsStage.tsx')).toContain('disabled={awayOff} onClick={e => askAct(() => void change(assessmentBodies.clear')
    expect(read('QualityStage.tsx')).toContain('disabled={keepLocked || busy !== null} onClick={e => askAct(() => void change(qualityBodies.unpublish')
    expect(read('LessonsStage.tsx')).toContain('disabled={off} onClick={e => askAct(() => void write(false, true)')
  })
  it('CS2: a published course stands still on the screen: one note says so, nothing that changes it can be pressed, its texts can be read', () => {
    const read = (f: string) => readFileSync(join(process.cwd(), 'components/course-planner', f), 'utf8')
    expect(PLANNER_SOURCE).toContain('const live = detail?.live === true\n  const stages = detail !== null && stagesShown(detail)\n  const waiting = busy !== null\n  const locked = waiting || live\n')
    expect(PLANNER_SOURCE).toContain('{detail?.unusable ? W.planBrokenLive : W.liveNote}')
    expect(PLANNER_SOURCE.match(/detail\.frozen && !live && /g)).toHaveLength(2)
    // The stages get the waiting alone (their "Read" stays) and are told that the course is live.
    expect(PLANNER_SOURCE.match(/locked=\{waiting \|\| blocked\}/g)).toHaveLength(3)
    expect(read('LessonsStage.tsx')).toContain('{view.held !== null && !making && !live && !someLive && (')
    // CS6: a change that cannot be saved is undone by one press; the sources of a plan that cannot be used stay in sight; a stage that cannot be read still takes away what stands in it.
    expect(PLANNER_SOURCE).toContain("{detail && unsaved && <button type=\"button\" className={BUTTON} style={C.idle} disabled={waiting} onClick={() => { setForm(detail.form);")
    expect(PLANNER_SOURCE).toContain('{detail && (!detail.unusable || (!live && detail.sources.length > 0)) && (')
    for (const [stage, rule] of [['LessonsStage.tsx', '!live && !someLive'], ['AssessmentsStage.tsx', '!live']]) expect(read(stage)).toContain(`{again}{standing !== null && ${rule} && clearAll(standing)}`)
    for (const stage of ['LessonsStage.tsx', 'AssessmentsStage.tsx']) expect(read(stage)).toContain('setStanding(found || !got ? null : heldOf(got.body))')
    expect(read('LessonsStage.tsx')).toContain('{view.held !== null && (gap || view.held === 0) && <p')
    // CS8: while a text is missing nothing that writes is offered, only the way out.
    for (const part of ['const gap = view !== null && view.held !== null && view.held !== view.written', 'const next = view && !gap ? nextLesson(view) : null', 'const newest = view && !gap ? lastWritten(view) : null', 'const last = newest && !newest.live ? newest : null', '{making && !gap && (', '{((making && !gap) || next || outside) && (', 'disabled={off || gap || outside.answer.trim()', '{gap ? W.gapWaits : W.discardWaits}']) expect([part, read('LessonsStage.tsx').includes(part)]).toEqual([part, true])
    expect(read('QualityStage.tsx')).toContain('disabled={keepLocked || busy !== null || typed} onClick={e => askAct(() => void change(qualityBodies.cancel(courseId, making.job)')
    expect(read('LessonsStage.tsx')).toContain('{view.written > 0 && !live && <p')
    for (const part of ["{item.state === 'made' && !making && !live && (", "{item.state === 'ready' && !making && !live && (", '{view.drafts > 0 && !making && !live && (']) expect(read('AssessmentsStage.tsx')).toContain(part)
    const course = { id: ID, title: 'A', slug: 'a', updatedAt: '2026-12-25T10:00:00Z' }
    expect([true, false, 'yes', undefined].map(live => detailOf({ course, choices: {}, sources: [], designs: [], live })?.live)).toEqual([true, false, false, false])
    // A stage that could not be read says that, not that nothing was saved.
    for (const stage of ['LessonsStage.tsx', 'AssessmentsStage.tsx', 'QualityStage.tsx']) expect(read(stage)).toContain('{unread === PW.notReadAgain || unread === PW.somethingWrong ? PW.notReadFirst : unread}')
    const http = readFileSync(join(process.cwd(), 'lib/course-planner/http.ts'), 'utf8')
    expect(http.match(/live: isLive\(p\)/g)).toHaveLength(2)
    expect(http).toContain("if (isLive(p)) throw new Refusal(409, W.standsStill)")
  })
  it('ML1: the page says it has seven stages (publishing is the last), and a delete says that the lessons\' cost record goes too', () => {
    expect(W.pageIntro).toBe('Plan a course in seven stages: say what the course is for, gather its sources, let the AI draft the design for you to approve, have its lessons written from it, have its assessments made, then have everything checked, sign it off, and publish it. Visitors see nothing of a course before you publish it.')
    expect(W.deleteHelp).toBe('This deletes the plan, its designs, its sources (a source another course also keeps stays) and the record of what its designs and its lessons cost. It cannot be undone.')
  })
})

describe('MM1 part 2: the planner says a missing cost and sends the job of the press', () => {
  it('the start of a new design over a part-made one carries that making\'s job', () => {
    expect(bodies.start('c', true, 'j1')).toEqual({ courseId: 'c', action: 'start', replace: true, job: 'j1' })
    expect(bodies.start('c', true)).toEqual({ courseId: 'c', action: 'start', replace: true })
    expect(bodies.start('c')).toEqual({ courseId: 'c', action: 'start' })
    expect(PLANNER_SOURCE).toContain("bodies.start(detail.id, detail.making !== null, detail.making?.job)")
  })
  it('a making whose cost could not be added says so on the page', () => {
    expect(PLANNER_SOURCE).toContain('{detail.making?.costMissing && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.costMissing}</p>}')
  })
})

it('an answer that stopped before its end is one only when the server says so', () => {
  expect([{ cut: true }, { cut: false }, { cut: 'yes' }, {}, null].map(wasCut)).toEqual([true, false, false, false, false])
})
