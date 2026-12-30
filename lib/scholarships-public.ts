// SC-3 (D678–D681, D686, D691, D709): the scholarships directory for the public
// pages. Server only. The one public reader of the table scholarships (0050):
// PUBLISHED listings only, through the server client (the table has no browser
// rights), cached for an hour behind the cache guard (tag 'scholarships',
// refreshed by every admin save of the Scholarships screen). A failed read is
// never cached and never breaks a page: the caller is told the read failed and
// shows a plain message (never a 404 or a forward on a failed read).
// Brands (D653, D686): Accounting Body shows every published listing;
// EthioTax only those open to Ethiopian students (open to all, or ET listed).
// Dates are London calendar dates, compared as YYYY-MM-DD text (L715: never
// millisecond maths). No device storage, no personal data.
import { cache } from 'react'
import { revalidateTag, unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { errorCode } from '@/lib/recycle-bin'
import { withOneRetry } from '@/lib/read-retry'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { ownerUrl } from '@/lib/canonical'
import {
  SCHOLARSHIP_COLUMNS, SCHOLARSHIP_FUNDING, SCHOLARSHIP_LEVELS, SCHOLARSHIP_REGIONS, scholarshipFromRow,
  type Scholarship, type ScholarshipField, type ScholarshipFunding, type ScholarshipKind, type ScholarshipLevel, type ScholarshipRegion,
} from '@/lib/scholarships-rules'

export const SCHOLARSHIPS_CACHE_TAG = 'scholarships'
export const SCHOLARSHIPS_HUB = '/scholarships'
/** The Ethiopia code: EthioTax shows the listings open to Ethiopian students (D686). */
export const ETHIOPIA = 'ET'

/** Every PUBLISHED listing, sorted by title. Throws on a failed read (an empty list is a real answer). */
export async function fetchPublishedScholarships(): Promise<Scholarship[]> {
  const { data, error, status } = await getServerSupabase('publicRead')
    .from('scholarships')
    .select(SCHOLARSHIP_COLUMNS)
    .eq('status', 'published')
    .limit(2000)
  if (error || !Array.isArray(data)) throw new Error(`fetchPublishedScholarships: scholarships query failed (status ${status})`)
  return (data as unknown[])
    .map(scholarshipFromRow)
    .filter((s): s is Scholarship => s !== null && s.status === 'published')
    .sort((a, b) => a.title.localeCompare(b.title, 'en-GB'))
}

const SCHOLARSHIPS_KEY = ['scholarships-published']

const guardedScholarships = guardCachedRead(SCHOLARSHIPS_KEY, () =>
  unstable_cache(() => withOneRetry(fetchPublishedScholarships), SCHOLARSHIPS_KEY, { revalidate: 3600, tags: [SCHOLARSHIPS_CACHE_TAG] })()
)

export type PublishedRead = { list: Scholarship[]; ok: boolean }

/** The published listings and whether the read worked (`ok` false: the list is empty because the read failed). */
export const readPublishedScholarships = cache(async (): Promise<PublishedRead> => {
  try {
    return { list: await guardedScholarships(), ok: true }
  } catch (error) {
    console.error('readPublishedScholarships error:', errorCode(error))
    reportServerError('scholarships read failed', error, { area: 'public' })
    return { list: [], ok: false }
  }
})

/**
 * SC-5c: address parts that were corrected (old -> the listing's address now).
 * CLAUDE.md §6: a published address changes only with a permanent forward.
 */
export const MOVED_LISTINGS: Readonly<Record<string, string>> = {
  'marie-sk-odowska-curie-actions-msca-postdoctoral-fellowships': 'marie-sklodowska-curie-actions-msca-postdoctoral-fellowships',
}

/**
 * Where a request for a corrected address goes: the new address part, only when
 * no published listing has the asked one any more and the new one is published
 * (so the forward never points at a missing page). Null otherwise.
 */
export function movedListing(slug: string, list: readonly Scholarship[]): string | null {
  const to = Object.prototype.hasOwnProperty.call(MOVED_LISTINGS, slug) ? MOVED_LISTINGS[slug] : undefined
  if (!to || list.some(s => s.slug === slug)) return null
  return list.some(s => s.slug === to) ? to : null
}

/** Whether the brand has at least one listing to show: every entry point (menu, home, footer) appears only then (D680). Never throws. */
export async function scholarshipsShown(isEthioTax: boolean): Promise<boolean> {
  const { list } = await readPublishedScholarships()
  return forBrand(list, isEthioTax).length > 0
}

/** After an admin save or status move: the pages read the new list at once. Never throws (the save is already done). */
export function refreshScholarshipsCache(): void {
  try {
    revalidateTag(SCHOLARSHIPS_CACHE_TAG, { expire: 0 })
  } catch (error) {
    console.error('scholarships cache refresh failed')
    reportServerError('admin scholarships cache refresh failed', error, { area: 'admin' })
  }
}

// ── Rules ───────────────────────────────────────────────────────────────────

/** True when citizens of `code` may apply: open to all, or `code` on the provider's own list. */
export function isOpenTo(s: Scholarship, code: string): boolean {
  return s.eligibleAll || s.eligibleCountries.includes(code)
}

/** The brand's selection (D653, D686): EthioTax = open to Ethiopian students. */
export function forBrand(list: readonly Scholarship[], isEthioTax: boolean): Scholarship[] {
  return isEthioTax ? list.filter(s => isOpenTo(s, ETHIOPIA)) : [...list]
}

/** Listings for studying IN the country (`code` is one of its destination countries). */
export function studyIn(list: readonly Scholarship[], code: string): Scholarship[] {
  return list.filter(s => s.destinationCountries.includes(code))
}

/**
 * Listings open to students FROM the country (D709 (4)): open to its citizens AND
 * the country is not a destination of that listing — an award for studying in a
 * country is for people from elsewhere (Gates Cambridge is for applicants from
 * outside the UK; the Chinese Government Scholarship for citizens of other
 * countries), so it is never shown as open to that country's own students.
 */
export function openTo(list: readonly Scholarship[], code: string): Scholarship[] {
  return list.filter(s => isOpenTo(s, code) && !s.destinationCountries.includes(code))
}

export function byRegion(list: readonly Scholarship[], region: ScholarshipRegion): Scholarship[] {
  return list.filter(s => s.destinationRegion === region)
}

/** Today in London as YYYY-MM-DD (date parts, never millisecond maths; L715). */
export function londonToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Closed for this round: its deadline is before today (London). A listing with no dated deadline is never closed by date. */
export function isClosed(s: Pick<Scholarship, 'deadline'>, today: string): boolean {
  return s.deadline !== null && s.deadline < today
}

/** Open listings first — dated deadlines soonest first, then the rest by title — and closed ones last (they keep their page between rounds). */
export function sortForVisitors(list: readonly Scholarship[], today: string): Scholarship[] {
  const rank = (s: Scholarship) => (isClosed(s, today) ? 2 : s.deadline ? 0 : 1)
  return [...list].sort((a, b) =>
    rank(a) - rank(b) ||
    (rank(a) === 0 && a.deadline && b.deadline ? a.deadline.localeCompare(b.deadline) : 0) ||
    a.title.localeCompare(b.title, 'en-GB'))
}

// ── Words (every public word of the directory is in WORDING.md) ────────────

export const REGION_LABEL: Record<ScholarshipRegion, string> = {
  europe: 'Europe', 'united-states': 'United States', canada: 'Canada', australia: 'Australia', 'new-zealand': 'New Zealand',
  china: 'China', 'hong-kong': 'Hong Kong', 'south-korea': 'South Korea', singapore: 'Singapore', japan: 'Japan',
}
/** The region inside a sentence ("study in the United States"). */
export const REGION_IN_SENTENCE: Record<ScholarshipRegion, string> = {
  ...REGION_LABEL, 'united-states': 'the United States',
}
export const LEVEL_LABEL: Record<ScholarshipLevel, string> = {
  bachelor: "Bachelor's", master: "Master's", phd: 'PhD', postdoc: 'Postdoctoral', diploma: 'Diploma', professional: 'Professional',
}
export const FUNDING_LABEL: Record<ScholarshipFunding, string> = {
  full: 'Fully funded', partial: 'Partly funded', tuition: 'Tuition fees', stipend: 'Living allowance',
}
export const FIELD_LABEL: Record<ScholarshipField, string> = {
  accounting: 'Accounting', finance: 'Finance', business: 'Business', economics: 'Economics', any: 'Any subject',
}
export const KIND_LABEL: Record<ScholarshipKind, string> = { scholarship: 'Scholarship', funded_programme: 'Funded programme' }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "2027-02-24" → "24 February 2027" (no time zone involved: the text's own parts). */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1] ?? ''} ${y}`
}

export function monthName(m: number | null): string | null {
  return m !== null && m >= 1 && m <= 12 ? MONTHS[m - 1] : null
}

let regionNames: Intl.DisplayNames | null = null
/** An ISO code in words ("ET" → "Ethiopia"); the code itself if the runtime has no name. */
export function countryName(code: string): string {
  try {
    regionNames ??= new Intl.DisplayNames(['en-GB'], { type: 'region' })
    return regionNames.of(code) ?? code
  } catch {
    return code
  }
}

/**
 * The one dates line for a card and the listing page: closed (with the usual
 * opening month when known), a dated deadline, an opening date still ahead, or
 * null when only the provider's note can say it (the note is shown instead).
 */
export function datesLine(s: Pick<Scholarship, 'deadline' | 'opensOn' | 'usualOpenMonth'>, today: string): { text: string; closed: boolean } | null {
  if (isClosed(s, today)) {
    const month = monthName(s.usualOpenMonth)
    return { text: month ? `Closed for this round — usually opens in ${month}` : 'Closed for this round', closed: true }
  }
  if (s.deadline) return { text: `Deadline: ${longDate(s.deadline)}`, closed: false }
  if (s.opensOn && s.opensOn > today) return { text: `Opens ${longDate(s.opensOn)}`, closed: false }
  return null
}

/** The facts row of a listing: funding, levels, destination. */
export function factChips(s: Scholarship): string[] {
  return [FUNDING_LABEL[s.funding], ...s.levels.map(l => LEVEL_LABEL[l]), REGION_LABEL[s.destinationRegion]]
}

// ── Addresses ───────────────────────────────────────────────────────────────

export const listingPath = (slug: string) => `${SCHOLARSHIPS_HUB}/${slug}`
export const regionPath = (region: ScholarshipRegion) => `${SCHOLARSHIPS_HUB}/destination/${region}`

export function isRegion(v: string): v is ScholarshipRegion {
  return (SCHOLARSHIP_REGIONS as readonly string[]).includes(v)
}

/** The search-engine notice for a listing (IndexNow, FI-1): its page and the hub, on their owner's domain (D709 (7)). */
export function scholarshipIndexNowUrls(slug: string): string[] {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return []
  return [ownerUrl('accountingbody', listingPath(slug)), ownerUrl('accountingbody', SCHOLARSHIPS_HUB)]
}

// ── Hub filters (plain GET values; nothing is stored) ───────────────────────

export type HubFilters = { destination: ScholarshipRegion | ''; level: ScholarshipLevel | ''; funding: ScholarshipFunding | ''; from: string }

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '').trim()

/** The address's filter values, known values only (anything else is ignored, never an error). */
export function parseHubFilters(sp: Record<string, string | string[] | undefined>, isEthioTax: boolean): HubFilters {
  const destination = one(sp.destination)
  const level = one(sp.level)
  const funding = one(sp.funding)
  const from = one(sp.from).toUpperCase()
  return {
    destination: isRegion(destination) ? destination : '',
    level: (SCHOLARSHIP_LEVELS as readonly string[]).includes(level) ? (level as ScholarshipLevel) : '',
    funding: (SCHOLARSHIP_FUNDING as readonly string[]).includes(funding) ? (funding as ScholarshipFunding) : '',
    // EthioTax shows only listings open to Ethiopians, so it has no "open to students from" filter.
    from: !isEthioTax && /^[A-Z]{2}$/.test(from) ? from : '',
  }
}

export function applyHubFilters(list: readonly Scholarship[], f: HubFilters): Scholarship[] {
  return list.filter(s =>
    (!f.destination || s.destinationRegion === f.destination) &&
    (!f.level || s.levels.includes(f.level)) &&
    (!f.funding || s.funding === f.funding) &&
    // the country pages' rule (D709 (4)): an award for studying in that country is not "open to students from" it
    (!f.from || (isOpenTo(s, f.from) && !s.destinationCountries.includes(f.from))))
}

export const hasFilters = (f: HubFilters) => Boolean(f.destination || f.level || f.funding || f.from)

// ── Pages of results (SC-5c, D745/D746): plain links, nothing is stored ─────

export const SCHOLARSHIPS_PER_PAGE = 12

/** The address's page number: a whole number from 1; anything else is page 1. */
export function parsePage(sp: Record<string, string | string[] | undefined>): number {
  const v = one(sp.page)
  return /^[1-9][0-9]{0,3}$/.test(v) ? Number(v) : 1
}

export type ResultsPage<T> = { items: T[]; page: number; pages: number; first: number; last: number; total: number }

/** One page of a list. A page past the end is the last page; an empty list is page 1 of 1. */
export function pageOf<T>(list: readonly T[], page: number, per: number = SCHOLARSHIPS_PER_PAGE): ResultsPage<T> {
  const total = list.length
  const pages = Math.max(1, Math.ceil(total / per))
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages)
  const start = (p - 1) * per
  const items = list.slice(start, start + per)
  return { items, page: p, pages, first: total === 0 ? 0 : start + 1, last: start + items.length, total }
}

/** A list address that keeps the level / funding / country filters (the destination lives in the path). */
export function listHref(path: string, f: Pick<HubFilters, 'level' | 'funding' | 'from'>, page: number = 1): string {
  const q = new URLSearchParams()
  if (f.level) q.set('level', f.level)
  if (f.funding) q.set('funding', f.funding)
  if (f.from) q.set('from', f.from)
  if (page > 1) q.set('page', String(page))
  const s = q.toString()
  return s ? `${path}?${s}` : path
}

/** The page numbers a pager shows: first, last, the current one and its neighbours; 'gap' where numbers are left out. */
export function pagerItems(page: number, pages: number): (number | 'gap')[] {
  const keep = new Set<number>([1, pages, page - 1, page, page + 1].filter(n => n >= 1 && n <= pages))
  if (pages <= 7) for (let n = 1; n <= pages; n++) keep.add(n)
  const out: (number | 'gap')[] = []
  let prev = 0
  for (const n of Array.from(keep).sort((a, b) => a - b)) {
    if (n - prev > 1) out.push('gap')
    out.push(n)
    prev = n
  }
  return out
}

// ── Entry points (D680, D681, D686): only with listings for the brand ───────

export type ScholarshipMenuLink = { label: string; href: string; description?: string }

/** Study › Scholarships: the directory, plus Europe and fully funded when the brand has such listings; empty with none. */
export function scholarshipMenuLinks(list: readonly Scholarship[], isEthioTax: boolean): ScholarshipMenuLink[] {
  const mine = forBrand(list, isEthioTax)
  if (mine.length === 0) return []
  return [
    { label: 'All Scholarships', href: SCHOLARSHIPS_HUB, description: isEthioTax ? 'Open to Ethiopian students' : 'Funded places to study abroad' },
    ...(byRegion(mine, 'europe').length > 0 ? [{ label: 'Study in Europe', href: regionPath('europe') }] : []),
    ...(mine.some(s => s.funding === 'full') ? [{ label: 'Fully Funded', href: `${SCHOLARSHIPS_HUB}?funding=full` }] : []),
  ]
}
