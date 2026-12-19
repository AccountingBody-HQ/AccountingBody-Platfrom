// lib/network-invite.ts — the country pages' invitations to join the local
// network (W4-1, D643). The network itself runs behind the scenes exactly as
// today: every invitation opens the EXISTING application
// (/firms-freelancers/join → /api/firms-application → firms_applications,
// the same review and e-mail). The invitation only travels in the address
// (?interest=…&country=…); the form names the choice, pre-fills the location
// and adds one line to the application text. No new field, table or data.
// Pure and browser-safe.
import { findShownCountry } from '@/lib/countries'

export type NetworkInterest = 'services' | 'payroll-team' | 'contributor' | 'student'

export interface NetworkInvitation {
  key: NetworkInterest
  /** The card title on the country page and the choice the form names. */
  label: string
  /** One or two sentences for the country page card. */
  text: string
  /** The card's button. */
  action: string
}

export const NETWORK_INVITATIONS: readonly NetworkInvitation[] = [
  {
    key: 'services',
    label: 'Local professional services',
    text: 'Accountants, tax advisers, payroll specialists and firms: join our network and we refer clients who need help in your country.',
    action: 'Join as a service provider',
  },
  {
    key: 'payroll-team',
    label: 'Local payroll team',
    text: 'Payroll and employment specialists: work with our local payroll team on payroll and Employer of Record (EOR) clients.',
    action: 'Join the payroll team',
  },
  {
    key: 'contributor',
    label: 'Experts and contributors',
    text: 'Share your knowledge of local tax, payroll and business rules. Gain visibility with clients and work with us on new engagements.',
    action: 'Become a contributor',
  },
  // CN-1 (D646, D673): students apply on their own short form (/contributors/apply).
  {
    key: 'student',
    label: 'Student contributors',
    text: 'University and college students: research local rules and get credit for the work we publish.',
    action: 'Apply as a student',
  },
]

/** The application address for an invitation from a country page. */
export function networkJoinHref(interest: NetworkInterest, countrySlug: string): string {
  if (interest === 'student') return `/contributors/apply?country=${encodeURIComponent(countrySlug)}`
  return `/firms-freelancers/join?interest=${interest}&country=${encodeURIComponent(countrySlug)}`
}

/** What the application form shows and records: the choice and the country, or null for an address it does not know. */
export function readNetworkInvite(search: string): { label: string; country: string } | null {
  const params = new URLSearchParams(search)
  const invitation = NETWORK_INVITATIONS.find(i => i.key === params.get('interest'))
  const country = findShownCountry(params.get('country') ?? '')
  if (!invitation || !country) return null
  return { label: invitation.label, country: country.name }
}

/** The line added to the application text after the [FIRM]/[INDEPENDENT] tag (which the route reads first). */
export function networkInviteLine(invite: { label: string; country: string } | null): string {
  return invite ? `Joining: ${invite.label} (${invite.country}). ` : ''
}
