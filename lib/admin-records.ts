// lib/admin-records.ts — what the team may change on a record that a person sent us (PA1): help requests, contact
// messages, candidates, employer briefs, subscribers, network applications. One place for the states, so that the screen
// offers and the server accepts the same ones, and one place for who a reply goes to: the server reads the address and
// the name from the record itself, never from the page.

export type PersonTable = 'help_requests' | 'contact_submissions' | 'job_seeker_registrations' | 'employer_briefs' | 'firms_applications'

/** The states that the team may set, by table, as the live database allows them (read 30 Dec 2026: a contact message is
    `new` and `spam` where a help request is `open` and `closed`; any other word is refused there). Network applications have their own rules (lib/network-application.ts). */
export const RECORD_STATUSES: Record<string, readonly string[]> = {
  help_requests: ['open', 'in_progress', 'resolved', 'closed'],
  contact_submissions: ['new', 'in_progress', 'resolved', 'spam'],
  // The law asks for the person's own yes (PECR, regulation 22): the team can take an address off the list, never put it back.
  email_subscribers: ['unsubscribed'],
  job_seeker_registrations: ['pending_review', 'active', 'rejected'],
  employer_briefs: ['pending', 'reviewing', 'placed', 'closed'],
}

export const RECORD_WORDS = {
  gone: 'This record is no longer there: somebody may have deleted it. Load the page again.',
  unknownStatus: 'This status cannot be used here. Load the page again.',
  notesMoved: 'A colleague changed these notes meanwhile. Your words are still in the field and are NOT saved. Press Save to put them in the place of theirs:',
  ownYes: 'Only the person can subscribe again, with the form on the site and the link in the e-mail.',
  waits: 'This person has not confirmed the e-mail address yet, so nothing can be decided.',
  notSaved: 'We cannot tell whether this was saved. Load the page again and check before you try again.',
} as const

export const NOTES_MAX = 5000
/** Where a table keeps the team's own notes: two of them have a name of their own (0001_baseline.sql). */
export const notesColumn = (table: string): 'notes' | 'admin_notes' => (table === 'job_seeker_registrations' || table === 'employer_briefs' ? 'admin_notes' : 'notes')

export type StatusChange = { ok: true; update: Record<string, string | null> } | { ok: false; error: string; status: number }

/** What a new state writes. `from` is the state the record has now. */
export function statusChange(table: string, from: string | null, to: unknown, now: string): StatusChange {
  if (table === 'email_subscribers' && to === 'subscribed') return { ok: false, error: RECORD_WORDS.ownYes, status: 409 }
  if (typeof to !== 'string' || !(RECORD_STATUSES[table] ?? []).includes(to)) return { ok: false, error: RECORD_WORDS.unknownStatus, status: 400 }
  if (from === 'pending_verification' || from === 'pending_confirmation') return { ok: false, error: RECORD_WORDS.waits, status: 409 }
  const update: Record<string, string | null> = { status: to }
  if (table === 'help_requests' || table === 'contact_submissions') {
    // The day it was resolved goes when it is opened again, and stays when a resolved one is closed.
    if (to === 'resolved') { if (from !== 'resolved') update.resolved_at = now } else if (to !== 'closed' && to !== 'spam') update.resolved_at = null
  }
  if (table === 'job_seeker_registrations') update.reviewed_at = to === 'pending_review' ? null : now
  // NL8: a brief's last activity (its keeping period of 7 years counts from it): the team moved it on.
  if (table === 'employer_briefs') update.reviewed_at = now
  if (table === 'email_subscribers' && from !== 'unsubscribed') update.unsubscribed_at = now
  return { ok: true, update }
}

export const REPLY_WORDS = {
  missing: 'The reply could not be read. It needs a text of at most 20,000 characters. Load the page again if this stays.',
  noAddress: 'There is no e-mail address on this record.',
  refused: 'Not sent: the mail service refused it. Your text is still here.',
  maybe: 'The mail service gave no answer. Press Send again: the same reply is never sent twice.',
  changed: 'The reply you sent before this change may have gone out: the mail service gave no answer. If you send this one too, the person may get both.',
  notSent: 'Not sent. Your text is still here: press Send again.',
  noted: 'Reply sent.',
  notNoted: 'Reply sent, but the day could not be written on the record.',
} as const

export const DECISION_WORDS = {
  moved: 'A colleague may have changed this record a moment ago. Load the page again to see where it stands.',
  told: 'told by e-mail',
  noneNoted: 'No e-mail about this decision is on record.',
  again: 'Send the e-mail',
} as const

/** Where each table keeps the address and the name. */
export const REPLY_FIELDS: Record<PersonTable, { email: string; name: string }> = {
  help_requests: { email: 'email', name: 'name' },
  contact_submissions: { email: 'email', name: 'name' },
  job_seeker_registrations: { email: 'email', name: 'full_name' },
  employer_briefs: { email: 'contact_email', name: 'contact_name' },
  firms_applications: { email: 'contact_email', name: 'contact_name' },
}
export const isPersonTable = (table: unknown): table is PersonTable => typeof table === 'string' && Object.hasOwn(REPLY_FIELDS, table)

/** The state a record of the inbox arrives in. */
export const FIRST_STATUS = { help_requests: 'open', contact_submissions: 'new' } as const
/** One choice above both lists of the inbox: the word each table has for it; null where it has none, so that its list is empty. */
export const inboxStatus = (table: 'help_requests' | 'contact_submissions', chosen: string): string | null =>
  chosen === 'open' ? FIRST_STATUS[table] : RECORD_STATUSES[table].includes(chosen) ? chosen : null

/** The state after a reply: an open request is now being worked on; an unread brief is being looked at; the rest stays. */
export const statusAfterReply = (table: PersonTable, status: string | null): string | null =>
  (table === 'help_requests' || table === 'contact_submissions') && (status === null || status === FIRST_STATUS[table]) ? 'in_progress'
    : table === 'employer_briefs' && status === 'pending' ? 'reviewing' : null

/** A day as the team reads it, in London: "3 Jan 2027", with the time where it matters. */
export function londonDate(value: unknown, withTime = false): string {
  const at = typeof value === 'string' && value !== '' ? new Date(value) : null
  if (!at || Number.isNaN(at.getTime())) return '—'
  return at.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone: 'Europe/London' })
}

/** The number of records in each state, whatever the list shows: `null` where the number could not be read. */
export async function countStatuses(statuses: readonly string[], count: (status: string) => PromiseLike<{ count: number | null; error: unknown }>): Promise<Record<string, number | null>> {
  const read = await Promise.all(statuses.map(async status => {
    try { const { count: n, error } = await count(status); return error ? null : n ?? 0 } catch { return null }
  }))
  return Object.fromEntries(statuses.map((status, i) => [status, read[i]]))
}
