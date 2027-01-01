// A course of the Course Planner in Accounting Body Press (BK1): only what visitors read is printed, without the working
// marks, with the course's own tests; an older course is read as it always was (ab-press-live-sets.test.ts holds its books).
import { createElement, isValidElement, type ReactNode } from 'react'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BookTemplate } from '@/components/book/BookTemplate'
import LessonPrint from '@/components/book/LessonPrint'
import { ChapterTemplate } from '@/components/book/ChapterTemplate'
import { PracticeKitTemplate } from '@/components/book/PracticeKitTemplate'

const state = vi.hoisted(() => ({ course: null as unknown, asked: [] as unknown[][], plan: null as unknown, tests: {} as Record<string, unknown>, bySlug: new Map<string, unknown[]>() }))
vi.mock('@/lib/coursesNew', () => ({ getCourseBySlug: async (...args: unknown[]) => { state.asked.push(args); return args[1] === true ? state.course : (state.course as { status: string } | null)?.status === 'published' ? { ...(state.course as object), read: 'as a visitor' } : null } }))
vi.mock('@/lib/course-planned', () => ({ readPlannedCourse: async () => state.plan, readPlannedTest: async (_: string, key: string) => state.tests[key] ?? null }))

import { readCourseQuestions } from './ab-press-builder'
import { answerParts, isOut, LESSON_NOT_WHOLE, linesOf, plannedQuestions, printedHtml, printedLesson, printedSections, readBookCourse, TESTS_READ_FAILED } from './ab-press-course'
import { getAdminPath } from './middleware-logic'

const lesson = (n: number) => ({ id: `L${n}`, title: `Lesson ${n}`, slug: `lesson-${n}`, lessonOrder: n, articles: [{ id: `A${n}`, title: `Lesson ${n}`, slug: `lesson-${n}` }] })
const COURSE = { id: 'c', title: 'Small', slug: 'small', status: 'published', kind: 'planned', chapters: [{ id: 'ch1', title: 'Records', chapterOrder: 1, lessons: [lesson(1), lesson(2)] }] }
const CHOICE = { id: 'q1', type: 'multiple-choice', questionText: 'Which one?', options: ['This', 'That'], correctIndex: 1, explanation: 'Because of that.' }
const CASE = (n: number) => ({ ...CHOICE, id: `q${n}`, type: 'scenario', questionText: `Case question ${n}`, caseId: 'c1' })
const TASK = { id: 'q1', type: 'writing', questionText: 'First line.\n\nSecond line.', writingModelAnswer: 'Debit bank 10\nCredit sales 10', writingExplanation: '- The entry\n- The total', timeTargetMinutes: 25 }
beforeEach(() => {
  state.asked = []; state.course = COURSE
  state.plan = { items: [{ key: 'a1', after: 'lesson-2' }, { key: 'a2', after: 'lesson-2' }] }
  state.tests = { a1: { quizQuestions: [CHOICE] }, a2: { quizQuestions: [TASK] } }
})
const words = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (Array.isArray(node)) return node.map(words).join('\n')
  if (!isValidElement(node)) return String(node)
  const el = node as { type: unknown; props: { children?: ReactNode } }
  return typeof el.type === 'function' ? words((el.type as (p: unknown) => ReactNode)(el.props)) : words(el.props.children)
}
async function book() {
  const course = (await readBookCourse('small'))!, byArticle = await plannedQuestions(course)
  return { chapters: course.chapters.map(c => ({ _key: c.id, chapterTitle: c.title, chapterOrder: c.chapterOrder, lessons: c.lessons.map(l => ({ _id: l.id, title: l.title, slug: l.slug, linkedArticles: l.articles.map(a => ({ _id: a.id, title: a.title, slug: a.slug, body: [], quizQuestions: byArticle.get(a.id) ?? [] })) })) })) }
}

describe('a course for a book', () => {
  it('of the planner is read as a visitor reads it, and not at all while it is not published; an older one as before', async () => {
    expect(await readBookCourse('small')).toMatchObject({ read: 'as a visitor' })
    expect(state.asked).toEqual([['small', true], ['small']])
    state.course = { ...COURSE, status: 'draft' }; expect(await readBookCourse('small')).toBeNull()
    state.course = { ...COURSE, status: 'draft', kind: undefined }; state.asked = []; expect(await readBookCourse('small')).toMatchObject({ status: 'draft' }); expect(state.asked).toEqual([['small', true]])
    state.course = null; expect(await readBookCourse('small')).toBeNull()
  })

  it('prints no source mark and no list of sources of a lesson, and leaves an older text alone', () => {
    const html = '<h2>A</h2><p>It rose [s1][s2].</p><h2>Sources used</h2><p>[s1] A book</p>'
    expect(printedHtml(COURSE, html)).toBe('<h2>A</h2><p>It rose.</p>')
    expect([printedHtml({ kind: null }, html), printedHtml(COURSE, null)]).toEqual([html, ''])
    expect(['published', 'lesson', 'lesson-draft', 'draft', undefined].map(isOut)).toEqual([true, true, false, false, false])
  })

  it('has the tests at the last lesson they serve, in order, with the case before its first question only', async () => {
    state.tests.a1 = { quizQuestions: [CASE(1), CASE(2)], cases: [{ caseId: 'c1', title: 'The offer', exhibitHtml: '<p>61,200</p>' }] }
    const got = await plannedQuestions(COURSE as never)
    expect(Array.from(got.keys())).toEqual(['A2'])
    expect(got.get('A2')).toEqual([
      { own: true, questionText: 'Case question 1', options: ['This', 'That'], correctIndex: 1, explanation: 'Because of that.', exhibit: { title: 'The offer', html: '<p>61,200</p>' } },
      { own: true, questionText: 'Case question 2', options: ['This', 'That'], correctIndex: 1, explanation: 'Because of that.' },
      { own: true, questionText: TASK.questionText, options: [], correctIndex: null, explanation: '', written: true, minutes: 25, modelAnswer: TASK.writingModelAnswer, markingPoints: TASK.writingExplanation },
    ])
    expect((await readCourseQuestions(COURSE as never, [])).byArticle.size).toBe(1)
  })

  it('is not made at all when a test cannot be read or its lesson is missing', async () => {
    state.tests = { a1: state.tests.a1 }; await expect(plannedQuestions(COURSE as never)).rejects.toThrow(TESTS_READ_FAILED)
    state.tests.a2 = { quizQuestions: [TASK] }; state.plan = { items: [{ key: 'a1', after: 'gone' }] }; await expect(plannedQuestions(COURSE as never)).rejects.toThrow(TESTS_READ_FAILED)
    state.plan = null; await expect(plannedQuestions(COURSE as never)).rejects.toThrow(TESTS_READ_FAILED)
  })
})

describe('the books of a planned course', () => {
  it('print a task line by line, and its model answer and marking points among the answers', async () => {
    state.tests.a1 = { quizQuestions: [CASE(1)], cases: [{ caseId: 'c1', title: 'The offer', exhibitHtml: '<p>It is worth 61,200.</p>' }] }
    const course = await book()
    const combined = words(createElement(BookTemplate, { course, bookType: 'combined', edition: 'E', subtitle: 'Small' } as never))
    const kit = words(createElement(PracticeKitTemplate, { course, edition: 'E', subtitle: 'Small' } as never))
    const chapter = words(createElement(ChapterTemplate, { course, chapterIndex: 0, bookType: 'combined', edition: 'E', subtitle: 'Small', questionNumberOffset: 0 } as never))
    for (const text of [combined, kit, chapter]) for (const line of ['The offer', 'It is worth 61,200.', 'First line.', 'Second line.']) expect(text.split('\n')).toContain(line)
    for (const text of [combined, kit]) { for (const line of ['Model answer', 'Debit bank 10', 'Credit sales 10', 'Marking points', '- The total']) expect(text.split('\n')).toContain(line); expect(text).not.toContain('–') }
    expect(words(createElement(BookTemplate, { course, bookType: 'study', edition: 'E', subtitle: 'Small' } as never))).not.toContain('First line.')
    // Two marks for the question with options; the written task keeps its own time and says how it is marked.
    expect(kit).toContain('Q2  |  Written task  |  ~25 mins'); expect(kit).toContain('Mark a written task yourself against its marking points'); expect(kit).not.toContain('2 minutes per question')
    expect(kit.replace(/\n/g, '')).toContain('Estimated time: 27 minutes.')
  })

  it('an ordinary question has no task parts', () => {
    expect(answerParts({ modelAnswer: 'x' })).toEqual([]); expect(answerParts({ written: true, modelAnswer: 'x', markingPoints: ' ' })).toEqual([['Model answer', 'x']]); expect([answerParts({ explanation: 'x' }), answerParts({ own: true, explanation: 'The debit is right: so.' })]).toEqual([[], [['', 'The debit is right: so.']]])
    expect(linesOf(' a \r\n\n b')).toEqual(['a', 'b'])
  })
})

describe('a lesson in print', () => {
  const kept = { sections: [
    { id: 'where-we-are', blocks: [{ type: 'paragraph', text: 'We **begin** here [s1].' }] },
    { id: 'teaching', blocks: [
      { type: 'definition', term: 'drawings', text: 'Money an owner takes out.' }, { type: 'table', caption: 'Who pays', columns: ['Who', 'Amount'], rows: [['Bank', '1,200'], ['Till', '30']] },
      { type: 'journal_entry', title: 'Charge', lines: [{ account: 'Bank charges', debit: 320, credit: null }, { account: 'Bank', debit: null, credit: 320 }], narrative: 'From the statement' }, { type: 'list', style: 'number', items: ['Tick', 'Compare'] },
      { type: 'check_understanding', question: 'What is missing?', answer: 'The bill.' }, { type: 'check_understanding', question: 'And then?', answer: 'Ask for it.' }, { type: 'common_mistake', mistake: 'Netting off.', correction: 'Show both.' }, { type: 'key_point', text: 'Date it.' },
    ] },
    { id: 'worked-example', blocks: [{ type: 'worked_example', title: 'A month', scenario: 'It sells.', steps: ['Add up', 'Take off'], answer: 'It is 90.' }] },
    { id: 'summary', blocks: [{ type: 'takeaway', points: ['Keep it', 'Date it', 'Check it'] }] }, { id: 'sources-used', blocks: [{ type: 'paragraph', text: '[s1] A book' }] },
  ] }
  const sanitise = (t: string) => t.trim()
  it('keeps every block in its form, the answers at its end, and no working mark', () => {
    const sections = printedSections(COURSE, kept)!, text = words(createElement(LessonPrint, { title: 'Records', sections, sanitise })).split('\n').join(' | ')
    for (const part of ['Records', 'Introduction', 'We  | begin |  here.', 'Key concepts', 'Definition', 'Drawings', 'Who pays', '1,200', 'Till', 'Question 2 | And then?', '2. | Ask for it.', 'Bank charges', '320.00', 'From the statement', '1. | Tick', 'Question 1 | What is missing?', 'Common mistake', 'Netting off.', 'Show both.', 'Key point', 'Worked example', 'A month', '2. | Take off', 'It is 90.', 'Keep it']) expect(text).toContain(part)
    expect(text.indexOf('The bill.')).toBeGreaterThan(text.indexOf('Answers')); expect(text.indexOf('Answers')).toBeGreaterThan(text.indexOf('Keep it'))
    expect(text).not.toMatch(/\[s1\]|Sources used|A book/)
  })
  it('gives the Word file the same words, its tables as tables', () => {
    const blocks = printedLesson(COURSE, kept)!.body, said = blocks.map(b => b._type === 'tableBlock' ? `T:${b.headers.join('/')}` : b.children.map((c: { text: string }) => c.text).join(''))
    for (const part of ['Introduction', 'We begin here.', 'Drawings: Money an owner takes out.', 'T:Who/Amount', 'T:Account/Debit/Credit', 'Tick', 'Answer: The bill.', 'Common mistake: Netting off.', 'Show both.', 'A month', 'Keep it']) expect(said).toContain(part)
    expect(blocks.find(b => b.children?.some((c: { text: string; marks: string[] }) => c.text === 'begin' && c.marks.includes('strong')))).toBeDefined()
  })
  it('ED2: takes its kept headings and its neighbours as the page does', () => {
    const sections = printedSections(COURSE, { sections: [{ id: 'where-we-are', blocks: [{ type: 'paragraph', text: '"Records" showed it.' }] }, { id: 'teaching', blocks: [{ type: 'paragraph', text: 'Goods wait.' }] }] }, { topics: [{ opens: 'Goods', heading: 'Stock', lead: false }], before: 'Records', after: '' })!
    expect([sections[1].title, (sections[0].blocks[0] as { text: string }).text]).toEqual(['Stock', 'The previous lesson, \u201cRecords\u201d, showed it.'])
  })
  it('is left to its page when the blocks cannot be read, and an older article always', () => {
    for (const bad of [null, {}, { sections: [] }, { sections: [{ id: 'teaching' }] }]) expect(printedLesson(COURSE, bad)).toBeNull()
    expect(printedLesson({ kind: null }, kept)).toBeNull()
  })
  it('is never printed with a piece missing: a block or a section that is not known any more stops the book', () => {
    const [first, ...rest] = kept.sections
    for (const odd of [{ sections: [{ ...first, blocks: [...first.blocks, { type: 'table', caption: 'x', columns: ['a'], rows: 'none' }] }, ...rest] }, { sections: [...kept.sections, { id: 'an-old-part', blocks: [{ type: 'paragraph', text: 'x' }] }] }]) expect(() => printedLesson(COURSE, odd)).toThrow(LESSON_NOT_WHOLE)
  })
  it('the books draw it, and the contents are told the real first page of each part', () => {
    const course = { chapters: [{ _key: 'c', chapterTitle: 'One', lessons: [{ _id: 'l', title: 'Records', linkedArticles: [{ _id: 'a', title: 'Records', body: [], ...printedLesson(COURSE, kept), quizQuestions: [{ own: true, questionText: 'Why?', options: ['A', 'B'], correctIndex: 0, explanation: 'So.' }] }] }] }] }
    const seen: [number, number][] = [], tree = createElement(BookTemplate, { course, bookType: 'combined', edition: 'E', subtitle: 'Small', onPage: (at: number, page: number) => { seen.push([at, page]) } } as never)
    expect(words(tree)).toContain('Answers')
    const numbers: ((p: { pageNumber: number }) => unknown)[] = []
    const walk = (node: ReactNode): void => { if (Array.isArray(node)) node.forEach(walk); else if (isValidElement(node)) { const el = node as { type: unknown; props: { children?: ReactNode; render?: (p: { pageNumber: number }) => unknown } }; if (el.props.render) numbers.push(el.props.render); walk(typeof el.type === 'function' ? (el.type as (p: unknown) => ReactNode)(el.props) : el.props.children) } }
    walk(tree); expect(numbers.length).toBe(2)
    for (const page of [5, 4, 6]) expect(numbers[0]({ pageNumber: page })).toBe(String(page))
    numbers[1]({ pageNumber: 30 }); expect(seen).toEqual([[0, 5], [0, 4], [1, 30]])
  })
})

describe('the way to a planned course', () => {
  it('every part of the book tool reads a course through this file', () => {
    const dir = path.join(process.cwd(), 'app', 'api', getAdminPath(), 'ab-press')
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter(f => /route\.tsx?$/.test(f)).map(f => path.join(dir, f))
    expect(files.length).toBe(8)
    for (const file of [...files, path.join(process.cwd(), 'lib', 'ab-press-builder.ts')]) expect([path.basename(path.dirname(file)), readFileSync(file, 'utf8').includes('getCourseBySlug')]).toEqual([path.basename(path.dirname(file)), false])
  })
})
