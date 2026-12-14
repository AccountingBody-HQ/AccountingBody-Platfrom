// W3-1 (D491, D492): the study hub and subject lists on the PAGE STANDARD
// header, the subject empty state, the footer links, and no lone bullet in a
// job description.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import * as React from 'react'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// vitest compiles pages with the classic JSX transform, which reads a global React.
;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({ et: false, reads: 0 }))
vi.mock('next/headers', () => ({
  headers: async () => { H.reads += 1; return new Headers(H.et ? { 'x-et-platform': 'ethiotax' } : {}) },
}))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`) },
  usePathname: () => '/study',
  useRouter: () => ({ push: () => {}, back: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('@/lib/brand-server', () => ({
  getRequestBrand: async () => { H.reads += 1; return { isEthioTax: H.et, name: H.et ? 'EthioTax' : 'Accounting Body' } },
}))
vi.mock('@/lib/subjects', async () => {
  const r = await import('@/lib/subjects-rules')
  return { readSubjects: async () => r.BUILT_IN_SUBJECTS }
})
const NOTES = ['Accruals and prepayments', 'Audit risk model', 'Bank reconciliations'].map((title, i) => ({
  id: `n${i}`, title, slug: `note-${i}`, excerpt: 'A study note.', read_time: 5, published_at: null, category: 'acca',
}))
vi.mock('@/lib/db', async (orig) => ({
  ...(await orig<typeof import('@/lib/db')>()),
  getCategoryCounts: async (slugs: string[]) => Object.fromEntries(slugs.map(s => [s, 3])),
  getExamBodyCounts: async () => ({}),
  getArticlesByCategory: async (c: string) => (c === 'cryptocurrency' ? [] : NOTES),
}))
vi.mock('@/lib/mock-exam-subjects', async (orig) => ({
  ...(await orig<typeof import('@/lib/mock-exam-subjects')>()),
  getOpenMockExamSubjects: async () => [],
  getOpenEticpaModuleCount: async () => 0,
}))

import { describeDescription } from '@/lib/job-display'

// The pages are loaded after the global React is set (static imports would run first).
let StudyPage: typeof import('@/app/study/page').default
let CategoryPage: typeof import('@/app/study/[category]/page').default
let Footer: typeof import('@/components/layout/Footer').Footer
let PageHeader: typeof import('@/components/page/PageHeader').PageHeader
beforeAll(async () => {
  StudyPage = (await import('@/app/study/page')).default
  CategoryPage = (await import('@/app/study/[category]/page')).default
  Footer = (await import('@/components/layout/Footer')).Footer
  PageHeader = (await import('@/components/page/PageHeader')).PageHeader
})

const html = async (el: ReactElement | Promise<ReactElement>) => renderToStaticMarkup(await el)
const cat = (category: string) => CategoryPage({ params: Promise.resolve({ category }), searchParams: Promise.resolve({}) })
const count = (s: string, part: string) => s.split(part).length - 1

beforeEach(() => {
  H.et = false
  H.reads = 0
})

describe('study hub /study', () => {
  it.each([false, true])('the hub header with two equal jump buttons and their targets (EthioTax %s)', async (et) => {
    H.et = et
    const s = await html(StudyPage())
    expect(count(s, '<h1')).toBe(1)
    expect(s).toContain('Everything you need to<span class="block text-gold-400">pass your exams.</span>')
    expect(s).toContain('href="#qualifications"')
    expect(s).toContain('>Choose a qualification</a>')
    expect(s).toContain('href="#subjects"')
    expect(s).toContain('>Browse by subject</a>')
    expect(s).toContain('id="qualifications"')
    expect(s).toContain('id="subjects"')
    expect(s).toContain(`background:${et ? '#1A4731' : '#0C1A3D'}`)
    expect(s).toContain('aria-label="Breadcrumb"')
    expect(s).not.toContain('WebkitBackgroundClip')
    expect(s).not.toContain('-webkit-background-clip')
  })
})

describe('subject list /study/<subject>', () => {
  it('the detail header: label, title, facts row; the count is no longer a big number', async () => {
    const s = await html(cat('acca'))
    expect(count(s, '<h1')).toBe(1)
    // QF-4a (D546): a qualification's eyebrow names its market and its title is the name.
    expect(s).toContain('>Qualification · UK &amp; International</span>')
    expect(s).toContain('>ACCA</h1>')
    expect(s).toContain('aria-label="Key facts"')
    for (const f of ['3 study notes', 'A–Z by title', 'Free, no sign-up']) expect(s).toContain(`>${f}</li>`)
    expect(s).not.toContain('articles &amp; study notes')
    expect(s).toContain('>2 study notes</span>')
    expect(s).not.toMatch(/\d articles?<\/span>/)
  })
  it('a subject is labelled Subject', async () => {
    expect(await html(cat('taxation'))).toContain('>Subject</span>')
  })
  it('the band colour comes from the brand class, so the page reads no brand (D318)', async () => {
    const s = await html(cat('acca'))
    expect(s).toMatch(/<section class="relative overflow-hidden [^"]* bg-navy-950">/)
    expect(s).not.toContain('background:#0C1A3D')
    expect(H.reads).toBe(0)
  })
  it('a subject with no notes yet shows the standard empty state', async () => {
    const s = await html(cat('cryptocurrency'))
    expect(s).toContain('>Study notes coming soon</h2>')
    expect(s).toContain('We are publishing study notes for Cryptocurrency shortly. Meanwhile, everything below is free and open now.')
    expect(s).toContain('href="/study"')
    expect(s).toContain('>Also useful</p>')
    for (const [label, href] of [['Practice Questions', '/practice-questions'], ['Mock Exams', '/mock-exams'], ['Free Courses', '/free-courses'], ['Accounting Dictionary', '/dictionary']]) {
      expect(s).toContain(`href="${href}"`)
      expect(s).toContain(`>${label}</a>`)
    }
    expect(s).toContain('>Free, no sign-up</li>')
    expect(s).not.toContain('study notes</li>')
    expect(s).not.toContain('Articles coming soon')
    expect(H.reads).toBe(0)
  })
  it('the small labels are slate-500, not slate-400', async () => {
    const s = await html(cat('acca'))
    expect(s).toContain('text-xs font-semibold text-slate-500 mr-2 shrink-0">Jump to:')
    expect(s).not.toContain('text-slate-400')
  })
})

describe('PageHeader brandFromCss', () => {
  it('off by default: the inline band colour as before', () => {
    const s = renderToStaticMarkup(createElement(PageHeader, { kind: 'quiet', title: 'T', isEthioTax: true }))
    expect(s).toContain('style="background:#1A4731"')
    expect(s).not.toContain('bg-navy-950')
  })
  it('on: the navy class, no inline colour', () => {
    const s = renderToStaticMarkup(createElement(PageHeader, { kind: 'detail', title: 'T', brandFromCss: true }))
    expect(s).toContain('class="relative overflow-hidden pt-10 pb-12 md:pt-12 md:pb-14 bg-navy-950"')
    expect(s).not.toContain('style="background:#')
  })
})

describe('footer', () => {
  const foot = (isEthioTax: boolean) => renderToStaticMarkup(createElement(Footer, { isEthioTax, jobCount: 1, articleCount: 1, questionCount: 1 }))
  it('EthioTax service links open their own pages', () => {
    const s = foot(true)
    for (const href of ['/get-help/tax-filing-compliance', '/get-help/accounting-bookkeeping', '/get-help/business-consulting']) expect(s).toContain(`href="${href}"`)
    expect(s).not.toContain('/get-help#')
  })
  it('the Accounting Body footer is unchanged: its four columns and their links', () => {
    const s = foot(false)
    for (const h of ['>Jobs</h3>', '>Practice Questions</h3>', '>Study</h3>', '>Services</h3>']) expect(s).toContain(h)
    expect(s).not.toContain('/get-help/tax-filing-compliance')
    expect(s).not.toContain('Professional Services')
  })
})

describe('job description: a lone bullet mark shows nothing (D477)', () => {
  it.each(['•', '-', '*', '·', '–'])('a line of only "%s" is dropped', (mark) => {
    expect(describeDescription(`Duties:\n• Prepare accounts\n${mark}\n• Reconcile banks`)).toEqual([
      { kind: 'heading', text: 'Duties' },
      { kind: 'list', items: [{ lead: null, text: 'Prepare accounts' }, { lead: null, text: 'Reconcile banks' }] },
    ])
  })
  it('a bullet with words, and words with a dash, are unchanged', () => {
    expect(describeDescription('• Prepare accounts')).toEqual([{ kind: 'list', items: [{ lead: null, text: 'Prepare accounts' }] }])
    expect(describeDescription('- x')).toEqual([{ kind: 'list', items: [{ lead: null, text: 'x' }] }])
    expect(describeDescription('Pay - competitive')).toEqual([{ kind: 'para', lead: null, text: 'Pay - competitive' }])
  })
})
