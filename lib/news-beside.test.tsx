// News in the site search and on the home page (release D1D). Every company is invented; nothing is asked of a database.
import { readFileSync } from 'node:fs'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
;(globalThis as { React?: typeof React }).React = React
const N = vi.hoisted(() => ({ list: [] as unknown[], ok: true, wait: false }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: vi.fn() }))
vi.mock('@/lib/news-public', async o => ({ ...(await o<typeof import('@/lib/news-public')>()), readNews: async () => (N.wait ? new Promise(() => {}) : { list: N.list, ok: N.ok }) }))
import LatestFront from '@/components/home/LatestFront'
import type { FeaturedArticle } from '@/lib/featured-articles'
import { NEWS_FOUND_MOST, NEWS_WAIT_MS, findNews, newsInTime, withNews } from './news-beside'
import type { NewsEntry } from './news-public'

const NOW = new Date('2026-12-12T22:30:00Z')
const news = (n: number, more: Partial<NewsEntry> = {}): NewsEntry => ({ slug: `item-${n}`, kind: 'brief', withdrawn: false, title: `Stores group corrects its stock ${n}`, summary: 'Goods on the road were counted twice.', happenedOn: '2026-12-03', publishedOn: '2026-12-10', publishedAt: `2026-12-${String(11 - n).padStart(2, '0')}T10:00:00Z`, corrections: [], sites: ['ab'], ...more })
const note = (n: number, day = '2026-11-01'): FeaturedArticle => ({ id: `a${n}`, title: `Note ${n}`, slug: `note-${n}`, category: 'financial-accounting', published_at: `${day}T08:00:00Z` })
const EIGHT = Array.from({ length: 8 }, (_, i) => note(i)), FRONT = { items: EIGHT, news: false, labelled: 0 }
beforeEach(() => { N.list = []; N.ok = true; N.wait = false; vi.useRealTimers() })

describe('news in the site search', () => {
  it('finds the published items that hold every word, in the title or the summary; never a withdrawn one', async () => {
    N.list = [news(1), news(2, { withdrawn: true }), news(3, { title: 'New rule for payroll', summary: 'It applies from April.' })]
    expect((await findNews(['stock', 'twice'])).map(n => n.slug)).toEqual(['item-1']); expect((await findNews(['payroll', 'april'])).map(n => n.slug)).toEqual(['item-3']); expect(await findNews(['stock', 'april'])).toEqual([])
    N.list = Array.from({ length: 30 }, (_, i) => news(1, { slug: `s${i}` })); expect(await findNews(['stock'])).toHaveLength(NEWS_FOUND_MOST)
  })
  it('finds nothing, and says so in time, when the list does not come or could not be read', async () => {
    N.ok = false; expect(await findNews(['stock'])).toEqual([])
    vi.useFakeTimers(); N.wait = true; const found = findNews(['stock']), home = newsInTime(); await vi.advanceTimersByTimeAsync(NEWS_WAIT_MS); expect([await found, await home]).toEqual([[], []])
  })
  it('the search asks for it on Accounting Body only, and the page gives it its address, its name and a pill of its own', () => {
    const route = readFileSync('app/api/search/route.ts', 'utf8'), page = readFileSync('app/search/SearchClient.tsx', 'utf8')
    expect(route).toContain('isEthioTax ? [] : findNews(words)'); expect(route).toContain('...lessons, ...news, ...pqs]')
    expect(page).toContain("case 'news':           return `/news/${r.slug}`"); expect(page).toContain("FILTERS.filter(f => f.id !== 'news' || countFor('news') > 0)"); expect(page).toContain("(now === 'news' && !hasNews) ? 'all' : now")
  })
})

describe('news on the home page', () => {
  it('while nothing is published, or only old or withdrawn items, the section stands as it was', () => {
    for (const list of [[], [news(1, { withdrawn: true })], [news(1, { publishedAt: '2026-11-12T10:00:00Z' })]]) expect(withNews(FRONT, list, NOW)).toEqual({ ...FRONT, newsPages: false })
  })
  it('the news of the last days leads, at most four, among the labelled items by its day; the number of places stays', () => {
    const list = [1, 2, 3, 4, 5].map(n => news(n)), f = withNews(FRONT, list, NOW)
    expect(f.items.map(a => a.id)).toEqual(['news-item-1', 'news-item-2', 'news-item-3', 'news-item-4', 'a0', 'a1', 'a2', 'a3']); expect([f.news, f.newsPages, f.labelled]).toEqual([true, true, 4])
    const mixed = withNews({ items: [note(9, '2026-12-12'), ...EIGHT.slice(0, 7)], news: true, labelled: 1 }, list.slice(0, 1), NOW); expect(mixed.items.slice(0, 3).map(a => a.id)).toEqual(['a9', 'news-item-1', 'a0']); expect(mixed.items).toHaveLength(8)
    expect(withNews({ items: [], news: false, labelled: 0 }, list.slice(0, 2), NOW).items).toHaveLength(2)
  })
  it('each item leads to its own address and says what it is; the links under it lead to the News pages', () => {
    const f = withNews(FRONT, [news(1), news(2, { kind: 'analysis' })], NOW), html = renderToStaticMarkup(<LatestFront {...f} isEthioTax={false} now={NOW} />)
    expect(html).toContain('href="/news/item-1"'); expect(html).toContain('href="/news/item-2"'); expect(html).toContain('>Analysis<'); expect(html).toContain('All news and analysis'); expect(html.split('href="/news"')).toHaveLength(2); expect(html.split('href="/articles"')).toHaveLength(2); expect(html).toContain('All study notes'); expect(html).toContain('/study/financial-accounting/note-0')
    const before = renderToStaticMarkup(<LatestFront {...withNews(FRONT, [], NOW)} isEthioTax={false} now={NOW} />); expect(before).toContain('New study notes'); expect(before.split('href="/articles"')).toHaveLength(3); expect(before).not.toContain('/news')
  })
  it('the home page asks for it on Accounting Body only', () => { expect(readFileSync('app/page.tsx', 'utf8')).toContain("isEthioTax ? { ...articlesFront, newsPages: false } : withNews(articlesFront, await newsInTime(), now)") })
})
