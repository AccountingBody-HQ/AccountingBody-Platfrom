// SC-1 (D678, D691, D692): the scholarships directory's rules, one place.
// Every check mirrors a rule of migrations/0050_scholarships.sql, so the admin
// screen refuses what the database would refuse, with a plain reason. Pure
// functions only: no database, no network.

export const SCHOLARSHIP_LEVELS = ['bachelor', 'master', 'phd', 'postdoc', 'diploma', 'professional'] as const
export const SCHOLARSHIP_FIELDS = ['accounting', 'finance', 'business', 'economics', 'any'] as const
export const SCHOLARSHIP_FUNDING = ['full', 'partial', 'tuition', 'stipend'] as const
export const SCHOLARSHIP_KINDS = ['scholarship', 'funded_programme'] as const
export const SCHOLARSHIP_STATUSES = ['draft', 'pending_review', 'published', 'closed', 'archived'] as const
/** The owner's ten destinations to start (D678). */
export const SCHOLARSHIP_REGIONS = ['europe', 'united-states', 'canada', 'australia', 'new-zealand', 'china', 'hong-kong', 'south-korea', 'singapore', 'japan'] as const

export type ScholarshipLevel = typeof SCHOLARSHIP_LEVELS[number]
export type ScholarshipField = typeof SCHOLARSHIP_FIELDS[number]
export type ScholarshipFunding = typeof SCHOLARSHIP_FUNDING[number]
export type ScholarshipKind = typeof SCHOLARSHIP_KINDS[number]
export type ScholarshipStatus = typeof SCHOLARSHIP_STATUSES[number]
export type ScholarshipRegion = typeof SCHOLARSHIP_REGIONS[number]

export interface ScholarshipSource { label: string; url: string; readOn: string }

export interface Scholarship {
  id: string
  slug: string
  title: string
  provider: string
  kind: ScholarshipKind
  status: ScholarshipStatus
  levels: ScholarshipLevel[]
  fields: ScholarshipField[]
  funding: ScholarshipFunding
  summary: string
  benefits: string
  eligibility: string
  howToApply: string
  destinationRegion: ScholarshipRegion
  destinationCountries: string[]
  eligibleAll: boolean
  eligibleCountries: string[]
  eligibilityNote: string
  opensOn: string | null
  deadline: string | null
  deadlineNote: string
  recurring: boolean
  usualOpenMonth: number | null
  officialUrl: string
  applyUrl: string
  sources: ScholarshipSource[]
  lastCheckedAt: string | null
  linkOk: boolean | null
  /** SC-4: when the links were last tried, and how many checks in a row found one broken (admin reads only). */
  linkCheckedAt: string | null
  linkFailCount: number
  /** SC-5 (D724): the official page's fingerprint at the last check, and at the last approved review (admin reads only). */
  pageFingerprint: string | null
  pageFingerprintReviewed: string | null
  updatedAt: string | null
  publishedAt: string | null
}

/** What the admin form sends: everything but the database's own fields. */
export type ScholarshipInput = Omit<Scholarship, 'id' | 'status' | 'lastCheckedAt' | 'linkOk' | 'linkCheckedAt' | 'linkFailCount' | 'pageFingerprint' | 'pageFingerprintReviewed' | 'updatedAt' | 'publishedAt'>

export const SCHOLARSHIP_COLUMNS =
  'id, slug, title, provider, kind, status, levels, fields, funding, summary, benefits, eligibility, how_to_apply, destination_region, destination_countries, eligible_all, eligible_countries, eligibility_note, opens_on, deadline, deadline_note, recurring, usual_open_month, official_url, apply_url, sources, last_checked_at, link_ok, updated_at, published_at'

/** SC-4 (migration 0053): the admin's columns = the public ones plus the link-check record. The public reader keeps SCHOLARSHIP_COLUMNS. */
export const SCHOLARSHIP_ADMIN_COLUMNS = `${SCHOLARSHIP_COLUMNS}, link_checked_at, link_fail_count, page_fingerprint, page_fingerprint_reviewed`

/** Text limits, as the table's scholarships_texts rule. */
export const LIMITS = { title: 160, provider: 160, summary: 1200, benefits: 2000, eligibility: 3000, howToApply: 2000, eligibilityNote: 300, deadlineNote: 300, slug: 90 } as const

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** The real ISO 3166-1 alpha-2 country codes (249). A country page matches on these, so nothing else is kept. */
export const ISO_COUNTRY_CODES: ReadonlySet<string> = new Set([
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ',
  'BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR',
  'CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR',
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU',
  'ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ',
  'LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ',
  'MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF',
  'PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI',
  'SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR',
  'TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW',
].join(' ').split(' '))
/** Codes often written for the real ones: the UK is GB, Greece is GR. */
const CODE_ALIASES: Record<string, string> = { UK: 'GB', EL: 'GR' }

/** One country code → the real ISO code, or null (never guessed). */
export function countryCode(v: string): string | null {
  const c = v.trim().toUpperCase()
  const real = CODE_ALIASES[c] ?? c
  return ISO_COUNTRY_CODES.has(real) ? real : null
}

/** True for a real calendar date written YYYY-MM-DD (2027-02-29 and 2027-13-45 are not). */
export function isRealDate(v: string): boolean {
  if (!DATE.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

const isIn = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

// Letters that have no accent to strip (NFKD leaves them whole), written the
// usual way in plain letters, so a name such as "Skłodowska" keeps every letter.
const PLAIN_LETTERS: Record<string, string> = {
  'ł': 'l', 'ø': 'o', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ı': 'i',
}

/** An address part from a title: lower case, letters and digits, single hyphens, at most 90 characters. */
export function slugify(title: string): string {
  return title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[łøđðþßæœı]/g, ch => PLAIN_LETTERS[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.slug).replace(/-+$/, '')
}

/** True for an https address with a host (the only kind the table allows). */
export function isHttpsUrl(v: string): boolean {
  if (!/^https:\/\//.test(v)) return false
  try {
    return new URL(v).hostname.includes('.')
  } catch {
    return false
  }
}

function sourcesFrom(v: unknown): ScholarshipSource[] {
  if (!Array.isArray(v)) return []
  return v.flatMap(x => {
    if (!x || typeof x !== 'object') return []
    const o = x as Record<string, unknown>
    const s = { label: str(o.label).trim(), url: str(o.url).trim(), readOn: str(o.readOn ?? o.read_on).trim() }
    return s.label && s.url ? [s] : []
  })
}

/** A database row → a Scholarship; null when the row is not one. */
export function scholarshipFromRow(row: unknown): Scholarship | null {
  if (!row || typeof row !== 'object') return null
  const r = row as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.slug !== 'string' || !isIn(SCHOLARSHIP_STATUSES, r.status) || !isIn(SCHOLARSHIP_REGIONS, r.destination_region)) return null
  return {
    id: r.id, slug: r.slug, title: str(r.title), provider: str(r.provider),
    kind: isIn(SCHOLARSHIP_KINDS, r.kind) ? r.kind : 'scholarship', status: r.status,
    levels: strList(r.levels).filter((x): x is ScholarshipLevel => isIn(SCHOLARSHIP_LEVELS, x)),
    fields: strList(r.fields).filter((x): x is ScholarshipField => isIn(SCHOLARSHIP_FIELDS, x)),
    funding: isIn(SCHOLARSHIP_FUNDING, r.funding) ? r.funding : 'partial',
    summary: str(r.summary), benefits: str(r.benefits), eligibility: str(r.eligibility), howToApply: str(r.how_to_apply),
    destinationRegion: r.destination_region, destinationCountries: strList(r.destination_countries),
    eligibleAll: r.eligible_all === true, eligibleCountries: strList(r.eligible_countries), eligibilityNote: str(r.eligibility_note),
    opensOn: typeof r.opens_on === 'string' ? r.opens_on : null, deadline: typeof r.deadline === 'string' ? r.deadline : null,
    deadlineNote: str(r.deadline_note), recurring: r.recurring === true,
    usualOpenMonth: typeof r.usual_open_month === 'number' ? r.usual_open_month : null,
    officialUrl: str(r.official_url), applyUrl: str(r.apply_url), sources: sourcesFrom(r.sources),
    lastCheckedAt: typeof r.last_checked_at === 'string' ? r.last_checked_at : null,
    linkOk: typeof r.link_ok === 'boolean' ? r.link_ok : null,
    linkCheckedAt: typeof r.link_checked_at === 'string' ? r.link_checked_at : null,
    linkFailCount: typeof r.link_fail_count === 'number' && Number.isInteger(r.link_fail_count) && r.link_fail_count > 0 ? r.link_fail_count : 0,
    pageFingerprint: typeof r.page_fingerprint === 'string' ? r.page_fingerprint : null,
    pageFingerprintReviewed: typeof r.page_fingerprint_reviewed === 'string' ? r.page_fingerprint_reviewed : null,
    updatedAt: typeof r.updated_at === 'string' ? r.updated_at : null,
    publishedAt: typeof r.published_at === 'string' ? r.published_at : null,
  }
}

/** Any object (form or AI draft) → a tidy input: trimmed texts, known values only, real country codes and dates. */
export function inputFrom(v: unknown): ScholarshipInput {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const codes = (x: unknown) => Array.from(new Set(strList(x).map(countryCode).filter((c): c is string => c !== null)))
  const date = (x: unknown) => (typeof x === 'string' && isRealDate(x.trim()) ? x.trim() : null)
  const month = typeof o.usualOpenMonth === 'number' && Number.isInteger(o.usualOpenMonth) ? o.usualOpenMonth : null
  const title = str(o.title).trim()
  return {
    slug: str(o.slug).trim() || slugify(title),
    title, provider: str(o.provider).trim(),
    kind: isIn(SCHOLARSHIP_KINDS, o.kind) ? o.kind : 'scholarship',
    levels: Array.from(new Set(strList(o.levels).filter((x): x is ScholarshipLevel => isIn(SCHOLARSHIP_LEVELS, x)))),
    fields: Array.from(new Set(strList(o.fields).filter((x): x is ScholarshipField => isIn(SCHOLARSHIP_FIELDS, x)))),
    funding: isIn(SCHOLARSHIP_FUNDING, o.funding) ? o.funding : ('' as ScholarshipFunding),
    summary: str(o.summary).trim(), benefits: str(o.benefits).trim(), eligibility: str(o.eligibility).trim(), howToApply: str(o.howToApply).trim(),
    destinationRegion: isIn(SCHOLARSHIP_REGIONS, o.destinationRegion) ? o.destinationRegion : ('' as ScholarshipRegion),
    destinationCountries: codes(o.destinationCountries),
    eligibleAll: o.eligibleAll === true, eligibleCountries: o.eligibleAll === true ? [] : codes(o.eligibleCountries),
    eligibilityNote: str(o.eligibilityNote).trim(),
    opensOn: date(o.opensOn), deadline: date(o.deadline), deadlineNote: str(o.deadlineNote).trim(),
    recurring: o.recurring === true, usualOpenMonth: month,
    officialUrl: str(o.officialUrl).trim(), applyUrl: str(o.applyUrl).trim(), sources: sourcesFrom(o.sources),
  }
}

/** Why an input cannot be SAVED (any status): the table's hard rules. Empty = fine. */
export function saveProblems(i: ScholarshipInput): string[] {
  const p: string[] = []
  if (!SLUG.test(i.slug) || i.slug.length > LIMITS.slug) p.push('The address part must be lower-case letters, digits and single hyphens (at most 90).')
  if (i.title.length < 3 || i.title.length > LIMITS.title) p.push('The title must be 3 to 160 characters.')
  if (i.provider.length < 2 || i.provider.length > LIMITS.provider) p.push('The provider must be 2 to 160 characters.')
  if (!isIn(SCHOLARSHIP_FUNDING, i.funding)) p.push('Choose the funding.')
  if (!isIn(SCHOLARSHIP_REGIONS, i.destinationRegion)) p.push('Choose the destination.')
  if (!isHttpsUrl(i.officialUrl)) p.push('The official page must be an https address.')
  if (i.applyUrl && !isHttpsUrl(i.applyUrl)) p.push('The application page must be an https address (or empty).')
  if (i.sources.some(s => !isHttpsUrl(s.url))) p.push('Every source must be an https address.')
  if (i.usualOpenMonth !== null && (i.usualOpenMonth < 1 || i.usualOpenMonth > 12)) p.push('The usual opening month must be 1 to 12.')
  for (const [k, max] of [['summary', LIMITS.summary], ['benefits', LIMITS.benefits], ['eligibility', LIMITS.eligibility], ['howToApply', LIMITS.howToApply], ['eligibilityNote', LIMITS.eligibilityNote], ['deadlineNote', LIMITS.deadlineNote]] as const) {
    if (i[k].length > max) p.push(`A text is too long (${k}: at most ${max}).`)
  }
  return p
}

/** Why an input cannot be PUBLISHED: the save rules plus what a visitor needs. */
export function publishProblems(i: ScholarshipInput): string[] {
  const p = saveProblems(i)
  if (!i.summary) p.push('Add a short summary.')
  if (i.levels.length === 0) p.push('Choose at least one level.')
  if (i.fields.length === 0) p.push('Choose at least one field (or "any subject").')
  if (i.destinationCountries.length === 0) p.push('Add at least one destination country code.')
  if (!i.eligibleAll && i.eligibleCountries.length === 0 && !i.eligibilityNote) p.push('Say who can apply: all countries, a list of country codes, or a note.')
  if (!i.deadline && !i.deadlineNote) p.push('Add the deadline, or a note such as "varies by university".')
  if (i.sources.length === 0) p.push('Add at least one official source.')
  if (i.sources.some(s => !isRealDate(s.readOn))) p.push('Every source needs the date it was read (YYYY-MM-DD).')
  return p
}

/** The status moves the screen offers (nothing is ever deleted; D691). */
export const STATUS_MOVES: Record<ScholarshipStatus, ScholarshipStatus[]> = {
  draft: ['pending_review', 'published', 'archived'],
  pending_review: ['draft', 'published', 'archived'],
  published: ['closed', 'archived'],
  closed: ['published', 'archived'],
  archived: ['draft'],
}

/** The table's column values for an input (snake case). */
export function rowValues(i: ScholarshipInput): Record<string, unknown> {
  return {
    slug: i.slug, title: i.title, provider: i.provider, kind: i.kind, levels: i.levels, fields: i.fields, funding: i.funding,
    summary: i.summary, benefits: i.benefits, eligibility: i.eligibility, how_to_apply: i.howToApply,
    destination_region: i.destinationRegion, destination_countries: i.destinationCountries,
    eligible_all: i.eligibleAll, eligible_countries: i.eligibleCountries, eligibility_note: i.eligibilityNote,
    opens_on: i.opensOn, deadline: i.deadline, deadline_note: i.deadlineNote, recurring: i.recurring, usual_open_month: i.usualOpenMonth,
    official_url: i.officialUrl, apply_url: i.applyUrl,
    sources: i.sources.map(s => ({ label: s.label, url: s.url, read_on: s.readOn })),
  }
}
