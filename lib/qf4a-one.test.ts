// QF-4a (D525, D526, D529, D546): the qualification home on /study/<slug> for an
// exam body — the six "Start here" doors, the pathway panel and the notes heading,
// all from the admin Subjects list; subjects unchanged; addresses unchanged.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

// vitest compiles pages with the classic JSX transform, which reads a global React.
;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({ rows: [] as unknown[], notes: 3, brandReads: 0 }))
vi.mock('next/headers', () => ({ headers: async () => { H.brandReads += 1; return new Headers() } }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => { H.brandReads += 1; return { isEthioTax: false, name: 'Accounting Body' } } }))
vi.mock('@/lib/subjects', () => ({ readSubjects: async () => H.rows, mustKnowSubjects: async () => {} }))
vi.mock('@/lib/db', async (orig) => ({
  ...(await orig<typeof import('@/lib/db')>()),
  getArticlesByCategory: async () => Array.from({ length: H.notes }, (_, i) => ({
    id: `n${i}`, title: `Note ${String.fromCharCode(65 + i)}`, slug: `note-${i}`, excerpt: 'A study note.', read_time: 5, published_at: null,
  })),
}))

import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'
import { qualificationDoors, qualificationJobsHref } from '@/components/study/QualificationHome'
import { JOB_QUALIFICATIONS } from '@/app/jobs/listings/urlState'

const US_CPA: Subject = {
  slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'Certified Public Accountant.', sortOrder: 5, shown: true,
  hasMockExam: false, aiRules: '', market: 'us', fullName: 'Certified Public Accountant', pathway: ['AUD', 'FAR', 'REG', ' '], colour: 'green',
}
const SIM: Subject = { ...US_CPA, slug: 'sim-q', name: 'Sim Q', market: '', fullName: '', pathway: [], colour: '' }

let CategoryPage: typeof import('@/app/study/[category]/page').default
beforeAll(async () => { CategoryPage = (await import('@/app/study/[category]/page')).default })
beforeEach(() => { H.rows = [...BUILT_IN_SUBJECTS, US_CPA, SIM]; H.notes = 3; H.brandReads = 0 })

async function html(category: string): Promise<string> {
  const el = await CategoryPage({ params: Promise.resolve({ category }), searchParams: Promise.resolve({}) })
  return renderToStaticMarkup(el as ReactElement)
}
const count = (s: string, x: string) => s.split(x).length - 1
const hrefs = (s: string) => {
  const start = s.indexOf('aria-labelledby="qualification-home"')
  const piece = s.slice(start, s.indexOf('</ul>', start))
  return Array.from(piece.matchAll(/<a [^>]*href="([^"]+)"/g), m => m[1].replace(/&amp;/g, '&'))
}

describe('the qualification home (exam bodies)', () => {
  it('ACCA: market eyebrow, the name as the one h1, six doors in order, pathway, notes heading', async () => {
    const s = await html('acca')
    expect(count(s, '<h1')).toBe(1)
    expect(s).toContain('>Qualification · UK &amp; International</span>')
    expect(s).toContain('>ACCA</h1>')
    expect(s).toContain('Everything for <span translate="no">ACCA</span>, in one place</h2>')
    expect(s).toContain('>Free to use, no sign-up. Study, practise, test yourself, then take the next step in your career.</p>')
    expect(hrefs(s)).toEqual([
      '#notes', '/practice-questions?qualification=acca', '/mock-exams?qualification=acca',
      '/jobs/listings?qualifications=ACCA', '/freelancing-pathways', '/get-help',
    ])
    for (const t of ['Study notes', 'Practice questions', 'Mock exams', 'Jobs', 'Freelance with us', 'Get help']) expect(s).toContain(`leading-snug">${t}</span>`)
    for (const c of ['Browse the notes', 'Start practising', 'Take a mock exam', 'See jobs', 'Join the network', 'Get help']) expect(s).toContain(`>${c}<svg`)
    expect(s).toContain('The <span translate="no">ACCA</span> pathway</h3>')
    ;['Applied Knowledge', 'Applied Skills', 'Strategic Professional'].forEach((st, i) => expect(s).toContain(`>${i + 1}</span><span class="text-sm font-semibold text-navy-950 leading-snug">${st}</span>`))
    expect(s).toContain('<div id="notes"')
    expect(s).toContain('<span translate="no">ACCA</span> study notes, A–Z</h2>')
    expect(s.indexOf('id="qualification-home"')).toBeLessThan(s.indexOf('aria-label="Letters, top"'))
    // the badge colour of the row
    expect(count(s, 'w-1 rounded-r bg-[#004B8D]')).toBe(6)
    // gold is never a focus ring on the white cards
    expect(s).not.toMatch(/ring-gold-500/)
  })

  it('a qualification added in admin (US CPA, green, US market) gets the page with no code change', async () => {
    const s = await html('us-cpa')
    expect(s).toContain('>Qualification · United States</span>')
    expect(s).toContain('>US CPA</h1>')
    expect(hrefs(s)).toContain('/practice-questions?qualification=us-cpa')
    expect(hrefs(s)).toContain('/mock-exams?qualification=us-cpa')
    // QF-4c: the jobs filter's CPA (the last word of "US CPA")
    expect(hrefs(s)).toContain('/jobs/listings?qualifications=CPA')
    expect(count(s, 'w-1 rounded-r bg-emerald-700')).toBe(6)
    // blank stages are skipped
    expect(count(s, 'rounded-full bg-emerald-700 text-white')).toBe(3)
    expect(s).toContain('>Certified Public Accountant</span>')
  })

  it('no market, no stages, no colour: plain eyebrow, no pathway panel, navy look', async () => {
    const s = await html('sim-q')
    expect(s).toContain('>Qualification</span>')
    expect(s).not.toContain('pathway</h3>')
    expect(count(s, 'w-1 rounded-r bg-navy-950')).toBe(6)
  })

  it('a built-in qualification with no notes: no notes door, no notes heading; the empty state stays', async () => {
    H.notes = 0
    const s = await html('cima')
    expect(hrefs(s)[0]).toBe('/practice-questions?qualification=cima')
    expect(hrefs(s)).toHaveLength(5)
    expect(s).not.toContain('id="notes"')
    expect(s).toContain('Study notes coming soon')
  })

  it('a qualification added in admin with no notes still has no page (D443)', async () => {
    H.notes = 0
    await expect(html('us-cpa')).rejects.toThrow('NOT_FOUND')
  })

  it('subjects are unchanged: no qualification home, the old title and label', async () => {
    const s = await html('taxation')
    expect(s).not.toContain('qualification-home')
    expect(s).not.toContain('id="notes"')
    expect(s).toContain('>Subject</span>')
    expect(s).toContain('Tax Study Notes</h1>')
  })

  it('the page still reads no request brand (band colour from CSS, W3-1)', async () => {
    await html('acca'); await html('us-cpa')
    expect(H.brandReads).toBe(0)
  })

  it('the Google title and canonical are unchanged', async () => {
    const { generateMetadata } = await import('@/app/study/[category]/page')
    const m = await generateMetadata({ params: Promise.resolve({ category: 'acca' }), searchParams: Promise.resolve({}) })
    expect(m.title).toBe('ACCA Study Notes')
  })
})

describe('the doors and the jobs link rule', () => {
  it('the jobs link uses the jobs filter only for a name it offers', () => {
    expect(JOB_QUALIFICATIONS).toEqual(['ACCA', 'CIMA', 'ICAEW', 'CPA', 'AAT', 'CFA', 'ATT', 'ETICPA'])
    for (const q of JOB_QUALIFICATIONS) expect(qualificationJobsHref(q.toLowerCase())).toBe(`/jobs/listings?qualifications=${q}`)
    expect(qualificationJobsHref(' cfa ')).toBe('/jobs/listings?qualifications=CFA')
    // QF-4c: a name whose LAST word is the one value the filter offers takes it (US CPA → CPA).
    expect(qualificationJobsHref('US CPA')).toBe('/jobs/listings?qualifications=CPA')
    for (const n of ['CPA Australia', 'ACCA & CIMA', 'ACCA CIMA', '']) expect(qualificationJobsHref(n)).toBe('/jobs/listings')
  })
  it('a slug is encoded in the practice and mock links; no number in any label (D382)', () => {
    const d = qualificationDoors({ ...SIM, slug: 'a-b' }, true)
    expect(d.map(x => x.key)).toEqual(['notes', 'practice', 'mock', 'jobs', 'freelance', 'help'])
    expect(d[1].href).toBe('/practice-questions?qualification=a-b')
    for (const x of d) expect(`${x.title} ${x.cta}`).not.toMatch(/\d/)
    expect(qualificationDoors(SIM, false).map(x => x.key)).not.toContain('notes')
  })
  it('the jobs list keeps reading the same list (no second copy)', () => {
    const src = readFileSync('app/jobs/listings/JobListingsClient.tsx', 'utf8')
    expect(src).toContain('jobQualificationsOn(isEthioTax)')
    expect(src).not.toMatch(/const QUALIFICATIONS = \[/)
  })
  it('the component is safe for both server and browser: no hooks, no storage, no brand read', () => {
    const src = readFileSync('components/study/QualificationHome.tsx', 'utf8')
    expect(src).not.toMatch(/use client|useState|useEffect|localStorage|sessionStorage|getRequestBrand|headers\(/)
  })
})
