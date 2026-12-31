// Personal data tool (UK GDPR access and erasure requests): find, export or
// erase everything the database holds about one person, by e-mail address.
//
// - Server only. Every helper takes the route's own client
//   (getServerSupabase('admin')); none creates one.
// - Covers every site on purpose: a person's request is about all of their
//   data, whichever site they used, so no site filter is applied.
// - Matching is exact and case-insensitive. The database filter is ilike with
//   \ % _ escaped, so the address can never act as a wildcard, and every
//   returned row is checked again here before it is shown, exported or erased.
// - Reads are flat (one table per query, select('*'), paged). Any failed read
//   fails the whole find.
// - Logs carry table names, counts and short error codes only: never the
//   address, never a row, never a database message.
// - Columns ending in _token are working keys, not information about the
//   person; they are replaced with "[removed]" before rows leave the server.
// - Recycle bin copies (lib/recycle-bin.ts) that hold the address are found
//   too, and an erase removes them. An erase never makes a new bin copy.
// - A post of an employer stays, without the person (lib/job-strip.ts, SM1).

import { EMAIL_SHAPE } from '@/lib/email-shape'
import type { SupabaseClient } from '@supabase/supabase-js'
import { stripPost } from './job-strip'
import { BIN_TABLE, errorCode } from './recycle-bin'

type Row = Record<string, unknown>

// strip: the row stays, the person's details come off it.
export type PdAction = 'erase' | 'strip' | 'keep'

export type PdSource = {
  table: string
  emailColumns: readonly string[]
  label: string
  action: PdAction
  // Why the rows are kept, for a source that an erase leaves alone or only strips.
  note?: string
  // Extra equality filters (column → value) applied to every read.
  only?: Readonly<Record<string, string>>
}

export const STRIP_NOTE =
  'The post stays, without this person: an erase takes their name, e-mail address and phone number off it, stops its manage link, and closes it if it is open. Read the post in Jobs first: if its words name the person in another way, close it there too, so that it leaves the site.'

export const INTRODUCTIONS_NOTE =
  'Records of introductions are kept for 6 years, as our Privacy Policy says: they show the customer’s agreement and the commission. Tell the person so.'

export const PD_SOURCES: readonly PdSource[] = [
  { table: 'help_requests', emailColumns: ['email'], label: 'Help requests', action: 'erase' },
  { table: 'contact_submissions', emailColumns: ['email'], label: 'Contact form messages', action: 'erase' },
  { table: 'email_subscribers', emailColumns: ['email'], label: 'E-mail list sign-ups (every site)', action: 'erase' },
  { table: 'firms_applications', emailColumns: ['contact_email'], label: 'Network and contributor applications', action: 'erase' },
  { table: 'job_seeker_registrations', emailColumns: ['email'], label: 'Candidate registrations', action: 'erase' },
  { table: 'employer_briefs', emailColumns: ['contact_email'], label: 'Employer briefs', action: 'erase' },
  { table: 'job_applications', emailColumns: ['applicant_email'], label: 'Job applications', action: 'erase' },
  // IR-1: kept six years, as the Privacy Policy says; both sides of a record are people we may be asked about.
  { table: 'introductions', emailColumns: ['customer_email', 'member_email'], label: 'Records of introductions', action: 'keep', note: INTRODUCTIONS_NOTE },
  // The posts stay, the person's details do not (SM1); only employer-posted
  // jobs hold real contact details (ingested jobs carry placeholders).
  {
    table: 'jobs',
    emailColumns: ['employer_email', 'application_email'],
    label: 'Jobs posted by an employer',
    action: 'strip',
    only: { source: 'employer' },
    note: STRIP_NOTE,
  },
]

// Places outside our database the admin must check by hand.
export const OUTSIDE_OUR_DATABASE: readonly string[] = [
  'Team inbox info@accountingbody.com: delete the notification e-mails about this person.',
  'Resend (e-mail sending service): the sent-message log holds the e-mails sent to this address.',
  'Lemon Squeezy (payments): if they paid for a job post, their order and receipt are held there.',
  'WhatsApp (EthioTax enquiries): delete any chat with this person.',
  "Sentry (error reports): reports have personal details removed, but check for this person's address in any report and delete it.",
  "Vercel logs: server logs are kept for a short time by Vercel; they hold codes, not addresses. Nothing to delete unless a log shows this person's details.",
]

export const EMAIL_MAX = 254
export const PAGE_ROWS = 1000
export const BIN_PAGE_ROWS = 200
const ID_CHUNK = 100

// A sane single address: no spaces, no * (PostgREST treats it as a wildcard
// in like patterns and has no escape for it), no backslash.
// The rule itself lives in lib/email-shape.ts (A1-3: one rule for the forms, the routes and these tools).

// The address as the tool compares it (trimmed, lower case), or null when
// the input is not one sane address.
export function normaliseEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const email = input.trim().toLowerCase()
  if (email.length < 3 || email.length > EMAIL_MAX) return null
  return EMAIL_SHAPE.test(email) ? email : null
}

// The ilike pattern that matches exactly this text: \ % and _ escaped.
export function exactLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`)
}

export function sameEmail(value: unknown, email: string): boolean {
  return typeof value === 'string' && value.toLowerCase() === email
}

// True when any string anywhere in the value equals the address.
export function containsEmail(value: unknown, email: string, depth = 0): boolean {
  if (depth > 50) return false
  if (typeof value === 'string') return sameEmail(value, email)
  if (Array.isArray(value)) return value.some((item) => containsEmail(item, email, depth + 1))
  if (value && typeof value === 'object') return Object.values(value as Row).some((item) => containsEmail(item, email, depth + 1))
  return false
}

export function redactRow(row: Row): Row {
  const out: Row = {}
  for (const [key, value] of Object.entries(row)) {
    out[key] = key.endsWith('_token') && value !== null && value !== undefined ? '[removed]' : value
  }
  return out
}

export const OTHER_PERSON = '[another person: left out]'
/** One row as the person's own file shows it (CS9): a record of an introduction names two people, and a copy of one's data must not
    hand over the other's (UK GDPR, Article 15(4)). The customer still sees WHO received the request, because recipients are theirs to know. */
export function exportRow(table: string, row: Row, email: string): Row {
  const out = redactRow(row)
  if (table === 'jobs') {
    // A listing may name two people: who posted it, and who takes the applications (PA5).
    const poster = sameEmail(row.employer_email, email), taker = sameEmail(row.application_email, email)
    if (poster !== taker) for (const key of poster ? ['application_email'] : ['employer_email', 'employer_name', 'employer_phone']) if (out[key] !== null && out[key] !== undefined) out[key] = OTHER_PERSON
    return out
  }
  if (table !== 'introductions') return out
  const customer = sameEmail(row.customer_email, email), member = sameEmail(row.member_email, email)
  const others = customer && member ? [] : member ? ['customer_name', 'customer_email', 'passed'] : ['member_email']
  for (const key of others) if (out[key] !== null && out[key] !== undefined) out[key] = OTHER_PERSON
  return out
}

// ── Find ───────────────────────────────────────────────────────────────────

export type SourceFound = { source: PdSource; rows: Row[] }

export type BinFound = {
  id: string
  kind: string
  label: string
  deleted_at: string | null
  // The saved rows that hold the address (for the export only).
  rows: { table: string; row: Row }[]
}

export type FindResult =
  | { ok: true; sources: SourceFound[]; bin: BinFound[] }
  | { ok: false; label: string; code: string }

type Read<T> = { ok: true; data: T } | { ok: false; code: string }

async function readSource(supabase: SupabaseClient, source: PdSource, email: string): Promise<Read<Row[]>> {
  const byId = new Map<string, Row>()
  const pattern = exactLikePattern(email)
  for (const column of source.emailColumns) {
    for (let from = 0; ; from += PAGE_ROWS) {
      let query = supabase.from(source.table).select('*').ilike(column, pattern)
      for (const [key, value] of Object.entries(source.only ?? {})) query = query.eq(key, value)
      let page: Row[]
      try {
        const { data, error } = await query.order('id', { ascending: true }).range(from, from + PAGE_ROWS - 1)
        if (error) return { ok: false, code: errorCode(error) }
        page = (data as Row[] | null) ?? []
      } catch (error) {
        return { ok: false, code: errorCode(error) }
      }
      for (const row of page) {
        // Checked again here: only an exact match counts.
        if (sameEmail(row[column], email) && Object.entries(source.only ?? {}).every(([k, v]) => row[k] === v)) {
          byId.set(String(row.id), row)
        }
      }
      if (page.length < PAGE_ROWS) break
    }
  }
  return { ok: true, data: Array.from(byId.values()) }
}

async function readBin(supabase: SupabaseClient, email: string): Promise<Read<BinFound[]>> {
  const found: BinFound[] = []
  for (let from = 0; ; from += BIN_PAGE_ROWS) {
    let page: Row[]
    try {
      const { data, error } = await supabase
        .from(BIN_TABLE)
        .select('id, kind, label, deleted_at, payload')
        .order('id', { ascending: true })
        .range(from, from + BIN_PAGE_ROWS - 1)
      if (error) return { ok: false, code: errorCode(error) }
      page = (data as Row[] | null) ?? []
    } catch (error) {
      return { ok: false, code: errorCode(error) }
    }
    for (const item of page) {
      if (!containsEmail(item.payload, email)) continue
      const rows: { table: string; row: Row }[] = []
      const payload = item.payload && typeof item.payload === 'object' ? (item.payload as Record<string, unknown>) : {}
      for (const [table, saved] of Object.entries(payload)) {
        if (!Array.isArray(saved)) continue
        for (const row of saved) {
          if (row && typeof row === 'object' && containsEmail(row, email)) rows.push({ table, row: row as Row })
        }
      }
      found.push({
        id: String(item.id),
        kind: String(item.kind ?? ''),
        label: String(item.label ?? ''),
        deleted_at: typeof item.deleted_at === 'string' ? item.deleted_at : null,
        rows,
      })
    }
    if (page.length < BIN_PAGE_ROWS) break
  }
  return { ok: true, data: found }
}

export async function findPerson(supabase: SupabaseClient, email: string): Promise<FindResult> {
  const sources: SourceFound[] = []
  for (const source of PD_SOURCES) {
    const read = await readSource(supabase, source, email)
    if (!read.ok) {
      console.error('personal-data: read failed', source.table, read.code)
      return { ok: false, label: source.label, code: read.code }
    }
    sources.push({ source, rows: read.data })
  }
  const bin = await readBin(supabase, email)
  if (!bin.ok) {
    console.error('personal-data: read failed', BIN_TABLE, bin.code)
    return { ok: false, label: 'the recycle bin', code: bin.code }
  }
  return { ok: true, sources, bin: bin.data }
}

// ── Erase ──────────────────────────────────────────────────────────────────

export type EraseResult = {
  ok: boolean
  // Rows actually deleted, per table (the recycle bin under BIN_TABLE).
  deleted: Record<string, number>
  // Rows that stay, but without the person, per table.
  stripped: Record<string, number>
  done: string[]
  notDone: string[]
  failed: { table: string; label: string; code: string } | null
  kept: { table: string; label: string; count: number; note: string }[]
}

async function deleteIds(supabase: SupabaseClient, table: string, ids: string[]): Promise<{ ok: true; count: number } | { ok: false; count: number; code: string }> {
  let count = 0
  for (let start = 0; start < ids.length; start += ID_CHUNK) {
    const chunk = ids.slice(start, start + ID_CHUNK)
    try {
      const { data, error } = await supabase.from(table).delete().in('id', chunk).select('id')
      if (error) return { ok: false, count, code: errorCode(error) }
      const gone = ((data as Row[] | null) ?? []).length
      count += gone
      if (gone !== chunk.length) return { ok: false, count, code: 'count_mismatch' }
    } catch (error) {
      return { ok: false, count, code: errorCode(error) }
    }
  }
  return { ok: true, count }
}

// Takes the person off the posts, one write each; the first failure ends it.
async function stripRows(supabase: SupabaseClient, rows: Row[], email: string): Promise<{ ok: true; count: number } | { ok: false; count: number; code: string }> {
  const at = new Date()
  let count = 0
  for (const row of rows) {
    const done = await stripPost(supabase, row, { poster: sameEmail(row.employer_email, email), taker: sameEmail(row.application_email, email) }, at)
    if (!done.ok) return { ok: false, count, code: done.code }
    count += 1
  }
  return { ok: true, count }
}

// Deletes exactly the rows and bin copies in `found` (by id), and takes the
// person off the rows of a 'strip' source, table by table, and stops at the
// first failure. 'keep' sources are reported, never changed.
export async function erasePerson(supabase: SupabaseClient, found: { sources: SourceFound[]; bin: BinFound[] }, email: string): Promise<EraseResult> {
  const steps: { table: string; label: string; ids: string[]; strip?: Row[] }[] = []
  const kept: EraseResult['kept'] = []
  for (const { source, rows } of found.sources) {
    if (source.action === 'keep') {
      if (rows.length > 0) kept.push({ table: source.table, label: source.label, count: rows.length, note: source.note ?? '' })
      continue
    }
    steps.push({ table: source.table, label: source.label, ids: rows.map((row) => String(row.id)), ...(source.action === 'strip' ? { strip: rows } : {}) })
  }
  steps.push({ table: BIN_TABLE, label: 'Recycle bin copies', ids: found.bin.map((item) => item.id) })

  const result: EraseResult = { ok: true, deleted: {}, stripped: {}, done: [], notDone: [], failed: null, kept }
  for (const step of steps) {
    if (result.failed) {
      if (step.ids.length > 0) result.notDone.push(step.table)
      continue
    }
    const counts = step.strip ? result.stripped : result.deleted
    if (step.ids.length === 0) {
      counts[step.table] = 0
      continue
    }
    const removed = step.strip ? await stripRows(supabase, step.strip, email) : await deleteIds(supabase, step.table, step.ids)
    counts[step.table] = removed.count
    if (removed.ok) {
      result.done.push(step.table)
    } else {
      console.error(`personal-data: ${step.strip ? 'strip' : 'delete'} failed`, step.table, removed.code)
      result.ok = false
      result.failed = { table: step.table, label: step.label, code: removed.code }
      result.notDone.push(step.table)
    }
  }
  return result
}
