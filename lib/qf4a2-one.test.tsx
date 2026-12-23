// QF-4a part 2 (D525, D526): every public place that named the qualifications by
// hand now follows the admin Subjects list — the Study menu and its feature card,
// the footer's Study column, the /study sentences and description, the 404 quick
// links, /search, /llms.txt, About, the site description and the note pages'
// qualification colours. Today's list gives today's words (order = the list).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({ rows: [] as unknown[], counts: {} as Record<string, number>, et: false }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(H.et ? { 'x-et-platform': 'ethiotax' } : {}) }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: H.et, name: H.et ? 'EthioTax' : 'Accounting Body' }) }))
vi.mock('@/lib/subjects', () => ({ readSubjects: async () => H.rows }))
vi.mock('@/lib/db', async (orig) => ({
  ...(await orig<typeof import('@/lib/db')>()),
  getExamBodyCounts: async (slugs: readonly string[]) => Object.fromEntries(slugs.map(s => [s, H.counts[s] ?? 0])),
  getCachedPublishedArticleCount: async () => 2017,
  getCachedPublishedQuestionCount: async () => 3963,
}))

import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'
import {
  BUILT_IN_EXAM_BODIES, ETICPA_QUALIFICATION, QUALIFICATION_LINK_MAX, brandQualifications, joinNames,
  publicQualificationRows, qualificationFeature, qualificationFooterLinks, qualificationLine, qualificationMenuLinks,
} from '@/lib/qualification-links'
import { examBodyTagStyle } from '@/lib/study-styles'
import { getShownExamBodies } from '@/lib/study-subjects'

const US_CPA: Subject = {
  slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'Certified Public Accountant.', sortOrder: 5, shown: true,
  hasMockExam: false, aiRules: 'internal admin rules', market: 'us', fullName: 'Certified Public Accountant', pathway: ['AUD', 'FAR', 'REG', 'BAR'], colour: 'green',
}
const read = (f: string) => readFileSync(f, 'utf8')

// The menu, footer and 404 words before QF-4a part 2 (copied from main 2688dc53).
const OLD_AB_MENU = [
  { label: 'ACCA',        href: '/study/acca',   badge: 'Popular', description: 'All 13 ACCA papers covered' },
  { label: 'CIMA',        href: '/study/cima',                      description: 'Certificate to Strategic level' },
  { label: 'AAT',         href: '/study/aat',                       description: 'Level 2, 3 and 4 coverage' },
  { label: 'ICAEW / ACA', href: '/study/icaew',                     description: 'ACA qualification pathway' },
]
const OLD_ET_MENU = [
  { label: 'ETICPA / CPA', href: '/study/eticpa', badge: 'Popular', description: "Ethiopia's national CPA qualification", noTranslate: true },
  { label: 'ACCA',         href: '/study/acca',   description: 'All 13 ACCA papers covered', noTranslate: true },
  { label: 'CIMA',         href: '/study/cima',   description: 'Certificate to Strategic level', noTranslate: true },
  { label: 'AAT',          href: '/study/aat',    description: 'Level 2, 3 and 4 coverage', noTranslate: true },
]

beforeEach(() => {
  H.rows = [...BUILT_IN_SUBJECTS]
  H.counts = {}
  H.et = false
})

describe('the pure rules (lib/qualification-links.ts)', () => {
  it('joins names the way the site writes lists', () => {
    expect([[], ['A'], ['A', 'B'], ['A', 'B', 'C'], ['A', 'B', 'C', 'D']].map(joinNames)).toEqual(['', 'A', 'A and B', 'A, B and C', 'A, B, C and D'])
  })

  it('Accounting Body: the list in its order; EthioTax: ETICPA first, then the list without ICAEW', () => {
    expect(brandQualifications(false, BUILT_IN_EXAM_BODIES).map(q => q.slug)).toEqual(['acca', 'cima', 'icaew', 'aat'])
    expect(brandQualifications(true, BUILT_IN_EXAM_BODIES).map(q => q.slug)).toEqual(['eticpa', 'acca', 'cima', 'aat'])
    expect(brandQualifications(true, [...BUILT_IN_EXAM_BODIES, US_CPA]).map(q => q.name)).toEqual(['ETICPA', 'ACCA', 'CIMA', 'AAT', 'US CPA'])
    expect(ETICPA_QUALIFICATION.slug).toBe('eticpa')
  })

  it("the menu keeps today's words for today's qualifications, in the list's order (ICAEW before AAT)", () => {
    const ab = qualificationMenuLinks(false, brandQualifications(false, BUILT_IN_EXAM_BODIES))
    const byHref = (l: { href: string }) => l.href
    expect(ab.map(byHref)).toEqual(['/study/acca', '/study/cima', '/study/icaew', '/study/aat'])
    for (const old of OLD_AB_MENU) expect(ab.find(l => l.href === old.href)).toEqual({ ...old, noTranslate: true })
    // EthioTax: exactly the old list, in the old order.
    expect(qualificationMenuLinks(true, brandQualifications(true, BUILT_IN_EXAM_BODIES))).toEqual(OLD_ET_MENU)
  })

  it('a qualification added in admin gets words from its own row; at most six in the menu and footer', () => {
    expect(qualificationLine({ ...US_CPA })).toBe('AUD to BAR')
    expect(qualificationLine({ ...US_CPA, pathway: ['FAR'] })).toBe('Certified Public Accountant')
    expect(qualificationLine({ ...US_CPA, pathway: [' ', ''], fullName: '' })).toBe('Certified Public Accountant.')
    const ab = qualificationMenuLinks(false, brandQualifications(false, [...BUILT_IN_EXAM_BODIES, US_CPA]))
    expect(ab[4]).toEqual({ label: 'US CPA', href: '/study/us-cpa', description: 'AUD to BAR', noTranslate: true })
    const many = Array.from({ length: 9 }, (_, i) => ({ ...US_CPA, slug: `q-${i}`, name: `Q${i}` }))
    expect(qualificationMenuLinks(false, brandQualifications(false, many))).toHaveLength(QUALIFICATION_LINK_MAX)
    expect(qualificationFooterLinks(brandQualifications(false, many))).toHaveLength(QUALIFICATION_LINK_MAX)
  })

  it('footer: "<name> Study Hub", ICAEW keeps "ICAEW / ACA"', () => {
    expect(qualificationFooterLinks(brandQualifications(false, [...BUILT_IN_EXAM_BODIES, US_CPA]))).toEqual([
      { label: 'ACCA Study Hub', href: '/study/acca', abbr: 'ACCA' },
      { label: 'CIMA Study Hub', href: '/study/cima', abbr: 'CIMA' },
      { label: 'ICAEW / ACA',    href: '/study/icaew', abbr: 'ICAEW / ACA' },
      { label: 'AAT Study Hub',  href: '/study/aat', abbr: 'AAT' },
      { label: 'US CPA Study Hub', href: '/study/us-cpa', abbr: 'US CPA' },
    ])
  })

  it('the feature card is the first qualification of the list, with no claim the site cannot keep', () => {
    expect(qualificationFeature(brandQualifications(false, BUILT_IN_EXAM_BODIES))).toEqual({
      label: 'ACCA Study Hub', href: '/study/acca', description: 'Free ACCA study notes, practice questions and mock exams, all in one place.',
    })
    expect(qualificationFeature([])).toBeNull()
    expect(read('components/layout/Navigation.tsx')).not.toContain('past papers')
  })

  it('only public fields reach the client footer (never the admin AI rules)', () => {
    const [row] = publicQualificationRows([US_CPA])
    expect(Object.keys(row).sort()).toEqual(['description', 'fullName', 'name', 'pathway', 'slug'])
    expect(JSON.stringify(row)).not.toContain('internal admin rules')
  })
})

describe('the server reader (lib/study-subjects.ts getShownExamBodies)', () => {
  it('the built-in four always; an added qualification once it has a published note; never a hidden one', async () => {
    H.rows = [...BUILT_IN_SUBJECTS, US_CPA]
    expect((await getShownExamBodies()).map(s => s.slug)).toEqual(['acca', 'cima', 'icaew', 'aat'])
    H.counts = { 'us-cpa': 1 }
    expect((await getShownExamBodies()).map(s => s.slug)).toEqual(['acca', 'cima', 'icaew', 'aat', 'us-cpa'])
    H.rows = [...BUILT_IN_SUBJECTS.map(s => (s.slug === 'cima' ? { ...s, shown: false } : s)), US_CPA]
    expect((await getShownExamBodies()).map(s => s.slug)).toEqual(['acca', 'icaew', 'aat', 'us-cpa'])
  })
})

describe('note pages: qualification colours and names from the list (examBodyTagStyle)', () => {
  // The classes before QF-4a part 2 (app/study/[category]/[slug]/page.tsx on main).
  const OLD_ACCENT: Record<string, string> = { ACCA: 'bg-[#004B8D]', CIMA: 'bg-[#0081C6]', AAT: 'bg-[#00857A]', ICAEW: 'bg-[#8B0000]' }
  const OLD_BADGE: Record<string, string> = {
    ACCA: 'bg-blue-50 text-[#004B8D] border-blue-200', CIMA: 'bg-sky-50 text-[#0369a1] border-sky-200',
    AAT: 'bg-teal-50 text-teal-700 border-teal-200', ICAEW: 'bg-red-50 text-red-800 border-red-200',
  }
  it("today's four keep exactly their colours, whatever the tag's case", () => {
    for (const tag of ['ACCA', 'cima', 'Aat', 'ICAEW']) {
      const st = examBodyTagStyle(tag, BUILT_IN_SUBJECTS)
      expect(st).toEqual({ name: tag.toUpperCase(), accent: OLD_ACCENT[tag.toUpperCase()], badge: OLD_BADGE[tag.toUpperCase()] })
    }
  })
  it('an added qualification takes its badge colour and its list name; a subject or unknown tag is left alone', () => {
    const rows = [...BUILT_IN_SUBJECTS, US_CPA]
    expect(examBodyTagStyle('us-cpa', rows)).toEqual({ name: 'US CPA', accent: 'bg-emerald-700', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' })
    expect(examBodyTagStyle('US CPA', rows)?.name).toBe('US CPA')
    expect(examBodyTagStyle('us-cpa', [...BUILT_IN_SUBJECTS, { ...US_CPA, colour: '' }])).toEqual({ name: 'US CPA' })
    expect(examBodyTagStyle('ETICPA', rows)).toBeNull()
    expect(examBodyTagStyle('taxation', rows)).toBeNull()
    expect(examBodyTagStyle(undefined, rows)).toBeNull()
  })
})

describe('rendered pages follow the list', () => {
  const html = (el: ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'")

  it('404: the first four qualifications, then Practice Questions, Get Help and Study notes (seven links, D461)', async () => {
    const NotFound = (await import('@/app/not-found')).default
    const links = (h: string) => Array.from(h.matchAll(/<a [^>]*href="([^"]+)"/g)).map(m => m[1])
    const ab = html(await NotFound())
    expect(links(ab)).toEqual(['/', '/study/acca', '/study/cima', '/study/icaew', '/study/aat', '/practice-questions', '/get-help', '/study'])
    H.et = true
    expect(links(html(await NotFound()))).toEqual(['/', '/study/eticpa', '/study/acca', '/study/cima', '/study/aat', '/practice-questions', '/get-help', '/study'])
    H.et = false
    H.rows = [US_CPA, ...BUILT_IN_SUBJECTS]
    H.counts = { 'us-cpa': 2 }
    expect(links(html(await NotFound()))).toEqual(['/', '/study/us-cpa', '/study/acca', '/study/cima', '/study/icaew', '/practice-questions', '/get-help', '/study'])
  })

  it('About: description, sentences and Coverage cards from the list; every card links to its home', async () => {
    const about = await import('@/app/about/page')
    H.rows = [...BUILT_IN_SUBJECTS, US_CPA]
    H.counts = { 'us-cpa': 1 }
    expect((await about.generateMetadata()).description).toBe(
      'Accounting Body is a platform for accounting education, jobs and business services. Study for ACCA, CIMA, ICAEW, AAT and US CPA — and ask us for an introduction to an independent accounting professional.')
    const h = html(await about.default())
    expect(h).toContain('<span translate="no">AAT</span> and <span translate="no">US CPA</span> — fully covered</h2>')
    expect(h).toContain('We cover leading global professional accounting qualifications with')
    expect(h).not.toContain('four leading')
    for (const slug of ['acca', 'cima', 'icaew', 'aat', 'us-cpa']) expect(h).toContain(`href="/study/${slug}"`)
    expect(h).toContain('>AUD to BAR</span>')
    expect(h).toContain('grid-cols-2 sm:grid-cols-3 lg:grid-cols-5')
  })

  it('/study: the three sentences and the description name the cards, in the cards order', async () => {
    const study = await import('@/app/study/page')
    expect((await study.generateMetadata()).description).toBe('Comprehensive study notes for ACCA, CIMA, ICAEW and AAT — leading professional accounting qualifications.')
    H.et = true
    expect((await study.generateMetadata()).description).toBe('Comprehensive study notes for ETICPA, ACCA, CIMA and AAT — leading professional accounting qualifications.')
    const src = read('app/study/page.tsx')
    expect(src).toContain('const qualificationNames = <QualificationNames names={activeExamBodies.map(b => b.code)} />')
    expect(src.split('{qualificationNames}').length - 1).toBe(3)
  })
})
