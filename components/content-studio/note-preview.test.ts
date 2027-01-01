// The page preview (NotePreview.tsx) must show exactly what the published page
// gets: its markup equals the engine's renderDocument for every block type,
// every inline mark and every hostile text.
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { renderDocument, sectionBlocks } from '@/lib/content-engine/render'
import { ONE_OF_EACH } from '@/lib/content-engine/fixtures/blocks'
import type { Block, BlueprintSection, DocumentOutput } from '@/lib/content-engine/types'
import { readableNoteHtml } from '@/lib/note-html'
import NotePreview, { inlineNodes } from './NotePreview'

vi.stubGlobal('React', React)

const HOSTILE = [
  '<script>alert(1)</script>',
  '"onerror="alert(1)',
  "' onmouseover='x",
  'javascript:alert(1)',
  '<img src=x onerror=alert(1)>',
  '&lt;script&gt; & <b>',
  'a **b** c *d* e',
  '*x **y** z*',
  '**a *b** c*',
  '**not\nbold** and *not\nem*',
  '***triple*** and ** spaced ** and *',
  '£1,234.50 → 50% — “quoted” ‘single’',
]

/** Both renderings, made comparable: no newlines between blocks, one spelling of the apostrophe. */
function both(sections: { title: string; blocks: Block[] }[]): [string, string] {
  const defs = sections.map((s, i) => ({ id: `s${i}`, title: s.title }) as BlueprintSection)
  const output = { document: { sections: sections.map((s, i) => ({ id: `s${i}`, blocks: s.blocks })) } } as unknown as DocumentOutput
  // OW1: the page as it is SHOWN: a box that scrolls takes the keyboard's focus there (lib/note-html.ts), and so it does on the screen.
  const page = readableNoteHtml(renderDocument(output, defs)).replace(/\n(?=<|$)/g, '')
  // The screen gets its sections through documentPreview, which drops a repeated title heading as the page does (D391).
  const shown = sections.map(s => ({ title: s.title, blocks: sectionBlocks(s.title, s.blocks) }))
  const preview = renderToStaticMarkup(createElement(NotePreview, { sections: shown })).replace(/&#x27;/g, '&#39;')
  return [preview, page]
}

/** Every text field of a block replaced by `text`. */
function withText(block: Block, text: string): Block {
  const swap = (v: unknown): unknown =>
    typeof v === 'string' ? text : Array.isArray(v) ? v.map(swap) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'type' || k === 'style' ? x : swap(x)])) : v
  return swap(block) as Block
}

describe('the note preview', () => {
  it('equals the published page for one block of each type', () => {
    const [preview, page] = both([{ title: 'Topic overview', blocks: ONE_OF_EACH }, { title: 'Key terms', blocks: ONE_OF_EACH.slice(0, 3) }])
    expect(preview).toBe(page)
    expect(preview).toContain('<details><summary>Show answer</summary>')
    for (const box of ['ce-table-wrap', 'ce-calculation', 'ce-journal_entry']) expect(preview).toContain(`<div class="${box}" tabindex="0" role="group" aria-label="Table">`)
  })

  it('equals the published page for every hostile or marked text in every field of every block', () => {
    for (const text of HOSTILE) {
      const [preview, page] = both([{ title: text, blocks: ONE_OF_EACH.map(b => withText(b, text)) }])
      expect(preview, text).toBe(page)
      expect(preview).not.toContain('<script')
      expect(preview).not.toMatch(/<[^>]*\son[a-z]+=/i)
    }
  })

  it('shows the journal amounts and headings as the page does', () => {
    const blocks: Block[] = [
      { type: 'journal_entry', title: 'T', lines: [{ account: 'Cash', debit: 1234.5, credit: null }, { account: 'Sales', debit: null, credit: -7 }] },
      { type: 'heading', level: 3, text: 'Small' },
      { type: 'list', style: 'number', items: ['one'] },
    ]
    const [preview, page] = both([{ title: 'S', blocks }])
    expect(preview).toBe(page)
    expect(preview).toContain('<td>1,234.50</td><td></td>')
  })

  it('renders nothing for an unknown block type and no sections', () => {
    expect(both([{ title: 'S', blocks: [{ type: 'script', text: 'x' } as unknown as Block] }])).toEqual(['<h2>S</h2>', '<h2>S</h2>'])
    expect(both([])).toEqual(['', ''])
  })

  it('keeps inline marks as elements and every other character as text', () => {
    const html = renderToStaticMarkup(createElement('p', null, ...inlineNodes('a **b** <i>&amp;</i>')))
    expect(html).toBe('<p>a <strong>b</strong> &lt;i&gt;&amp;amp;&lt;/i&gt;</p>')
  })
})
