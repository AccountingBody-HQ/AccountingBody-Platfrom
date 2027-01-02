// PV1: what came of the e-mails that went out (the marketing suite, D1309: bounces and complaints read back). Server only.
//
// - The mail service keeps, for every e-mail it sent for us, the last thing that happened to it. It is ASKED, with the key we
//   have: no webhook, no new secret, no tracking pixel, nothing about opening or reading is used or shown.
// - An address that could not be reached, or whose owner marked an e-mail of ours as spam, gets no further issue: its row on the
//   newsletter's list goes from 'subscribed' to 'bounced' or 'complained' (on both sites). Nothing is deleted. Who confirms the
//   address anew AFTER that e-mail is a reader again, and an older e-mail never undoes that (PV2: also when he signed up again
//   while he was still on the list). An e-mail that DID arrive later outweighs an earlier one that did not; a complaint stands.
//   TB1: a bounce and a complaint keep a day of their own each, and a reader who confirms once more is written down as such.
// - Nothing of the answer is kept but that one word. Log lines carry a short label and a code, never an address.
import { reportServerError } from './report-error'
import { errorCode, findSubscriber, newsletterBrand } from './newsletter-signup'
import type { NewsletterPlatform } from './newsletter-tokens'
import type { getServerSupabase } from './supabase-server'

type Db = ReturnType<typeof getServerSupabase>
export type KeptMail = { id: string; to: string[] | string; from: string; subject: string; created_at: string; last_event: string }
export type MailList = (page: { limit: number; after?: string }) => Promise<{ data: { data: KeptMail[]; has_more: boolean } | null; error: { name?: unknown } | null }>
export type Came = { delivered: number; bounced: number; complained: number; waiting: number; failed: number }
export type Returns = { kind: 'read'; read: number; whole: boolean; off: { bounced: number; complained: number }; came: Came } | { kind: 'key' | 'failed' | 'database' | 'late' }

const PAGE = 100
/** At most this many pages of a hundred in one look. */
export const MOST_PAGES = 10
/** PV2: after the last page was asked for, so long at most the rows are written; what is left is found again by the next look. */
export const WRITE_MS = 12_000
/** How far back the daily look goes: a complaint can come days after the e-mail. */
export const RETURNS_DAYS = 7
const WAIT_MS = 8_000, PAUSE_MS = 600

/** One word of the mail service, as we use it. 'opened' and 'clicked' say no more here than that the e-mail arrived. */
export const cameOf = (event: string): keyof Came => (['delivered', 'opened', 'clicked'].includes(event) ? 'delivered' : event === 'bounced' || event === 'suppressed' ? 'bounced' : event === 'complained' ? 'complained' : event === 'failed' || event === 'canceled' ? 'failed' : 'waiting')

/** The moment of an e-mail; the service writes "2026-12-31 10:00:00.1+00" as well as the usual form. */
export const momentOf = (text: string): number => Date.parse(text.trim().replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'))

const inTime = <T>(work: Promise<T>): Promise<T> => { let t: ReturnType<typeof setTimeout>; return Promise.race([work, new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('timeout')), WAIT_MS) })]).finally(() => clearTimeout(t)) }

/**
 * Looks at the e-mails sent since `since`, newest first, and takes the addresses off that must not be written to again.
 * `issue`: count what came of this issue alone (by its site's name, its subject and its time; a test has another subject).
 * `deadline`: no further page is asked for after this moment. What was done stays done; the next look goes on.
 */
export async function readReturns({ supabase, list, since, issue, deadline = Infinity, pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms)) }: {
  supabase: Db; list: MailList; since: Date; issue?: { platform: NewsletterPlatform; subject: string; started_at?: string | null }; deadline?: number; pause?: (ms: number) => Promise<void>
}): Promise<Returns> {
  const came: Came = { delivered: 0, bounced: 0, complained: 0, waiting: 0, failed: 0 }, off = { bounced: 0, complained: 0 }
  const sender = issue ? newsletterBrand(issue.platform).name + ' <' : '', begun = issue?.started_at ? Date.parse(issue.started_at) : 0
  const bad = new Map<string, { bounced: number; complained: number }>(), arrived = new Map<string, number>()
  let after: string | undefined, read = 0, whole = false
  // No time left for a single page: that is said, and never looks like "nobody bounced".
  if (Date.now() >= deadline) return { kind: 'late' }
  for (let page = 0; page < MOST_PAGES && Date.now() < deadline; page++) {
    if (page > 0) await pause(PAUSE_MS)
    let answer: Awaited<ReturnType<MailList>>
    try { answer = await inTime(list({ limit: PAGE, ...(after ? { after } : {}) })) } catch (error) { console.error('newsletter returns: no answer', errorCode(error)); reportServerError('admin newsletter returns not answered', error, { area: 'admin' }); return { kind: 'failed' } }
    if (answer.error || !answer.data) {
      // A key that may only send is a good key; it just cannot answer this.
      if (answer.error?.name === 'restricted_api_key') return { kind: 'key' }
      console.error('newsletter returns: refused', errorCode({ code: answer.error?.name })); reportServerError('admin newsletter returns refused', answer.error, { area: 'admin' }); return { kind: 'failed' }
    }
    const mails = answer.data.data
    for (const mail of mails) {
      const at = momentOf(mail.created_at); if (at < since.getTime()) { whole = true; break }
      read++; const end = cameOf(mail.last_event)
      if (issue && at >= begun && mail.subject === issue.subject && mail.from.startsWith(sender)) came[end]++
      // A moment that cannot be read proves nothing for or against anybody.
      if (Number.isNaN(at)) continue
      if (end === 'delivered') for (const to of [mail.to].flat()) { const address = to.trim().toLowerCase(); arrived.set(address, Math.max(at, arrived.get(address) ?? 0)) }
      // TB1: a bounce and a complaint each keep their own newest day: neither may take over the day of the other.
      if (end === 'bounced' || end === 'complained') for (const to of [mail.to].flat()) { const address = to.trim().toLowerCase(), newest = bad.get(address) ?? { bounced: 0, complained: 0 }; newest[end] = Math.max(newest[end], at); bad.set(address, newest) }
    }
    if (whole || !answer.data.has_more || mails.length === 0) { whole = true; break }
    after = mails[mails.length - 1].id
  }
  // TB1: the clock is asked before each request, not once for the three of an address.
  const late = () => Date.now() >= deadline + WRITE_MS
  rows: for (const [address, newest] of bad) for (const platform of ['ab', 'et'] as const) {
    // A bounce that a later e-mail outweighed says nothing any more.
    const bounced = (arrived.get(address) ?? 0) > newest.bounced ? 0 : newest.bounced
    if (bounced === 0 && newest.complained === 0) continue
    if (late()) { whole = false; break rows }
    const { row, error } = await findSubscriber(supabase, address, platform, ['subscribed'])
    if (error) { console.error('newsletter returns: row not read', errorCode(error)); reportServerError('admin newsletter returns row not read', error, { area: 'admin' }); return { kind: 'database' } }
    if (!row) continue
    if (late()) { whole = false; break rows }
    // His last yes, by the e-mail that asked him or by the press that answered it, came after that e-mail: a reader again.
    const { data: yes, error: unread } = await supabase.from('email_subscribers').select('last_confirmation_sent_at, confirmed_at').eq('id', row.id).limit(1)
    if (unread) { console.error('newsletter returns: yes not read', errorCode(unread)); reportServerError('admin newsletter returns yes not read', unread, { area: 'admin' }); return { kind: 'database' } }
    const last = (yes ?? [])[0] as { last_confirmation_sent_at: string | null; confirmed_at: string | null } | undefined
    if (!last) continue
    const agreed = Math.max(0, ...[last.last_confirmation_sent_at, last.confirmed_at].map(t => momentOf(t ?? '')).filter(t => !Number.isNaN(t)))
    // A complaint weighs more than a bounce; each only when it is newer than the yes.
    const state = newest.complained > agreed ? 'complained' : bounced > agreed ? 'bounced' : null
    if (state === null) continue
    if (late()) { whole = false; break rows }
    const { data, error: unwritten } = await supabase.from('email_subscribers').update({ status: state, unsubscribed_at: new Date().toISOString(), topics: null }).eq('id', row.id).eq('status', 'subscribed').select('id')
    if (unwritten) { console.error('newsletter returns: row not written', errorCode(unwritten)); reportServerError('admin newsletter returns row not written', unwritten, { area: 'admin' }); return { kind: 'database' } }
    off[state] += (data ?? []).length
  }
  return { kind: 'read', read, whole, off, came }
}
