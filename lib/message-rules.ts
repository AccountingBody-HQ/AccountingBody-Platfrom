// Visitor-facing texts shared by the public form routes, and the minimum
// message length for the contact and help-request forms, shared by the
// server routes and the contact form so both use the same number. Also the
// messages, and the choice between them, for screens reached from links in
// our emails.
//
// The same pages are served on more than one site, so these texts name no
// site or brand.

export const SERVER_PROBLEM_TEXT = 'Something went wrong on our side. Please try again in a few minutes.'

export const CONFIRMATION_EMAIL_FAILED_TEXT =
  "We couldn't send the confirmation email. Please try again in a few minutes."

export const HUMAN_CHECK_FAILED_TEXT =
  "We couldn't confirm the form was sent by a person. Please wait a moment, tick the box if one is shown, and press the button again. If this keeps happening, please write to us by email."

export const MESSAGE_MIN_LENGTH = 20

// Counts the message without leading or trailing spaces, as the routes do.
export function isMessageTooShort(message: string): boolean {
  return message.trim().length < MESSAGE_MIN_LENGTH
}

// Addresses of throw-away mailboxes are not accepted. The visitor is told, and never reads that a message arrived
// which was not kept (VW1).
export const EMAIL_NOT_ACCEPTED_TEXT = 'We cannot accept this email address. Please use another one.'

// A message without a single space, line break or Ethiopic word mark is not
// written in words: machines send such texts. The visitor is told, so that a
// person never believes that a message arrived which was not kept (GH2).
export const MESSAGE_NOT_IN_WORDS_TEXT = 'Please write your message in a few words, with spaces between them, so we can help.'

export function isMessageInWords(message: string): boolean {
  return /[\s\u1361]/.test(message.trim())
}

export function messageTooShortText(minLength: number = MESSAGE_MIN_LENGTH): string {
  return `Please write a little more so we can help (at least ${minLength} characters).`
}

// Links in our emails (the job-seeker verify link, the hiring brief confirm
// and cancel links) come back to a screen with one value in the address. A
// temporary problem has its own message, separate from "invalid link", so the
// visitor knows the same link can be tried again.

export const LINK_RETRY_HEADING = 'Please Try Again'

export const VERIFY_LINK_RETRY_TEXT =
  "We couldn't confirm your email just now. Please try the link again in a few minutes."

export const BRIEF_LINK_RETRY_TEXT =
  "We couldn't update your brief just now. Please try the link again in a few minutes."

export type VerifyLinkStatus = 'idle' | 'verified' | 'already' | 'invalid' | 'linkRetry'

// The job-seeker screen's state for its ?verified= value.
export function verifyLinkStatus(value: string | null): VerifyLinkStatus {
  if (value === 'true') return 'verified'
  if (value === 'already') return 'already'
  if (value === 'invalid') return 'invalid'
  if (value === 'error') return 'linkRetry'
  return 'idle'
}

export type BriefLinkStatus = 'idle' | 'confirmed' | 'cancelled' | 'invalid' | 'linkRetry'

// The hiring brief screen's state for its ?brief= value.
export function briefLinkStatus(value: string | null): BriefLinkStatus {
  if (value === 'confirmed') return 'confirmed'
  if (value === 'cancelled') return 'cancelled'
  if (value === 'invalid') return 'invalid'
  if (value === 'error') return 'linkRetry'
  return 'idle'
}

// The manage screens (profile and hiring brief update links) first load the
// saved details. A temporary problem has its own message, so the visitor
// knows the same link can be tried again.

export const MANAGE_LINK_RETRY_TEXT =
  "We couldn't load your details just now. Please try the link again in a few minutes."

// The answers of the two routes that save a change made through such a link.
// The link stops working while the screen is open when the profile is no longer
// active, or when the brief has moved on.
export const PROFILE_LINK_ENDED_TEXT = 'This link can no longer be used to change your profile. Please contact us and we will make the change for you.'
export const BRIEF_LINK_ENDED_TEXT = 'This brief can no longer be changed through this link. Please contact us and we will make the change for you.'

export type ManageLinkStatus = 'ok' | 'invalid' | 'retry'

// The manage screen's state from the lookup's HTTP status (null when no
// answer arrived) and whether the answer held the saved details.
export function manageLinkStatus(httpStatus: number | null, hasData: boolean): ManageLinkStatus {
  if (httpStatus === null) return 'retry'
  if (httpStatus >= 200 && httpStatus <= 299) return hasData ? 'ok' : 'invalid'
  if (httpStatus >= 400 && httpStatus <= 499) return 'invalid'
  return 'retry'
}
