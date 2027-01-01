import { PlannedLessonBody } from '@/components/course/PlannedLesson'
import { createElement } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Release B5: the public pages of a planned course. The database is a small table of rows; nothing is read from outside.
const D = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: '' }))
vi.mock('react', async (original) => ({ ...(await original<typeof import('react')>()), cache: <T,>(fn: T): T => fn }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => ({ get: () => null }), cookies: async () => ({ get: () => undefined }) }))
vi.mock('next/navigation', () => ({ notFound: vi.fn(() => { throw new Error('NOT_FOUND') }), permanentRedirect: vi.fn(), usePathname: () => '/', useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_: unknown, fn: unknown) => fn }))
vi.mock('@/lib/supabase-server', () => {
  const query = (table: string) => {
    let rows = [...(D.tables[table] ?? [])]
    const q = {
      select: () => q, order: (f: string) => { rows.sort((a, b) => Number(a[f]) - Number(b[f])); return q }, limit: () => q,
      eq: (f: string, v: unknown) => { rows = rows.filter(r => r[f] === v); return q },
      neq: (f: string, v: unknown) => { rows = rows.filter(r => r[f] === undefined || (r[f] !== null && r[f] !== v)); return q },
      in: (f: string, v: unknown[]) => { rows = rows.filter(r => v.includes(r[f])); return q },
      single: async () => (rows[0] ? { data: rows[0], error: null, status: 200 } : { data: null, error: { code: 'PGRST116' }, status: 406 }),
      then: (done: (r: unknown) => unknown) => Promise.resolve(D.fail === table ? { data: null, error: { code: '57014' }, status: 500 } : { data: rows, error: null, status: 200 }).then(done),
    }
    return q
  }
  return { getServerSupabase: () => ({ from: query }) }
})

import * as ReactModule from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { optionsOf, readPlannedCourse, readPlannedLesson, readPlannedTest } from './course-planned'
import { cleanLessonHtml, cleanLessonSections, plannedDay, timeCode, timeWords } from './course-planned-html'
import { readBeside } from './lesson-topics'
import { PLANNED_WORDING as W } from './course-planned-wording'
;(globalThis as { React?: unknown }).React = ReactModule

const design = {
  audience: 'People who keep the books of a small firm.', prerequisites: ['Reading a bank statement'], outcomes: [{ id: 'o1', text: 'Record a sale on credit' }, { id: 'o2', text: 'Prepare a trial balance' }],
  lessons: [{ id: 'l1', outcomes: ['o1'] }, { id: 'l2', outcomes: ['o2'] }, { id: 'l3', outcomes: [] }],
  assessment: [{ id: 'a1', kind: 'quiz', title: 'First quiz', outcomes: ['o1'] }, { id: 'a2', kind: 'exercise', title: 'Write it up', outcomes: ['o1', 'o2'] }, { id: 'a3', kind: 'case', title: 'Never made', outcomes: ['o2'] }],
}
const lesson = (n: number) => ({ id: `L${n}`, course_id: 'C1', chapter_id: 'H1', slug: `books-l${n}`, title: `Lesson title ${n}`, lesson_order: n, lesson_key: `l${n}` })
beforeEach(() => {
  D.fail = ''
  D.tables = {
    courses: [{ id: 'C1', slug: 'books', title: 'Books of a Small Firm', description: 'Keep the books.', level: 'beginner', status: 'published', kind: 'planned', show_on_sites: ['ab'], canonical_owner: 'accountingbody', is_featured: false },
      { id: 'C2', slug: 'draft-one', title: 'Draft', status: 'draft', kind: 'planned' }, { id: 'C3', slug: 'ordinary', title: 'Ordinary Course', description: 'As ever.', level: 'beginner', status: 'published', kind: null, show_on_sites: ['ab'], canonical_owner: 'accountingbody', is_featured: false }],
    course_designs: [{ course_id: 'C1', state: 'approved', version: 2, design: { courseDesign: design } }, { course_id: 'C2', state: 'approved', version: 1, design: { courseDesign: design } }],
    course_chapters: [{ id: 'H1', course_id: 'C1', chapter_title: 'The daily records', chapter_order: 1 }, { id: 'H3', course_id: 'C3', chapter_title: 'Old chapter', chapter_order: 1 }],
    course_lessons: [lesson(1), lesson(2), lesson(3), { ...lesson(1), id: 'L9', course_id: 'C3', chapter_id: 'H3', slug: 'ordinary-l1', lesson_key: null }],
    course_lesson_articles: [1, 2, 3].map(n => ({ lesson_id: `L${n}`, article_id: `A${n}`, article_order: 1 })).concat([{ lesson_id: 'L9', article_id: 'A9', article_order: 1 }]),
    articles: [1, 2, 3].map(n => ({ id: `A${n}`, title: `Lesson title ${n}`, slug: `item-${n}`, status: 'lesson', read_time: 10, valid_as_at: '2026-11-30', excerpt: 'Short.',
      content: '<h2>The teaching</h2>\n<p>A sale is recorded on the day [s1]. So is a refund [s2] and more [s7].</p>\n<table title="[s1]"></table>\n<h2>Sources used</h2>\n<p>[s1] What the model wrote.</p>' }))
      .concat([{ id: 'A9', title: 'Study note', slug: 'study-note', status: 'published', read_time: 5, valid_as_at: '', excerpt: '', content: '<p>Old note [s1]</p>' }]),
    content_source_uses: [{ source_id: 'S2', article_id: 'A1', used_for: 's2' }, { source_id: 'S1', article_id: 'A1', used_for: 's1' }, { source_id: 'S3', article_id: 'A1', used_for: 'a note' }],
    content_sources: [{ id: 'S1', title: 'Record keeping', publisher: 'The Tax Office', address: 'https://example.org/records', read_on: '2026-12-01' }, { id: 'S2', title: 'A printed handbook', publisher: null, address: null, read_on: '2026-12-02' }, { id: 'S3', title: 'Hidden', publisher: null, address: null, read_on: '2026-12-02' }],
    question_sets: [{ id: 'Q1', course_id: 'C1', design_version: 2, item_key: 'a1', title: 'First quiz' }, { id: 'Q2', course_id: 'C1', design_version: 2, item_key: 'a2', title: 'Write it up' }, { id: 'Q0', course_id: 'C1', design_version: 1, item_key: 'a3', title: 'An old one' }, { id: 'Q5', course_id: 'C2', design_version: 1, item_key: 'a1', title: 'Of a draft' }],
    questions: [{ id: 'q2', set_id: 'Q1', question_order: 2, type: 'scenario', question_text: 'Second?', option_a: 'Yes', option_b: 'No', option_c: null, option_d: null, correct_index: 1, explanation: 'Because.', case_id: 'k1', time_target_minutes: 5 },
      { id: 'q1', set_id: 'Q1', question_order: 1, type: 'multiple-choice', question_text: 'First?', option_a: 'A thing', option_b: 'Another', correct_index: 0, explanation: 'So.', time_target_minutes: 5 },
      { id: 'q3', set_id: 'Q2', question_order: 1, type: 'writing', question_text: 'Write one line.\nAnd another.', writing_model_answer: 'Line one\nLine two', writing_explanation: 'Why.', time_target_minutes: 20 },
      { id: 'q5', set_id: 'Q5', question_order: 1, type: 'multiple-choice', question_text: 'Hidden?', option_a: 'x', option_b: 'y', correct_index: 0 }],
    question_cases: [{ set_id: 'Q1', case_id: 'k1', title: 'The shop', exhibit_html: '<p>Figures</p>' }],
  }
})
type Page = (p: { params: Promise<Record<string, string>> }) => Promise<ReactModule.ReactElement>
const show = async (page: unknown, params: Record<string, string>) => renderToStaticMarkup(await (page as Page)({ params: Promise.resolve(params) })).replace(/&#x27;/g, "'").replace(/&amp;/g, '&')

describe('PG2: a course that goes out chapter by chapter', () => {
  const grow = () => {
    D.tables.courses[0].live_chapters = 1
    D.tables.course_designs[0].design = { courseDesign: { ...design, chapters: [{ id: 'c1', title: 'The daily records' }, { id: 'c2', title: 'The month end' }], lessons: design.lessons.map((l, i) => ({ ...l, chapter: i === 0 ? 'c1' : 'c2' })) } }
    for (const a of D.tables.articles) if (a.id === 'A2' || a.id === 'A3') a.status = 'lesson-draft'
  }
  it('shows the tests of its published chapters only, and names the chapters that follow', async () => {
    grow(); const c = await readPlannedCourse('books')
    expect(c).toMatchObject({ growing: { now: 1, of: 2, next: ['The month end'] }, minutes: 20 }); expect(c?.items.map(i => i.key)).toEqual(['a1'])
    // The draft of a later chapter's test is never given out, whoever asks for its address.
    expect(await readPlannedTest('books', 'a2')).toBeNull(); expect(await readPlannedTest('books', 'a1')).not.toBeNull()
  })
  it('the pages say it plainly, and offer no certificate before the last chapter', async () => {
    grow(); const page = await show((await import('@/app/free-courses/[slug]/page')).default, { slug: 'books' })
    expect(page).toContain('This course is published chapter by chapter: 1 of its 2 chapters is here now, and the others follow.'); expect(page).toContain('The month end'); expect(page).toContain(W.growingCertificate); expect(page).not.toContain(W.certificate('First quiz')); expect(page).not.toContain('Lesson title 2')
    const last = await show((await import('@/app/free-courses/[slug]/learn/[lessonSlug]/page')).default, { slug: 'books', lessonSlug: 'books-l1' })
    expect(last).toContain(W.growingLast); expect(last).not.toContain('finish the course')
  })
  it('a file stands on the course\'s page and at its lesson; one of a lesson that is not published yet waits with it', async () => {
    grow(); const file = (id: string, lesson_key: string | null, title: string) => ({ id, course_id: 'C1', lesson_key, title, about: 'A workbook to fill in.', file_key: `course/${id}-0a1b2c3d.xlsx`, public_address: `https://media.accountingbody.com/course/${id}-0a1b2c3d.xlsx`, bytes: 312_000 })
    D.tables.course_files = [file('f1', null, 'Cash workbook'), file('f2', 'l1', 'Sales day book'), file('f3', 'l2', 'Later workbook'), { ...file('f4', null, 'Odd one'), file_key: 'course/x.exe' }]
    expect((await readPlannedCourse('books'))?.files).toEqual([{ title: 'Cash workbook', about: 'A workbook to fill in.', address: '/free-courses/files/f1-0a1b2c3d.xlsx', facts: 'Excel workbook, 0.3 MB', lesson: null }, { title: 'Sales day book', about: 'A workbook to fill in.', address: '/free-courses/files/f2-0a1b2c3d.xlsx', facts: 'Excel workbook, 0.3 MB', lesson: { slug: 'books-l1', title: 'Lesson title 1' } }])
    const page = await show((await import('@/app/free-courses/[slug]/page')).default, { slug: 'books' }), at = await show((await import('@/app/free-courses/[slug]/learn/[lessonSlug]/page')).default, { slug: 'books', lessonSlug: 'books-l1' })
    expect(page).toContain('Sales day book'); expect(page).toContain('Used in the lesson “Lesson title 1”'); expect(page).not.toContain('Later workbook'); expect(at).toContain('Sales day book'); expect(at).toContain('Files for this lesson')
    // FR1: a file of the whole course stands in every lesson too, under its own heading.
    expect(at).toContain('Cash workbook'); expect(at).toContain('Files for this course'); expect(at).not.toContain('Later workbook')
    // CL1: the page names no address of ours that the EthioTax Worker would turn into one of its own.
    expect(page).toContain('href="/free-courses/files/f2-0a1b2c3d.xlsx"'); expect(page).not.toContain('media.accountingbody.com/course')
  })
})

describe('what a visitor may read of a planned course', () => {
  it('its promise, its time and its tests, each test after the last lesson that serves it', async () => {
    expect(await readPlannedCourse('books')).toEqual({
      audience: design.audience, prerequisites: design.prerequisites, outcomes: ['Record a sale on credit', 'Prepare a trial balance'], minutes: 60, growing: null, files: [],
      items: [{ key: 'a1', kind: 'quiz', title: 'First quiz', questions: 2, marked: 2, after: 'books-l1' }, { key: 'a2', kind: 'exercise', title: 'Write it up', questions: 1, marked: 0, after: 'books-l2' }],
    })
  })
  it('nothing of a draft, of an ordinary course, or at an address that is no course', async () => {
    for (const slug of ['draft-one', 'ordinary', 'nowhere']) { expect(await readPlannedCourse(slug)).toBeNull(); expect(await readPlannedTest(slug, 'a1')).toBeNull() }
    D.tables.articles[0].status = 'lesson-draft'
    expect(await readPlannedLesson('A1')).toEqual({ validAsAt: null, minutes: null, html: '' })
    expect(await readPlannedLesson('A9')).toEqual({ validAsAt: null, minutes: null, html: '' })
  })
  it('a test: its questions in order, a case beside its question; an item of an older design or a strange key is none', async () => {
    const quiz = await readPlannedTest('books', 'a1')
    expect(quiz?.quizQuestions.map(q => [q.id, q.type, q.questionText, q.options, q.correctIndex, q.caseId, q.timeTargetMinutes])).toEqual([['q1', 'multiple-choice', 'First?', ['A thing', 'Another'], 0, undefined, 5], ['q2', 'scenario', 'Second?', ['Yes', 'No'], 1, 'k1', 5]])
    expect(quiz?.cases).toEqual([{ caseId: 'k1', title: 'The shop', exhibitHtml: '<p>Figures</p>' }])
    expect((await readPlannedTest('books', 'a2'))?.quizQuestions[0]).toMatchObject({ type: 'writing', writingModelAnswer: 'Line one\nLine two', writingExplanation: 'Why.' })
    expect(quiz).toMatchObject({ showTimer: false, showMap: true, theme: 'light' })
    D.tables.questions.push({ id: 'q0', set_id: 'Q0', question_order: 1, type: 'multiple-choice', question_text: 'Of the old design?', option_a: 'x', option_b: 'y', correct_index: 0 })
    for (const key of ['a3', 'a01', '__proto__', '']) expect(await readPlannedTest('books', key)).toBeNull()
    // A strange address asks the database nothing.
    D.fail = 'courses'; expect(await readPlannedTest('books', '../a1')).toBeNull()
  })
  it('ED1: a lesson is drawn from its checked blocks in the one form, under its kept headings, with no working mark; a failed read of the headings is an error', async () => {
    const item = D.tables.articles.find(a => a.id === 'A1')!
    item.content_blocks = { sections: [{ id: 'where-we-are', blocks: [{ type: 'paragraph', text: 'We begin [s1].' }] }, { id: 'teaching', blocks: [{ type: 'paragraph', text: 'Goods wait [s2].' }, { type: 'paragraph', text: 'They cost money.' }] }, { id: 'sources-used', blocks: [{ type: 'paragraph', text: '[s1] A guide' }] }] }
    D.tables.course_lesson_topics = [{ article_id: 'A1', place: 1, opens: 'Goods', heading: 'Stock that waits', lead: false }, { article_id: 'A2', place: 1, opens: 'They', heading: 'Of another lesson', lead: false }]
    expect((await readPlannedLesson('A1')).html).toBe('<h2>Introduction</h2>\n<p class="ce-paragraph">We begin.</p>\n<h2>Stock that waits</h2>\n<p class="ce-paragraph">Goods wait.</p>\n<p class="ce-paragraph">They cost money.</p>')
    // ED2: the neighbours' names come from the course itself, by the lessons' own order.
    item.content_blocks = { sections: [{ id: 'where-we-are', blocks: [{ type: 'paragraph', text: '"Lesson title 2" comes later.' }] }, { id: 'whats-next', blocks: [{ type: 'paragraph', text: 'Done. "Lesson title 2" goes on.' }] }] }
    expect((await readPlannedLesson('A1')).html).toBe('<h2>Introduction</h2>\n<p class="ce-paragraph">\u201cLesson title 2\u201d comes later.</p>\n<h2>Looking ahead</h2>\n<p class="ce-paragraph">Done. The next lesson, \u201cLesson title 2\u201d, goes on.</p>')
    // The second lesson is told the first as the one before; a lesson of another course with the same place is none.
    const second = D.tables.articles.find(a => a.id === 'A2')!; second.status = 'lesson'
    second.content_blocks = { sections: [{ id: 'where-we-are', blocks: [{ type: 'paragraph', text: '"Lesson title 1" showed it.' }] }] }
    D.tables.course_lessons.unshift({ id: 'LX', course_id: 'C9', title: 'Of another course', lesson_key: 'l1' })
    expect((await readPlannedLesson('A2')).html).toContain('The previous lesson, \u201cLesson title 1\u201d, showed it.')
    // Lessons of two courses asked together: each is told the neighbours of its own course.
    D.tables.course_lessons.push({ id: 'LY', course_id: 'C9', title: 'The other second', lesson_key: 'l2' }); D.tables.course_lesson_articles.push({ lesson_id: 'LX', article_id: 'AX' })
    const both = await readBeside(['A1', 'AX', 'A-none'], 'admin')
    expect([both.get('A1')?.after, both.get('AX')?.after, both.get('A-none')]).toEqual(['Lesson title 2', 'The other second', { topics: [], before: '', after: '' }])
    for (const table of ['course_lesson_articles', 'course_lessons']) { D.fail = table; await expect(readPlannedLesson('A1')).rejects.toThrow('could not be read') }
    D.fail = 'course_lesson_topics'; await expect(readPlannedLesson('A1')).rejects.toThrow('the headings could not be read')
    D.fail = ''; item.content_blocks = { sections: [{ id: 'an-old-part', blocks: [] }] }; expect((await readPlannedLesson('A1')).html).toBe('')
  })
  it('OW2: a lesson\'s page shows no source, so none is read for it: one read, of the lesson itself', async () => {
    D.fail = 'content_source_uses'; expect(await readPlannedLesson('A1')).toEqual({ validAsAt: '2026-11-30', minutes: 10, html: '' })
    expect(readFileSync(join(process.cwd(), 'lib/course-planned.ts'), 'utf8')).not.toMatch(/content_source_uses|content_sources/)
  })
  it('a failed read is an error, never an empty course', async () => {
    for (const table of ['courses', 'course_designs', 'course_lessons', 'question_sets', 'questions']) { D.fail = table; await expect(readPlannedCourse('books')).rejects.toThrow('could not be read (57014)') }
    D.fail = 'articles'; await expect(readPlannedLesson('A1')).rejects.toThrow('lesson could not be read')
    // OW2: the kept sources are not read for a lesson's page, so their failure cannot fail it.
    D.fail = 'content_sources'; expect(await readPlannedLesson('A1')).toEqual({ validAsAt: '2026-11-30', minutes: 10, html: '' })
    D.fail = 'question_cases'; await expect(readPlannedTest('books', 'a1')).rejects.toThrow('exhibits could not be read')
  })
})

describe('a lesson\'s text', () => {
  it('OW1: a course lesson is our own clean text: no written list of sources and no mark, known or not; a tag is never touched', () => {
    expect(cleanLessonHtml('<h2>One</h2>\n<p>A fact [s1], another [s2][s3] and [s12]. Not a mark: [s0], [s123], [S1], [1].</p><a title="[s1]">x</a>\n<h2>Sources used</h2><p>[s1] said</p>'))
      .toBe('<h2>One</h2>\n<p>A fact, another and. Not a mark: [s0], [s123], [S1], [1].</p><a title="[s1]">x</a>')
    expect(cleanLessonHtml('<p>No mark here.</p>')).toBe('<p>No mark here.</p>')
    // OW2: any run of spaces before a mark goes with it, a non-breaking one too; a mark that stood alone in bold leaves nothing.
    expect(cleanLessonHtml('<p>Two spaces  [s1]. A hard one\u00a0[s2]. Bold <strong>[s3]</strong> and <em> [s4]</em> gone, <strong>kept</strong>.</p>')).toBe('<p>Two spaces. A hard one. Bold and gone, <strong>kept</strong>.</p>')
    // OW3: a mark alone in bold or italics goes with them; four asterisks that no mark left stand as they were.
    expect(cleanLessonSections([{ id: 'teaching', blocks: [{ type: 'paragraph', text: 'Two spaces  [s1]. Bold **[s2]** gone, italics *[s3][s4]* gone, **kept**, *kept* and card **** 1234.' }] }])).toEqual([{ id: 'teaching', blocks: [{ type: 'paragraph', text: 'Two spaces. Bold gone, italics gone, **kept**, *kept* and card **** 1234.' }] }])
    // TD1C: two bold pieces with only a mark between them stay two.
    expect(cleanLessonSections([{ id: 'teaching', blocks: [{ type: 'paragraph', text: '**Cost** [s1] **Value** and *one* [s2] *two*; **[s3]** first.' }] }])).toEqual([{ id: 'teaching', blocks: [{ type: 'paragraph', text: '**Cost** **Value** and *one* *two*; first.' }] }])
    // SM2: glued to the word before it, and the place where the first asterisks close a bold piece instead.
    const shown = (text: string) => (cleanLessonSections([{ id: 'teaching', blocks: [{ type: 'paragraph', text }] }])[0].blocks[0] as { text: string }).text
    expect(shown('The cost rises.**[s3]** Then it falls.**[s1][s2]**')).toBe('The cost rises. Then it falls.'); expect(shown('**Cost**[s1]** is due**')).toBe('**Cost**** is due**')
    expect(cleanLessonHtml('<p>card **** 1234 and <em>kept</em></p>')).toBe('<p>card **** 1234 and <em>kept</em></p>')
  })
  it('OW1: the planner\'s reading panel shows the same: the part "sources-used" goes, and a mark goes from every word of every block', () => {
    const sections = [
      { id: 'teaching', title: 'The teaching', blocks: [{ type: 'paragraph', text: 'A sale is recorded [s1]. So is a refund [s2][s3].' }, { type: 'table', rows: [['Cash [s4]', '10']], caption: 'A table [s5]' }] },
      { id: 'sources-used', title: 'Sources used', blocks: [{ type: 'paragraph', text: '[s1] What was taken.' }] },
    ]
    const before = JSON.stringify(sections)
    expect(cleanLessonSections(sections)).toEqual([{ id: 'teaching', title: 'The teaching', blocks: [{ type: 'paragraph', text: 'A sale is recorded. So is a refund.' }, { type: 'table', rows: [['Cash', '10']], caption: 'A table' }] }])
    expect(JSON.stringify(sections)).toBe(before)
  })
  it('says a time and a day as people do', () => {
    expect([0, 3, 41, 60, 61, 90, 151].map(timeWords)).toEqual(['', '5 minutes', '45 minutes', '1 hour', '1 hour 30 minutes', '1 hour 30 minutes', '3 hours'])
    expect([0, 41, 60, 61, 151].map(timeCode)).toEqual(['', 'PT45M', 'PT1H', 'PT1H30M', 'PT3H'])
    expect([plannedDay('2026-11-30'), plannedDay('2026-13-01'), plannedDay(null)]).toEqual(['30 November 2026', '', ''])
  })
})

describe('the pages', () => {
  it('OW1: the lesson: its text as our own (no mark, no list of sources, no address of a source), its day, the tests that follow; no study-note card and no untrue credit', async () => {
    const { default: page } = await import('@/app/free-courses/[slug]/learn/[lessonSlug]/page')
    const html = await show(page, { slug: 'books', lessonSlug: 'books-l1' })
    expect(html).toContain('A sale is recorded on the day. So is a refund and more.')
    for (const x of ['#source-', 'id="source-', 'example.org/records', 'The Tax Office', 'A printed handbook', 'Sources used', 'What the model wrote', 'day [s1]', '[s2]', '[s7]', 'lesson-mark']) expect([x, html.includes(x)]).toEqual([x, false])
    expect(html).not.toContain('What the model wrote'); expect(html).not.toContain('Hidden'); expect(html).not.toContain('[s7]')
    expect(html).toContain(W.asAt('30 November 2026')); expect(html).toContain('About 10 minutes')
    expect(html).toContain('href="/free-courses/books/test/a1"'); expect(html).not.toContain('/test/a2')
    expect(html).not.toContain('View original article'); expect(html).not.toContain('qualified accountants'); expect(html).toContain(W.made)
    expect(await show(page, { slug: 'books', lessonSlug: 'books-l2' })).toContain('/test/a2')
  })
  it('an ordinary course\'s lesson stands as before', async () => {
    const { default: page } = await import('@/app/free-courses/[slug]/learn/[lessonSlug]/page')
    const html = await show(page, { slug: 'ordinary', lessonSlug: 'ordinary-l1' })
    for (const x of ['View original article', 'Study Notes', 'Old note [s1]', 'Written or reviewed by qualified accountants']) expect(html).toContain(x)
    for (const x of [W.made, W.testOffer, 'About 5']) expect(html).not.toContain(x)
  })
  it('the course: outcomes, who it is for, what is needed, its time and its tests; the label says what the page shows', async () => {
    const { default: page } = await import('@/app/free-courses/[slug]/page')
    const html = await show(page, { slug: 'books' })
    for (const x of ['Record a sale on credit', design.audience, 'Reading a bank statement', 'About 1 hour', '/test/a1', '/test/a2', 'Quiz · 2 questions', 'Written exercise · 1 question', W.made]) expect(html).toContain(x)
    expect(html).not.toContain('qualified accountants')
    const label = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1])
    expect(label).toMatchObject({ teaches: ['Record a sale on credit', 'Prepare a trial balance'], coursePrerequisites: ['Reading a bank statement'], offers: { category: 'Free', price: 0 }, hasCourseInstance: { courseMode: 'Online', courseWorkload: 'PT1H' } })
    const old = await show(page, { slug: 'ordinary' })
    expect(old).toContain('Written or reviewed by qualified accountants. Always free.')
    for (const x of ['hasCourseInstance', 'offers', W.outcomesTitle, W.testsTitle, W.made]) expect(old).not.toContain(x)
  })
  it('the test: the question player, the way back, and search engines asked not to list it; anything else is not found', async () => {
    const { default: page, generateMetadata } = await import('@/app/free-courses/[slug]/test/[item]/page')
    const html = await show(page, { slug: 'books', item: 'a1' })
    for (const x of ['First quiz', 'First?', W.testsHelp, 'href="/free-courses/books/learn/books-l1"', 'href="/free-courses/books"', '2 remaining']) expect(html).toContain(x)
    expect(await generateMetadata({ params: Promise.resolve({ slug: 'books', item: 'a1' }) })).toMatchObject({ title: 'First quiz — Books of a Small Firm', robots: { index: false, follow: true }, alternates: { canonical: 'https://accountingbody.com/free-courses/books/test/a1' } })
    for (const [slug, item] of [['books', 'a3'], ['books', 'x'], ['ordinary', 'a1'], ['draft-one', 'a1'], ['nowhere', 'a1']]) await expect(show(page, { slug, item })).rejects.toThrow('NOT_FOUND')
    expect(await generateMetadata({ params: Promise.resolve({ slug: 'draft-one', item: 'a1' }) })).toEqual({ title: 'Test Not Found', robots: { index: false, follow: true } })
    const exercise = await show(page, { slug: 'books', item: 'a2' })
    expect(exercise).toContain('whitespace-pre-line text-navy-950">Write one line.\nAnd another.')
  })
  it('a set of written answers: lines stay lines, and nothing to submit or score', () => {
    const player = readFileSync(join(process.cwd(), 'components/QuizBankRenderer.tsx'), 'utf8')
    expect(player.split('whitespace-pre-line').length - 1).toBe(3)
    expect(player).toContain("const nothingToMark = questions.every(qq => qq.type === 'writing')")
    expect(player).toContain('allAnswered && !nothingToMark ? (')
  })
  it('says nothing the legal rules forbid: no promise of a qualification, and that it is education and not advice', () => {
    // One sentence names the certificate of completion, and says in the same breath what it is not.
    expect(W.certificate('Final check')).toContain('not a qualification')
    const all = JSON.stringify({ ...W, certificate: undefined, growingCertificate: undefined }) + W.asAt('x')
    expect(all).not.toMatch(/accredit|certif|qualif|guarantee|expert|official|endorse/i)
    expect(W.made).toContain('not professional advice'); expect(W.made).toContain('a person read the course and signed it off')
  })
})

describe('the words are true of every planned course (MW6)', () => {
  it('OW1: a lesson is drawn as our own text: no list of sources, no mark and no word of a source beside it', () => {
    const html = renderToStaticMarkup(createElement(PlannedLessonBody, { content: '<h2>One</h2><p>Text [s1].</p>\n<h2>Sources used</h2>\n<p>[s1] A guide.</p>', facts: { validAsAt: null, minutes: 5, html: '' } }))
    {
      expect(html).toContain('<p>Text.</p>')
      for (const x of ['Sources used', '[s1]', 'A guide', 'example.org', 'lesson-mark', 'cites', '<sup', '<ol']) expect(html).not.toContain(x)
    }
  })
  it('nothing is said of a check of the tests or of a sentence without a source, and no team of people stands over a planned course', () => {
    // OW2: a reader sees no source mark (OW1), so the sentence names what was checked in words a reader can follow; it still claims no check of a sentence that rests on no publication.
    expect(W.made).toBe('What this course takes from a publication was checked against that publication, and a person read the course and signed it off before it was published. It is education, not professional advice. Always free.')
    expect(W.neededNothing).toBe('No earlier course or knowledge is asked for.')
    const page = readFileSync(join(process.cwd(), 'app/free-courses/[slug]/page.tsx'), 'utf8')
    expect(page).toContain('{planned\n                  ? <p className="font-display text-navy-950 text-lg">{name}</p>\n')
  })
  it('after a lost answer the publishing part says so in its own place', () => {
    const stage = readFileSync(join(process.cwd(), 'components/course-planner/QualityStage.tsx'), 'utf8')
    expect(stage).toContain("if (!quiet) setMessage({ tone: 'danger', text: W.somethingWrong, at })")
    expect(stage).toContain("const got = await send(request('POST', body), '', false, at)")
  })
})

describe('MB5F: the right answer is the option, not its place', () => {
  it('an empty option before the right one shifts nothing; a right answer that is empty marks none', () => {
    expect(optionsOf(['a', '', 'c', 'd'], 2)).toEqual({ options: ['a', 'c', 'd'], correctIndex: 1 })
    expect(optionsOf(['a', 'b', 'c', 'd'], 3)).toEqual({ options: ['a', 'b', 'c', 'd'], correctIndex: 3 })
    expect(optionsOf(['a', ' ', null, 'd'], 1)).toEqual({ options: ['a', 'd'], correctIndex: -1 })
  })
})

it('OW1: no page of a reader draws a source mark or a list of sources any more', () => {
  for (const f of ['components/course/PlannedLesson.tsx', 'components/news/News.tsx']) expect(readFileSync(join(process.cwd(), f), 'utf8')).not.toMatch(/lesson-mark|sourceNumber|sources\.map|sourcesTitle|plannedLessonHtml/)
})
