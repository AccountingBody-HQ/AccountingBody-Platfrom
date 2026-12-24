// lib/network-application.ts — the KIND of an application that arrives through
// the members' forms (A1-1). Every application is kept in the same list; its
// text already says what it is: the student form tags it [STUDENT], and the
// join form adds "Joining: <choice> (<country>)." after its own tag when the
// person came from a country page (lib/network-invite.ts). Nothing new is
// stored: the kind is read from that text. Pure and browser-safe.
import { NETWORK_INVITATIONS } from '@/lib/network-invite'
import { STUDENT_TAG } from '@/lib/student-contributor'

export type ApplicationKind = 'firm' | 'independent' | 'student' | 'contributor' | 'payroll'

/** The name of each kind, as the admin list shows it. */
export const APPLICATION_KIND_LABEL: Record<ApplicationKind, string> = {
  firm: 'Firm',
  independent: 'Independent professional',
  student: 'Student contributor',
  contributor: 'Contributor',
  payroll: 'Payroll specialist',
}

function labelOf(key: string): string {
  return NETWORK_INVITATIONS.find(i => i.key === key)?.label ?? ''
}

// The choice names a country page has used. The payroll card was called
// "Local payroll team" before WB-3; applications from then keep that name.
const CONTRIBUTOR_CHOICES = [labelOf('contributor')]
const PAYROLL_CHOICES = [labelOf('payroll-team'), 'Local payroll team']

const TAGGED = /(?:^|\n)\[(FIRM|INDEPENDENT|STUDENT|CONTRIBUTOR)\][ \t]*(?:Joining: ([^(.\n]+))?/

/**
 * The kind of an application, from the text the form sent (its "about") or
 * from the text the list keeps (location and specialisms lines, then the same
 * "about"). Text without a tag is an independent professional's, as before.
 */
export function applicationKind(text: string | null | undefined): ApplicationKind {
  const found = TAGGED.exec(typeof text === 'string' ? text : '')
  if (!found) return 'independent'
  if (`[${found[1]}]` === STUDENT_TAG) return 'student'
  if (found[1] === 'CONTRIBUTOR') return 'contributor'
  const choice = (found[2] ?? '').trim()
  if (choice && CONTRIBUTOR_CHOICES.includes(choice)) return 'contributor'
  if (choice && PAYROLL_CHOICES.includes(choice)) return 'payroll'
  return found[1] === 'FIRM' ? 'firm' : 'independent'
}

/** What the forms store as the kind of an application (A1-2: its own column). */
export const MEMBER_KINDS = ['firm', 'independent', 'payroll', 'student', 'professional', 'freelancer'] as const
export type MemberKind = (typeof MEMBER_KINDS)[number]

export function storedMemberKind(value: unknown): MemberKind | null {
  return MEMBER_KINDS.find(k => k === value) ?? null
}

const KIND_OF: Record<MemberKind, ApplicationKind> = {
  firm: 'firm',
  independent: 'independent',
  payroll: 'payroll',
  student: 'student',
  professional: 'contributor',
  freelancer: 'contributor',
}

/** The name of each stored kind, as the admin list shows it. */
export const MEMBER_KIND_LABEL: Record<MemberKind, string> = {
  firm: 'Firm',
  independent: 'Independent professional',
  payroll: 'Payroll specialist',
  student: 'Student contributor',
  professional: 'Contributor (professional)',
  freelancer: 'Contributor (freelancer)',
}

/**
 * The kind of a stored application: its own column when it has one (A1-2),
 * otherwise read from its text as before (an application from before A1-2).
 */
export function applicationKindOf(row: { member_kind?: unknown; message?: string | null }): ApplicationKind {
  const stored = storedMemberKind(row.member_kind)
  return stored ? KIND_OF[stored] : applicationKind(row.message)
}

/** The admin's label for a stored application. */
export function applicationLabelOf(row: { member_kind?: unknown; message?: string | null }): string {
  const stored = storedMemberKind(row.member_kind)
  return stored ? MEMBER_KIND_LABEL[stored] : APPLICATION_KIND_LABEL[applicationKind(row.message)]
}

/** A typed web address with its scheme: 'linkedin.com/in/x' is taken as 'https://linkedin.com/in/x'. */
export function webAddress(value: unknown): string | null {
  const typed = typeof value === 'string' ? value.trim() : ''
  if (!typed) return null
  const full = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`
  return isWebAddress(full) && /^https?:\/\/[^/\s.]+\.[^/\s]+/i.test(full) ? full : null
}

/** A decision e-mail goes to every kind except a payroll specialist, who registered an interest and did not apply. */
export function kindGetsDecisionEmail(kind: ApplicationKind): boolean {
  return kind !== 'payroll'
}

/** What the admin is told when a status is saved and no e-mail goes out. */
export const PAYROLL_NO_EMAIL_NOTE = 'Status saved. No e-mail is sent for a payroll registration.'

/** A1-3: the same, when the reason is an address that was never confirmed. */
export const UNCONFIRMED_NO_EMAIL_NOTE = 'Status saved. No e-mail is sent: the applicant has not confirmed the email address.'

/** A1-3: what the status route answers when an unconfirmed application is to be approved or put under review. */
export const UNCONFIRMED_STATUS_TEXT = "This application's email address is not confirmed yet. It can be refused, not approved."

/** A1-3 (owner decision D959): a member who has left. Kept 12 months from that day, then deleted (lib/data-retention.ts R8). */
export const LEFT_STATUS = 'left'
export const LEFT_STATUS_LABEL = 'Left the network'
export const LEFT_ONLY_APPROVED_TEXT = 'Only an approved member can be marked as having left the network.'

/** A1-4: every status an application can have (the database's check allows exactly these). */
export const APPLICATION_STATUSES: readonly string[] = ['pending', 'under_review', 'approved', 'rejected', LEFT_STATUS]
export const UNKNOWN_STATUS_TEXT = 'That is not a status an application can have.'

/** A1-4: the line the admin card shows under a member who has left (kept 12 months from that day, D959). */
export function leftLine(leftAt: unknown): string {
  const day = typeof leftAt === 'string' && leftAt
    ? new Date(leftAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })
    : ''
  return `Left the network ${day ? `on ${day}` : 'today'}. Kept for 12 months from that day.`
}

/** A typed website is made a link only when it is an ordinary web address. */
export function isWebAddress(value: string | null | undefined): boolean {
  return typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim())
}
