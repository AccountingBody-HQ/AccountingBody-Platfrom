// lib/consent-rules.ts — the rules of the two confirmations asked before an introduction (the consent release).
// The notice and the confirmations themselves are the company's document 4, in lib/introduction-consent.ts
// (written by a program, word for word). This file holds what the form and the server do with them:
// a request for an introduction is accepted only when both confirmations were given for the CURRENT wording.
// For the company's own services nothing is asked and nothing is kept. Pure and browser-safe.
import { CONSENT_CODE } from './introduction-consent'
import { isOwnService } from './network-match'

/** Shown beside the two boxes when the form is sent without both. */
export const CONSENT_MISSING_TEXT = 'Please tick both boxes to send your request. We cannot introduce you without your agreement.'

/** The server's answer to a request for an introduction that does not carry both confirmations for the current wording. */
export const CONSENT_REFUSED_TEXT = 'Please reload this page, read the notice above the send button, tick both boxes and send your request again.'

/** Where the customer's Introduction Terms are shown. */
export const CONSENT_TERMS_ADDRESS = '/get-help/introduction-terms'

/** An introduction is every service that is not one of the company's own (an unknown name counts as an introduction). */
export function needsConsent(service: unknown): boolean {
  return !isOwnService(service)
}

/** What a form adds to its request when the service is an introduction. */
export function consentFields(read: boolean, share: boolean): { consent_read: boolean; consent_share: boolean; consent_code: string } {
  return { consent_read: read, consent_share: share, consent_code: CONSENT_CODE }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The recorded time as the e-mails show it, always in UTC: "25 December 2026 at 05:30 UTC". */
export function consentTimeText(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} at ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`
}

export type ConsentCheck =
  | { ok: true; record: null }
  | { ok: true; record: { consent_read: true; consent_share: true; consent_at: string; consent_code: string } }
  | { ok: false }

/**
 * The server's decision. `body` is what the browser sent; `now` is the server's own clock. An own service: accepted,
 * no record (whatever the browser sent). An introduction: both values must be exactly `true` and the code must be
 * the current one; the record then holds the server's time.
 */
export function checkConsent(body: unknown, service: unknown, now: Date): ConsentCheck {
  if (!needsConsent(service)) return { ok: true, record: null }
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (b.consent_read !== true || b.consent_share !== true || b.consent_code !== CONSENT_CODE) return { ok: false }
  return { ok: true, record: { consent_read: true, consent_share: true, consent_at: now.toISOString(), consent_code: CONSENT_CODE } }
}

/** The words the admin sees on a request's card (admin only). */
export const CONSENT_ADMIN_WORDS = {
  recorded: (time: string, code: string) => `Consent recorded: both confirmations, ${time}, ${code}.`,
  none: 'No consent record. Get both confirmations in writing first; they are entered with the introduction below.',
} as const

/**
 * What a request's card says about consent: nothing for one of the company's own services; the record when the
 * row holds a whole one; otherwise that there is none (every introduction request received before the release).
 */
export function consentAdminLine(row: { service_type?: unknown; consent_read?: unknown; consent_share?: unknown; consent_at?: unknown; consent_code?: unknown }): { recorded: boolean; text: string } | null {
  if (!needsConsent(row.service_type)) return null
  const time = typeof row.consent_at === 'string' ? consentTimeText(row.consent_at) : ''
  if (row.consent_read === true && row.consent_share === true && time !== '' && typeof row.consent_code === 'string' && row.consent_code !== '') {
    return { recorded: true, text: CONSENT_ADMIN_WORDS.recorded(time, row.consent_code) }
  }
  return { recorded: false, text: CONSENT_ADMIN_WORDS.none }
}
