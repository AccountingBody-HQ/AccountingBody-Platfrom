import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

// vitest compiles the page with the classic JSX transform, which reads a
// global React; Next's own build does not need this.
;(globalThis as { React?: typeof React }).React = React

// LF-1 (D499, D501): the Articles page shows the items labelled "Latest"
// first (page 1 only), and the home page's "Latest from ..." section puts
// them before the newest notes. Every reader is mocked (L705).

const NOT_FOUND = vi.hoisted(() => new Error('NEXT_NOT_FOUND'))
const H = vi.hoisted(() => ({ map: new Headers() }))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => { throw NOT_FOUND }),
  useRouter: () => ({ push: () => {} }),
}))
vi.mock('next/headers', () => ({ headers: async () => H.map }))
vi.mock('@/lib/articles-list', () => ({ getPublishedArticlesForSite: vi.fn(), getLatestForSite: vi.fn() }))
vi.mock('@/lib/report-error', () => ({ reportServerError: vi.fn() }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: vi.fn() }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn,
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}))

import { getLatestForSite, getPublishedArticlesForSite } from '@/lib/articles-list'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { resetCacheGuard } from '@/lib/cache-guard'
import { getHomeLatestForSite } from '@/lib/featured-articles'
import ArticlesPage from '@/app/articles/page'

const list = vi.mocked(getPublishedArticlesForSite)
const latest = vi.mocked(getLatestForSite)
const report = vi.mocked(reportServerError)
const note = { id: 'a1', title: 'Accruals', slug: 'accruals', category: 'financial-accounting', published_at: '2026-03-04T10:00:00Z' }
const NEWS = [
  { id: 'L1', title: 'Budget day: what changes for small firms', slug: 'budget-day-small-firms', excerpt: 'The main points.', published_at: '2026-12-11T09:00:00Z' },
  { id: 'L2', title: 'New lease rules', slug: 'new-lease-rules', category: 'financial-reporting', category_title: 'Financial Reporting', published_at: '2026-12-09T09:00:00Z' },
]
const props = (page?: string) => ({ searchParams: Promise.resolve(page === undefined ? {} : { page }) })
const html = async (page?: string) => renderToStaticMarkup(await ArticlesPage(props(page)))

beforeEach(() => {
  H.map = new Headers()
  list.mockReset()
  latest.mockReset()
  report.mockReset()
  resetCacheGuard()
  list.mockImplementation(async () => ({ articles: [note], total: 2017, totalPages: 41 }))
})

describe('/articles with items labelled Latest', () => {
  it('page 1 shows them first, with their full date and subject, then every study note', async () => {
    latest.mockResolvedValue(NEWS)
    const out = await html()
    expect(latest.mock.calls).toEqual([['ab']])
    expect(out).toContain('News, updates and insights on business, accounting and finance, then every study note, newest first.')
    expect(out).toContain('>Latest news and updates</h2>')
    expect(out).toContain('>11 December 2026</p>')
    expect(out).toContain('href="/articles/budget-day-small-firms"')
    expect(out).toContain('>The main points.</p>')
    expect(out).toContain('href="/study/financial-reporting/new-lease-rules"')
    expect(out).toContain('>Also in Study notes · Financial Reporting</p>')
    expect(out.split('Also in Study notes').length - 1).toBe(1)
    expect(out).toContain('>All study notes, newest first</h2>')
    expect(out.indexOf('Latest news and updates')).toBeLessThan(out.indexOf('All study notes, newest first'))
    expect(out.indexOf('All study notes, newest first')).toBeLessThan(out.indexOf('>2,017 study notes · Page 1 of 41</p>'))
    expect(out).toContain('>Financial Accounting · Mar 2026</p>')
  })

  it('the EthioTax view reads the EthioTax items', async () => {
    H.map = new Headers({ 'x-et-platform': 'ethiotax' })
    latest.mockResolvedValue(NEWS)
    const out = await html()
    expect(latest.mock.calls).toEqual([['et']])
    expect(out).toContain('Latest from EthioTax')
    expect(out).toContain('>Latest news and updates</h2>')
  })

  it('nothing labelled: no block, no list heading, the day-one intro', async () => {
    latest.mockResolvedValue([])
    const out = await html()
    expect(out).not.toContain('Latest news and updates')
    expect(out).not.toContain('All study notes, newest first')
    expect(out).toContain('Every Accounting Body study note in one list, newest first. To browse by qualification or subject, go to Study notes.')
  })

  it('later pages do not read or show them', async () => {
    latest.mockResolvedValue(NEWS)
    const out = await html('2')
    expect(latest).not.toHaveBeenCalled()
    expect(out).not.toContain('Latest news and updates')
  })

  it('a failed read is reported once with its own label and the list still shows', async () => {
    const failed = new Error('getLatestForSite: articles query failed (status 500)')
    latest.mockRejectedValue(failed)
    const out = await html()
    expect(report).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledWith('articles page latest read failed', failed, { area: 'public' })
    expect(out).not.toContain('Latest news and updates')
    expect(out).toContain('>2,017 study notes · Page 1 of 41</p>')
  })
})

// The newest-notes read of lib/featured-articles.ts, answered by a fake client.
function newestAre(rows: unknown[] | 'fail') {
  const builder: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'contains', 'order', 'limit']) builder[m] = () => builder
  const result = rows === 'fail'
    ? { data: null, error: { code: 'XX000', message: 'x' }, status: 500 }
    : { data: rows, error: null, status: 200 }
  builder.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
  vi.mocked(getServerSupabase).mockImplementation((() => ({ from: () => builder })) as unknown as typeof getServerSupabase)
}
const NEWEST = ['n1', 'n2', 'n3', 'n4'].map(id => ({ id, title: id, slug: id }))
const ids = (rows: { id: string }[]) => rows.map(r => r.id)

describe('home "Latest from ..." (getHomeLatestForSite)', () => {
  it('labelled items first, topped up with the newest notes (eight places, LF-3)', async () => {
    newestAre(NEWEST)
    latest.mockResolvedValue(NEWS)
    expect(ids(await getHomeLatestForSite('ab'))).toStrictEqual(['L1', 'L2', 'n1', 'n2', 'n3', 'n4'])
    expect(latest.mock.calls).toEqual([['ab']])
    expect(report).not.toHaveBeenCalled()
  })

  it('nothing labelled: the four newest notes, as before', async () => {
    newestAre(NEWEST)
    latest.mockResolvedValue([])
    expect(ids(await getHomeLatestForSite('et'))).toStrictEqual(['n1', 'n2', 'n3', 'n4'])
    expect(latest.mock.calls).toEqual([['et']])
  })

  it('a failed labelled read is reported with its own label; the newest notes still show', async () => {
    newestAre(NEWEST)
    const failed = new Error('getLatestForSite: articles query failed (status 500)')
    latest.mockRejectedValue(failed)
    expect(ids(await getHomeLatestForSite('ab'))).toStrictEqual(['n1', 'n2', 'n3', 'n4'])
    expect(report).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledWith('home latest articles read failed', failed, { area: 'public' })
  })

  it('a failed newest read still shows the labelled items; each failure has its own label', async () => {
    newestAre('fail')
    latest.mockResolvedValue(NEWS)
    expect(ids(await getHomeLatestForSite('ab'))).toStrictEqual(['L1', 'L2'])
    expect(report.mock.calls.map(c => c[0])).toStrictEqual(['home featured articles read failed'])
  })
})
