// Reads an employer's job listing from a public form body (W2-1, D306: free
// employer posting). The same fields and rules as the Post a Job form; the
// caller decides what happens next. Never throws.
import { employerCountry, employerSalary } from '@/lib/employer-job-details'
import { EMPLOYER_JOB_FIELDS, cleanFields } from '@/lib/form-body'
import type { ApplyMethod, EmploymentType, JobInsert, SeniorityLevel } from '@/lib/jobs'

const REQUIRED_FIELDS = [
  'title', 'company_name', 'description', 'location_text',
  'employer_email', 'employer_name', 'employer_company',
] as const

/** The required fields as the form names them. */
const FIELD_NAMES: Readonly<Record<(typeof REQUIRED_FIELDS)[number], string>> = {
  title: 'job title', company_name: 'company name', description: 'job description', location_text: 'location',
  employer_email: 'your email', employer_name: 'your name', employer_company: 'company name',
}

const APPLY_METHODS: readonly ApplyMethod[] = ['external', 'email', 'platform']
const EMPLOYMENT_TYPES: readonly EmploymentType[] = ['permanent', 'contract', 'temporary', 'part_time', 'internship']
const SENIORITY_LEVELS: readonly SeniorityLevel[] = ['junior', 'mid', 'senior', 'executive', 'director']

export const APPLY_ADDRESS_TEXT = 'Please give the web address of your application page.'
export const APPLY_EMAIL_TEXT = 'Please give the e-mail address that candidates write to.'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

const text = (v: unknown): string | undefined => (typeof v === 'string' ? v.trim() || undefined : undefined)
const list = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined

export type EmployerJobResult = { ok: true; job: JobInsert } | { ok: false; error: string }

export function readEmployerJob(sent: unknown, isEthioTax: boolean): EmployerJobResult {
  if (!isRecord(sent)) return { ok: false, error: 'Invalid request body' }
  const read = cleanFields(sent, EMPLOYER_JOB_FIELDS)
  if (!read.ok) return read
  const body: Record<string, unknown> = read.body

  for (const field of REQUIRED_FIELDS) {
    const value = body[field]
    if (typeof value !== 'string' || !value.trim()) return { ok: false, error: `Please fill in: ${FIELD_NAMES[field]}.` }
  }

  const applyMethod: ApplyMethod = APPLY_METHODS.includes(body.apply_method as ApplyMethod)
    ? (body.apply_method as ApplyMethod)
    : 'external'
  // Nothing on our sites takes an application, so an advert always says where candidates apply (FX2).
  if (applyMethod === 'email' ? !text(body.application_email) : !text(body.application_url)) {
    return { ok: false, error: applyMethod === 'email' ? APPLY_EMAIL_TEXT : APPLY_ADDRESS_TEXT }
  }

  // The form sends the salary and the place as words; the filters compare numbers and a country.
  const country = text(body.location_country) ?? employerCountry(text(body.location_text), body.location_remote === true) ?? undefined
  const salary = typeof body.salary_min === 'number' || typeof body.salary_max === 'number' ? null : employerSalary(text(body.salary_text), country ?? '')

  return {
    ok: true,
    job: {
      title: String(body.title).trim(),
      company_name: String(body.company_name).trim(),
      description: String(body.description).trim(),
      location_text: String(body.location_text).trim(),
      employer_email: String(body.employer_email).trim().toLowerCase(),
      employer_name: String(body.employer_name).trim(),
      employer_company: String(body.employer_company).trim(),
      employer_phone: text(body.employer_phone),
      salary_text: text(body.salary_text),
      salary_min: typeof body.salary_min === 'number' ? body.salary_min : salary?.salary_min,
      salary_max: typeof body.salary_max === 'number' ? body.salary_max : salary?.salary_max,
      salary_currency: salary?.salary_currency,
      employment_type: EMPLOYMENT_TYPES.find(t => t === body.employment_type),
      seniority_level: SENIORITY_LEVELS.find(t => t === body.seniority_level),
      category: text(body.category),
      qualifications_required: list(body.qualifications_required),
      skills_required: list(body.skills_required),
      location_city: text(body.location_city),
      location_country: country,
      location_remote: typeof body.location_remote === 'boolean' ? body.location_remote : undefined,
      apply_method: applyMethod,
      application_url: text(body.application_url),
      application_email: text(body.application_email),
      platform: [isEthioTax ? 'et' : 'ab'],
      source: 'employer',
      free_listing: true,
      manage_token: crypto.randomUUID(),
    },
  }
}
