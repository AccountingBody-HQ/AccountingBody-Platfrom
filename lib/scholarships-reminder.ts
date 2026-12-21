// SC-5 (D724): the weekly reminder. On its Monday run (London), the daily
// scholarship check e-mails the admin address when any published listing
// needs attention; nothing is sent when nothing does. The mail names the
// listings and the reasons in the admin screen's own words, and says where to
// go ("Admin → Scholarships"); it never carries the admin address, a link
// into the admin area, or anything about a visitor.
import { Resend } from 'resend'
import { AB_BRAND_NAME } from '@/lib/brand'
import { checkEmailSend } from '@/lib/email-check'
import { escapeHtml } from '@/lib/html-escape'
import { attentionReasons, type AttentionReason } from '@/lib/scholarships-attention'
import type { Scholarship } from '@/lib/scholarships-rules'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'

/** At most this many listings are named in one mail (the rest are counted). */
export const REMINDER_MAX_LISTED = 40

/** True on a Monday in London. */
export function isReminderDay(now: Date = new Date()): boolean {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short' }).format(now) === 'Mon'
}

export type ReminderMail = { subject: string; text: string; html: string; count: number }

/** The mail for today, or null when nothing needs attention. `today` is the London date (YYYY-MM-DD). */
export function reminderEmail(list: readonly Scholarship[], today: string): ReminderMail | null {
  const due = list
    .map(s => ({ s, reasons: attentionReasons(s, today) }))
    .filter(x => x.reasons.length > 0)
    .sort((a, b) => a.s.title.localeCompare(b.s.title, 'en'))
  if (due.length === 0) return null
  const count = due.length
  const listed = due.slice(0, REMINDER_MAX_LISTED)
  const more = count - listed.length
  const why = (r: AttentionReason[]) => r.map(x => W.attention[x]).join('; ')
  const subject = W.reminder.subject(count)
  const text = [
    W.reminder.intro(count),
    '',
    ...listed.map(x => `- ${x.s.title}: ${why(x.reasons)}`),
    ...(more > 0 ? [W.reminder.more(more)] : []),
    '',
    W.reminder.where,
    W.reminder.how,
  ].join('\n')
  const items = listed.map(x => `<li style="margin:0 0 10px;"><strong>${escapeHtml(x.s.title)}</strong><br><span style="color:#475569;">${escapeHtml(why(x.reasons))}</span></li>`).join('')
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f8fafc;font-family:Georgia,serif;">
<div style="max-width:600px;margin:40px auto;background:#fff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
  <div style="background:#0C1A3D;padding:32px 40px;">
    <p style="color:#C9982A;font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin:0 0 8px;">${escapeHtml(W.reminder.eyebrow)}</p>
    <h1 style="color:#fff;font-size:22px;margin:0;line-height:1.3;">${escapeHtml(subject)}</h1>
  </div>
  <div style="padding:32px 40px;color:#0f172a;font-size:15px;line-height:1.6;">
    <p style="margin:0 0 16px;">${escapeHtml(W.reminder.intro(count))}</p>
    <ul style="margin:0 0 16px;padding-left:20px;">${items}</ul>
    ${more > 0 ? `<p style="margin:0 0 16px;">${escapeHtml(W.reminder.more(more))}</p>` : ''}
    <p style="margin:0 0 8px;">${escapeHtml(W.reminder.where)}</p>
    <p style="margin:0;color:#475569;">${escapeHtml(W.reminder.how)}</p>
  </div>
  <div style="padding:20px 40px;border-top:1px solid #e2e8f0;">
    <p style="margin:0;color:#94a3b8;font-size:12px;">${AB_BRAND_NAME} &middot; ${escapeHtml(W.reminder.footer)}</p>
  </div>
</div>
</body></html>`
  return { subject, text, html, count }
}

export type SendMail = (mail: ReminderMail, day?: string) => Promise<boolean>

/** SC-5b: the mail provider's once-only key for a day's reminder (London date, YYYY-MM-DD). */
export function reminderKey(day: string): string {
  return `scholarship-reminder/${day}`
}

/** The provider's answers that mean "this day's reminder was already taken": not a failure. */
const ALREADY_TAKEN = new Set(['invalid_idempotent_request', 'concurrent_idempotent_requests'])

/**
 * Sends the mail to the admin address through Resend; true only when it was
 * really sent (never throws). SC-5b: with `day`, the provider is given a
 * once-only key for that day (kept by it for 24 hours), so a second call the
 * same day sends nothing; that second call also answers true.
 */
export const sendReminder: SendMail = async (mail, day) => {
  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const message = {
      from: `${AB_BRAND_NAME} <noreply@accountingbody.com>`,
      to: process.env.ADMIN_EMAIL || 'info@accountingbody.com',
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    }
    // SC-5c: one test of `day` decides both the once-only key and reading "already taken" as sent.
    const keyed = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    const result = keyed ? await resend.emails.send(message, { idempotencyKey: reminderKey(day) }) : await resend.emails.send(message)
    const name = result?.error?.name
    if (keyed && typeof name === 'string' && ALREADY_TAKEN.has(name)) return true
    return checkEmailSend(result, 'scholarship reminder')
  } catch {
    return checkEmailSend(null, 'scholarship reminder')
  }
}
