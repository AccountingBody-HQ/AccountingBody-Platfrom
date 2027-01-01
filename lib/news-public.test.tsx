// The News pages (release D1b): their one reader, the pages, and every way in. The database is one table of rows.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import React, { type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const D = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], fail: false, asked: [] as unknown[], reports: [] as unknown[], et: false }))
vi.mock('react', async o => ({ ...(await o<typeof import('react')>()), cache: (f: unknown) => f }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: () => unknown) => fn }))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_k: string[], fn: unknown) => fn }))
vi.mock('@/lib/read-retry', () => ({ withOneRetry: (fn: () => unknown) => fn() }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { D.reports.push(a) } }))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: D.et }) }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT FOUND') } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (t: string) => { let rows = D.rows; const answer = () => (D.fail ? { data: null, error: { code: '57014' } } : { data: rows, error: null }); const q = { select: (c: string) => { D.asked.push([t, c]); return q }, in: (f: string, v: unknown[]) => { D.asked.push([f, v]); rows = rows.filter(r => v.includes(r[f])); return q }, eq: (f: string, v: unknown) => { rows = rows.filter(r => r[f] === v); return q }, contains: (f: string, v: unknown[]) => { rows = rows.filter(r => v.every(x => (r[f] as unknown[]).includes(x))); return q }, order: () => q, limit: () => q, maybeSingle: async () => { const a = answer(); return { ...a, data: a.data?.[0] ?? null } }, then: (done: (r: unknown) => unknown) => Promise.resolve(answer()).then(done) }; return q } }) }))
import NewsPage from '@/app/news/page'
import CorrectionsPage from '@/app/news/corrections/page'
import ItemPage, { generateMetadata } from '@/app/news/[slug]/page'
import { NEWS_COLUMNS, NEWS_LIST_COLUMNS, londonDay, newsFromRow, newsShown, readNews, readNewsItem } from './news-public'
import { NEWS_WORDING as W } from './news-wording'

vi.stubGlobal('React', React)
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const row = (slug: string, more: Record<string, unknown> = {}) => ({
  slug, kind: 'brief', status: 'published', title: `Title of ${slug}`, summary: `Summary of ${slug}.`, happened_on: '2026-12-03', show_on_sites: ['ab'], corrections: [], interest: 'none', published_at: '2026-12-04T23:30:00Z',
  sections: [{ id: 'sources-used', blocks: [{ type: 'paragraph', text: '[s1] What it gave.' }] }, { id: 'our-reading', blocks: [{ type: 'paragraph', text: 'Our reading is that it matters [s1].' }] }, { id: 'what-happened', blocks: [{ type: 'paragraph', text: 'Stock & cash fell on 3 December 2026 [s1][s9].' }, { type: 'paragraph', text: 'With <b>a tag</b>.' }, { type: 'nonsense' }] }],
  sources: [{ mark: 's1', title: 'The announcement', publisher: 'Harrow Lane Stores plc', address: 'https://example.org/a', readOn: '2026-12-04', kind: 'official' }, { mark: 's2', title: 'A report', publisher: 'The Daily Ledger', address: 'javascript:alert(1)', readOn: '2026-12-04', kind: 'press' }],
  ...more,
})
const html = async (page: Promise<ReactElement>) => renderToStaticMarkup(await page)
const item = (slug: string) => html(ItemPage({ params: Promise.resolve({ slug }) }))
beforeEach(() => { D.rows = [row('one'), row('two', { kind: 'analysis', published_at: '2026-12-02T10:00:00Z' })]; D.fail = false; D.asked = []; D.reports = []; D.et = false; vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('what leaves the server', () => {
  it('only the columns a visitor may see, of published and withdrawn items: never the brief, the passages, the check or who signed', async () => {
    await readNewsItem('ab', 'one')
    expect(D.asked).toEqual([['news_items', NEWS_LIST_COLUMNS], ['status', ['published', 'withdrawn']], ['news_items', NEWS_COLUMNS], ['status', ['published', 'withdrawn']]])
    // The list, which every visit of the hub reads, carries no text and no source; what every page of the site asks is one address.
    for (const heavy of ['sections', 'sources', 'interest']) expect([heavy, NEWS_LIST_COLUMNS.includes(heavy)]).toEqual([heavy, false])
    D.asked = []; expect(await newsShown('ab')).toBe(true); expect(D.asked).toEqual([['news_items', 'slug']])
    D.asked = []; expect(await readNewsItem('ab', 'nowhere')).toEqual({ item: null, ok: true }); expect(D.asked).toHaveLength(2)
    for (const secret of ['brief', 'facts_check', 'signed', 'checked', 'model', 'prompt', 'quality', 'mark', 'subject', 'id,', '*']) expect([secret, NEWS_COLUMNS.includes(secret)]).toEqual([secret, false])
  })
  it('a row becomes an item: its sections in their own order, checked blocks only, and no source mark (OW1)', () => {
    const n = newsFromRow(row('one'))!
    expect(n.html.indexOf('What happened')).toBeLessThan(n.html.indexOf('Our reading')); expect(n.html).not.toContain('What it gave')
    expect(n.html).toContain('Stock &amp; '); expect(n.html).not.toContain('a tag'); expect(n.html).toContain('Our reading is that it matters.'); for (const x of ['#source-', '[s', 'lesson-mark', 's9']) expect([x, n.html.includes(x)]).toEqual([x, false])
    expect([n.publishedOn, londonDay('2026-07-01T23:30:00Z'), londonDay('nonsense')]).toEqual(['2026-12-04', '2026-07-02', ''])
    expect([n.interest, newsFromRow(row('x', { interest: 'We hold shares in it.' }))!.interest, newsFromRow(row('x', { interest: 'None.' }))!.interest]).toEqual(['', 'We hold shares in it.', ''])
  })
  it('a draft, a row without its text or its day, and an unknown kind are no item', () => {
    for (const bad of [{ status: 'draft' }, { sections: [] }, { published_at: null }, { kind: 'opinion' }, { title: '' }]) expect([bad, newsFromRow(row('x', bad))]).toEqual([bad, null])
  })
  it('a withdrawn item keeps its title and its reasons, never its text or its sources', () => {
    const n = newsFromRow(row('x', { status: 'withdrawn', corrections: [{ on: '2026-12-06', text: 'The source was withdrawn.' }] }))!
    expect([n.withdrawn, n.title, n.html, n.summary, n.sources, n.corrections]).toEqual([true, 'Title of x', '', '', [], [{ on: '2026-12-06', text: 'The source was withdrawn.' }]])
  })
  it('a failed read is told and reported with a fixed name', async () => {
    D.fail = true
    expect(await readNews('ab')).toEqual({ list: [], ok: false }); expect(await newsShown('ab')).toBe(false); expect((D.reports[0] as unknown[])[0]).toBe('news read failed')
  })
})

describe('the section exists only with an item to read', () => {
  it('nothing ever published: not found; only withdrawn items: a page that says so, and nothing but those items leads there', async () => {
    D.rows = []; await expect(NewsPage()).rejects.toThrow('NOT FOUND'); await expect(CorrectionsPage()).rejects.toThrow('NOT FOUND'); expect(await newsShown('ab')).toBe(false)
    D.rows = [row('gone', { status: 'withdrawn' })]; const h = await html(NewsPage()); expect(h).toContain(W.none); expect(h).not.toContain('Title of gone'); expect(await newsShown('ab')).toBe(false)
  })
  it('EthioTax has no News; an item of the other site is not shown', async () => {
    D.et = true; await expect(NewsPage()).rejects.toThrow('NOT FOUND'); await expect(item('one')).rejects.toThrow('NOT FOUND'); expect(await generateMetadata({ params: Promise.resolve({ slug: 'one' }) })).toEqual({})
    D.et = false; D.rows = [row('et', { show_on_sites: ['et'] })]; await expect(item('et')).rejects.toThrow('NOT FOUND')
  })
  it('a failed read is an error page, never "not found"', async () => {
    D.fail = true; for (const page of [NewsPage(), CorrectionsPage(), item('one')]) await expect(page).rejects.toThrow('the news read failed')
  })
  it('an item that stands in the list and cannot be shown is an error page too, and is reported', async () => {
    D.rows = [row('one', { sections: [] })]; await expect(item('one')).rejects.toThrow('the news read failed'); expect((D.reports[0] as unknown[])[0]).toBe('news read failed')
  })
  it('the footer and the sitemap open with the first item only', () => {
    expect(read('components/layout/Footer.tsx')).toContain("...(newsShown ? [{ label: 'News and analysis', href: '/news' }] : []),")
    expect(read('app/layout.tsx')).toContain('newsShown={news && !isEthioTax}')
    expect(read('app/sitemaps/pages.xml/route.ts')).toContain('...(news.length === 0 ? [] : [NEWS_HUB, NEWS_CORRECTIONS])')
  })
})

describe('the pages', () => {
  it('the list: each item with its kind, its day, its title and its summary', async () => {
    const h = await html(NewsPage())
    for (const t of ['Title of one', 'Summary of two.', 'In brief', 'Analysis', '<h2 class="font-display text-xl', '4 December 2026', 'href="/news/one"', 'href="/news/corrections"', W.closing]) expect(h).toContain(t)
  })
  it('OW1: an item: its text as our own, the fixed closing lines, and no source mark, list of sources or address of a source', async () => {
    const h = await item('one')
    for (const t of ['Title of one', 'Our reading is that it matters.', W.closing, W.signed, W.wrong, '"@type":"NewsArticle"', '"datePublished":"2026-12-04T23:30:00Z"']) expect([t, h.includes(t)]).toEqual([t, true])
    for (const t of ['javascript:', 'id="source-', '[s1]', 'lesson-mark', 'Harrow Lane Stores plc, read', 'The Daily Ledger', 'example.org', 'What it gave', 'Our interest in this story']) expect([t, h.includes(t)]).toEqual([t, false])
  })
  it('the sixty newest stand as cards, the older ones as links; under "More news" the titles are one level lower', async () => {
    D.rows = Array.from({ length: 62 }, (_, i) => row(`n${i}`)); const h = await html(NewsPage()); expect(h).toContain(W.older); expect(h).toContain('href="/news/n61"'); expect(h).not.toContain('Summary of n61.'); expect(h).toContain('Summary of n59.')
    const one = await item('n0'); expect(one).toContain('<h3 class="font-display text-xl'); expect(one).not.toContain('<h2 class="font-display text-xl')
  })
  it('an interest that is held is said; a correction stands above the text and in the list of corrections', async () => {
    D.rows = [row('one', { interest: 'We hold shares in the company.', corrections: [{ on: '2026-12-05', text: 'The first text gave the wrong year.' }] }), row('two')]
    const h = await item('one'); expect(h).toContain('Our interest in this story: We hold shares in the company.'); expect(h.indexOf('The first text gave the wrong year.')).toBeLessThan(h.indexOf('What happened')); expect(h).toContain('Corrected 5 December 2026')
    const c = await html(CorrectionsPage()); expect(c).toContain('The first text gave the wrong year.'); expect(c).not.toContain('Title of two')
    D.rows = [row('two')]; expect(await html(CorrectionsPage())).toContain(W.correctionsNone)
  })
  it('a withdrawn item says so with its reason, shows no text and stays out of search engines', async () => {
    D.rows = [row('one', { status: 'withdrawn', corrections: [{ on: '2026-12-06', text: 'The year was wrong.' }, { on: '2026-12-06', text: 'The source was withdrawn.' }] }), row('two')]
    const h = await item('one'); expect(h).toContain(W.withdrawnHelp); expect(h.indexOf('The source was withdrawn.')).toBeLessThan(h.indexOf('The year was wrong.')); expect(h.slice(h.indexOf('id="corrections"'))).toContain('The year was wrong.')
    const c = await html(CorrectionsPage()); expect(c.indexOf('The source was withdrawn.')).toBeLessThan(c.indexOf('The year was wrong.')); expect(c).toContain('<h2'); expect(h).toContain('The source was withdrawn.'); expect(h).not.toContain('Our reading'); expect(h).not.toContain('NewsArticle')
    expect((await generateMetadata({ params: Promise.resolve({ slug: 'one' }) })).robots).toEqual({ index: false, follow: true }); await expect(item('nowhere')).rejects.toThrow('NOT FOUND')
  })
  it('says nothing the legal rules forbid, names no person as its author and never how it was written', () => {
    const all = JSON.stringify(W) + W.published('x') + W.corrected('x') + W.interest('x')
    expect(all).not.toMatch(/\bAI\b|artificial|expert|guarantee|accredit|independent|unbiased|exclusive|best/i); expect(W.closing).toBe('Education and analysis, not investment, tax or legal advice.')
    for (const f of ['lib/news-public.ts', 'components/news/News.tsx', 'app/news/page.tsx', 'app/news/[slug]/page.tsx']) expect([f, /localStorage|sessionStorage|document\.cookie|'use client'/.test(read(f))]).toEqual([f, false])
  })
})
