// lib/form-body.ts — what a public form's route takes from the body it was sent (FM1). The browser's own form sends words
// of a sensible length; anything can be sent to the address by hand. ONE place turns the body into fields that the route
// can store: only text where text is expected, no control characters, no over-long answer, an address of the right shape,
// a web link and never a script. The network application has its own reader (lib/network-form.ts); the words are the same, but for a LinkedIn address.
// Pure: no database, no e-mail.
import { choicesOf } from '@/lib/choices'
import { isEmailShape } from '@/lib/email-shape'
import { webAddress } from '@/lib/network-application'
import { EMAIL_SHAPE_TEXT, TOO_LONG_TEXT, WEB_ADDRESS_TEXT } from '@/lib/network-form'

export const UNREADABLE_BODY_TEXT = 'Invalid request body'
/** At Find Work the last step shows this and the field stands on the first, so the sentence names the field. */
export const LINKEDIN_TEXT = 'Your LinkedIn address should look like linkedin.com/in/yourname. You can also leave it empty.'

// The same loose type as req.json(): the routes read single fields of it, as before.
type Loose = Awaited<ReturnType<Request['json']>>

/** text: one line. long: line breaks stay. email, link: one line of that shape, or nothing. list: short texts. choices: several short choices, sent as a list or as one text, kept as one text. */
export type FieldRule = readonly ['text' | 'long' | 'email' | 'link' | 'list' | 'choices', number]
export type FieldRules = Readonly<Record<string, FieldRule>>

/** Text that is no JSON gives null; any other problem while reading is a fault and is thrown on. */
export function notJson(problem: unknown): null {
  if ((problem as { name?: unknown } | null)?.name === 'SyntaxError') return null
  throw problem
}

/** The body as an object, or null when it is none (a broken or empty body is the sender's mistake, not a fault of ours). */
export async function postedBody(req: Request): Promise<Loose | null> {
  const body: unknown = await req.json().catch(notJson)
  return typeof body === 'object' && body !== null && !Array.isArray(body) ? body : null
}

const CONTROL = /[\x00-\x1f\x7f]/g
const CONTROL_BUT_BREAKS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g
const LIST_LONGEST = 200

/**
 * The body with its named fields made clean. A field that is not text (or no list, where a list is expected) counts as
 * not sent; a field that was not sent stays out. Every other field of the body stays as it is.
 */
export function cleanFields(body: Loose, rules: FieldRules): { ok: true; body: Loose } | { ok: false; error: string } {
  const out: Record<string, unknown> = { ...body }
  for (const [name, [kind, max]] of Object.entries(rules)) {
    if (!(name in out)) continue
    const sent = out[name]
    if (kind === 'choices') {
      const items = choicesOf(sent).map(x => x.replace(CONTROL, ' ').trim()).filter(Boolean)
      if (items.length > max || items.some(x => x.length > LIST_LONGEST)) return { ok: false, error: TOO_LONG_TEXT }
      out[name] = items.join(', ')
      continue
    }
    if (kind === 'list') {
      const items = Array.isArray(sent) ? sent.filter((x): x is string => typeof x === 'string').map(x => x.replace(CONTROL, ' ').trim()).filter(Boolean) : undefined
      if (items && (items.length > max || items.some(x => x.length > LIST_LONGEST))) return { ok: false, error: TOO_LONG_TEXT }
      out[name] = items
      continue
    }
    if (typeof sent !== 'string') { out[name] = undefined; continue }
    const value = sent.replace(kind === 'long' ? CONTROL_BUT_BREAKS : CONTROL, kind === 'long' ? '' : ' ').trim()
    if (value.length > max) return { ok: false, error: TOO_LONG_TEXT }
    if (kind === 'email' && value && !isEmailShape(value)) return { ok: false, error: EMAIL_SHAPE_TEXT }
    if (kind === 'link' && value) {
      const link = webAddress(value)
      if (!link) return { ok: false, error: name === 'linkedin_url' ? LINKEDIN_TEXT : WEB_ADDRESS_TEXT }
      out[name] = link
      continue
    }
    out[name] = value
  }
  return { ok: true, body: out }
}

export const CONTACT_FIELDS: FieldRules = { name: ['text', 200], email: ['email', 320], subject: ['text', 300], message: ['long', 10_000] }
export const HELP_FIELDS: FieldRules = { name: ['text', 200], email: ['email', 320], phone: ['text', 60], service_type: ['text', 200], message: ['long', 10_000] }
export const BRIEF_FIELDS: FieldRules = {
  company_name: ['text', 200], contact_name: ['text', 200], contact_email: ['email', 320], contact_phone: ['text', 60], role_title: ['text', 200],
  contract_type: ['text', 100], location: ['text', 200], salary_budget: ['text', 200], start_date: ['text', 100], jurisdiction: ['text', 300],
  role_description: ['long', 20_000], must_haves: ['long', 5000], nice_to_haves: ['long', 5000], edit_token: ['text', 100],
}
export const CANDIDATE_FIELDS: FieldRules = {
  full_name: ['text', 200], email: ['email', 320], phone: ['text', 60], location_city: ['text', 100], location_country: ['text', 100], linkedin_url: ['link', 300],
  professional_role: ['text', 200], qualification: ['text', 200], years_experience: ['text', 100], employment_status: ['text', 100], salary_expectation: ['text', 200],
  role_types: ['choices', 30], jurisdictions: ['choices', 60], languages: ['choices', 60], biography: ['long', 20_000], pathway: ['text', 100],
}
export const EMPLOYER_JOB_FIELDS: FieldRules = {
  title: ['text', 200], company_name: ['text', 200], description: ['long', 30_000], location_text: ['text', 200], employer_email: ['email', 320], employer_name: ['text', 200],
  employer_company: ['text', 200], employer_phone: ['text', 60], salary_text: ['text', 200], category: ['text', 100], qualifications_required: ['list', 20], skills_required: ['list', 60],
  location_city: ['text', 100], location_country: ['text', 100], application_url: ['link', 2000], application_email: ['email', 320],
}
