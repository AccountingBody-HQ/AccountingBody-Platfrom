// lib/network-confirm.ts — confirming the e-mail address of an application (A1-2; owner approval D953).
// An application made on the member form or the contributor form is saved with a random token and is
// complete only once the link in its first e-mail is opened and the button on the page it opens is pressed
// (A1-3): until then nobody is told and no other e-mail is sent. The applicant then lands on the form the
// application was made on, with one of four answers.
// An application from before A1-2 has no token and is treated as it always was.
// Pure and browser-safe.
import type { MemberKind } from '@/lib/network-application'

/** The two doors: the contributor form, and the member form (a firm, an independent professional, a payroll registration). */
export type ApplicationDoor = 'contributor' | 'member'

export function doorOf(kind: MemberKind | null): ApplicationDoor {
  return kind === 'student' || kind === 'professional' || kind === 'freelancer' ? 'contributor' : 'member'
}

/** An application whose address is never confirmed is deleted after this many days (the owner's rule, D953). */
export const UNCONFIRMED_DAYS = 30

/** The value that names the contributor form in a link. */
export const CONTRIBUTOR_DOOR = 'contributor'

/**
 * The link in the first e-mail: the token, and for the contributor form its name (not personal data), so
 * that a link that is no longer known still opens the form it was made on.
 */
export function confirmLinkFor(baseUrl: string, token: string, door: ApplicationDoor): string {
  const link = `${baseUrl}/api/network-application/confirm?token=${encodeURIComponent(token)}`
  return door === 'contributor' ? `${link}&door=${CONTRIBUTOR_DOOR}` : link
}

export type ConfirmAnswer = 'true' | 'already' | 'invalid' | 'error'

/** Where the link lands: the form the application was made on. A payroll registration is named, for its own words. */
export function confirmLandingPath(kind: MemberKind | null, answer: ConfirmAnswer): string {
  if (doorOf(kind) === 'contributor') return `/contributors/apply?confirmed=${answer}`
  const named = kind === 'payroll' && (answer === 'true' || answer === 'already') ? '&as=payroll' : ''
  return `/firms-freelancers/join?confirmed=${answer}${named}`
}

/** The form's state for the value the link comes back with. */
export type ConfirmLinkState = 'idle' | 'confirmed' | 'already' | 'invalid' | 'linkRetry'

export function confirmLinkState(search: string): { state: ConfirmLinkState; payroll: boolean } {
  const params = new URLSearchParams(search)
  const value = params.get('confirmed')
  const state: ConfirmLinkState = value === 'true' ? 'confirmed'
    : value === 'already' ? 'already'
    : value === 'invalid' ? 'invalid'
    : value === 'error' ? 'linkRetry'
    : 'idle'
  return { state, payroll: state !== 'idle' && params.get('as') === 'payroll' }
}

/** A stored application whose address is not confirmed yet. */
export function isNotYetConfirmed(row: { confirm_token?: unknown; confirmed_at?: unknown }): boolean {
  return typeof row.confirm_token === 'string' && row.confirm_token !== '' && !row.confirmed_at
}

/** The words of the four answers, by the form and, on the member form, for a payroll registration. */
export const CONFIRM_WORDS = {
  sent: {
    heading: 'Check Your Email',
    application: 'Thank you. We have sent a link to your email address. Please open it and press the button on the page to confirm your email. Your application is complete only once you do.',
    payroll: 'Thank you. We have sent a link to your email address. Please open it and press the button on the page to confirm your email. Your registration is complete only once you do.',
  },
  confirmed: {
    heading: 'Email Confirmed',
    contributor: 'Thank you. Your application is complete. We read every application and will reply by email.',
    member: 'Thank you. Your application is complete. Our team will read it. We aim to review all applications within 5 working days, and you will hear from us once yours has been reviewed.',
    payroll: 'Thank you. Your registration of interest is complete. We read every registration and may contact you.',
  },
  already: { heading: 'Already Confirmed', text: 'Your email address has already been confirmed.' },
  invalid: { heading: 'Invalid Link', text: 'This link is not valid. Please apply again.' },
} as const
