// MK2: the newsletter's own timetable. Server only; run by /api/cron/newsletter every quarter of an hour.
//
// - An issue that somebody tested and gave a time begins at that time, under the same conditions as a press: tested words, a
//   reader, room in the 24 hours, no other send to the same site. What does not fit now is asked again at the next run.
// - A send that has begun goes on by itself: when the 24 hours have room again, after the mail service's own limit, after a
//   busy second. Nobody gets it twice: every e-mail has its mark and its key, as when a person presses "Go on".
// - A send that somebody runs in a window is left alone: it moved on a few minutes ago.
// - An address that the mail service clearly refuses is stepped over, a few in one run; more than that is a fault of ours, and
//   a person looks. An e-mail that may or may not have gone long ago is a question for a person too ("Waiting for you").
// - Nothing is written here that could begin a send nobody asked for: no time, no beginning.

import { reportServerError } from './report-error'
import { errorCode } from './newsletter-signup'
import { ISSUE_COLUMNS, readIssue, sendIssueBatch, startIssue, type IssueMailer, type IssueRow } from './newsletter-send'
import { waitingCount } from './waiting-counts'
import type { getServerSupabase } from './supabase-server'

type Db = ReturnType<typeof getServerSupabase>

/** A send that moved on more recently than this is run by somebody in a window. */
export const IN_A_WINDOW_MS = 10 * 60 * 1000
/** One run ends well inside the route's 300 seconds: no batch (25 e-mails, half a minute; a minute when the service is slow) begins after this. */
export const RUN_MS = 180 * 1000
/** More refused addresses than this in one run are no longer "an address": the send waits for a person. */
export const STEPS_MOST = 3
/** An issue whose time passed longer ago than this does not begin late by itself: the site was down, and its words may be old. FN1: counted from the last run that looked at it, so that one which waits for room, or for another send, keeps its time. */
export const TOO_LATE_MS = 6 * 60 * 60 * 1000

/** SM1: and a wait has an end too: two days after its time an issue no longer begins by itself while a send waits for a person. WR1: a healthy send may need longer than that (80 e-mails a day): behind it the issue keeps its time. */
export const WAIT_MOST_MS = 48 * 60 * 60 * 1000

/** Whether a send of the same site waits for a person (IM2: a question on the other site holds nothing up). When that cannot be read, nothing is taken off. */
const heldByAQuestion = async (supabase: Db, platform: string): Promise<boolean> => ((await waitingCount(supabase, 'sendAsks').eq('platform', platform)).count ?? 0) > 0

export type TimetableResult = { kind: 'done'; begun: number; moved: number; ended: number; sent: number; asks: number; late: number } | { kind: 'server-error' }

export async function runNewsletterTimetable({ supabase, resend, clock = () => new Date(), pause }: { supabase: Db; resend: IssueMailer; clock?: () => Date; pause?: (ms: number) => Promise<void> }): Promise<TimetableResult> {
  const from = clock().getTime(), tally = { begun: 0, moved: 0, ended: 0, sent: 0, asks: 0, late: 0 }

  // 1. What is due.
  const due = await supabase.from('newsletter_sends').select(ISSUE_COLUMNS).eq('state', 'tested').lte('begin_at', clock().toISOString()).order('begin_at', { ascending: true }).limit(10)
  if (due.error) {
    console.error('newsletter timetable not read', errorCode(due.error))
    reportServerError('newsletter timetable not read', due.error, { area: 'cron' })
    return { kind: 'server-error' }
  }
  const begunNow = new Set<string>()
  for (const issue of (due.data ?? []) as unknown as IssueRow[]) {
    const late = clock().getTime() - Math.max(Date.parse(issue.begin_at ?? ''), issue.moved_at ? Date.parse(issue.moved_at) : 0) > TOO_LATE_MS
    const begun = late ? null : await startIssue({ supabase, id: issue.id, seen: issue.body_hash, now: clock(), due: true })
    if (begun?.kind === 'server-error') return { kind: 'server-error' }
    if (begun?.kind === 'started') { tally.begun++; begunNow.add(issue.id); continue }
    // IM2: asked only when the way is not free: an issue that can begin now begins.
    const given = begun?.kind === 'another-running' && clock().getTime() - Date.parse(issue.begin_at ?? '') > WAIT_MOST_MS && await heldByAQuestion(supabase, issue.platform)
    if (!given && (begun?.kind === 'no-room' || begun?.kind === 'another-running')) {
      // Asked again at the next run; this one leaves its mark, so that waiting is not taken for lateness.
      const { error } = await supabase.from('newsletter_sends').update({ moved_at: clock().toISOString() }).eq('id', issue.id).eq('state', 'tested').select('id')
      if (error) reportServerError('newsletter wait not marked', error, { area: 'cron' })
      continue
    }
    if (begun?.kind === 'not-tested') {
      // Its time was taken back, its words were changed or another run began it, all in this very moment: nothing is wrong then.
      const now = await readIssue(supabase, issue.id)
      if (now === 'error') return { kind: 'server-error' }
      if (!now || now.state !== 'tested' || !now.begin_at || Date.parse(now.begin_at) > clock().getTime()) continue
    }
    // Too late, nobody to write to, or words that no longer fit their test: the time is taken off, and the issue stands as tested.
    tally.late++
    reportServerError('newsletter did not begin at its time', new Error('see the newsletter screen'), { area: 'cron', code: late || given ? 'late' : begun?.kind })
    const { error } = await supabase.from('newsletter_sends').update({ begin_at: null }).eq('id', issue.id).eq('state', 'tested').eq('begin_at', issue.begin_at ?? '').select('id')   // SM1: only the time that was read: one that a person set a moment ago stands
    if (error) {
      console.error('newsletter time not taken off', errorCode(error))
      reportServerError('newsletter time not taken off', error, { area: 'cron' })
      return { kind: 'server-error' }
    }
  }

  // 2. What is on its way and stands still.
  const open = await supabase.from('newsletter_sends').select(ISSUE_COLUMNS).eq('state', 'sending').order('started_at', { ascending: true }).limit(10)
  if (open.error) {
    console.error('newsletter timetable not read', errorCode(open.error))
    reportServerError('newsletter timetable not read', open.error, { area: 'cron' })
    return { kind: 'server-error' }
  }
  for (const first of (open.data ?? []) as unknown as IssueRow[]) {
    // A send with no such time waits for a person: it was left before this timetable was there, or too many addresses were refused (FN1).
    if (!first.moved_at) { tally.asks++; continue }
    if (!begunNow.has(first.id) && clock().getTime() - Date.parse(first.moved_at) < IN_A_WINDOW_MS) continue
    let issue: IssueRow | null | 'error' = first, steps = 0, skip: string | null = null
    while (issue && issue !== 'error' && issue.state === 'sending' && clock().getTime() - from < RUN_MS) {
      const before: number = issue.sent
      const step = await sendIssueBatch({ supabase, resend, issue, clock, ...(pause ? { pause } : {}), ...(skip ? { skipFirst: true, skipAt: issue.sent + issue.failed, skipWho: skip } : {}) })
      skip = null
      if (step.kind === 'server-error') return { kind: 'server-error' }
      if (step.kind === 'not-sending') break
      tally.sent += step.sent - before
      if (step.sent > before) tally.moved++
      if (step.kind === 'done') { tally.ended++; break }
      if (step.kind === 'stopped') {
        if (step.why === 'refused' && step.who && steps < STEPS_MOST) { steps++; skip = step.who }
        else {
          // `refused` too often and `unsure` wait for a person; `link` is reported where it happens; the others pass by themselves.
          if (step.why === 'unsure' || step.why === 'refused') tally.asks++
          if (step.why === 'refused') {
            // FN1: written down, not only known to this run: the next one would step over three more. A person's "Go on" gives it a time again.
            const { error } = await supabase.from('newsletter_sends').update({ moved_at: null }).eq('id', issue.id).eq('state', 'sending').select('id')
            if (error) { reportServerError('newsletter wait not marked', error, { area: 'cron' }); return { kind: 'server-error' } }
          }
          if (step.why === 'refused' || step.why === 'key') reportServerError('newsletter send waits for a person', new Error('see the newsletter screen'), { area: 'cron', code: step.why })
          break
        }
      }
      issue = await readIssue(supabase, issue.id)
    }
    if (issue === 'error') return { kind: 'server-error' }
  }
  return { kind: 'done', ...tally }
}
