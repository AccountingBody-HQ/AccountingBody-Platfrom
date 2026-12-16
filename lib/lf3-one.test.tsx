import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

// vitest compiles with the classic JSX transform, which reads a global React.
;(globalThis as { React?: typeof React }).React = React

// LF-3 (D508, D512, D513): the home "Latest from …" section as a news front
// page — wording in both states, London times, real content shapes, and the
// "news" flag (at least one shown item carries the Latest label). Every
// reader is mocked (L705).

vi.mock('@/lib/articles-list', () => ({ getLatestForSite: vi.fn() }))
vi.mock('@/lib/report-error', () => ({ reportServerError: vi.fn() }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: vi.fn() }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...args: unknown[]) => unknown) => fn }))

import { getLatestForSite } from '@/lib/articles-list'
import { getServerSupabase } from '@/lib/supabase-server'
import { resetCacheGuard } from '@/lib/cache-guard'
import { HOME_LATEST_COUNT, getHomeLatestFront, type FeaturedArticle } from '@/lib/featured-articles'
import LatestFront, { frontDate, frontStamp, frontToday } from '@/components/home/LatestFront'

const latest = vi.mocked(getLatestForSite)
const NOW = new Date('2026-12-12T22:30:00Z') // Saturday, London = UTC in December
const item = (i: number, extra: Partial<FeaturedArticle> = {}): FeaturedArticle => ({
  id: 'a' + i, title: 'Story ' + i, slug: 'story-' + i, category: 'financial-accounting', category_title: 'Financial Accounting',
  excerpt: 'Summary ' + i + '.', read_time: 5, published_at: `2026-12-${String(12 - i).padStart(2, '0')}T08:15:00Z`, ...extra,
})
const EIGHT = Array.from({ length: 8 }, (_, i) => item(i))
const html = (items: FeaturedArticle[], news: boolean, isEthioTax = false) =>
  renderToStaticMarkup(<LatestFront items={items} news={news} isEthioTax={isEthioTax} now={NOW} />)
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

describe('dates and times (London)', () => {
  it('today, the long date and the short stamps', () => {
    expect(frontToday(NOW)).toBe('Saturday 12 December 2026')
    expect(frontDate('2026-12-11T09:00:00Z')).toBe('11 December 2026')
    expect(frontDate(undefined)).toBe('')
    expect(frontDate('not a date')).toBe('')
    expect(frontStamp('2026-12-12T08:15:00Z', NOW, true)).toBe('08:15')
    expect(frontStamp('2026-12-11T23:59:00Z', NOW, true)).toBe('Yesterday')
    expect(frontStamp('2026-12-09T10:00:00Z', NOW, true)).toBe('9 Dec')
    expect(frontStamp('2026-12-12T08:15:00Z', NOW, false)).toBe('12 Dec')
    expect(frontStamp(undefined, NOW, true)).toBe('')
  })
  it('summer time: London is an hour ahead of UTC, also across midnight', () => {
    const june = new Date('2026-06-10T12:00:00Z')
    expect(frontStamp('2026-06-10T07:30:00Z', june, true)).toBe('08:30')
    expect(frontStamp('2026-06-09T23:30:00Z', june, true)).toBe('00:30')
    expect(frontToday(new Date('2026-06-09T23:30:00Z'))).toBe('Wednesday 10 June 2026')
  })
  it('"Yesterday" is the London calendar day before, also when the clocks change', () => {
    // Monday 30 March 2026 00:30 London, the night after the clocks went forward
    const spring = new Date('2026-03-29T23:30:00Z')
    expect(frontStamp('2026-03-28T12:00:00Z', spring, true)).toBe('28 Mar')
    expect(frontStamp('2026-03-29T12:00:00Z', spring, true)).toBe('Yesterday')
    // Sunday 25 October 2026 23:30 London, the evening after the clocks went back
    const autumn = new Date('2026-10-25T23:30:00Z')
    expect(frontStamp('2026-10-24T12:00:00Z', autumn, true)).toBe('Yesterday')
    expect(frontStamp('2026-10-23T12:00:00Z', autumn, true)).toBe('23 Oct')
    // Monday 29 March 2027 00:30 London
    expect(frontStamp('2027-03-27T12:00:00Z', new Date('2027-03-28T23:30:00Z'), true)).toBe('27 Mar')
    // month and year ends
    expect(frontStamp('2026-12-31T12:00:00Z', new Date('2027-01-01T00:30:00Z'), true)).toBe('Yesterday')
    expect(frontStamp('2026-02-28T12:00:00Z', new Date('2026-03-01T10:00:00Z'), true)).toBe('Yesterday')
    expect(frontStamp('2028-02-29T12:00:00Z', new Date('2028-03-01T10:00:00Z'), true)).toBe('Yesterday')
  })
})

describe('the section', () => {
  it('news state: the approved wording, the lead, four numbered and three more, in order', () => {
    const h = html(EIGHT.map((a, i) => ({ ...a, published_at: i < 2 ? '2026-12-12T08:15:00Z' : a.published_at })), true)
    const t = text(h)
    expect(t).toContain('News · Updates · Insight')
    expect(t).toContain('Latest from Accounting Body')
    expect(t).toContain('Saturday 12 December 2026')
    expect(t).toContain('Most recent')
    expect(t).toContain('Every story, every subject — free to read')
    expect((t.match(/All news and updates/g) || []).length).toBe(2)
    expect(t).not.toMatch(/New study notes|Newest notes|All study notes|Daily Digest|View all|Browse all/)
    expect(t).toContain('12 December 2026 · 5 min read')
    expect(t).toContain(' 08:15 ')
    const order = EIGHT.map(a => h.indexOf('>' + a.title + '<'))
    expect(order.every(n => n > 0)).toBe(true)
    expect([...order].sort((x, y) => x - y)).toStrictEqual(order)
    expect(h).toContain('id="home-articles-ab-heading"')
    expect(h).toContain('href="/study/financial-accounting/story-0"')
    expect((h.match(/<h3/g) || []).length).toBe(2)
    expect((h.match(/<h4/g) || []).length).toBe(7)
  })
  it('honest state: says study notes and shows dates only, never times', () => {
    const t = text(html(EIGHT.map(a => ({ ...a, published_at: '2026-12-12T08:15:00Z' })), false))
    expect(t).toContain('New study notes')
    expect(t).toContain('Newest notes')
    expect(t).toContain('Every note, every subject — free to read')
    expect((t.match(/All study notes/g) || []).length).toBe(2)
    expect(t).not.toMatch(/News · Updates|Most recent|All news and updates|08:15|Yesterday/)
    expect(t).toContain(' 12 Dec ')
  })
  it('EthioTax: its own name, heading id and green', () => {
    const h = html(EIGHT, true, true)
    expect(text(h)).toContain('Latest from EthioTax')
    expect(h).toContain('id="home-articles-et-heading"')
    expect(h).toContain('text-[#1A4731]')
    expect(h).not.toContain('text-navy-950')
  })
  it('real shapes: a long title gets the smaller size; missing summary, subject and read time leave no gaps', () => {
    const long = 'Blockchain in Accounting: Distributed Ledgers, Financial Reporting, and Audit Implications'
    const h = html([item(0, { title: long, read_time: undefined, excerpt: undefined, category_title: undefined }), ...EIGHT.slice(1)], false)
    expect(h).toContain('max-w-[24ch]')
    expect(text(h)).toContain(' 12 December 2026 ')
    expect(text(h)).not.toMatch(/min read · |· undefined|undefined|null/)
    const short = html(EIGHT, false)
    expect(short).toContain('max-w-[19ch]')
  })
  it('fewer items: no empty blocks; none at all: no section', () => {
    expect(html([], true)).toBe('')
    const one = html([item(0)], true)
    expect(text(one)).not.toContain('Most recent')
    expect((one.match(/<h4/g) || []).length).toBe(0)
    const five = html(EIGHT.slice(0, 5), true)
    expect((five.match(/<h4/g) || []).length).toBe(4)
    expect(five).not.toContain('sm:grid-cols-3')
  })
  it('gold only as text on the light page: no gold-500 text or fill (a hover fill on the button only, D520)', () => {
    const h = html(EIGHT, true)
    expect(h).not.toMatch(/text-gold-500|(?<!hover:)bg-gold-/)
    expect(h).not.toMatch(/<article/)
  })
})

describe('getHomeLatestFront', () => {
  let rows: FeaturedArticle[] = []
  beforeEach(() => {
    latest.mockReset()
    resetCacheGuard()
    const builder: Record<string, unknown> = {}
    for (const k of ['select', 'eq', 'contains', 'order']) builder[k] = () => builder
    builder.limit = async (n: number) => ({ data: rows.slice(0, n), error: null, status: 200 })
    vi.mocked(getServerSupabase).mockImplementation((() => ({ from: () => builder })) as unknown as typeof getServerSupabase)
  })
  it('eight items; news only when a labelled item is shown', async () => {
    expect(HOME_LATEST_COUNT).toBe(8)
    rows = Array.from({ length: 12 }, (_, i) => item(i))
    latest.mockResolvedValue([])
    const plain = await getHomeLatestFront('ab')
    expect(plain.items.map(a => a.id)).toStrictEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'])
    expect(plain.news).toBe(false)
    latest.mockResolvedValue([{ ...item(20) }] as never)
    const withNews = await getHomeLatestFront('et')
    expect(withNews.items[0].id).toBe('a20')
    expect(withNews.items).toHaveLength(8)
    expect(withNews.news).toBe(true)
  })
  it('a failed labelled read: the newest notes in the honest state', async () => {
    rows = Array.from({ length: 3 }, (_, i) => item(i))
    latest.mockRejectedValue(new Error('x'))
    const r = await getHomeLatestFront('ab')
    expect(r.items).toHaveLength(3)
    expect(r.news).toBe(false)
  })
})

describe('the home page uses the section for both sites', () => {
  it('app/page.tsx renders LatestFront twice and the old cards are gone', () => {
    const src = readFileSync('app/page.tsx', 'utf8')
    expect((src.match(/<LatestFront /g) || []).length).toBe(2)
    expect(src).not.toMatch(/function ArticleCard|Daily Digest|Browse all insights|Browse all articles/)
  })
})
