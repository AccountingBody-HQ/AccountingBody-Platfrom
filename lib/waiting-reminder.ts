// WR1: nobody is forgotten. Each working morning the team's own address is told of the people who wait longer than the page they
// used has promised them: how many, of which kind, since when. Numbers and days only: no name, no word of theirs, no address of
// the team's area. When nobody waits too long, nothing is sent. Server only; run by /api/cron/waiting-reminder.
import { londonDate } from './admin-records'
import { waitingItems, type WaitingKind } from './admin-waiting'
import { AB_BRAND_NAME } from './brand'
import { checkEmailSend } from './email-check'
import { goldOn } from './email-colours'
import { escapeHtml } from './html-escape'
import { mailDoor } from './mail-door'
import { errorCode } from './recycle-bin'
import { reportServerError } from './report-error'
import { waitingDays, type WaitingRecord } from './waiting-counts'
import type { getServerSupabase } from './supabase-server'

type Db = ReturnType<typeof getServerSupabase>

/** How many working days each page promises. Scholarships are no person's request and have a letter of their own (lib/scholarships-reminder.ts). */
export const PROMISED_DAYS: Readonly<Record<Exclude<WaitingRecord, 'scholarships'>, number>> = {
  helpAb: 1, helpEt: 1,            // Get Help: "We aim to reply within one working day"
  contactAb: 2, contactEt: 2,      // Contact: "within 2 business days"
  briefs: 2,                       // Hire talent: "within 2 working days"
  candidates: 5,                   // Find work: "within 5 working days"
  firms: 5, firmsReview: 5,        // Joining: "within 5 working days"
  jobs: 1,                         // Post a job: "within 24 hours"
  untoldCandidates: 1, untoldFirms: 1, untoldJobs: 1,   // decided, and no letter of ours on record
  sendAsks: 1,
}
const KINDS = Object.keys(PROMISED_DAYS) as (keyof typeof PROMISED_DAYS)[]

const WEEKDAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short' })
const DAY_MS = 24 * 60 * 60 * 1000
const restDay = (at: Date): boolean => ['Sat', 'Sun'].includes(WEEKDAY.format(at))
/** The moment so many working days before `now`: what came earlier waits too long. Saturdays and Sundays do not count. */
export function promisedSince(now: Date, days: number): Date {
  let at = now
  for (let left = days; left > 0;) { at = new Date(at.getTime() - DAY_MS); if (!restDay(at)) left-- }
  return at
}

export interface Overdue { kind: keyof typeof PROMISED_DAYS; count: number; since: string }
/** Who waits too long, the longest first. `unread`: kinds that could not be read just now (said in the letter, never left out). */
export async function overdueNow(supabase: Db, now: Date): Promise<{ late: Overdue[]; unread: (keyof typeof PROMISED_DAYS)[] }> {
  const late: Overdue[] = [], unread: (keyof typeof PROMISED_DAYS)[] = []
  await Promise.all(KINDS.map(async kind => {
    // IM2: a listing's 24 hours are hours: one of Friday is late on Monday, and a weekend does not stop them.
    const before = (kind === 'jobs' ? new Date(now.getTime() - DAY_MS) : promisedSince(now, PROMISED_DAYS[kind])).getTime(), { days, error } = await waitingDays(supabase, kind)
    if (error) { unread.push(kind); console.error('waiting reminder: not read', errorCode(error)); return }
    const over = days.map(d => Date.parse(d)).filter(at => at < before)
    if (over.length > 0) late.push({ kind, count: over.length, since: new Date(Math.min(...over)).toISOString() })
  }))
  return { late: late.sort((a, b) => Date.parse(a.since) - Date.parse(b.since)), unread: KINDS.filter(k => unread.includes(k)) }
}

const none = Object.fromEntries((['scholarships', 'courseSign', 'coursePublish', 'newsSign', 'newsPublish', 'shelfRead', 'filmWatch', 'keysEnding', 'providersDown', ...KINDS] as WaitingKind[]).map(k => [k, 0])) as Record<WaitingKind, number>
/** The words that "Waiting for you" uses for this kind and number. */
const named = (kind: WaitingKind, count: number): string => waitingItems({ ...none, [kind]: count }, '')[0].label
/** What the page said, in its own measure; nothing where no page promised anything. */
const said = (kind: keyof typeof PROMISED_DAYS): string => kind === 'jobs' ? ' (we say: 24 hours)' : kind.startsWith('untold') || kind === 'sendAsks' ? '' : kind.startsWith('firms') ? ' (we say to members: 5 working days)' : ` (we say: ${PROMISED_DAYS[kind] === 1 ? 'one working day' : `${PROMISED_DAYS[kind]} working days`})`

/** The letter, or null when nobody waits too long and everything could be read. */
export function reminderLetter(late: readonly Overdue[], unread: readonly WaitingKind[]): { subject: string; text: string; html: string } | null {
  if (late.length === 0 && unread.length === 0) return null
  const all = late.reduce((n, l) => n + l.count, 0)
  const subject = all === 0 ? 'Who waits could not be read this morning' : `${all === 1 ? 'One waits' : `${all.toLocaleString('en-GB')} wait`} longer than we promised, ${all === 1 ? '' : 'the longest '}since ${londonDate(late[0].since)}`
  const lines = [
    ...late.map(l => `${l.count.toLocaleString('en-GB')} ${named(l.kind, l.count)}, ${l.count === 1 ? '' : 'the oldest '}since ${londonDate(l.since)}${said(l.kind)}`),
    ...unread.map(k => `Could not be read just now: ${named(k, 2)}`),
  ]
  const where = 'Open the team\'s area: they stand under "Waiting for you" on its first page.', how = 'This letter comes on working days, and only while somebody waits too long.'
  const text = [subject + '.', '', ...lines.map(l => `- ${l}`), '', where, how, ''].join('\n')
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;"><div style="max-width:600px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;"><div style="background:#0C1A3D;padding:32px 40px;"><p style="color:${goldOn('#0C1A3D')};font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">Waiting for you</p><h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">${escapeHtml(subject)}.</h1></div><div style="padding:32px 40px;color:#0f172a;font-size:15px;line-height:1.6;"><ul style="margin:0 0 16px;padding-left:20px;">${lines.map(l => `<li style="margin:0 0 10px;">${escapeHtml(l)}</li>`).join('')}</ul><p style="margin:0 0 8px;">${escapeHtml(where)}</p><p style="margin:0;color:#475569;">${escapeHtml(how)}</p></div><div style="padding:20px 40px;border-top:1px solid #e2e8f0;"><p style="margin:0;color:#64748b;font-size:12px;">${AB_BRAND_NAME}</p></div></div></body></html>`
  return { subject, text, html }
}

export type ReminderResult = { kind: 'nobody' } | { kind: 'sent'; late: number; unread: number } | { kind: 'rest-day' } | { kind: 'not-sent' }
/** One run. The timetable runs it twice a morning, so that a mail service that failed is asked again; the letter's key is the day, so it goes once. */
export async function runWaitingReminder(supabase: Db, now: Date = new Date()): Promise<ReminderResult> {
  if (restDay(now)) return { kind: 'rest-day' }
  const { late, unread } = await overdueNow(supabase, now), letter = reminderLetter(late, unread)
  if (unread.length > 0) reportServerError('waiting reminder could not read everything', new Error('some kinds were not read'), { area: 'cron', code: unread[0] })
  if (letter === null) return { kind: 'nobody' }
  const day = now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
  const gone = checkEmailSend(await mailDoor('team').emails.send({ from: `${AB_BRAND_NAME} <noreply@accountingbody.com>`, to: process.env.ADMIN_EMAIL || 'info@accountingbody.com', ...letter }, { idempotencyKey: `waiting-reminder/${day}` }), 'waiting reminder', true)
  return gone ? { kind: 'sent', late: late.reduce((n, l) => n + l.count, 0), unread: unread.length } : { kind: 'not-sent' }
}
