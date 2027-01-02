// W2-1 (D354): sending one issue of the newsletter to the confirmed subscribers of ONE site. Server only.
//
// - Who is written to: the CONFIRMED subscribers of the issue's site: rows of email_subscribers with status 'subscribed' and
//   either the time of their confirmation e-mail on record or a subscription from before the owner's statement of 31 Dec
//   2026 (CONFIRMED_RULE, D1308). Read afresh for every batch, and each row again just before its e-mail, so an address
//   that unsubscribed a minute ago gets nothing. Never an outside list.
// - How many at once: at most ISSUE_DAY_ALLOWANCE in any 24 hours, on both sites together (the mail service's free plan);
//   a larger issue goes out over several days, taken up again by the team (NL6, hoursLoad).
// - Every e-mail carries its own unsubscribe link and the one-click List-Unsubscribe headers (lib/newsletter-tokens.ts).
// - Sent once: each e-mail goes out under a key made of the issue's id and the subscriber's address, so the mail service sends it
//   once however often a batch is asked for; the issue's row keeps the last subscriber done (`cursor`) and the counts.
//   No list of recipients is kept.
// - MK1: an issue may cover some topics only; then it goes to the readers who want one of them or never chose
//   (lib/newsletter-topics.ts). The count, the list and the look just before each e-mail use that one rule.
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
import { TOPICS, keptTopics, readTopics, readersRule, wants, type Topic } from './newsletter-topics'
import { choicesUrl, listUnsubscribeHeaders, unsubscribeUrl, type NewsletterPlatform } from './newsletter-tokens'
import type { getServerSupabase } from './supabase-server'

type Db = ReturnType<typeof getServerSupabase>

export { ISSUE_DAY_ALLOWANCE, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, issueParts }

/** How many e-mails one call sends. One call must end well inside the route's time. */
export const ISSUE_BATCH = 25
/** The pause between two e-mails of a batch: the mail service takes about two requests a second. */
export const ISSUE_PAUSE_MS = 550

/** NL8: the pauses before an e-mail is tried again that the mail service would not take because too many requests came in one second. */
export const BUSY_PAUSES_MS = [1_000, 2_000] as const

/** What the admin is told. Each sentence says what happened and what to do next; none promises a result. */
export const ISSUE_WORDS = {
  badRequest: 'That request could not be read. Reload the page and try again.',
  badTime: 'Set a time at least five minutes from now and at most 60 days ahead.',
  badWords: `An issue needs a site, a subject of at most ${ISSUE_SUBJECT_MOST} signs and a text of at most ${ISSUE_TEXT_MOST.toLocaleString('en-GB')} signs.`,
  noTopic: 'Tick at least one thing that this issue covers.',
  countFailed: 'How many readers want this could not be read just now. Try again in a minute.',
  notADraft: 'This issue can no longer be changed or tested: its sending has begun, or it is gone. Reload the page.',
  serverError: 'Something went wrong on our side and this step was not done. Try again in a minute.',
  testNotSent: 'The mail service did not confirm the test e-mail, so it counts as not sent. Nothing else was sent. Try again in a minute.',
  testNotNoted: 'The test e-mail went out, but that could not be noted. Send the test again in a minute.',
  testChanged: 'The words were changed while the test was on its way. Send a test of the words as they are now.',
  notTested: 'Send a test of exactly these words first. Words changed after a test need a new test.',
  wordsMoved: 'Not sent. The words on record are no longer the ones on this screen: they were changed in another window. Load the page again, read them, and test them.',
  nobody: 'No confirmed subscriber of this site gets this issue, so there is nobody to write to.',
  anotherRunning: 'Another issue is being sent to this site. Let it finish, or stop it, first.',
  notSending: 'This issue is not being sent. Reload the page to see where it stands.',
  batchUnsure: 'Something went wrong on our side during this step. Reload the page to see how far the send has come, then press "Go on".',
  noJobs: 'No job was published on this site in the last seven days, so nothing was added.',
  jobsUnwritable: 'There are new jobs this week, but none of the newest could be written into the text (a title or an address is missing), so nothing was added.',
  jobsNotRead: 'The jobs could not be read just now, so nothing was added. Try again in a minute.',
  // NL5: preparing an issue. Each sentence says that nothing was put into the form, and what to do.
  draftEmpty: 'There is no answer to read. Paste the whole answer, beginning with its line "Subject: …".',
  draftNoSubject: 'The answer does not begin with a line "Subject: …" of at most 150 signs, so nothing was put into the form. Ask for the answer again in that form, or write the subject yourself.',
  draftNoText: 'The answer holds a subject and no text, so nothing was put into the form.',
  draftTooLong: 'The answer is longer than an issue may be, so nothing was put into the form. Ask for a shorter one.',
  draftMadeWith: 'The answer says how it was written, which an issue never does, so nothing was put into the form. Ask for it again, or take that sentence out and paste it again.',
  aiNoKey: 'The paid AI service is not set up on this site, so no draft was made. The prompt to copy works without it.',
  aiCut: 'The AI service stopped before the end of its answer, so nothing was put into the form. Try again, or use the prompt to copy.',
  aiFailed: 'The AI service gave no usable answer just now, so nothing was put into the form. Try again in a minute, or use the prompt to copy.',
  noRoom: (back: string | null) =>
    `Not sent now. We send at most ${ISSUE_DAY_ALLOWANCE} newsletter e-mails in any 24 hours (the mail service's free plan lets about 100 through for both sites, and their own e-mails need room), and that many have gone. ${back ? `Room begins to return about ${londonTime(back)}.` : 'Try again in an hour.'} Nothing was sent.`,
} as const

/** A moment as the team reads it: the day and the time in London. */
export function londonTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + ' (London)'
}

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
  /** NL4: when the team stopped the send; empty when it ran to its end. */
  stopped_at?: string | null
  /** NL6: the subscriber whose e-mail is on its way (set just before it is sent, cleared when the place moves on), and since when. */
  pending_id?: string | null
  pending_at?: string | null
  /** MK1: what the issue covers; empty: everything, so every reader gets it. */
  topics?: string[] | null
  /** MK2: when the team wants this tested issue to begin by itself; empty: when somebody presses. */
  begin_at?: string | null
  /** MK2: when this send last moved on. */
  moved_at?: string | null
}
export const ISSUE_COLUMNS = 'id, platform, subject, body, body_hash, state, total, sent, failed, cursor, created_at, tested_at, started_at, finished_at, stopped_at, pending_id, pending_at, topics, begin_at, moved_at'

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

/** What ties a test to the exact words that were tested: the site, the subject and the text; MK1: and what the issue covers, when that is not everything. */
export function issueHash(platform: NewsletterPlatform, subject: string, text: string, topics: Topic[] | null = null): string {
  return createHash('sha256').update(platform + '\n' + (topics ? topics.join(',') + '\n' : '') + subject + '\n' + text).digest('hex').slice(0, 32)
}

/** MK1: the choices page without a link of anybody's own (the test e-mail). */
const choicesPage = (brand: ContactBrand): string => 'https://' + brand.domain + '/newsletter/choices'

export function issueHtml(brand: ContactBrand, subject: string, text: string, unsubscribe: string, choices = choicesPage(brand)): string {
  const body = issueParts(text).map(part => part.kind === 'button'
    ? '<p style="margin:0 0 24px;"><a href="' + escapeHtml(part.value) + '" style="display:inline-block;background:#C9982A;color:#0a0f2e;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;text-decoration:none;">Open the page</a></p>'
    : '<p style="color:#475569;font-size:15px;line-height:1.7;margin:0 0 20px;">' + escapeHtml(part.value).replace(/\n/g, '<br>') + '</p>').join('')
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;"><div style="max-width:560px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;"><div style="background:' + brand.color + ';padding:32px 40px;"><p style="color:' + goldOn(brand.color) + ';font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">' + brand.name + '</p><h1 style="color:#fff;font-size:24px;margin:0;line-height:1.3;">' + escapeHtml(subject) + '</h1></div><div style="padding:32px 40px;">' + body + '</div><div style="background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;"><p style="color:#64748b;font-size:12px;margin:0;">You get this e-mail because you subscribed at <a href="https://' + brand.domain + '" style="color:#64748b;">' + brand.domain + '</a>. <a href="' + escapeHtml(choices) + '" style="color:#64748b;">Choose what we send you</a> or <a href="' + escapeHtml(unsubscribe) + '" style="color:#64748b;">unsubscribe</a>.</p></div></div></body></html>'
}

// NL6: the e-mail's last line says 'because you subscribed', which is true of every reader: some confirmed by a button, some by
// a link, some at a time when the confirmation's time was not kept (no row of the list is dated before 16 June 2026, when the
// confirming step came: read on the live list on 31 Dec 2026).
/** The same issue for a mail program that shows no HTML. */
export function issuePlain(brand: ContactBrand, text: string, unsubscribe: string, choices = choicesPage(brand)): string {
  return text + '\n\n--\nYou get this e-mail because you subscribed at ' + brand.domain + '.\nChoose what we send you: ' + choices + '\nUnsubscribe: ' + unsubscribe + '\n'
}

/** PD1: clear noes that name a fault of ours in every e-mail alike (the sender, the form of the request): never one reader's. */
const OURS = ['invalid_from_address', 'missing_required_field', 'invalid_parameter', 'invalid_idempotency_key', 'not_found', 'method_not_allowed', 'security_error', 'invalid_access', 'invalid_region']

/** One e-mail of the issue, to one address. `key` is given for a subscriber and left out for the test. */
async function sendOne(resend: IssueMailer, issue: Pick<IssueRow, 'platform' | 'subject' | 'body'>, to: string, links: { unsubscribe: string; choices?: string }, headers: Record<string, string> | undefined, key: string | undefined, label: string): Promise<'sent' | 'refused' | 'quota' | 'month' | 'busy' | 'key' | 'unknown'> {
  const brand = newsletterBrand(issue.platform)
  try {
    const result = await resend.emails.send({
      from: brand.name + ' <' + NEWSLETTER_SENDER + '>',
      to,
      subject: issue.subject,
      html: issueHtml(brand, issue.subject, issue.body, links.unsubscribe, links.choices),
      text: issuePlain(brand, issue.body, links.unsubscribe, links.choices),
      ...(headers ? { headers } : {}),
    }, key ? { idempotencyKey: key } : undefined)
    if (checkEmailSend(result, label)) return 'sent'
    // NL6: the mail service's own quota of the day or the month is used up (its free plan counts EVERY e-mail of both sites,
    // not the newsletter alone). That says nothing about this address: the send waits, and no step over is offered.
    const fault = (result as { error?: { name?: unknown; statusCode?: unknown } | null } | null)?.error, name = fault?.name
    if (name === 'daily_quota_exceeded') return 'quota'
    if (name === 'monthly_quota_exceeded') return 'month'
    // The service holds this e-mail's key with another message (another row of the same address, written in other letter
    // cases; or the e-mail's form changed since the first try): an e-mail under this key WENT in the last 24 hours. It is not
    // sent again, and it is counted as gone.
    if (key && name === 'invalid_idempotent_request') return 'sent'
    // NL7: only a clear NO is a refusal: an answer of the service itself with a status from 400 to 499. The mail library does
    // not throw when the line breaks or the service fails: it RETURNS an error named application_error (with the status of a
    // 5xx page, or none at all). Then, and when the same e-mail is still being handled (concurrent_idempotent_requests), nobody
    // knows whether the e-mail went.
    const status = fault?.statusCode
    // NL8: two clear noes say nothing about this address: too many requests in one second (429; both sites' other e-mails
    // count too), and a key or a sender of ours that the service does not accept (401, 403).
    if (status === 429 && name !== 'application_error') return 'busy'
    if ((status === 401 || status === 403) && name !== 'application_error') return 'key'
    if (typeof status === 'number' && status >= 400 && status < 500 && OURS.includes(String(name))) return 'key'
    return typeof status === 'number' && status >= 400 && status < 500 && name !== 'application_error' && name !== 'concurrent_idempotent_requests' ? 'refused' : 'unknown'
  } catch (error) {
    console.error('admin newsletter send threw', errorCode(error))
    reportServerError('admin newsletter send threw', error, { area: 'admin' })
    return 'unknown'   // the line broke: the service may or may not have taken the e-mail
  }
}

/** The test: this exact issue to the team's own address. Its unsubscribe link is the site's page, so pressing it changes nothing. */
export async function sendIssueTest(resend: IssueMailer, issue: Pick<IssueRow, 'platform' | 'subject' | 'body'>, to: string): Promise<boolean> {
  const brand = newsletterBrand(issue.platform)
  return (await sendOne(resend, { ...issue, subject: '[TEST] ' + issue.subject }, to, { unsubscribe: 'https://' + brand.domain + '/unsubscribe' }, undefined, undefined, 'newsletter issue test')) === 'sent'
}

/**
 * NL5 (D1308, the owner on 31 Dec 2026, 10:00 UTC: "they confirmed before that time was being stored"). The list's rows that say
 * subscribed with no time of a confirmation e-mail, and that subscribed BEFORE this moment, are confirmed subscribers on the
 * owner's statement: he gathered the list and answers for it. A row with no such time and a LATER day is not covered by it.
 * Nothing is written into those rows; this moment and the decision's record are the basis.
 */
export const OWNER_STATEMENT_AT = '2026-12-31T10:00:00Z'
/** Who gets an issue, as one condition of the data service: the confirmation e-mail's time is on record, or the row is covered
 * by the owner's statement. Used by the count and by the send alike, so they can never differ. */
export const CONFIRMED_RULE = `last_confirmation_sent_at.not.is.null,subscribed_at.lt.${OWNER_STATEMENT_AT}`

/** How many confirmed subscribers the site has now; null when it cannot be read. MK1: with topics, those who want one of them or never chose. */
export async function countConfirmed(supabase: Db, platform: NewsletterPlatform, topics: Topic[] | null = null): Promise<number | null> {
  // nl3: a recorded confirmation counts. The double opt-in writes last_confirmation_sent_at and a confirmation keeps it; the
  // status column's own default is 'subscribed', so a row inserted without a status is 'subscribed' with no proof that its
  // owner ever confirmed, and is never written to. NL5: the rows that stood before the owner's statement are covered by it.
  const all = supabase.from('email_subscribers').select('id', { count: 'exact', head: true }).eq('platform', platform).eq('status', 'subscribed').or(CONFIRMED_RULE)
  const rule = readersRule(topics)
  const { count, error } = await (rule === null ? all : all.or(rule))
  return error || typeof count !== 'number' ? null : count
}

/** NL5: how many of the confirmed subscribers are so on the owner's statement (no time of a confirmation e-mail, subscribed
 * before the statement). Null: not read. */
export async function countOnStatement(supabase: Db, platform: NewsletterPlatform): Promise<number | null> {
  const { count, error } = await supabase.from('email_subscribers').select('id', { count: 'exact', head: true }).eq('platform', platform).eq('status', 'subscribed').is('last_confirmation_sent_at', null).lt('subscribed_at', OWNER_STATEMENT_AT)
  return error || typeof count !== 'number' ? null : count
}

/** NL4: how many of the confirmed subscribers pressed the button of the confirmation page (their press has a time of its own).
 * The others confirmed by the link of the confirmation e-mail, before the button kept its time. Null: not read. */
export async function countPressed(supabase: Db, platform: NewsletterPlatform): Promise<number | null> {
  const { count, error } = await supabase.from('email_subscribers').select('id', { count: 'exact', head: true }).eq('platform', platform).eq('status', 'subscribed').not('last_confirmation_sent_at', 'is', null).not('confirmed_at', 'is', null)
  return error || typeof count !== 'number' ? null : count
}

/** How many rows of the site say 'subscribed' with no recorded confirmation and are not covered by the owner's statement (they
 * subscribed after it): they are left out of every issue until their owner presses the button. Null: not read. */
export async function countUnproven(supabase: Db, platform: NewsletterPlatform): Promise<number | null> {
  const { count, error } = await supabase.from('email_subscribers').select('id', { count: 'exact', head: true }).eq('platform', platform).eq('status', 'subscribed').is('last_confirmation_sent_at', null).gte('subscribed_at', OWNER_STATEMENT_AT)
  return error || typeof count !== 'number' ? null : count
}

/** The key under which the mail service sends one e-mail of an issue once: made of the address, so that two rows of one address
 * (written in other letter cases) are one e-mail. */
export function issueKey(issueId: string, email: string): string {
  return 'newsletter/' + issueId + '/' + createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)
}

/** NL6: how many newsletter e-mails may still go now, with `load` gone in the last 24 hours. Never below nothing. */
export function roomNow(load: number): number {
  return Math.max(ISSUE_DAY_ALLOWANCE - load, 0)
}

export type BatchResult =
  | { kind: 'more'; sent: number; failed: number }
  | { kind: 'done'; sent: number; failed: number }
  /** `who`: for `refused` and `unsure`, the subscriber's row it was about, so that a step over can name it.
   * why: `refused` the mail service did not take this address; `link` its unsubscribe link could not be made; `elsewhere`
   * another call is running this send; `day` the 24 hours' room by our own rule is used up;
   * `month` the mail service's quota of the month is used up; `unsure` an e-mail was on its way more than PENDING_SAFE_MS ago
   * and its place was never written: it may or may not have gone, and the team decides (send again, or step over). Only
   * `refused`, `unsure` and `unclear` are about one address. NL7: `quota` the mail service's own count of the DAY is used up (told apart from
   * our rule of 80); `unclear` the service gave no clear answer for an e-mail (a broken line, a fault on its side): it may or may
   * not have gone, its mark stays, and going on within PENDING_SAFE_MS is safe. NL8: `busy` the service had too many requests
   * in one second, also after two more tries; `key` it does not accept our key, our sender or the e-mail as we made it: neither is about the address. */
  | { kind: 'stopped'; why: 'refused' | 'link' | 'elsewhere' | 'day' | 'quota' | 'month' | 'unsure' | 'unclear' | 'busy' | 'key'; sent: number; failed: number; who?: string; /** for `day`: when room returns, as far as we know */ back?: string | null }
  | { kind: 'not-sending' }
  | { kind: 'server-error' }

const HOUR_MS = 60 * 60 * 1000
/** NL6: the mail service keeps an e-mail's key for 24 hours (its documentation, read 31 Dec 2026): within that time the same
 * key is never sent twice. An e-mail that was on its way longer ago than this (well inside the 24 hours) is no longer safe to try again unasked. */
export const PENDING_SAFE_MS = 20 * HOUR_MS
/** NL8: past this age the service holds the key no longer for certain (an hour beyond its 24). */
export const KEY_ENDED_MS = 25 * HOUR_MS

/**
 * The next batch of an issue that is being sent. `skipFirst`: the first address of this batch was refused before and is
 * stepped over (counted as failed), so that one bad address cannot hold the whole issue. `skipAt`: how many were done
 * (sent and stepped over) as the screen saw it when it asked for the step over. NL8: `skipWho`: the row that was refused; when
 * that one has left the list since, nobody is stepped over in its place.
 *
 * nl3: the progress is written after EVERY e-mail, and only from the place this call read (the last subscriber done): when
 * that write changes no row, another call is running the same send and this one stops. Each row is read again just before its
 * e-mail, so one who left a moment ago gets nothing. A batch never goes beyond the number fixed at the start.
 */
export async function sendIssueBatch({ supabase, resend, issue, skipFirst = false, skipAt, skipWho, again = false, now, clock = () => now ?? new Date(), pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms)) }: { supabase: Db; resend: IssueMailer; issue: IssueRow; skipFirst?: boolean; skipAt?: number; skipWho?: string; /** the team chose to send again to the address that was on its way long ago */ again?: boolean; now?: Date; /** the time, read afresh for every e-mail */ clock?: () => Date; pause?: (ms: number) => Promise<void> }): Promise<BatchResult> {
  if (issue.state !== 'sending') return { kind: 'not-sending' }
  // NL4: a step over names the place it was asked at. If the send has moved on since, nobody is stepped over.
  if (skipFirst && skipAt !== undefined && skipAt !== issue.sent + issue.failed) return { kind: 'stopped', why: 'elsewhere', sent: issue.sent, failed: issue.failed }
  let sent = issue.sent, failed = issue.failed, cursor = issue.cursor, asked = 0
  const covers = keptTopics(issue.topics)
  /** The mark of an e-mail on its way, as this call knows it. */
  let pending = issue.pending_id ? { id: issue.pending_id, at: issue.pending_at ?? null } : null
  /** Writes the progress from the place this call stands at; false when another call has moved it. PD1: or has marked somebody
   * meanwhile (its e-mail is on its way): the place moves only from the mark that this call knows of, or from none. FR1: a
   * window that gave up on the same subscriber may have taken the mark off while this call's e-mail went; the place is still this one's. */
  const keep = async (next: { sent: number; failed: number; cursor: string | null }, end: boolean): Promise<boolean | 'error'> => {
    const write = (mark: string | null) => {
      const row = supabase.from('newsletter_sends').update({ ...next, ...(covers !== null && next.sent + next.failed > issue.total ? { total: next.sent + next.failed } : {}), pending_id: null, pending_at: null, moved_at: clock().toISOString(), ...(end ? { state: 'sent', finished_at: clock().toISOString() } : {}) }).eq('id', issue.id).eq('state', 'sending')
      const placed = cursor === null ? row.is('cursor', null) : row.eq('cursor', cursor)
      return (mark === null ? placed.is('pending_id', null) : placed.eq('pending_id', mark)).select('id')
    }
    // Two writes and never one `or`: the data service refuses an update whose `or` names a column that is not selected (42703).
    let { data, error } = await write(pending?.id ?? null)
    if (!error && pending !== null && (data as unknown[] | null)?.length === 0) ({ data, error } = await write(null))
    if (error) {
      console.error('admin newsletter progress not recorded', errorCode(error))
      reportServerError('admin newsletter progress not recorded', error, { area: 'admin' })
      return 'error'
    }
    if ((data as unknown[] | null)?.length !== 1) return false
    sent = next.sent; failed = next.failed; cursor = next.cursor; pending = null
    return true
  }
  // NL6 (the reading's (c)1): an e-mail was on its way and its place was never written. Within PENDING_SAFE_MS the mail service
  // still holds its key, so going on sends nothing twice. After that nobody knows: the team decides, with `again` or a step over.
  if (pending && !again && !skipFirst && !(clock().getTime() - Date.parse(pending.at ?? '') < PENDING_SAFE_MS)   /* a mark with no time is old */) return { kind: 'stopped', why: 'unsure', sent, failed, who: pending.id }
  /** Notes whom the next e-mail goes to, before it goes; the time of a mark that already names this subscriber is kept (but see `renewed`).
   * NL8: only from the mark this call knows of. Another window that marked somebody meanwhile has an e-mail on its way: then this
   * write changes no row and this call stops, so it can never take that other mark off. */
  /** NL7: whether the mark of the e-mail in hand was FOUND (an earlier try of the same e-mail may have gone) or set by this call. */
  let found = false
  const mark = async (id: string, at: Date): Promise<boolean | 'error'> => {
    found = pending?.id === id
    // NL8: the team chose to send again, and the first try's key has ended at the service: this e-mail is a new one, with 24 hours of its own.
    const renewed = again && pending?.at != null && at.getTime() - Date.parse(pending.at) >= KEY_ENDED_MS
    const since = pending?.id === id && pending.at && !renewed ? pending.at : at.toISOString()
    const write = supabase.from('newsletter_sends').update({ pending_id: id, pending_at: since }).eq('id', issue.id).eq('state', 'sending')
    const placed = cursor === null ? write.is('cursor', null) : write.eq('cursor', cursor)
    const { data, error } = await (pending === null ? placed.is('pending_id', null) : placed.eq('pending_id', pending.id)).select('id')
    if (error) {
      console.error('admin newsletter mark not written', errorCode(error))
      reportServerError('admin newsletter mark not written', error, { area: 'admin' })
      return 'error'
    }
    if ((data as unknown[] | null)?.length !== 1) return false
    pending = { id, at: since }
    return true
  }
  /** Takes the mark off again when the service refused the e-mail. Not written: reported, and the mark stays (the safe side: a question later). */
  const unmark = async (id: string): Promise<void> => {
    const { error } = await supabase.from('newsletter_sends').update({ pending_id: null, pending_at: null }).eq('id', issue.id).eq('pending_id', id).select('id')
    if (error) {
      console.error('admin newsletter mark not cleared', errorCode(error))
      reportServerError('admin newsletter mark not cleared', error, { area: 'admin' })
    } else pending = null
  }
  // MK1: readers may change what they want while an issue on some topics is going out over several days. Its end is then the end of
  // the list as it stood when the issue began (the rule of `started_at` below), not a number: otherwise one who begins to want it
  // would take the place of the last reader, who would get nothing. The number on record grows with them.
  const open = covers !== null
  const left = open ? ISSUE_BATCH : issue.total - sent - failed
  // NL6: every batch is held against what truly went in the last 24 hours, on both sites. An issue larger than the room goes
  // out over several days: this batch sends what fits now and stops with `day`; the team presses "Go on" when room is back.
  let room = 0
  if (left > 0) {
    const load = await hoursLoad(supabase, clock())
    if (load === null) return { kind: 'server-error' }
    room = roomNow(load.load)   // no room: nothing is read or sent below, and the send waits (the stop after the loop says when room returns)
  }
  const most = Math.min(ISSUE_BATCH, Math.max(left, 0), room)
  let rows: { id: string; email: string }[] = [], behind = false
  if (most > 0) {
    let query = supabase.from('email_subscribers').select('id, email').eq('platform', issue.platform).eq('status', 'subscribed').or(CONFIRMED_RULE).order('id', { ascending: true }).limit(most + 1)
    if (cursor) query = query.gt('id', cursor)
    // NL6 (the reading's (c)3): an issue goes to those who stood on the list when it BEGAN. One who joins on a later day of a
    // long send is not in it (the next issue is theirs); otherwise the newcomer would take a place of the fixed number and the
    // last subscriber of the list would get nothing. (Who presses the confirm button joins at the press, but for a row that the
    // owner's statement covers: it stood on the list already and keeps its day.)
    if (issue.started_at) query = query.or(audienceRule(issue.started_at))
    const rule = readersRule(covers)
    if (rule !== null) query = query.or(rule)
    const { data, error } = await query
    if (error) {
      console.error('admin newsletter list not read', errorCode(error))
      reportServerError('admin newsletter list not read', error, { area: 'admin' })
      return { kind: 'server-error' }
    }
    // MK2: one more than this batch may take is asked for, only to know whether anybody stands behind it: a list that ends with
    // the day's last place is at its end, and does not wait a day for nobody.
    const found = (data ?? []) as { id: string; email: string }[]
    rows = found.slice(0, most); behind = found.length > most
  }
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    // NL7: a step over is for the subscriber the team was asked about. If a mark names somebody else (the marked one has left
    // the list since), nobody is stepped over: this row never had its e-mail, and it is sent as any other.
    // NL8: the same for a refused one, which no mark names: the screen names it.
    if (i === 0 && skipFirst && !(pending && pending.id !== row.id) && !(skipWho !== undefined && skipWho !== row.id)) {
      const kept = await keep({ sent, failed: failed + 1, cursor: row.id }, false)
      if (kept !== true) return kept === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
      continue
    }
    // Read again just before the e-mail: one who unsubscribed since the list was read is passed by, and is not counted.
    const { data: fresh, error: freshError } = await supabase.from('email_subscribers').select('status, topics').eq('id', row.id).maybeSingle()
    if (freshError) {
      console.error('admin newsletter row not read again', errorCode(freshError))
      reportServerError('admin newsletter row not read again', freshError, { area: 'admin' })
      return { kind: 'server-error' }
    }
    // MK1: the same for one who chose other topics since.
    const reader = fresh as { status?: string; topics?: unknown } | null
    if (reader?.status !== 'subscribed' || !wants(keptTopics(reader.topics), covers)) {
      const kept = await keep({ sent, failed, cursor: row.id }, false)
      if (kept !== true) return kept === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
      continue
    }
    if (asked > 0) await pause(ISSUE_PAUSE_MS)
    asked++
    // NL6 (the reading's (b)1 and (b)3): the time is read afresh for every e-mail, and so is the room: another send (the other
    // site's, another window's) may have used it since this batch began. Two sends at once can so pass the allowance by the
    // e-mails in flight at that moment (one each), no more.
    const at = clock()
    if (asked > 1) {
      const load = await hoursLoad(supabase, at)
      if (load === null) return { kind: 'server-error' }
      if (roomNow(load.load) <= 0) return { kind: 'stopped', why: 'day', sent, failed, back: load.back }
    }
    // No e-mail of an issue leaves without its unsubscribe link: if the link cannot be made, the batch stops here.
    let links: { unsubscribe: string; choices: string }, headers: Record<string, string>
    try {
      links = { unsubscribe: await unsubscribeUrl(row.id, issue.platform), choices: await choicesUrl(row.id, issue.platform) }; headers = await listUnsubscribeHeaders(row.id, issue.platform)
    } catch (error) {
      console.error('admin newsletter link not made', errorCode(error))
      reportServerError('admin newsletter link not made', error, { area: 'admin' })
      return { kind: 'stopped', why: 'link', sent, failed }
    }
    const marked = await mark(row.id, at)
    if (marked !== true) return marked === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
    const go = () => sendOne(resend, issue, row.email, links, headers, issueKey(issue.id, row.email), 'newsletter issue')
    let went = await go()
    // NL8: too many requests in one second: the same e-mail, under the same key, after a pause. The place is looked at before each
    // try, so that a send that was stopped meanwhile stays stopped.
    for (const wait of BUSY_PAUSES_MS) {
      if (went !== 'busy') break
      await pause(wait)
      const earlier: boolean = found
      const stands = await mark(row.id, at)
      found = earlier
      if (stands !== true) return stands === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
      went = await go()
    }
    // The service said NO to this e-mail (a refusal, a quota): it did not go, so nothing is on its way and the mark is taken
    // off (a send that waits a day for room must not ask about an e-mail that never left). When the line broke nobody knows:
    // the mark stays.
    // NL7: …but only a mark that THIS call set: a mark that was found belongs to an earlier try, which may have gone.
    if (went !== 'sent' && went !== 'unknown' && !found) await unmark(row.id)
    if (went === 'quota') return { kind: 'stopped', why: 'quota', sent, failed }
    if (went === 'month') return { kind: 'stopped', why: 'month', sent, failed }
    if (went === 'unknown') return { kind: 'stopped', why: 'unclear', sent, failed }
    if (went === 'busy' || went === 'key') return { kind: 'stopped', why: went, sent, failed }
    if (went === 'refused') return { kind: 'stopped', why: 'refused', sent, failed, who: row.id }
    // NL6: the e-mail went: its hour is counted BEFORE the place moves on, so a fault between the two counts an e-mail once too
    // often (the safe side), never too seldom. A count that failed is reported; the place still moves on (the e-mail went).
    const counted = await supabase.rpc('newsletter_hour_add', { p_issue: issue.id, p_hour: at.toISOString() })
    if (counted.error) {
      console.error('admin newsletter hour not counted', errorCode(counted.error))
      reportServerError('admin newsletter hour not counted', counted.error, { area: 'admin' })
    }
    const kept = await keep({ sent: sent + 1, failed, cursor: row.id }, false)
    if (kept === false) {
      // NL4: this e-mail went out, and its count found no send to write to. If the team stopped the send meanwhile, the stopped
      // row (only a stop writes a stop time) still stands at this call's place: the e-mail is counted there, so the numbers
      // say what went out.
      const late = supabase.from('newsletter_sends').update({ sent: sent + 1, cursor: row.id }).eq('id', issue.id).not('stopped_at', 'is', null)
      const { data: counted } = await (cursor === null ? late.is('cursor', null) : late.eq('cursor', cursor)).select('id')
      if ((counted as unknown[] | null)?.length === 1) sent += 1
    }
    if (kept !== true) return kept === 'error' ? { kind: 'server-error' } : { kind: 'stopped', why: 'elsewhere', sent, failed }
  }
  // The end: the list is at its end, or the number fixed at the start is reached. One who confirms while a send runs is not in
  // this issue (the audience is who stood on the list when it began): the next one is theirs.
  // NL6: the room of the 24 hours was the limit of this batch, and addresses are left: the send waits for room.
  if ((most === 0 || behind) && most === room && (open || issue.total - sent - failed > 0)) {
    const load = await hoursLoad(supabase, clock())
    return { kind: 'stopped', why: 'day', sent, failed, back: load?.back ?? null }
  }
  if (!behind || (!open && issue.total - sent - failed <= 0)) {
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

export type DraftResult = { kind: 'saved'; id: string; hash: string } | { kind: 'bad-words' } | { kind: 'no-topic' } | { kind: 'not-a-draft' } | { kind: 'server-error' }

/**
 * Keeps the words of an issue. A new one when `id` is empty; else the words of that issue are changed, which is possible only
 * until its sending has begun. Changed words are a draft again: a test of other words does not count.
 */
export async function saveIssueDraft({ supabase, id, platform, subject, text, topics = [...TOPICS] }: { supabase: Db; id: string | null; platform: unknown; subject: unknown; text: unknown; topics?: unknown }): Promise<DraftResult> {
  const cleanSubject = issueSubject(subject), cleanText = issueText(text), covers = readTopics(topics)
  if ((platform !== 'ab' && platform !== 'et') || !cleanSubject || !cleanText) return { kind: 'bad-words' }
  if (!covers.ok) return { kind: 'no-topic' }
  const words = { platform, subject: cleanSubject, body: cleanText, topics: covers.topics, body_hash: issueHash(platform, cleanSubject, cleanText, covers.topics), state: 'draft', tested_at: null, begin_at: null }
  const { data, error } = id
    ? await supabase.from('newsletter_sends').update(words).eq('id', id).in('state', ['draft', 'tested']).select('id')
    : await supabase.from('newsletter_sends').insert(words).select('id')
  if (error) {
    console.error('admin newsletter draft not kept', errorCode(error))
    reportServerError('admin newsletter draft not kept', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
  const row = (data as { id: string }[] | null)?.[0]
  return row ? { kind: 'saved', id: row.id, hash: words.body_hash } : { kind: 'not-a-draft' }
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

/** NL6: who stood on the list when an issue began: subscribed at or before its start (a row with no time of subscribing counts as there). */
export const audienceRule = (startedAt: string): string => `subscribed_at.is.null,subscribed_at.lte.${startedAt}`

/** NL6: an hour's e-mails are counted for 25 hours: we know the hour they went in, not the minute, so the last hour stays whole. */
const HOURS_COUNTED = 25

/**
 * NL6: what went in the last 24 hours, on both sites (the mail service's plan is one), read from the hours in which e-mails
 * went (newsletter_send_hours). `back`: when enough counted hours have stopped counting for the load to stand below the allowance; null
 * when nothing is counted. An issue that began in that time and holds more sent e-mails than its hours say (a send from before
 * the hours were kept) counts the difference too. Null: not read; a failed read is never "room".
 */
export async function hoursLoad(supabase: Db, now: Date): Promise<{ load: number; back: string | null } | null> {
  const since = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS - (HOURS_COUNTED - 1) * HOUR_MS).toISOString()
  const [hours, sends] = await Promise.all([
    supabase.from('newsletter_send_hours').select('issue_id, hour, sent').gte('hour', since),
    supabase.from('newsletter_sends').select('id, sent').gte('started_at', since),
  ])
  if (hours.error || sends.error) return null
  const rows = (hours.data ?? []) as { issue_id: string; hour: string; sent: number }[]
  const byIssue = new Map<string, number>()
  for (const row of rows) byIssue.set(row.issue_id, (byIssue.get(row.issue_id) ?? 0) + row.sent)
  const unhoured = ((sends.data ?? []) as { id: string; sent: number }[]).reduce((sum, send) => sum + Math.max(send.sent - (byIssue.get(send.id) ?? 0), 0), 0)
  const load = rows.reduce((sum, row) => sum + row.sent, 0) + unhoured
  // When room begins to return: the hours stop counting oldest first; the time named is the one at which the load has fallen
  // BELOW the allowance (with more than the allowance counted, the oldest hour's end alone may free nothing).
  const perHour = new Map<number, number>()
  for (const row of rows) if (row.sent > 0) perHour.set(Date.parse(row.hour), (perHour.get(Date.parse(row.hour)) ?? 0) + row.sent)
  let ends: number | null = null, still = load
  for (const [hour, n] of [...perHour].sort((x, y) => x[0] - y[0])) {
    ends = hour; still -= n
    if (still < ISSUE_DAY_ALLOWANCE) break
  }
  return { load, back: ends === null ? null : new Date(ends + HOURS_COUNTED * HOUR_MS).toISOString() }
}

/** The number alone, for the page: what the last 24 hours hold. Null: not read. */
export async function dayLoad(supabase: Db, now: Date): Promise<number | null> {
  return (await hoursLoad(supabase, now))?.load ?? null
}

export type StartResult =
  /** `now`: how many of them fit the 24 hours' room at the start; the rest waits for room. */
  | { kind: 'started'; total: number; now: number }
  | { kind: 'not-tested' }
  /** NL4: the words on record are not the ones the screen showed when it asked. */
  | { kind: 'words-moved' }
  | { kind: 'nobody' }
  /** NL6: the 24 hours' room is used up: nothing can go now. `back`: when room begins to return. */
  | { kind: 'no-room'; back: string | null }
  | { kind: 'another-running' }
  | { kind: 'server-error' }

/** Begins the sending of an issue whose words were tested. `seen`: the fingerprint of the words on the asking screen. It counts the confirmed subscribers now; the 24 hours' room decides how many go at once. */
export async function startIssue({ supabase, id, seen, now = new Date(), due = false }: { supabase: Db; id: string; seen: string; now?: Date; /** FN1: for the timetable: only while its time still stands and has come (it may have been taken back a moment ago). */ due?: boolean }): Promise<StartResult> {
  const issue = await readIssue(supabase, id)
  if (issue === 'error') return { kind: 'server-error' }
  if (!issue || issue.state !== 'tested' || issue.body_hash !== issueHash(issue.platform, issue.subject, issue.body, keptTopics(issue.topics))) return { kind: 'not-tested' }
  // NL4: what goes out is what the asking screen showed. A draft open in two windows can hold other, tested, words.
  if (issue.body_hash !== seen) return { kind: 'words-moved' }
  const [total, load] = await Promise.all([countConfirmed(supabase, issue.platform, keptTopics(issue.topics)), hoursLoad(supabase, now)])
  if (total === null || load === null) return { kind: 'server-error' }
  if (total === 0) return { kind: 'nobody' }
  // NL6: an issue of any size may begin while there is room for one e-mail; what does not fit goes when room is back.
  const room = roomNow(load.load)
  if (room <= 0) return { kind: 'no-room', back: load.back }
  const begin = supabase.from('newsletter_sends').update({ state: 'sending', total, started_at: now.toISOString(), moved_at: now.toISOString(), begin_at: null }).eq('id', id).eq('state', 'tested').eq('body_hash', issue.body_hash)
  const { data, error } = await (due ? begin.lte('begin_at', now.toISOString()) : begin).select('id')
  if (error) {
    // The index lets one issue be sent to a site at a time.
    if (errorCode(error) === '23505') return { kind: 'another-running' }
    console.error('admin newsletter start not kept', errorCode(error))
    reportServerError('admin newsletter start not kept', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
  return (data as unknown[] | null)?.length === 1 ? { kind: 'started', total, now: Math.min(total, room) } : { kind: 'not-tested' }
}

/** MK2: how soon and how late a time may be set for a send. */
export const PLAN_SOONEST_MS = 5 * 60 * 1000
export const PLAN_LATEST_MS = 60 * 24 * HOUR_MS

export type PlanResult = { kind: 'planned'; at: string } | { kind: 'taken-back' } | { kind: 'bad-time' } | { kind: 'not-tested' } | { kind: 'words-moved' } | { kind: 'server-error' }

/** MK2: sets when a tested issue begins by itself (`at`), or takes that time back (null). The same conditions as a start by hand: tested, and the words the asking screen shows. */
export async function planIssue({ supabase, id, seen, at, now = new Date() }: { supabase: Db; id: string; seen: string; at: Date | null; now?: Date }): Promise<PlanResult> {
  if (at !== null && !(at.getTime() - now.getTime() >= PLAN_SOONEST_MS && at.getTime() - now.getTime() <= PLAN_LATEST_MS)) return { kind: 'bad-time' }
  const issue = await readIssue(supabase, id)
  if (issue === 'error') return { kind: 'server-error' }
  if (!issue || issue.state !== 'tested') return { kind: 'not-tested' }
  if (issue.body_hash !== seen) return { kind: 'words-moved' }
  const { data, error } = await supabase.from('newsletter_sends').update({ begin_at: at?.toISOString() ?? null }).eq('id', id).eq('state', 'tested').eq('body_hash', seen).select('id')
  if (error) {
    console.error('admin newsletter time not kept', errorCode(error))
    reportServerError('admin newsletter time not kept', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
  return (data as unknown[] | null)?.length !== 1 ? { kind: 'not-tested' } : at ? { kind: 'planned', at: at.toISOString() } : { kind: 'taken-back' }
}

export type StopResult = { kind: 'stopped'; sent: number; total: number } | { kind: 'not-sending' } | { kind: 'server-error' }

/**
 * nl3: ends a send that has begun, at the team's wish. No further e-mail goes out. NL4: it keeps the time of the stop, so the
 * list says "Stopped"; asked again for a send that was stopped, it answers with the numbers as they stand now (an e-mail that
 * was on its way at the stop is counted by its batch a moment later).
 */
export async function stopIssue({ supabase, id, now = new Date() }: { supabase: Db; id: string; now?: Date }): Promise<StopResult> {
  const { data, error } = await supabase.from('newsletter_sends').update({ state: 'sent', finished_at: now.toISOString(), stopped_at: now.toISOString(), pending_id: null, pending_at: null }).eq('id', id).eq('state', 'sending').select('sent, total')   // NL7: a stopped send keeps no subscriber's id
  if (error) {
    console.error('admin newsletter stop not kept', errorCode(error))
    reportServerError('admin newsletter stop not kept', error, { area: 'admin' })
    return { kind: 'server-error' }
  }
  const row = (data as { sent: number; total: number }[] | null)?.[0]
  if (row) return { kind: 'stopped', sent: row.sent, total: row.total }
  const stands = await readIssue(supabase, id)
  if (stands === 'error') return { kind: 'server-error' }
  return stands?.stopped_at ? { kind: 'stopped', sent: stands.sent, total: stands.total } : { kind: 'not-sending' }
}
