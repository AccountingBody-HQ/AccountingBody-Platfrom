// lib/network-form.ts — what the application route accepts and stores (A1-2). ONE place reads the posted
// form of both doors, checks it and makes the row for public.firms_applications; the limits are the ones
// of migration 0057's CHECK, applied here first. A page that was open before A1-2 still posts the older
// shape (no `form_version`): it is accepted as it was, and its kind is read from its text.
// Pure: no database, no e-mail.
import { applicationKind, storedMemberKind, webAddress, type ApplicationKind, type MemberKind } from '@/lib/network-application'
import { isEmailShape } from '@/lib/email-shape'

/**
 * The value the A1-2 forms send, and what is stored as the statement of purpose the applicant read
 * (`purpose_version`). Nothing reads that column back: it is kept as the record of which statement was shown.
 */
export const FORM_VERSION = 'a12'

export const REQUIRED_MISSING_TEXT = 'Required fields are missing.'
export const WEB_ADDRESS_TEXT = 'Please enter a web address like example.com or https://example.com.'
export const EMAIL_SHAPE_TEXT = 'Please enter a valid email address.'
export const TOO_LONG_TEXT = 'One of the answers is too long. Please shorten it and try again.'

const FROM_TEXT: Record<ApplicationKind, MemberKind> = {
  firm: 'firm',
  independent: 'independent',
  payroll: 'payroll',
  student: 'student',
  contributor: 'professional',
}

export interface ApplicationRow {
  firm_name: string
  contact_name: string
  contact_email: string
  contact_phone: string | null
  website: string | null
  firm_type: string | null
  years_of_experience: string | null
  languages: string | null
  message: string
  member_kind: MemberKind
  country: string | null
  city: string | null
  whatsapp: string | null
  linkedin_url: string | null
  qualifications: string[] | null
  expertise: string[] | null
  current_work: string | null
  availability: string | null
  purpose_version: string | null
}

export type ReadApplication =
  | { ok: true; row: ApplicationRow; firstName: string }
  | { ok: false; error: string }

type Posted = Record<string, unknown>

// A1-3: control characters never reach the database (a NUL cannot be stored in a text column). A one-line
// answer loses every one of them; the long text keeps its line breaks and tabs.
const CONTROL = /[\x00-\x1f\x7f]/g
const CONTROL_BUT_BREAKS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(CONTROL, ' ').trim() : '')
const longText = (v: unknown): string => (typeof v === 'string' ? v.replace(CONTROL_BUT_BREAKS, '').trim() : '')

// A list from the form: an array of ticks, or the older comma-separated text.
function list(v: unknown): string[] {
  const items = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []
  return items.map(text).filter(Boolean)
}

function tooLong(row: ApplicationRow): boolean {
  const short: [string | null, number][] = [
    [row.country, 80], [row.city, 80], [row.whatsapp, 40], [row.linkedin_url, 300],
    [row.current_work, 300], [row.availability, 40],
    [row.contact_name, 200], [row.contact_email, 320], [row.contact_phone, 40], [row.firm_name, 200],
    [row.firm_type, 100], [row.website, 300], [row.years_of_experience, 40], [row.languages, 300],
    [row.message, 6000],
  ]
  if (short.some(([value, max]) => value !== null && value.length > max)) return true
  return [row.qualifications, row.expertise].some(l => l !== null && (l.length > 20 || l.join('').length > 1200))
}

/** Reads a posted application. Nothing is stored that fails here. */
export function readApplication(body: Posted): ReadApplication {
  const modern = body.form_version === FORM_VERSION
  const contactName = text(body.contact_name)
  const email = text(body.email)
  const about = longText(body.about)
  const practiceType = text(body.practice_type)
  const location = text(body.location)
  const country = text(body.country) || (modern ? '' : location)
  const city = text(body.city)
  // A1-3: today's shape must name the country itself, so its column is always filled.
  if (!contactName || !email || !practiceType || !about || !(country || location) || (modern && !country)) {
    return { ok: false, error: REQUIRED_MISSING_TEXT }
  }
  // A1-3: an address of the wrong shape is refused here with its own words, before anything is saved or sent.
  if (!isEmailShape(email)) return { ok: false, error: EMAIL_SHAPE_TEXT }
  const kind = (modern ? storedMemberKind(body.member_kind) : null) ?? FROM_TEXT[applicationKind(about)]
  const contributor = kind === 'student' || kind === 'professional' || kind === 'freelancer'
  // The contributor form asks for a mobile number, a city and the 18-or-over tick.
  if (modern && contributor && (!text(body.phone) || !city || body.adult !== true)) {
    return { ok: false, error: REQUIRED_MISSING_TEXT }
  }
  if (modern && !contributor && !city) return { ok: false, error: REQUIRED_MISSING_TEXT }

  const website = text(body.website) ? webAddress(body.website) : null
  const linkedin = text(body.linkedin_url) ? webAddress(body.linkedin_url) : null
  if ((text(body.website) && !website) || (text(body.linkedin_url) && !linkedin)) {
    return { ok: false, error: WEB_ADDRESS_TEXT }
  }

  const specialisms = list(body.specialisms)
  const qualifications = list(body.qualifications)
  const where = city && country ? `${city}, ${country}` : country || location
  const message = [
    where ? `Location: ${where}` : '',
    specialisms.length > 0 ? `Specialisms: ${specialisms.join(', ')}` : '',
    about,
  ].filter(Boolean).join('\n')

  const row: ApplicationRow = {
    firm_name: text(body.practice_name) || contactName,
    contact_name: contactName,
    contact_email: email,
    contact_phone: text(body.phone) || null,
    website,
    firm_type: practiceType,
    years_of_experience: text(body.years_of_experience) || null,
    languages: text(body.languages) || null,
    message,
    member_kind: kind,
    country: country || null,
    city: city || null,
    whatsapp: text(body.whatsapp) || null,
    linkedin_url: linkedin,
    qualifications: qualifications.length > 0 ? qualifications : null,
    expertise: specialisms.length > 0 ? specialisms : null,
    current_work: text(body.current_work) || null,
    availability: text(body.availability) || null,
    purpose_version: modern ? FORM_VERSION : null,
  }
  if (tooLong(row)) return { ok: false, error: TOO_LONG_TEXT }
  return { ok: true, row, firstName: contactName.split(/\s+/)[0] }
}
