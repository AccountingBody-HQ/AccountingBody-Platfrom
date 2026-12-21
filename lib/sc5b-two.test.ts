// SC-5b (D732, D733): the request goes to the address that was checked and
// nowhere else; one listing can never stop the run; a listing with no
// fingerprint is due again after 3 days; a result that changed no listing is
// not counted. No network at all: a stand-in opener plays the providers'
// sites, answering only to the address the real code pinned.
import type { IncomingMessage } from 'node:http'
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import {
  LINK_BUDGET_MS, LINK_LISTING_MS, LINK_RECHECK_NOPRINT_DAYS, LINK_TIMEOUT_MS, LINK_USER_AGENT, PAGE_MAX_BYTES,
  nearDue, pageFingerprint, pinnedRequest, runLinkCheck, type CheckStore, type DueRow, type LinkDeps, type LinkRecord, type OpenRequest,
} from '@/lib/scholarships-check'

type Asked = Parameters<OpenRequest>[0]
type Page = { status: number; headers: Record<string, string>; body: Buffer }
const html = (text: string): Page => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: Buffer.from(text) })
const PAGES: Record<string, Page | 'silent'> = {
  '/moved': { status: 301, headers: { location: '/x', 'content-type': 'text/html' }, body: Buffer.from('<p>moved</p>') },
  '/page': html('<p>Deadline: 1 Feb 2027</p>'),
  '/big': html(`<p>${'a'.repeat(PAGE_MAX_BYTES + 50_000)}</p>`),
  '/gzip': { status: 200, headers: { 'content-type': 'text/html', 'content-encoding': 'gzip' }, body: gzipSync('<p>Packed page</p>') },
  '/odd': { status: 200, headers: { 'content-type': 'text/html', 'content-encoding': 'zstd' }, body: Buffer.from('????') },
  '/file.pdf': { status: 200, headers: { 'content-type': 'application/pdf' }, body: Buffer.from('%PDF') },
  '/silent': 'silent',
}
const asked: Asked[] = []
const pinnedTo: string[] = []
let bodiesRead = 0

/** The address a request's pinned look-up answers with (asked the way Node asks it). */
const pinOf = (options: Asked): Promise<string> => new Promise(resolve => {
  (options.lookup as unknown as (h: string, o: { all?: boolean }, cb: (e: Error | null, a: string) => void) => void)(String(options.host), {}, (_e, a) => resolve(a))
})

/** A stand-in for node:https: the site answers only at 127.0.0.1; any other address "cannot be reached". */
const open: OpenRequest = (options, onResponse) => {
  let fail: (e: Error) => void = () => {}
  return {
    on: (_event, listener) => { fail = listener; return undefined },
    end: () => {
      void pinOf(options).then(address => {
        asked.push(options)
        pinnedTo.push(address)
        if (address !== '127.0.0.1') { fail(new Error('unreachable')); return }
        const page = PAGES[String(options.path).split('?')[0]] ?? { status: 404, headers: { 'content-type': 'text/html' }, body: Buffer.from('<p>none</p>') }
        if (page === 'silent') return // never answers
        const chunks: Buffer[] = []
        for (let at = 0; at < page.body.length; at += 65_536) chunks.push(page.body.subarray(at, at + 65_536))
        const body = Readable.from(chunks, { objectMode: false })
        body.once('data', () => { bodiesRead++ })
        onResponse(Object.assign(body, { statusCode: page.status, headers: page.headers }) as unknown as IncomingMessage)
      })
    },
    destroy: () => undefined,
  }
}
const LOCAL = ['127.0.0.1']
const reset = () => { asked.length = 0; pinnedTo.length = 0; bodiesRead = 0 }

describe('SC-5b: the request goes to the checked address', () => {
  it('one GET to the given address under the site\'s own name, https on port 443, the name in the TLS greeting; no cookies', async () => {
    reset()
    // "official.example" does not exist anywhere: the request can only arrive because the look-up is pinned.
    const r = await pinnedRequest(new URL('https://official.example/moved?round=2027'), false, LOCAL, open)
    expect(r).toStrictEqual({ status: 301, location: '/x' })
    expect(pinnedTo).toStrictEqual(['127.0.0.1'])
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ method: 'GET', protocol: 'https:', host: 'official.example', servername: 'official.example', port: 443, path: '/moved?round=2027', agent: false })
    const headers = asked[0].headers as Record<string, string>
    expect(headers['User-Agent']).toBe(LINK_USER_AGENT)
    expect(Object.keys(headers).some(k => /cookie|authorization|referer/i.test(k))).toBe(false)
    // A redirect is not followed and its body is not read.
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(bodiesRead).toBe(0)
  })
  it('the pinned look-up answers on a later tick, in both forms Node asks for', async () => {
    reset()
    await pinnedRequest(new URL('https://official.example/page'), false, LOCAL, open)
    const lookup = asked[0].lookup as unknown as (h: string, o: { all?: boolean }, cb: (e: Error | null, a: unknown, f?: number) => void) => void
    let sync = true
    const one = await new Promise<unknown[]>(resolve => { lookup('anything.example', {}, (e, a, f) => resolve([e, a, f, sync])); sync = false })
    expect(one).toStrictEqual([null, '127.0.0.1', 4, false])
    const all = await new Promise<unknown[]>(resolve => lookup('anything.example', { all: true }, (e, a) => resolve([e, a])))
    expect(all).toStrictEqual([null, [{ address: '127.0.0.1', family: 4 }]])
  })
  it('an HTML page is read only when asked, at most the cap; a file is never read', async () => {
    reset()
    expect(await pinnedRequest(new URL('https://official.example/page'), true, LOCAL, open)).toStrictEqual({ status: 200, location: null, text: '<p>Deadline: 1 Feb 2027</p>' })
    expect(bodiesRead).toBe(1)
    expect(await pinnedRequest(new URL('https://official.example/page'), false, LOCAL, open)).toStrictEqual({ status: 200, location: null })
    expect(await pinnedRequest(new URL('https://official.example/file.pdf'), true, LOCAL, open)).toStrictEqual({ status: 200, location: null })
    expect(await pinnedRequest(new URL('https://official.example/none'), true, LOCAL, open)).toStrictEqual({ status: 404, location: null })
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(bodiesRead).toBe(1)
    const big = await pinnedRequest(new URL('https://official.example/big'), true, LOCAL, open)
    expect((big.text ?? '').length).toBe(PAGE_MAX_BYTES)
    expect((big.text ?? '').startsWith('<p>aaa')).toBe(true)
  })
  it('a packed page is unpacked; a packing we do not know gives no text (so no fingerprint), never a wrong one', async () => {
    expect(await pinnedRequest(new URL('https://official.example/gzip'), true, LOCAL, open)).toStrictEqual({ status: 200, location: null, text: '<p>Packed page</p>' })
    expect(await pinnedRequest(new URL('https://official.example/odd'), true, LOCAL, open)).toStrictEqual({ status: 200, location: null, text: null })
  })
  it('IPv4 first; an address that cannot be reached is skipped; no address at all is refused', async () => {
    reset()
    const r = await pinnedRequest(new URL('https://official.example/page'), false, ['2001:db8::1', '192.0.2.7', '127.0.0.1'], open)
    expect(r.status).toBe(200)
    expect(pinnedTo).toStrictEqual(['192.0.2.7', '127.0.0.1']) // IPv4 before IPv6; the first one failed, the second answered
    await expect(pinnedRequest(new URL('https://official.example/page'), false, ['192.0.2.7'], open)).rejects.toThrow('link request failed')
    await expect(pinnedRequest(new URL('https://official.example/page'), false, [], open)).rejects.toThrow('link request has no address')
    await expect(pinnedRequest(new URL('https://official.example/page'), false, ['official.example'], open)).rejects.toThrow('link request has no address')
  })
  it('a site that never answers is given up after 10 seconds', async () => {
    vi.useFakeTimers()
    try {
      const pending = pinnedRequest(new URL('https://official.example/silent'), true, LOCAL, open)
      const outcome = expect(pending).rejects.toThrow('link request timed out')
      await vi.advanceTimersByTimeAsync(LINK_TIMEOUT_MS + 1)
      await outcome
      expect(LINK_TIMEOUT_MS).toBe(10_000)
    } finally {
      vi.useRealTimers()
    }
  })
  it('the check hands the request exactly the addresses it looked up', () => {
    const src = readFileSync('lib/scholarships-check.ts', 'utf8')
    expect(src).toContain('answer = await deps.request(url, read, addresses, signal)')
    expect(src).toContain('request: (url, read = false, addresses = [], signal) => pinnedRequest(url, read, addresses, undefined, signal)')
    expect(src).not.toContain('fetch(')
  })
})

describe('SC-5b: one listing can never stop the run', () => {
  const PUBLIC_IP = ['93.184.216.34']
  const row = (n: number, o: Partial<DueRow> = {}): DueRow => ({ id: `id-${n}`, official_url: `https://a.org/p${n}`, apply_url: '', link_fail_count: 2, ...o })
  it('a listing that passes its time limit is recorded as "could not tell"; the others are recorded as usual; its late answer is dropped', async () => {
    const saved: Record<string, LinkRecord> = {}
    const store: CheckStore = { due: async (_b, limit) => [row(1), row(2), row(3)].slice(0, limit), record: async (id, v) => { saved[id] = v } }
    let release: () => void = () => {}
    const stuck = new Promise<void>(resolve => { release = resolve })
    const deps: LinkDeps = {
      lookup: async () => PUBLIC_IP,
      request: async (url, read) => {
        if (url.pathname === '/p2') await stuck
        return { status: 200, location: null, ...(read ? { text: `<p>${url.pathname}</p>` } : {}) }
      },
    }
    const sum = await runLinkCheck(store, deps, () => Date.parse('2027-01-05T04:23:00Z'), 40)
    expect(sum).toStrictEqual({ due: 3, checked: 3, ok: 2, broken: 0, unknown: 1, failed: 0, more: false, suspect: false })
    expect(saved['id-2']).toStrictEqual({ link_ok: null, link_fail_count: 2, link_checked_at: '2027-01-05T04:23:00.000Z' })
    expect(saved['id-1']).toStrictEqual({ link_ok: true, link_fail_count: 0, link_checked_at: '2027-01-05T04:23:00.000Z', page_fingerprint: pageFingerprint('<p>/p1</p>'), page_fingerprint_reviewed: pageFingerprint('<p>/p1</p>') })
    release()
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(saved['id-2'].link_ok).toBeNull()
    expect(Object.keys(saved)).toHaveLength(3)
  })
  it('a request that throws something odd is "could not tell", never a stopped run', async () => {
    const saved: Record<string, LinkRecord> = {}
    const store: CheckStore = { due: async () => [row(1)], record: async (id, v) => { saved[id] = v } }
    const deps: LinkDeps = { lookup: async h => { if (h === 'a.org') throw 'odd'; return PUBLIC_IP }, request: async () => ({ status: 200, location: null }) }
    const sum = await runLinkCheck(store, deps, () => 0, 40)
    expect(sum.unknown).toBe(1)
    expect(saved['id-1'].link_ok).toBeNull()
  })
  it('the limits leave room inside the route\'s 60 seconds', () => {
    expect(LINK_LISTING_MS).toBe(20_000)
    expect(LINK_BUDGET_MS).toBe(30_000)
    expect(LINK_BUDGET_MS + LINK_LISTING_MS).toBeLessThanOrEqual(50_000)
    expect(readFileSync('app/api/cron/check-scholarships/route.ts', 'utf8')).toContain('export const maxDuration = 60')
  })
  it('a result that changed no listing (unpublished during the run) is not counted', async () => {
    const store: CheckStore = { due: async () => [row(1), row(2)], record: async id => id !== 'id-2' }
    const deps: LinkDeps = { lookup: async () => PUBLIC_IP, request: async () => ({ status: 200, location: null }) }
    const sum = await runLinkCheck(store, deps, () => 0, 40)
    expect(sum).toMatchObject({ due: 2, checked: 1, ok: 1, failed: 0 })
    const route = readFileSync('app/api/cron/check-scholarships/route.ts', 'utf8')
    expect(route).toContain(".update(values).eq('id', id).eq('status', 'published').select('id')")
    expect(route).toContain('return Array.isArray(data) && data.length > 0')
  })
})

describe('SC-5b: the page watch starts within days for listings that have no fingerprint yet', () => {
  it('such a listing is due again 3 days after its last check', () => {
    expect(LINK_RECHECK_NOPRINT_DAYS).toBe(3)
    expect(nearDue(Date.parse('2026-12-24T04:23:00Z')).noPrintBefore).toBe('2026-12-21T04:23:00.000Z')
    const route = readFileSync('app/api/cron/check-scholarships/route.ts', 'utf8')
    expect(route).toContain(',and(page_fingerprint.is.null,link_checked_at.lt.${near.noPrintBefore})')
    // Never "always due": a page that never gives a fingerprint would be asked every day for ever.
    expect(route.split('page_fingerprint.is.null')).toHaveLength(2)
    expect(route).toContain('.or(`link_checked_at.is.null,link_checked_at.lt.${before}${nearRule}`)')
  })
})
