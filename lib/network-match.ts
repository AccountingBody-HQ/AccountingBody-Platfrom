// lib/network-match.ts — which network members offer the service a client
// asked for (VP-2, D761, D770). Admin only: nothing here is shown publicly
// and nothing is sent to a member. Pure and browser-safe: no database, no
// network, no storage.

import { verificationState, type VerificationState } from './network-verification'

/**
 * A request's service name (as the two request forms send it) → the member
 * specialisms (as the join form's tick list writes them) that cover it.
 */
export const SERVICE_SPECIALISMS: Readonly<Record<string, readonly string[]>> = {
  // Accounting Body request pages
  'Tax Advice': ['Tax Advice'],
  'Bookkeeping': ['Bookkeeping'],
  'Payroll': ['Payroll'],
  'Financial Planning': ['Financial Planning'],
  'Audit': ['Audit & Assurance'],
  'Business Advisory': ['Business Advisory'],
  'Company Formation': ['Company Formation'],
  'VAT & Sales Tax': ['VAT & Sales Tax'],
  'Self Assessment': ['Self Assessment'],
  // EthioTax request pages
  'Tax Filing & Compliance': ['Tax Advice', 'Self Assessment', 'VAT & Sales Tax'],
  'Accounting & Bookkeeping': ['Bookkeeping', 'Management Accounting', 'Financial Reporting'],
  'Payroll Services': ['Payroll'],
  'Business Consulting': ['Business Advisory'],
  'Audit & Assurance': ['Audit & Assurance'],
  'Financial Planning & Advisory': ['Financial Planning'],
}

/** The company's own services (D881, D882): delivered by the company, never passed to a member. */
export const OWN_SERVICES: readonly string[] = ['Payroll', 'Payroll Services', 'Company Formation', 'Entity Setup & Registration', 'Payroll Set-up Support', 'Payroll Advisory', 'Global Payroll Management', 'Multi-Country Payroll', 'Payroll Compliance & Reporting', 'Employer of Record (EOR)']
export function isOwnService(service: unknown): boolean {
  return typeof service === 'string' && OWN_SERVICES.includes(service.trim())
}

export const MATCH_WORDS = {
  own: 'Our own service: delivered by the company. No member is suggested.',
  heading: 'Members who offer this',
  none: 'No approved member offers this service yet.',
  unknownService: 'No member list for this service name.',
  failed: 'The member list could not be read. Refresh the page.',
  notVerified: 'Not verified yet',
  verified: 'Verified',
  due: 'Re-check due',
  more: (n: number) => `and ${n} more in Jobs & Firms`,
  country: 'Country',
  language: 'Preferred language',
} as const

/** How many members one request lists before "and N more". */
export const MATCH_LIMIT = 8

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)

/** The specialisms that cover a service, or null for a name the table does not know. */
export function specialismsFor(service: unknown): readonly string[] | null {
  if (typeof service !== 'string') return null
  const name = service.trim()
  return own(SERVICE_SPECIALISMS, name) ? SERVICE_SPECIALISMS[name] : null
}

/** The facts the join route writes as lines of an application's text. */
export function memberFacts(message: unknown): { location: string; specialisms: string[] } {
  const text = typeof message === 'string' ? message : ''
  const location = text.match(/^Location: ([^\n]+)/m)?.[1].trim() ?? ''
  const line = text.match(/^Specialisms: ([^\n]+)/m)?.[1] ?? ''
  return { location, specialisms: line.split(',').map(s => s.trim()).filter(Boolean) }
}

export interface MemberRow {
  id?: unknown
  firm_name?: unknown
  contact_name?: unknown
  firm_type?: unknown
  message?: unknown
  status?: unknown
  verified_on?: unknown
}

export interface MemberMatch {
  id: string
  name: string
  type: string
  location: string
  state: VerificationState
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const RANK: Record<VerificationState, number> = { verified: 0, due: 1, none: 2 }

/**
 * The APPROVED members whose specialisms cover the service: verified first,
 * then re-check due, then not yet verified; by name inside each group.
 * null when the service name is not one the table knows.
 */
export function matchMembers(service: unknown, members: readonly MemberRow[], today: string): MemberMatch[] | null {
  const wanted = specialismsFor(service)
  if (!wanted) return null
  const out: MemberMatch[] = []
  for (const m of members) {
    if (m.status !== 'approved' || typeof m.id !== 'string' || !m.id) continue
    const facts = memberFacts(m.message)
    if (!facts.specialisms.some(s => wanted.includes(s))) continue
    out.push({
      id: m.id,
      name: text(m.firm_name) || text(m.contact_name) || 'Unnamed member',
      type: text(m.firm_type),
      location: facts.location,
      state: verificationState({ status: 'approved', verified_on: typeof m.verified_on === 'string' ? m.verified_on : null }, today),
    })
  }
  return out.sort((a, b) => RANK[a.state] - RANK[b.state] || a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id, 'en'))
}

// ── The request's own country and language (EthioTax request forms) ─────────

export const REQUEST_LANGUAGES: readonly string[] = ['English', 'Amharic', 'Afaan Oromoo']
export const REQUEST_COUNTRY_MAX = 60
const COUNTRY_SHAPE = new RegExp("^[\\p{L}][\\p{L} .,'()\\-]*$", 'u')

/** A country name as the form's list writes one: letters and plain name marks on one line, or ''. */
export function cleanCountry(value: unknown): string {
  if (typeof value !== 'string') return ''
  const v = value.trim()
  return v.length >= 2 && v.length <= REQUEST_COUNTRY_MAX && COUNTRY_SHAPE.test(v) ? v : ''
}

/** One of the form's own languages, or ''. */
export function cleanLanguage(value: unknown): string {
  return typeof value === 'string' && REQUEST_LANGUAGES.includes(value) ? value : ''
}

/** The text saved for a request: the two answers as its first lines, then the client's message. */
export function requestText(message: string, country: unknown, language: unknown): string {
  const c = cleanCountry(country)
  const l = cleanLanguage(language)
  return [c ? `${MATCH_WORDS.country}: ${c}` : '', l ? `${MATCH_WORDS.language}: ${l}` : '', message].filter(Boolean).join('\n')
}

/** Reads those first lines back for the admin card; `text` is the client's own message. */
export function requestFacts(saved: unknown): { country: string; language: string; text: string } {
  let rest = typeof saved === 'string' ? saved : ''
  let country = ''
  let language = ''
  const c = rest.match(/^Country: ([^\n]*)(?:\n|$)/)
  if (c && cleanCountry(c[1])) { country = cleanCountry(c[1]); rest = rest.slice(c[0].length) }
  const l = rest.match(/^Preferred language: ([^\n]*)(?:\n|$)/)
  if (l && cleanLanguage(l[1])) { language = l[1]; rest = rest.slice(l[0].length) }
  return { country, language, text: rest }
}
