// The planner's stage 4 (the lessons release, B3): what the screen reads from the server's answers, and the
// rules of the screen and of the two admin reads, held to their source.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getAdminPath } from '@/lib/middleware-logic'
import { LESSONS_WORDING as W } from '@/lib/course-lessons/wording'
import { heldOf, dayWords, lastWritten, lessonAnswerOf, lessonBodies, lessonErrorOf, lessonTextOf, lessonsOf, nextLesson, promptTextOf } from './lessons-view'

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
    expect(W.stageHelp('$0.15', '$0.60', 4, '$2.40', 12)).toContain('about $0.15; the 4 still to write about $0.60. If the AI')
    for (const left of [1, 0]) expect(W.stageHelp('$0.15', '$0.15', left, '$2.40', 12)).toContain('about $0.15. If the AI')
    expect(W.writeAgain).toBe('Write the last written lesson again')
  })
})

describe('ML1: the sentences about cost and limits say what is true', () => {
  it('names the two limits as they are: three failed answers end ONE try of a lesson; the design\'s lessons together have a number of requests', () => {
    const help = W.stageHelp('$0.15', '$0.60', 4, '$2.40', 12)
    expect(help).toContain('one try of a lesson stops after three answers that fail the checks')
    expect(help).toContain('the lessons of this design together ask the platform’s AI at most 12 times')
    expect(help).toContain('at the very most about $2.40 more')
    // Untrue before: "never asked more than three times for each lesson" (one making can get four paid answers, and a new try starts at nought).
    for (const text of [help, W.waitsTries, W.waitsCourse(12)]) expect(text).not.toMatch(/never asked more than three times for each lesson|it answered three times/)
    expect(W.waitsTries).toContain('for this try of the lesson: three of its answers did not pass the checks')
    expect(W.waitsCourse(12)).toContain('for the lessons of this design: together they have used their 12 requests')
    expect(W.courseSpent(12)).toContain('have used their 12 requests')
    expect(W.courseSpent(12)).not.toContain('cancel this lesson')
  })

  it('reads why a lesson waits, whether the course has a request left, and the limit; an older answer without them reads as none', () => {
    const v = lessonsOf({ ...STATE, spent: true, limit: 12, making: { ...STATE.making, why: 'THE REASON' } })
    expect([v?.making?.why, v?.spent, v?.limit]).toEqual(['THE REASON', true, 12])
    const old = lessonsOf(STATE)
    expect([old?.making?.why, old?.spent, old?.limit]).toEqual(['', false, 0])
  })

  it('the screen: the reason beside "Continue", the last problems after a reload, the paid buttons off at the ceiling, no cost line when all is written', () => {
    // Found by the walk: right after the press that made it wait, the message already holds that sentence — it is not said twice.
    expect(STAGE).toContain('{making && making.waits && making.why !== \'\' && message?.text !== making.why && busy !== \'writing\' && <p className={`${NOTE} mb-3`} style={C.warning}>{making.why}</p>}')
    expect(STAGE).toContain("const shown = problems.length > 0 ? problems : busy === null && making ? making.problems : []")
    expect(STAGE).toContain('{next && !view.spent && view.estimates.one !== \'\' && <p className={HELP} style={C.muted}>{W.stageHelp(view.estimates.one, view.estimates.all, left, view.estimates.most, view.limit)}</p>}')
    expect(STAGE).toContain('{next && view.spent && <p className={`${NOTE} mb-3`} style={C.warning}>{W.courseSpent(view.limit)}</p>}')
    expect(STAGE).toContain('disabled={off || view.spent || view.undated} onClick={() => void write(false)}><Sparkles size={14} />{W.writeNext(next.title)}</button>')
    expect(STAGE).toContain('disabled={off || view.spent || view.undated} onClick={() => void write(true)}><Sparkles size={14} />{W.writeAll(left)}</button>')
  })
})

describe('what the screen reads', () => {
  it('reads the stage\'s state, and nothing from an answer that is not one', () => {
    const v = lessonsOf(STATE)
    expect(v).toMatchObject({ version: 2, written: 1, making: { job: 'j1', key: 'l2', problems: ['p'], waits: true }, estimates: { one: '$0.15', all: '$0.31', most: '$1.20' } })
    expect(v?.lessons.map(l => l.state)).toEqual(['written', 'next', 'later'])
    expect([nextLesson(v!)?.key, lastWritten(v!)?.key]).toEqual(['l2', 'l1'])
    // CS6: how many texts stand is told only when something stands.
    expect([heldOf({ held: 3 }), heldOf({ stands: true, held: 3 }), heldOf({ stands: true, held: 0 }), heldOf(null), lessonsOf({ ...STATE, stands: true, held: 2 })?.held, lessonsOf(STATE)?.held]).toEqual([null, 3, 0, null, 2, null])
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
    expect(lessonTextOf({ key: 'l1', title: 'Alpha', summary: 'S.', started: ['course-check'], sections: [{ id: 'where-we-are', title: 'Where we are', blocks: [{ type: 'paragraph', text: 'x' }] }] })).toEqual({ key: 'l1', title: 'Alpha', summary: 'S.', started: ['course-check'], beside: { topics: [], before: '', after: '' }, sections: [{ id: 'where-we-are', title: 'Where we are', blocks: [{ type: 'paragraph', text: 'x' }] }] })
    expect(lessonTextOf({ key: 'l2', sections: [], beside: { topics: [{ opens: 'a', heading: 'A', lead: false }], before: 'One', after: 'Three' } })?.beside).toEqual({ topics: [{ opens: 'a', heading: 'A', lead: false }], before: 'One', after: 'Three' })
    expect([lessonTextOf({ error: W.lessonNotFound }), lessonTextOf({ key: '', sections: [] }), promptTextOf({ prompt: 'P' }), promptTextOf({ prompt: '' }), promptTextOf({ error: 'x' })]).toEqual([null, null, 'P', null, null])
  })
})

describe('the rules of the screen, held to its source', () => {
  it('every text is the lessons tool\'s wording; a lesson is shown from its blocks, never as HTML; nothing is kept on the device', () => {
    expect(STAGE).not.toMatch(/dangerouslySetInnerHTML|localStorage|sessionStorage|indexedDB|document\.cookie|window\.confirm/)
    expect(STAGE).toContain('<NotePreview sections={readerSections(cleanLessonSections(reading.sections), reading.beside)} />')
    // OW1: the reading panel says which of the two it shows: the reader's clean text, or (while correcting) the working marks.
    expect(STAGE).toContain('{correcting ? W.marksShown : W.marksHidden}'); expect(W.marksHidden).toContain('no source mark'); expect(W.marksShown).toContain('No reader ever sees them')
    expect(STAGE.match(/>[A-Z][a-z]+ [a-z]+[^<{]*</g) ?? []).toEqual([])
    for (const name of ['stageTitle', 'stageHelp', 'frozenNote', 'writeNext', 'writeAll', 'continueLesson', 'pauseAll', 'cancelLesson', 'outsideHelp', 'showPrompt', 'checkAnswer', 'removeLast', 'clearAll', 'writeAgain', 'keepThem', 'answerRefused', 'lessonSaved', 'allWritten']) expect(STAGE, name).toContain(`W.${name}`)
  })

  it('holds work by MH3\'s one rule, and tells the planner; the planner counts it and locks the stage while its plan is unsaved', () => {
    expect(STAGE).toContain("const held = holdsWork({ answer: outside?.answer, running: busy === 'writing', checked: typed })")
    expect(STAGE).toContain('useEffect(() => { onHeld(held) }, [held, onHeld])')
    expect(STAGE).toContain('useEffect(() => () => onHeld(false), [onHeld])')
    expect(PLANNER).toContain(" || busy === 'finding' || lessonsHeld || assessmentsHeld || qualityHeld || filesHeld\n")
    expect(PLANNER).toContain("<LessonsStage live={live} apiBase={apiBase} courseId={detail.id} approved={approved} locked={waiting || blocked} keepLocked={waiting || unsaved} tick={correctedTick} onHeld={setLessonsHeld}")
    expect(PLANNER).toContain('detail?.frozen && <p className={`${NOTE} mb-4`} style={C.warning}>{LW.frozenNote}</p>}')
    // ML1: while lessons stand the screen turns off what the server would refuse, and says why at the spot.
    expect(PLANNER).toContain('disabled={locked || detail.frozen} onClick={() => void onRemoveSource(s.id)}>{W.removeSource}</button>')
    expect(PLANNER).toContain('{detail.frozen && !live && detail.sources.length > 0 && <p className={`${NOTE} mb-4`} style={C.warning}>{W.sourcesFrozenNote}</p>}')
    expect(PLANNER).toContain("disabled={locked || blocked || detail.frozen} onClick={e => { if (detail.making) askAct(() => void onDesign(false), e.currentTarget, { text: W.replaceHelp, go: W.replaceConfirm, stay: W.keepIt, danger: true, after: 'cp-status' }, 'replace'); else void onDesign(false) }}>")
    expect(PLANNER).toContain('{detail.frozen && !live && <p className={`${NOTE} mt-2`} style={C.warning}>{W.newDesignFrozenNote}</p>}')
  })

  it('the loop asks again only on "again", stops on anything else, and "Continue" is off while the lesson waits for a paste', () => {
    expect(STAGE).toContain("if (answer.kind === 'stopped') { fail(answer.message); break }")
    expect(STAGE).toContain('if (!saved || !all) break')
    expect(STAGE).toContain("disabled={off || making.waits} onClick={e => { if ((outside?.answer ?? '').trim() === '') void write(false); else askAct(() => void write(false), e.currentTarget, { text: PW.pasteAsk, go: PW.pasteGo, stay: PW.pasteStay, after: 'cl-status' }, 'lessons') }}")
    // A pasted answer that is refused stays in its box.
    expect(STAGE).toContain('if (prompt) setOutside(o => (o ? { ...o, prompt } : o))')
  })

  it('each of the three acts that discard a written lesson asks through the page\'s ONE question first, "Keep them" as the keeping button, with the number', () => {
    for (const [go, more] of [['W.againConfirm', ''], ['W.removeConfirm', ' danger: true,'], ['W.clearConfirm(n)', ' danger: true,']]) expect([go, STAGE.includes(`go: ${go}, stay: W.keepThem,${more} after: 'cl-status' }, 'lessons')}>`)]).toEqual([go, true])
    expect(STAGE).toContain("              {questionAt('lessons')}\n")
    expect(STAGE).toContain("useEffect(() => { if (busy !== null) forget(['lessons']) }, [busy, forget])")
    expect(PLANNER).toContain('askAct={askAct} forget={forget} questionAt={questionAt} />')
    expect(STAGE).toContain('lessonBodies.clear(courseId, n)')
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

  it('ML1: stage 4 says what stands in its way before a press, names what it reads, and the reading panel takes and gives back the focus', () => {
    const view = lessonsOf({ version: 1, lessons: [], chapters: [], written: 0, stale: true, staleCost: '$0.21', undated: true, limit: 3 })
    expect([view?.stale, view?.staleCost, view?.undated]).toEqual([true, '$0.21', true])
    const plain = lessonsOf({ version: 1, lessons: [], chapters: [], written: 0 })
    expect([plain?.stale, plain?.staleCost, plain?.undated]).toEqual([false, '', false])
    // A making that can no longer be continued is SAID, with what it cost, before the press that closes it.
    expect(STAGE).toContain('{view.stale && <p className={`${NOTE} mb-3`} style={C.warning}>{W.staleMaking(view.staleCost)}</p>}')
    expect(W.staleMaking('$0.21')).toContain('It is closed when you next write a lesson; no written lesson is changed. What it has cost so far ($0.21) stays in the course’s costs.')
    // A tax course with no source to date its lessons by: said, and every way to start a lesson is off.
    expect(STAGE).toContain('{view.undated && <p className={`${NOTE} mb-3`} style={C.warning}>{W.noDatedSourceNote}</p>}')
    expect((STAGE.match(/disabled=\{off \|\| view\.spent \|\| view\.undated\}/g) ?? []).length).toBe(2)
    expect(STAGE).toContain('disabled={off || view.undated || gap} onClick={() => void onShowPrompt()}>')
    // Why the three discarding buttons are not there while a lesson is part made.
    expect(STAGE).toContain('{(last || gap) && making && <p className="text-xs mt-6" style={C.muted}>{gap ? W.gapWaits : W.discardWaits}</p>}')
    // Each "Read" names its lesson; the row being read is marked; the panel takes the focus and gives it back.
    expect(STAGE).toContain('aria-label={W.readLessonNamed(l.title)} onClick={e => void onRead(l.key, e.currentTarget)}>{W.readLesson}</button>')
    expect(W.readLessonNamed('Alpha')).toBe('Read the lesson “Alpha”')
    expect(STAGE).toContain("<li key={l.key} aria-current={reading?.key === l.key ? 'true' : undefined} ")
    expect(STAGE).toContain("useEffect(() => { if (opened > 0) document.getElementById('cl-panel')?.focus() }, [opened])")
    expect(STAGE).toContain('<div className="mt-4" id="cl-panel" tabIndex={-1} role="region" aria-labelledby="cl-panel-title">')
    expect(STAGE).toContain('disabled={typed} onClick={() => { setReading(null); setCorrecting(false); setPart(null); setPut(null); readFrom.current?.focus() }}>{W.closeLesson}</button>')
    expect(STAGE).toContain('<div aria-live="polite" id="cl-status" tabIndex={-1}>')
  })

  it('ML1: the planner asks before paid proposals go, and its delete, replace and approve are the page\'s one question', () => {
    expect(PLANNER).toContain("const orAskPaid = (run: () => void, from: HTMLElement) => { if (paidShown) askAct(run, from, { text: W.proposalsAsk, go: W.proposalsDrop, stay: W.keepIt }, 'proposals'); else run() }")
    expect(PLANNER).toContain('const paidShown = proposalsPaid && proposals !== null && proposals.length > 0')
    // Paid: the platform's search. Not paid: a pasted answer.
    expect(PLANNER).toContain('if (body !== null) { setProposals(proposalsOf(body)); setProposalsPaid(true); if (wasCut(body)) fail(W.proposalsCut) }')
    expect(PLANNER).toContain('      setProposals(proposalsOf(body))\n      setProposalsPaid(false)\n')
    for (const press of ['orAskPaid(() => void onFind(), e.currentTarget)', 'orAskPaid(() => void onReadFindAnswer(), e.currentTarget)', 'orAskPaid(() => setProposals(null), e.currentTarget)']) expect([press, PLANNER.includes(press)]).toEqual([press, true])
    for (const place of ['delete', 'replace', 'approve', 'proposals']) expect([place, PLANNER.includes(`{questionAt('${place}')}`)]).toEqual([place, true])
    expect(PLANNER).toContain("askAct(() => void onDelete(), e.currentTarget, { text: W.deleteHelp, go: W.deleteConfirm, stay: W.keepIt, danger: true, after: 'cp-status' }, 'delete')")
    expect(PLANNER).toContain("askAct(() => void onApprove(), e.currentTarget, { text: W.approveAsk, go: W.approveConfirm, stay: W.keepIt, after: 'cp-status' }, 'approve')")
    // A question asked about the page as it stood is taken away when the page changes under it.
    expect(PLANNER).toContain('useEffect(() => { if (busy !== null) forget() }, [busy, forget])')
    expect(PLANNER).toContain('useEffect(() => { forget() }, [selected, forget])')
    expect(PLANNER).toContain('<div aria-live="polite" id="cp-status" tabIndex={-1}>')
  })
})

describe('M64 part 3: cancelling paid work asks, the stage\'s question is always on the page, and a tax course says its date', () => {
  it('the date reads as words, and only a date does', () => {
    expect([dayWords('2026-11-30'), dayWords('2026-04-06'), dayWords(''), dayWords('2026-13-01'), dayWords('30/11/2026')]).toEqual(['30 November 2026', '6 April 2026', '', '', ''])
    expect([lessonsOf({ ...STATE, date: '2026-11-30' })?.date, lessonsOf(STATE)?.date, lessonsOf({ ...STATE, date: 5 })?.date]).toEqual(['30 November 2026', '', ''])
    expect(STAGE).toContain("{view.date !== '' && (making || next) && <p className=\"text-xs mb-3\" style={C.muted}>{W.taxDate(view.date, making !== null)}</p>}")
  })

  it('“Cancel this lesson” and “Cancel this design” ask first, in the page\'s one question', () => {
    expect(STAGE).toContain("onClick={e => askAct(() => void change(lessonBodies.cancel(courseId, making.job), () => W.lessonCancelled, true), e.currentTarget, { text: W.cancelLessonAsk + ((outside?.answer ?? '').trim() === '' ? '' : ` ${PW.pasteGoes}`), go: W.cancelLesson, stay: W.keepThem, danger: true, after: 'cl-status' }, 'lessons')}>{W.cancelLesson}</button>")
    expect(PLANNER).toContain("onClick={e => askAct(() => void onCancelDesign(), e.currentTarget, { text: W.cancelDesignAsk, go: W.cancelDesign, stay: W.keepIt, danger: true, after: 'cp-status' }, 'replace')}>{W.cancelDesign}</button>")
    expect(W.cancelLessonAsk).toBe('Cancel this lesson? What was made of it so far is discarded; what it cost stays in the course’s costs. Every written lesson is kept.')
    // No cancel of a making runs straight from a press.
    expect([/onClick=\{\(\) => void change\(lessonBodies\.cancel/.test(STAGE), /onClick=\{\(\) => void onCancelDesign\(\)\}/.test(PLANNER)]).toEqual([false, false])
  })

  it('the stage\'s question has a spot whatever the stage shows, and the stage clears only its own question', () => {
    expect((STAGE.match(/questionAt\('lessons'\)/g) ?? []).length).toBe(4)
    expect(STAGE).toContain("{!(view.held !== null && !making && !live) && questionAt('lessons') && <div className=\"mb-3\">{questionAt('lessons')}</div>}")
    expect(STAGE).toContain("useEffect(() => { if (busy !== null) forget(['lessons']) }, [busy, forget])")
    expect(PLANNER).toContain('questionAt={questionAt} />')
    const ask = file('components/content-studio/useAsk.tsx')
    expect(ask).toContain("const forget = useCallback((places?: readonly string[]) => setAsked(a => (a !== null && a.act && (places === undefined || (a.place !== null && places.includes(a.place))) ? null : a)), [])")
    // A question whose place is not on the page is taken away: nobody could see or answer it.
    expect(ask).toContain('  useEffect(() => { if (asked !== null && asked.place !== null && !shown.current) setAsked(null) }, [asked, turn])\n')
    expect(ask).toContain('const questionAt = (place: string): ReactNode => { if (asked === null || asked.place !== place) return null; shown.current = true; return box }')
    // “Log out” is a button: a held key opens no new tab for it, so it is asked about whatever keys are held.
    expect(ask).toContain('        if (passing.current || event.button !== 0) return\n')
  })

  it('the Studio: a second opinion is not asked for on a stale result, and the Video maker asks only while it holds work', () => {
    const studio = file('components/content-studio/ContentStudio.tsx')
    expect((studio.match(/disabled=\{busy !== null \|\| stale\} onClick=\{\(\) => void onReview(Copy|Generate)\(\)\}>/g) ?? []).length).toBe(2)
    expect(file('components/content-studio/VideoMaker.tsx')).toContain('const orAskMade = (run: () => void, from: HTMLElement) => { if (madeHere(checked) && held && ask) ask(')
  })
})

describe('MM1 part 1: the stage says how many requests are used and when a cost is missing', () => {
  it('the state\'s `used` and `costMissing` are read, and wrong shapes read as none', () => {
    expect([lessonsOf({ ...STATE, used: 7, costMissing: true })?.used, lessonsOf({ ...STATE, used: 7, costMissing: true })?.costMissing, lessonsOf(STATE)?.used, lessonsOf({ ...STATE, used: 'x', costMissing: 'yes' })?.costMissing]).toEqual([7, true, 0, false])
  })
  it('the stage shows the count beside the limit, and a missing cost as a warning that stays', () => {
    expect(W.requestsUsed(7, 24)).toBe('Requests to the platform’s AI used for the lessons of this design: 7 of 24.')
    // FINDINGS NZZZZZZZG (2): the count is the database's; a record it could not read is said here as on the assessments.
    // NZZZZZZZH (5): the records are of the course, of any design; the sentence says so and names no place on the screen.
    expect(W.unreadRecords(1)).toBe('1 record of a lesson’s making for this course could not be read, so its requests are not in the count of requests used.')
    expect(W.unreadRecords(2)).toBe('2 records of a lesson’s making for this course could not be read, so their requests are not in the count of requests used.')
    expect(STAGE).toContain('{view.unread > 0 && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.unreadRecords(view.unread)}</p>}')
    expect(lessonsOf({ ...STATE, unread: 2 })?.unread).toBe(2)
    expect(lessonsOf({ ...STATE, unread: -1 })?.unread).toBe(0)
    expect(lessonsOf(STATE)?.unread).toBe(0)
    expect(STAGE).toContain('{view.limit > 0 && <p className="text-xs mb-3" style={C.muted}>{W.requestsUsed(view.used, view.limit)}</p>}')
    expect(STAGE).toContain('{view.costMissing && <p className={`${NOTE} mb-3`} style={C.warning} role="status">{W.costMissing}</p>}')
  })
})

describe('MM1 part 3: what the question on the page rests on, and the Video maker\'s question', () => {
  it('LessonsStage is a plain component, drawn again whenever the planner is (the rule that takes a question away when its place is gone rests on it)', () => {
    expect(STAGE).toMatch(/^export default function LessonsStage\(/m)
    expect(STAGE).not.toMatch(/\bmemo\(/)
    expect(PLANNER).not.toMatch(/\bmemo\(|useMemo\(\(\) => <LessonsStage/)
  })
  it('a change of length, level or date over a script made here re-arms the Video maker\'s question after its production copy was copied', () => {
    expect(file('components/content-studio/VideoMaker.tsx')).toContain("if (madeHere(checked)) { setMessage(null); setCopyState('idle'); dropMade(); return }")
  })
})

describe('a note to adapt', () => {
  it('goes with the start of the next lesson only when one is typed', () => {
    expect(lessonBodies.start('c', 'l1')).toEqual({ courseId: 'c', action: 'start', key: 'l1' })
    expect(lessonBodies.start('c', 'l1', false, '  ')).toEqual({ courseId: 'c', action: 'start', key: 'l1' })
    expect(lessonBodies.start('c', 'l1', false, ' AB-ART-00042 ')).toEqual({ courseId: 'c', action: 'start', key: 'l1', note: 'AB-ART-00042' })
    expect(lessonBodies.start('c', 'l1', true)).toEqual({ courseId: 'c', action: 'start', key: 'l1', again: true })
  })
})

describe('MW7: a press whose first read failed', () => {
  it('says in stages 4 and 5 that nothing was started; "Load this part again" keeps the focus and then hands it on', () => {
    for (const [file, id] of [['LessonsStage', 'cl-status'], ['AssessmentsStage', 'ca-status'], ['QualityStage', 'cq-status']]) {
      const text = readFileSync(join(process.cwd(), `components/course-planner/${file}.tsx`), 'utf8')
      if (file !== 'QualityStage') expect([file, /if \(!now\) (?:\{ )?fail\(PW\.nothingStarted\)/.test(text)]).toEqual([file, true])
      expect([file, text.includes("disabled={busy !== null && busy !== 'loading'} onClick={() => { if (busy !== null) return;"), text.includes(`document.getElementById('${id}')?.focus()`), text.includes("{unread && (busy === null || busy === 'loading') && ")]).toEqual([file, true, true, true])
    }
  })
})

describe('MW9: the note of a lesson is never lost unseen', () => {
  const text = readFileSync(join(process.cwd(), 'components/course-planner/LessonsStage.tsx'), 'utf8')
  it('the ID leaves its box only when a lesson written from it was saved', () => {
    expect(text.split("setNote('')").length - 1).toBe(3)
    expect(text).toContain("if (carried) setNote('')")
    expect(text).toContain("if (view?.making?.note) setNote('')")
    // After a reload, "Continue" fills the box again from the making itself, so that a making that stops leaves its note in sight.
    expect(text).toContain("if (now.making?.note) { setNote(now.making.note); note = '' }")
  })
  it('MW10: a cancelled lesson gives its note back, when the cancel went through; an ID typed since then stays', () => {
    const from = text.indexOf('if (got && got.ok) {\n      setProblems([]); setWarnings([]); if (ends) setOutside(null)'), back = text.indexOf("if (ends && view?.making?.note) { const note = view.making.note; setNote(id => (id.trim() === '' ? note : id)) }")
    expect([from > 0, back > from, back < text.indexOf('} else if (got) fail(lessonErrorOf(got.body))', from)]).toEqual([true, true, true])
  })
  it('the box is named by the label that is seen, and the note in use is said where changes are read out', () => {
    expect(text).not.toContain('aria-label={W.noteLabel}')
    expect('noteLabel' in W).toBe(false)
    expect(W.noteHelp('$0.01')).toMatch(/^Type the content ID of a published study note, for example AB-ART-00042\. /)
    const live = text.indexOf('<div aria-live="polite" id="cl-status"'), used = text.indexOf('W.noteUsed('), end = text.indexOf('{W.lessonWaiting(makingTitle)}')
    expect([live > 0, used > live, used < end]).toEqual([true, true, true])
  })
})
