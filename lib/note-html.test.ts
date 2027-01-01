import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderBlocks } from './content-engine'
import { amountColumns, readableNoteHtml as r } from './note-html'

describe('VW1 a stored text as it is shown', () => {
  it('gives a table without a box its own, once, and leaves the rest', () => {
    expect(r('<p>a</p><table><tr><td>1</td></tr></table><p>b</p>')).toBe('<p>a</p><div class="note-table-box" tabindex="0" role="group" aria-label="Table"><table><tr><td>1</td></tr></table></div><p>b</p>')
    expect(r('<div class="x"><table class="t"><tr><td><table><tr><td>in</td></tr></table></td></tr></table></div><table></table>'))
      .toBe('<div class="x"><div class="note-table-box" tabindex="0" role="group" aria-label="Table"><table class="t"><tr><td><table><tr><td>in</td></tr></table></td></tr></table></div></div><div class="note-table-box" tabindex="0" role="group" aria-label="Table"><table></table></div>')
  })
  it('a box that is there can take the focus and gets no second one', () => {
    for (const c of ['ce-table-wrap', 'ce-calculation', 'ce-journal_entry']) expect(r(`<div class="${c}"><p>x</p><table></table></div>`)).toBe(`<div class="${c}" tabindex="0" role="group" aria-label="Table"><p>x</p><table></table></div>`)
    expect(r('<figure class="wp-block-table is-style-stripes"><table></table></figure>')).toBe('<figure class="wp-block-table is-style-stripes" tabindex="0" role="group" aria-label="Table"><table></table></figure>')
    expect(r('<div class="ce-table-wrap" tabindex="0"><table></table></div>')).toBe('<div class="ce-table-wrap" tabindex="0"><table></table></div>')
  })
  it('code can take the focus', () => {
    expect(r('<pre><code>x</code></pre><pre class="k">y</pre><pre tabindex="0">z</pre>')).toBe('<pre tabindex="0"><code>x</code></pre><pre class="k" tabindex="0">y</pre><pre tabindex="0">z</pre>')
    expect(r('<p>the presentation</p>')).toBe('<p>the presentation</p>')
  })
  it('a stray or unclosed tag inside a cell, a comment and a quoted sign never leave the box open or shift it (the VW1 reading)', () => {
    const box = (t: string) => `<div class="note-table-box" tabindex="0" role="group" aria-label="Table">${t}</div>`
    for (const t of ['<table><tr><td>a</div></td></tr></table>', '<table><tr><td>a</figure><div>b</td></tr></table>', '<table><!-- </table> --><tr><td>a</td></tr></table>', '<table title="a > b"><tr><td>a</td></tr></table>']) expect([t, r(`<p>1</p>${t}<p>2</p>${t}`)]).toEqual([t, `<p>1</p>${box(t)}<p>2</p>${box(t)}`])
    expect(r('<!-- <table> --><p>x</p><table></table>')).toBe(`<!-- <table> --><p>x</p>${box('<table></table>')}`)
    expect(r('<div><table><tr><td>x</div><p>y</p>')).toBe('<div><table><tr><td>x</div><p>y</p>')
    expect(r("<div class='ce-table-wrap'><table></table></div>")).toBe(`<div class='ce-table-wrap' tabindex="0" role="group" aria-label="Table"><table></table></div>`)
    expect(r('<div id="ce-table-wrap"><table></table></div>')).toBe(`<div id="ce-table-wrap">${box('<table></table>')}</div>`)
    expect(r('<pre title="a > b">x</pre>')).toBe('<pre title="a > b" tabindex="0">x</pre>')
    const first = '<table><tr><td><div class="ce-table-wrap">x</td></tr></table>'
    expect(r(first + '<table></table>')).toBe(box(first) + box('<table></table>'))
    expect(r('<FIGURE><IMG></FIGURE><TABLE></TABLE>')).toBe(`<FIGURE><IMG></FIGURE>${box('<TABLE></TABLE>')}`)
  })
  it('twice is the same as once, and broken HTML is given back without a new box', () => {
    const whole = '<p>a</p><table><tr><td>1</td></tr></table><pre>x</pre>'
    expect(r(r(whole))).toBe(r(whole))
    expect(r('<table><tr><td>never closed')).toBe('<table><tr><td>never closed')
    expect(r('</table><p>x</p>')).toBe('</table><p>x</p>')
    expect(r('</div><table></table>')).toBe('</div><div class="note-table-box" tabindex="0" role="group" aria-label="Table"><table></table></div>')
    expect(r('')).toBe('')
    expect(r('</table><table></table>')).toBe('</table><div class="note-table-box" tabindex="0" role="group" aria-label="Table"><table></table></div>')
    // a table after a box that was closed stands in no box
    expect(r('<div class="ce-table-wrap"><table></table></div><table></table>')).toBe('<div class="ce-table-wrap" tabindex="0" role="group" aria-label="Table"><table></table></div><div class="note-table-box" tabindex="0" role="group" aria-label="Table"><table></table></div>')
  })
})

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
describe('VW1 the pages that show a text', () => {
  it('the component and the questions, which show a stored text themselves, all repair it', () => {
    expect(read('components/QuizRenderer.tsx').split('__html: readableNoteHtml(').length - 1).toBe(3)
    expect(read('components/QuizRenderer.tsx')).not.toMatch(/__html: (?!readableNoteHtml)/)
    expect(read('components/QuizBankRenderer.tsx')).toContain('__html: readableNoteHtml(caseMap[q.caseId].exhibitHtml!)')
    for (const f of ['components/news/News.tsx', 'components/course/PlannedLesson.tsx']) expect(read(f), f).not.toContain('[&_table]:overflow-x-auto')
    expect(read('components/HtmlRenderer.tsx')).toContain('dangerouslySetInnerHTML={{ __html: readableNoteHtml(cleaned) }}')
  })
  it('a link in a sentence is underlined, a button is not, and the new box scrolls', () => {
    const css = read('app/globals.css')
    expect(css).toMatch(/\.html-content :is\(p, li, td, dd, blockquote, figcaption\) a:not\(\[class\*="button"\], \[class\*="btn"\], \.lesson-mark, \.lesson-mark a\) \{\n {2}text-decoration: underline;/)
    expect(css).toContain('.note-table-box { overflow-x: auto; margin: 0 0 1.5rem; }')
  })
  it('the link back to the course has words on a phone too, and the band of a lesson stands on the lesson\'s own ground', () => {
    const lesson = read('app/free-courses/[slug]/learn/[lessonSlug]/page.tsx')
    expect(lesson).toContain('aria-label={`Back to the course: ${courseTitle}`}')
    expect(lesson).toContain('<JobsRecruitmentBanner isEthioTax={isEthioTax} plain />')
    expect(read('components/JobsRecruitmentSection.tsx')).toContain("plain ? 'py-12' : 'border-t border-slate-200 bg-white py-12'")
  })
  it('a practice page starts without a line above nothing, and the ETICPA figures\' words can be read', () => {
    expect(read('components/QuizRenderer.tsx')).toContain('mt-10 pt-10 border-t border-slate-200 first:mt-0 first:pt-0 first:border-t-0')
    expect(read('components/eticpa/ModulePage.tsx')).toContain('<p className="text-white/80 text-sm">{stat.label}</p>')
  })
})

describe('CW1 amounts stand on the right', () => {
  it('a column of amounts only; never the first column, words, a sum in the making or a column without one amount', () => {
    expect(amountColumns(6, [['2027', '60,000', '60 of 100', '-1,050', '', '12%'], ['2028', '£1,057.50', '36,000', '', '', '-'], ['2029', '(320)', '9', '$4', '', '6.5 %']])).toEqual([false, true, false, true, false, true])
    expect(amountColumns(2, [['a', '11,340 ÷ 12'], ['b', '945']])).toEqual([false, false]); expect(amountColumns(2, [['a', '**12,335**'], ['b', '−945']])).toEqual([false, true])
    expect(amountColumns(2, [['a', '1998'], ['b', '1999']])).toEqual([false, false]); expect(amountColumns(3, [['a', '2026', '2026'], ['b', '2027', '1,950']])).toEqual([false, false, true])
    expect(amountColumns(2, [['a', '60,000'], ['b', '1, 2']])).toEqual([false, false]); expect(amountColumns(3, [['a', '1'], ['b', '2', '3']])).toEqual([false, true, true]); expect(amountColumns(2, [])).toEqual([false, false])
  })
  const table = (rows: string[][], columns = ['Line', 'How', 'Amount']) => renderBlocks([{ type: 'table', caption: 'The budget', columns, rows }])
  it('the heading and every cell of the column, in a table that was stored before; nothing else of the text changes', () => {
    const stored = `<p>1,000</p>${table([['Sales', 'expected', '**60,000**'], ['Costs', '60%', '36,000']])}${table([['a', 'b', 'c']])}`, shown = r(stored)
    expect(shown.match(/class="ce-num"/g)).toHaveLength(3); expect(shown).toContain('<th scope="col" class="ce-num">Amount</th>'); expect(shown).toContain('<td class="ce-num"><strong>60,000</strong></td>'); expect(shown).toContain('<td>60%</td>')
    expect(shown.replace(/ class="ce-num"| tabindex="0" role="group" aria-label="Table"/g, '')).toBe(stored)
  })
  it('a table of another make is left as it is', () => {
    for (const t of ['<table class="x"><tr><th>A</th><th>B</th></tr><tr><td>a</td><td>1</td></tr></table>', '<div class="ce-journal_entry"><table><tr><td>a</td><td>1</td></tr></table></div>']) expect(r(t)).not.toContain('ce-num')
  })
  it('the styles: on the right, and on a phone the caption and the names of the lines stay in sight', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8'), phone = css.slice(css.indexOf('/* CW1:')).split('\n}\n')[0]
    expect(phone).toContain('.ce-num { text-align: right;'); expect(phone).toContain('.ce-table td.ce-num { white-space: nowrap; }'); expect(phone.split('\n').filter(l => l.includes('nowrap'))).toHaveLength(1); expect(phone).toMatch(/caption \{ position: sticky; left: 0; width: 100cqi; \}/); expect(phone).toMatch(/:is\(th, td\):first-child \{ position: sticky;/); expect(phone).toContain('@media (max-width: 640px)')
  })
})
