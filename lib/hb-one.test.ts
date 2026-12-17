// H-batch (D561): the home page names its qualifications from the admin list —
// the hero pills, the question bank, the pathways and every sentence that lists
// them — on Accounting Body (the list) and EthioTax (ETICPA first, then the
// list without ICAEW); and the "Latest from" polish (® on Accounting Body only).
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { homeQualifications, byMarket, pillColumns } from '@/components/home/HomeQualifications'
import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'

;(globalThis as unknown as { React: typeof React }).React = React

const BUILT_IN = BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body')
const US_CPA: Subject = {
  slug: 'us-cpa', kind: 'exam-body', name: 'US CPA', description: 'US Certified Public Accountant — three Core sections and one Discipline section.',
  sortOrder: 5, shown: true, hasMockExam: false, aiRules: '', market: 'us', fullName: 'Certified Public Accountant',
  pathway: ['Core: AUD, FAR and REG', 'Discipline: BAR, ISC or TCP'], colour: 'green',
}
const FIVE = [...BUILT_IN, US_CPA]

const state = vi.hoisted(() => ({ brand: '', rows: [] as unknown[] }))
vi.mock('next/headers', () => ({ headers: async () => new Map([['x-et-platform', state.brand]]) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {} }) }))
vi.mock('@/lib/jobs', () => ({ getCachedBrowsableJobsCount: async () => 1200 }))
vi.mock('@/lib/featured-articles', () => ({
  HOME_LATEST_COUNT: 8,
  getHomeLatestFront: async () => ({ news: true, items: [{ id: 'a1', title: 'A lead story', slug: 'a-lead-story', category: 'taxation', category_title: 'Tax', read_time: 5, published_at: '2026-12-16T09:00:00Z' }] }),
}))
vi.mock('@/lib/study-subjects', async orig => ({ ...(await orig() as object), getShownExamBodies: async () => state.rows }))

async function home(brand: '' | 'ethiotax', rows: Subject[]): Promise<string> {
  state.brand = brand
  state.rows = rows
  const { default: HomePage } = await import('@/app/page')
  return renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }) as React.ReactElement)
}
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length

describe('homeQualifications', () => {
  it('Accounting Body: the list, in its order; today\'s four keep their card text, an added one uses its stages', () => {
    const q = homeQualifications(false, FIVE)
    expect(q.map(x => x.slug)).toEqual(['acca', 'cima', 'icaew', 'aat', 'us-cpa'])
    expect(q[0].description).toBe('All 13 papers from Applied Knowledge through Strategic Professional.')
    expect(q[4].highlights).toEqual(['Core: AUD, FAR and REG', 'Discipline: BAR, ISC or TCP'])
    expect(q[4].fullName).toBe('Certified Public Accountant')
  })
  it('EthioTax: ETICPA first, then the list without ICAEW', () => {
    expect(homeQualifications(true, FIVE).map(x => x.slug)).toEqual(['eticpa', 'acca', 'cima', 'aat', 'us-cpa'])
  })
  it('groups by market in order of first appearance', () => {
    const g = byMarket(homeQualifications(false, FIVE))
    expect(g.map(x => [x.label, x.quals.length])).toEqual([['UK & International', 4], ['United States', 1]])
    expect(byMarket(homeQualifications(false, BUILT_IN)).length).toBe(1)
  })
  it('pills: up to five in one row, then two balanced rows', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(pillColumns)).toEqual(
      ['grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5', 'grid-cols-3', 'grid-cols-4', 'grid-cols-4', 'grid-cols-5', 'grid-cols-5'])
  })
})

describe('the home page follows the list', () => {
  it('Accounting Body: every qualification of the list, linked, grouped by market; ® on the Latest heading', async () => {
    const html = await home('', FIVE)
    for (const slug of ['acca', 'cima', 'icaew', 'aat', 'us-cpa']) {
      // home revamp (D581): the hero pill opens the qualification's study home; the question bank row keeps practice
      expect(count(html, new RegExp(`href="/practice-questions\\?qualification=${slug}"`, 'g'))).toBe(1) // question bank row
      expect(count(html, new RegExp(`href="/study/${slug}"`, 'g'))).toBe(2) // hero pill + pathway card
    }
    expect(html).toContain('>United States<')
    expect(html).toContain('>UK &amp; International<')
    expect(html).toContain('Study and practise.')
    expect(html).toMatch(/Latest from Accounting Body<span[^>]*>®<\/span>/)
    expect(html).not.toContain('qualification=eticpa')
  })
  it('a qualification switched off in admin leaves the home page with it', async () => {
    const html = await home('', [...BUILT_IN])
    expect(html).not.toContain('us-cpa')
    expect(html).not.toContain('US CPA')
    expect(html).not.toContain('>United States<') // one market: no market labels
  })
  it('EthioTax: ETICPA first, no ICAEW, no ®', async () => {
    const html = await home('ethiotax', FIVE)
    expect(html).toContain('href="/practice-questions?qualification=eticpa"')
    expect(html).toContain('href="/practice-questions?qualification=us-cpa"')
    expect(html).not.toContain('qualification=icaew')
    expect(html).not.toContain('href="/study/icaew"')
    expect(html).toMatch(/Latest from EthioTax\s*<\/h2>/)
  })
  it('HB-2 (D564): the Managed Recruitment card is clean — gold frame, no fade, no seal', async () => {
    const html = await home('', FIVE)
    expect(html).toContain('Get personally matched to roles')
    expect(html).not.toContain('linear-gradient(160deg')
    expect(html).not.toContain('day<br/>guarantee')
    expect(html).toContain('90-day replacement guarantee on every permanent placement')
  })
  it('app/page.tsx keeps no hand-typed list of qualifications', () => {
    const src = readFileSync('app/page.tsx', 'utf8')
    expect(src).not.toContain('qualificationPaths')
    expect(src).not.toMatch(/badge: 'ACCA'/)
    expect(src).toContain('getShownExamBodies()')
  })
})
