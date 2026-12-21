// SC-4 (D691, D714, D715): the link check of the published scholarships.
// Server only. For each listing that is due it asks the provider's own public
// pages (the official link and the application link) whether they still
// answer, and records the result. It NEVER changes a listing's status, text,
// dates or "facts checked" date, and never unpublishes anything: the admin
// decides (the "Needs attention" list).
//
// Safety of the outbound requests: https only, standard port, public host
// names only (never an IP address or an internal name), the host's addresses
// looked up first and refused when any is private, the request then made to
// one of exactly those addresses (SC-5b: the name is not looked up a second
// time), redirects followed by hand (at most 5) with the same rules on every
// hop, a 10 second limit, no cookies, no visitor data. SC-5 (D724): the OFFICIAL page's text (only that page,
// at most 1.5 MB, HTML only) is read to make a short fingerprint, so a change
// on the page can be flagged for review; the text itself is never stored,
// logged or shown. The application link's body is never read.
import { createHash } from 'node:crypto'
import { lookup as dnsLookup } from 'node:dns/promises'
import type { IncomingMessage, RequestOptions } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'
import type { Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { daysAfter, londonDate } from '@/lib/scholarships-attention'

export type LinkOutcome = 'ok' | 'broken' | 'unknown'

export const LINK_TIMEOUT_MS = 10_000
export const LINK_MAX_HOPS = 5
/** Each published listing is checked again after this many days. */
export const LINK_RECHECK_DAYS = 30
/** At most this many listings per run (the rest are due on the next daily run). */
export const LINK_BATCH = 30
/** Listings checked side by side. */
export const LINK_PARALLEL = 4
/** No new listing is started after this much of the run's time. */
export const LINK_BUDGET_MS = 30_000
/** SC-5b: one listing gets at most this long; after that it is recorded as "could not tell", so one slow page can never stop the run. */
export const LINK_LISTING_MS = 20_000
export const LINK_FAIL_COUNT_MAX = 100
/** A name that always exists: if it cannot be looked up, the fault is ours (no name service), not the providers'. */
export const LINK_CONTROL_HOST = 'accountingbody.com'
/** With at least this many listings in a run, more than half "broken" at once is treated as our fault and nothing is recorded. */
export const LINK_SUSPECT_MIN = 5
/** SC-5 (D724): listings near a key date (a deadline within 45 days, or their usual opening month) are checked again after 7 days. */
export const LINK_RECHECK_NEAR_DAYS = 7
export const LINK_NEAR_DEADLINE_DAYS = 45
/** SC-5b: a listing whose official page has no fingerprint yet is tried again after this many days (not daily: some pages never give one). */
export const LINK_RECHECK_NOPRINT_DAYS = 3
/** At most this much of the official page is read for its fingerprint. */
export const PAGE_MAX_BYTES = 1_500_000
export const LINK_USER_AGENT = 'AccountingBodyLinkCheck/1.0 (+https://accountingbody.com/contact)'

const INTERNAL_SUFFIXES = ['.local', '.localhost', '.internal', '.lan', '.home', '.corp', '.intranet', '.test', '.invalid', '.example', '.onion']

/** An address we may ask: https, no sign-in part, standard port, a public-looking host name (never an IP address). */
export function safeLinkUrl(value: string): URL | null {
  let url: URL
  try { url = new URL(value) } catch { return null }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (url.port !== '' && url.port !== '443') return null
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (!host || host.length > 253 || !host.includes('.') || host.startsWith('[') || isIP(host) !== 0) return null
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) return null
  if (/^[0-9.]+$/.test(host) || /^0x/i.test(host)) return null
  if (INTERNAL_SUFFIXES.some(sfx => host.endsWith(sfx))) return null
  return url
}

/** True for an address that is not on the public internet (private, loopback, link-local, carrier NAT, multicast, reserved). */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address)
  if (kind === 4) {
    const [a, b] = address.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
  }
  if (kind === 6) {
    const v = address.toLowerCase()
    if (v === '::' || v === '::1') return true
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPrivateAddress(mapped[1])
    if (v.startsWith('::ffff:')) return true
    return /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('64:ff9b') || v.startsWith('2001:db8')
  }
  return true
}

export type LinkAnswer = { status: number; location: string | null; text?: string | null }

export type LinkDeps = {
  /** The host's addresses; throws an error with code ENOTFOUND when the name does not exist. */
  lookup: (host: string) => Promise<string[]>
  /**
   * One request, never following a redirect; resolves to the status and the
   * Location header. With `read` (SC-5, the official page only), a 2xx HTML
   * answer's text (at most PAGE_MAX_BYTES) comes back as `text`. SC-5b:
   * `addresses` are the host's addresses that were just looked up and
   * checked; the request goes to one of them and nowhere else. SC-5c: with
   * `signal`, the request is dropped as soon as the signal is aborted.
   */
  request: (url: URL, read?: boolean, addresses?: readonly string[], signal?: AbortSignal) => Promise<LinkAnswer>
}

/** How a request is opened (node:https in real use; a stand-in in tests). */
export type OpenRequest = (options: RequestOptions, onResponse: (res: IncomingMessage) => void) => { on: (event: 'error', listener: (e: Error) => void) => unknown; end: () => void; destroy: (e?: Error) => unknown }

const header = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '')

/** Reads at most `max` bytes of a body as UTF-8 text, then lets go of it. Null when the body cannot be read. */
function readCapped(body: Readable, max: number): Promise<string | null> {
  return new Promise(resolve => {
    const parts: Buffer[] = []
    let size = 0
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      body.destroy()
      resolve(ok ? new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(parts, Math.min(size, max))) : null)
    }
    body.on('data', (chunk: Buffer) => {
      parts.push(chunk)
      size += chunk.byteLength
      if (size >= max) finish(true)
    })
    body.on('end', () => finish(true))
    body.on('error', () => finish(false))
    // Closed before its end: a part of a page must never be fingerprinted as the page.
    body.on('close', () => finish(false))
  })
}

/**
 * SC-5b: one GET to ONE already-checked address of the host. The name in the
 * request, in the TLS greeting and in the certificate check stays the host's
 * own; only the look-up is replaced by the given address. Never follows a
 * redirect. Rejects when the address cannot be reached, the time is up or
 * (SC-5c) the caller's signal is aborted.
 */
function requestAt(url: URL, read: boolean, address: string, deadline: number, open: OpenRequest, signal?: AbortSignal): Promise<LinkAnswer> {
  return new Promise((resolve, reject) => {
    const family = isIP(address)
    const left = deadline - Date.now()
    if (family === 0 || left <= 0 || signal?.aborted) { reject(new Error('link request not started')); return }
    let settled = false
    // SC-5c: the timer and the stop listener exist before the request is opened, so an opener that answers in the same tick finds them.
    const live: { request?: ReturnType<OpenRequest> } = {}
    const stop = () => { live.request?.destroy(); done(() => reject(new Error('link request stopped'))) }
    const done = (run: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      run()
    }
    const timer = setTimeout(() => { live.request?.destroy(); done(() => reject(new Error('link request timed out'))) }, left)
    signal?.addEventListener('abort', stop, { once: true })
    const options: RequestOptions & { servername: string } = {
      method: 'GET', protocol: 'https:', host: url.hostname, servername: url.hostname, port: 443, path: `${url.pathname}${url.search}`, agent: false,
      headers: { 'User-Agent': LINK_USER_AGENT, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'en', 'Accept-Encoding': 'gzip, deflate, br' },
      // The pinned look-up: whatever name is asked, the answer is the checked address.
      lookup: ((_host: string, opts: { all?: boolean }, cb: (e: Error | null, a: string | { address: string; family: number }[], f?: number) => void) => {
        // Answered on the next tick, as a real look-up would be (an answer in the same tick breaks the TLS set-up).
        process.nextTick(() => {
          if (opts && opts.all) cb(null, [{ address, family }])
          else cb(null, address, family)
        })
      }) as RequestOptions['lookup'],
    }
    const request = open(options, res => {
      const status = res.statusCode ?? 0
      const location = header(res.headers.location) || null
      const html = /text\/html|application\/xhtml\+xml/i.test(header(res.headers['content-type']))
      if (!(read && status >= 200 && status <= 299 && html)) {
        // Otherwise the body is never read: free the connection at once.
        res.destroy()
        done(() => resolve({ status, location }))
        return
      }
      const coding = header(res.headers['content-encoding']).trim().toLowerCase()
      const unpack = coding === 'gzip' || coding === 'x-gzip' ? createGunzip() : coding === 'br' ? createBrotliDecompress() : coding === 'deflate' ? createInflate() : null
      if (coding !== '' && coding !== 'identity' && unpack === null) {
        res.destroy()
        done(() => resolve({ status, location, text: null }))
        return
      }
      if (unpack) { res.on('error', () => unpack.destroy()); res.pipe(unpack) }
      void readCapped(unpack ?? res, PAGE_MAX_BYTES).then(text => {
        res.destroy()
        done(() => resolve({ status, location, text }))
      })
    })
    live.request = request
    request.on('error', () => done(() => reject(new Error('link request failed'))))
    request.end()
  })
}

/**
 * SC-5b: the request, pinned. The checked addresses are tried one after the
 * other (IPv4 first: not every server of ours can reach IPv6) until one
 * answers, inside one 10 second limit for the whole exchange.
 */
export async function pinnedRequest(url: URL, read: boolean, addresses: readonly string[], open: OpenRequest = httpsRequest as unknown as OpenRequest, signal?: AbortSignal): Promise<LinkAnswer> {
  const order = [...addresses.filter(a => isIP(a) === 4), ...addresses.filter(a => isIP(a) === 6)].slice(0, 4)
  if (order.length === 0) throw new Error('link request has no address')
  const deadline = Date.now() + LINK_TIMEOUT_MS
  let last: unknown = new Error('link request failed')
  for (const address of order) {
    if (signal?.aborted) break
    try {
      return await requestAt(url, read, address, deadline, open, signal)
    } catch (e) {
      last = e
    }
  }
  throw last
}

export const realLinkDeps: LinkDeps = {
  lookup: async host => (await dnsLookup(host, { all: true })).map(a => a.address),
  request: (url, read = false, addresses = [], signal) => pinnedRequest(url, read, addresses, undefined, signal),
}

const errCode = (e: unknown): string => (typeof e === 'object' && e !== null && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : '')

/**
 * One link: ok (a 2xx answer after at most 5 hops), broken (404, 410, or the
 * host name does not exist), unknown (anything else: a site that refuses
 * robots, a busy or failing server, a timeout, an address we may not ask).
 * Never throws.
 */
export async function checkLink(value: string, deps: LinkDeps = realLinkDeps, signal?: AbortSignal): Promise<LinkOutcome> {
  return (await followLink(value, deps, false, signal)).outcome
}

/** SC-5: the official page — its outcome and, when it opened as HTML, its fingerprint (null otherwise). */
export async function checkPage(value: string, deps: LinkDeps = realLinkDeps, signal?: AbortSignal): Promise<{ outcome: LinkOutcome; fingerprint: string | null }> {
  const r = await followLink(value, deps, true, signal)
  return { outcome: r.outcome, fingerprint: r.outcome === 'ok' && r.text ? pageFingerprint(r.text) : null }
}

const BLOCK_NAMES = ['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'head'] as const
const BLOCK_CLOSERS = /<\/(script|style|noscript|template|svg|iframe|head)\s*>/gi
const isWordCode = (c: number): boolean => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || c === 95 || (c >= 97 && c <= 122)

/** The index in BLOCK_NAMES of the block name that starts at `at` (ASCII letters in either case, then a word boundary), or -1. */
function blockNameAt(s: string, at: number): number {
  for (let n = 0; n < BLOCK_NAMES.length; n++) {
    const name = BLOCK_NAMES[n]
    let k = 0
    while (k < name.length) {
      const c = s.charCodeAt(at + k)
      if ((c >= 65 && c <= 90 ? c + 32 : c) !== name.charCodeAt(k)) break
      k++
    }
    if (k === name.length && !isWordCode(s.charCodeAt(at + k))) return n
  }
  return -1
}

/** Comments out: every "<!--" up to the next "-->" becomes a space. One pass. */
function dropComments(s: string): string {
  const out: string[] = []
  let pos = 0
  for (;;) {
    const open = s.indexOf('<!--', pos)
    if (open < 0) break
    const close = s.indexOf('-->', open + 4)
    if (close < 0) break // no later comment can close either
    out.push(s.slice(pos, open), ' ')
    pos = close + 3
  }
  out.push(s.slice(pos))
  return out.join('')
}

/** Script, style and the other unseen blocks out: an opening "<name" up to the next closing tag of the same name becomes a space. One pass. */
function dropBlocks(s: string): string {
  // Every closing tag, found once, per name, in page order.
  const closers: { start: number; end: number }[][] = BLOCK_NAMES.map(() => [])
  BLOCK_CLOSERS.lastIndex = 0
  for (let m = BLOCK_CLOSERS.exec(s); m !== null; m = BLOCK_CLOSERS.exec(s)) {
    closers[blockNameAt(m[0], 2)].push({ start: m.index, end: m.index + m[0].length })
  }
  const next = BLOCK_NAMES.map(() => 0)
  const out: string[] = []
  let pos = 0
  let at = s.indexOf('<', 0)
  while (at >= 0) {
    const n = blockNameAt(s, at + 1)
    if (n >= 0) {
      const list = closers[n]
      const from = at + 1 + BLOCK_NAMES[n].length
      while (next[n] < list.length && list[next[n]].start < from) next[n]++
      if (next[n] < list.length) {
        out.push(s.slice(pos, at), ' ')
        pos = list[next[n]].end
        at = s.indexOf('<', pos)
        continue
      }
    }
    at = s.indexOf('<', at + 1)
  }
  out.push(s.slice(pos))
  return out.join('')
}

/** Tags out: every "<" up to the next ">" becomes a space. One pass. */
function dropTags(s: string): string {
  const out: string[] = []
  let pos = 0
  for (;;) {
    const open = s.indexOf('<', pos)
    if (open < 0) break
    const close = s.indexOf('>', open + 1)
    if (close < 0) break // no later "<" can close either
    out.push(s.slice(pos, open), ' ')
    pos = close + 1
  }
  out.push(s.slice(pos))
  return out.join('')
}

/**
 * The fingerprint of a page's visible text: scripts, styles, hidden parts,
 * comments and tags removed, a few common entities decoded, white space
 * collapsed; then the first 32 hex characters of its SHA-256. Two visits that
 * show the same text give the same fingerprint; attributes and tokens inside
 * tags (nonces, session ids, tracking parameters) never count.
 *
 * SC-5b: the three removals are single passes whose time grows in step with
 * the page's size, whatever the page holds (a broken page with thousands of
 * unclosed "<!--", "<script" or "<" used to take minutes). The result is the
 * same as before on every page, so stored fingerprints stay valid.
 */
export function pageFingerprint(html: string): string {
  const text = dropTags(dropBlocks(dropComments(html)))
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 32)
}

async function followLink(value: string, deps: LinkDeps, read: boolean, signal?: AbortSignal): Promise<{ outcome: LinkOutcome; text: string | null }> {
  const done = (outcome: LinkOutcome, text: string | null = null) => ({ outcome, text })
  let url = safeLinkUrl(value)
  for (let hop = 0; url !== null && hop <= LINK_MAX_HOPS; hop++) {
    // SC-5c: stopped by the listing's time limit - no further look-up or request.
    if (signal?.aborted) return done('unknown')
    let addresses: string[]
    try {
      addresses = await deps.lookup(url.hostname)
    } catch (e) {
      return done(errCode(e) === 'ENOTFOUND' ? 'broken' : 'unknown')
    }
    if (addresses.length === 0 || addresses.some(isPrivateAddress)) return done('unknown')
    let answer: LinkAnswer
    try {
      answer = await deps.request(url, read, addresses, signal)
    } catch {
      return done('unknown')
    }
    const { status, location } = answer
    if (status >= 200 && status <= 299) return done('ok', typeof answer.text === 'string' ? answer.text : null)
    if (status === 404 || status === 410) return done('broken')
    if ([301, 302, 303, 307, 308].includes(status) && location) {
      let next: URL | null = null
      try { next = safeLinkUrl(new URL(location, url).toString()) } catch { next = null }
      url = next
      continue
    }
    return done('unknown')
  }
  return done('unknown')
}

/** A listing's result from its links: any broken → false; every one ok → true; otherwise null (could not tell). */
export function listingLinkOk(outcomes: readonly LinkOutcome[]): boolean | null {
  if (outcomes.includes('broken')) return false
  return outcomes.length > 0 && outcomes.every(o => o === 'ok') ? true : null
}

/** The distinct links of a listing (official first). */
export function linkTargets(row: { official_url?: unknown; apply_url?: unknown }): string[] {
  const list = [row.official_url, row.apply_url].filter((v): v is string => typeof v === 'string' && v.trim() !== '').map(v => v.trim())
  return Array.from(new Set(list))
}

export type DueRow = { id: string; official_url: string; apply_url: string; link_fail_count: number; page_fingerprint_reviewed?: string | null }
export type LinkRecord = { link_ok: boolean | null; link_fail_count: number; link_checked_at: string; page_fingerprint?: string; page_fingerprint_reviewed?: string }
/** SC-5: when a listing near a key date is due again (London calendar dates; month 1-12). */
export type NearDue = { before: string; today: string; deadlineUntil: string; month: number; noPrintBefore: string }
export type CheckStore = {
  /**
   * Published listings never checked or last checked before `before`, plus
   * (SC-5) those near a key date last checked before `near.before`; oldest
   * first. Throws on a failed read.
   */
  due: (before: string, limit: number, near?: NearDue) => Promise<DueRow[]>
  /**
   * Records one listing's result (only while it is still published). Throws
   * on a failed write; resolves to false when no listing was changed (SC-5b:
   * it was unpublished or removed during the run), which is not counted.
   */
  record: (id: string, values: LinkRecord) => Promise<boolean | void>
}
export type CheckSummary = { due: number; checked: number; ok: number; broken: number; unknown: number; failed: number; more: boolean; suspect: boolean }

/** What to store for a listing after its links were tried. */
export function nextRecord(row: Pick<DueRow, 'link_fail_count' | 'page_fingerprint_reviewed'>, outcomes: readonly LinkOutcome[], at: string, fingerprint: string | null = null): LinkRecord {
  const ok = listingLinkOk(outcomes)
  const before = Number.isInteger(row.link_fail_count) && row.link_fail_count > 0 ? row.link_fail_count : 0
  const count = ok === false ? Math.min(before + 1, LINK_FAIL_COUNT_MAX) : ok === true ? 0 : before
  const record: LinkRecord = { link_ok: ok, link_fail_count: count, link_checked_at: at }
  // SC-5: a page that could not be read keeps its last fingerprint; the first fingerprint ever taken is also the reviewed one (no flag on day one).
  if (fingerprint !== null) {
    record.page_fingerprint = fingerprint
    if (!row.page_fingerprint_reviewed) record.page_fingerprint_reviewed = fingerprint
  }
  return record
}

/**
 * One run: the due listings, a few side by side, until the batch or the time
 * budget ends; then the results are recorded. Two guards against blaming the
 * providers for a fault on our side: the run stops before any check when our
 * own site's name cannot be looked up (throws, code CONTROL), and when most
 * of a run's listings look broken at once nothing is recorded (`suspect`) —
 * they are simply tried again on the next run. A listing whose write fails is
 * counted and left for the next run; the run throws only when the control
 * look-up or the first read fails. SC-5b: each listing has its own time
 * limit (`listingMs`); a listing that passes it is recorded as "could not
 * tell" and its late answers are ignored; SC-5c: its requests still on the
 * way are dropped at that moment (a stop signal), not left to run on.
 */
/** SC-5: the near-key-date rule for a run starting at `now` (London calendar). */
export function nearDue(now: number): NearDue {
  const today = londonDate(new Date(now))
  return {
    before: new Date(now - LINK_RECHECK_NEAR_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    today,
    deadlineUntil: daysAfter(today, LINK_NEAR_DEADLINE_DAYS),
    month: Number(today.slice(5, 7)),
    noPrintBefore: new Date(now - LINK_RECHECK_NOPRINT_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  }
}

export async function runLinkCheck(store: CheckStore, deps: LinkDeps = realLinkDeps, clock: () => number = () => Date.now(), listingMs: number = LINK_LISTING_MS): Promise<CheckSummary> {
  const started = clock()
  let control: string[] = []
  try { control = await deps.lookup(LINK_CONTROL_HOST) } catch { control = [] }
  if (control.length === 0 || control.some(isPrivateAddress)) throw Object.assign(new Error('link check control failed'), { code: 'CONTROL' })
  const before = new Date(started - LINK_RECHECK_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const rows = await store.due(before, LINK_BATCH + 1, nearDue(started))
  const batch = rows.slice(0, LINK_BATCH)
  const sum: CheckSummary = { due: batch.length, checked: 0, ok: 0, broken: 0, unknown: 0, failed: 0, more: rows.length > LINK_BATCH, suspect: false }
  const results: { id: string; values: LinkRecord }[] = []
  for (let i = 0; i < batch.length; i += LINK_PARALLEL) {
    if (clock() - started > LINK_BUDGET_MS) { sum.more = true; break }
    await Promise.all(batch.slice(i, i + LINK_PARALLEL).map(async row => {
      // SC-5: the official link is read for its fingerprint; any other link is only tried.
      const targets = linkTargets(row)
      const official = row.official_url.trim()
      const stop = new AbortController()
      const work = (async (): Promise<{ outcomes: LinkOutcome[]; fingerprint: string | null }> => {
        let fingerprint: string | null = null
        const outcomes = await Promise.all(targets.map(async u => {
          if (u !== official) return checkLink(u, deps, stop.signal)
          const page = await checkPage(u, deps, stop.signal)
          fingerprint = page.fingerprint
          return page.outcome
        }))
        return { outcomes, fingerprint }
      })().catch(() => null)
      // SC-5b: the listing's own time limit. Whichever ends first counts; a late answer is dropped.
      let timer: ReturnType<typeof setTimeout> | undefined
      const limit = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), listingMs) })
      const done = await Promise.race([work, limit])
      if (timer !== undefined) clearTimeout(timer)
      // SC-5c: time is up (or the work failed): drop whatever is still on the way.
      if (!done) stop.abort()
      const at = new Date(clock()).toISOString()
      results.push({ id: row.id, values: done ? nextRecord(row, done.outcomes, at, done.fingerprint) : nextRecord(row, ['unknown'], at) })
    }))
  }
  const broken = results.filter(r => r.values.link_ok === false).length
  if (results.length >= LINK_SUSPECT_MIN && broken * 2 > results.length) {
    sum.suspect = true
    sum.more = true
    return sum
  }
  for (const { id, values } of results) {
    try {
      if ((await store.record(id, values)) === false) continue
      sum.checked++
      if (values.link_ok === true) sum.ok++
      else if (values.link_ok === false) sum.broken++
      else sum.unknown++
    } catch {
      sum.failed++
    }
  }
  return sum
}
