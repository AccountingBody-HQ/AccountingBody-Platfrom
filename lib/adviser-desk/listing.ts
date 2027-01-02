// An employer's listing as the adviser's desk shows it (release DS1): what a check needs, and nothing of a person (UK GDPR:
// as little as the purpose needs). Never in an answer: the sender's name, number or address (only what stands behind the
// @), the key of the manage page, a payment, our own notes. Names, addresses and numbers inside the words are taken out of
// the copy that is shown (lib/job-strip.ts); the listing itself is not changed.
import type { Job } from '@/lib/jobs'
import { ASKS_MONEY, FREE_MAIL, hostOf, listingWarnings } from '@/lib/job-reading'
import { isProfile, ownWords, withoutPeople } from '@/lib/job-strip'
import { ERASED_EMAIL, ERASED_NAME } from '@/lib/erased-person'
import { DESK_WORDING as W } from './wording'

/** What the sender wrote: the mark of a listing is made of these, so a changed word is another listing for the desk. */
const MARKED = ['id', 'title', 'company_name', 'company_domain', 'employer_company', 'description', 'location_text', 'location_city', 'location_country', 'location_remote', 'salary_text', 'salary_min', 'salary_max', 'salary_currency', 'employment_type', 'seniority_level', 'category', 'qualifications_required', 'skills_required', 'skills_nice_to_have', 'platform', 'apply_method', 'application_url', 'application_email', 'employer_email', 'employer_name', 'employer_phone'] as const
/** Every column the desk reads of a listing. Not among them: manage_token, the payment's columns, admin_notes, rejection_reason. */
export const LISTING_COLUMNS = [...MARKED, 'source', 'status', 'created_at'].join(', ')
export type DeskRow = Pick<Job, (typeof MARKED)[number] | 'source' | 'status' | 'created_at'>

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
/** The fingerprint of a listing as it was sent: 32 signs. */
export async function listingMark(row: DeskRow): Promise<string> {
  const text = JSON.stringify(MARKED.map(c => row[c] ?? null))
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}

/** A firm that is a company of its own in law: its name is the company's, also when it is a founder's. */
const COMPANY = /(?<![\p{L}\p{N}])(?:ltd|limited|llp|plc|p\.?l\.?c\.?|inc|corp(?:oration)?|gmbh|ag|s\.?a\.?|b\.?v\.?|n\.?v\.?|pty|llc|share company|s\.?c\.?)(?![\p{L}\p{N}])/iu
/** Somebody who works under his own name: the firm's name is then a person's, and the listing is the owner's to read. */
export function ownNameFirm(row: Pick<DeskRow, 'company_name' | 'employer_company' | 'employer_name'>): boolean {
  const words = ownWords(str(row.employer_name)).map(w => w.toLowerCase())
  return [row.company_name, row.employer_company].map(str).some(firm => firm !== '' && !COMPANY.test(firm) && firm.toLowerCase().split(/[^\p{L}'\u2019-]+/u).some(w => words.includes(w)))
}
/** What stands against an approval through the desk, whatever a check says. */
export function listingStops(row: DeskRow): string[] {
  const email = str(row.employer_email), url = str(row.application_url)
  return [
    ...(ownNameFirm(row) ? [W.held] : []),
    ...(!email.includes('@') || email === ERASED_EMAIL ? [W.stopPerson] : FREE_MAIL.test(email) ? [W.stopMailbox] : []),
    ...(ASKS_MONEY.test([row.title, row.description, row.salary_text, ...(row.qualifications_required ?? []), ...(row.skills_required ?? []), ...(row.skills_nice_to_have ?? [])].map(str).join(' \n ')) ? [W.stopFee] : []),
    ...(url !== '' && hostOf(url) === null ? [W.stopAddress] : []),
  ]
}

/** A firm's name or site: an address, a number or a titled person inside it goes; the name itself stays, for it is what is checked. */
export const firm = (v: unknown): string | null => (str(v) === '' ? null : withoutPeople(str(v)))
const behindAt = (v: unknown): string | null => str(v).split('@')[1]?.toLowerCase() || null
const sameFirm = (a: string | null, b: string | null): boolean => a !== null && b !== null && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`))

/** The listing for a check. A firm under the sender's own name: only that it is one. */
export async function listingForDesk(row: DeskRow): Promise<Record<string, unknown>> {
  const mark = await listingMark(row)
  if (ownNameFirm(row)) return { id: row.id, mark, held: W.held }
  const poster = { name: row.employer_name, email: row.employer_email, phone: row.employer_phone }
  const clean = (v: unknown): string | null => (str(v) === '' ? null : withoutPeople(str(v), poster)), list = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap(x => clean(x) ?? []) : [])
  const host = hostOf(row.application_url), from = row.employer_email === ERASED_EMAIL ? null : behindAt(row.employer_email), to = behindAt(row.application_email)
  return {
    id: row.id, mark, title: clean(row.title), company: firm(row.company_name), companySaid: str(row.employer_company) === str(row.company_name) ? null : firm(row.employer_company), site: firm(row.company_domain),
    description: clean(row.description), place: clean(row.location_text), country: clean(row.location_country), remote: row.location_remote === true,
    pay: { text: clean(row.salary_text), from: row.salary_min, to: row.salary_max, currency: row.salary_currency },
    kind: row.employment_type, level: row.seniority_level, category: clean(row.category), qualifications: list(row.qualifications_required), skills: list(row.skills_required), niceToHave: list(row.skills_nice_to_have), sites: row.platform ?? [],
    apply: { by: row.apply_method, host, path: host === null ? null : isProfile(`${host}${new URL(String(row.application_url)).pathname}`) ? ERASED_NAME : clean(new URL(String(row.application_url)).pathname), mailbox: to },
    sender: { domain: from, private: FREE_MAIL.test(str(row.employer_email)), sameAsApply: sameFirm(from, host) || sameFirm(from, to), phoneGiven: str(row.employer_phone) !== '' },
    cameAt: row.created_at, hints: listingWarnings(row), stops: listingStops(row),
  }
}
