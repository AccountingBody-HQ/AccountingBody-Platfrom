// lib/decision-told.ts — was a person told of our decision? (PA3, from the reading of PA1.) The day of such an e-mail is
// kept on the record since 30 Dec 2026, 01:39 UTC. A decision made before that has no day although the person was
// probably told: it is never counted as waiting, and the button beside it says so before it sends anything.
import { FREELANCING_PATHWAY } from '@/lib/freelancing-pathway'
import { ERASED_EMAIL } from '@/lib/erased-person'

export const NOTED_SINCE = '2026-12-30T01:39:00Z'
/** Was this decided before the day of an e-mail was kept? An unknown day counts as before: nobody is written to on a guess. */
export const decidedBefore = (decidedAt: string | null | undefined): boolean => !decidedAt || !(Date.parse(decidedAt) >= Date.parse(NOTED_SINCE))

/** The choice in the three lists, and what "Waiting for you" counts. */
export const UNTOLD = 'untold'
export const UNTOLD_LABEL = 'Decided, no e-mail on record'
interface Query { in(c: string, v: string[]): Query; is(c: string, v: null): Query; gte(c: string, v: string): Query; eq(c: string, v: string): Query; neq(c: string, v: string): Query; not(c: string, o: string, v: null): Query; or(f: string): Query }
const RULES: Record<'job_seeker_registrations' | 'firms_applications' | 'jobs', (q: Query) => Query> = {
  job_seeker_registrations: q => q.in('status', ['active', 'rejected']).gte('reviewed_at', NOTED_SINCE).or(`pathway.is.null,pathway.neq.${FREELANCING_PATHWAY}`),
  // A payroll specialist registered an interest, and an address that was never confirmed is never written to.
  firms_applications: q => q.in('status', ['approved', 'rejected']).gte('reviewed_at', NOTED_SINCE).or('member_kind.is.null,member_kind.neq.payroll').or('confirm_token.is.null,confirmed_at.not.is.null'),
  // A refused listing has no day of its own: the day it was last written stands for it. A post whose person was erased has nobody to tell (SM1).
  jobs: q => q.in('status', ['active', 'rejected']).eq('source', 'employer').not('employer_email', 'is', null).neq('employer_email', ERASED_EMAIL).or(`published_at.gte.${NOTED_SINCE},and(status.eq.rejected,updated_at.gte.${NOTED_SINCE})`),
}
/** Only the decided records that somebody should have been told of and, as far as we know, was not. */
export function untoldIn<Q>(table: keyof typeof RULES, query: Q): Q {
  return RULES[table]((query as unknown as Query).is('decision_emailed_at', null)) as unknown as Q
}

/** Did the mail service say no, or nothing? 409 means that the same e-mail is on its way at this moment: not a no. */
export const mailRefused = (result: { error?: { statusCode?: unknown } | null } | null | undefined): boolean => {
  const code = result?.error?.statusCode
  return typeof code === 'number' && code < 500 && code !== 409
}
export const TOLD_WORDS = {
  refused: 'The decision is saved, but the mail service refused the e-mail: the person has not been told.',
  unsure: 'The decision is saved, but the mail service gave no answer: the person may or may not have been told. Press “Send the e-mail”: on the same day it is never sent twice.',
  already: 'This person was told by e-mail already. Load the page again.',
  before: 'Decided before we kept a note of such e-mails: the person was probably told.',
  askBefore: 'This decision is from before we kept a note of e-mails, so the person was probably told already.',
} as const
