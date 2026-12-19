// HR-2 home deep clean (D584): the owner's seven points and the adviser's finds on the Accounting Body home,
// and the site-wide link hover fix (a link's own colour classes win over the base hover colour).
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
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

async function home(brand: '' | 'ethiotax'): Promise<string> {
  state.brand = brand
  state.rows = FIVE
  const { default: HomePage } = await import('@/app/page')
  return renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }) as React.ReactElement)
}
const at = (html: string, text: string) => { const i = html.indexOf(text); expect(i, text).toBeGreaterThan(-1); return i }
const between = (html: string, a: string, b: string) => html.slice(at(html, a), at(html, b))

describe('HR-2 home deep clean (Accounting Body)', () => {
  it('hero: every dot in the top pill is the same glyph; the ticks say "Notes and practice questions" on one line each', async () => {
    const html = await home('')
    expect(html).toContain('<span aria-hidden="true">· </span>Jobs · Study · Practice · Services')
    expect(html).not.toContain('w-1.5 h-1.5 rounded-full bg-gold-400')
    expect(html).toContain('Notes and practice questions</span>')
    expect(html).not.toContain('Free notes and practice questions')
    expect(html).toMatch(/text-white\/70 whitespace-nowrap"><svg[^>]*>.*?<\/svg>Notes and practice questions<\/span>/)
  })

  it('Professional services: no 01/02/03; the four buttons (W4-1 added the Country Guide, D651) keep their text colour on hover and stay on one line', async () => {
    const html = await home('')
    const svc = between(html, 'Expert support for firms', 'style="background:#C9982A"')
    for (const n of ['>01<', '>02<', '>03<']) expect(svc, n).not.toContain(n)
    expect(svc.match(/whitespace-nowrap transition-colors bg-navy-950 text-white hover:bg-navy-900 hover:text-white"/g)?.length).toBe(2)
    expect(svc.match(/whitespace-nowrap transition-colors bg-gold-500 text-navy-950 hover:bg-gold-400 hover:text-navy-950"/g)?.length).toBe(2) // D655: Global Payroll and the Country Guide are dark
  })

  it('Recruitment, Practice Questions and Ready: every navy button keeps white text on hover', async () => {
    const html = await home('')
    expect(between(html, 'style="background:#C9982A"', 'Latest from Accounting Body')).toContain('text-white hover:text-white transition-all hover:opacity-90')
    expect(html).toMatch(/bg-navy-950 text-white hover:bg-navy-900 hover:text-white transition-colors" href="\/practice-questions">Start practising free →<\/a>/)
  })

  it('Why Accounting Body and the small headings use the body font (no faked bold), one colour, the arrow moves on hover', async () => {
    const html = await home('')
    const why = between(html, 'Jobs, placement and practice', 'Stay Ahead')
    expect(why.match(/<h3 class="font-sans font-semibold text-navy-950/g)?.length).toBe(5)
    expect(why).not.toContain('hover:underline')
    expect(why.match(/class="group\/why text-navy-950 hover:text-gold-600 transition-colors"/g)?.length).toBe(4)
    const pq = between(html, 'section-title mb-4">Exam-standard questions</h2>', 'Jobs, placement and practice')
    expect(pq.match(/<h3 class="font-sans text-sm font-semibold/g)?.length).toBe(4)
    expect(html).toContain('<h3 class="font-sans text-[11px] font-bold uppercase tracking-[0.18em] text-navy-950 whitespace-nowrap">UK &amp; International</h3>')
  })

  it('Ready to get started?: phones criss-cross (Browse jobs, Get help / Study, Practice questions); wider screens keep the page order', async () => {
    const html = await home('')
    const ready = html.slice(at(html, 'Ready to get started?'))
    const links = Array.from(ready.matchAll(/<a class="([^"]*)" href="([^"]*)">([^<]*)<\/a>/g)).map(m => [m[3], (m[1].match(/(?:^| )order-(\d)/) ?? [])[1], (m[1].match(/sm:order-(\d)/) ?? [])[1] ?? null])
    expect(links).toEqual([['Browse jobs', '1', null], ['Study', '3', '2'], ['Practice questions', '4', '3'], ['Get help', '2', '4']])
  })

  it('qualification cards: "Browse ACCA notes" is one text piece (normal word spacing)', async () => {
    const html = await home('')
    expect(html).toContain('<span>Browse <span translate="no">ACCA</span> notes</span>')
    expect(html).not.toContain('group-hover:gap-2.5')
  })
})

describe('HR-2 site-wide: the base link hover never beats a link\'s own colour classes', () => {
  const css = readFileSync('app/globals.css', 'utf8')
  it('the base rule has zero weight', () => {
    expect(css).toContain(':where(a):hover {\n    color: var(--color-gold-600);')
    expect(css).not.toMatch(/^\s*a:hover\s*\{/m)
  })
})
