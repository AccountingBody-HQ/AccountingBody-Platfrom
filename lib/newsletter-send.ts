// W2-1 (D354): sending one issue of the newsletter to the confirmed subscribers of ONE site. Server only.
//
// - Who is written to: rows of email_subscribers with status 'subscribed' for the issue's site, read afresh for every batch, so
//   an address that unsubscribed a minute ago gets nothing. Never an outside list.
// - Every e-mail carries its own unsubscribe link and the one-click List-Unsubscribe headers (lib/newsletter-tokens.ts).
// - Sent once: each e-mail goes out under a key made of the issue's id and the subscriber's id, so the mail service sends it
//   once however often a batch is asked for; the issue's row keeps the last subscriber done (`cursor`) and the counts.
//   No list of recipients is kept.
// - The issue's text is plain: paragraphs, and a line that is only an address of one of our two sites becomes the button.
//   No HTML is taken from the page. No tracking pixel and no click tracking are added.
// - Log lines are a short label and an error code only: never an address, a subject or a text.

import { createHash } from 'node:crypto'
import { ISSUE_DAY_ALLOWANCE, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, issueParts } from './newsletter-words'
import { checkEmailSend, type EmailSendResultLike } from './email-check'
import { reportServerError } from './report-error'
import { escapeHtml } from './html-escape'
import { goldOn } from './email-colours'
import { type ContactBrand } from './contact-brand'
import { NEWSLETTER_SENDER, errorCode, newsletterBrand } from './newsletter-signup'
import { listUnsubscribeHeaders, unsubscribeUrl, type NewsletterPlatform } from './newsletter-tokens'
import type { getServerSupabase } from './supabase-server'

type Db = ReturnType<typeof getServerSupabase>

export { ISSUE_DAY_ALLOWANCE, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, issueParts }

/** How many e-mails one call sends. One call must end well inside the route's time. */
export const ISSUE_BATCH = 25
/** The pause between two e-mails of a batch: the mail service takes about two requests a second. */
export const ISSUE_PAUSE_MS = 550

/** What the admin is told. Each sentence says what happened and what to do next; none promises a result. */
export const ISSUE_WORDS = {
  badRequest: 'That request could not be read. Reload the page and try again.',
  badWords: `An issue needs a site, a subject of at most ${ISSUE_SUBJECT_MOST} signs and a text of at most ${ISSUE_TEXT_MOST.toLocaleString('en-GB')} signs.`,
  notADraft: 'This issue can no longer be changed or tested: its sending has begun, or it is gone. Reload the page.',
  serverError: 'Something went wrong on our side and this step was not done. Try again in a minute.',
  testNotSent: 'The test e-mail did not go out. Nothing else was sent. Try again in a minute.',
  testNotNoted: 'The test e-mail went out, but that could not be noted. Send the test again in a minute.',
  testChanged: 'The words were changed while the test was on its way. Send a test of the words as they are now.',
  notTested: 'Send a test of exactly these words first. Words changed after a test need a new test.',
  nobody: 'This site has no subscriber with a recorded confirmation, so there is nobody to write to.',
  anotherRunning: 'Another issue is being sent to this site. Let it finish, or stop it, first.',
  notSending: 'This issue is not being sent. Reload the page to see where it stands.',
  batchUnsure: 'Something went wrong on our side during this step. Reload the page to see how far the send has come, then press "Go on".',
  noJobs: 'No job was published on this site in the last seven days, so nothing was added.',
  jobsUnwritable: 'There are new jobs this week, but none of the newest could be written into the text (a title or an address is missing), so nothing was added.',
  jobsNotRead: 'The jobs could not be read just now, so nothing was added. Try again in a minute.',
  overAllowance: (total: number, sentToday: number) =>
    total > ISSUE_DAY_ALLOWANCE
      ? `Not sent. This site has ${total.toLocaleString('en-GB')} subscribers with a recorded confirmation, and we send at most ${ISSUE_DAY_ALLOWANCE} newsletter e-mails in a day (the mail service's free plan lets about 100 through, and the sites' own e-mails need room). A list of this size fits on no day: it needs a larger plan, which costs money. Ask the owner.`
      : `Not sent today. This issue would go to ${total.toLocaleString('en-GB')} subscribers, and ${sentToday.toLocaleString('en-GB')} newsletter e-mails are already counted for the last 24 hours; we send at most ${ISSUE_DAY_ALLOWANCE} in a day. Send it when the day has room.`,
} as const

export type IssueState = 'draft' | 'tested' | 'sending' | 'sent'
export type IssueRow = {
  id: string
  platform: NewsletterPlatform
  subject: string
  body: string
  body_hash: string
  state: IssueState
  total: number
  sent: number
  failed: number
  cursor: string | null
  created_at?: string
  tested_at?: string | null
  started_at?: string | null
  finished_at?: string | null
}
export const ISSUE_COLUMNS = 'id, platform, subject, body, body_hash, state, total, sent, failed, cursor, created_at, tested_at, started_at, finished_at'

export type IssueMailer = {
  emails: {
    send(
      message: { from: string; to: string; subject: string; html: string; text: string; headers?: Record<string, string> },
      options?: { idempotencyKey: string },
    ): Promise<EmailSendResultLike>
  }
}

// The two line-end signs outside the first 128, which a mail program may take for a line's end.
const LINE_SIGNS = new RegExp('[' + String.fromCharCode(0x2028, 0x2029) + ']', 'g')

/** The subject as it is sent: one line, no control signs; null when it is empty or too long. */
export function issueSubject(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const subject = value.replace(LINE_SIGNS, ' ').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/ +/g, ' ').trim()
  return subject.length > 0 && subject.length <= ISSUE_SUBJECT_MOST ? subject : null
}

/** The text as it is kept: line ends made one kind, no other control signs; null when it is empty or too long. */
export function issueText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.replace(/\r\n?/g, '\n').replace(LINE_SIGNS, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\t/g, ' ').trim()
  return text.length > 0 && text.length <= ISSUE_TEXT_MOST ? text : null
}

/** What ties a test to the exact words that were tested: the site, the subject and the text. */
export function issueHash(platform: NewsletterPlatform, subject: string, text: string): string {
  return createHash('sha256').update(platform + '\n' + subject + '\n' + text).digest('hex').slice(0, 32)
}

export function issueHtml(brand: ContactBrand, subject: string, text: string, unsubscribe: string): string {
  const body = issueParts(text).map(part => part.kind === 'button'
    ? '<p style="margin:0 0 24px;"><a href="' + escapeHtml(part.value) + '" style="display:inline-block;background:#C9982A;color:#0a0f2e;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">Open the page</a></p>'
    : '<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">' + escapeHtml(part.value).replace(/\n/g, '<br>') + '</p>').join('')
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;"><div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;"><div style="background:' + brand.color + ';padding:32px 40px;"><p style="color:' + goldOn(brand.color) + ';font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">' + brand.name + '</p><h1 style="color:#fff;font-size:24px;margin:0;line-height:1.3;">' + escapeHtml(subject) + '</h1></div><div style="padding:32px 40px;">' + body + '</div><div style="background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;"><p style="color:#64748b;font-size:12px;margin:0;">You get this e-mail because you confirmed your subscription at <a href="https://' + brand.domain + '" style="color:#64748b;">' + brand.domain + '</a>. <a href="' + escapeHtml(unsubscribe) + '" style="color:#64748b;">Unsubscribe</a></p></div></div></body></html>'
}

/** The same issue for a mail program that shows no HTML. */
export function issuePlain(brand: ContactBrand, text: string, unsubscribe: string): string {
  return text + '\n\n--\nYou get this e-mail because you confirmed your subscription at ' + brand.domain + '.\nUnsubscribe: ' + unsubscribe + '\n'
}

/** One e-mail of the issue, to one address. `key` is given for a subscriber and left out for the test. */
async function sendOne(resend: IssueMailer, issue: Pick<IssueRow, 'platform' | 'subject' | 'body'>, to: string, unsubscribe: string, headers: Record<string, string> | undefined, key: string | undefined, label: string): Promise<boolean> {
  const brand = newsletterBrand(issue.platform)
  try {
    const result = await resend.emails.send({
      from: brand.name + ' <' + NEWSLETTER_SENDER + '>',
      to,
      subject: issue.subject,
      html: issueHtml(brand, issue.subject, issue.body, unsubscribe),
      text: issuePlain(brand, issue.body, unsubscribe),
      ...(headers ? { headers } : {}),
    }, key ? { idempotencyKey: key } : undefined)
    return checkEmailSend(result, label)
  } catch (error) {
    console.error('admin newsletter send threw', errorCode(error))
    reportServerError('admin newsletter send threw', error, { area: 'admin' })
    return false
  }
}

/** The test: this exact issue to the team's own address. Its unsubscribe link is the site's page, so pressing it changes nothing. */
export async function sendIssueTest(resend: IssueMailer, issue: Pick<IssueRow, 'platform' | 'subject' | 'body'>, to: string): Promise<boolean> {
  const brand = newsletterBrand(issue.platform)
  return sendOne(resend, { ...issue, subject: '[TEST] ' + issue.subject }, to, 'https://' + brand.domain + '/unsubscribe', undefined, undefined, 'newsletter issue test')
}

/** How many confirmed subscribers the site has now; null when it cannot be read. */
export async function countConfirmed(supabase: Db, platform: NewsletterPlatform): Promise<number | null> {
  // nl3: only a recorded confirmation counts. The double opt-in writes last_confirmation_sent_at and a confirmation keeps it; the
  // status column's own default is 'subscribed', so a row from before the double opt-in, or one inserted without a status, is
  // 'subscribed' with no proof that its owner ever confirmed. Such a row is never written to.
  const { count, error } = await supabase.from('email_subscribers').select('id', { count: 'exact', head: true }).eq('platform', platform).eq('status', 'subscribed').not('last_confirmation_sent_at', 'is', null)
  return error || typeof count !== 'number' ? null : count
}

/** How many rows of the site say 'subscribed' with no recorded confirmation: they are left out of every issue. Null: not read. */
export async function countUnproven(supabase: Db, platform: NewsletterPlatform): Promise<number | null> {
  const { count, error } = await supabase.from('email_subscribers').select('id', { count: 'exact', head: true }).eq('platform', platform).eq('status', 'subscribed').is('last_confirmation_sent_at', null)
  return error || typeof count !== 'number' ? null : count
}

/** The key under which the mail service sends one e-mail of an issue once: made of the address, so that two rows of one address
 * (written in other letter cases) are one e-mail. */
export function issueKey(issueId: string, email: string): string {
  return 'newsletter/' + issueId + '/' + createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)
}

/** May a send to `total` addresses begin, with `sentToday` already gone out in the last day? */
export function withinAllowance(total: number, sentToday: number): boolean {
  return total > 0 && total + sentToday <= ISSUE_DAY_ALLOWANCE
}

export type BatchResult =
  | { kind: 'more'; sent: number; failed: number }
  | { kind: 'done'; sent: number; failed: number }
  /** why: `refused` the mail service did not take this address; `link` its unsubscribe link could not be made; `elsewhere`
   * another call is running this send; `day` the rest does not fit the day. Only `refused` is about one address. */
  | { kind: 'stopped'; why: 'refused' | 'link' | 'elsewhere' | 'day'; sent: number; failed: number }
  | { kind: 'not-sending' }
  | { kind: 'server-error' }

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The next batch of an issue that is being sent. `skipFirst`: the first address of this batch was refused before and is
 * stepped over (counted as failed), so that one bad address cannot hold the whole issue.
 *
 * nl3: the progress is written after EVERY e-mail, and only from the place this call read (the last subscriber done): when
 * that write changes no row, another call is running the same send and this one stops. Each row is read again just before its
 * e-mail, so one who left a moment ago gets nothing. A batch never goes beyond the number fixed at the start.
 */
export async function sendIssueBatch({ supabase, resend, issue, skipFirst = false, now = new Date(), pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms)) }: { supabase: Db; resend: IssueMailer; issue: IssueRow; skipFirst?: boolean; now?: Date; pause?: (ms: number) => Promise<void> }): Promise<BatchResult> {
  if (issue.state !== 'sending') return { kind: 'not-sending' }
  let sent = issue.sent, failed = issue.failed, cursor = issue.cursor, asked = 0
  /** Writes the progress from the place this call stands at; false when another call has moved it. */
  const keep = async (next: { sent: number; failed: number; cursor: string | null }, end: boolean): Promise<boolean | 'error'> => {
    const write = supabase.from('newsletter_sends').update({ ...next, ...(end ? { state: 'sent', finished_at: now.toISOString() } : {}) }).eq('id', issue.id).eq('state', 'sending')
    const { data, error } = await (cursor === null ? write.is('cursor', null) : write.eq('cursor', cursor)).select('id')
    if (error) {
      console.error('admin newsletter progress not recorded', errorCode(error))
      reportServerError('admin newsletter progress not recorded', error, { area: 'admin' })
      return 'error'
    }
    if ((data as unknown[] | null)?.length !== 1) return false
    sent = next.sent; failed = next.failed; cursor = next.cursor
    return true
  }
  const room = issue.total - sent - failed
  // A send that is taken up again more than a day after its start is held against the day anew.
  if (room > 0 && issue.started_at && now.getTime() - Date.parse(issue.started_at) > DAY_MS) {
    const load = await dayLoad(supabase, now)
    if (load === null) return { kind: 'server-error' }
    if (room + load > ISSUE_DAY_ALLOWANCE) return { kind: 'stopped', why: 'day', sent, failed }
  }
  const most = Math.min(ISSUE_BATCH, Math.max(room, 0))
  let rows: { id: string; email: string }[] = []
  if (most > 0) {
    let query = supabase.from('email_subscribers').select('id, email').eq('platform', issue.platform).eq('status', 'subscribed').not('last_confirmation_sent_at', 'is', null).order('id', { ascending: true }).limit(most)
    if (cursor) query = query.gt('id', cursor)
    const { data, error } = await query
    if (error) {
      console.error('admin newsletter list not read', errorCode(error))
      reportServerError('admin newsletter list not read', error, { area: 'admin' })
      return { kind: 'server-error' }
    }
    rows = (data ?? []) as { id: string; email: string }[]
  }
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (i === 0 && skipFirst) {
      const kept = await keep({ sent, failed: failed + 1, cursor: row.id }, false)
      if (kept !== true) return kept === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
      continue
    }
    // Read again just before the e-mail: one who unsubscribed since the list was read is passed by, and is not counted.
    const { data: fresh, error: freshError } = await supabase.from('email_subscribers').select('status').eq('id', row.id).maybeSingle()
    if (freshError) {
      console.error('admin newsletter row not read again', errorCode(freshError))
      reportServerError('admin newsletter row not read again', freshError, { area: 'admin' })
      return { kind: 'server-error' }
    }
    if ((fresh as { status?: string } | null)?.status !== 'subscribed') {
      const kept = await keep({ sent, failed, cursor: row.id }, false)
      if (kept !== true) return kept === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
      continue
    }
    if (asked > 0) await pause(ISSUE_PAUSE_MS)
    asked++
    // No e-mail of an issue leaves without its unsubscribe link: if the link cannot be made, the batch stops here.
    let link: string, headers: Record<string, string>
    try {
      link = await unsubscribeUrl(row.id, issue.platform); headers = await listUnsubscribeHeaders(row.id, issue.platform)
    } catch (error) {
      console.error('admin newsletter link not made', errorCode(error))
      reportServerError('admin newsletter link not made', error, { area: 'admin' })
      return { kind: 'stopped', why: 'link', sent, failed }
    }
    if (!(await sendOne(resend, issue, row.email, link, headers, issueKey(issue.id, row.email), 'newsletter issue'))) return { kind: 'stopped', why: 'refused', sent, failed }
    const kept = await keep({ sent: sent + 1, failed, cursor: row.id }, false)
    if (kept !== true) return kept === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
  }
  // The end: the list is at its end, or the number fixed at the start is reached (who confirmed since is for the next issue).
  if (rows.length < most || issue.total - sent - failed <= 0) {
    const kept = await keep({ sent, failed, cursor }, true)
    if (kept !== true) return kept === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
    return { kind: 'done', sent, failed }
  }
  return { kind: 'more', sent, failed }
}

// ── The steps before a send: the draft, the test, the start ───────────────────────────────────────────────────────────────────

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const isIssueId = (value: unknown): value is string => typeof value === 'string' && ID.test(value)

/** One issue by its id; null when there is none; 'error' when it cannot be read. */
export async function readIssue(supabase: Db, id: string): Promise<IssueRow | null | 'error'> {
  const { data, error } = await supabase.from('newsletter_sends').select(ISSUE_COLUMNS).eq('id', id).maybeSingle()
  if (error) {
    console.error('admin newsletter issue not read', errorCode(error))
    reportServerError('admin newsletter issue not read', error, { area: 'admin' })
    return 'error'
  }
  return (data as unknown as IssueRow | null) ?? null
}

export type DraftResult = { kind: 'saved'; id: string } | { kind: 'bad-words' } | { kind: 'not-a-draft' } | { kind: 'server-error' }

/**
 * Keeps the words of an issue. A new one when `id` is empty; else the words of that issue are changed, which is possible only
 * until its sending has begun. Changed words are a draft again: a test of other words does not count.
 */
export async function saveIssueDraft({ supabase, id, platform, subject, text }: { supabase: Db; id: string | null; platform: unknown; subject: unknown; text: unknown }): Promise<DraftResult> {
  const cleanSubject = issueSubject(subject), cleanText = issueText(text)
  if ((platform !== 'ab' && platform !== 'et') || !cleanSubject || !cleanText) return { kind: 'bad-words' }
  const words = { platform, subject: cleanSubject, body: cleanText, body_hash: issueHash(platform, cleanSubject, cleanText), state: 'draft', tested_at: null }
  const { data, error } = id
    ? await supabase.from('newsletter_sends').update(words).eq('id', id).in('state', ['draft', 'tested']).select('id')
    : await supabase.from('newsletter_sends').insert(words).select('id')
  if (error) {
    console.error('admin newsletter draft not kept', errorCode(error))
    reportServerError('admin newsletter draft not kept', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
  const row = (data as { id: string }[] | null)?.[0]
  return row ? { kind: 'saved', id: row.id } : { kind: 'not-a-draft' }
}

export type TestResult = { kind: 'tested' } | { kind: 'not-a-draft' } | { kind: 'send-failed' } | { kind: 'changed' } | { kind: 'not-noted' }

/** Sends the issue as it is kept to the team's own address and notes that these words were tested. */
export async function testIssue({ supabase, resend, id, to, now = new Date() }: { supabase: Db; resend: IssueMailer; id: string; to: string; now?: Date }): Promise<TestResult> {
  const issue = await readIssue(supabase, id)
  if (issue === 'error') return { kind: 'send-failed' }
  if (!issue || (issue.state !== 'draft' && issue.state !== 'tested')) return { kind: 'not-a-draft' }
  if (!(await sendIssueTest(resend, issue, to))) return { kind: 'send-failed' }
  // Only the words that were tested: if they were changed meanwhile, the fingerprint no longer fits and nothing is noted.
  const { data, error } = await supabase.from('newsletter_sends').update({ state: 'tested', tested_at: now.toISOString() }).eq('id', id).eq('body_hash', issue.body_hash).in('state', ['draft', 'tested']).select('id')
  if (error) {
    console.error('admin newsletter test not noted', errorCode(error))
    reportServerError('admin newsletter test not noted', error, { area: 'admin' })
    return { kind: 'not-noted' }
  }
  // The test went out; no row took the note: the words were changed while it was on its way.
  return (data as unknown[] | null)?.length === 1 ? { kind: 'tested' } : { kind: 'changed' }
}

/**
 * What the day before `now` already holds, on both sites (the mail service's plan is one): for an issue that is being sent, the
 * whole number it set out with (what it still owes counts too); for one that is sent, what went out. Null: not read.
 */
export async function dayLoad(supabase: Db, now: Date): Promise<number | null> {
  const { data, error } = await supabase.from('newsletter_sends').select('state, total, sent').gte('started_at', new Date(now.getTime() - DAY_MS).toISOString())
  if (error) return null
  return ((data ?? []) as { state: string; total: number; sent: number }[]).reduce((sum, row) => sum + (row.state === 'sending' ? Math.max(row.total, row.sent) : row.sent), 0)
}

export type StartResult =
  | { kind: 'started'; total: number }
  | { kind: 'not-tested' }
  | { kind: 'nobody' }
  | { kind: 'over-allowance'; total: number; sentToday: number }
  | { kind: 'another-running' }
  | { kind: 'server-error' }

/** Begins the sending of an issue whose words were tested. It counts the confirmed subscribers now and holds the day's allowance. */
export async function startIssue({ supabase, id, now = new Date() }: { supabase: Db; id: string; now?: Date }): Promise<StartResult> {
  const issue = await readIssue(supabase, id)
  if (issue === 'error') return { kind: 'server-error' }
  if (!issue || issue.state !== 'tested' || issue.body_hash !== issueHash(issue.platform, issue.subject, issue.body)) return { kind: 'not-tested' }
  const [total, sentToday] = await Promise.all([countConfirmed(supabase, issue.platform), dayLoad(supabase, now)])
  if (total === null || sentToday === null) return { kind: 'server-error' }
  if (total === 0) return { kind: 'nobody' }
  if (!withinAllowance(total, sentToday)) return { kind: 'over-allowance', total, sentToday }
  const { data, error } = await supabase.from('newsletter_sends').update({ state: 'sending', total, started_at: now.toISOString() }).eq('id', id).eq('state', 'tested').eq('body_hash', issue.body_hash).select('id')
  if (error) {
    // The index lets one issue be sent to a site at a time.
    if (errorCode(error) === '23505') return { kind: 'another-running' }
    console.error('admin newsletter start not kept', errorCode(error))
    reportServerError('admin newsletter start not kept', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
  return (data as unknown[] | null)?.length === 1 ? { kind: 'started', total } : { kind: 'not-tested' }
}

export type StopResult = { kind: 'stopped'; sent: number; total: number } | { kind: 'not-sending' } | { kind: 'server-error' }

/** nl3: ends a send that has begun, at the team's wish. It stands as sent with the numbers it reached; no further e-mail goes out. */
export async function stopIssue({ supabase, id, now = new Date() }: { supabase: Db; id: string; now?: Date }): Promise<StopResult> {
  const { data, error } = await supabase.from('newsletter_sends').update({ state: 'sent', finished_at: now.toISOString() }).eq('id', id).eq('state', 'sending').select('sent, total')
  if (error) {
    console.error('admin newsletter stop not kept', errorCode(error))
    reportServerError('admin newsletter stop not kept', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
  const row = (data as { sent: number; total: number }[] | null)?.[0]
  return row ? { kind: 'stopped', sent: row.sent, total: row.total } : { kind: 'not-sending' }
}
