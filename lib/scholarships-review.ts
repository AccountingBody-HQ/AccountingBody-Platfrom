// SC-5 (D722, D723, D724): scholarship upkeep through the owner's own Claude
// chat, at no API cost. The admin screen copies a ready prompt (a batch of
// listings to re-check, or one destination to search for missing
// scholarships); the owner pastes it into Claude chat, then pastes the JSON
// answer back. This file turns that answer into cards the owner approves one
// by one. Pure and client-safe: no database, no network, no device storage.
// Nothing here saves anything: an approved card goes through the existing
// admin routes, which check every rule again on the server.
import { parseDraft, sameOrganisation, sameSite, draftHost } from '@/lib/scholarships-parse'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'
import {
  LIMITS, SCHOLARSHIP_FIELDS, SCHOLARSHIP_FUNDING, SCHOLARSHIP_KINDS, SCHOLARSHIP_LEVELS, SCHOLARSHIP_REGIONS,
  countryCode, inputFrom, isHttpsUrl, isRealDate, publishProblems, saveProblems,
  type Scholarship, type ScholarshipInput, type ScholarshipRegion, type ScholarshipSource,
} from '@/lib/scholarships-rules'

/** At most this many listings in one review prompt (longer prompts make the answers less careful). */
export const REVIEW_BATCH = 10
/** At most this many new scholarships asked for in one find-missing prompt. */
export const MISSING_BATCH = 10
/** A pasted answer longer than this is refused (it cannot be one of our answers). */
export const PASTE_MAX_CHARS = 200_000

/** The fields a review may change. The address part (slug) and the destination never change here. */
export const REVIEW_FIELDS = [
  'title', 'provider', 'kind', 'levels', 'fields', 'funding', 'summary', 'benefits', 'eligibility', 'howToApply',
  'destinationCountries', 'eligibleAll', 'eligibleCountries', 'eligibilityNote',
  'opensOn', 'deadline', 'deadlineNote', 'recurring', 'usualOpenMonth', 'officialUrl', 'applyUrl',
] as const
export type ReviewField = (typeof REVIEW_FIELDS)[number]

export const REVIEW_VERDICTS = ['unchanged', 'changed', 'ended', 'could_not_open'] as const
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number]

export type OfficialSource = { name: string; url: string }

/** The facts of a listing as the prompt shows them (our own field names). */
function factsOf(s: Scholarship): Record<string, unknown> {
  const i = inputFrom(s)
  const o: Record<string, unknown> = { slug: s.slug }
  for (const k of REVIEW_FIELDS) o[k] = i[k]
  return o
}

const LISTS = [
  `"kind": one of ${JSON.stringify(SCHOLARSHIP_KINDS)}`,
  `"levels": array of ${JSON.stringify(SCHOLARSHIP_LEVELS)}`,
  `"fields": array of ${JSON.stringify(SCHOLARSHIP_FIELDS)} ("any" when any subject)`,
  `"funding": one of ${JSON.stringify(SCHOLARSHIP_FUNDING)}`,
  '"destinationCountries" and "eligibleCountries": ISO 3166-1 alpha-2 codes (GB, not UK)',
  '"opensOn" and "deadline": "YYYY-MM-DD" or null; "usualOpenMonth": 1-12 or null',
  '"officialUrl" and "applyUrl": https addresses on the scholarship\'s own official website',
].join('; ')

/** The prompt that asks Claude chat to re-check a batch of listings against their official pages. */
export function reviewPrompt(list: readonly Scholarship[], today: string): string {
  const batch = list.slice(0, REVIEW_BATCH)
  return [
    `Today is ${today}. You are checking a directory of scholarships for accounting and finance students against the providers' official websites.`,
    'Turn web search on. For EACH listing below, open its officialUrl and, if needed, other pages of THE SAME official website only. Never use any other website (no news, blogs, forums or scholarship directories).',
    'Then decide one verdict per listing:',
    '- "unchanged": every fact below is still correct;',
    '- "changed": something is different now (for example new dates for the next round, changed amounts, changed eligibility, a moved page);',
    '- "ended": the official website says the scholarship has stopped for good;',
    '- "could_not_open": you could not open or read the official website.',
    'Rules: use ONLY what the official pages say; never guess a date, amount or country; write every text in your own plain English words, never copy sentences;',
    'for "changed", give ONLY the fields that changed, with their complete new value, using exactly our field names and values;',
    `field names you may change: ${REVIEW_FIELDS.join(', ')} (never slug); values: ${LISTS};`,
    'every verdict needs at least one "evidence" item: the official page address you read and a short note in your own words saying what it shows.',
    'Answer with ONE JSON object and nothing else, in exactly this shape:',
    '{"reviewed": [{"slug": "...", "verdict": "unchanged" | "changed" | "ended" | "could_not_open", "changes": {"deadline": "2027-02-01"}, "evidence": [{"url": "https://...", "note": "..."}]}]}',
    `There are ${batch.length} listings; answer for every one, in the same order.`,
    'LISTINGS:',
    JSON.stringify(batch.map(factsOf), null, 1),
  ].join('\n')
}

/** The prompt that asks Claude chat for scholarships we do not list yet, for one destination. */
export function findMissingPrompt(region: ScholarshipRegion, regionName: string, existing: readonly Scholarship[], sources: readonly OfficialSource[], today: string): string {
  const ours = existing.map(s => ({ title: s.title, officialUrl: s.officialUrl }))
  return [
    `Today is ${today}. You are helping complete a directory of scholarships for accounting and finance students. Destination: ${regionName}.`,
    'Turn web search on. Start from these official national sources and follow them to the scholarships\' OWN official websites:',
    ...sources.map(s => `- ${s.name}: ${s.url}`),
    `Find up to ${MISSING_BATCH} scholarships or funded programmes for study in ${regionName} that are open to international students, at bachelor, master, PhD, postdoctoral, diploma or professional level, in accounting, finance, business, economics or any subject, and that are NOT already in our list below.`,
    'Prefer national government and major foundation scholarships over single-university awards. Only include a scholarship that runs every year or has a round open or announced now.',
    'Rules: use ONLY each scholarship\'s official website (the provider\'s own pages); never a news site, blog, forum or scholarship directory; never guess dates, amounts or countries — leave a field empty ("" or [] or null) when the official pages do not say it; write every text in your own plain English words, never copy sentences.',
    'Answer with ONE JSON object and nothing else, in exactly this shape:',
    '{"missing": [ { ...one scholarship... } ]}',
    'where each scholarship has these fields:',
    '{"title": string, "provider": string (who funds it), ' + LISTS.split('; ').slice(0, 4).join(', ') + ',',
    ` "summary": at most 2 sentences, "benefits": what it pays for, "eligibility": who can apply, "howToApply": the steps, "destinationRegion": "${region}",`,
    ' "destinationCountries": ISO alpha-2 codes of where you study, "eligibleAll": true only if citizens of every country may apply,',
    ' "eligibleCountries": ISO alpha-2 codes when the page lists them, "eligibilityNote": short note such as "Commonwealth citizens",',
    ' "opensOn": "YYYY-MM-DD" or null, "deadline": "YYYY-MM-DD" or null, "deadlineNote": e.g. "varies by university", "recurring": true if it runs every year,',
    ' "usualOpenMonth": 1-12 or null, "officialUrl": the scholarship\'s own official page (https), "applyUrl": https address or "",',
    ` "sources": [{"label": short page name, "url": the https page you read, "readOn": "${today}"}] — every page you used}`,
    'OUR LIST (do not repeat these):',
    JSON.stringify(ours, null, 1),
  ].join('\n')
}

/** The JSON object in a pasted answer: code fences and text around it are allowed; null when there is none. */
export function jsonObjectIn(text: string): Record<string, unknown> | null {
  const clean = text.replace(/```(?:json)?/gi, '')
  const a = clean.indexOf('{')
  const b = clean.lastIndexOf('}')
  if (a < 0 || b <= a) return null
  try {
    const v: unknown = JSON.parse(clean.slice(a, b + 1))
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export type Evidence = { url: string; note: string }
export type FieldChange = { field: ReviewField; before: unknown; after: unknown }
export type ReviewCard = {
  slug: string
  id: string
  title: string
  verdict: ReviewVerdict
  changes: FieldChange[]
  evidence: Evidence[]
  /** Plain reasons this card cannot be approved as it is. Empty = it can. */
  refused: string[]
  /** The listing as it would be saved on approval (null for "ended" and "could not open"). */
  next: ScholarshipInput | null
}
export type ReviewResult =
  | { ok: true; cards: ReviewCard[]; unknown: string[] }
  | { ok: false; reason: 'too-long' | 'no-json' | 'wrong-shape' }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const isIn = (list: readonly string[], v: unknown): v is string => typeof v === 'string' && list.includes(v)

/** One proposed value → the value we would store, or a plain reason it is refused. */
/** A field's name as the admin form shows it. */
export const fieldLabel = (f: ReviewField): string => (f === 'officialUrl' ? W.officialUrl : W.labels[f])

function checkValue(field: ReviewField, v: unknown, official: (url: string) => boolean): { ok: true; value: unknown } | { ok: false; why: string } {
  const name = fieldLabel(field)
  const bad = (why: string) => ({ ok: false as const, why: `${name}: ${why}` })
  switch (field) {
    case 'title': case 'provider': case 'summary': case 'benefits': case 'eligibility': case 'howToApply': case 'eligibilityNote': case 'deadlineNote': {
      if (typeof v !== 'string') return bad('not a text')
      const t = v.trim()
      if (t.length > LIMITS[field]) return bad(`longer than ${LIMITS[field]} characters`)
      return { ok: true, value: t }
    }
    case 'kind': return isIn(SCHOLARSHIP_KINDS, v) ? { ok: true, value: v } : bad(`"${String(v)}" is not one of our values`)
    case 'funding': return isIn(SCHOLARSHIP_FUNDING, v) ? { ok: true, value: v } : bad(`"${String(v)}" is not one of our values`)
    case 'levels': case 'fields': {
      const list = field === 'levels' ? SCHOLARSHIP_LEVELS : SCHOLARSHIP_FIELDS
      if (!Array.isArray(v) || v.some(x => !isIn(list, x))) return bad('holds a value that is not one of ours')
      return { ok: true, value: Array.from(new Set(v as string[])) }
    }
    case 'destinationCountries': case 'eligibleCountries': {
      if (!Array.isArray(v)) return bad('not a list of country codes')
      const codes = v.map(x => (typeof x === 'string' ? countryCode(x) : null))
      if (codes.some(c => c === null)) return bad('holds something that is not a real country code')
      return { ok: true, value: Array.from(new Set(codes as string[])) }
    }
    case 'eligibleAll': case 'recurring': return typeof v === 'boolean' ? { ok: true, value: v } : bad('not true or false')
    case 'opensOn': case 'deadline':
      if (v === null || v === '') return { ok: true, value: null }
      return typeof v === 'string' && isRealDate(v.trim()) ? { ok: true, value: v.trim() } : bad(`"${String(v)}" is not a real date`)
    case 'usualOpenMonth':
      if (v === null) return { ok: true, value: null }
      return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 12 ? { ok: true, value: v } : bad('not a month from 1 to 12')
    case 'officialUrl': case 'applyUrl': {
      if (field === 'applyUrl' && v === '') return { ok: true, value: '' }
      if (typeof v !== 'string' || !isHttpsUrl(v.trim())) return bad('not an https address')
      if (!official(v.trim())) return bad('this address is not on the scholarship\'s official website')
      return { ok: true, value: v.trim() }
    }
  }
}

/**
 * Which addresses count as official for a listing: its official page's site,
 * a sub-host or sibling of the same organisation, or the site of a source
 * already approved for it (e.g. www.studyinkorea.go.kr for www.niied.go.kr).
 */
export function officialCheck(i: Pick<ScholarshipInput, 'officialUrl' | 'applyUrl' | 'sources'>): (url: string) => boolean {
  const hosts = [i.officialUrl, i.applyUrl, ...i.sources.map(s => s.url)].map(u => (u ? draftHost(u) : null)).filter((h): h is string => h !== null)
  return (url: string) => {
    const h = isHttpsUrl(url) ? draftHost(url) : null
    return h !== null && hosts.some(k => sameSite(h, k) || sameOrganisation(h, k))
  }
}

function evidenceOf(v: unknown): Evidence[] {
  if (!Array.isArray(v)) return []
  return v.flatMap(x => {
    if (!x || typeof x !== 'object') return []
    const o = x as Record<string, unknown>
    const url = typeof o.url === 'string' ? o.url.trim() : ''
    const note = typeof o.note === 'string' ? o.note.trim().slice(0, 300) : ''
    return url ? [{ url, note }] : []
  })
}

/**
 * A pasted review answer → one card per listing it names. Listings the answer
 * does not mention are found with notAnswered(); slugs we do not have are in `unknown`.
 * `list` is the admin's current list; `today` (YYYY-MM-DD) dates the sources.
 */
export function parseReview(text: string, list: readonly Scholarship[], today: string): ReviewResult {
  if (text.length > PASTE_MAX_CHARS) return { ok: false, reason: 'too-long' }
  const obj = jsonObjectIn(text)
  if (!obj) return { ok: false, reason: 'no-json' }
  if (!Array.isArray(obj.reviewed)) return { ok: false, reason: 'wrong-shape' }
  const bySlug = new Map(list.map(s => [s.slug, s]))
  const cards: ReviewCard[] = []
  const unknown: string[] = []
  const seen = new Set<string>()
  for (const item of obj.reviewed) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const slug = typeof o.slug === 'string' ? o.slug.trim() : ''
    const current = bySlug.get(slug)
    if (!current) { if (slug) unknown.push(slug); continue }
    if (seen.has(slug)) continue
    seen.add(slug)
    cards.push(reviewCard(current, o, today))
  }
  return { ok: true, cards, unknown }
}

/** The slugs of a prompt's batch that the answer did not mention. */
export function notAnswered(batchSlugs: readonly string[], cards: readonly ReviewCard[]): string[] {
  const named = new Set(cards.map(c => c.slug))
  return batchSlugs.filter(s => !named.has(s))
}

function reviewCard(current: Scholarship, o: Record<string, unknown>, today: string): ReviewCard {
  const verdict: ReviewVerdict = isIn(REVIEW_VERDICTS, o.verdict) ? (o.verdict as ReviewVerdict) : 'could_not_open'
  const refused: string[] = []
  if (!isIn(REVIEW_VERDICTS, o.verdict)) refused.push('The answer does not say whether this listing is still correct.')
  const base = inputFrom(current)
  const official = officialCheck(base)
  const evidence = evidenceOf(o.evidence)
  const onSite = evidence.filter(e => official(e.url))
  const off = evidence.length - onSite.length
  if (off > 0 && onSite.length > 0) refused.push(off === 1 ? 'One of the pages Claude read is not on the official website.' : `${off} of the pages Claude read are not on the official website.`)
  const card: ReviewCard = { slug: current.slug, id: current.id, title: current.title, verdict, changes: [], evidence, refused, next: null }
  if (verdict === 'ended' || verdict === 'could_not_open') {
    if (verdict === 'ended' && onSite.length === 0) refused.push('Claude gave no page from the official website showing that it has ended.')
    return card
  }
  if (onSite.length === 0) refused.push('Claude gave no page from the official website as proof.')
  const next: ScholarshipInput = { ...base }
  if (verdict === 'changed') {
    const raw = o.changes && typeof o.changes === 'object' && !Array.isArray(o.changes) ? (o.changes as Record<string, unknown>) : {}
    for (const [k, v] of Object.entries(raw)) {
      if (!isIn(REVIEW_FIELDS, k)) { refused.push(`"${k}" cannot be changed here.`); continue }
      const field = k as ReviewField
      const checked = checkValue(field, v, official)
      if (!checked.ok) { refused.push(checked.why); continue }
      if (same(base[field], checked.value)) continue
      card.changes.push({ field, before: base[field], after: checked.value });
      (next as Record<string, unknown>)[field] = checked.value
    }
    if (next.eligibleAll) next.eligibleCountries = []
    if (card.changes.length === 0 && refused.length === 0) refused.push('The answer says "changed" but gives no change.')
  }
  // The pages read today become the listing's sources, dated today (existing ones on the same address are re-dated).
  const sources: ScholarshipSource[] = next.sources.map(s => (onSite.some(e => e.url === s.url) ? { ...s, readOn: today } : s))
  for (const e of onSite) if (!sources.some(s => s.url === e.url)) sources.push({ label: 'Official page', url: e.url, readOn: today })
  next.sources = sources
  const problems = current.status === 'published' ? publishProblems(next) : saveProblems(next)
  refused.push(...problems)
  card.next = next
  return card
}

export type MissingCard = { draft: ScholarshipInput; duplicateOf: string | null; dropped: number; problems: string[] }
export type MissingResult = { ok: true; cards: MissingCard[] } | { ok: false; reason: 'too-long' | 'no-json' | 'wrong-shape' }

/** An address reduced for comparison: host without "www.", path without a trailing slash, no query or fragment. */
export function addressKey(url: string): string {
  try {
    const u = new URL(url)
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`
  } catch {
    return url.trim().toLowerCase()
  }
}

/** A pasted find-missing answer → draft cards; a listing we already have (same address part or same official page) is marked as a duplicate. */
export function parseMissing(text: string, list: readonly Scholarship[]): MissingResult {
  if (text.length > PASTE_MAX_CHARS) return { ok: false, reason: 'too-long' }
  const obj = jsonObjectIn(text)
  if (!obj) return { ok: false, reason: 'no-json' }
  if (!Array.isArray(obj.missing)) return { ok: false, reason: 'wrong-shape' }
  const cards: MissingCard[] = []
  for (const item of obj.missing.slice(0, MISSING_BATCH)) {
    if (!item || typeof item !== 'object') continue
    const url = typeof (item as Record<string, unknown>).officialUrl === 'string' ? String((item as Record<string, unknown>).officialUrl).trim() : ''
    const parsed = parseDraft(JSON.stringify(item), url)
    if (!parsed.ok) continue
    const d = parsed.draft
    const dup = list.find(s => s.slug === d.slug || addressKey(s.officialUrl) === addressKey(d.officialUrl))
      ?? cards.find(c => c.draft.slug === d.slug || addressKey(c.draft.officialUrl) === addressKey(d.officialUrl))?.draft
    cards.push({ draft: d, duplicateOf: dup ? dup.title : null, dropped: parsed.dropped, problems: publishProblems(d) })
  }
  return { ok: true, cards }
}

/** True when a destination value is one of ours (the find-missing prompt is per destination). */
export const isRegion = (v: unknown): v is ScholarshipRegion => isIn(SCHOLARSHIP_REGIONS, v)
