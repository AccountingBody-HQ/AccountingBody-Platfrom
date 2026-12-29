import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readableNoteHtml as r } from './note-html'

describe('VW1 a stored text as it is shown', () => {
  it('gives a table without a box its own, once, and leaves the rest', () => {
    expect(r('<p>a</p><table><tr><td>1</td></tr></table><p>b</p>')).toBe('<p>a</p><div class="note-table-box" tabindex="0"><table><tr><td>1</td></tr></table></div><p>b</p>')
    expect(r('<div class="x"><table class="t"><tr><td><table><tr><td>in</td></tr></table></td></tr></table></div><table></table>'))
      .toBe('<div class="x"><div class="note-table-box" tabindex="0"><table class="t"><tr><td><table><tr><td>in</td></tr></table></td></tr></table></div></div><div class="note-table-box" tabindex="0"><table></table></div>')
  })
  it('a box that is there can take the focus and gets no second one', () => {
    for (const c of ['ce-table-wrap', 'ce-calculation', 'ce-journal_entry']) expect(r(`<div class="${c}"><p>x</p><table></table></div>`)).toBe(`<div class="${c}" tabindex="0"><p>x</p><table></table></div>`)
    expect(r('<figure class="wp-block-table is-style-stripes"><table></table></figure>')).toBe('<figure class="wp-block-table is-style-stripes" tabindex="0"><table></table></figure>')
    expect(r('<div class="ce-table-wrap" tabindex="0"><table></table></div>')).toBe('<div class="ce-table-wrap" tabindex="0"><table></table></div>')
  })
  it('code can take the focus', () => {
    expect(r('<pre><code>x</code></pre><pre class="k">y</pre><pre tabindex="0">z</pre>')).toBe('<pre tabindex="0"><code>x</code></pre><pre class="k" tabindex="0">y</pre><pre tabindex="0">z</pre>')
    expect(r('<p>the presentation</p>')).toBe('<p>the presentation</p>')
  })
  it('twice is the same as once, and broken HTML is given back without a new box', () => {
    const whole = '<p>a</p><table><tr><td>1</td></tr></table><pre>x</pre>'
    expect(r(r(whole))).toBe(r(whole))
    expect(r('<table><tr><td>never closed')).toBe('<table><tr><td>never closed')
    expect(r('</table><p>x</p>')).toBe('</table><p>x</p>')
    expect(r('</div><table></table>')).toBe('</div><div class="note-table-box" tabindex="0"><table></table></div>')
    expect(r('')).toBe('')
    expect(r('</table><table></table>')).toBe('</table><div class="note-table-box" tabindex="0"><table></table></div>')
    // a table after a box that was closed stands in no box
    expect(r('<div class="ce-table-wrap"><table></table></div><table></table>')).toBe('<div class="ce-table-wrap" tabindex="0"><table></table></div><div class="note-table-box" tabindex="0"><table></table></div>')
  })
})

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
describe('VW1 the pages that show a text', () => {
  it('every page shows it through the one component, which repairs it', () => {
    expect(read('components/HtmlRenderer.tsx')).toContain('dangerouslySetInnerHTML={{ __html: readableNoteHtml(cleaned) }}')
  })
  it('a link in a sentence is underlined, a button is not, and the new box scrolls', () => {
    const css = read('app/globals.css')
    expect(css).toMatch(/\.html-content :is\(p, li, td, dd, blockquote, figcaption\) a:not\(\[class\*="button"\]\) \{\n {2}text-decoration: underline;/)
    expect(css).toContain('.html-content .note-table-box { overflow-x: auto; margin: 0 0 1.5rem; }')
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
