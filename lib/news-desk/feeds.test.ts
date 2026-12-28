// What the official sources published (release D1E): the two forms of a feed, what is left out, and a feed that does not answer.
// Every entry is invented; nothing is fetched.
import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f }))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_k: string[], f: unknown) => f }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: vi.fn() }))
import { FEEDS, LEADS_PER_FEED, leadsIn, readLeads } from './feeds'

const HMRC = FEEDS[0], BOE = FEEDS.find(f => f.key === 'boe')!, NOW = new Date('2026-12-28T12:00:00Z')
const entry = (title: string, href: string, day: string) => `<entry><id>x</id><updated>${day}</updated><link rel="self" type="application/atom+xml" href="https://www.gov.uk/self.atom"/><link rel="alternate" type="text/html" href="${href}"/><title>${title}</title><summary type="html">Text.</summary></entry>`
const atom = (...e: string[]) => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>News</title><link rel="self" href="https://www.gov.uk/self.atom"/>${e.join('')}</feed>`
const rss = (...i: string[]) => `<rss version="2.0"><channel><title>News</title><link>https://www.bankofengland.co.uk/rss/news</link>${i.join('')}</channel></rss>`
const item = (title: string, link: string, day: string) => `<item><guid isPermaLink="false">{A}</guid><link>${link}</link><title>${title}</title><description>Text.</description><pubDate>${day}</pubDate></item>`
const answers = (of: (url: string) => string | number) => vi.stubGlobal('fetch', vi.fn(async (url: string) => { const a = of(url); if (a === 0) throw new Error('no answer'); return typeof a === 'number' ? new Response(atom(entry('An error page', 'https://www.fca.org.uk/x', '2026-12-27T10:00:00Z')), { status: a }) : new Response(a) }))
beforeEach(() => { vi.unstubAllGlobals() })

describe('a feed', () => {
  it('of either form gives its titles, their pages and their London days', () => {
    expect(leadsIn(atom(entry('Tax &amp; duty: new rates', 'https://www.gov.uk/a', '2026-12-23T23:30:00+00:00')), HMRC)).toEqual([{ publisher: 'HM Revenue & Customs', title: 'Tax & duty: new rates', address: 'https://www.gov.uk/a', on: '2026-12-23' }])
    expect(leadsIn(rss(item('<![CDATA[Bank Rate <b>held</b> &amp; explained]]>', 'https://www.bankofengland.co.uk/b', 'Wed, 23 Dec 2026 14:00:00 Z'), item('Summer', 'https://www.bankofengland.co.uk/c', 'Wed, 01 Jul 2026 23:30:00 GMT')), BOE).map(l => [l.title, l.address, l.on])).toEqual([['Bank Rate held & explained', 'https://www.bankofengland.co.uk/b', '2026-12-23'], ['Summer', 'https://www.bankofengland.co.uk/c', '2026-07-02']])
  })
  it('gives no entry without a title or a day, and none that leads off the source\'s own site or is not https', () => {
    const d = '2026-12-23T10:00:00Z'
    expect(leadsIn(atom(entry('', 'https://www.gov.uk/a', d), entry('No day', 'https://www.gov.uk/a', 'soon'), entry('Elsewhere', 'https://www.gov.uk.example.org/a', d), entry('Plain', 'http://www.gov.uk/a', d), entry('Script', 'javascript:alert(1)', d), entry('Good', 'https://www.gov.uk/a', d)), HMRC).map(l => l.title)).toEqual(['Good'])
    expect(leadsIn(atom(...Array.from({ length: 40 }, (_, i) => entry(`T${i}`, `https://www.gov.uk/${i}`, d))), HMRC)).toHaveLength(LEADS_PER_FEED); expect(leadsIn('<html>Sorry</html>', HMRC)).toEqual([])
  })
})

describe('the leads', () => {
  it('are of the last fourteen days, the newest first, each page once; a source that does not answer is named', async () => {
    answers(url => (url.includes('hm-revenue') ? atom(entry('Older', 'https://www.gov.uk/older', '2026-12-16T10:00:00Z'), entry('Both', 'https://www.gov.uk/both', '2026-12-22T10:00:00Z'), entry('Too old', 'https://www.gov.uk/old', '2026-12-10T10:00:00Z'))
      : url.includes('hm-treasury') ? atom(entry('Both', 'https://www.gov.uk/both', '2026-12-22T10:00:00Z')) : url.includes('bankofengland') ? rss(item('Newest', 'https://www.bankofengland.co.uk/n', 'Mon, 28 Dec 2026 09:00:00 GMT')) : url.includes('fca') ? 503 : url.includes('sec.gov') ? 0 : '<html/>'))
    const r = await readLeads(NOW); expect(r.leads.map(l => l.title)).toEqual(['Newest', 'Both', 'Older'])
    expect(r.silent).toEqual(['Companies House', 'The Insolvency Service', 'Competition and Markets Authority', 'Financial Conduct Authority', 'US Securities and Exchange Commission'])
  })
  it('are asked for at fixed official addresses only, with a limit of time and the name of who asks', async () => {
    answers(() => 500); await readLeads(NOW); const calls = vi.mocked(fetch).mock.calls as unknown as [string, RequestInit][]
    expect(calls.map(c => new URL(c[0]).hostname)).toEqual(FEEDS.map(f => f.host)); for (const [url, init] of calls) { expect(url.startsWith('https://')).toBe(true); expect(init.signal).toBeInstanceOf(AbortSignal); expect((init.headers as Record<string, string>)['User-Agent']).toContain('info@accountingbody.com') }
  })
})
