// lib/contributor-form.ts — the contributor form's choices and the text it sends (A1-2; owner approval D953).
// ONE form on /contributors/apply for everyone who wants to contribute: a student, a professional or a
// freelancer. It sends to the same application route and admin list as the member form; the kind is stored
// in its own column and the text below is what the admin reads. Accounting Body only (CN-4 later).
// Pure and browser-safe.
import { STUDENT_TYPE, studentApplicationText } from '@/lib/student-contributor'

export const CONTRIBUTOR_KINDS = [
  { value: 'student', label: 'Student', type: STUDENT_TYPE },
  { value: 'professional', label: 'Professional', type: 'Professional' },
  { value: 'freelancer', label: 'Freelancer', type: 'Freelancer' },
] as const
export type ContributorKind = (typeof CONTRIBUTOR_KINDS)[number]['value']

export const CONTRIBUTOR_TAG = '[CONTRIBUTOR]'

export const TIME_TO_GIVE = ['A few hours a month', 'A few hours a week', 'More'] as const
export const YEARS_OF_EXPERIENCE = ['0–2 years', '3–5 years', '6–10 years', '10+ years'] as const
export const CONTRIBUTOR_QUALIFICATIONS = ['ACCA', 'CIMA', 'ICAEW / ACA', 'AAT', 'CPA', 'CA', 'SAICA', 'ICAP', 'Other'] as const

/** The line under the button: what the details are used for (the statement of purpose, version a12). */
export const CONTRIBUTOR_PURPOSE = [
  'We use these details to review your application and to contact you about contributing. ',
  'Your contact details are never shown on a public page. ',
  'You can ask us to update or remove them at any time.',
].join('')

/** The kind a link names (?kind=…), or null. */
export function contributorKindFrom(search: string): ContributorKind | null {
  const named = new URLSearchParams(search).get('kind')
  return CONTRIBUTOR_KINDS.find(k => k.value === named)?.value ?? null
}

export interface ContributorApplication {
  kind: ContributorKind
  university: string
  course: string
  year: string
  work: string
  qualifications: readonly string[]
  topics: readonly string[]
  time: string
  about: string
  country: string | null
}

/** The application text the admin reads (the route keeps it as the message). */
export function contributorApplicationText(a: ContributorApplication): string {
  if (a.kind === 'student') {
    return studentApplicationText({
      university: a.university, course: a.course, year: a.year, topics: a.topics, about: a.about, country: a.country,
    })
  }
  const parts = [
    CONTRIBUTOR_TAG,
    a.country ? `Contributor Network (${a.country}).` : 'Contributor Network.',
    a.kind === 'freelancer' ? 'Freelancer.' : 'Professional.',
    a.work.trim() ? `Employer or business: ${a.work.trim()}.` : '',
    a.qualifications.length > 0 ? `Qualifications: ${a.qualifications.join(', ')}.` : '',
    a.topics.length > 0 ? `Topics: ${a.topics.join(', ')}.` : '',
    a.time ? `Time: ${a.time}.` : '',
    'Confirmed 18 or over.',
    a.about.trim(),
  ]
  return parts.filter(Boolean).join(' ')
}
