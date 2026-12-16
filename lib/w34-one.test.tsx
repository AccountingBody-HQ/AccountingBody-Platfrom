import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// vitest compiles the page with the classic JSX transform, which reads a
// global React; Next's own build does not need this.
;(globalThis as { React?: typeof React }).React = React

// W3-4 (D491 call A, D505): one home for terms. /dictionary's front carries the
// A–Z bar and the subjects; /glossary forwards permanently to it; no page links
// to /glossary any more. Every reader is mocked (L705).

const H = vi.hoisted(() => ({ map: new Headers(), redirects: [] as string[] }))
vi.mock('next/headers', () => ({ headers: async () => H.map, cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }) }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NEXT_NOT_FOUND') },
  permanentRedirect: (url: string) => { H.redirects.push(url); throw new Error('NEXT_REDIRECT') },
  redirect: () => { throw new Error('NEXT_REDIRECT_TEMP') },
  usePathname: () => '/dictionary',
}))
vi.mock('react', async (o) => ({ ...(await o<typeof import('react')>()), cache: <T,>(fn: T): T => fn }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/subjects', async () => { const r = await import('@/lib/subjects-rules'); return { readSubjects: async () => r.sortSubjects(r.BUILT_IN_SUBJECTS) } })
vi.mock('@/lib/db', () => ({
  getCategoryCounts: vi.fn(async (slugs: string[]) => Object.fromEntries(slugs.map((s, i) => [s, 1000 + i]))),
  getExamBodyCounts: vi.fn(async () => ({})),
  getCachedPublishedArticleCount: vi.fn(async () => 2019),
}))
vi.mock('@/lib/dictionary-articles', () => ({
  getDictionaryArticlesByLetter: vi.fn(async () => [{ id: 'a1', title: 'Accruals', slug: 'accruals', excerpt: 'Short.', category: 'financial-accounting', category_title: 'Financial Accounting' }]),
  getDictionaryArticlesByCategory: vi.fn(async () => [{ id: 'b1', title: 'Bonds', slug: 'bonds', excerpt: 'Short.', category: 'financial-market', category_title: 'Financial Market' }]),
}))

import { getDictionaryArticlesByCategory } from '@/lib/dictionary-articles'
import DictionaryPage, { generateMetadata } from '@/app/dictionary/page'
import GlossaryPage, * as glossaryModule from '@/app/glossary/page'
import { BUILT_IN_SUBJECTS } from '@/lib/subjects-rules'

const byCategory = vi.mocked(getDictionaryArticlesByCategory)
const props = (q: Record<string, string>) => ({ searchParams: Promise.resolve(q) })
const html = async (q: Record<string, string>) => renderToStaticMarkup(await DictionaryPage(props(q)))
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

beforeEach(() => {
  H.map = new Headers()
  H.redirects = []
  byCategory.mockClear()
})

describe('/glossary forwards permanently to /dictionary', () => {
  it('the page only forwards, read at request time', () => {
    expect(() => GlossaryPage()).toThrow('NEXT_REDIRECT')
    expect(H.redirects).toStrictEqual(['/dictionary'])
    expect((glossaryModule as { dynamic?: string }).dynamic).toBe('force-dynamic')
    expect('generateMetadata' in glossaryModule).toBe(false)
  })

  it('no page, menu, footer, sitemap or llms.txt links to /glossary any more', () => {
    for (const f of ['app/dictionary/page.tsx', 'app/mock-exams/page.tsx', 'components/layout/Footer.tsx', 'app/sitemaps/pages.xml/route.ts', 'lib/llms-txt.ts']) {
      expect([f, read(f).includes("'/glossary'") || read(f).includes('href="/glossary"') || read(f).includes('/glossary`')]).toStrictEqual([f, false])
    }
    // QF-4a part 2 removed the footer's unused Study, Practice and Resources data: one rendered link left.
    expect(read('components/layout/Footer.tsx').split("{ label: 'Accounting Dictionary',     href: '/dictionary' },").length - 1).toBe(1)
    expect(read('app/mock-exams/page.tsx')).toContain("{ label: 'Dictionary', href: '/dictionary' },")
  })
})

describe('/dictionary front (no letter, no subject)', () => {
  it('the shared hub header, the A–Z bar, the subjects with live counts and the trust box', async () => {
    const out = await html({})
    expect(out).toContain('<span class="eyebrow text-gold-400 mb-3 block">Reference</span>')
    expect(out).toContain('>Accounting Dictionary</h1>')
    expect(out).toContain('Every study note, A to Z and by subject. Pick a letter or a subject to start.')
    expect(out).toContain('aria-label="Dictionary alphabet navigation"')
    expect(out).toContain('<div id="subjects" class="scroll-mt-40 mb-12">')
    expect(out).toContain('>Browse by subject</h2>')
    const subjects = BUILT_IN_SUBJECTS.filter(s => s.kind === 'subject' && s.slug !== 'mock-exams')
    for (const s of subjects) expect(out).toContain(`href="/dictionary?category=${s.slug}"`)
    expect(out.split('>study notes</p>').length - 1).toBe(subjects.length)
    expect(out).toContain('Every term on Accounting Body is written or reviewed by a qualified accountant.')
    expect(out).toContain('>2,000+</span>')
    expect(out).not.toContain('Select a letter to browse')
    expect(out).not.toContain('glossary')
  })

  it('EthioTax names its own brand in the trust box', async () => {
    H.map = new Headers({ 'x-et-platform': 'ethiotax' })
    const out = await html({})
    expect(out).toContain('Every term on EthioTax is written or reviewed by a qualified accountant.')
  })
})

describe('/dictionary letter and subject views', () => {
  it('a letter lists its terms; no subjects block, no glossary link', async () => {
    const out = await html({ letter: 'a' })
    expect(out).toContain('Terms starting with')
    expect(out).toContain('href="/study/financial-accounting/accruals"')
    expect(out).not.toContain('id="subjects"')
    expect(out).not.toContain('glossary')
  })

  it('a subject of the list: its list name, the cached read, and "All subjects" back to the front', async () => {
    const out = await html({ category: 'financial-market' })
    expect(byCategory.mock.calls).toStrictEqual([['financial-market', true]])
    expect(out).toContain('>Financial Market</h2>')
    expect(out).toContain('href="/dictionary#subjects"')
    expect(out).toContain('All subjects')
    expect(await generateMetadata(props({ category: 'financial-market' }))).toMatchObject({ title: 'Financial Market — Accounting Dictionary' })
  })

  it('an address that is not in the list: read directly (never cached), its words with a capital each', async () => {
    const out = await html({ category: 'made-up-words' })
    expect(byCategory.mock.calls).toStrictEqual([['made-up-words', false]])
    expect(out).toContain('>Made Up Words</h2>')
  })
})

describe('the dictionary readers are cached (source)', () => {
  it('both lists go through unstable_cache behind the cache guard, one hour, tag articles', () => {
    const s = read('lib/dictionary-articles.ts')
    expect(s).toContain("const LETTER_KEY = ['dictionary-by-letter']")
    expect(s).toContain("const CATEGORY_KEY = ['dictionary-by-category']")
    expect(s.split("{ revalidate: 3600, tags: ['articles'] }").length - 1).toBe(2)
    expect(s).toContain('return known ? cachedByCategory(categorySlug) : fetchDictionaryArticlesByCategory(categorySlug)')
  })
})
