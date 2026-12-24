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

const TAGGED = /(?:^|\n)\[(FIRM|INDEPENDENT|STUDENT)\][ \t]*(?:Joining: ([^(.\n]+))?/

/**
 * The kind of an application, from the text the form sent (its "about") or
 * from the text the list keeps (location and specialisms lines, then the same
 * "about"). Text without a tag is an independent professional's, as before.
 */
export function applicationKind(text: string | null | undefined): ApplicationKind {
  const found = TAGGED.exec(typeof text === 'string' ? text : '')
  if (!found) return 'independent'
  if (`[${found[1]}]` === STUDENT_TAG) return 'student'
  const choice = (found[2] ?? '').trim()
  if (choice && CONTRIBUTOR_CHOICES.includes(choice)) return 'contributor'
  if (choice && PAYROLL_CHOICES.includes(choice)) return 'payroll'
  return found[1] === 'FIRM' ? 'firm' : 'independent'
}

/** A decision e-mail goes to every kind except a payroll specialist, who registered an interest and did not apply. */
export function kindGetsDecisionEmail(kind: ApplicationKind): boolean {
  return kind !== 'payroll'
}

/** What the admin is told when a status is saved and no e-mail goes out. */
export const PAYROLL_NO_EMAIL_NOTE = 'Status saved. No e-mail is sent for a payroll registration.'

/** A typed website is made a link only when it is an ordinary web address. */
export function isWebAddress(value: string | null | undefined): boolean {
  return typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim())
}
