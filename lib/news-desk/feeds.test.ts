// What the official sources published (release D1E): the two forms of a feed, what is left out, and a feed that does not answer.
// Every entry is invented; nothing is fetched.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f }))
vi.mock('@/lib/cache-guard', () => ({ guardCachedRead: (_k: string[], f: unknown) => f }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: vi.fn() }))
const REPORTED = vi.hoisted(() => [] as unknown[][])
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { REPORTED.push(a) } }))
import { FEEDS, FEED_MOST_CHARS, LEADS_PER_FEED, leadsIn, readLeads } from './feeds'
import { DESK_WORDING } from './wording'

const HMRC = FEEDS[0], BOE = FEEDS.find(f => f.key === 'boe')!, NOW = new Date('2026-12-28T12:00:00Z')
const entry = (title: string, href: string, day: string) => `<entry><id>x</id><updated>${day}</updated><link rel="self" type="application/atom+xml" href="https://www.gov.uk/self.atom"/><link rel="alternate" type="text/html" href="${href}"/><title>${title}</title><summary type="html">Text.</summary></entry>`
const atom = (...e: string[]) => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>News</title><link rel="self" href="https://www.gov.uk/self.atom"/>${e.join('')}</feed>`
const rss = (...i: string[]) => `<rss version="2.0"><channel><title>News</title><link>https://www.bankofengland.co.uk/rss/news</link>${i.join('')}</channel></rss>`
const item = (title: string, link: string, day: string) => `<item><guid isPermaLink="false">{A}</guid><link>${link}</link><title>${title}</title><description>Text.</description><pubDate>${day}</pubDate></item>`
const answers = (of: (url: string) => string | number) => vi.stubGlobal('fetch', vi.fn(async (url: string) => { const a = of(url); if (a === 0) throw new Error('no answer'); return typeof a === 'number' ? new Response(atom(entry('An error page', 'https://www.fca.org.uk/x', '2026-12-27T10:00:00Z')), { status: a }) : new Response(a) }))
beforeEach(() => { vi.unstubAllGlobals(); vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); REPORTED.length = 0 })
afterEach(() => { vi.useRealTimers() })

describe('a feed', () => {
  it('of either form gives its titles, their pages and their London days', () => {
    expect(leadsIn(atom(entry('Tax &amp; duty: new rates', 'https://www.gov.uk/a', '2026-12-23T23:30:00+00:00')), HMRC)).toEqual([{ publisher: 'HM Revenue & Customs', title: 'Tax & duty: new rates', address: 'https://www.gov.uk/a', on: '2026-12-23' }])
    expect(leadsIn(rss(item('<![CDATA[Bank Rate <b>held</b> &amp; explained]]>', 'https://www.bankofengland.co.uk/b', 'Wed, 23 Dec 2026 14:00:00 Z'), item('Summer', 'https://www.bankofengland.co.uk/c', 'Wed, 01 Jul 2026 23:30:00 GMT')), BOE).map(l => [l.title, l.address, l.on])).toEqual([['Bank Rate held & explained', 'https://www.bankofengland.co.uk/b', '2026-12-23'], ['Summer', 'https://www.bankofengland.co.uk/c', '2026-07-02']])
  })
  it('gives no entry without a title or a day, and none that leads off the source\'s own site or is not https', () => {
    const d = '2026-12-23T10:00:00Z'
    expect(leadsIn(atom(entry('', 'https://www.gov.uk/a', d), entry('No day', 'https://www.gov.uk/a', 'soon'), entry('Elsewhere', 'https://www.gov.uk.example.org/a', d), entry('Plain', 'http://www.gov.uk/a', d), entry('Script', 'javascript:alert(1)', d), entry('Port', 'https://www.gov.uk:8443/a', d), entry('User', 'https://a:b@www.gov.uk/a', d), entry('User', 'https://a@www.gov.uk/a', d), entry('Good', 'https://www.gov.uk/a', d)), HMRC).map(l => l.title)).toEqual(['Good'])
    expect(leadsIn('<html>Sorry</html>', HMRC)).toEqual([])
  })
})

describe('the leads', () => {
  it('are of the last fourteen days, the newest first, each page once; a source that does not answer is named', async () => {
    answers(url => (url.includes('hm-revenue') ? atom(entry('Older', 'https://www.gov.uk/older', '2026-12-16T10:00:00Z'), entry('Both', 'https://www.gov.uk/both', '2026-12-22T10:00:00Z'), entry('Too old', 'https://www.gov.uk/old', '2026-12-10T10:00:00Z'))
      : url.includes('hm-treasury') ? atom(entry('Both', 'https://www.gov.uk/both', '2026-12-22T10:00:00Z')) : url.includes('bankofengland') ? rss(item('Newest', 'https://www.bankofengland.co.uk/n', 'Mon, 28 Dec 2026 09:00:00 GMT')) : url.includes('fca') ? 503 : url.includes('sec.gov') ? 0 : '<html/>'))
    const r = await readLeads(NOW); expect(r.leads.map(l => l.title)).toEqual(['Newest', 'Both', 'Older'])
    expect(r.silent).toEqual(['Financial Conduct Authority', 'US Securities and Exchange Commission'])
    // An answer that is no feed is told from silence, and we hear of it.
    expect(r.unread).toEqual(['Companies House', 'The Insolvency Service', 'Competition and Markets Authority']); expect(REPORTED.map(a => [a[0], (a[2] as { code: string }).code])).toEqual(['companies-house', 'insolvency-service', 'competition-and-markets-authority'].map(k => [`news desk feed could not be read: ${k}`, k]))
  })
  it('a busy body keeps its newest, whatever the order of its feed; a quiet one is neither silent nor unread', async () => {
    const many = [...Array.from({ length: 40 }, (_, i) => entry(`Old ${i}`, `https://www.gov.uk/o${i}`, '2026-11-01T10:00:00Z')), ...Array.from({ length: 40 }, (_, i) => entry(`T${i}`, `https://www.gov.uk/${i}`, `2026-12-${String(i < 35 ? 20 : 27)}T10:00:00Z`))]
    answers(url => (url.includes('hm-revenue') ? atom(...many) : url.includes('hm-treasury') ? atom(entry('Old', 'https://www.gov.uk/t', '2026-11-01T10:00:00Z')) : 0))
    const r = await readLeads(NOW); expect(r.leads).toHaveLength(LEADS_PER_FEED); expect(r.leads.slice(0, 5).every(l => l.on === '2026-12-27')).toBe(true); expect([r.silent.length, r.unread]).toEqual([6, []])
  })
  it('a feed with nothing in it is quiet, one whose entries give nothing is unread; both are kept, so an old list never stands in for them', async () => {
    answers(url => (url.includes('hm-revenue') ? atom() : url.includes('hm-treasury') ? atom('<entry><heading>New form</heading></entry>') : url.includes('fca') ? rss('') : 0))
    const r = await readLeads(NOW); expect([r.leads, r.unread]).toEqual([[], ['HM Treasury']]); expect(r.silent).toHaveLength(5); expect(r.silent).not.toContain('Financial Conduct Authority')
  })
  it('an answer from another address, or one that never ends, is not read', async () => {
    const good = atom(entry('Good', 'https://www.gov.uk/a', '2026-12-27T10:00:00Z')); let pulled = 0
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('hm-revenue')) { const r = new Response(good); Object.defineProperty(r, 'url', { value: 'https://elsewhere.example.org/x' }); return r }
      if (url.includes('hm-treasury')) return new Response(new ReadableStream({ pull(c) { pulled++; c.enqueue(new TextEncoder().encode(good + 'x'.repeat(500000))) } }))
      if (url.includes('companies-house')) { const r = new Response(good); Object.defineProperty(r, 'url', { value: 'https://www.gov.uk/moved.atom' }); return r }
      throw new Error('no answer')
    }))
    const r = await readLeads(NOW); expect([r.leads.map(l => l.title), r.unread]).toEqual([['Good'], ['HM Revenue & Customs', 'HM Treasury']]); expect(pulled).toBeLessThan(FEED_MOST_CHARS / 500000 + 4)
  })
  it('the screen knows how many bodies there are', () => { expect(DESK_WORDING.leadsBodies).toBe(FEEDS.length) })
  it('are asked for at fixed official addresses only, with a limit of time and the name of who asks', async () => {
    answers(() => 500); await readLeads(NOW); const calls = vi.mocked(fetch).mock.calls as unknown as [string, RequestInit][]
    expect(calls.map(c => new URL(c[0]).hostname)).toEqual(FEEDS.map(f => f.host)); for (const [url, init] of calls) { expect(url.startsWith('https://')).toBe(true); expect(init.signal).toBeInstanceOf(AbortSignal); expect((init.headers as Record<string, string>)['User-Agent']).toContain('info@accountingbody.com') }
  })
})
