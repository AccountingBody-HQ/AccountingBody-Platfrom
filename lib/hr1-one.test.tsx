// HR-1 home revamp (D579–D581): the Accounting Body home in the owner's order — hero, Professional services,
// Recruitment, Latest (FT pink), Qualification Pathways, Practice Questions, Why Accounting Body, Stay Ahead,
// Ready to get started? (four buttons); the EthioTax home keeps its order and its Latest background.
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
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

const at = (html: string, text: string) => { const i = html.indexOf(text); expect(i, text).toBeGreaterThan(-1); return i }

describe('home revamp (Accounting Body)', () => {
  it('the sections follow the owner\'s order', async () => {
    const html = await home('', FIVE)
    const order = ['Find jobs.', 'Expert support for firms, finance teams and professionals', 'style="background:#C9982A"', 'Latest from Accounting Body', 'Choose your qualification', 'section-title mb-4">Exam-standard questions</h2>', 'Jobs, placement and practice', 'Stay Ahead', 'Ready to get started?']
    const pos = order.map(t => at(html, t))
    expect([...pos].sort((a, b) => a - b)).toEqual(pos)
    expect(html).not.toContain('New roles updated daily')
  })

  it('the hero card leads to study: label, button and pills', async () => {
    const html = await home('', FIVE)
    expect(html).toContain('>Practice Questions and Study Notes</p>')
    expect(html).toContain('href="/study">Start studying and practising free →</a>')
    for (const slug of ['acca', 'cima', 'icaew', 'aat', 'us-cpa']) expect(count(html, new RegExp(`href="/study/${slug}"`, 'g')), slug).toBe(2)
    expect(html.slice(0, at(html, 'Expert support for firms'))).not.toContain('Start practising free →') // the hero no longer says it
  })

  it('the Professional services section leads to the three menu sections', async () => {
    const html = await home('', FIVE)
    for (const t of ['>Firms &amp; Freelancers</span>', '>Global Payroll</span>', '>Get Help</span>', 'Join a verified professional network', 'Payroll in any country, one engagement', 'Get matched to the right accountant']) expect(html, t).toContain(t)
    for (const h of ['/firms-freelancers/join', '/firms-freelancers', '/freelancing-pathways', '/global-payroll/global-payroll-management', '/global-payroll/multi-country-payroll', '/global-payroll/payroll-compliance', '/global-payroll', '/get-help/tax-advice', '/get-help/bookkeeping', '/get-help/financial-planning', '/get-help']) expect(html, h).toContain(`href="${h}"`)
  })

  it('Why Accounting Body: the point titles are links, and a study point', async () => {
    const html = await home('', FIVE)
    for (const [h, t] of [['/jobs', 'Live accounting and finance jobs'], ['/jobs/how-it-works', 'Managed placement — not just a job board'], ['/practice-questions', 'Exam-standard practice questions'], ['/study', 'Free study notes and courses']]) {
      expect(html, t).toMatch(new RegExp(`href="${h}"[^>]*>${t}<span aria-hidden="true"[^>]*>→</span></a>`))
    }
    expect(html).toContain('Trusted since 2018</h3>')
  })

  it('Ready to get started? has four buttons, solid and outlined in turn', async () => {
    const html = await home('', FIVE)
    const ready = html.slice(at(html, 'Ready to get started?'))
    const links = Array.from(ready.matchAll(/<a class="([^"]*)" href="([^"]*)">([^<]*)<\/a>/g)).map(m => [m[2], m[3], m[1].includes('bg-navy-950') ? 'solid' : 'outline'])
    expect(links).toEqual([['/jobs/listings', 'Browse jobs', 'solid'], ['/study', 'Study', 'outline'], ['/practice-questions', 'Practice questions', 'solid'], ['/get-help', 'Get help', 'outline']])
  })

  it('Latest: warm paper on both brands (LC-1, D591; was FT pink on Accounting Body); titles keep their ink on hover', async () => {
    const ab = await home('', FIVE)
    expect(ab).toContain('background-color:#F5F0E6')
    expect(ab).not.toContain('#FFF1E5')
    expect(ab).toContain('text-navy-950 transition-colors hover:text-navy-950 hover:underline decoration-gold-500')
    const et = await home('ethiotax', FIVE)
    expect(et).toContain('background-color:#F5F0E6')
    expect(et).not.toContain('#FFF1E5')
    expect(et).not.toContain('Expert support for firms, finance teams and professionals')
    expect(et).toContain('practice-questions?qualification=') // the EthioTax question-bank rows keep their practice links; the hero pills lead to /study/<slug> since ET-H2 (D596)
  })
})
