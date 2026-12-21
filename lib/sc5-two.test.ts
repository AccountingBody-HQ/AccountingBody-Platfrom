// SC-5 (D724): the automatic part of scholarship upkeep — the official page's
// fingerprint in the daily check, the near-key-date schedule, what is
// recorded, the "Official page changed" reason and how an approved check
// clears it. No network, no database.
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  PAGE_MAX_BYTES, checkPage, nearDue, nextRecord, pageFingerprint, realLinkDeps, runLinkCheck, type CheckStore, type DueRow, type LinkDeps, type LinkRecord, type NearDue,
} from '@/lib/scholarships-check'
import { attentionReasons } from '@/lib/scholarships-attention'

const PUBLIC_IP = ['93.184.216.34']
type Page = { status: number; location?: string; text?: string }
function net(pages: Record<string, Page>): LinkDeps & { asked: [string, boolean][] } {
  const asked: [string, boolean][] = []
  return {
    asked,
    lookup: async () => PUBLIC_IP,
    request: async (url, read) => {
      asked.push([url.toString(), read === true])
      const p = pages[url.toString()]
      if (!p) return { status: 404, location: null }
      return { status: p.status, location: p.location ?? null, ...(read && p.text !== undefined ? { text: p.text } : {}) }
    },
  }
}

describe('the page fingerprint', () => {
  it('counts only the visible text: scripts, styles, comments, attributes and spacing never change it', () => {
    const a = '<html><head><title>x</title><script>var n="a1"</script></head><body><p class="a">Deadline: 1 Feb 2027</p><!-- c1 --></body></html>'
    const b = '<html><head><title>y</title><script>var n="zz"</script><style>p{}</style></head><body>\n  <p data-nonce="9" class="b">Deadline:   1 Feb 2027</p><!-- c2 --><svg><text>icon</text></svg></body></html>'
    expect(pageFingerprint(a)).toBe(pageFingerprint(b))
    expect(pageFingerprint(a)).toMatch(/^[0-9a-f]{32}$/)
  })
  it('a change in the text changes it', () => {
    expect(pageFingerprint('<p>Deadline: 1 Feb 2027</p>')).not.toBe(pageFingerprint('<p>Deadline: 3 Feb 2027</p>'))
    expect(pageFingerprint('<p>A &amp; B</p>')).toBe(pageFingerprint('<p>A & B</p>'))
  })
})

describe('the official page is read; other links are only tried', () => {
  it('checkPage follows redirects and fingerprints the page that opened; none when it did not open', async () => {
    const d = net({ 'https://a.org/p': { status: 301, location: '/q' }, 'https://a.org/q': { status: 200, text: '<p>Hi</p>' } })
    expect(await checkPage('https://a.org/p', d)).toStrictEqual({ outcome: 'ok', fingerprint: pageFingerprint('<p>Hi</p>') })
    expect(d.asked).toStrictEqual([['https://a.org/p', true], ['https://a.org/q', true]])
    expect(await checkPage('https://a.org/gone', d)).toStrictEqual({ outcome: 'broken', fingerprint: null })
    expect(await checkPage('https://a.org/q', net({ 'https://a.org/q': { status: 200 } }))).toStrictEqual({ outcome: 'ok', fingerprint: null })
  })
  it('the real request reads an HTML answer only when asked, at most the cap; never a non-HTML one', async () => {
    const big = 'a'.repeat(PAGE_MAX_BYTES + 50_000)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(`<p>${big}</p>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })))
    try {
      const r = await realLinkDeps.request(new URL('https://a.org/p'), true)
      expect(r.status).toBe(200)
      expect(typeof r.text).toBe('string')
      expect((r.text ?? '').length).toBeLessThanOrEqual(PAGE_MAX_BYTES)
      expect((r.text ?? '').startsWith('<p>aaa')).toBe(true)
      expect(await realLinkDeps.request(new URL('https://a.org/p'))).toStrictEqual({ status: 200, location: null })
    } finally {
      vi.unstubAllGlobals()
    }
    vi.stubGlobal('fetch', vi.fn(async () => new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } })))
    try {
      expect(await realLinkDeps.request(new URL('https://a.org/f.pdf'), true)).toStrictEqual({ status: 200, location: null })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('what is recorded', () => {
  const at = '2027-01-05T04:23:00.000Z'
  it('the first fingerprint is also the reviewed one; later ones only the latest; an unread page keeps both', () => {
    expect(nextRecord({ link_fail_count: 0, page_fingerprint_reviewed: null }, ['ok'], at, 'f'.repeat(32)))
      .toStrictEqual({ link_ok: true, link_fail_count: 0, link_checked_at: at, page_fingerprint: 'f'.repeat(32), page_fingerprint_reviewed: 'f'.repeat(32) })
    expect(nextRecord({ link_fail_count: 0, page_fingerprint_reviewed: 'a'.repeat(32) }, ['ok'], at, 'f'.repeat(32)))
      .toStrictEqual({ link_ok: true, link_fail_count: 0, link_checked_at: at, page_fingerprint: 'f'.repeat(32) })
    expect(Object.keys(nextRecord({ link_fail_count: 0, page_fingerprint_reviewed: null }, ['unknown'], at, null)).sort()).toStrictEqual(['link_checked_at', 'link_fail_count', 'link_ok'])
  })
  it('a run reads the official page with its fingerprint and only tries the application link', async () => {
    const saved: Record<string, LinkRecord> = {}
    const near: (NearDue | undefined)[] = []
    const rows: DueRow[] = [{ id: 'id-1', official_url: 'https://a.org/p', apply_url: 'https://a.org/apply', link_fail_count: 0, page_fingerprint_reviewed: 'a'.repeat(32) }]
    const s: CheckStore = { due: async (_b, limit, n) => { near.push(n); return rows.slice(0, limit) }, record: async (id, v) => { saved[id] = v } }
    const d = net({ 'https://a.org/p': { status: 200, text: '<p>New dates</p>' }, 'https://a.org/apply': { status: 200, text: '<p>never read</p>' } })
    const lookup = d.lookup
    d.lookup = async h => (h === 'accountingbody.com' ? PUBLIC_IP : lookup(h))
    await runLinkCheck(s, d, () => Date.parse('2027-01-05T04:23:00Z'))
    expect(d.asked).toContainEqual(['https://a.org/p', true])
    expect(d.asked).toContainEqual(['https://a.org/apply', false])
    expect(saved['id-1']).toStrictEqual({ link_ok: true, link_fail_count: 0, link_checked_at: '2027-01-05T04:23:00.000Z', page_fingerprint: pageFingerprint('<p>New dates</p>') })
    expect(near[0]).toStrictEqual({ before: '2026-12-29T04:23:00.000Z', today: '2027-01-05', deadlineUntil: '2027-02-19', month: 1 })
  })
})

describe('the near-key-date schedule', () => {
  it('London calendar dates, across the clock change and the year end', () => {
    expect(nearDue(Date.parse('2027-03-28T00:30:00Z')).today).toBe('2027-03-28')
    expect(nearDue(Date.parse('2027-06-30T23:30:00Z'))).toMatchObject({ today: '2027-07-01', month: 7, deadlineUntil: '2027-08-15' })
    expect(nearDue(Date.parse('2026-12-31T23:59:00Z'))).toMatchObject({ today: '2026-12-31', month: 12, deadlineUntil: '2027-02-14' })
  })
  it('the cron route asks for listings near a deadline or in their opening month after 7 days', () => {
    const route = readFileSync('app/api/cron/check-scholarships/route.ts', 'utf8')
    expect(route).toContain(',and(link_checked_at.lt.${near.before},deadline.gte.${near.today},deadline.lte.${near.deadlineUntil}),and(link_checked_at.lt.${near.before},usual_open_month.eq.${near.month})')
    expect(route).toContain("'id, official_url, apply_url, link_fail_count, page_fingerprint_reviewed'")
  })
})

describe('"Official page changed"', () => {
  const base = { status: 'published' as const, linkOk: null, linkFailCount: 0, deadline: null, recurring: true, usualOpenMonth: null, lastCheckedAt: '2027-01-02T10:00:00Z' }
  it('only when both fingerprints exist and differ', () => {
    expect(attentionReasons({ ...base, pageFingerprint: 'b'.repeat(32), pageFingerprintReviewed: 'a'.repeat(32) }, '2027-01-05')).toStrictEqual(['page'])
    expect(attentionReasons({ ...base, pageFingerprint: 'a'.repeat(32), pageFingerprintReviewed: 'a'.repeat(32) }, '2027-01-05')).toStrictEqual([])
    expect(attentionReasons({ ...base, pageFingerprint: 'a'.repeat(32), pageFingerprintReviewed: null }, '2027-01-05')).toStrictEqual([])
    expect(attentionReasons({ ...base, pageFingerprint: null, pageFingerprintReviewed: 'a'.repeat(32) }, '2027-01-05')).toStrictEqual([])
  })
  it('the admin\'s "facts checked" (and an approved review card) makes the current page the reviewed one', () => {
    const http = readFileSync('lib/scholarships-http.ts', 'utf8')
    expect(http).toContain('if (current.pageFingerprint) values.page_fingerprint_reviewed = current.pageFingerprint')
  })
})
