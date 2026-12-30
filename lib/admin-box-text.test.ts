// CS2: the style sheet gives every paragraph a grey of its own, so a paragraph inside a coloured note (red, amber or green
// words on a dark ground) lost the note's colour and could hardly be read. A paragraph of the team's area names its colour:
// by a style, by a text colour, or `text-inherit` for the colour of the box it stands in.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { getAdminPath } from './middleware-logic'

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') && !/\.test\.tsx$/.test(p) ? [p] : [] })
/** Paragraphs without a colour of their own, by line; one for a screen reader alone (sr-only) shows none. HEADING holds text-white; NotePreview shows a note as its public page does; the scholarships' directory and card are the public page's; AB Press is locked. */
const plain = (text: string): string[] => Array.from(text.matchAll(/<p(\s[^>]*)?>/g)).filter((m) => !/style=|HEADING|className="ce-|text-(white|slate|navy|gold|red|green|amber|gray|inherit|\[)|"sr-only"/.test(m[1] ?? '')).map((m) => `${text.slice(0, m.index).split('\n').length}: ${m[0]}`)

describe('the paragraphs of the team\'s area', () => {
  it('each names its colour', () => {
    const A = getAdminPath()
    const all = [`app/${A}`, `components/${A}`, 'components/content-studio', 'components/course-planner', 'components/courses', 'components/news-desk', 'components/subjects', 'components/scholarships'].flatMap((d) => files(join(process.cwd(), d)))
    expect(all.length).toBeGreaterThan(50)
    for (const f of all) if (!/NotePreview|ab-press|ScholarshipsDirectory|ScholarshipCard/.test(f)) expect([f.slice(process.cwd().length).replace(A, 'admin'), plain(readFileSync(f, 'utf8'))]).toEqual([f.slice(process.cwd().length).replace(A, 'admin'), []])
  })
  it('the rule sees one that does not', () => {
    expect(plain('<div style={C.danger}>\n<p>Red?</p><p className="mb-1">x</p><p className="text-inherit">y</p><p style={C.muted}>z</p></div>')).toEqual(['2: <p>', '2: <p className="mb-1">'])
  })
})
