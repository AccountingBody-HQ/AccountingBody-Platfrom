// How many records wait for a person, by kind: the numbers of "Waiting for you" on the Command Centre (PA1) and of the
// adviser's desk (DS1). One list of questions for both, so they can never count differently. Numbers only: no row is read.
import type { SupabaseClient } from '@supabase/supabase-js'
import { FIRST_STATUS } from '@/lib/admin-records'
import { untoldIn } from '@/lib/decision-told'
import { PENDING_SAFE_MS } from '@/lib/newsletter-send'

/** An application whose e-mail address is not confirmed waits for its sender, not for us. */
export const CONFIRMED_ONLY = 'confirm_token.is.null,confirmed_at.not.is.null'

/** Each kind's table and its rule, put on any question to that table. `since`: the column that says since when a record waits. */
const KINDS = {
  helpAb: { table: 'help_requests', rule: q => q.eq('platform', 'ab').eq('status', 'open') },
  helpEt: { table: 'help_requests', rule: q => q.eq('platform', 'et').eq('status', 'open') },
  contactAb: { table: 'contact_submissions', rule: q => q.eq('platform', 'ab').eq('status', FIRST_STATUS.contact_submissions) },
  contactEt: { table: 'contact_submissions', rule: q => q.eq('platform', 'et').eq('status', FIRST_STATUS.contact_submissions) },
  briefs: { table: 'employer_briefs', rule: q => q.eq('status', 'pending') },
  candidates: { table: 'job_seeker_registrations', rule: q => q.eq('status', 'pending_review') },
  firms: { table: 'firms_applications', rule: q => q.eq('status', 'pending').or(CONFIRMED_ONLY) },
  firmsReview: { table: 'firms_applications', rule: q => q.eq('status', 'under_review').or(CONFIRMED_ONLY) },
  jobs: { table: 'jobs', rule: q => q.eq('status', 'pending_approval') },
  scholarships: { table: 'scholarships', rule: q => q.eq('status', 'pending_review') },
  untoldCandidates: { table: 'job_seeker_registrations', rule: q => untoldIn('job_seeker_registrations', q) },
  untoldFirms: { table: 'firms_applications', rule: q => untoldIn('firms_applications', q) },
  untoldJobs: { table: 'jobs', rule: q => untoldIn('jobs', q) },
  // MK2: a send that asks a question only a person can answer: one e-mail was on its way too long ago (lib/newsletter-send.ts, 'unsure'), or a send from before the timetable that somebody left.
  sendAsks: { table: 'newsletter_sends', rule: q => q.eq('state', 'sending').or(`moved_at.is.null,pending_at.lt.${new Date(Date.now() - PENDING_SAFE_MS).toISOString()}`) },
} as const satisfies Record<string, { table: string; rule: (q: Q) => Q }>
interface Q { eq(c: string, v: unknown): Q; or(f: string): Q; lt(c: string, v: string): Q }
export type WaitingRecord = keyof typeof KINDS
export const WAITING_RECORDS = Object.keys(KINDS) as readonly WaitingRecord[]
export const WAITING_TABLE = Object.fromEntries(WAITING_RECORDS.map(k => [k, KINDS[k].table])) as Readonly<Record<WaitingRecord, string>>

export function waitingCount(db: SupabaseClient, kind: WaitingRecord) {
  const q = db.from(KINDS[kind].table).select('*', { count: 'exact', head: true })
  return KINDS[kind].rule(q as unknown as Q) as unknown as typeof q
}
/** The day the longest waiting one came: that one column of one row, and nothing else of it. */
export function waitingSince(db: SupabaseClient, kind: WaitingRecord) {
  const q = db.from(KINDS[kind].table).select('created_at')
  return (KINDS[kind].rule(q as unknown as Q) as unknown as typeof q).order('created_at', { ascending: true }).limit(1)
}
/** IM2: since when each waits whom we have to answer: the moment the page's promise begins (the address confirmed, the decision made), or the day the record was made where no such moment is kept. Days alone, and no other column. */
const BEGINS = { candidates: 'verified_at', firms: 'confirmed_at', firmsReview: 'confirmed_at', untoldCandidates: 'reviewed_at', untoldFirms: 'reviewed_at', untoldJobs: 'updated_at', sendAsks: 'started_at' } as const satisfies Partial<Record<WaitingRecord, string>>
export const WAITING_DAYS_MOST = 1000
export async function waitingDays(db: SupabaseClient, kind: WaitingRecord): Promise<{ days: string[]; error: unknown }> {
  const begins = (BEGINS as Partial<Record<WaitingRecord, string>>)[kind], q = db.from(KINDS[kind].table).select(begins ? `created_at, ${begins}` : 'created_at')
  const { data, error } = await (KINDS[kind].rule(q as unknown as Q) as unknown as typeof q).order('created_at', { ascending: true }).limit(WAITING_DAYS_MOST)
  return { error, days: ((data ?? []) as unknown as Record<string, string | null>[]).map(r => (begins && r[begins]) || r.created_at).filter((d): d is string => typeof d === 'string') }
}
