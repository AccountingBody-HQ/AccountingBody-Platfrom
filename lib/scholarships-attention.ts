// SC-4 (D691, D714, D715): which published scholarships need the admin's
// attention, and why. Pure and client-safe (the admin screen uses it): no
// database, no network, no device storage. Dates are London calendar dates
// compared as YYYY-MM-DD text (L715: never millisecond maths for a day).
import type { Scholarship } from '@/lib/scholarships-rules'

export const ATTENTION_REASONS = ['link', 'page', 'soon', 'deadline', 'ended', 'opens', 'stale'] as const
export type AttentionReason = (typeof ATTENTION_REASONS)[number]

/** A link counts as a problem only when two checks in a row found it broken (one failure alone can be a blip). */
export const LINK_FAILS_TO_FLAG = 2
/** The facts of a listing should be checked by a person at least this often (SC-5, D724: was 6). */
export const FACTS_STALE_MONTHS = 3
/** SC-5 (D724): a dated deadline this close (days) asks for a fresh check, unless the facts were checked within the same number of days. */
export const DEADLINE_SOON_DAYS = 30
/** The daily job is late when the newest link check is older than this many days. */
export const LINK_CHECK_LATE_DAYS = 3

/** Today in London as YYYY-MM-DD (date parts, never millisecond maths). */
export function londonDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** The London date of a stored time ("2026-12-20T00:00:00+00:00" → "2026-12-20"); null when it is not a time. */
export function londonDateOf(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : londonDate(d)
}

/** YYYY-MM-DD moved back by whole calendar months (the day is clamped to the month's last day). */
export function monthsBefore(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const index = y * 12 + (m - 1) - months
  const year = Math.floor(index / 12)
  const month = index - year * 12 + 1
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

/** YYYY-MM-DD moved by whole calendar days (calendar parts, never millisecond maths on a stored time; L715). */
export function daysAfter(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return `${String(t.getUTCFullYear()).padStart(4, '0')}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
}

/**
 * Why a listing needs attention today; empty when it does not. Only PUBLISHED
 * listings are judged (the others are not on the site).
 * - link: its official or application link was broken on two checks in a row;
 * - page (SC-5): the official page's text changed since the last approved review;
 * - soon (SC-5): its dated deadline is within 30 days and the facts were not checked in the last 30 days;
 * - deadline: its dated deadline has passed and it runs every year (next round's dates are needed);
 * - ended (SC-5): its dated deadline has passed and it does not run every year (close or archive it);
 * - opens: it usually opens this month and its facts were not checked this month;
 * - stale: its facts were never checked, or not for three months (SC-5; was six).
 */
export function attentionReasons(s: Pick<Scholarship, 'status' | 'linkOk' | 'linkFailCount' | 'deadline' | 'recurring' | 'usualOpenMonth' | 'lastCheckedAt'> & Partial<Pick<Scholarship, 'pageFingerprint' | 'pageFingerprintReviewed'>>, today: string): AttentionReason[] {
  if (s.status !== 'published') return []
  const reasons: AttentionReason[] = []
  if (s.linkOk === false && s.linkFailCount >= LINK_FAILS_TO_FLAG) reasons.push('link')
  if (s.pageFingerprint && s.pageFingerprintReviewed && s.pageFingerprint !== s.pageFingerprintReviewed) reasons.push('page')
  const checked = londonDateOf(s.lastCheckedAt)
  if (s.deadline !== null && s.deadline >= today && s.deadline <= daysAfter(today, DEADLINE_SOON_DAYS) && (checked === null || checked < daysAfter(today, -DEADLINE_SOON_DAYS))) reasons.push('soon')
  if (s.deadline !== null && s.deadline < today) reasons.push(s.recurring ? 'deadline' : 'ended')
  const month = today.slice(0, 7)
  if (s.usualOpenMonth !== null && Number(today.slice(5, 7)) === s.usualOpenMonth && (checked === null || checked.slice(0, 7) !== month)) reasons.push('opens')
  if (checked === null || checked < monthsBefore(today, FACTS_STALE_MONTHS)) reasons.push('stale')
  return reasons
}

/**
 * The daily link check's own health for the admin screen: the London date of
 * the newest check among published listings, and whether the job is late
 * (published listings exist and none was checked in the last three days).
 */
export function linkCheckHealth(list: readonly Pick<Scholarship, 'status' | 'linkCheckedAt'>[], now: Date = new Date()): { last: string | null; late: boolean; published: number } {
  const published = list.filter(s => s.status === 'published')
  const times = published.map(s => (s.linkCheckedAt ? Date.parse(s.linkCheckedAt) : NaN)).filter(t => !Number.isNaN(t))
  const newest = times.length > 0 ? Math.max(...times) : null
  const late = published.length > 0 && (newest === null || now.getTime() - newest > LINK_CHECK_LATE_DAYS * 24 * 60 * 60 * 1000)
  return { last: newest === null ? null : londonDate(new Date(newest)), late, published: published.length }
}
