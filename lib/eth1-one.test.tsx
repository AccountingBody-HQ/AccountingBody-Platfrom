// ET-H1 the EthioTax home clean-up (D593): equal pill dots, one-line hero ticks, no faked bold on the home
// headings, no 01–04 on the Why cards, practice button hovers, a white stats strip, four Ready buttons with
// "Study" (phones criss-cross); LC-1 (D591) Latest on warm paper on both brands; the Accounting Body hero
// job-search box stacked from 1024 to 1279 px. The section order is unchanged.
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { BUILT_IN_SUBJECTS } from '@/lib/subjects-rules'

;(globalThis as unknown as { React: typeof React }).React = React

const ROWS = BUILT_IN_SUBJECTS.filter(s => s.kind === 'exam-body')
const state = vi.hoisted(() => ({ brand: '' }))
vi.mock('next/headers', () => ({ headers: async () => new Map([['x-et-platform', state.brand]]) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push() {} }) }))
vi.mock('@/lib/jobs', () => ({ getCachedBrowsableJobsCount: async () => 1200 }))
vi.mock('@/lib/featured-articles', () => ({
  HOME_LATEST_COUNT: 8,
  getHomeLatestFront: async () => ({ news: true, items: [{ id: 'a1', title: 'A lead story', slug: 'a-lead-story', category: 'taxation', category_title: 'Tax', read_time: 5, published_at: '2026-12-16T09:00:00Z' }] }),
}))
vi.mock('@/lib/study-subjects', async orig => ({ ...(await orig() as object), getShownExamBodies: async () => ROWS }))

async function home(brand: '' | 'ethiotax'): Promise<string> {
  state.brand = brand
  const { default: HomePage } = await import('@/app/page')
  return renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }) as React.ReactElement)
}
const count = (s: string, needle: string) => s.split(needle).length - 1
const at = (html: string, text: string) => { const i = html.indexOf(text); expect(i, text).toBeGreaterThan(-1); return i }
const between = (html: string, a: string, b: string) => html.slice(at(html, a), at(html, b))

describe('ET-H1 the EthioTax home clean-up', () => {
  it('keeps the section order', async () => {
    const html = await home('ethiotax')
    const order = ['Professional Services · Study · Jobs', 'Why EthioTax', 'Latest from EthioTax', 'What our clients say', 'Ready to get started?']
    const pos = order.map(t => at(html, t))
    expect([...pos].sort((a, b) => a - b)).toEqual(pos)
  })

  it('hero: the pill has one kind of dot and each tick stays on one line', async () => {
    const html = await home('ethiotax')
    const hero = html.slice(0, at(html, 'Professional Services · Study · Jobs') + 200)
    expect(hero).toContain('<span aria-hidden="true">· </span><span class="sm:hidden">Services · Study · Jobs</span>')
    expect(hero).not.toContain('w-1.5 h-1.5 rounded-full')
    expect(count(html, 'text-xs font-medium text-white/70 whitespace-nowrap')).toBe(3)
    expect(html).toContain('class="flex flex-col sm:flex-row sm:flex-wrap gap-x-6 gap-y-2 w-full max-w-2xl"')
  })

  it('no heading on the EthioTax home draws the display font in a faked bold', async () => {
    const html = await home('ethiotax')
    const bad = (html.match(/<h[1-6] class="[^"]*"/g) ?? []).filter(t => t.includes('font-display') && /\bfont-(semibold|bold|extrabold|black)\b/.test(t))
    expect(bad).toEqual([])
    expect(html).toContain('<h3 class="font-sans text-navy-950 text-[15px] font-semibold mb-2 leading-snug">')
    expect(count(html, '<h3 class="font-display text-white text-xl mb-3 leading-snug">')).toBe(4)
    expect(count(html, '<span class="font-display text-2xl" style="color:#C9982A">')).toBe(4)
  })

  it('Why EthioTax cards have no 01–04 numbers', async () => {
    const html = await home('ethiotax')
    const why = between(html, 'Why EthioTax', 'Exam Practice Questions')
    for (const n of ['01', '02', '03', '04']) expect(why, n).not.toContain(`>${n}</p>`)
    expect(why).not.toContain('translate="no"')
  })

  it('practice buttons have a hover and centred text; the stats strip is white', async () => {
    const html = await home('ethiotax')
    expect(html).toContain('justify-center gap-2 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-90" style="background:#1A4731" href="/practice-questions">Start practising free →</a>')
    expect(html).toContain('transition-colors hover:bg-gold-500/10" style="border:2px solid #C9982A;color:#88671c" href="/study/eticpa">Explore ETICPA →</a>')
    expect(html).toContain('<section class="bg-white border-b border-slate-200">')
    expect(html).not.toContain('<section class="bg-slate-50 border-y border-slate-200">')
  })

  it('Ready: four buttons with Study; phones criss-cross, desktop in reading order', async () => {
    const html = await home('ethiotax')
    const ready = html.slice(at(html, 'Ready to get started?'))
    expect(ready).toContain('class="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full sm:w-auto sm:min-w-[640px]"')
    const want: Array<[string, string, string]> = [
      ['/get-help', 'order-1 ', 'Get expert help'],
      ['/study', 'order-3 sm:order-2 ', 'Study'],
      ['/practice-questions', 'order-4 sm:order-3 ', 'Practice questions'],
      ['/jobs/listings', 'order-2 sm:order-4 ', 'Browse jobs'],
    ]
    const pos = want.map(([href, order, label]) => {
      const re = new RegExp(`<a class="${order}[^"]*"(?: style="[^"]*")? href="${href.replace(/\//g, '\\/')}">${label}</a>`)
      const m = ready.match(re)
      expect(m, label).not.toBeNull()
      return ready.indexOf(m![0])
    })
    expect([...pos].sort((a, b) => a - b)).toEqual(pos)
    expect(count(ready, 'hover:text-white transition-opacity hover:opacity-90')).toBe(2)
  })

  it('LC-1: Latest sits on warm paper on both brands', async () => {
    for (const b of ['', 'ethiotax'] as const) {
      const html = await home(b)
      expect(html, b || 'ab').toContain('style="background-color:#F5F0E6"')
      expect(html, b || 'ab').not.toContain('#FFF1E5')
    }
  })

  it('the hero job-search box is stacked from 1024 to 1279 px (no cut hint) and one row elsewhere from 640 px', () => {
    const src = readFileSync(join(process.cwd(), 'components/HomepageJobSearch.tsx'), 'utf8')
    expect(count(src, 'className="flex flex-col sm:hidden lg:flex xl:hidden p-2 gap-1"')).toBe(1)
    expect(count(src, 'className="hidden sm:flex lg:hidden xl:flex items-center overflow-hidden rounded-2xl"')).toBe(1)
  })
})
