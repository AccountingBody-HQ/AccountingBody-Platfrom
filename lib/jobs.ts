import { UNTOLD, untoldIn } from '@/lib/decision-told'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { getServerSupabase, type DbContext } from '@/lib/supabase-server'
import { bucketBounds } from '@/lib/sitemap-chunks'
import { SINGLE_WORD_COUNTRY_NAMES } from '@/lib/ingestion/normalise'
import { COUNTRY_CANONICAL_NAMES } from '@/lib/ingestion/countries'
import { guardCachedRead } from '@/lib/cache-guard'
import { reportServerError } from '@/lib/report-error'
import { problemCode } from '@/lib/job-expiry'
import { errorCode } from '@/lib/recycle-bin'
import { placeText } from '@/lib/place-text'

// Reads used by public pages and APIs use the public read limit (the
// default); the whole-table counts and the job search use the heavy read
// limit. Functions used only by other kinds of work name their context
// where they create the client.
function getSupabase(context: DbContext = 'publicRead') {
  return getServerSupabase(context)
}

// A read problem as a real Error with fixed text and the database's short
// code only (the same shape as readProblem in lib/db.ts).
function readProblem(message: string, error: { code?: unknown }): Error & { code?: string } {
  const failed = new Error(message) as Error & { code?: string }
  if (typeof error.code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)) failed.code = error.code
  return failed
}

// ── Types ─────────────────────────────────────────────────────────────────────

export type JobSource = 'employer' | 'careerjet' | 'adzuna' | 'scrape' | 'manual'
export type JobStatus = 'draft' | 'pending_payment' | 'pending_approval' | 'active' | 'expired' | 'closed' | 'rejected'
export type PaymentStatus = 'unpaid' | 'paid' | 'free' | 'refunded'
export type ApplyMethod = 'platform' | 'external' | 'email'
export type EmploymentType = 'permanent' | 'contract' | 'temporary' | 'part_time' | 'internship'
export type SeniorityLevel = 'junior' | 'mid' | 'senior' | 'executive' | 'director'

export interface Job {
  id: string
  source: JobSource
  source_job_id: string | null
  source_url: string | null
  platform: string[]
  canonical_owner: string
  title: string
  slug: string
  company_name: string
  company_domain: string | null
  description: string
  excerpt: string | null
  location_text: string
  location_city: string | null
  location_country: string | null
  location_remote: boolean
  salary_text: string | null
  salary_min: number | null
  salary_max: number | null
  salary_currency: string
  salary_is_predicted?: boolean
  employment_type: EmploymentType | null
  seniority_level: SeniorityLevel | null
  category: string | null
  qualifications_required: string[]
  skills_required: string[]
  skills_nice_to_have: string[]
  status: JobStatus
  published_at: string | null
  expires_at: string | null
  closed_at: string | null
  rejection_reason: string | null
  payment_status: PaymentStatus
  stripe_payment_intent_id: string | null
  stripe_session_id: string | null
  manage_token: string | null
  price_paid_pence: number | null
  employer_brief_id: string | null
  employer_email: string
  employer_name: string
  employer_company: string
  employer_phone: string | null
  apply_method: ApplyMethod
  application_url: string | null
  application_email: string | null
  source_score: number
  quality_score: number
  impression_count: number
  click_count: number
  application_count: number
  ctr: number
  dedup_hash: string | null
  admin_notes: string | null
  is_featured: boolean
  /** When the employer was told of the decision (0079); empty when that is not known. */
  decision_emailed_at?: string | null
  created_at: string
  updated_at: string
}

export interface JobInsert {
  title: string
  company_name: string
  description: string
  location_text: string
  employer_email: string
  employer_name: string
  employer_company: string
  employer_phone?: string
  salary_text?: string
  salary_min?: number
  salary_max?: number
  salary_currency?: string
  employment_type?: EmploymentType
  seniority_level?: SeniorityLevel
  category?: string
  qualifications_required?: string[]
  skills_required?: string[]
  location_city?: string
  location_country?: string
  location_remote?: boolean
  apply_method?: ApplyMethod
  application_url?: string
  application_email?: string
  platform?: string[]
  source?: JobSource
  /** An employer listing posted free (D306): it goes straight to review, no payment step. */
  free_listing?: boolean
  source_job_id?: string
  source_url?: string
  stripe_session_id?: string
  manage_token?: string
}

// ── Internal helpers ─────────────────────────────────────────────────────────

// Public column allowlist — every field the anonymous, unauthenticated
// jobs API (getActiveDirectJobs -> /api/jobs/direct -> the public listings
// page) is allowed to return. Deliberately excludes manage_token, employer
// contact details, payment/moderation metadata, ranking internals, and
// every other column with no business reaching an anonymous visitor.
const JOB_COLUMNS = [
  'id',
  'slug',
  'title',
  'company_name',
  'company_domain',
  'description',
  'excerpt',
  'location_text',
  'location_city',
  'location_country',
  'location_remote',
  'salary_text',
  'salary_min',
  'salary_max',
  'salary_currency',
  'salary_is_predicted',
  'employment_type',
  'seniority_level',
  'category',
  'qualifications_required',
  'skills_required',
  'skills_nice_to_have',
  'apply_method',
  'application_url',
  'application_email',
  'source',
  'source_url',
  'platform',
  'is_featured',
  'published_at',
  'created_at',
  'expires_at',
].join(', ')

// Full row — every other read/write path in this file needs fields
// JOB_COLUMNS deliberately excludes (status, employer contact details,
// manage_token, payment/moderation metadata, ranking internals, etc).
// None of these paths hand the raw row to an anonymous JSON response as-is:
// each requires an admin session, a cron secret, or the job's own
// manage_token as a bearer credential — and app/api/jobs/manage/route.ts
// additionally applies its own field-stripping before responding.
const JOB_COLUMNS_ADMIN = '*'

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'job'
}

// What a visitor sees repeated: the title and company of an advert, as slugs.
// lib/job-duplicates.ts builds its duplicate key on this (D283).
export function visibleAdvertKey(title: string, companyName: string): string {
  return `${slugify(title)}|${slugify(companyName)}`
}

// Read switch (D283): visitor lists, counts, search and the similar lists
// hide marked extra copies of an advert only when this is exactly "true".
// Needs migrations/0021 applied first (the pre-counted primaries and
// search_jobs_ranked_primary).
export function duplicatesHidden(): boolean {
  return process.env.JOB_DUPLICATES_HIDDEN === 'true'
}

export function randomSuffix(length = 4): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let out = ''
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

// Web Crypto (crypto.subtle) — not Node's `crypto` module — so this stays
// edge-runtime compatible if this route ever moves off the Node runtime.
async function sha256Hex(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message)
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

export async function computeDedupHash(title: string, companyName: string, locationText: string): Promise<string> {
  const key = `${slugify(title)}|${slugify(companyName)}|${slugify(locationText)}`
  return sha256Hex(key)
}

export function computeExcerpt(description: string, maxLen = 300): string {
  const trimmed = description.trim()
  if (trimmed.length <= maxLen) return trimmed
  const cut = trimmed.slice(0, maxLen)
  const lastSpace = cut.lastIndexOf(' ')
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim() + '…'
}

export function computeQualityScore(data: JobInsert): number {
  let score = 0
  if (data.title) score += 0.15
  if (data.description && data.description.length > 200) score += 0.20
  if (data.salary_text || data.salary_min != null) score += 0.20
  if (data.location_city) score += 0.10
  if (data.employment_type) score += 0.10
  if (data.qualifications_required && data.qualifications_required.length > 0) score += 0.15
  if (data.skills_required && data.skills_required.length > 0) score += 0.10
  return Math.min(1, Number(score.toFixed(3)))
}

export const SOURCE_SCORE: Record<JobSource, number> = {
  employer: 1.0,
  manual: 0.8,
  scrape: 0.6,
  adzuna: 0.5,
  careerjet: 0.4,
}

// ── Public reads ──────────────────────────────────────────────────────────────

interface GetActiveDirectJobsParams {
  platform: string
  search?: string
  location?: string
  locationCountry?: string
  employmentTypes?: EmploymentType[]
  limit?: number
  offset?: number
  sources?: JobSource[]
  countOnly?: boolean
  seniorityLevels?: SeniorityLevel[]
  remoteOnly?: boolean
  salaryMin?: number
  salaryMax?: number
  postedWithin?: number
  qualifications?: string[]
  sortBy?: 'relevance' | 'recent' | 'salary_high' | 'salary_low'
  // Hide marked copies (D283). Absent: the read switch decides.
  hideCopies?: boolean
}

// A job is found when its title or description holds the qualification as a
// word of its own ("ACCA" is not in "baccalaureate"), or when it carries the
// qualification as a label (qualifications_required, in capital letters: ticked
// by the employer, or read by the import). The ranked search does the same
// inside the database (migrations/0073 and 0074). The quick ILIKE stands before
// the word test, so that the slower test reads only the texts that can match.
//
// Only letters, digits, spaces and hyphens of a qualification are kept: nothing
// a visitor writes in the address can then end a condition of PostgREST's
// `.or()` or mean something in the word test.
export function plainQualifications(qualifications: readonly string[]): string[] {
  return qualifications.map(q => q.replace(/[^A-Za-z0-9 -]/g, '').trim()).filter(Boolean)
}
function buildQualificationsOrFilter(qualifications: string[]): string | null {
  const clauses = plainQualifications(qualifications).flatMap(q => {
    const word = `"[[:<:]]${q}[[:>:]]"`
    const label = q.toUpperCase()
    // The import stores the label ACA for "ICAEW" and "chartered accountant".
    const labels = label === 'ICAEW' ? '"ICAEW","ACA"' : `"${label}"`
    return [
      `and(title.ilike.%${q}%,title.imatch.${word})`,
      `and(description.ilike.%${q}%,description.imatch.${word})`,
      `qualifications_required.ov.{${labels}}`,
    ]
  })

  return clauses.length > 0 ? clauses.join(',') : null
}

export async function getActiveDirectJobs(params: GetActiveDirectJobsParams & { countOnly: true }): Promise<number>
export async function getActiveDirectJobs(params: GetActiveDirectJobsParams & { countOnly?: false }): Promise<Job[]>
export async function getActiveDirectJobs(params: GetActiveDirectJobsParams): Promise<Job[] | number> {
  const supabase = getSupabase('publicHeavyRead')
  const {
    platform,
    search,
    location,
    locationCountry,
    employmentTypes,
    limit = 20,
    offset = 0,
    sources, // undefined = no source restriction, every active job is public regardless of source
    countOnly = false,
    seniorityLevels,
    remoteOnly,
    salaryMin,
    salaryMax,
    postedWithin,
    qualifications,
    sortBy,
    hideCopies = duplicatesHidden(),
  } = params

  const nowIso = new Date().toISOString()
  const qualificationsOrFilter = qualifications && qualifications.length > 0 ? buildQualificationsOrFilter(qualifications) : null

  // Count-only path: same WHERE filters as the row query below, deliberately
  // duplicated rather than extracted into a shared builder so the existing
  // row-query path stays completely untouched.
  if (countOnly) {
    let countQuery = supabase
      .from('jobs')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active')
      .contains('platform', [platform])
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)

    if (hideCopies) countQuery = countQuery.is('ai_duplicate_of', null)

    if (sources && sources.length > 0) {
      countQuery = countQuery.in('source', sources)
    }
    if (search && search.trim()) {
      countQuery = countQuery.textSearch('search_vector', search.trim(), { type: 'websearch' })
    }
    if (location && placeText(location)) {
      countQuery = countQuery.ilike('location_text', `%${placeText(location)}%`)
    }
    if (locationCountry && locationCountry !== 'all') {
      countQuery = countQuery.eq('location_country', locationCountry)
    }
    if (employmentTypes && employmentTypes.length > 0) {
      countQuery = countQuery.in('employment_type', employmentTypes)
    }
    if (seniorityLevels && seniorityLevels.length > 0) {
      countQuery = countQuery.in('seniority_level', seniorityLevels)
    }
    if (remoteOnly) {
      countQuery = countQuery.eq('location_remote', true)
    }
    if (salaryMin != null) {
      countQuery = countQuery.gte('salary_min', salaryMin)
    }
    if (salaryMax != null) {
      countQuery = countQuery.lte('salary_max', salaryMax)
    }
    if (postedWithin != null) {
      // The day the card shows, not the day the row was made.
      countQuery = countQuery.gte('published_at', new Date(Date.now() - postedWithin * 24 * 60 * 60 * 1000).toISOString())
    }
    if (qualificationsOrFilter) {
      countQuery = countQuery.or(qualificationsOrFilter)
    }

    // Thrown, not returned as 0: a failed count must never read as "no jobs".
    // Callers decide how to surface it (/api/jobs/direct returns a 503;
    // /api/search's fetchJobsForSearch catches and hides its jobs panel).
    const { count, error } = await countQuery
    if (error) throw readProblem('getActiveDirectJobs: count query failed', error)
    return count ?? 0
  }

  // Sorting and windowing both happen inside this RPC (migrations/
  // 0003_search_jobs_ranked.sql) — it returns exactly the requested page,
  // at any offset, against the true filtered set (no candidate-pool cap).
  // See that migration for the relevance-scoring formula (real ts_rank_cd
  // against search_vector, normalised to [0,1) and combined with recency/
  // source_score/quality_score/ctr using the same weights the old
  // in-memory compositeScore used) and for 'recent'/'salary_high'/
  // 'salary_low', each a real ORDER BY inside the function. With copies
  // hidden, search_jobs_ranked_primary (migrations/0021) takes the same
  // arguments and adds only "ai_duplicate_of IS NULL"; its errors take the
  // same path as today's.
  const { data, error } = await supabase.rpc(hideCopies ? 'search_jobs_ranked_primary' : 'search_jobs_ranked', {
    p_platform: platform,
    p_search: search && search.trim() ? search.trim() : null,
    p_location: placeText(location ?? '') || null,
    p_location_country: locationCountry ?? null,
    p_employment_types: employmentTypes && employmentTypes.length > 0 ? employmentTypes : null,
    p_seniority_levels: seniorityLevels && seniorityLevels.length > 0 ? seniorityLevels : null,
    p_remote_only: remoteOnly ?? null,
    p_salary_min: salaryMin ?? null,
    p_salary_max: salaryMax ?? null,
    p_posted_within_days: postedWithin ?? null,
    p_qualifications: qualifications && qualifications.length > 0 ? qualifications : null,
    p_sources: sources && sources.length > 0 ? sources : null,
    p_sort_by: sortBy ?? 'relevance',
    p_limit: limit,
    p_offset: offset,
  })

  // Same as the count path above: an error is thrown, never returned as [].
  if (error) throw readProblem('getActiveDirectJobs: search_jobs_ranked failed', error)
  if (!data) return []

  // The RPC's RETURNS TABLE columns are exactly JOB_COLUMNS, by
  // construction — but without generated Supabase types, `.rpc()`'s return
  // type can't be statically verified against that, so this cast carries
  // the same accepted trade-off as the `data as Job[]` casts elsewhere in
  // this file.
  return data as Job[]
}

// ── Cached listings search (/api/jobs/direct) ────────────────────────────────
//
// unstable_cache keys on JSON.stringify of the arguments, so the listings
// cache is keyed on a normalised copy of the request: every value that
// changes the result, and nothing that doesn't. Free text and qualifications
// are lowercased because every place they reach the database takes capital
// and small letters alike (websearch_to_tsquery, ILIKE, ~*, and the labels,
// which are compared in capitals). location_country and
// platform are NOT lowercased: both are exact, case-sensitive matches.
// Array filters are de-duplicated and sorted (they're ANY()/IN filters, so
// order never matters); empty strings, empty arrays, 'all' countries and
// remoteOnly=false all mean "no filter" in both query paths, so they're
// omitted, and JSON.stringify drops undefined properties, making them
// identical to absent. The cached functions run the query with this same
// normalised object, so a key can never describe a different query than
// the one whose result it stores.

type ListingQuery = Omit<GetActiveDirectJobsParams, 'countOnly'>

export interface ListingFilters {
  platform: string
  search?: string
  location?: string
  locationCountry?: string
  employmentTypes?: EmploymentType[]
  seniorityLevels?: SeniorityLevel[]
  remoteOnly?: true
  salaryMin?: number
  salaryMax?: number
  postedWithin?: number
  qualifications?: string[]
  sources?: JobSource[]
  // Set (true) only when the read switch is on, so it is part of the cache
  // key then and the key is exactly as before when it is off.
  hideCopies?: true
}

// 'default' is the order used when the visitor has typed no search words and
// chosen no sort (owner decision, 11 Nov 2026): a plain select in
// DEFAULT_LIST_ORDER, served by an index, instead of the ranked search.
export type ListingSort = NonNullable<GetActiveDirectJobsParams['sortBy']> | 'default'

export interface ListingPage extends ListingFilters {
  sortBy: ListingSort
  limit: number
  offset: number
  /** DJ1: ids that stand before the plain list and are left out of it; part of the cache key. */
  without?: string[]
}

function normaliseText(value: string | undefined, lowercase: boolean): string | undefined {
  const trimmed = value?.trim()
  if (!trimmed) return undefined
  return lowercase ? trimmed.toLowerCase() : trimmed
}

function normaliseList<T extends string>(values: T[] | undefined, lowercase = false): T[] | undefined {
  if (!values) return undefined
  const cleaned = values
    .map(v => v.trim())
    .filter(Boolean)
    .map(v => (lowercase ? v.toLowerCase() : v) as T)
  const unique = Array.from(new Set(cleaned)).sort()
  return unique.length > 0 ? unique : undefined
}

function normaliseNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

// Key and query for the exact count: filters and platform only. Sort,
// limit and offset don't change a count, so paging and re-sorting reuse it.
// The object literal fixes the property order, so the JSON is stable.
export function normaliseListingFilters(params: ListingQuery): ListingFilters {
  const locationCountry = normaliseText(params.locationCountry, false)
  return {
    platform:        params.platform.trim(),
    search:          normaliseText(params.search, true),
    location:        normaliseText(params.location, true),
    locationCountry: locationCountry === 'all' ? undefined : locationCountry,
    employmentTypes: normaliseList(params.employmentTypes),
    seniorityLevels: normaliseList(params.seniorityLevels),
    remoteOnly:      params.remoteOnly ? true : undefined,
    salaryMin:       normaliseNumber(params.salaryMin),
    salaryMax:       normaliseNumber(params.salaryMax),
    postedWithin:    normaliseNumber(params.postedWithin),
    qualifications:  normaliseList(qualificationsOnSite(params.platform, params.qualifications), true),
    sources:         normaliseList(params.sources),
  }
}

// EthioTax shows ICAEW as ETICPA (lib/et-wording.ts), also as the name of this
// filter; an employer there ticks and writes ETICPA. So there the one choice
// looks for both words.
function qualificationsOnSite(platform: string, qualifications?: string[]): string[] | undefined {
  const plain = qualifications && plainQualifications(qualifications)
  if (platform !== 'et' || !plain?.some(q => /^icaew$/i.test(q))) return plain
  return [...plain, 'eticpa']
}

// Key and query for one page of rows: the filters plus sort, limit and
// offset, with limit and offset defaulted exactly as getActiveDirectJobs
// defaults them. With no chosen sort, a search with words ranks by
// relevance (as it always has) and the plain list uses the 'default' order.
export function normaliseListingPage(params: ListingQuery): ListingPage {
  const filters = normaliseListingFilters(params)
  return {
    ...filters,
    sortBy: params.sortBy ?? (filters.search ? 'relevance' : 'default'),
    limit:  params.limit ?? 20,
    offset: params.offset ?? 0,
  }
}

// True when nothing but the platform narrows the list, so its total is the
// whole browsable count (getBrowsableJobsTotal) rather than a filtered one.
export function isUnfilteredListing(params: ListingQuery): boolean {
  const filters: Partial<ListingFilters> = { ...normaliseListingFilters(params) }
  delete filters.platform
  return Object.values(filters).every(value => value === undefined)
}

// The default list order: plain newest first by posting date, as the job
// card shows it (undated rows last), then created_at and id so equal rows
// always page in the same order. No boost of any kind: the owner dropped the
// source_score boost on 11 Nov 2026 after the live tier check, because a
// strict tier put every newer job from lower-scored feeds behind one feed.
// migrations/0009_site_counts_and_jobs_browsable_index.sql (applied
// 11 Nov 2026) indexes exactly this order.
export const DEFAULT_LIST_ORDER = [
  { column: 'published_at', ascending: false, nullsFirst: false },
  { column: 'created_at', ascending: false },
  { column: 'id', ascending: false },
] as const

// DJ1 (the owner, 1 January 2027): a job that an employer posted with us stands first in the plain list for its first
// 30 days, ALL of them, the newest first. `most` is only the bound of one request: the ids are written into the
// address of the next question, and a hundred fit; one beyond it stands at its own day. The change of 11 November had
// dropped this with the old feed score. The rest follows in DEFAULT_LIST_ORDER, without them: nothing is shown twice and the
// total stays what it is. A search with words and a chosen sort keep their own order.
export const DIRECT_FIRST = { days: 30, most: 100 } as const

// The ranked search's RETURNS TABLE columns (migrations/0004) minus
// description, which the listings card never renders: the default list
// returns rows of exactly the same shape as the ranked search.
const LISTING_ROW_COLUMNS = JOB_COLUMNS
  .split(', ')
  .filter(column => column !== 'description' && column !== 'salary_is_predicted')
  .join(', ')

// The plain list's rows, before their order: the same filters as getActiveDirectJobs's
// count path (search words never reach here). Deliberately written out like that count
// path rather than sharing a builder, so neither existing path changes; jobs-speed.test.ts
// checks that both apply the same filters. Errors throw, so nothing is cached for them.
function defaultListRows(page: ListingFilters) {
  const supabase = getSupabase('publicHeavyRead')
  const nowIso = new Date().toISOString()
  const qualificationsOrFilter = page.qualifications && page.qualifications.length > 0
    ? buildQualificationsOrFilter(page.qualifications) : null

  let query = supabase
    .from('jobs')
    .select(LISTING_ROW_COLUMNS)
    .eq('status', 'active')
    .contains('platform', [page.platform])
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)

  if (page.hideCopies) query = query.is('ai_duplicate_of', null)
  if (page.sources && page.sources.length > 0) query = query.in('source', page.sources)
  if (page.location && placeText(page.location)) query = query.ilike('location_text', `%${placeText(page.location)}%`)
  if (page.locationCountry && page.locationCountry !== 'all') query = query.eq('location_country', page.locationCountry)
  if (page.employmentTypes && page.employmentTypes.length > 0) query = query.in('employment_type', page.employmentTypes)
  if (page.seniorityLevels && page.seniorityLevels.length > 0) query = query.in('seniority_level', page.seniorityLevels)
  if (page.remoteOnly) query = query.eq('location_remote', true)
  if (page.salaryMin != null) query = query.gte('salary_min', page.salaryMin)
  if (page.salaryMax != null) query = query.lte('salary_max', page.salaryMax)
  if (page.postedWithin != null) {
    query = query.gte('published_at', new Date(Date.now() - page.postedWithin * 24 * 60 * 60 * 1000).toISOString())
  }
  if (qualificationsOrFilter) query = query.or(qualificationsOrFilter)

  for (const { column, ...options } of DEFAULT_LIST_ORDER) query = query.order(column, options)
  return query
}

/** One page of the default list. `without`: the direct jobs that stand before it, left out here. */
async function getDefaultOrderJobs(page: ListingPage): Promise<ListingJob[]> {
  const rows = defaultListRows(page)
  const { data, error } = await (page.without?.length ? rows.not('id', 'in', `(${page.without.join(',')})`) : rows).range(page.offset, page.offset + page.limit - 1)
  if (error) throw readProblem('default jobs list query failed', error)
  return (data ?? []) as unknown as ListingJob[]
}

/** The direct jobs that stand first under these filters. */
async function fetchDirectFirst(filters: ListingFilters): Promise<ListingJob[]> {
  const since = new Date(Date.now() - DIRECT_FIRST.days * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await defaultListRows(filters).eq('source', 'employer').gte('published_at', since).range(0, DIRECT_FIRST.most - 1)
  if (error) throw readProblem('direct jobs of the list query failed', error)
  return (data ?? []) as unknown as ListingJob[]
}

// What the listings card needs: everything except `description`, which it
// never renders. Stripping it here (it used to happen in the route) keeps
// each cached page small. description has no length limit anywhere, and
// Vercel's data cache refuses entries over 2 MB.
export type ListingJob = Omit<Job, 'description'>

// DB errors throw out of getActiveDirectJobs (see its count and RPC paths),
// so unstable_cache stores nothing for them; only real results, including
// a genuine empty page, are cached.
async function fetchListingJobs(page: ListingPage): Promise<ListingJob[]> {
  if (page.sortBy === 'default') return getDefaultOrderJobs(page)
  const jobs = await getActiveDirectJobs({ ...page, sortBy: page.sortBy, hideCopies: page.hideCopies === true, countOnly: false })
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return jobs.map(({ description, ...rest }) => rest)
}

async function fetchListingJobsCount(filters: ListingFilters): Promise<number> {
  return getActiveDirectJobs({ ...filters, hideCopies: filters.hideCopies === true, countOnly: true })
}

// The cached readers' key gains hideCopies only when the read switch is on.
function withHiddenCopies<T extends ListingFilters>(value: T): T {
  return duplicatesHidden() ? { ...value, hideCopies: true } : value
}

const cachedListingJobs = cache(guardCachedRead(['listing-jobs'],
  unstable_cache(fetchListingJobs, ['listing-jobs'], { revalidate: 300, tags: ['jobs', 'jobs:listings'] })
))
const cachedDirectFirst = cache(guardCachedRead(['listing-direct-first'],
  unstable_cache(fetchDirectFirst, ['listing-direct-first'], { revalidate: 300, tags: ['jobs', 'jobs:listings'] })
))
const cachedListingJobsCount = cache(guardCachedRead(['listing-jobs-count'],
  unstable_cache(fetchListingJobsCount, ['listing-jobs-count'], { revalidate: 300, tags: ['jobs', 'jobs:listings'] })
))

// Normalising inside these wrappers (not at the call site) means no caller
// can reach the cache with an un-normalised key.
export const RELEVANCE_FALLBACK_LOG = 'jobs list: relevance order failed with no search words, showing the default order'

export const DIRECT_FIRST_LOG = 'jobs list: the direct jobs could not be read first, showing the plain list'

/** The filters of a page alone: the key under which its direct jobs are kept, the same for every page of a list. */
function normaliseFiltersOf(page: ListingPage): ListingFilters {
  const filters: Partial<ListingPage> = { ...page }
  delete filters.sortBy; delete filters.limit; delete filters.offset; delete filters.without
  return filters as ListingFilters
}

// A page of the plain list with the direct jobs before it: page 1 begins with them, and the pages after it move on by as
// many places, so no job is missed or shown twice. When they cannot be read the plain list is shown, in which they stand
// at their own day.
async function defaultListPage(page: ListingPage): Promise<ListingJob[]> {
  const { limit, offset } = page, filters = normaliseFiltersOf(page)
  let first: ListingJob[]
  try {
    first = await cachedDirectFirst(filters)
  } catch (error) {
    // Reported as well as logged: in November this order went missing and nobody was told.
    console.error(DIRECT_FIRST_LOG)
    reportServerError('direct jobs of the list read failed', error, { area: 'public' })
    return cachedListingJobs(page)
  }
  if (first.length === 0) return cachedListingJobs(page)
  const here = first.slice(offset, offset + limit), left = limit - here.length
  if (left <= 0) return here
  const rest = await cachedListingJobs({ ...page, limit: left, offset: Math.max(0, offset - first.length), without: first.map(j => j.id) })
  return [...here, ...rest]
}

// A visitor who chooses 'Most relevant' with no search words still gets the
// ranked search; if it fails, they get the default order instead of an
// error. The fallback happens outside the cache, so the relevance entry
// never stores default-order rows. A search with words is never replaced.
export async function getCachedListingJobs(params: ListingQuery): Promise<ListingJob[]> {
  const page = withHiddenCopies(normaliseListingPage(params))
  if (page.sortBy === 'default') return defaultListPage(page)
  if (page.sortBy !== 'relevance' || page.search) return cachedListingJobs(page)
  try {
    return await cachedListingJobs(page)
  } catch {
    // Fixed text only: no request values, no upstream message.
    console.error(RELEVANCE_FALLBACK_LOG)
    return defaultListPage({ ...page, sortBy: 'default' })
  }
}

export function getCachedListingJobsCount(params: ListingQuery): Promise<number> {
  return cachedListingJobsCount(withHiddenCopies(normaliseListingFilters(params)))
}

// Used by the admin dashboard (the admin area's job route, itself
// cookie-gated) and by app/jobs/apply/[id]/page.tsx (a public Server
// Component that only ever interpolates title/company_name/location_text/
// description/status into rendered HTML — it never passes the fetched job
// object to a client component, so the wider row here never reaches the
// browser as raw JSON the way /api/jobs/direct's response does).
//
// Returns null only when no such job exists: .single() reports zero rows as
// HTTP 406 with PostgREST code PGRST116, and an id that is not a valid uuid
// (jobs.id is uuid) is refused with code 22P02, so it can match no row
// either. Any other failure is thrown, so the page renders its error page
// with a 500 instead of a 404.
export async function getJobById(id: string): Promise<Job | null> {
  const supabase = getSupabase()
  const { data, error, status } = await supabase
    .from('jobs')
    .select(JOB_COLUMNS_ADMIN)
    .eq('id', id)
    .single()
  if (error && status === 406 && error.code === 'PGRST116') return null
  if (error && error.code === '22P02') return null
  if (error) throw readProblem(`getJobById: jobs query failed (status ${status})`, error)
  if (!data) throw new Error('getJobById: empty response')
  return data as Job
}

// Used by the public job detail page (app/jobs/[slug]/page.tsx). Kept on
// the public allowlist (JOB_COLUMNS), never JOB_COLUMNS_ADMIN — same
// full-row-leak concern as every other public read in this file.
//
// Status filter is intentionally 'active' OR 'expired', not just 'active':
// the daily expire-jobs cron (app/api/cron/expire-jobs/route.ts) flips a
// job's status to 'expired' once its expires_at passes, but the detail page
// must keep serving a job for a long time after that (see
// getJobLifecycleState below) — so a merely time-expired job must still be
// fetchable here. This deliberately does NOT extend to 'draft',
// 'pending_payment', 'pending_approval' (never reviewed/never went live) or
// 'rejected' (explicitly rejected) — those must stay unreachable by slug,
// same as today. 'closed' (employer self-withdrawal via
// closeJobByManageToken) is also deliberately excluded: closing a job is
// independent of expires_at, so a closed-but-not-yet-expired job would
// otherwise read as lifecycle state 'active' — a live-looking page for a
// listing the employer took down. Callers wanting that case handled need a
// different fetch (out of scope here).
export async function getJobBySlug(slug: string): Promise<Job | null> {
  const supabase = getSupabase()
  // canonical_owner is added here only (not to JOB_COLUMNS, which is also
  // the search RPC's return shape): the job page needs it for its one
  // canonical owner (lib/canonical.ts jobCanonicalOwner, D272). status and
  // closed_at likewise, for getJobLifecycleState only; the page does not
  // hand them on.
  const { data, error, status } = await supabase
    .from('jobs')
    .select(`${JOB_COLUMNS}, canonical_owner, status, closed_at`)
    .eq('slug', slug)
    .in('status', ['active', 'expired'])
    .single()
  // null only for zero rows (HTTP 406, PostgREST code PGRST116); any other
  // failure is thrown, so the page shows its error page (500), not a 404.
  if (error && status === 406 && error.code === 'PGRST116') return null
  if (error) throw readProblem(`getJobBySlug: jobs query failed (status ${status})`, error)
  if (!data) throw new Error('getJobBySlug: empty response')
  // See the comment on the JOB_COLUMNS cast in getActiveDirectJobs — same
  // non-literal-string limitation applies here.
  return data as unknown as Job
}

// Up to `limit` other active, currently-live jobs to surface below a job
// detail page. Deliberately stricter than getJobBySlug's own fetch:
// suggestions must only ever be genuinely live roles, never expired ones,
// so this uses the same "status='active' AND not yet expired" condition as
// getActiveDirectJobs rather than getJobBySlug's broadened
// active-or-expired filter.
//
// The list is computed once a night for every live job and saved in
// public.job_similar (lib/similar-jobs.ts, written only by
// /api/cron/similar-jobs, D277). Similarity still comes from the job's own
// title words (similarTitleTokens below): jobs sharing every title word
// first, then the newest jobs sharing any, re-ranked by shared title words.
// Country is a preference (same country first, worldwide to pad), and a
// plain country + recency list is the last resort — deliberately never
// seniority-only: seniority alone (an earlier version's second pass) let a
// same-bucket match on the other side of the world fill the entire list
// even when it had nothing to do with the job being viewed. A page reads
// the saved list by key and re-checks that each listed job is still live;
// no text search runs per page view.

// Job-board boilerplate that carries no topical signal for similarity
// matching — left in, it only widens the candidate set without narrowing
// toward anything meaningful. Exported so the list is reviewable and
// testable on its own.
export const SIMILAR_QUERY_NOISE_TOKENS = new Set([
  'ltd', 'limited', 'plc', 'llp', 'inc', 'uk', 'gb',
  'hybrid', 'remote', 'permanent', 'temporary', 'contract',
  'fulltime', 'parttime', 'full', 'part', 'time',
  'job', 'role', 'vacancy', 'urgent', 'new', 'hiring', 'wanted',
  'required', 'needed', 'month', 'year', 'salary', 'benefits',
  'bonus', 'plus', 'per', 'annum', 'pa', 'k',
])

// Pure salary figures ("28k", "30000", "45,000", "28k-32k" once £ is
// stripped) carry no topical signal.
const SALARY_TOKEN = /^\d[\d,.]*k?(-\d[\d,.]*k?)?$/

// The meaningful words of a job title, in order, lowercased and
// de-duplicated. websearch_to_tsquery gives operator meaning to &, |, !,
// :, (, ), <-> and " and treats a leading "-" as NOT, so tokens are
// stripped to [a-z0-9-] with no leading or trailing hyphen: an
// unsanitised title (e.g. `Accounts & Audit Senior`) could otherwise parse
// unpredictably and silently match nothing. Also dropped: 1-character
// tokens, the words or/and/not, job-board noise, salary figures, and
// single-word country names (the similar-jobs queries already filter by
// country; there is no city list in the codebase, so cities stay).
export function similarTitleTokens(title: string, maxTokens = Infinity): string[] {
  const tokens = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map(token => token.replace(/^-+|-+$/g, ''))
    .filter(Boolean)

  const seen = new Set<string>()
  const kept: string[] = []
  for (const token of tokens) {
    if (kept.length >= maxTokens) break
    if (token.length <= 1) continue
    if (token === 'or' || token === 'and' || token === 'not') continue
    if (SIMILAR_QUERY_NOISE_TOKENS.has(token)) continue
    if (SALARY_TOKEN.test(token)) continue
    if (SINGLE_WORD_COUNTRY_NAMES.has(token)) continue
    if (seen.has(token)) continue
    seen.add(token)
    kept.push(token)
  }
  return kept
}

// Up to 6 title tokens joined with the literal word "OR", which
// websearch_to_tsquery parses as a real disjunction, e.g.
// "Senior Practice Accountant" -> "senior OR practice OR accountant".
export function buildSimilarQuery(title: string): string | null {
  const kept = similarTitleTokens(title, 6)
  return kept.length > 0 ? kept.join(' OR ') : null
}

export interface GetSimilarJobsParams {
  excludeId: string
  platform: string
  title: string
  locationCountry?: string | null
  seniorityLevel?: SeniorityLevel | null
  limit?: number
}

// Only what the "Similar current roles" list on /jobs/[slug] renders
// (title, company, location, salary), plus published_at for the recency
// tie-break. Never search_vector, description or raw_source_data: those
// are the large, TOASTed columns that made the old ranked lookup cost
// ~110k buffers per call, and description has no length limit against
// Vercel's 2 MB data-cache entry cap.
export type SimilarJob = Pick<
  Job,
  'id' | 'slug' | 'title' | 'company_name' | 'location_text' | 'location_country'
  | 'salary_text' | 'salary_min' | 'salary_max' | 'salary_currency' | 'published_at'
>

export const SIMILAR_JOB_COLUMNS =
  'id,slug,title,company_name,location_text,location_country,salary_text,salary_min,salary_max,salary_currency,published_at'

// The saved list's ids, in order: strings only, each once, never the viewed
// job (the table's check already refuses that).
function savedSimilarIds(data: unknown, excludeId: string): string[] {
  const row = Array.isArray(data) ? data[0] : null
  const ids = row && typeof row === 'object' ? (row as { similar_ids?: unknown }).similar_ids : null
  if (!Array.isArray(ids)) return []
  const kept: string[] = []
  for (const id of ids) {
    if (typeof id === 'string' && id !== excludeId && !kept.includes(id)) kept.push(id)
  }
  return kept
}

// One key read of the saved list, then one read of those jobs by id with the
// live filters again (a job may have expired or closed since the nightly
// run), returned in the saved order. Errors throw, so they are never cached.
// With copies hidden (D283) the jobs read leaves out marked copies and the
// list keeps the first job of each title and company.
async function fetchSavedSimilarJobs(excludeId: string, platform: string, hideCopies?: boolean): Promise<SimilarJob[]> {
  const supabase = getSupabase()
  const { data: saved, error: savedError } = await supabase
    .from('job_similar')
    .select('similar_ids')
    .eq('job_id', excludeId)
    .eq('platform', platform)
    .limit(1)
  if (savedError) throw readProblem('getSimilarJobs: saved list query failed', savedError)
  const ids = savedSimilarIds(saved, excludeId)
  if (ids.length === 0) return []

  const nowIso = new Date().toISOString()
  let jobsQuery = supabase
    .from('jobs')
    .select(SIMILAR_JOB_COLUMNS)
    .in('id', ids)
    .eq('status', 'active')
    .contains('platform', [platform])
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
  if (hideCopies) jobsQuery = jobsQuery.is('ai_duplicate_of', null)
  const { data, error } = await jobsQuery.limit(ids.length)
  if (error) throw readProblem('getSimilarJobs: jobs query failed', error)
  const byId = new Map(((data ?? []) as unknown as SimilarJob[]).map(job => [job.id, job]))
  const ordered = ids.flatMap(id => byId.get(id) ?? [])
  if (!hideCopies) return ordered
  const shown = new Set<string>()
  return ordered.filter(job => {
    const key = visibleAdvertKey(job.title, job.company_name)
    if (shown.has(key)) return false
    shown.add(key)
    return true
  })
}

// One hour: the lists change once a night; the re-check of each listed job
// keeps an expired one out within the hour.
const getCachedSavedSimilarJobs = cache(guardCachedRead(['similar-jobs-saved'],
  unstable_cache(fetchSavedSimilarJobs, ['similar-jobs-saved'], { revalidate: 3600, tags: ['jobs', 'related-jobs'] })
))

// seniorityLevel stays part of the public contract (callers already pass
// it) but is intentionally not read here — see the module comment above
// for why seniority no longer backfills this list. title and
// locationCountry are used by the nightly computation, not here.
export async function getSimilarJobs(params: GetSimilarJobsParams): Promise<SimilarJob[]> {
  // Emergency kill switch (incident 2026-11-05): off unless explicitly "true".
  // Returns before any cache or database call, and logs nothing per request.
  if (process.env.SIMILAR_JOBS_ENABLED !== 'true') return []

  const { excludeId, platform, limit = 6 } = params
  try {
    const saved = await (duplicatesHidden()
      ? getCachedSavedSimilarJobs(excludeId, platform, true)
      : getCachedSavedSimilarJobs(excludeId, platform))
    return saved.filter(job => job.id !== excludeId).slice(0, Math.max(0, limit))
  } catch (error) {
    console.error('getSimilarJobs (saved list) error:', errorCode(error))
    reportServerError('similar jobs saved list read failed', new Error('similar jobs query failed'), { area: 'public' })
    return []
  }
}

// No status filter — an employer managing their own listing via its unique
// manage_token should be able to see it regardless of status (pending
// payment, under review, live, closed, etc). Callers (app/api/jobs/manage/
// route.ts, the expire-jobs cron) read status, employer_email, and
// manage_token itself off the result, so this needs the full row.
export async function getJobByManageToken(token: string): Promise<Job | null> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('jobs')
    .select(JOB_COLUMNS_ADMIN)
    .eq('manage_token', token)
    .single()
  // null only for zero rows (PostgREST code PGRST116); any other failure is
  // thrown, so the caller answers a temporary problem, not "not found".
  if (error && error.code === 'PGRST116') return null
  if (error) throw readProblem('getJobByManageToken: jobs query failed', error)
  if (!data) return null
  return data as Job
}

// ── Admin reads ──────────────────────────────────────────────────────────────

const ADMIN_PAGE_SIZE = 50

export async function getAdminJobs(params: {
  status?: string
  source?: string
  platform?: string
  search?: string
  page?: number
}): Promise<{ jobs: Job[]; total: number; failed: boolean }> {
  const supabase = getSupabase('admin')
  const { status, source, platform, search, page = 1 } = params

  const from = (Math.max(1, page) - 1) * ADMIN_PAGE_SIZE
  const to = from + ADMIN_PAGE_SIZE - 1

  let listQuery = supabase
    .from('jobs')
    .select(JOB_COLUMNS_ADMIN)
    .order('created_at', { ascending: false })
    .range(from, to)

  let countQuery = supabase
    .from('jobs')
    .select('*', { count: 'exact', head: true })

  if (status === UNTOLD) {
    listQuery = untoldIn('jobs', listQuery)
    countQuery = untoldIn('jobs', countQuery)
  } else if (status) {
    listQuery = listQuery.eq('status', status)
    countQuery = countQuery.eq('status', status)
  }
  if (source) {
    listQuery = listQuery.eq('source', source)
    countQuery = countQuery.eq('source', source)
  }
  if (platform) {
    listQuery = listQuery.contains('platform', [platform])
    countQuery = countQuery.contains('platform', [platform])
  }
  if (search) {
    const orFilter = `title.ilike.%${search}%,company_name.ilike.%${search}%`
    listQuery = listQuery.or(orFilter)
    countQuery = countQuery.or(orFilter)
  }

  const [{ data, error }, { count, error: countError }] = await Promise.all([listQuery, countQuery])

  if (error) {
    console.error('getAdminJobs list error:', errorCode(error))
    reportServerError('admin job list read failed', new Error('admin job list read failed'), { area: 'admin' })
  }
  if (countError) {
    console.error('getAdminJobs count error:', errorCode(countError))
    reportServerError('admin job count read failed', new Error('admin job count read failed'), { area: 'admin' })
  }

  return {
    jobs: (data ?? []) as Job[],
    total: count ?? 0,
    failed: Boolean(error || countError),
  }
}

export async function getPendingJobsCount(): Promise<number> {
  const supabase = getSupabase()
  const { count } = await supabase
    .from('jobs')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'pending_approval')
  return count ?? 0
}

// Employer-paid active listings only — a narrower business metric than
// "how many jobs can a visitor browse" (most active rows today are
// Adzuna-sourced, not employer-posted, so this can legitimately read much
// lower than the site's real browsable job count). Not currently used by
// any public page — see getBrowsableJobsCount below for the footer/hub-page
// stat, which counts what /jobs/listings itself would actually return.
export async function getActiveJobsCount(platform: string): Promise<number> {
  const supabase = getSupabase()
  const { count } = await supabase
    .from('jobs')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'active')
    .eq('source', 'employer')
    .contains('platform', [platform])
  return count ?? 0
}

// ── The jobs total (owner decision D108, 11 Nov 2026) ───────────────────────
//
// "How many jobs can a visitor currently browse": status 'active', on this
// platform, not past its own expiry, with NO source restriction, so it
// agrees with what /jobs/listings shows for the plain list.
//
// Where the number comes from is set by JOBS_TOTAL_SOURCE:
//   - 'precount' (default): the row public.site_counts['jobs_browsable:<platform>'],
//     written every 10 minutes by public.refresh_site_counts() (see
//     migrations/0009_site_counts_and_jobs_browsable_index.sql). Missing, unreadable, or older
//     than PRECOUNT_MAX_AGE_MS: fall through to the estimate.
//   - 'estimate': PostgREST's estimated count with the same filter. On
//     failure: fall through to none.
//   - 'none': no total (null). The jobs list then pages with Previous/Next;
//     the footer, home page and jobs hub show their non-numeric wording.
// Nothing here throws; each fall-through writes one fixed log line.

export type JobsTotalSource = 'precount' | 'estimate' | 'none'

export const PRECOUNT_MAX_AGE_MS = 6 * 60 * 60 * 1000

export const JOBS_TOTAL_LOG = {
  invalidSource:   'jobs total: JOBS_TOTAL_SOURCE not recognised, using precount',
  precountMissing: 'jobs total: pre-counted row missing, using estimate',
  precountStale:   'jobs total: pre-counted row older than 6 hours, using estimate',
  precountFailed:  'jobs total: pre-counted row could not be read, using estimate',
  estimateFailed:  'jobs total: estimate failed, showing no total',
} as const

const JOBS_TOTAL_SOURCES: readonly JobsTotalSource[] = ['precount', 'estimate', 'none']
let invalidSourceLogged = false

export function jobsTotalSource(): JobsTotalSource {
  const raw = process.env.JOBS_TOTAL_SOURCE?.trim().toLowerCase()
  if (!raw) return 'precount'
  if ((JOBS_TOTAL_SOURCES as readonly string[]).includes(raw)) return raw as JobsTotalSource
  if (!invalidSourceLogged) {
    invalidSourceLogged = true
    console.warn(JOBS_TOTAL_LOG.invalidSource)
  }
  return 'precount'
}

// Tests only: allow the invalid-value line to be logged again.
export function resetJobsTotalSourceWarning(): void {
  invalidSourceLogged = false
}

// With copies hidden, the pre-counted primaries that migrations/0021 adds
// to the same table ('jobs_primary:<platform>' and its country rows).
export function siteCountKey(platform: string, hideCopies = false): string {
  return `${hideCopies ? 'jobs_primary' : 'jobs_browsable'}:${platform}`
}

interface PrecountRow {
  value: number
  updatedAt: number
}

// One primary-key read. Throws on any error or unexpected shape, so nothing
// is cached for it; a missing row is a real answer (null) and is cached
// like any other for the two minutes below.
async function fetchJobsPrecount(platform: string, hideCopies?: boolean): Promise<PrecountRow | null> {
  const { data, error, status } = await getSupabase('publicRead')
    .from('site_counts')
    .select('value, updated_at')
    .eq('key', siteCountKey(platform, hideCopies === true))
    .maybeSingle()
  if (error) throw new Error(`site_counts read failed (status ${status})`)
  if (data === null || data === undefined) return null
  const row = data as { value?: unknown; updated_at?: unknown }
  const value = typeof row.value === 'number' ? row.value : typeof row.value === 'string' ? Number(row.value) : NaN
  const updatedAt = typeof row.updated_at === 'string' ? Date.parse(row.updated_at) : NaN
  if (!Number.isSafeInteger(value) || value < 0 || Number.isNaN(updatedAt)) {
    throw new Error('site_counts row has an unexpected shape')
  }
  return { value, updatedAt }
}

// Two minutes: with the 10-minute refresh, the total a visitor sees is at
// most about 12.5 minutes old (10 + 2 + the cache guard's 30-second hold).
const cachedJobsPrecount = guardCachedRead(['site-counts-jobs-browsable'], unstable_cache(fetchJobsPrecount, ['site-counts-jobs-browsable'], {
  revalidate: 120,
  tags: ['counts', 'jobs'],
}))

// The estimate. Failures throw inside the cached function, because
// unstable_cache stores whatever it returns and nothing when it throws. A
// missing count with no error counts as a failure too.
async function fetchBrowsableJobsCount(platform: string, hideCopies?: boolean): Promise<number> {
  const supabase = getSupabase('publicHeavyRead')
  const nowIso = new Date().toISOString()
  let query = supabase
    .from('jobs')
    .select('*', { count: 'estimated', head: true })
    .eq('status', 'active')
    .contains('platform', [platform])
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
  if (hideCopies) query = query.is('ai_duplicate_of', null)
  const { count, error, status } = await query
  if (error) throw readProblem(`jobs count query failed (status ${status})`, error)
  if (count === null) throw new Error(`jobs count query returned no count (status ${status})`)
  return count
}

const cachedBrowsableJobsCount = guardCachedRead(['getBrowsableJobsCount'], unstable_cache(fetchBrowsableJobsCount, ['getBrowsableJobsCount'], {
  revalidate: 3600,
  tags: ['counts', 'jobs'],
}))

// The total for the plain jobs list, or null when there is none.
export async function getBrowsableJobsTotal(platform: string): Promise<number | null> {
  const source = jobsTotalSource()
  if (source === 'none') return null
  const hideCopies = duplicatesHidden()

  if (source === 'precount') {
    try {
      const row = await (hideCopies ? cachedJobsPrecount(platform, true) : cachedJobsPrecount(platform))
      if (row === null) console.warn(JOBS_TOTAL_LOG.precountMissing)
      else if (Date.now() - row.updatedAt > PRECOUNT_MAX_AGE_MS) console.warn(JOBS_TOTAL_LOG.precountStale)
      else return row.value
    } catch {
      console.warn(JOBS_TOTAL_LOG.precountFailed)
    }
  }

  try {
    return await (hideCopies ? cachedBrowsableJobsCount(platform, true) : cachedBrowsableJobsCount(platform))
  } catch (error) {
    console.error(JOBS_TOTAL_LOG.estimateFailed)
    reportServerError('job count read failed', error, { area: 'public' })
    return null
  }
}

// The footer, home page and jobs hub keep their number contract: 0 when
// there is no total, which they already show as non-numeric wording.
export async function getBrowsableJobsCount(platform: string): Promise<number> {
  return (await getBrowsableJobsTotal(platform)) ?? 0
}

// Two layers, each solving a different problem:
//   - unstable_cache (inside getBrowsableJobsTotal) persists the result
//     across requests/instances (Vercel backs this with its own shared Data
//     Cache, not per-instance memory): 2 minutes for the pre-counted row,
//     1 hour for the estimate fallback. It runs in the footer of nearly
//     every page. `platform` is passed as the
//     wrapped function's own argument, and per Next.js's documented
//     unstable_cache behaviour the arguments passed to the returned function
//     are always part of the cache key (in addition to the keyParts array) —
//     so 'ab' and 'et' calls are genuinely separate cache entries; this is
//     NOT a single shared count.
//   - react's cache() stays on the outside for the reason it was added
//     originally: the root layout (Footer) and the jobs hub page
//     (JobsHubClient) both need this count on the same page load, and
//     without it each would still run its own separate call within one
//     request even with unstable_cache underneath (cache() memoises the
//     in-flight promise itself for genuinely concurrent same-argument
//     calls in one render; unstable_cache alone doesn't guarantee that).
// Deliberately not used more broadly than these two call sites — see the
// job-count fix report for why the rest of the site's "live jobs" copy was
// reworded instead of wired to a live count.
export const getCachedBrowsableJobsCount = cache(getBrowsableJobsCount)

// ── Pre-counted totals for one-country lists (speed job part 3) ─────────────
//
// public.refresh_site_counts() also writes, every 10 minutes:
//   jobs_browsable:<platform>:country:<location_country exactly as stored>
// A list whose ONLY filter is one country takes its total from that row
// (any sort: a sort never changes a count). Search words never use a
// pre-counted row: they always count live. Only in 'precount' mode: in
// 'estimate' and 'none' modes filtered lists keep their live count, as
// before. A missing, unreadable or stale row gives null, and the caller
// counts live as before.

export const FILTER_TOTAL_LOG = {
  missing: 'jobs total: pre-counted filter row missing, counting live',
  stale:   'jobs total: pre-counted filter row older than 6 hours, counting live',
  failed:  'jobs total: pre-counted filter rows could not be read, counting live',
} as const

// The site_counts key for this request, or null when it has none: null for
// the plain list (getBrowsableJobsTotal has its own row) and for anything
// with search words or any filter other than one country.
export function filterPrecountKey(params: ListingQuery, hideCopies = false): string | null {
  const { platform, locationCountry, search, ...others } = normaliseListingFilters(params)
  if (Object.values(others).some(value => value !== undefined)) return null
  if (locationCountry !== undefined && search === undefined) {
    return `${siteCountKey(platform, hideCopies)}:country:${locationCountry}`
  }
  return null
}

interface FilterPrecountRow extends PrecountRow {
  key: string
}

// Every filter row of one platform in one query (a few hundred small rows
// at most). LIKE treats '_' as any character, so rows are kept only when
// the key really starts with the prefix. Throws on any error or unexpected
// shape, so nothing is cached for it.
async function fetchFilterPrecounts(platform: string, hideCopies?: boolean): Promise<FilterPrecountRow[]> {
  const prefix = `${siteCountKey(platform, hideCopies === true)}:`
  const { data, error, status } = await getSupabase('publicRead')
    .from('site_counts')
    .select('key, value, updated_at')
    .like('key', `${prefix}%`)
  if (error) throw new Error(`site_counts filter read failed (status ${status})`)
  if (!Array.isArray(data)) throw new Error('site_counts filter read returned no list')
  const rows: FilterPrecountRow[] = []
  for (const raw of data as Array<{ key?: unknown; value?: unknown; updated_at?: unknown }>) {
    if (typeof raw.key !== 'string' || !raw.key.startsWith(prefix)) continue
    const value = typeof raw.value === 'number' ? raw.value : typeof raw.value === 'string' ? Number(raw.value) : NaN
    const updatedAt = typeof raw.updated_at === 'string' ? Date.parse(raw.updated_at) : NaN
    if (!Number.isSafeInteger(value) || value < 0 || Number.isNaN(updatedAt)) {
      throw new Error('site_counts filter row has an unexpected shape')
    }
    rows.push({ key: raw.key, value, updatedAt })
  }
  return rows
}

// Two minutes, as for the plain-list row: at most about 12.5 minutes old.
const cachedFilterPrecounts = guardCachedRead(['site-counts-jobs-filters'], unstable_cache(fetchFilterPrecounts, ['site-counts-jobs-filters'], {
  revalidate: 120,
  tags: ['counts', 'jobs'],
}))

// The pre-counted total for a one-country list, or null. Never throws;
// reads nothing for any other request (search words included).
export async function getPrecountedFilterTotal(params: ListingQuery): Promise<number | null> {
  if (jobsTotalSource() !== 'precount') return null
  const hideCopies = duplicatesHidden()
  const key = filterPrecountKey(params, hideCopies)
  if (key === null) return null
  try {
    const platform = normaliseListingFilters(params).platform
    const rows = await (hideCopies ? cachedFilterPrecounts(platform, true) : cachedFilterPrecounts(platform))
    const row = rows.find(r => r.key === key)
    if (!row) {
      console.warn(FILTER_TOTAL_LOG.missing)
      return null
    }
    if (Date.now() - row.updatedAt > PRECOUNT_MAX_AGE_MS) {
      console.warn(FILTER_TOTAL_LOG.stale)
      return null
    }
    return row.value
  } catch {
    console.warn(FILTER_TOTAL_LOG.failed)
    return null
  }
}

export interface ActiveJobCountry {
  country: string
  count: number
}

// ── The country menu's list ─────────────────────────────────────────────────
//
// Real location_country values for a platform, each with its browsable job
// count, taken from the same pre-counted rows as the one-country totals
// (jobs_browsable:<platform>:country:<name>, written every 10 minutes by
// public.refresh_site_counts() with the same "browsable" filter). It reuses
// the cached filter-row read above, so it adds no database query and no
// cache entry. An empty list means "use the page's built-in list".

export const COUNTRY_LIST_LOG = {
  missing: 'country list: no pre-counted country rows, using the built-in list',
  stale:   'country list: pre-counted country rows older than 6 hours, using the built-in list',
  failed:  'country list: pre-counted rows could not be read, using the built-in list',
} as const

// Pure: the platform's country rows that are fresh by the same rule as
// getPrecountedFilterTotal, ordered count descending then country
// ascending. The name is everything after the prefix (names can contain
// spaces, commas and other punctuation). Rows with a count that is not a
// whole number above zero are left out. Only real countries reach the
// menu: a row is kept only when its name is one of the canonical country
// names (lib/ingestion/countries.ts) or exactly 'Worldwide'.
const COUNTRY_MENU_NAMES: ReadonlySet<string> = new Set([...COUNTRY_CANONICAL_NAMES, 'Worldwide'])

export function countryListFromPrecounts(
  rows: ReadonlyArray<{ key: string; value: number; updatedAt: number }>,
  platform: string,
  now: number,
  hideCopies = false,
): ActiveJobCountry[] {
  const prefix = `${siteCountKey(platform, hideCopies)}:country:`
  const list: ActiveJobCountry[] = []
  for (const row of rows) {
    if (!row.key.startsWith(prefix)) continue
    const country = row.key.slice(prefix.length)
    if (country === '' || !Number.isSafeInteger(row.value) || row.value <= 0) continue
    if (now - row.updatedAt > PRECOUNT_MAX_AGE_MS) continue
    if (!COUNTRY_MENU_NAMES.has(country)) continue
    list.push({ country, count: row.value })
  }
  return list.sort((a, b) =>
    b.count - a.count || (a.country < b.country ? -1 : a.country > b.country ? 1 : 0))
}

// Never throws. cache() collapses duplicate calls within one render.
export const getCachedActiveJobCountries = cache(async (platform: string): Promise<ActiveJobCountry[]> => {
  const p = platform.trim()
  const hideCopies = duplicatesHidden()
  let rows: FilterPrecountRow[]
  try {
    rows = await (hideCopies ? cachedFilterPrecounts(p, true) : cachedFilterPrecounts(p))
  } catch (error) {
    console.warn(COUNTRY_LIST_LOG.failed)
    reportServerError('job countries cached read failed', error, { area: 'public' })
    return []
  }
  const now = Date.now()
  const list = countryListFromPrecounts(rows, p, now, hideCopies)
  if (list.length === 0) {
    const prefix = `${siteCountKey(p, hideCopies)}:country:`
    const countryRows = rows.filter(r => r.key.startsWith(prefix))
    const allStale = countryRows.length > 0 && countryRows.every(r => now - r.updatedAt > PRECOUNT_MAX_AGE_MS)
    console.warn(allStale ? COUNTRY_LIST_LOG.stale : COUNTRY_LIST_LOG.missing)
  }
  return list
})

// Columns the daily expiry run uses: the paging key, the email rules, the
// fields its two emails show and the job's public address (IndexNow, FI-1).
export const EXPIRY_RUN_COLUMNS: string =
  'id, expires_at, source, employer_email, employer_name, title, company_name, platform, manage_token, impression_count, slug, canonical_owner, quality_flags'

// The position after the last row of a page: rows come oldest first, and
// rows with the same expiry time in id order.
export type ExpiryCursor = { expires_at: string; id: string }

// One page for the daily expiry run.
export type ExpiringJobsPage = {
  // The run's clock reading the windows are measured from.
  now: number
  limit: number
  after?: ExpiryCursor | null
  // Only jobs expiring later than this many days from `now`.
  fromDays?: number
  // Only jobs with at least one impression.
  withImpressions?: boolean
  signal?: AbortSignal
}

const CURSOR_TIME = /^[0-9][0-9T:.+ Z-]{9,40}$/
const CURSOR_ID = /^[0-9A-Za-z-]{1,64}$/

function afterCursor(after: ExpiryCursor): string {
  if (!CURSOR_TIME.test(after.expires_at) || !CURSOR_ID.test(after.id)) {
    throw new Error('expiry page position unreadable')
  }
  const time = `"${after.expires_at}"`
  return `expires_at.gt.${time},and(expires_at.eq.${time},id.gt."${after.id}")`
}

export async function getExpiringJobs(daysFromNow: number, page?: ExpiringJobsPage): Promise<Job[]> {
  const supabase = getSupabase('cron')
  const now = page ? page.now : Date.now()
  const threshold = new Date(now + daysFromNow * 24 * 60 * 60 * 1000).toISOString()

  let query = supabase
    .from('jobs')
    .select(page ? EXPIRY_RUN_COLUMNS : JOB_COLUMNS_ADMIN)
    .eq('status', 'active')
    .not('expires_at', 'is', null)
    .lte('expires_at', threshold)
    .order('expires_at', { ascending: true })

  if (page) {
    if (page.fromDays !== undefined) {
      query = query.gt('expires_at', new Date(now + page.fromDays * 24 * 60 * 60 * 1000).toISOString())
    }
    if (page.withImpressions) query = query.gt('impression_count', 0)
    if (page.after) query = query.or(afterCursor(page.after))
    query = query.order('id', { ascending: true }).limit(page.limit)
    if (page.signal) query = query.abortSignal(page.signal)
  }

  const { data, error } = await query

  // A read error is thrown after its log line, so the run can answer a
  // failure; an empty result is [].
  if (error) {
    console.error('getExpiringJobs error:', problemCode(error))
    throw readProblem('job expiry database request failed', error)
  }
  if (!data) return []
  return data as unknown as Job[]
}

// ── Writes ───────────────────────────────────────────────────────────────────

/**
 * Creates a new job row.
 *
 * Note on dedup: `dedup_hash` is enforced unique by a partial unique index
 * (excludes rejected rows). If an employer submits the same title/company/
 * location combination twice while an earlier submission is still
 * pending_payment/pending_approval/active, this insert throws a Postgres
 * unique-violation (23505) — callers (the checkout route) should surface
 * that as a clear "you already have a listing for this role" error rather
 * than retrying blindly.
 */
export async function createJob(data: JobInsert): Promise<Job> {
  const supabase = getSupabase('publicWrite')

  const source: JobSource = data.source ?? 'employer'
  const slug = `${slugify(data.title)}-${slugify(data.company_name)}-${randomSuffix()}`
  const dedupHash = await computeDedupHash(data.title, data.company_name, data.location_text)
  const qualityScore = computeQualityScore(data)
  const sourceScore = SOURCE_SCORE[source]
  const excerpt = computeExcerpt(data.description)

  // An employer listing waits for payment unless it is posted free (D306);
  // either way nothing goes live before an admin approves it.
  const awaitsPayment = source === 'employer' && data.free_listing !== true
  const status: JobStatus = awaitsPayment ? 'pending_payment' : 'pending_approval'
  const paymentStatus: PaymentStatus = awaitsPayment ? 'unpaid' : 'free'

  const row = {
    source,
    source_job_id: data.source_job_id ?? null,
    source_url: data.source_url ?? null,
    platform: data.platform ?? ['ab'],
    title: data.title,
    slug,
    company_name: data.company_name,
    description: data.description,
    excerpt,
    location_text: data.location_text,
    location_city: data.location_city ?? null,
    location_country: data.location_country ?? null,
    location_remote: data.location_remote ?? false,
    salary_text: data.salary_text ?? null,
    salary_min: data.salary_min ?? null,
    salary_max: data.salary_max ?? null,
    // Left out when unknown: the column has its own default.
    ...(data.salary_currency ? { salary_currency: data.salary_currency } : {}),
    employment_type: data.employment_type ?? null,
    seniority_level: data.seniority_level ?? null,
    category: data.category ?? null,
    qualifications_required: data.qualifications_required ?? [],
    skills_required: data.skills_required ?? [],
    status,
    payment_status: paymentStatus,
    stripe_session_id: data.stripe_session_id ?? null,
    manage_token: data.manage_token ?? null,
    employer_email: data.employer_email,
    employer_name: data.employer_name,
    employer_company: data.employer_company,
    employer_phone: data.employer_phone ?? null,
    apply_method: data.apply_method ?? 'external',
    application_url: data.application_url ?? null,
    application_email: data.application_email ?? null,
    source_score: sourceScore,
    quality_score: qualityScore,
    dedup_hash: dedupHash,
    expires_at: null,
  }

  const { data: inserted, error } = await supabase
    .from('jobs')
    .insert(row)
    .select(JOB_COLUMNS_ADMIN)
    .single()

  if (error) throw readProblem('createJob: insert failed', error)
  if (!inserted) throw new Error('createJob: insert returned no row')

  return inserted as Job
}

// ── Lifecycle state (derived, read-only — no cron, no stored state) ────────
//
// The one rule (owner decision D55) for whether a job is open, used by the
// job page (notice, apply block, JobPosting data, robots) and by both job
// sitemaps. Nothing else may decide that for those uses.
//
//  - 'open': status is 'active' AND it has no end date yet (expires_at null
//    or still in the future).
//  - 'closed': anything else, for the first CLOSED_NOINDEX_AFTER_DAYS days
//    after its end date (still indexable; the page says it has closed).
//  - 'closed_noindex': closed for longer than that.
//
// The DB status value 'closed' (employer self-withdrawal) never reaches the
// job page: getJobBySlug reads only 'active' and 'expired' rows. `now` is a
// parameter so the rule is computed at request time, never inside a cache.

export type JobLifecycleState = 'open' | 'closed' | 'closed_noindex'

export const CLOSED_NOINDEX_AFTER_DAYS = 14

type JobLifecycleFields = Pick<Job, 'status' | 'expires_at' | 'closed_at'>

const DAY_MS = 24 * 60 * 60 * 1000

function isOpenJob(job: JobLifecycleFields, now: number): boolean {
  return job.status === 'active' && (job.expires_at === null || Date.parse(job.expires_at) > now)
}

// When a closed job stopped taking applications, or null for an open job or
// one with no known date.
//  - status 'active' but past its expiry: expires_at (a closed_at left over
//    from an earlier listing period is not this one's end).
//  - any other status: the earliest of expires_at (when already passed) and
//    closed_at. After a normal expiry closed_at is the expiry run's stamp a
//    little after expires_at, so this is expires_at; after an early close
//    (admin or provider withdrawal) it is closed_at.
export function getJobEndDate(job: JobLifecycleFields, now: number = Date.now()): string | null {
  if (isOpenJob(job, now)) return null
  const expiresAt = job.expires_at
  const passedExpiry = expiresAt !== null && Date.parse(expiresAt) <= now ? expiresAt : null
  if (job.status === 'active') return passedExpiry
  const closedAt = job.closed_at
  if (passedExpiry !== null && closedAt !== null) {
    return Date.parse(closedAt) < Date.parse(passedExpiry) ? closedAt : passedExpiry
  }
  return passedExpiry ?? closedAt
}

export function getJobLifecycleState(job: JobLifecycleFields, now: number = Date.now()): JobLifecycleState {
  if (isOpenJob(job, now)) return 'open'
  const endDate = getJobEndDate(job, now)
  // No known end date (none today): closed, but it cannot be aged.
  if (endDate === null) return 'closed'
  return now - Date.parse(endDate) > CLOSED_NOINDEX_AFTER_DAYS * DAY_MS ? 'closed_noindex' : 'closed'
}

// platform and canonical_owner let each sitemap keep only the jobs its
// domain owns (lib/canonical.ts jobCanonicalOwner, D272).
export interface JobSitemapEntry {
  slug: string
  lastModified: Date
  platform: string[]
  canonical_owner: string
}

type JobSitemapRow = {
  id: string
  slug: string
  status: JobStatus
  expires_at: string | null
  closed_at: string | null
  published_at: string | null
  created_at: string
  platform: string[]
  canonical_owner: string
}
const JOB_SITEMAP_COLUMNS = 'id, slug, status, expires_at, closed_at, published_at, created_at, platform, canonical_owner'

// Both job sitemaps list OPEN jobs only (owner decision D55: a job leaves
// the sitemap as soon as it closes). The query asks for status 'active' and
// no passed expiry, so closed rows are not even read; getJobLifecycleState,
// with the same `now`, then has the final say, so the sitemaps and the job
// page always agree.
function openJobsExpiryFilter(nowMs: number): string {
  return `expires_at.is.null,expires_at.gt.${new Date(nowMs).toISOString()}`
}

// Jobs with a very short description are noindex on their page (owner
// decision D321), so both job sitemaps leave them out. The column can be
// null; a job without flags stays listed.
const NOT_BRIEF_FILTER = 'quality_flags.is.null,quality_flags.not.cs.{brief_description}'

// getJobSitemapEntries is used by app/et-sitemap/route.ts (platform 'et');
// the Accounting Body job sitemaps use getJobSitemapChunk below.
// Page size is deliberately 1,000 — the documented PostgREST default —
// rather than whatever this Supabase project's "Max Rows" API setting
// happens to be today (observed: 5,000, itself just a dashboard value
// with no record in this repo). A page size above the server's actual
// ceiling would silently truncate again, exactly the bug this pagination
// exists to fix; 1,000 is correct regardless of what that setting is set
// to, including if it's ever lowered back to its default.
const JOB_SITEMAP_PAGE_SIZE = 1000

// Hard stop so a pathological condition (a bug in the range/termination
// logic, or the query somehow never returning a short page) cannot loop
// forever. 100 pages * 1,000 rows = 100,000 rows — roughly 10x today's
// real browsable job count (~9,870), comfortably beyond any plausible
// near-term growth, but not the unbounded "keep going until the process
// is killed" a much larger or absent bound would allow.
const JOB_SITEMAP_MAX_PAGES = 100

// Pages by key (.gt('id', lastId)), like getJobSitemapChunk below, not by
// OFFSET: an OFFSET page makes the database walk past every skipped row
// again, and each page has its own 6 s request limit (publicRead), so one
// slow page used to drop the whole list. On any page error the result is
// { ok: false } so the route can answer 500 instead of an empty list.
export async function getJobSitemapEntries(
  platform: string
): Promise<{ ok: true; entries: JobSitemapEntry[] } | { ok: false }> {
  const supabase = getSupabase()
  const nowMs = Date.now()
  const allRows: JobSitemapRow[] = []
  let lastId: string | null = null

  for (let page = 0; page < JOB_SITEMAP_MAX_PAGES; page++) {
    let query = supabase
      .from('jobs')
      .select(JOB_SITEMAP_COLUMNS)
      .eq('status', 'active')
      .or(NOT_BRIEF_FILTER)
      .or(openJobsExpiryFilter(nowMs))
      .contains('platform', [platform])

    if (lastId !== null) {
      query = query.gt('id', lastId)
    }

    const { data, error } = await query
      .order('id', { ascending: true })
      .limit(JOB_SITEMAP_PAGE_SIZE)

    if (error || !data) {
      // A failure on any page — not just the first — must not return
      // whatever pages already succeeded as if it were the complete list.
      // A silently partial sitemap is the same class of bug this
      // pagination exists to fix, just caused by a query error instead of
      // a row cap. Discard the accumulated pages: log (if there was an
      // actual error, not just an empty page) and return { ok: false }.
      if (error) {
        console.error('getJobSitemapEntries error:', errorCode(error))
        reportServerError('sitemap jobs read failed', error, { area: 'public' })
      }
      return { ok: false }
    }

    allRows.push(...data)

    if (data.length < JOB_SITEMAP_PAGE_SIZE) break

    lastId = data[data.length - 1].id

    if (page === JOB_SITEMAP_MAX_PAGES - 1) {
      console.error(
        `getJobSitemapEntries: hit the ${JOB_SITEMAP_MAX_PAGES}-page safety bound ` +
        `(${allRows.length} rows) with more still available — investigate before ` +
        'raising it; this is not expected at any plausible current job count.'
      )
      reportServerError('sitemap jobs page limit reached', new Error('sitemap jobs page limit reached'), { area: 'public' })
    }
  }

  return {
    ok: true,
    entries: allRows
      .filter(job => getJobLifecycleState(job, nowMs) === 'open')
      .map(job => ({
        slug: job.slug,
        lastModified: new Date(job.published_at ?? job.created_at),
        platform: job.platform,
        canonical_owner: job.canonical_owner,
      })),
  }
}

// Session 16 — the split-sitemap counterpart to getJobSitemapEntries above,
// scoped to one uuid leading-byte bucket (lib/sitemap-chunks.ts's
// bucketBounds) instead of the whole table. Paginates by keyset
// (.gt('id', lastId)) rather than OFFSET/.range(): as in the table-wide
// read above, a page's logical position here is defined by the last id
// actually seen on the previous page, not by a row count, so it can't
// shift under concurrent inserts. Same status/platform filters and
// lifecycle rule as getJobSitemapEntries — kept unchanged, alongside this,
// since app/et-sitemap/route.ts still calls it directly and is out of
// scope for this split. On any page error the whole chunk is discarded
// (ok: false) rather than served as a silently partial file, mirroring
// getJobSitemapEntries's own "no partial results" contract, but returned
// as a typed result so the route can respond 500 instead of guessing from
// an empty array.
const JOB_CHUNK_PAGE_SIZE = 1000
const JOB_CHUNK_MAX_PAGES = 100

export async function getJobSitemapChunk(
  platform: string,
  bucket: number
): Promise<{ ok: true; entries: JobSitemapEntry[] } | { ok: false }> {
  const supabase = getSupabase()
  const { lower, upper } = bucketBounds(bucket)
  const nowMs = Date.now()
  const allRows: JobSitemapRow[] = []
  let lastId: string | null = null

  for (let page = 0; page < JOB_CHUNK_MAX_PAGES; page++) {
    let query = supabase
      .from('jobs')
      .select(JOB_SITEMAP_COLUMNS)
      .eq('status', 'active')
      .or(NOT_BRIEF_FILTER)
      .or(openJobsExpiryFilter(nowMs))
      .contains('platform', [platform])
      .gte('id', lower)

    if (upper !== null) {
      query = query.lt('id', upper)
    }
    if (lastId !== null) {
      query = query.gt('id', lastId)
    }

    const { data, error } = await query
      .order('id', { ascending: true })
      .limit(JOB_CHUNK_PAGE_SIZE)

    if (error || !data) {
      if (error) {
        console.error(`getJobSitemapChunk(bucket=${bucket}) error:`, errorCode(error))
        reportServerError('sitemap job chunk read failed', error, { area: 'public' })
      }
      return { ok: false }
    }

    allRows.push(...data)

    if (data.length < JOB_CHUNK_PAGE_SIZE) break

    lastId = data[data.length - 1].id

    if (page === JOB_CHUNK_MAX_PAGES - 1) {
      console.error(
        `getJobSitemapChunk(bucket=${bucket}): hit the ${JOB_CHUNK_MAX_PAGES}-page safety ` +
        `bound (${allRows.length} rows) with more still available — investigate before ` +
        'raising it; this is not expected at any plausible current per-bucket job count.'
      )
      reportServerError('sitemap job chunk page limit reached', new Error('sitemap job chunk page limit reached'), { area: 'public' })
    }
  }

  return {
    ok: true,
    entries: allRows
      .filter(job => getJobLifecycleState(job, nowMs) === 'open')
      .map(job => ({
        slug: job.slug,
        lastModified: new Date(job.published_at ?? job.created_at),
        platform: job.platform,
        canonical_owner: job.canonical_owner,
      })),
  }
}

/** The states a listing may be approved or refused from: only one that waits for a person (PA2). */
export const JOB_DECIDED_FROM = 'pending_approval'

// A listing that is no longer waiting (somebody was faster, or a second tab) is left as it is: null.
export async function approveJob(id: string, adminNotes?: string): Promise<Job | null> {
  const supabase = getSupabase('admin')
  const nowIso = new Date().toISOString()
  const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString()

  const update: Record<string, unknown> = {
    status: 'active',
    published_at: nowIso,
    expires_at: expiresAt,
    decision_emailed_at: null, // this decision was told to nobody yet, whatever stood here of an earlier one
  }
  if (adminNotes !== undefined) update.admin_notes = adminNotes

  const { data, error } = await supabase
    .from('jobs')
    .update(update)
    .eq('id', id)
    .eq('status', JOB_DECIDED_FROM)
    .select(JOB_COLUMNS_ADMIN)
    .maybeSingle()

  if (error) throw readProblem('approveJob: update failed', error)
  return data as Job | null
}

export async function rejectJob(id: string, reason: string): Promise<Job | null> {
  const supabase = getSupabase('admin')

  const { data, error } = await supabase
    .from('jobs')
    .update({ status: 'rejected', rejection_reason: reason, decision_emailed_at: null })
    .eq('id', id)
    .eq('status', JOB_DECIDED_FROM)
    .select(JOB_COLUMNS_ADMIN)
    .maybeSingle()

  if (error) throw readProblem('rejectJob: update failed', error)
  return data as Job | null
}

// The fields written when a job reaches its expiry.
export function expiryUpdate(at: Date): { status: 'expired'; closed_at: string } {
  return { status: 'expired', closed_at: at.toISOString() }
}

export async function expireJob(id: string): Promise<void> {
  // Used by admin. One single-row update: the admin limit is far above its
  // work and below every caller's route limit.
  const supabase = getSupabase('admin')
  const { error } = await supabase
    .from('jobs')
    .update(expiryUpdate(new Date()))
    .eq('id', id)

  if (error) throw readProblem('expireJob: update failed', error)
}

// ── Google Indexing API candidates (FI-2, D484) ─────────────────────────────
// The daily Google notice (app/api/cron/google-indexing) reads, flat and
// small, the jobs whose public page changed in the last window: jobs that
// went live (published_at, which approval sets to now) and jobs that closed
// (closed_at). Only pages the sitemaps list or listed (no brief description,
// D321). Each list is capped; the caller orders and budgets them.
export const GOOGLE_INDEXING_COLUMNS = 'id, slug, source, platform, canonical_owner, quality_flags'

export type GoogleIndexingCandidate = {
  id: string
  slug: string
  source: string
  platform: string[] | null
  canonical_owner: string | null
  quality_flags: string[] | null
}

export async function getGoogleIndexingCandidates(
  sinceIso: string,
  nowMs: number,
  limit: number,
  signal?: AbortSignal,
): Promise<{ opened: GoogleIndexingCandidate[]; closedEmployer: GoogleIndexingCandidate[]; closedImported: GoogleIndexingCandidate[] }> {
  const supabase = getSupabase('cron')
  // Live now and published in the window, newest first (idx_jobs_active_platform).
  let opened = supabase
    .from('jobs')
    .select(GOOGLE_INDEXING_COLUMNS)
    .eq('status', 'active')
    .gte('published_at', sinceIso)
    .or(NOT_BRIEF_FILTER)
    .or(openJobsExpiryFilter(nowMs))
    .order('published_at', { ascending: false })
    .limit(limit)
  // Employer jobs closed in the window (idx_jobs_source).
  let closedEmployer = supabase
    .from('jobs')
    .select(GOOGLE_INDEXING_COLUMNS)
    .eq('source', 'employer')
    .in('status', ['expired', 'closed'])
    .gte('closed_at', sinceIso)
    .or(NOT_BRIEF_FILTER)
    .order('closed_at', { ascending: false })
    .limit(limit)
  // Imported jobs closed by the expiry run in the window (idx_jobs_retention_due).
  let closedImported = supabase
    .from('jobs')
    .select(GOOGLE_INDEXING_COLUMNS)
    .eq('status', 'expired')
    .neq('source', 'employer')
    .gte('closed_at', sinceIso)
    .or(NOT_BRIEF_FILTER)
    .order('closed_at', { ascending: false })
    .limit(limit)
  if (signal) {
    opened = opened.abortSignal(signal)
    closedEmployer = closedEmployer.abortSignal(signal)
    closedImported = closedImported.abortSignal(signal)
  }
  const [a, b, c] = await Promise.all([opened, closedEmployer, closedImported])
  for (const r of [a, b, c]) {
    if (r.error) throw readProblem('google indexing candidates read failed', r.error)
  }
  return {
    opened: (a.data ?? []) as GoogleIndexingCandidate[],
    closedEmployer: (b.data ?? []) as GoogleIndexingCandidate[],
    closedImported: (c.data ?? []) as GoogleIndexingCandidate[],
  }
}

// Used by the daily expiry run: closes the listed jobs that are still active
// in one update and returns the ids it closed. Jobs closed already are left
// as they are.
export async function expireJobsByIds(ids: string[], at: Date, signal?: AbortSignal): Promise<string[]> {
  if (ids.length === 0) return []
  const supabase = getSupabase('cron')
  let query = supabase.from('jobs').update(expiryUpdate(at)).in('id', ids).eq('status', 'active').select('id')
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query

  if (error) throw readProblem('job expiry database request failed', error)
  return ((data ?? []) as { id: string }[]).map((row) => row.id)
}

const TERMINAL_STATUSES: JobStatus[] = ['closed', 'expired', 'rejected']

/**
 * Employer self-service withdrawal via manage_token. Idempotent: if the job
 * is already in a terminal status it is returned as-is rather than erroring
 * or re-firing the close (an employer double-clicking or reloading the
 * manage page should never see a failure).
 */
export async function closeJobByManageToken(token: string): Promise<Job | null> {
  const job = await getJobByManageToken(token)
  if (!job) return null

  if (TERMINAL_STATUSES.includes(job.status)) {
    return job
  }

  const supabase = getSupabase('publicWrite')
  const { data, error } = await supabase
    .from('jobs')
    .update({ status: 'closed', closed_at: new Date().toISOString() })
    .eq('id', job.id)
    .select(JOB_COLUMNS_ADMIN)
    .single()

  if (error) throw readProblem('closeJobByManageToken: update failed', error)
  if (!data) throw new Error('closeJobByManageToken: update returned no row')
  return data as Job
}

/**
 * Marks a job as paid. `stripe_session_id` and `stripe_payment_intent_id`
 * are legacy column names from the original Stripe integration — they now
 * store the payment provider's references regardless of which provider
 * (Lemon Squeezy or otherwise) processed the payment. Renaming the columns
 * is out of scope; only the parameter names here are provider-agnostic.
 */
export async function markJobPaid(
  id: string,
  providerSessionId: string,
  providerOrderId: string,
  pricePaidPence: number
): Promise<Job | null> {
  const supabase = getSupabase('publicWrite')

  const { data, error } = await supabase
    .from('jobs')
    .update({
      payment_status: 'paid',
      stripe_session_id: providerSessionId,
      stripe_payment_intent_id: providerOrderId,
      price_paid_pence: pricePaidPence,
      status: 'pending_approval',
    })
    .eq('id', id)
    .eq('status', 'pending_payment') // the payment service may send its message twice: a listing that was decided meanwhile stays decided (E1G)
    .select(JOB_COLUMNS_ADMIN)
    .maybeSingle()

  if (error) throw readProblem('markJobPaid: update failed', error)
  return data as Job | null // null: this listing does not wait for a payment
}

/** PW1: the listing that a paid order stands on and that still waits for our look; null when there is none. For a message of the payment service that comes again. */
export async function getWaitingJobOfOrder(id: string, orderId: string): Promise<Job | null> {
  const { data, error } = await getSupabase('publicWrite').from('jobs').select(JOB_COLUMNS_ADMIN)
    .eq('id', id).eq('stripe_payment_intent_id', orderId).eq('status', 'pending_approval').maybeSingle()
  if (error) throw readProblem('getWaitingJobOfOrder: jobs query failed', error)
  return data as Job | null
}

/** PW1: whether a listing was paid by this order, whatever became of it since. */
export async function isOrderOf(id: string, orderId: string): Promise<boolean> {
  const { data, error } = await getSupabase('publicWrite').from('jobs').select('id').eq('id', id).eq('stripe_payment_intent_id', orderId).maybeSingle()
  if (error) throw readProblem('isOrderOf: jobs query failed', error)
  return data !== null
}

/** FN1: whether a listing still waits for its payment: a refund that comes before the message of its own payment. */
export async function waitsForPayment(id: string): Promise<boolean> {
  const { data, error } = await getSupabase('publicWrite').from('jobs').select('id').eq('id', id).eq('status', 'pending_payment').maybeSingle()
  if (error) throw readProblem('waitsForPayment: jobs query failed', error)
  return data !== null
}

export type RefundedJob = { employer_email: string; employer_name: string; title: string; company_name: string; platform: Job['platform'] }
const REFUNDED_COLUMNS = 'employer_email, employer_name, title, company_name, platform'

/** PW1: a refunded order closes the listing it paid for, and no other. `first`: this call closed it; `again`: it was closed by this refund before; null: no listing carries the order. */
export async function refundJob(id: string, orderId: string, now = new Date()): Promise<{ kind: 'first' | 'again'; job: RefundedJob } | null> {
  const supabase = getSupabase('publicWrite')
  const { data, error } = await supabase.from('jobs').update({ payment_status: 'refunded', status: 'closed', closed_at: now.toISOString() })
    .eq('id', id).eq('stripe_payment_intent_id', orderId).neq('payment_status', 'refunded').select(REFUNDED_COLUMNS).maybeSingle()
  if (error) throw readProblem('refundJob: update failed', error)
  if (data) return { kind: 'first', job: data as RefundedJob }
  const before = await supabase.from('jobs').select(REFUNDED_COLUMNS).eq('id', id).eq('stripe_payment_intent_id', orderId).eq('payment_status', 'refunded').maybeSingle()
  if (before.error) throw readProblem('refundJob: jobs query failed', before.error)
  return before.data ? { kind: 'again', job: before.data as RefundedJob } : null
}

// Best-effort engagement counters. These use a read-then-write pattern
// rather than an atomic SQL increment (supabase-js has no raw-expression
// update helper without an RPC), so under heavy concurrent traffic two
// simultaneous hits can race and undercount by one. Acceptable at Phase 1
// listing volumes; Phase 2 should move these to a Postgres RPC
// (e.g. `increment_job_impressions(job_id)`) for atomicity at scale.

export async function incrementJobImpressions(id: string): Promise<void> {
  try {
    const supabase = getSupabase('publicWrite')
    const { data } = await supabase
      .from('jobs')
      .select('impression_count, click_count')
      .eq('id', id)
      .single()
    if (!data) return

    const impressionCount = (data.impression_count ?? 0) + 1
    const clickCount = data.click_count ?? 0
    const ctr = impressionCount > 0 ? Math.max(0.01, clickCount / impressionCount) : 0.01

    await supabase
      .from('jobs')
      .update({ impression_count: impressionCount, ctr })
      .eq('id', id)
  } catch (err: unknown) {
    console.error('incrementJobImpressions failed (non-fatal):', errorCode(err))
    reportServerError('job impression count failed', err, { area: 'public' })
  }
}

export async function incrementJobClicks(id: string): Promise<void> {
  try {
    const supabase = getSupabase('publicWrite')
    const { data } = await supabase
      .from('jobs')
      .select('impression_count, click_count')
      .eq('id', id)
      .single()
    if (!data) return

    const clickCount = (data.click_count ?? 0) + 1
    const impressionCount = data.impression_count ?? 0
    const ctr = impressionCount > 0 ? Math.max(0.01, clickCount / impressionCount) : 0.01

    await supabase
      .from('jobs')
      .update({ click_count: clickCount, ctr })
      .eq('id', id)
  } catch (err: unknown) {
    console.error('incrementJobClicks failed (non-fatal):', errorCode(err))
    reportServerError('job click count failed', err, { area: 'public' })
  }
}
