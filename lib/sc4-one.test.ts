// SC-4 (D691, D714, D715): the automatic link check of the published
// scholarships, the admin's "Needs attention" list and the "facts checked"
// button. The outbound request rules (https, public hosts only, redirects by
// hand, never a private address), the three outcomes, what is recorded, the
// run's batch and time budget, the cron route's gate, the attention reasons on
// London dates, the admin route's `checked` flag, migration 0053, and that the
// public pages are untouched. No network, no database.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'

const H = vi.hoisted(() => ({
  calls: [] as unknown[][],
  due: [] as Record<string, unknown>[],
  failRead: false,
  failWrite: false,
  reports: [] as string[],
  dnsFails: false,
}))
// The name service is never really asked in tests.
vi.mock('node:dns/promises', () => ({
  lookup: async () => { if (H.dnsFails) throw Object.assign(new Error('dns'), { code: 'ENOTFOUND' }); return [{ address: '93.184.216.34', family: 4 }] },
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { H.reports.push(label) } }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: (ctx: string) => ({
    from: (t: string) => {
      const q: Record<string, unknown> = {}
      let write = false
      Object.assign(q, {
        select: (c: string) => { H.calls.push(['select', ctx, t, c]); return q },
        update: (v: unknown) => { write = true; H.calls.push(['update', ctx, t, v]); return q },
        eq: (c: string, v: unknown) => { H.calls.push(['eq', c, v]); return q },
        or: (v: string) => { H.calls.push(['or', v.replace(/lt\..*$/, 'lt.<time>')]); return q },
        order: (c: string, o: unknown) => { H.calls.push(['order', c, o]); return q },
        limit: (n: number) => { H.calls.push(['limit', n]); return q },
        then: (res: (v: unknown) => void) => res(write
          ? { error: H.failWrite ? { code: 'x1' } : null }
          : H.failRead ? { data: null, error: { code: '57014' } } : { data: H.due, error: null }),
      })
      return q
    },
  }),
}))

import {
  LINK_CONTROL_HOST, LINK_SUSPECT_MIN, LINK_BATCH, LINK_BUDGET_MS, LINK_MAX_HOPS, LINK_RECHECK_DAYS, LINK_USER_AGENT, checkLink, isPrivateAddress, linkTargets, listingLinkOk, nextRecord,
  realLinkDeps, runLinkCheck, safeLinkUrl, type CheckStore, type DueRow, type LinkDeps, type LinkRecord,
} from '@/lib/scholarships-check'
import { attentionReasons, linkCheckHealth, londonDate, londonDateOf, monthsBefore } from '@/lib/scholarships-attention'
import { londonToday } from '@/lib/scholarships-public'
import { SCHOLARSHIP_ADMIN_COLUMNS, SCHOLARSHIP_COLUMNS, scholarshipFromRow } from '@/lib/scholarships-rules'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'
import { GET } from '@/app/api/cron/check-scholarships/route'

const read = (f: string) => readFileSync(f, 'utf8')
const PUBLIC_IP = ['93.184.216.34']
type Page = { status: number; location?: string } | 'throw'
/** Stand-in internet: a map of address → answer; every request is recorded. */
function net(pages: Record<string, Page>, hosts: Record<string, string[] | 'ENOTFOUND' | 'EAI_AGAIN'> = {}): LinkDeps & { asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    lookup: async host => {
      const h = hosts[host] ?? PUBLIC_IP
      if (typeof h === 'string') throw Object.assign(new Error('lookup'), { code: h })
      return h
    },
    request: async url => {
      asked.push(url.toString())
      const p = pages[url.toString()]
      if (p === undefined) return { status: 404, location: null }
      if (p === 'throw') throw new Error('timeout')
      return { status: p.status, location: p.location ?? null }
    },
  }
}

beforeEach(() => {
  H.calls = []; H.due = []; H.failRead = false; H.failWrite = false; H.reports = []; H.dnsFails = false
  vi.unstubAllEnvs()
})

describe('which addresses may be asked', () => {
  it('https public host names only', () => {
    for (const ok of ['https://www.chevening.org/scholarships/', 'https://example.org:443/a?b=1', 'https://sub.domain.ac.uk/x']) expect(safeLinkUrl(ok), ok).not.toBeNull()
    for (const bad of ['http://www.chevening.org/', 'ftp://example.org/', 'https://user:pw@example.org/', 'https://example.org:8443/', 'https://localhost/', 'https://intranet/',
      'https://127.0.0.1/', 'https://10.0.0.5/', 'https://[::1]/', 'https://169.254.169.254/latest/', 'https://2130706433/', 'https://0x7f.0.0.1/', 'https://printer.local/',
      'https://db.internal/', 'https://x.localhost/', 'https://a.test/', 'javascript:alert(1)', 'not a url', '']) expect(safeLinkUrl(bad), bad).toBeNull()
  })
  it('private, loopback, link-local and reserved addresses are refused', () => {
    for (const a of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::',
      'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:10.0.0.1', '::ffff:7f00:1', 'not-an-ip']) expect(isPrivateAddress(a), a).toBe(true)
    for (const a of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '100.63.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8']) expect(isPrivateAddress(a), a).toBe(false)
  })
})

describe('one link', () => {
  it('ok on 2xx; broken on 404, 410 and a host that does not exist; unknown on everything else', async () => {
    const pages: Record<string, Page> = {
      'https://a.org/ok': { status: 200 }, 'https://a.org/204': { status: 204 }, 'https://a.org/gone': { status: 410 }, 'https://a.org/403': { status: 403 },
      'https://a.org/429': { status: 429 }, 'https://a.org/500': { status: 500 }, 'https://a.org/503': { status: 503 }, 'https://a.org/slow': 'throw', 'https://a.org/304': { status: 304 },
    }
    const d = net(pages, { 'gone.example.org': 'ENOTFOUND', 'busy.example.org': 'EAI_AGAIN', 'inside.example.org': ['10.0.0.8'], 'mixed.example.org': ['93.184.216.34', '127.0.0.1'], 'none.example.org': [] })
    expect(await checkLink('https://a.org/ok', d)).toBe('ok')
    expect(await checkLink('https://a.org/204', d)).toBe('ok')
    expect(await checkLink('https://a.org/missing', d)).toBe('broken')
    expect(await checkLink('https://a.org/gone', d)).toBe('broken')
    expect(await checkLink('https://gone.example.org/', d)).toBe('broken')
    for (const u of ['https://a.org/403', 'https://a.org/429', 'https://a.org/500', 'https://a.org/503', 'https://a.org/slow', 'https://a.org/304', 'https://busy.example.org/',
      'https://inside.example.org/', 'https://mixed.example.org/', 'https://none.example.org/', 'http://a.org/ok', 'https://127.0.0.1/']) expect(await checkLink(u, d), u).toBe('unknown')
    // an address we may not ask is never requested
    expect(d.asked.some(u => u.includes('inside.') || u.includes('mixed.') || u.includes('127.0.0.1') || u.startsWith('http://'))).toBe(false)
  })
  it('follows redirects by hand, re-checking every hop, at most 5', async () => {
    const d = net({
      'https://a.org/old': { status: 301, location: '/new' }, 'https://a.org/new': { status: 302, location: 'https://b.org/final' }, 'https://b.org/final': { status: 200 },
      'https://a.org/to-http': { status: 301, location: 'http://b.org/final' }, 'https://a.org/to-inside': { status: 302, location: 'https://169.254.169.254/latest/meta-data/' },
      'https://a.org/to-private-name': { status: 307, location: 'https://inside.example.org/' }, 'https://a.org/no-location': { status: 302 },
      'https://a.org/to-missing': { status: 308, location: 'https://b.org/nope' },
      'https://a.org/l0': { status: 302, location: '/l1' }, 'https://a.org/l1': { status: 302, location: '/l2' }, 'https://a.org/l2': { status: 302, location: '/l3' },
      'https://a.org/l3': { status: 302, location: '/l4' }, 'https://a.org/l4': { status: 302, location: '/l5' }, 'https://a.org/l5': { status: 302, location: '/l6' }, 'https://a.org/l6': { status: 200 },
      'https://a.org/k1': { status: 302, location: '/k2' }, 'https://a.org/k2': { status: 302, location: '/k3' }, 'https://a.org/k3': { status: 302, location: '/k4' },
      'https://a.org/k4': { status: 302, location: '/k5' }, 'https://a.org/k5': { status: 302, location: '/k6' }, 'https://a.org/k6': { status: 200 },
    }, { 'inside.example.org': ['192.168.0.9'] })
    expect(await checkLink('https://a.org/old', d)).toBe('ok')
    expect(d.asked).toStrictEqual(['https://a.org/old', 'https://a.org/new', 'https://b.org/final'])
    for (const u of ['https://a.org/to-http', 'https://a.org/to-inside', 'https://a.org/to-private-name', 'https://a.org/no-location']) expect(await checkLink(u, d), u).toBe('unknown')
    expect(d.asked.some(u => u.includes('169.254') || u.includes('inside.') || u.startsWith('http://'))).toBe(false)
    expect(await checkLink('https://a.org/to-missing', d)).toBe('broken')
    expect(LINK_MAX_HOPS).toBe(5)
    expect(await checkLink('https://a.org/k1', d)).toBe('ok')        // 5 hops
    expect(await checkLink('https://a.org/l0', d)).toBe('unknown')   // 6 hops: stopped
  })
  it('the real request: one GET, redirects not followed, no cookies, an honest name, the body never read', async () => {
    const cancel = vi.fn(async () => {})
    const fetchMock = vi.fn(async () => ({ status: 301, headers: new Headers({ location: '/x' }), body: { cancel } }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      expect(await realLinkDeps.request(new URL('https://a.org/p'))).toStrictEqual({ status: 301, location: '/x' })
      const init = (fetchMock.mock.calls[0] as unknown[])[1] as RequestInit & { headers: Record<string, string> }
      expect(init.method).toBe('GET')
      expect(init.redirect).toBe('manual')
      expect(init.credentials).toBe('omit')
      expect(init.cache).toBe('no-store')
      expect(init.headers['User-Agent']).toBe(LINK_USER_AGENT)
      expect(Object.keys(init.headers).some(k => /cookie|authorization/i.test(k))).toBe(false)
      expect(init.signal).toBeInstanceOf(AbortSignal)
      expect(cancel).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('what is recorded for a listing', () => {
  it('any broken → false; every link ok → true; otherwise could not tell', () => {
    expect(listingLinkOk(['ok', 'ok'])).toBe(true)
    expect(listingLinkOk(['ok', 'broken'])).toBe(false)
    expect(listingLinkOk(['unknown', 'broken'])).toBe(false)
    expect(listingLinkOk(['ok', 'unknown'])).toBeNull()
    expect(listingLinkOk([])).toBeNull()
  })
  it('the failure count grows on broken, resets on ok, waits on unknown, and is capped', () => {
    const at = '2027-01-05T04:23:00.000Z'
    expect(nextRecord({ link_fail_count: 0 }, ['broken'], at)).toStrictEqual({ link_ok: false, link_fail_count: 1, link_checked_at: at })
    expect(nextRecord({ link_fail_count: 1 }, ['ok', 'broken'], at).link_fail_count).toBe(2)
    expect(nextRecord({ link_fail_count: 3 }, ['ok', 'ok'], at)).toStrictEqual({ link_ok: true, link_fail_count: 0, link_checked_at: at })
    expect(nextRecord({ link_fail_count: 1 }, ['unknown'], at)).toStrictEqual({ link_ok: null, link_fail_count: 1, link_checked_at: at })
    expect(nextRecord({ link_fail_count: 100 }, ['broken'], at).link_fail_count).toBe(100)
    expect(nextRecord({ link_fail_count: -4 }, ['unknown'], at).link_fail_count).toBe(0)
    expect(Object.keys(nextRecord({ link_fail_count: 0 }, ['ok'], at)).sort()).toStrictEqual(['link_checked_at', 'link_fail_count', 'link_ok'])
  })
  it('a listing\'s links: official then application, once each', () => {
    expect(linkTargets({ official_url: 'https://a.org/x', apply_url: 'https://a.org/apply' })).toStrictEqual(['https://a.org/x', 'https://a.org/apply'])
    expect(linkTargets({ official_url: 'https://a.org/x', apply_url: ' https://a.org/x ' })).toStrictEqual(['https://a.org/x'])
    expect(linkTargets({ official_url: 'https://a.org/x', apply_url: '' })).toStrictEqual(['https://a.org/x'])
    expect(linkTargets({ official_url: null, apply_url: 7 })).toStrictEqual([])
  })
})

describe('one run', () => {
  const row = (n: number, o: Partial<DueRow> = {}): DueRow => ({ id: `id-${n}`, official_url: `https://a.org/p${n}`, apply_url: '', link_fail_count: 0, ...o })
  function store(rows: DueRow[], failFor: string[] = []) {
    const saved: Record<string, LinkRecord> = {}
    const asked: [string, number][] = []
    const s: CheckStore = {
      due: async (before, limit) => { asked.push([before, limit]); return rows.slice(0, limit) },
      record: async (id, v) => { if (failFor.includes(id)) throw new Error('write'); saved[id] = v },
    }
    return { s, saved, asked }
  }
  it('checks the due listings and records each result; asks for listings last checked over 30 days ago', async () => {
    const now = Date.parse('2027-01-05T04:23:00Z')
    const { s, saved, asked } = store([row(1), row(2, { apply_url: 'https://a.org/missing', link_fail_count: 1 }), row(3, { official_url: 'https://a.org/403' }), row(4)], ['id-4'])
    const d = net({ 'https://a.org/p1': { status: 200 }, 'https://a.org/p2': { status: 200 }, 'https://a.org/403': { status: 403 }, 'https://a.org/p4': { status: 200 } })
    const sum = await runLinkCheck(s, d, () => now)
    expect(sum).toStrictEqual({ due: 4, checked: 3, ok: 1, broken: 1, unknown: 1, failed: 1, more: false, suspect: false })
    expect(saved['id-1']).toStrictEqual({ link_ok: true, link_fail_count: 0, link_checked_at: '2027-01-05T04:23:00.000Z' })
    expect(saved['id-2']).toStrictEqual({ link_ok: false, link_fail_count: 2, link_checked_at: '2027-01-05T04:23:00.000Z' })
    expect(saved['id-3'].link_ok).toBeNull()
    expect(asked).toStrictEqual([[new Date(now - LINK_RECHECK_DAYS * 86_400_000).toISOString(), LINK_BATCH + 1]])
    expect(LINK_RECHECK_DAYS).toBe(30)
  })
  it('at most one batch per run, and no new listing once the time budget is spent', async () => {
    const many = Array.from({ length: LINK_BATCH + 5 }, (_, i) => row(i))
    const a = store(many)
    const allOk = Object.fromEntries(many.map(r => [r.official_url, { status: 200 } as Page]))
    const sum = await runLinkCheck(a.s, net(allOk), () => 0)
    expect(sum.due).toBe(LINK_BATCH)
    expect(sum.checked).toBe(LINK_BATCH)
    expect(sum.more).toBe(true)
    let t = 0
    const b = store(many)
    const late = await runLinkCheck(b.s, net(allOk), () => { t += LINK_BUDGET_MS / 3; return t })
    expect(late.checked).toBeLessThan(LINK_BATCH)
    expect(late.checked).toBeGreaterThan(0)
    expect(late.more).toBe(true)
  })
  it('our own fault is never blamed on the providers: no name service → the run stops before any check', async () => {
    const { s: st, saved } = store([row(1), row(2)])
    for (const hosts of [{ [LINK_CONTROL_HOST]: 'ENOTFOUND' as const }, { [LINK_CONTROL_HOST]: [] as string[] }, { [LINK_CONTROL_HOST]: ['10.0.0.1'] }]) {
      const d = net({}, hosts)
      await expect(runLinkCheck(st, d, () => 0)).rejects.toMatchObject({ code: 'CONTROL' })
      expect(d.asked).toStrictEqual([])
    }
    expect(saved).toStrictEqual({})
  })
  it('most of a run broken at once is suspect: nothing is recorded, the listings are tried again next run', async () => {
    const five = [1, 2, 3, 4, 5].map(n => row(n))
    const a = store(five)
    // three of five answer 404
    const sum = await runLinkCheck(a.s, net({ 'https://a.org/p1': { status: 200 }, 'https://a.org/p2': { status: 200 } }), () => 0)
    expect(sum).toStrictEqual({ due: 5, checked: 0, ok: 0, broken: 0, unknown: 0, failed: 0, more: true, suspect: true })
    expect(a.saved).toStrictEqual({})
    // two of five: recorded as usual
    const b = store(five)
    const fine = await runLinkCheck(b.s, net({ 'https://a.org/p1': { status: 200 }, 'https://a.org/p2': { status: 200 }, 'https://a.org/p3': { status: 200 } }), () => 0)
    expect(fine).toMatchObject({ checked: 5, ok: 3, broken: 2, suspect: false })
    // under five listings a broken majority is still recorded (a small list cannot tell)
    const c = store(five.slice(0, LINK_SUSPECT_MIN - 1))
    expect(await runLinkCheck(c.s, net({}), () => 0)).toMatchObject({ checked: 4, broken: 4, suspect: false })
  })
  it('a failed first read throws (the route answers 500)', async () => {
    await expect(runLinkCheck({ due: async () => { throw new Error('read') }, record: async () => {} }, net({}))).rejects.toThrow('read')
  })
})

describe('the cron route /api/cron/check-scholarships', () => {
  const call = (auth?: string) => GET(new NextRequest('https://x.test/api/cron/check-scholarships', { headers: auth ? { authorization: auth } : {} }))
  // SC-5: the route's weekly reminder runs on Mondays (London); these tests run on a fixed Tuesday so they never depend on the real day (L693).
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2027-01-05T04:23:00Z')) })
  afterEach(() => { vi.useRealTimers() })
  it('503 without CRON_SECRET, 401 with a wrong one, and reads nothing either time', async () => {
    vi.stubEnv('CRON_SECRET', '')
    expect((await call('Bearer s')).status).toBe(503)
    vi.stubEnv('CRON_SECRET', 'right')
    expect((await call()).status).toBe(401)
    expect((await call('Bearer wrong')).status).toBe(401)
    expect(H.calls).toStrictEqual([])
  })
  it('reads only PUBLISHED listings that are due, oldest first, through the cron client; nothing due → nothing written', async () => {
    vi.stubEnv('CRON_SECRET', 'right')
    const res = await call('Bearer right')
    expect(res.status).toBe(200)
    expect(await res.json()).toStrictEqual({ due: 0, checked: 0, ok: 0, broken: 0, unknown: 0, failed: 0, more: false, suspect: false, reminder: 'not-today' })
    expect(H.calls).toStrictEqual([
      ['select', 'cron', 'scholarships', 'id, official_url, apply_url, link_fail_count, page_fingerprint_reviewed'],
      ['eq', 'status', 'published'],
      ['or', 'link_checked_at.is.null,link_checked_at.lt.<time>'],
      ['order', 'link_checked_at', { ascending: true, nullsFirst: true }],
      ['limit', LINK_BATCH + 1],
    ])
  })
  it('a failed read → 500 with no detail, reported once by its short code', async () => {
    vi.stubEnv('CRON_SECRET', 'right')
    H.failRead = true
    const res = await call('Bearer right')
    expect(res.status).toBe(500)
    expect(await res.json()).toStrictEqual({ error: 'Cron run failed' })
    expect(H.reports).toStrictEqual(['scholarship link check run failed'])
  })
  it('no name service → 500 before anything is read or written', async () => {
    vi.stubEnv('CRON_SECRET', 'right')
    H.dnsFails = true
    const res = await call('Bearer right')
    expect(res.status).toBe(500)
    expect(H.calls).toStrictEqual([])
    expect(H.reports).toStrictEqual(['scholarship link check run failed'])
  })
  it('the write changes only the link record, only while the listing is published', () => {
    const route = read('app/api/cron/check-scholarships/route.ts')
    expect(route).toContain(".update(values).eq('id', id).eq('status', 'published')")
    for (const never of ['updated_at', 'last_checked_at', "status: '", '.delete(', '.insert(', 'published_at']) expect(route, never).not.toContain(never)
    expect(route).toContain("getServerSupabase('cron')")
    expect(read('vercel.json')).toContain('{ "path": "/api/cron/check-scholarships", "schedule": "23 4 * * *" }')
  })
})

describe('needs attention', () => {
  const base = { status: 'published' as const, linkOk: null, linkFailCount: 0, deadline: null, recurring: true, usualOpenMonth: null, lastCheckedAt: '2026-12-20T00:00:00+00:00' }
  it('London dates agree with the public pages\' own date', () => {
    for (const t of ['2026-06-30T23:30:00Z', '2026-12-31T23:59:00Z', '2027-03-28T00:59:59Z', '2027-03-28T01:00:00Z', '2027-10-30T23:30:00Z', '2027-10-31T00:59:00Z']) {
      expect(londonDate(new Date(t)), t).toBe(londonToday(new Date(t)))
    }
    expect(londonDateOf('2026-12-20T00:00:00+00:00')).toBe('2026-12-20')
    expect(londonDateOf('2027-06-30T23:30:00Z')).toBe('2027-07-01')
    expect(londonDateOf('nonsense')).toBeNull()
    expect(londonDateOf(null)).toBeNull()
  })
  it('whole calendar months back, the day clamped', () => {
    expect(monthsBefore('2027-06-20', 6)).toBe('2026-12-20')
    expect(monthsBefore('2027-08-31', 6)).toBe('2027-02-28')
    expect(monthsBefore('2028-08-31', 6)).toBe('2028-02-29')
    expect(monthsBefore('2027-01-15', 1)).toBe('2026-12-15')
    expect(monthsBefore('2027-03-31', 13)).toBe('2026-02-28')
  })
  it('nothing for a fresh, healthy listing; never for one that is not published', () => {
    expect(attentionReasons(base, '2026-12-21')).toStrictEqual([])
    for (const status of ['draft', 'pending_review', 'closed', 'archived'] as const) {
      expect(attentionReasons({ ...base, status, linkOk: false, linkFailCount: 9, deadline: '2020-01-01', lastCheckedAt: null }, '2026-12-21')).toStrictEqual([])
    }
  })
  it('a link problem only after two failed checks in a row', () => {
    expect(attentionReasons({ ...base, linkOk: false, linkFailCount: 1 }, '2026-12-21')).toStrictEqual([])
    expect(attentionReasons({ ...base, linkOk: false, linkFailCount: 2 }, '2026-12-21')).toStrictEqual(['link'])
    expect(attentionReasons({ ...base, linkOk: null, linkFailCount: 2 }, '2026-12-21')).toStrictEqual([])
    expect(attentionReasons({ ...base, linkOk: true, linkFailCount: 0 }, '2026-12-21')).toStrictEqual([])
  })
  it('a deadline only once its day has passed', () => {
    expect(attentionReasons({ ...base, deadline: '2027-01-15', lastCheckedAt: '2027-01-01T00:00:00Z' }, '2027-01-15')).toStrictEqual([])
    expect(attentionReasons({ ...base, deadline: '2027-01-15', lastCheckedAt: '2027-01-01T00:00:00Z' }, '2027-01-16')).toStrictEqual(['deadline'])
  })
  it('the usual opening month, until the facts are checked in that month', () => {
    expect(attentionReasons({ ...base, usualOpenMonth: 2, lastCheckedAt: '2027-01-10T00:00:00Z' }, '2027-01-31')).toStrictEqual([])
    expect(attentionReasons({ ...base, usualOpenMonth: 2, lastCheckedAt: '2027-01-10T00:00:00Z' }, '2027-02-01')).toStrictEqual(['opens'])
    expect(attentionReasons({ ...base, usualOpenMonth: 2, lastCheckedAt: '2027-02-03T10:00:00Z' }, '2027-02-20')).toStrictEqual([])
    expect(attentionReasons({ ...base, usualOpenMonth: 2, lastCheckedAt: '2027-02-03T10:00:00Z' }, '2027-03-01')).toStrictEqual([])
    expect(attentionReasons({ ...base, usualOpenMonth: 2, lastCheckedAt: '2027-02-03T10:00:00Z' }, '2028-02-01')).toStrictEqual(['opens', 'stale'])
  })
  it('facts never checked, or not for three months (SC-5, D724: was six)', () => {
    expect(attentionReasons({ ...base, lastCheckedAt: null }, '2026-12-21')).toStrictEqual(['stale'])
    expect(attentionReasons(base, '2027-03-20')).toStrictEqual([])
    expect(attentionReasons(base, '2027-03-21')).toStrictEqual(['stale'])
  })
  it('the link check\'s own health: late when published listings exist and none was checked in 3 days', () => {
    const now = new Date('2027-01-10T12:00:00Z')
    expect(linkCheckHealth([], now)).toStrictEqual({ last: null, late: false, published: 0 })
    expect(linkCheckHealth([{ status: 'draft', linkCheckedAt: null }], now)).toStrictEqual({ last: null, late: false, published: 0 })
    expect(linkCheckHealth([{ status: 'published', linkCheckedAt: null }], now)).toStrictEqual({ last: null, late: true, published: 1 })
    expect(linkCheckHealth([{ status: 'published', linkCheckedAt: '2027-01-08T04:23:00Z' }, { status: 'published', linkCheckedAt: '2026-12-12T04:23:00Z' }], now)).toStrictEqual({ last: '2027-01-08', late: false, published: 2 })
    expect(linkCheckHealth([{ status: 'published', linkCheckedAt: '2027-01-06T04:23:00Z' }], now).late).toBe(true)
  })
})

describe('the admin side', () => {
  it('the admin reads the two new columns; the public reader does not', () => {
    expect(SCHOLARSHIP_ADMIN_COLUMNS).toBe(`${SCHOLARSHIP_COLUMNS}, link_checked_at, link_fail_count, page_fingerprint, page_fingerprint_reviewed`)
    expect(SCHOLARSHIP_COLUMNS).not.toContain('link_checked_at')
    expect(SCHOLARSHIP_COLUMNS).not.toContain('link_fail_count')
    const pub = read('lib/scholarships-public.ts')
    expect(pub).toContain('.select(SCHOLARSHIP_COLUMNS)')
    expect(pub).not.toContain('SCHOLARSHIP_ADMIN_COLUMNS')
    const http = read('lib/scholarships-http.ts')
    expect(http.split('SCHOLARSHIP_ADMIN_COLUMNS')).toHaveLength(6)
    expect(http).not.toMatch(/[^_]SCHOLARSHIP_COLUMNS/)
  })
  it('a row without the new columns still reads (never checked, no failures)', () => {
    const r = { id: 'a', slug: 'a', status: 'published', destination_region: 'europe' }
    expect(scholarshipFromRow(r)).toMatchObject({ linkCheckedAt: null, linkFailCount: 0 })
    expect(scholarshipFromRow({ ...r, link_checked_at: '2027-01-05T04:23:00+00:00', link_fail_count: 2 })).toMatchObject({ linkCheckedAt: '2027-01-05T04:23:00+00:00', linkFailCount: 2 })
    expect(scholarshipFromRow({ ...r, link_fail_count: -1 })).toMatchObject({ linkFailCount: 0 })
    expect(scholarshipFromRow({ ...r, link_fail_count: 1.5 })).toMatchObject({ linkFailCount: 0 })
  })
  it('only the admin\'s own "checked" flag moves the facts date; the link check never does', () => {
    const http = read('lib/scholarships-http.ts')
    expect(http).toContain('if (body.checked === true) {\n    values.last_checked_at = now')
    expect(http.split('last_checked_at')).toHaveLength(2)
    expect(read('lib/scholarships-check.ts')).not.toContain('last_checked_at')
    const screen = read('components/scholarships/ScholarshipsAdmin.tsx')
    expect(screen).toContain("...(checked ? { checked: true } : {})")
    expect(screen).toContain('onClick={() => void save(undefined, true)}')
    for (const bad of ['localStorage', 'sessionStorage', 'document.cookie']) expect(screen).not.toContain(bad)
  })
  it('the words', () => {
    expect(W.attentionFilter).toBe('Needs attention')
    expect(W.attention).toStrictEqual({
      link: 'Link problem — a link did not open on two checks in a row',
      page: 'Official page changed — review it',
      soon: 'Deadline within 30 days — check the dates are still right',
      deadline: 'Deadline passed — add the next round\'s dates',
      ended: 'Deadline passed and it does not run every year — close or archive it',
      opens: 'Usually opens this month — check for new dates',
      stale: 'Facts not checked for 3 months',
    })
    expect(W.linkCheckLine('2027-01-05')).toBe('Links are checked automatically about once a month. Last check: 2027-01-05.')
    expect(W.linkCheckLine(null)).toBe('Links are checked automatically about once a month. No check has run yet.')
    expect(W.markChecked).toBe('Mark facts as checked today')
    expect(W.intro).toContain('A published listing appears on the Scholarships pages at once.')
    expect(W.intro).not.toContain('until the public pages go live')
  })
})

describe('migration 0053 and the scope', () => {
  it('NOT APPLIED when committed, one README row, ASCII, adds two columns and nothing else', () => {
    const M = read('migrations/0053_scholarships_link_check.sql')
    const lines = M.split('\n')
    const s = lines.findIndex(x => /^BEGIN;/.test(x))
    const e = lines.findIndex((x, i) => i > s && /^COMMIT;/.test(x))
    const b = lines.slice(s, e + 1).join('\n')
    expect(M).toContain('NOT APPLIED when this file was committed')
    expect(read('migrations/README.md').split('\n').filter(l => l.startsWith('| `0053_scholarships_link_check.sql` |'))).toHaveLength(1)
    expect(/^[\x20-\x7e\n]*$/.test(M)).toBe(true)
    expect(b.match(/^ALTER TABLE public\.[a-z_]+$/gm)).toEqual(['ALTER TABLE public.scholarships'])
    expect(b).toContain('  ADD COLUMN link_checked_at timestamptz,\n  ADD COLUMN link_fail_count smallint NOT NULL DEFAULT 0,\n  ADD CONSTRAINT scholarships_link_fail_count CHECK (link_fail_count BETWEEN 0 AND 100);')
    expect(b).not.toMatch(/DROP (TABLE|COLUMN|CONSTRAINT)|DELETE FROM|TRUNCATE|GRANT |REVOKE |INSERT INTO|UPDATE public/)
    expect(b).toContain("NOTIFY pgrst, 'reload schema';")
    expect(b).toContain("SELECT 'b|columns_added|2|columns_total|33|rows_unchanged|yes';")
  })
  it('the public pages and their reader are not part of this change; no new environment variable', () => {
    for (const f of ['lib/scholarships-check.ts', 'lib/scholarships-attention.ts', 'app/api/cron/check-scholarships/route.ts']) {
      const t = read(f)
      expect(t.match(/process\.env\.[A-Z_]+/g) ?? [], f).toStrictEqual(f.endsWith('route.ts') ? ['process.env.CRON_SECRET'] : [])
      for (const bad of ['revalidateTag', 'queueIndexNow', 'localStorage', 'document.cookie']) expect(t, `${f} ${bad}`).not.toContain(bad)
    }
    expect(read('.gitignore').split('\n')).toContain('!app/sitemaps/pages.xml/')
  })
})
