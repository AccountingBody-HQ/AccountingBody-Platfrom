// W3-2b (D496): "On this page" for older notes whose sections are h3 or h4.
// The sections are the first of h2, h3, h4 with 3 or more headings; a higher
// heading after the first section heading is listed too; else h2 as before.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import * as React from 'react'
import { type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { noteContents } from '@/lib/note-contents'

// vitest compiles pages with the classic JSX transform, which reads a global React.
;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({ et: false }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(H.et ? { 'x-et-platform': 'ethiotax' } : {}) }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  permanentRedirect: (u: string) => { throw new Error(`REDIRECT ${u}`) },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`) },
  usePathname: () => '/study',
  useRouter: () => ({ push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>) => (...args: unknown[]) => fn(...args),
  revalidateTag: () => {},
}))
// Every reader the pages call is mocked, so nothing reaches the network (L705).
const A = vi.hoisted(() => ({ article: {} as Record<string, unknown> }))
vi.mock('@/lib/db', async (orig) => ({
  ...(await orig<typeof import('@/lib/db')>()),
  getArticleBySlug: vi.fn(async () => A.article),
  getAllArticleSlugs: vi.fn(async () => []),
}))
vi.mock('@/lib/note-practice', () => ({ notePracticeQuiz: vi.fn(async () => null) }))
vi.mock('@/lib/legacy-renamed-path', () => ({ resolveLegacyRenamedPath: vi.fn(async () => null) }))
vi.mock('@/lib/subjects', async (orig) => {
  const real = await orig<typeof import('@/lib/subjects')>()
  const rules = await import('@/lib/subjects-rules')
  return { ...real, readSubjects: vi.fn(async () => rules.sortSubjects(rules.BUILT_IN_SUBJECTS)) }
})

let StudyNote: (p: unknown) => Promise<ReactElement>
let ArticleNote: (p: unknown) => Promise<ReactElement>
beforeAll(async () => {
  StudyNote = (await import('@/app/study/[category]/[slug]/page')).default as unknown as typeof StudyNote
  ArticleNote = (await import('@/app/articles/[slug]/page')).default as unknown as typeof ArticleNote
})

const h = (n: number, t: string) => `<h${n}><strong>${t}</strong></h${n}><p>x</p>`
const XBRL = ['How XBRL Works', 'Advantages of XBRL', 'Common Misconceptions About XBRL', 'Key Takeaways']
const xbrl = '<h1>XBRL</h1>' + XBRL.map(t => h(3, t)).join('')
const tact = '<h1>Tactical Planning</h1>' + h(3, 'Tactical Planning') + h(4, 'Understanding Tactical Planning') + h(5, 'Scope') +
  h(4, 'Key Components') + h(5, '1. Action Plans') + h(4, 'Implementation') + h(3, 'Key takeaways')

describe('noteContents section level', () => {
  it('an all-h3 note lists its h3 headings and gives them ids', () => {
    const r = noteContents(xbrl)
    expect(r.headings.map(x => x.text)).toEqual(XBRL)
    expect(r.headings[0]).toEqual({ id: 'sec-how-xbrl-works', text: 'How XBRL Works' })
    expect(r.html).toContain('<h3 id="sec-how-xbrl-works"><strong>How XBRL Works</strong></h3>')
    expect(r.html.match(/ id="/g)?.length).toBe(4)
  })
  it('an h4 note lists its h4 sections and a later h3, not the h3 before them, and never h5', () => {
    const r = noteContents(tact)
    expect(r.headings.map(x => x.text)).toEqual(['Understanding Tactical Planning', 'Key Components', 'Implementation', 'Key takeaways'])
    expect(r.html).toContain('<h3><strong>Tactical Planning</strong></h3>')
    expect(r.html).toContain('<h3 id="sec-key-takeaways"><strong>Key takeaways</strong></h3>')
    expect(r.html).toContain('<h5><strong>Scope</strong></h5>')
    expect(r.html).toContain('<h4 id="sec-implementation"><strong>Implementation</strong></h4>')
  })
  it('a note with 3 or more h2 is exactly as before: only h2 get ids, h3 untouched', () => {
    const html = h(2, 'One') + h(3, 'a') + h(3, 'b') + h(3, 'c') + h(2, 'Two') + h(2, 'Three')
    const r = noteContents(html)
    expect(r.headings.map(x => x.id)).toEqual(['sec-one', 'sec-two', 'sec-three'])
    expect(r.html).toBe(html.replace('<h2><strong>One', '<h2 id="sec-one"><strong>One').replace('<h2><strong>Two', '<h2 id="sec-two"><strong>Two').replace('<h2><strong>Three', '<h2 id="sec-three"><strong>Three'))
  })
  it('two h2 and three h3: the h3 are the sections, and an h2 after them is listed', () => {
    const r = noteContents(h(2, 'Intro') + h(3, 'A') + h(3, 'B') + h(2, 'Middle') + h(3, 'C'))
    expect(r.headings.map(x => x.text)).toEqual(['A', 'B', 'Middle', 'C'])
  })
  it('no level with 3 headings: h2 as before (ids, list under the limit), h3 untouched', () => {
    const html = h(2, 'Only') + h(3, 'x') + h(3, 'y')
    const r = noteContents(html)
    expect(r.headings).toEqual([{ id: 'sec-only', text: 'Only' }])
    expect(r.html).toBe(html.replace('<h2>', '<h2 id="sec-only">'))
  })
  it('own ids are kept at every level, empty headings are not counted, ids stay unique', () => {
    expect(noteContents('<h3 id="key-takeaways">Key</h3><h3>A</h3><h3>A</h3>').headings.map(x => x.id)).toEqual(['key-takeaways', 'sec-a', 'sec-a-2'])
    expect(noteContents('<h3> </h3><h3>A</h3><h3>B</h3>').headings).toEqual([])
    expect(noteContents('<h3>A</h3><h3>B</h3><h4>C</h4>').headings).toEqual([])
  })
  it('an empty section heading does not start the run, so a title before the first real section stays out', () => {
    const html = '<h4></h4><h3>Title</h3><h4>A</h4><h4>&nbsp;</h4><h4>B</h4><h4>C</h4><h3>Key takeaways</h3>'
    const r = noteContents(html)
    expect(r.headings.map(x => x.text)).toEqual(['A', 'B', 'C', 'Key takeaways'])
    expect(r.html).toContain('<h4></h4><h3>Title</h3><h4 id="sec-a">A</h4><h4>&nbsp;</h4>')
  })
})

beforeEach(() => { H.et = false })

describe('the note pages with an h3 note and an h4 note', () => {
  const note = (content: string) => ({
    id: 'x1', title: 'XBRL', slug: 'xbrl', excerpt: 'Summary.', content, category: 'cima', category_title: 'CIMA',
    exam_body: ['CIMA'], read_time: 6, published_at: '2024-01-01T00:00:00Z', last_reviewed: null,
    author_name: null, mcq_url: null, seo_title: null, seo_description: null, canonical_owner: null, platform: ['ab', 'et'],
  })
  it.each([false, true])('study note: the box lists the h3 sections and links to their ids (EthioTax %s)', async (et) => {
    H.et = et
    A.article = note(xbrl)
    const s = renderToStaticMarkup(await StudyNote({ params: Promise.resolve({ category: 'cima', slug: 'xbrl' }) }))
    expect(s).toContain('aria-label="On this page"')
    expect(s).toContain('href="#sec-how-xbrl-works"')
    expect(s).toContain('<h3 id="sec-how-xbrl-works">')
    expect(s.indexOf('aria-label="On this page"')).toBeLessThan(s.indexOf('<h3 id="sec-how-xbrl-works">'))
  })
  it('/articles note: the box for an h4 note', async () => {
    A.article = note(tact)
    const s = renderToStaticMarkup(await ArticleNote({ params: Promise.resolve({ slug: 'xbrl' }) }))
    expect(s).toContain('aria-label="On this page"')
    expect(s).toContain('href="#sec-key-takeaways"')
    expect(s).toContain('<h4 id="sec-understanding-tactical-planning">')
  })
})
