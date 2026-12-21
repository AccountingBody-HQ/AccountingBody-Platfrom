// lib/network-verification.ts — the verification record of a network member
// (VP-1, D761, D762). Admin only: what the owner checked about an APPROVED
// firm or freelancer application, and when. Nothing here is shown publicly.
// Pure and browser-safe: no database, no network, no storage.

export const VERIFIED_BODY_MAX = 120
export const VERIFIED_EVIDENCE_MAX = 300
/** A check is good for this many months; after that the card asks for a re-check. */
export const RECHECK_MONTHS = 12

export const VERIFICATION_WORDS = {
  heading: 'Verification',
  none: 'Not verified yet.',
  bodyLabel: 'Professional body or register',
  bodyHint: 'For example: ICAEW, ACCA, Companies House',
  evidenceLabel: 'What you checked',
  evidenceHint: 'For example: public register checked, membership number seen',
  mark: 'Mark as verified today',
  recheck: 'Confirm re-check today',
  remove: 'Remove verification',
  verifiedOn: (date: string, body: string) => `Verified on ${date} · ${body}`,
  recheckDue: (date: string) => `Re-check due ${date}`,
  badgeVerified: 'Verified',
  badgeDue: 'Re-check due',
  saving: 'Saving…',
  failed: 'Saving failed. Nothing was changed. Try again.',
  needBody: 'Enter the professional body or register you checked.',
  tooLong: 'That text is too long.',
  onlyApproved: 'Only an approved application can be marked as verified.',
  notFound: 'Not found. Nothing was changed.',
  counter: 'Verified',
  dueCount: (n: number) => `${n} re-check due`,
  filter: 'Approved, not verified',
} as const

export interface VerificationRecord {
  verified_on: string | null
  verified_body: string | null
  verified_evidence: string | null
}

export type VerificationState = 'none' | 'verified' | 'due'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** Today's calendar date in London, as YYYY-MM-DD. */
export function londonDay(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** A real calendar day written YYYY-MM-DD, or null. */
export function realDay(value: unknown): string | null {
  if (typeof value !== 'string' || !ISO_DAY.test(value)) return null
  const d = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : value
}

/** The day a re-check is due: the same day RECHECK_MONTHS later (the last day of that month when it is shorter). */
export function recheckDay(verifiedOn: string): string | null {
  const day = realDay(verifiedOn)
  if (!day) return null
  const [y, m, d] = day.split('-').map(Number)
  const total = (m - 1) + RECHECK_MONTHS
  const year = y + Math.floor(total / 12)
  const month = total % 12
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

/** "21 Dec 2026" for a YYYY-MM-DD day; the text itself when it is not a real day. */
export function dayLabel(day: string): string {
  const real = realDay(day)
  if (!real) return day
  return new Date(`${real}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** What the card shows: only an APPROVED application can be verified or due. */
export function verificationState(row: { status?: string | null; verified_on?: string | null }, today: string): VerificationState {
  if (row.status !== 'approved') return 'none'
  const on = realDay(row.verified_on)
  if (!on) return 'none'
  const due = recheckDay(on)
  return due && today >= due ? 'due' : 'verified'
}

export type VerificationChange =
  | { ok: true; update: VerificationRecord }
  | { ok: false; error: string }

/**
 * The server's rule for one save. `verified: false` clears the record (any
 * status). `verified: true` needs an approved application and a body; the
 * date is always today's (the caller's London day), never one sent in.
 */
export function verificationChange(payload: unknown, status: string | null | undefined, today: string): VerificationChange {
  const p = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
  if (p.verified === false) return { ok: true, update: { verified_on: null, verified_body: null, verified_evidence: null } }
  if (p.verified !== true) return { ok: false, error: VERIFICATION_WORDS.failed }
  if (status !== 'approved') return { ok: false, error: VERIFICATION_WORDS.onlyApproved }
  if (!realDay(today)) return { ok: false, error: VERIFICATION_WORDS.failed }
  const body = typeof p.body === 'string' ? p.body.replace(/\s+/g, ' ').trim() : ''
  const evidence = typeof p.evidence === 'string' ? p.evidence.replace(/\s+/g, ' ').trim() : ''
  if (!body) return { ok: false, error: VERIFICATION_WORDS.needBody }
  if (body.length > VERIFIED_BODY_MAX || evidence.length > VERIFIED_EVIDENCE_MAX) return { ok: false, error: VERIFICATION_WORDS.tooLong }
  return { ok: true, update: { verified_on: today, verified_body: body, verified_evidence: evidence || null } }
}
