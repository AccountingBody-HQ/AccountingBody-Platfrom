// lib/network-admin.ts — what the admin's applications list counts (A1-2): how many applications still wait
// for a decision and since when (the e-mails promise a reply, and a reply happens only when someone sets the
// status), and the choices of the kind and country filters with a count beside each. Pure.
import { MEMBER_KINDS, MEMBER_KIND_LABEL, storedMemberKind, type MemberKind } from '@/lib/network-application'
import { isNotYetConfirmed } from '@/lib/network-confirm'
import { dayLabel } from '@/lib/network-verification'

export interface AdminApplicationRow {
  status?: string | null
  member_kind?: unknown
  country?: string | null
  created_at?: string | null
  confirm_token?: unknown
  confirmed_at?: unknown
}

const undecided = (r: AdminApplicationRow) => !r.status || r.status === 'pending' || r.status === 'under_review'

/** Applications whose address is confirmed (or that are from before A1-2) and that have no decision yet. */
export function waitingSummary(rows: readonly AdminApplicationRow[]): { count: number; oldest: string | null } {
  const waiting = rows.filter(r => undecided(r) && !isNotYetConfirmed(r))
  const dates = waiting.map(r => (r.created_at ?? '').slice(0, 10)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  return { count: waiting.length, oldest: dates[0] ?? null }
}

export function waitingLine(rows: readonly AdminApplicationRow[]): string {
  const { count, oldest } = waitingSummary(rows)
  return count > 0 && oldest
    ? `Waiting for a decision: ${count} — the oldest since ${dayLabel(oldest)}`
    : `Waiting for a decision: ${count}`
}

export const NOT_CONFIRMED_LABEL = 'not yet confirmed'
/** The filter value for applications from before the kind had its own column. */
export const EARLIER_KIND = 'earlier'

export interface FilterChoice { value: string; label: string; count: number }

/** The kind filter: each stored kind that occurs, then the earlier applications. */
export function kindChoices(rows: readonly AdminApplicationRow[]): FilterChoice[] {
  const count = (k: MemberKind) => rows.filter(r => storedMemberKind(r.member_kind) === k).length
  const stored = MEMBER_KINDS.map(k => ({ value: k as string, label: MEMBER_KIND_LABEL[k], count: count(k) })).filter(c => c.count > 0)
  const earlier = rows.filter(r => storedMemberKind(r.member_kind) === null).length
  return earlier > 0 && stored.length > 0 ? [...stored, { value: EARLIER_KIND, label: 'Earlier applications', count: earlier }] : stored
}

/** The country filter: the twelve countries with the most applications. */
export function countryChoices(rows: readonly AdminApplicationRow[]): FilterChoice[] {
  const counts = new Map<string, number>()
  for (const r of rows) {
    const country = (r.country ?? '').trim()
    if (country) counts.set(country, (counts.get(country) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([value, count]) => ({ value, label: value, count }))
}

export function notConfirmedCount(rows: readonly AdminApplicationRow[]): number {
  return rows.filter(r => isNotYetConfirmed(r)).length
}

/** The subject of the admin's reply to an application, by its kind. */
export function applicationReplySubject(row: { member_kind?: unknown; firm_name?: string | null }): string {
  const name = row.firm_name ?? ''
  return storedMemberKind(row.member_kind) === 'payroll'
    ? `Re: Your registration of interest — ${name}`
    : `Re: Your application — ${name}`
}
