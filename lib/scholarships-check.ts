// SC-4 (D691, D714, D715): the link check of the published scholarships.
// Server only. For each listing that is due it asks the provider's own public
// pages (the official link and the application link) whether they still
// answer, and records the result. It NEVER changes a listing's status, text,
// dates or "facts checked" date, and never unpublishes anything: the admin
// decides (the "Needs attention" list).
//
// Safety of the outbound requests: https only, standard port, public host
// names only (never an IP address or an internal name), the host's addresses
// looked up first and refused when any is private, redirects followed by hand
// (at most 5) with the same rules on every hop, a 10 second limit, no cookies,
// no visitor data, and the answer's body is never read, stored or shown.
import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'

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
export const LINK_BUDGET_MS = 40_000
export const LINK_FAIL_COUNT_MAX = 100
/** A name that always exists: if it cannot be looked up, the fault is ours (no name service), not the providers'. */
export const LINK_CONTROL_HOST = 'accountingbody.com'
/** With at least this many listings in a run, more than half "broken" at once is treated as our fault and nothing is recorded. */
export const LINK_SUSPECT_MIN = 5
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

export type LinkDeps = {
  /** The host's addresses; throws an error with code ENOTFOUND when the name does not exist. */
  lookup: (host: string) => Promise<string[]>
  /** One request, never following a redirect; resolves to the status and the Location header. */
  request: (url: URL) => Promise<{ status: number; location: string | null }>
}

export const realLinkDeps: LinkDeps = {
  lookup: async host => (await dnsLookup(host, { all: true })).map(a => a.address),
  request: async url => {
    const res = await fetch(url, {
      method: 'GET', redirect: 'manual', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'User-Agent': LINK_USER_AGENT, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(LINK_TIMEOUT_MS),
    })
    // The body is never read: free the connection at once.
    try { await res.body?.cancel() } catch { /* nothing to free */ }
    return { status: res.status, location: res.headers.get('location') }
  },
}

const errCode = (e: unknown): string => (typeof e === 'object' && e !== null && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : '')

/**
 * One link: ok (a 2xx answer after at most 5 hops), broken (404, 410, or the
 * host name does not exist), unknown (anything else: a site that refuses
 * robots, a busy or failing server, a timeout, an address we may not ask).
 * Never throws.
 */
export async function checkLink(value: string, deps: LinkDeps = realLinkDeps): Promise<LinkOutcome> {
  let url = safeLinkUrl(value)
  for (let hop = 0; url !== null && hop <= LINK_MAX_HOPS; hop++) {
    let addresses: string[]
    try {
      addresses = await deps.lookup(url.hostname)
    } catch (e) {
      return errCode(e) === 'ENOTFOUND' ? 'broken' : 'unknown'
    }
    if (addresses.length === 0 || addresses.some(isPrivateAddress)) return 'unknown'
    let answer: { status: number; location: string | null }
    try {
      answer = await deps.request(url)
    } catch {
      return 'unknown'
    }
    const { status, location } = answer
    if (status >= 200 && status <= 299) return 'ok'
    if (status === 404 || status === 410) return 'broken'
    if ([301, 302, 303, 307, 308].includes(status) && location) {
      let next: URL | null = null
      try { next = safeLinkUrl(new URL(location, url).toString()) } catch { next = null }
      url = next
      continue
    }
    return 'unknown'
  }
  return 'unknown'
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

export type DueRow = { id: string; official_url: string; apply_url: string; link_fail_count: number }
export type LinkRecord = { link_ok: boolean | null; link_fail_count: number; link_checked_at: string }
export type CheckStore = {
  /** Published listings never checked or last checked before `before`, oldest first. Throws on a failed read. */
  due: (before: string, limit: number) => Promise<DueRow[]>
  /** Records one listing's result (only while it is still published). Throws on a failed write. */
  record: (id: string, values: LinkRecord) => Promise<void>
}
export type CheckSummary = { due: number; checked: number; ok: number; broken: number; unknown: number; failed: number; more: boolean; suspect: boolean }

/** What to store for a listing after its links were tried. */
export function nextRecord(row: Pick<DueRow, 'link_fail_count'>, outcomes: readonly LinkOutcome[], at: string): LinkRecord {
  const ok = listingLinkOk(outcomes)
  const before = Number.isInteger(row.link_fail_count) && row.link_fail_count > 0 ? row.link_fail_count : 0
  const count = ok === false ? Math.min(before + 1, LINK_FAIL_COUNT_MAX) : ok === true ? 0 : before
  return { link_ok: ok, link_fail_count: count, link_checked_at: at }
}

/**
 * One run: the due listings, a few side by side, until the batch or the time
 * budget ends; then the results are recorded. Two guards against blaming the
 * providers for a fault on our side: the run stops before any check when our
 * own site's name cannot be looked up (throws, code CONTROL), and when most
 * of a run's listings look broken at once nothing is recorded (`suspect`) —
 * they are simply tried again on the next run. A listing whose write fails is
 * counted and left for the next run; the run throws only when the control
 * look-up or the first read fails.
 */
export async function runLinkCheck(store: CheckStore, deps: LinkDeps = realLinkDeps, clock: () => number = () => Date.now()): Promise<CheckSummary> {
  const started = clock()
  let control: string[] = []
  try { control = await deps.lookup(LINK_CONTROL_HOST) } catch { control = [] }
  if (control.length === 0 || control.some(isPrivateAddress)) throw Object.assign(new Error('link check control failed'), { code: 'CONTROL' })
  const before = new Date(started - LINK_RECHECK_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const rows = await store.due(before, LINK_BATCH + 1)
  const batch = rows.slice(0, LINK_BATCH)
  const sum: CheckSummary = { due: batch.length, checked: 0, ok: 0, broken: 0, unknown: 0, failed: 0, more: rows.length > LINK_BATCH, suspect: false }
  const results: { id: string; values: LinkRecord }[] = []
  for (let i = 0; i < batch.length; i += LINK_PARALLEL) {
    if (clock() - started > LINK_BUDGET_MS) { sum.more = true; break }
    await Promise.all(batch.slice(i, i + LINK_PARALLEL).map(async row => {
      const outcomes = await Promise.all(linkTargets(row).map(u => checkLink(u, deps)))
      results.push({ id: row.id, values: nextRecord(row, outcomes, new Date(clock()).toISOString()) })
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
      await store.record(id, values)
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
