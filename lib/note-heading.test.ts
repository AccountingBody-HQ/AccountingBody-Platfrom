// A page has one main heading, its title: a stored text that holds another is shown with the next level (CW7).
import { describe, expect, it } from 'vitest'
import { readableNoteHtml } from './note-html'

describe('the main heading of a page', () => {
  it('is never inside the text: a stored one is shown one level lower, its attributes kept', () => {
    expect(readableNoteHtml('<h1 id="a" class="b">One</h1><p>x</p><H1>Two</H1>')).toBe('<h2 id="a" class="b">One</h2><p>x</p><h2>Two</h2>')
  })
  it('and nothing else is touched', () => {
    for (const html of ['<h2>A</h2><h3>B</h3>', '<p>h1 and &lt;h1&gt;</p>', '<hr>', '<header>x</header>', '<h10>x</h10>']) expect(readableNoteHtml(html)).toBe(html)
  })
})
