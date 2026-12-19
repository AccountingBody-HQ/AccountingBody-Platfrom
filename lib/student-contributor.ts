// lib/student-contributor.ts — the Contributor Network's student path (CN-1;
// D646, D672, D673). Students apply on their own short form
// (/contributors/apply), which sends to the SAME application route and admin
// queue as the professional join form (/api/firms-application →
// firms_applications), tagged [STUDENT]. No new field, table or data kind.
// Accounting Body only for now (the EthioTax version is CN-4, D653).
// Pure and browser-safe: wording, choices and the application text.
import { findShownCountry } from '@/lib/countries'

export const STUDENT_TAG = '[STUDENT]'
/** The value stored as the application's type (firm_type) for a student. */
export const STUDENT_TYPE = 'Student'

export const YEARS_OF_STUDY = [
  'First year', 'Second year', 'Third year', 'Fourth year or later', 'Postgraduate', 'Studying for a professional qualification',
] as const

export const STUDENT_TOPICS = [
  'Tax', 'Payroll', 'Accounting and reporting', 'Employment and HR rules', 'Setting up and running a business', 'Other',
] as const

/** Who the network is for, what contributors do, what they get, how it works (the /contributors page). */
export const CONTRIBUTOR_PAGE = {
  title: 'Contributor Network',
  intro: 'Students and professionals who research, write and check practical guidance on tax, payroll, accounting and employment in their country.',
  who: [
    { title: 'Students', text: 'University and college students in accounting, finance, business, law or economics, and anyone studying for a professional qualification. You must be 18 or over.' },
    { title: 'Professionals and experts', text: 'Accountants, tax advisers, payroll and HR specialists who share their knowledge of local rules and practice.' },
  ],
  tasks: [
    'Research local rules, for example employee benefits, payroll deadlines or how to register a business',
    'Write or update short, practical notes, with the official sources you used',
    'Check what others found and point out anything that looks wrong or out of date',
  ],
  rewards: [
    'Your name on the work we publish from your contribution',
    'A contribution certificate or reference on request',
    'Help with your own study questions',
    'Scholarship information and early access to new features',
    'Experience and visibility with an international audience',
  ],
  steps: [
    { title: 'Apply', text: 'Tell us what you study or do, your country and the topics you know.' },
    { title: 'We review', text: 'We read every application and reply by email.' },
    { title: 'Contribute', text: 'We send you short tasks for your country, with clear instructions.' },
    { title: 'Get credit', text: 'We check every contribution before it is published, and credit the people whose work we use.' },
  ],
} as const

export type StudentApplication = {
  university: string
  course: string
  year: string
  topics: readonly string[]
  about: string
  country: string | null
}

/** The application text the admin reads (the route keeps it as the message). */
export function studentApplicationText(a: StudentApplication): string {
  const parts = [
    STUDENT_TAG,
    a.country ? `Joining: Student contributors (${a.country}).` : 'Joining: Student contributors.',
    `University or college: ${a.university.trim()}.`,
    `Course: ${a.course.trim()}.`,
    a.year ? `Year of study: ${a.year}.` : '',
    a.topics.length > 0 ? `Topics: ${a.topics.join(', ')}.` : '',
    'Confirmed 18 or over.',
    a.about.trim(),
  ]
  return parts.filter(Boolean).join(' ')
}

/** The country a country page passes (?country=<slug>), as its name, or null. */
export function studentInviteCountry(search: string): string | null {
  const slug = new URLSearchParams(search).get('country') ?? ''
  return findShownCountry(slug)?.name ?? null
}
