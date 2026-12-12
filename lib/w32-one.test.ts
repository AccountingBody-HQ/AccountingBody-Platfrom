// W3-2 (D494): the note pages on the PAGE STANDARD detail header, and the
// "On this page" list for notes with 3 or more section headings.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import * as React from 'react'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CONTENTS_MIN_HEADINGS, noteContents } from '@/lib/note-contents'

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

const sections = (n: number) => Array.from({ length: n }, (_, i) => `<h2>Part ${i + 1}</h2><p>Text ${i + 1}.</p>`).join('')
const note = (o: Record<string, unknown> = {}) => ({
  id: 'a1', title: 'Accruals and prepayments', slug: 'accruals', excerpt: 'Matching costs to periods.',
  content: '<h1>Accruals and prepayments</h1>' + sections(4), category: 'financial-accounting', category_title: 'Financial Accounting',
  exam_body: ['ACCA', 'CIMA'], read_time: 7, published_at: '2026-11-01T00:00:00Z', last_reviewed: '2026-12-03T00:00:00Z',
  author_name: 'Accounting Body Team', mcq_url: null, seo_title: null, seo_description: null, canonical_owner: null, platform: ['ab', 'et'], ...o,
})

let StudyNote: (p: unknown) => Promise<ReactElement>
let ArticleNote: (p: unknown) => Promise<ReactElement>
let OnThisPage: typeof import('@/components/page/OnThisPage').OnThisPage
beforeAll(async () => {
  StudyNote = (await import('@/app/study/[category]/[slug]/page')).default as unknown as typeof StudyNote
  ArticleNote = (await import('@/app/articles/[slug]/page')).default as unknown as typeof ArticleNote
  OnThisPage = (await import('@/components/page/OnThisPage')).OnThisPage
})
beforeEach(() => {
  H.et = false
  A.article = note()
})

const study = async () => renderToStaticMarkup(await StudyNote({ params: Promise.resolve({ category: 'financial-accounting', slug: 'accruals' }) }))
const art = async () => renderToStaticMarkup(await ArticleNote({ params: Promise.resolve({ slug: 'accruals' }) }))
const facts = (s: string) => {
  const m = /aria-label="Key facts">(.*?)<\/ul>/.exec(s)
  return m ? Array.from(m[1].matchAll(/<li[^>]*>(.*?)<\/li>/g), x => x[1]) : null
}

describe('noteContents', () => {
  it('gives every h2 an id and lists the headings in order', () => {
    const r = noteContents('<p>Intro</p><h2>What is an accrual?</h2><p>x</p><h2 class="wp-block-heading">Exam <em>tips</em> &amp; tricks</h2>')
    expect(r.headings).toEqual([{ id: 'sec-what-is-an-accrual', text: 'What is an accrual?' }, { id: 'sec-exam-tips-tricks', text: 'Exam tips & tricks' }])
    expect(r.html).toBe('<p>Intro</p><h2 id="sec-what-is-an-accrual">What is an accrual?</h2><p>x</p><h2 id="sec-exam-tips-tricks" class="wp-block-heading">Exam <em>tips</em> &amp; tricks</h2>')
  })
  it('keeps an id the heading already has, and keeps ids unique', () => {
    const r = noteContents('<h2 id="own">Own</h2><h2>Same</h2><h2>Same</h2><h2>  </h2>')
    expect(r.headings.map(h => h.id)).toEqual(['own', 'sec-same', 'sec-same-2'])
    expect(r.html).toBe('<h2 id="own">Own</h2><h2 id="sec-same">Same</h2><h2 id="sec-same-2">Same</h2><h2>  </h2>')
  })
  it('touches nothing but h2, and a heading of only symbols still gets an id', () => {
    expect(noteContents('<h1>T</h1><h3>Sub</h3><p>p</p>')).toEqual({ html: '<h1>T</h1><h3>Sub</h3><p>p</p>', headings: [] })
    expect(noteContents('<h2>£ € %</h2>').headings).toEqual([{ id: 'sec-section', text: '£ € %' }])
    expect(noteContents('').headings).toEqual([])
    expect(noteContents('<h2>Crème brûlée costing</h2>').headings).toEqual([{ id: 'sec-creme-brulee-costing', text: 'Crème brûlée costing' }])
  })
  it('long pages only', () => {
    expect(CONTENTS_MIN_HEADINGS).toBe(3)
  })
})

describe('OnThisPage', () => {
  it('nothing with no headings; a labelled list of links otherwise', () => {
    expect(renderToStaticMarkup(createElement(OnThisPage, { headings: [] }))).toBe('')
    const s = renderToStaticMarkup(createElement(OnThisPage, { headings: [{ id: 'sec-a', text: 'A & B' }] }))
    expect(s).toContain('<nav aria-label="On this page"')
    expect(s).toContain('>On this page</p>')
    expect(s).toContain('href="#sec-a"')
    expect(s).toContain('>A &amp; B</a>')
  })
})

describe('the study note page', () => {
  it.each([false, true])('detail header, subject label, facts without a review date (EthioTax %s)', async (et) => {
    H.et = et
    const s = await study()
    expect(s.split('<h1').length - 1).toBe(1)
    expect(s).toContain('>Financial Accounting</span>')
    expect(facts(s)).toEqual(['ACCA', 'CIMA', 'By Accounting Body Team', '7 min read'])
    expect(s).toContain(`background:${et ? '#1A4731' : '#0C1A3D'}`)
    // the review date stays lower down, as today (D494)
    expect(s).toContain('Last reviewed by a qualified accountant on')
    expect(s).not.toContain('Reviewed 3 December 2026</li>')
  })
  it('the breadcrumb keeps the subject address', async () => {
    const s = await study()
    expect(s).toContain('href="/study/financial-accounting">Financial Accounting</a>')
    expect(s).toContain('aria-current="page">Accruals and prepayments</span>')
  })
  it('"On this page" with 3 or more headings, linked to the ids in the note', async () => {
    const s = await study()
    expect(s).toContain('aria-label="On this page"')
    for (let i = 1; i <= 4; i++) {
      expect(s).toContain(`href="#sec-part-${i}"`)
      expect(s).toContain(`<h2 id="sec-part-${i}">Part ${i}</h2>`)
    }
    expect(s.indexOf('aria-label="On this page"')).toBeLessThan(s.indexOf('<h2 id="sec-part-1">'))
  })
  it('no list with 2 headings, and facts only for what the note has', async () => {
    A.article = note({ content: sections(2), author_name: null, read_time: null, exam_body: null })
    const s = await study()
    expect(s).not.toContain('aria-label="On this page"')
    expect(facts(s)).toBeNull()
  })
})

describe('the /articles note page', () => {
  it('the same header; the subject title as the label, else "Study note"', async () => {
    let s = await art()
    expect(s).toContain('>Financial Accounting</span>')
    expect(facts(s)).toEqual(['ACCA', 'CIMA', 'By Accounting Body Team', '7 min read'])
    expect(s).toContain('href="/articles">Articles</a>')
    expect(s).toContain('aria-label="On this page"')
    A.article = note({ category: null, category_title: null })
    s = await art()
    expect(s).toContain('>Study note</span>')
  })
})
