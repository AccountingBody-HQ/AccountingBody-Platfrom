// SC-3 (D678–D681, D686, D691, D709): the public scholarships pages and their
// entry points. The reader (published only; a failed read is never cached and
// never a 404), the brand selection, "study in" / "open to students from"
// (an award for studying in a country is never shown as open to that
// country's own students), "closed" on London dates, the three pages on both
// brands (404, forwards, canonical), the country-page section, the entry
// points gated on listings, the sitemaps, the search-engine notice, migration
// 0052, and no device storage. No network, no database.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import * as React from 'react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

;(globalThis as { React?: typeof React }).React = React

const H = vi.hoisted(() => ({
  et: false,
  rows: [] as Record<string, unknown>[],
  fail: false,
  calls: [] as unknown[][],
  revalidated: [] as string[],
}))
vi.mock('next/headers', () => ({ headers: async () => new Headers(H.et ? { 'x-et-platform': 'ethiotax' } : {}) }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`) },
  permanentRedirect: (to: string) => { throw new Error(`PERMANENT_REDIRECT:${to}`) },
}))
vi.mock('next/cache', () => ({
  unstable_cache: (f: () => unknown) => f,
  revalidateTag: (t: string) => { H.revalidated.push(t) },
}))
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: (f: unknown) => f }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/brand-server', () => ({ getRequestBrand: async () => ({ isEthioTax: H.et, name: H.et ? 'EthioTax' : 'Accounting Body' }) }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: (ctx: string) => ({
    from: (t: string) => {
      H.calls.push(['from', ctx, t])
      const q: Record<string, unknown> = {}
      Object.assign(q, {
        select: (c: string) => { H.calls.push(['select', c.split(', ').length]); return q },
        eq: (c: string, v: string) => { H.calls.push(['eq', c, v]); return q },
        limit: (n: number) => { H.calls.push(['limit', n]); return q },
        then: (res: (v: unknown) => void) => res(H.fail ? { data: null, error: { code: 'x' }, status: 500 } : { data: H.rows, error: null, status: 200 }),
      })
      return q
    },
  }),
}))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_k: unknown, f: unknown) => f }))
vi.mock('@/lib/read-retry', () => ({ withOneRetry: (f: () => unknown) => f() }))
vi.mock('@/lib/study-subjects', async (orig) => ({
  ...(await orig<typeof import('@/lib/study-subjects')>()),
  getShownExamBodies: async () => (await import('@/lib/qualification-links')).BUILT_IN_EXAM_BODIES,
}))
vi.mock('@/app/api/jobs/direct/load', async (orig) => ({
  ...(await orig<typeof import('@/app/api/jobs/direct/load')>()),
  loadFirstListingsPage: async () => ({ jobs: [], total: 0 }),
}))

import {
  ETHIOPIA, SCHOLARSHIPS_CACHE_TAG, applyHubFilters, byRegion, datesLine, forBrand, isClosed, londonToday, longDate, openTo,
  parseHubFilters, readPublishedScholarships, refreshScholarshipsCache, scholarshipIndexNowUrls, scholarshipMenuLinks, scholarshipsShown,
  sortForVisitors, studyIn,
} from '@/lib/scholarships-public'
import { scholarshipFromRow, type Scholarship } from '@/lib/scholarships-rules'
import HubPage, { generateMetadata as hubMeta } from '@/app/scholarships/page'
import ListingPage, { generateMetadata as listingMeta } from '@/app/scholarships/[slug]/page'
import RegionPage, { generateMetadata as regionMeta } from '@/app/scholarships/destination/[region]/page'
import CountryPage from '@/app/countries/[slug]/page'

const read = (f: string) => readFileSync(f, 'utf8')
const BASE = {
  id: 'x', kind: 'scholarship', status: 'published', levels: ['master'], fields: ['any'], funding: 'full',
  summary: 'A funded master\'s place.', benefits: 'Fees and a living allowance.', eligibility: 'A first degree.', how_to_apply: 'Apply online.',
  destination_region: 'europe', destination_countries: ['GB'], eligible_all: false, eligible_countries: [] as string[], eligibility_note: '',
  opens_on: null, deadline: null, deadline_note: 'Applications usually open in August.', recurring: true, usual_open_month: 8,
  official_url: 'https://example.org/award/', apply_url: 'https://example.org/apply/',
  sources: [{ label: 'The award', url: 'https://example.org/award/', read_on: '2026-12-20' }],
  last_checked_at: '2026-12-20T00:00:00+00:00', link_ok: null, updated_at: '2026-12-20T00:00:00Z', published_at: '2026-12-21T09:00:00Z',
}
const row = (slug: string, o: Record<string, unknown> = {}) => ({ ...BASE, id: slug, slug, title: slug.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' '), provider: `Provider of ${slug}`, ...o })
// Shapes taken from the real first batch (0051): a UK award open to a listed set incl. Ethiopia; Gates (open to all, in the UK);
// the Chinese Government Scholarship (open to all, in China); an award with no published list (never on EthioTax).
const CHEVENING = row('chevening-scholarships', { eligible_countries: ['ET', 'NG', 'IN'] })
const GATES = row('gates-cambridge-scholarship', { eligible_all: true, funding: 'full', levels: ['master', 'phd'], usual_open_month: 9 })
const CSC = row('chinese-government-scholarship', { eligible_all: true, destination_region: 'china', destination_countries: ['CN'] })
const MEXT = row('mext-scholarship', { destination_region: 'japan', destination_countries: ['JP'], eligibility_note: 'Countries with a Japanese embassy.' })
const HUNGARY = row('stipendium-hungaricum', { destination_countries: ['HU'], deadline: '2027-01-15', funding: 'partial', eligibility_note: 'Partner countries.' })
const DRAFT = row('a-draft', { status: 'draft' })
const S = (r: Record<string, unknown>) => scholarshipFromRow(r) as Scholarship

beforeEach(() => {
  H.et = false
  H.rows = [CHEVENING, GATES, CSC, MEXT, HUNGARY]
  H.fail = false
  H.calls = []
  H.revalidated = []
})

const html = async (el: Promise<unknown>) => renderToStaticMarkup(await el as ReactElement)
const throws = async (p: () => Promise<unknown>) => { try { await p(); return 'none' } catch (e) { return (e as Error).message } }

describe('the reader', () => {
  it('reads published listings only, through the public server client, with the cache tag', async () => {
    H.rows = [...H.rows, DRAFT]
    const r = await readPublishedScholarships()
    expect(r.ok).toBe(true)
    expect(r.list.map(s => s.slug)).not.toContain('a-draft')
    expect(r.list).toHaveLength(5)
    expect(H.calls).toContainEqual(['from', 'publicRead', 'scholarships'])
    expect(H.calls).toContainEqual(['eq', 'status', 'published'])
    expect(read('lib/scholarships-public.ts')).toContain("tags: [SCHOLARSHIPS_CACHE_TAG]")
    expect(SCHOLARSHIPS_CACHE_TAG).toBe('scholarships')
  })
  it('a failed read is an empty list marked not ok (thrown inside the cache, so never cached)', async () => {
    H.fail = true
    expect(await readPublishedScholarships()).toStrictEqual({ list: [], ok: false })
    expect(read('lib/scholarships-public.ts')).toContain("throw new Error(`fetchPublishedScholarships: scholarships query failed")
  })
  it('an admin save refreshes the pages at once', () => {
    refreshScholarshipsCache()
    expect(H.revalidated).toStrictEqual(['scholarships'])
    const http = read('lib/scholarships-http.ts')
    expect(http).toContain('refreshScholarshipsCache()')
    expect(http).toContain("if (status === 'published' || current.status === 'published') queueIndexNow(scholarshipIndexNowUrls(input.slug))")
  })
})

describe('rules', () => {
  const all = [CHEVENING, GATES, CSC, MEXT, HUNGARY].map(S)
  it('EthioTax shows only listings open to Ethiopian students (D686)', () => {
    expect(forBrand(all, true).map(s => s.slug)).toStrictEqual(['chevening-scholarships', 'gates-cambridge-scholarship', 'chinese-government-scholarship'])
    expect(forBrand(all, false)).toHaveLength(5)
    expect(ETHIOPIA).toBe('ET')
  })
  it('"open to students from" never shows a country its own award; "study in" matches the destination', () => {
    expect(openTo(all, 'GB').map(s => s.slug)).toStrictEqual(['chinese-government-scholarship'])
    expect(openTo(all, 'CN').map(s => s.slug)).toStrictEqual(['gates-cambridge-scholarship'])
    expect(openTo(all, 'ET').map(s => s.slug)).toStrictEqual(['chevening-scholarships', 'gates-cambridge-scholarship', 'chinese-government-scholarship'])
    expect(studyIn(all, 'GB').map(s => s.slug)).toStrictEqual(['chevening-scholarships', 'gates-cambridge-scholarship'])
    expect(byRegion(all, 'japan').map(s => s.slug)).toStrictEqual(['mext-scholarship'])
  })
  it('London dates from date parts: midnight in summer and winter, year end', () => {
    expect(londonToday(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01')
    expect(londonToday(new Date('2026-12-31T23:59:00Z'))).toBe('2026-12-31')
    expect(londonToday(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01-01')
    expect(londonToday(new Date('2027-03-28T00:59:59Z'))).toBe('2027-03-28')
    expect(londonToday(new Date('2027-10-30T23:30:00Z'))).toBe('2027-10-31')
  })
  it('closed only after the deadline day; no dated deadline is never closed', () => {
    expect(isClosed({ deadline: '2027-01-15' }, '2027-01-15')).toBe(false)
    expect(isClosed({ deadline: '2027-01-15' }, '2027-01-16')).toBe(true)
    expect(isClosed({ deadline: null }, '2099-01-01')).toBe(false)
    expect(datesLine({ deadline: '2027-01-15', opensOn: null, usualOpenMonth: null }, '2027-01-10')).toStrictEqual({ text: 'Deadline: 15 January 2027', closed: false })
    expect(datesLine({ deadline: '2027-01-15', opensOn: null, usualOpenMonth: 9 }, '2027-02-01')).toStrictEqual({ text: 'Closed for this round — usually opens in September', closed: true })
    expect(datesLine({ deadline: null, opensOn: '2027-03-01', usualOpenMonth: null }, '2027-02-01')).toStrictEqual({ text: 'Opens 1 March 2027', closed: false })
    expect(datesLine({ deadline: null, opensOn: null, usualOpenMonth: 8 }, '2027-02-01')).toBeNull()
    expect(longDate('2027-02-24')).toBe('24 February 2027')
  })
  it('visitor order: dated soonest first, then by title, closed last', () => {
    expect(sortForVisitors(all, '2027-02-01').map(s => s.slug)).toStrictEqual([
      'chevening-scholarships', 'chinese-government-scholarship', 'gates-cambridge-scholarship', 'mext-scholarship', 'stipendium-hungaricum'])
    expect(sortForVisitors(all, '2027-01-01')[0].slug).toBe('stipendium-hungaricum')
  })
  it('filters: known values only; EthioTax has no "open to students from" filter', () => {
    expect(parseHubFilters({ destination: 'europe', level: 'phd', funding: 'nope', from: 'gb' }, false)).toStrictEqual({ destination: 'europe', level: 'phd', funding: '', from: 'GB' })
    expect(parseHubFilters({ destination: 'mars', from: 'GB' }, true)).toStrictEqual({ destination: '', level: '', funding: '', from: '' })
    expect(applyHubFilters(all, { destination: '', level: '', funding: 'partial', from: '' }).map(s => s.slug)).toStrictEqual(['stipendium-hungaricum'])
    expect(applyHubFilters(all, { destination: '', level: '', funding: '', from: 'ET' })).toHaveLength(3)
    // the same rule as the country pages: Gates (in the UK) is not "open to students from" the UK
    expect(applyHubFilters(all, { destination: '', level: '', funding: '', from: 'GB' }).map(s => s.slug)).toStrictEqual(['chinese-government-scholarship'])
  })
  it('entry points only with listings for the brand', async () => {
    expect(scholarshipMenuLinks([], false)).toStrictEqual([])
    expect(scholarshipMenuLinks([S(MEXT)], true)).toStrictEqual([])
    expect(scholarshipMenuLinks(all, false).map(l => [l.label, l.href])).toStrictEqual([
      ['All Scholarships', '/scholarships'], ['Study in Europe', '/scholarships/destination/europe'], ['Fully Funded', '/scholarships?funding=full']])
    H.rows = [MEXT]
    expect(await scholarshipsShown(true)).toBe(false)
    expect(await scholarshipsShown(false)).toBe(true)
    H.fail = true
    expect(await scholarshipsShown(false)).toBe(false)
  })
  it('the search-engine notice names the listing and the hub on accountingbody.com', () => {
    expect(scholarshipIndexNowUrls('gates-cambridge-scholarship')).toStrictEqual([
      'https://accountingbody.com/scholarships/gates-cambridge-scholarship', 'https://accountingbody.com/scholarships'])
    expect(scholarshipIndexNowUrls('Bad Slug')).toStrictEqual([])
  })
})

describe('the hub /scholarships', () => {
  it('Accounting Body: every listing, the filters, canonical accountingbody.com', async () => {
    const h = await html(HubPage({ searchParams: Promise.resolve({}) }))
    for (const s of ['Chevening Scholarships', 'Gates Cambridge Scholarship', 'Mext Scholarship', 'Stipendium Hungaricum']) expect(h).toContain(s)
    expect(h).toContain('Open to students from')
    expect(h).toContain('>5 scholarships<')
    expect(h).toContain('href="/scholarships/destination/japan"')
    const m = await hubMeta()
    expect(m.alternates?.canonical).toBe('https://accountingbody.com/scholarships')
    expect(m.robots).toBeUndefined()
  })
  it('EthioTax: only the listings open to Ethiopians, no "from" filter, canonical ethiotax.com', async () => {
    H.et = true
    const h = await html(HubPage({ searchParams: Promise.resolve({ from: 'GB' }) }))
    expect(h).toContain('Scholarships for Ethiopian Students')
    expect(h).toContain('Chevening Scholarships')
    expect(h).not.toContain('Mext Scholarship')
    expect(h).not.toContain('Stipendium Hungaricum')
    expect(h).not.toContain('Open to students from')
    expect((await hubMeta()).alternates?.canonical).toBe('https://ethiotax.com/scholarships')
  })
  it('a filter with no match, no listing yet, a failed read: a plain message, kept out of search while empty', async () => {
    expect(await html(HubPage({ searchParams: Promise.resolve({ destination: 'canada' }) }))).toContain('No scholarships match these filters')
    H.rows = []
    expect(await html(HubPage({ searchParams: Promise.resolve({}) }))).toContain('New scholarships are on their way')
    expect((await hubMeta()).robots).toStrictEqual({ index: false, follow: true })
    H.fail = true
    expect(await html(HubPage({ searchParams: Promise.resolve({}) }))).toContain('Scholarships could not be loaded')
  })
})

describe('a listing /scholarships/<slug>', () => {
  it('shows the facts, who can apply, the official links and the sources; canonical accountingbody.com on both hosts', async () => {
    const h = await html(ListingPage({ params: Promise.resolve({ slug: 'chevening-scholarships' }) }))
    expect(h).toContain('What it pays for')
    expect(h).toContain('Open to citizens of 3 countries')
    expect(h).toContain('Ethiopia, India, Nigeria')
    expect(h).toContain('href="https://example.org/award/" target="_blank" rel="noopener noreferrer"')
    expect(h).toContain('Application page')
    expect(h).toContain('checked 20 December 2026')
    H.et = true
    expect((await listingMeta({ params: Promise.resolve({ slug: 'chevening-scholarships' }) })).alternates?.canonical).toBe('https://accountingbody.com/scholarships/chevening-scholarships')
  })
  it('closed after its deadline, with the page kept', async () => {
    H.rows = [row('past-award', { deadline: '2020-01-01', usual_open_month: 3 })]
    const h = await html(ListingPage({ params: Promise.resolve({ slug: 'past-award' }) }))
    expect(h).toContain('Closed for this round — usually opens in March')
    expect(h).toContain('This page stays so you can prepare for the next round.')
  })
  it('unknown or not published → 404; EthioTax forwards a listing not open to Ethiopians; a failed read is an error, never a 404', async () => {
    expect(await throws(() => ListingPage({ params: Promise.resolve({ slug: 'nope' }) }))).toBe('NOT_FOUND')
    H.rows = [...H.rows, DRAFT]
    expect(await throws(() => ListingPage({ params: Promise.resolve({ slug: 'a-draft' }) }))).toBe('NOT_FOUND')
    H.et = true
    expect(await throws(() => ListingPage({ params: Promise.resolve({ slug: 'mext-scholarship' }) }))).toBe('REDIRECT:/scholarships')
    H.fail = true
    expect(await throws(() => ListingPage({ params: Promise.resolve({ slug: 'chevening-scholarships' }) }))).toBe('scholarship page: the scholarships read failed')
  })
})

describe('a destination /scholarships/destination/<region>', () => {
  it('lists the region, canonical accountingbody.com; unknown 404; empty for the brand forwards to the hub', async () => {
    const h = await html(RegionPage({ params: Promise.resolve({ region: 'europe' }), searchParams: Promise.resolve({}) }))
    expect(h).toContain('Scholarships to study in Europe')
    expect(h).toContain('Chevening Scholarships')
    expect(h).not.toContain('Mext Scholarship')
    expect(h).not.toContain('id="sch-destination"')
    expect((await regionMeta({ params: Promise.resolve({ region: 'united-states' }), searchParams: Promise.resolve({}) })).alternates?.canonical).toBe('https://accountingbody.com/scholarships/destination/united-states')
    expect(await throws(() => RegionPage({ params: Promise.resolve({ region: 'mars' }), searchParams: Promise.resolve({}) }))).toBe('NOT_FOUND')
    expect(await throws(() => RegionPage({ params: Promise.resolve({ region: 'canada' }), searchParams: Promise.resolve({}) }))).toBe('REDIRECT:/scholarships')
    H.et = true
    expect(await throws(() => RegionPage({ params: Promise.resolve({ region: 'japan' }), searchParams: Promise.resolve({}) }))).toBe('REDIRECT:/scholarships')
    H.fail = true
    expect(await html(RegionPage({ params: Promise.resolve({ region: 'europe' }), searchParams: Promise.resolve({}) }))).toContain('Scholarships could not be loaded')
  })
})

describe('the country pages (D679)', () => {
  it('UK: study in the UK and open to students from the UK (never its own awards); Ethiopia: open to Ethiopian students', async () => {
    const uk = await html(CountryPage({ params: Promise.resolve({ slug: 'united-kingdom' }) }))
    const cut = uk.slice(uk.indexOf('id="scholarships"'), uk.indexOf('id="study-resources"'))
    expect(cut).toContain('Study in the United Kingdom')
    expect(cut).toContain('Chevening Scholarships')
    expect(cut).toContain('Open to students from the United Kingdom')
    expect(cut.split('Open to students from')[1]).not.toContain('Gates Cambridge')
    const et = await html(CountryPage({ params: Promise.resolve({ slug: 'ethiopia' }) }))
    const etCut = et.slice(et.indexOf('id="scholarships"'), et.indexOf('id="study-resources"'))
    expect(etCut).not.toContain('Study in')
    expect(etCut).toContain('Open to students from Ethiopia')
    expect(etCut).not.toContain('Mext Scholarship')
  })
  it('with none: one line to the directory, never an empty block', async () => {
    H.rows = []
    const uk = await html(CountryPage({ params: Promise.resolve({ slug: 'united-kingdom' }) }))
    expect(uk).toContain('No scholarship is listed for the United Kingdom yet.')
  })
})

describe('entry points, sitemaps, privacy, migration 0052', () => {
  it('menu, home and footer show scholarships only when the brand has listings', () => {
    const wrapper = read('components/layout/NavigationWrapper.tsx')
    expect(wrapper).toContain('const scholarshipLinks = scholarshipMenuLinks(scholarships.list, isEthioTax)')
    const nav = read('components/layout/Navigation.tsx')
    expect(nav).toContain("...(scholarshipLinks && scholarshipLinks.length > 0 ? [{ title: 'Scholarships', links: scholarshipLinks, stack: true }] : [])")
    const home = read('app/page.tsx')
    expect(home).toContain('const showScholarships = await scholarshipsShown(isEthioTax)')
    expect(home.split("{showScholarships ? 'Study, Practice Questions and Scholarships' : 'Practice Questions and Study Notes'}")).toHaveLength(3)
    expect(home.split('{showScholarships && (')).toHaveLength(3)
    expect(home.split('Find a scholarship →')).toHaveLength(3)
    expect(read('components/layout/Footer.tsx').split("...(scholarshipsShown ? [{ label: 'Scholarships', href: '/scholarships' }] : []),")).toHaveLength(3)
    expect(read('app/layout.tsx')).toContain('scholarshipsShown={forBrand(scholarships.list, isEthioTax).length > 0}')
  })
  it('sitemaps: Accounting Body lists the hub, destinations and listings; EthioTax its own hub only', () => {
    const ab = read('app/sitemaps/pages.xml/route.ts')
    expect(ab).toContain('...scholarships.map(s => listingPath(s.slug)),')
    expect(ab).toContain('...SCHOLARSHIP_REGIONS.filter(r => byRegion(scholarships, r).length > 0).map(regionPath),')
    const et = read('app/et-sitemap/route.ts')
    expect(et).toContain("scholarships.some(s => isOpenTo(s, ETHIOPIA)) ? [url(SCHOLARSHIPS_HUB, 0.8, 'weekly')] : []")
    expect(et).not.toContain('listingPath')
  })
  it('no device storage, no tracking, no form that sends anything but GET filters', () => {
    const files = ['lib/scholarships-public.ts', 'components/scholarships/ScholarshipCard.tsx', 'components/scholarships/ScholarshipsDirectory.tsx',
      'app/scholarships/page.tsx', 'app/scholarships/[slug]/page.tsx', 'app/scholarships/destination/[region]/page.tsx']
    for (const f of files) {
      const t = read(f)
      for (const bad of ['localStorage', 'sessionStorage', 'document.cookie', "'use client'", 'method="post"', 'gtag', 'dataLayer']) expect(t, `${f} ${bad}`).not.toContain(bad)
    }
    expect(read('components/scholarships/ScholarshipsDirectory.tsx')).toContain('<form method="get"')
  })
  it('the table is read by the admin route work and the one public reader only', () => {
    const files = execFileSync('git', ['grep', '-l', "from('scholarships')", '--', 'app', 'components', 'lib'], { encoding: 'utf8' }).trim().split('\n')
    expect(files.filter(f => !/\.test\.tsx?$/.test(f))).toStrictEqual(['app/api/cron/check-scholarships/route.ts', 'lib/scholarships-http.ts', 'lib/scholarships-public.ts'])
  })
  it('migration 0052: NOT APPLIED when committed, one README row, ASCII, publishes the 29 after re-checking 0051', () => {
    const M = read('migrations/0052_scholarships_publish_first_batch.sql')
    const lines = M.split('\n')
    const s = lines.findIndex(x => /^BEGIN;/.test(x))
    const e = lines.findIndex((x, i) => i > s && /^COMMIT;/.test(x))
    const b = lines.slice(s, e + 1).join('\n')
    expect(M).toContain('NOT APPLIED when this file was committed')
    expect(read('migrations/README.md').split('\n').filter(l => l.startsWith('| `0052_scholarships_publish_first_batch.sql` |'))).toHaveLength(1)
    expect(/^[\x20-\x7e\n]*$/.test(M)).toBe(true)
    expect(b).not.toMatch(/ALTER TABLE|DROP |DELETE FROM|TRUNCATE|GRANT |REVOKE |CREATE |INSERT INTO/)
    expect(b.match(/^UPDATE public\.[a-z_]+ /gm)).toEqual(['UPDATE public.scholarships '])
    expect(b).toContain("IF f IS DISTINCT FROM 'c5a61edf8e690079c7c575691c279180' THEN RAISE EXCEPTION 'sc3_stop:")
    expect(b).toContain("SELECT 'b|published|29|on_ethiotax|16|fingerprint|1c6d604c7635fa3d0e8b16804b37f26f';")
    const slugs = (sql: string) => (sql.match(/slug IN \(([^)]*)\)/g) ?? []).map(x => x)
    const m51 = read('migrations/0051_scholarships_first_batch.sql')
    expect(new Set(slugs(b))).toStrictEqual(new Set([slugs(m51)[0]]))
  })
})
