// ED1: one editorial form for the page, the planner and the book. Each rule of lib/lesson-form.ts, and that the kept text is never touched.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import NotePreview from '@/components/content-studio/NotePreview'
import { openingOf, readerHtml, readerSections, renamedHtml, topicsFrom, besideFrom, typeset, type Beside, type LessonSection, type TopicHeading } from './lesson-form'
import { readableNoteHtml } from './note-html'
import type { Block } from '@/lib/content-engine/types'

const p = (text: string): Block => ({ type: 'paragraph', text })
const lesson: LessonSection[] = [
  { id: 'where-we-are', title: 'x', blocks: [p('In "Records to keep" you saw that it\'s the owner\'s "own" money. Then "this" came.')] },
  { id: 'teaching', title: 'x', blocks: [p('Start here.'), { type: 'definition', term: 'sales tax', text: 'A tax.' }, p('**Unsold stock.** What you bought.'), { type: 'common_mistake', mistake: 'Adding it.', correction: 'Take it off.' }, p('The end.')] },
  { id: 'worked-example', title: 'x', blocks: [{ type: 'worked_example', title: 'One month', scenario: 'It sells.', steps: ['9,750 x 20% = 1,950', '100 - 40 = 60'], answer: 'It is 60.' }] },
  { id: 'practice', title: 'x', blocks: [p('A shop.'), { type: 'check_understanding', question: 'Why?', answer: 'So.' }, { type: 'check_understanding', question: 'How?', answer: 'Thus.' }] },
  { id: 'summary', title: 'x', blocks: [{ type: 'takeaway', points: ['Keep it'] }] },
  { id: 'whats-next', title: 'x', blocks: [p('All is entered. "Cash and profit" shows where it went. "Again" is not touched.')] },
]
const topics: TopicHeading[] = [{ opens: 'Start here', heading: 'First things', lead: false }, { opens: '**Unsold stock.**', heading: 'Unsold stock', lead: true }, { opens: 'The end', heading: "The owner's part", lead: false }]
const beside: Beside = { topics, before: 'Records to keep', after: 'Cash and profit' }

describe('the parts of a lesson', () => {
  const shown = readerSections(lesson, beside)
  it('take the names a textbook gives them, and the main part stands under its topics', () => {
    expect(shown.map(s => s.title)).toEqual(['Introduction', 'First things', 'Unsold stock', 'The owner\u2019s part', 'Worked example', 'Check your understanding', 'Summary', 'Looking ahead'])
    expect(new Set(shown.map(s => s.id)).size).toBe(shown.length)
  })
  it('a bold opening that became the heading is not said twice; every other block is there, in order', () => {
    expect(shown[2].blocks).toEqual([p('What you bought.'), { type: 'common_mistake', mistake: 'Adding it.', correction: 'Take it off.' }])
    expect(shown.flatMap(s => s.blocks)).toHaveLength(lesson.flatMap(s => s.blocks).length)
  })
  it('no label repeats the heading above it, questions are numbered, a term begins with a capital', () => {
    const html = readerHtml(shown)
    expect(html).not.toMatch(/ce-label">(Worked example|Key takeaways|Check your understanding)</)
    expect(html).toContain('ce-label">Question 1<'); expect(html).toContain('ce-label">Question 2<'); expect(html).toContain('<dt>Sales tax</dt>'); expect(html).toContain('ce-label">Common mistake<')
  })
  it('the neighbours are introduced before they are named, once each', () => {
    expect(openingOf(shown[0].blocks[0])).toBe('In the previous lesson, \u201cRecords to keep\u201d, you saw that it\u2019s the owner\u2019s \u201cown\u201d money. Then \u201cthis\u201d came.')
    expect(openingOf(shown[7].blocks[0])).toBe('All is entered. The next lesson, \u201cCash and profit\u201d, shows where it went. \u201cAgain\u201d is not touched.')
    const one = (id: string, text: string, before = 'Two sides', after = 'Double entry') => openingOf(readerSections([{ id, title: '', blocks: [p(text)] }], { topics: [], before, after })[0].blocks[0])
    expect(one('where-we-are', '"Two sides" showed you how.')).toBe('The previous lesson, \u201cTwo sides\u201d, showed you how.')
    expect(one('where-we-are', '"Two sides" means that each event is entered twice.')).toBe('\u201cTwo sides\u201d means that each event is entered twice.')
    expect(one('where-we-are', 'With "Two sides" the year was entered.')).toBe('With the previous lesson, \u201cTwo sides\u201d, the year was entered.')
    expect(one('where-we-are', 'In the previous lesson, "Two sides", you saw it.')).toBe('In the previous lesson, \u201cTwo sides\u201d, you saw it.')
    expect(one('whats-next', 'The next lesson, Double entry, takes them.')).toBe('The next lesson, \u201cDouble entry\u201d, takes them.')
    expect(one('whats-next', 'The next lesson, "Double entry", takes them.')).toBe('The next lesson, \u201cDouble entry\u201d, takes them.')
  })
  it('ED2: only the lesson that really stands there is introduced so: a quoted term, an earlier lesson or an unknown neighbour is left as it is', () => {
    const one = (id: string, text: string, before: string, after: string) => openingOf(readerSections([{ id, title: '', blocks: [p(text)] }], { topics: [], before, after })[0].blocks[0])
    expect(one('where-we-are', '"Cash basis" means money in and out.', 'Two sides', '')).toBe('\u201cCash basis\u201d means money in and out.')
    expect(one('where-we-are', '"Two sides" showed you how.', '', '')).toBe('\u201cTwo sides\u201d showed you how.')
    expect(one('whats-next', 'You know it all. "Margin" is a word to keep.', 'x', '')).toBe('You know it all. \u201cMargin\u201d is a word to keep.')
    expect(one('whats-next', 'The next lesson, however, is long.', 'x', 'Two sides')).toBe('The next lesson, however, is long.')
    expect(one('where-we-are', '"The builder\'s price & cost" ended it.', "The Builder\u2019s price and cost", '')).toBe('The previous lesson, \u201cThe builder\u2019s price & cost\u201d, ended it.')
    expect(one('whats-next', 'The next lesson, Accruals, prepayments and matching, sorts them.', 'x', 'Accruals, prepayments and matching')).toBe('The next lesson, \u201cAccruals, prepayments and matching\u201d, sorts them.')
  })
  it('only the first paragraph that names a neighbour is changed', () => {
    const two = readerSections([{ id: 'whats-next', title: '', blocks: [p('"Cash" shows it.'), p('"Cash" shows more.')] }], { topics: [], before: '', after: 'Cash' })[0].blocks.map(openingOf)
    expect(two).toEqual(['The next lesson, \u201cCash\u201d, shows it.', '\u201cCash\u201d shows more.'])
  })
  it('the kept lesson itself is not changed', () => { const before = JSON.stringify(lesson); readerSections(lesson, beside); expect(JSON.stringify(lesson)).toBe(before) })
})

describe('headings', () => {
  const titles = (blocks: Block[], kept: TopicHeading[] = []) => readerSections([{ id: 'teaching', title: '', blocks }], { topics: kept, before: '', after: '' }).map(s => `${s.title}:${s.blocks.length}`)
  it('a lesson that brings its own stands under them, and kept ones are not laid over it', () => {
    expect(titles([{ type: 'heading', level: 2, text: 'Debits' }, p('a'), { type: 'heading', level: 3, text: 'small' }, p('b'), { type: 'heading', level: 2, text: 'Credits' }, p('c')], [{ opens: 'a', heading: 'Z', lead: false }])).toEqual(['Debits:3', 'Credits:1'])
  })
  it('ED2: of two headings in a row neither is lost; a definition is found by its whole term', () => {
    const shown = readerSections([{ id: 'teaching', title: '', blocks: [{ type: 'heading', level: 2, text: 'Costs' }, { type: 'heading', level: 2, text: 'Fixed' }, p('a')] }])
    expect(shown).toEqual([{ id: 'teaching', title: 'Costs', blocks: [{ type: 'heading', level: 3, text: 'Fixed' }, p('a')] }])
    const term = (t: string): Block => ({ type: 'definition', term: t, text: 'x' })
    expect(titles([term('contribution margin'), term('contribution')], [{ opens: 'contribution', heading: 'Contribution', lead: false }])).toEqual(['Key concepts:1', 'Contribution:1'])
  })
  it('with none at all there is one plain name; one whose block has changed is left out', () => {
    expect(titles([p('a'), p('b')])).toEqual(['Key concepts:2'])
    expect(titles([p('a'), p('b')], [{ opens: 'gone', heading: 'X', lead: false }, { opens: 'b', heading: 'Y', lead: false }])).toEqual(['Key concepts:1', 'Y:1'])
  })
  it('rows become headings in their order; a row of another form is none', () => {
    expect(topicsFrom([{ place: 2, opens: 'b', heading: ' B ', lead: true }, { place: 1, opens: 'a', heading: 'A', lead: false }, { place: 3, opens: '', heading: 'x' }, { place: 4, opens: 'c', heading: ' ' }, {}])).toEqual([{ opens: 'a', heading: 'A', lead: false }, { opens: 'b', heading: 'B', lead: true }])
  })
})

describe('printed signs', () => {
  it.each([
    ['He said "yes" and "no".', 'He said \u201cyes\u201d and \u201cno\u201d.'], ['**"Bold"** and ("in")', '**\u201cBold\u201d** and (\u201cin\u201d)'], ["a line reading 'transfer 2,000' could be", 'a line reading \u2018transfer 2,000\u2019 could be'],
    ["the customers' balances and two months' time", 'the customers\u2019 balances and two months\u2019 time'], ['charge = (cost - residual value) \u00f7 years', 'charge = (cost \u2212 residual value) \u00f7 years'], ['9,750 x 20% = 1,950', '9,750 \u00d7 20% = 1,950'], ['a well-known one, 2024-25', 'a well-known one, 2024-25'], ['-3,200 and (-5)', '\u22123,200 and (\u22125)'], ['box x marks', 'box x marks'],
    ['10 - 12 days', '10 - 12 days'], ['Bank - current account', 'Bank - current account'], ['12 x £20 = £240', '12 \u00d7 £20 = £240'], ['=SUMIF(A:A,"Sales",B:B)', '=SUMIF(A:A,"Sales",B:B)'], ["the line '£500' alone", 'the line \u2018£500\u2019 alone'], ['a "non-" word', 'a \u201cnon-\u201d word'], ['"\'Yes,\' he said"', '\u201c\u2018Yes,\u2019 he said\u201d'], ['profit = revenue - costs', 'profit = revenue \u2212 costs'],
    ['Look at Bank - current account; the change = new - old.', 'Look at Bank - current account; the change = new \u2212 old.'], ['In Bank - current account, interest = 5,000 - 200, and it is paid.', 'In Bank - current account, interest = 5,000 \u2212 200, and it is paid.'],
    // From a lesson of the first course: a chain of sums goes on behind each semicolon.
    ['revenue - cost = gross profit; - expenses = operating profit; - tax = profit.', 'revenue \u2212 cost = gross profit; \u2212 expenses = operating profit; \u2212 tax = profit.'],
    ['£500 - £200 is £300', '£500 \u2212 £200 is £300'], ['a fee of £200 - £500', 'a fee of £200 - £500'], ['£1,200.50 - £900', '£1,200.50 \u2212 £900'], ['£500 - $200', '£500 - $200'], ['**-£200** and -5', '**\u2212£200** and \u22125'], ['=A1&"-"&B1', '=A1&"-"&B1'], ['=B2*SUMIF(A:A,"Sales",B:B)', '=B2*SUMIF(A:A,"Sales",B:B)'],
    ['a non-"cash" item, a "non-" word', 'a non-\u201ccash\u201d item, a \u201cnon-\u201d word'], ["in the '90s the owners' share", 'in the \u201990s the owners\u2019 share'],
  ])('%s', (typed, printed) => expect(typeset(typed)).toBe(printed))
})

it('ED2: a step of a calculation has the true minus without an equals sign; a term keeps the small letter of its name', () => {
  const [s] = readerSections([{ id: 'teaching', title: '', blocks: [{ type: 'calculation', title: 'Spread', steps: [{ label: 'Bank - current account', working: 'cost - residual value', result: 'the rest' }] }, { type: 'definition', term: 'iXBRL', text: 'x' }, { type: 'definition', term: 'e-invoice', text: 'x' }] }])
  expect(s.blocks).toEqual([{ type: 'calculation', title: 'Spread', steps: [{ label: 'Bank - current account', working: 'cost \u2212 residual value', result: 'the rest' }] }, { type: 'definition', term: 'iXBRL', text: 'x' }, { type: 'definition', term: 'E-invoice', text: 'x' }])
})
it('ED2: what the screen was sent is read by its form', () => {
  expect(besideFrom({ topics: [{ opens: 'a', heading: 'A', lead: true }, 7, { opens: 'b', heading: 'B' }], before: 'x', after: 3 })).toEqual({ topics: [{ opens: 'a', heading: 'A', lead: true }, { opens: 'b', heading: 'B', lead: false }], before: 'x', after: '' })
  for (const odd of [null, undefined, [], 'x']) expect(besideFrom(odd)).toEqual({ topics: [], before: '', after: '' })
})
it('the planner draws exactly what the page shows', () => {
  const shown = readerSections(lesson, beside), preview = renderToStaticMarkup(createElement(NotePreview, { sections: shown }))
  const plain = (html: string) => html.replace(/\n/g, '').replace(/ tabindex="0"| role="group"| aria-label="Table"/gi, '').replace(/&#x27;/g, '&#39;')
  expect(plain(preview)).toBe(plain(readableNoteHtml(readerHtml(shown))))
})
it('in the book a title stands with its first text, an answer with its label, and a bullet with its words', () => {
  const src = readFileSync(join(process.cwd(), 'components/book/LessonPrint.tsx'), 'utf8')
  expect(src).toContain('<View key={i} style={s.row} wrap={false}>'); expect(src).toContain('<View wrap={false}><Text style={s.label}>{L.answer}</Text>{para(b.answer)}</View>')
  expect(src).toContain('b.lines.length <= 12'); expect(src).toContain('b.steps.length <= 12'); expect(src).toContain('b.rows.length <= 18 && b.rows.flat().join("").length <= 1600')
  expect(src).toContain(': withHeading(x.blocks[0])'); expect(src).toContain('i === 0 && withHeading(b) ? null')
  expect(src).toMatch(/n === 0 && opening\n\s+\? <View wrap=\{false\}><Text style=\{s\.lesson\}>/)
})
it('a lesson that can only be shown from its kept page takes the names too', () => {
  expect(renamedHtml('<h2>Where we are</h2><h2>The teaching</h2><h2>Practice</h2><h2>What&#39;s next</h2><p>The teaching</p>')).toBe('<h2>Introduction</h2><h2>Key concepts</h2><h2>Check your understanding</h2><h2>Looking ahead</h2><p>The teaching</p>')
})
describe('migration 0090', () => {
  const sql = readFileSync(join(process.cwd(), 'migrations/0090_lesson_topics.sql'), 'utf8'), rows = [...sql.matchAll(/^ {4}\('((?:[^']|'')+)', (\d+), '((?:[^']|'')+)', '((?:[^']|'')+)', (true|false)\)/gm)].map(m => m.slice(1).map(t => t.replace(/''/g, "'")))
  it('gives the twelve lessons their headings: numbered from one, each a name of a topic, a lead only where the words are the heading', () => {
    expect(rows).toHaveLength(53)
    const lessons = [...new Set(rows.map(r => r[0]))]
    expect(lessons).toHaveLength(12)
    for (const l of lessons) { const own = rows.filter(r => r[0] === l); expect(own.map(r => Number(r[1]))).toEqual(own.map((_, i) => i + 1)); expect(own.length).toBeGreaterThanOrEqual(3); expect(new Set(own.map(r => r[3])).size).toBe(own.length) }
    for (const [, , opens, heading, lead] of rows) { expect(heading).not.toMatch(/teaching|where we are|[.:]$/i); expect(lead === 'true').toBe(`**${heading}`.startsWith(opens.slice(0, 12)) && opens.startsWith('**')) }
  })
  it('makes one table and touches no text, no check and no signature', () => {
    expect(sql).not.toMatch(/^\s*(UPDATE|DELETE|ALTER TABLE public\.(?!course_lesson_topics))/m)
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY'); expect(sql).toContain('GRANT SELECT ON TABLE public.course_lesson_topics TO service_role')
  })
})
