// @vitest-environment node
// SC-5c (D745, D746): the scholarships list — the destination bar with its
// current pill and the way back, the result line, and pages of results as plain
// links. No script and no device storage: every control is a link or the GET
// form, so nothing here can store anything on the visitor's device.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

;(globalThis as unknown as { React: typeof React }).React = React

const H = vi.hoisted(() => ({ et: false, rows: [] as Record<string, unknown>[] }))
vi.mock('next/headers', () => ({ headers: async () => new Headers(H.et ? { 'x-et-platform': 'ethiotax' } : {}) }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`) },
  permanentRedirect: (to: string) => { throw new Error(`PERMANENT_REDIRECT:${to}`) },
}))
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown) => f, revalidateTag: () => {} }))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: (f: unknown) => f }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: H.et, name: H.et ? 'EthioTax' : 'Accounting Body' }) }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      Object.assign(q, { select: () => q, eq: () => q, limit: () => q, then: (res: (v: unknown) => void) => res({ data: H.rows, error: null, status: 200 }) })
      return q
    },
  }),
}))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_k: unknown, f: unknown) => f }))
vi.mock('@/lib/read-retry', () => ({ withOneRetry: (f: () => unknown) => f() }))

import { SCHOLARSHIPS_PER_PAGE, listHref, pageOf, pagerItems, parsePage } from '@/lib/scholarships-public'
import { slugify } from '@/lib/scholarships-rules'
import HubPage from '@/app/scholarships/page'
import RegionPage from '@/app/scholarships/destination/[region]/page'

const BASE = {
  kind: 'scholarship', status: 'published', levels: ['master'], fields: ['any'], funding: 'full',
  summary: 'A funded place.', benefits: 'Fees.', eligibility: 'A first degree.', how_to_apply: 'Apply online.',
  destination_region: 'europe', destination_countries: ['GB'], eligible_all: true, eligible_countries: [] as string[], eligibility_note: '',
  opens_on: null, deadline: null, deadline_note: 'Opens in August.', recurring: true, usual_open_month: 8,
  official_url: 'https://example.org/award/', apply_url: 'https://example.org/apply/',
  sources: [{ label: 'The award', url: 'https://example.org/award/', read_on: '2026-12-20' }],
  last_checked_at: '2026-12-20T00:00:00+00:00', link_ok: null, updated_at: '2026-12-20T00:00:00Z', published_at: '2026-12-21T09:00:00Z',
}
const two = (n: number) => String(n).padStart(2, '0')
/** Titles sort as written: "Award 01" … so the order on the page is known. */
const row = (n: number, o: Record<string, unknown> = {}) => ({ ...BASE, id: `a${n}`, slug: `award-${two(n)}`, title: `Award ${two(n)}`, provider: `Provider ${n}`, ...o })
// 30 listings: 26 in Europe (4 of them PhD only), 3 in New Zealand, 1 in Japan.
const ROWS = [
  ...Array.from({ length: 22 }, (_, i) => row(i + 1)),
  ...Array.from({ length: 4 }, (_, i) => row(i + 23, { levels: ['phd'] })),
  ...Array.from({ length: 3 }, (_, i) => row(i + 27, { destination_region: 'new-zealand', destination_countries: ['NZ'] })),
  row(30, { destination_region: 'japan', destination_countries: ['JP'] }),
]

beforeEach(() => { H.et = false; H.rows = ROWS })

const html = async (el: Promise<unknown>) => renderToStaticMarkup(await el as ReactElement)
const throws = async (p: () => Promise<unknown>) => { try { await p(); return 'none' } catch (e) { return (e as Error).message } }
const hub = (sp: Record<string, string> = {}) => html(HubPage({ searchParams: Promise.resolve(sp) }))
const region = (r: string, sp: Record<string, string> = {}) => html(RegionPage({ params: Promise.resolve({ region: r }), searchParams: Promise.resolve(sp) }))
const cards = (h: string) => (h.match(/View scholarship/g) ?? []).length

// The en dash of "Showing 1-12" (written by code so that no escape text sits in this file).
const DASH = String.fromCharCode(8211)

describe('the paging rules', () => {
  it('reads a page number from the address; anything else is page 1', () => {
    expect(parsePage({ page: '3' })).toBe(3)
    expect(parsePage({ page: ['2', '9'] })).toBe(2)
    for (const v of ['', '0', '-1', '1.5', 'two', '01', '12345', ' ']) expect(parsePage({ page: v })).toBe(1)
    expect(parsePage({})).toBe(1)
  })
  it('cuts a list into pages of 12; a page past the end is the last page', () => {
    expect(SCHOLARSHIPS_PER_PAGE).toBe(12)
    const list = Array.from({ length: 30 }, (_, i) => i + 1)
    expect(pageOf(list, 1)).toMatchObject({ page: 1, pages: 3, first: 1, last: 12, total: 30 })
    expect(pageOf(list, 2).items).toStrictEqual([13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24])
    expect(pageOf(list, 3)).toMatchObject({ page: 3, first: 25, last: 30 })
    expect(pageOf(list, 99)).toMatchObject({ page: 3, first: 25, last: 30 })
    expect(pageOf(list, 0).page).toBe(1)
    expect(pageOf(list, Number.NaN).page).toBe(1)
    expect(pageOf([], 4)).toStrictEqual({ items: [], page: 1, pages: 1, first: 0, last: 0, total: 0 })
    expect(pageOf(list.slice(0, 12), 1).pages).toBe(1)
    expect(pageOf(list.slice(0, 13), 1).pages).toBe(2)
  })
  it('builds list addresses that keep the filters and leave page 1 out', () => {
    const none = { level: '', funding: '', from: '' } as const
    expect(listHref('/scholarships', none)).toBe('/scholarships')
    expect(listHref('/scholarships', none, 2)).toBe('/scholarships?page=2')
    expect(listHref('/scholarships/destination/europe', { level: 'phd', funding: 'full', from: 'ET' }, 3)).toBe('/scholarships/destination/europe?level=phd&funding=full&from=ET&page=3')
    expect(listHref('/scholarships', { level: 'master', funding: '', from: '' }, 1)).toBe('/scholarships?level=master')
  })
  it('shows every page number up to 7 pages, then the first, the last and the neighbours', () => {
    expect(pagerItems(1, 1)).toStrictEqual([1])
    expect(pagerItems(2, 3)).toStrictEqual([1, 2, 3])
    expect(pagerItems(4, 7)).toStrictEqual([1, 2, 3, 4, 5, 6, 7])
    expect(pagerItems(1, 9)).toStrictEqual([1, 2, 'gap', 9])
    expect(pagerItems(5, 9)).toStrictEqual([1, 'gap', 4, 5, 6, 'gap', 9])
    expect(pagerItems(9, 9)).toStrictEqual([1, 'gap', 8, 9])
  })
})

describe('the hub /scholarships', () => {
  it('shows the first 12, the count, the pager and the destination bar with "All destinations" current', async () => {
    const h = await hub()
    expect(cards(h)).toBe(12)
    expect(h).toContain(`Showing 1${DASH}12 of 30 scholarships`)
    expect(h).toContain('Award 01')
    expect(h).not.toContain('Award 13')
    expect(h).toContain('aria-label="Scholarships by destination"')
    expect(h).toMatch(/<a aria-current="page"[^>]*href="\/scholarships"[^>]*>All destinations<\/a>|<a[^>]*href="\/scholarships"[^>]*aria-current="page"[^>]*>All destinations<\/a>/)
    expect(h).toContain('href="/scholarships/destination/new-zealand"')
    expect(h).toContain('aria-label="Pages of scholarships"')
    expect(h).toContain('href="/scholarships?page=2#results"')
    expect(h).toContain('href="/scholarships?page=3#results"')
    expect(h).toContain('Page 1 of 3')
    expect(h).toContain('id="results"')
    // The destination is chosen with the pills only: no "Study in" select, no second block at the foot.
    expect(h).not.toContain('name="destination"')
    expect(h).not.toContain('Browse by destination')
    // No way-back links when nothing is chosen.
    expect(h).not.toContain('Clear filters')
    expect(h).not.toContain('See all destinations')
  })
  it('page 2 and the last page; a page past the end shows the last page', async () => {
    const p2 = await hub({ page: '2' })
    expect(cards(p2)).toBe(12)
    expect(p2).toContain(`Showing 13${DASH}24 of 30 scholarships`)
    expect(p2).toContain('Award 13')
    expect(p2).not.toContain('Award 12<')
    expect(p2).toContain('rel="prev"')
    expect(p2).toContain('rel="next"')
    expect(p2).toMatch(/<a[^>]*href="\/scholarships#results"[^>]*>Previous<\/a>/)
    const p3 = await hub({ page: '3' })
    expect(cards(p3)).toBe(6)
    expect(p3).toContain(`Showing 25${DASH}30 of 30 scholarships`)
    expect(p3).not.toContain('rel="next"')
    expect(await hub({ page: '99' })).toContain(`Showing 25${DASH}30 of 30 scholarships`)
  })
  it('keeps the filters in every pill and page link, and offers "Clear filters"', async () => {
    H.rows = [...ROWS, ...Array.from({ length: 12 }, (_, i) => row(i + 31, { levels: ['phd'] }))]
    const h = await hub({ level: 'phd' })
    expect(h).toContain(`Showing 1${DASH}12 of 16 scholarships`)
    expect(h).toContain('that match your filters')
    expect(h).toContain('href="/scholarships?level=phd&amp;page=2#results"')
    expect(h).toContain('href="/scholarships/destination/europe?level=phd"')
    expect(h).toMatch(/<a[^>]*href="\/scholarships"[^>]*>Clear filters<\/a>/)
  })
  it('an older ?destination= link goes to the destination page for good, with the other filters kept', async () => {
    expect(await throws(() => HubPage({ searchParams: Promise.resolve({ destination: 'japan' }) }))).toBe('PERMANENT_REDIRECT:/scholarships/destination/japan')
    expect(await throws(() => HubPage({ searchParams: Promise.resolve({ destination: 'europe', level: 'phd', page: '2' }) }))).toBe('PERMANENT_REDIRECT:/scholarships/destination/europe?level=phd')
    expect(await throws(() => HubPage({ searchParams: Promise.resolve({ destination: 'mars' }) }))).toBe('none')
  })
  it('one page of results has no pager; EthioTax has the bar and no "from" filter', async () => {
    H.rows = ROWS.slice(0, 7).concat(ROWS.slice(26))
    const h = await hub()
    expect(h).toContain('>11 scholarships<')
    expect(h).not.toContain('Pages of scholarships')
    H.et = true
    const e = await hub()
    expect(e).toContain('All destinations')
    expect(e).not.toContain('Open to students from')
  })
})

describe('a destination /scholarships/destination/<region>', () => {
  it('marks the destination as current, names it in the result line and gives two ways back', async () => {
    const h = await region('new-zealand')
    expect(cards(h)).toBe(3)
    expect(h).toContain('>3 scholarships</span> to study in New Zealand')
    expect(h).toMatch(/<a[^>]*aria-current="page"[^>]*>New Zealand<\/a>/)
    expect(h).not.toMatch(/<a[^>]*aria-current="page"[^>]*>All destinations<\/a>/)
    expect(h).toMatch(/<a[^>]*href="\/scholarships"[^>]*>All destinations<\/a>/)
    expect(h).toMatch(/<a[^>]*href="\/scholarships"[^>]*>See all destinations<\/a>/)
    expect(h).toContain('href="/scholarships/destination/japan"')
    expect(h).not.toContain('Pages of scholarships')
  })
  it('pages its own list and keeps the filters; "Clear filters" stays on the destination', async () => {
    const h = await region('europe', { page: '2' })
    expect(h).toContain(`Showing 13${DASH}24 of 26 scholarships`)
    expect(h).toContain('href="/scholarships/destination/europe?page=3#results"')
    const f = await region('europe', { level: 'phd' })
    expect(f).toContain('>4 scholarships</span> to study in Europe that match your filters')
    expect(f).toMatch(/<a[^>]*href="\/scholarships\/destination\/europe"[^>]*>Clear filters<\/a>/)
    expect(f).toContain('href="/scholarships?level=phd"')
  })
})

describe('the address part made from a title', () => {
  it('keeps every letter of names with letters that carry no accent to strip', () => {
    expect(slugify('Marie Skłodowska-Curie Actions (MSCA) Postdoctoral Fellowships')).toBe('marie-sklodowska-curie-actions-msca-postdoctoral-fellowships')
    expect(slugify('Łódź Øresund Straße Ærø Œuvre Þing Đak')).toBe('lodz-oresund-strasse-aero-oeuvre-thing-dak')
    // unchanged for everything it already handled
    expect(slugify('Heinrich Böll Foundation')).toBe('heinrich-boll-foundation')
    expect(slugify('  Chevening   Scholarships!  ')).toBe('chevening-scholarships')
  })
})

describe('nothing is stored and nothing runs in the browser', () => {
  it('the list component and the helpers use no browser storage and no client script', () => {
    for (const f of ['components/scholarships/ScholarshipsDirectory.tsx', 'components/scholarships/ScholarshipCard.tsx', 'lib/scholarships-public.ts']) {
      const t = readFileSync(f, 'utf8')
      for (const bad of ["'use client'", 'localStorage', 'sessionStorage', 'document.cookie', 'indexedDB', 'useState', 'useEffect']) expect(t.includes(bad), `${f}: ${bad}`).toBe(false)
    }
  })
})
