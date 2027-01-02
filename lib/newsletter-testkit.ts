// For the newsletter's tests only: the two tables in memory, answering the few questions the library asks in the manner of the
// real client, and a mail service that remembers what it was given. No code of the site takes anything from this file.
import type { IssueMailer } from './newsletter-send'

export type Row = Record<string, unknown>
export const U = '00000000-0000-4000-8000-00000000'
export const NO_PAUSE = async () => {}

export function store(tables: { newsletter_sends?: Row[]; email_subscribers?: Row[]; newsletter_send_hours?: Row[] }, fail: { table?: string; on?: 'read' | 'write'; code?: string; after?: number; times?: number } = {}) {
  const data: Record<string, Row[]> = { newsletter_sends: tables.newsletter_sends ?? [], email_subscribers: tables.email_subscribers ?? [], newsletter_send_hours: tables.newsletter_send_hours ?? [] }
  let made = 0, passed = 0, failed = 0
  const from = (table: string) => {
    const tests: ((r: Row) => boolean)[] = []
    let mode: 'read' | 'update' | 'insert' = 'read', change: Row = {}, most = Infinity, single = false, head = false, sorted = false
    const run = () => {
      if (fail.table === table && fail.on === (mode === 'read' ? 'read' : 'write') && passed++ >= (fail.after ?? 0) && failed++ < (fail.times ?? Infinity)) return { data: null, count: null, error: { code: fail.code ?? '57014' } }
      if (mode === 'insert') { const row = { id: `${U}09${String(++made).padStart(2, '0')}`, total: 0, sent: 0, failed: 0, cursor: null, started_at: null, finished_at: null, ...change }; data[table].push(row); return { data: [{ ...row }], error: null } }
      let rows = data[table].filter(r => tests.every(t => t(r)))
      if (mode === 'update') {
        if (table === 'newsletter_sends' && change.state === 'sending' && rows.some(r => data[table].some(o => o !== r && o.state === 'sending' && o.platform === r.platform))) return { data: null, error: { code: '23505' } }
        rows.forEach(r => Object.assign(r, change)); return { data: rows.map(r => ({ ...r })), error: null }
      }
      if (sorted) rows = rows.slice().sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1))
      if (head) return { data: null, count: rows.length, error: null }
      rows = rows.slice(0, most).map(r => ({ ...r }))
      return single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null }
    }
    const q: Record<string, unknown> = {
      select: (_c?: string, o?: { head?: boolean }) => { if (o?.head) head = true; return q },
      update: (c: Row) => { mode = 'update'; change = c; return q }, insert: (c: Row) => { mode = 'insert'; change = c; return q },
      eq: (k: string, v: unknown) => { tests.push(r => r[k] === v); return q }, in: (k: string, v: unknown[]) => { tests.push(r => v.includes(r[k])); return q },
      is: (k: string, v: null) => { tests.push(r => (r[k] ?? null) === v); return q }, not: (k: string, _is: 'is', v: null) => { tests.push(r => (r[k] ?? null) !== v); return q },
      gt: (k: string, v: string) => { tests.push(r => String(r[k]) > v); return q }, lte: (k: string, v: string) => { tests.push(r => r[k] != null && Date.parse(String(r[k])) <= Date.parse(v)); return q }, lt: (k: string, v: string) => { tests.push(r => r[k] != null && Date.parse(String(r[k])) < Date.parse(v)); return q },
      // The one form the library uses: `<column>.not.is.null,<column>.lt.<moment>` (either holds).
      or: (rule: string) => { if (mode === 'update') throw new Error('the data service refuses an update with `or` (42703, FR1): ' + rule); const stands = /^moved_at\.is\.null,pending_at\.lt\.(\S+)$/.exec(rule); if (stands) { tests.push(r => r.moved_at == null || (r.pending_at != null && Date.parse(String(r.pending_at)) < Date.parse(stands[1]))); return q } const wish = /^(\w+)\.is\.null,\1\.ov\.\{([a-z,]+)\}$/.exec(rule); if (wish) { const any = wish[2].split(','); tests.push(r => r[wish[1]] == null || (r[wish[1]] as string[]).some(t => any.includes(t))); return q } const aud = /^(\w+)\.is\.null,\1\.lte\.(\S+)$/.exec(rule); if (aud) { tests.push(r => r[aud[1]] == null || Date.parse(String(r[aud[1]])) <= Date.parse(aud[2])); return q } const m = /^(\w+)\.not\.is\.null,(\w+)\.lt\.(\S+)$/.exec(rule); if (!m) throw new Error('the test kit does not know this rule: ' + rule); tests.push(r => (r[m[1]] ?? null) !== null || (r[m[2]] != null && Date.parse(String(r[m[2]])) < Date.parse(m[3]))); return q }, gte: (k: string, v: string) => { tests.push(r => r[k] != null && String(r[k]) >= v); return q },
      order: () => { sorted = true; return q }, limit: (n: number) => { most = n; return q }, maybeSingle: () => { single = true; return q },
      then: (done: (v: unknown) => void) => done(run()),
    }
    return q
  }
  // NL6: the one function the library calls: one more e-mail of an issue in its clock hour (as migration 0083 does it).
  const rpc = async (name: string, args: { p_issue: string; p_hour: string }) => {
    if (name !== 'newsletter_hour_add') throw new Error('the test kit does not know this function: ' + name)
    if (fail.table === 'newsletter_send_hours' && fail.on === 'write' && passed++ >= (fail.after ?? 0) && failed++ < (fail.times ?? Infinity)) return { data: null, error: { code: fail.code ?? '57014' } }
    const hour = new Date(Math.floor(Date.parse(args.p_hour) / 3_600_000) * 3_600_000).toISOString()
    const row = data.newsletter_send_hours.find(r => r.issue_id === args.p_issue && r.hour === hour)
    if (row) row.sent = Number(row.sent) + 1; else data.newsletter_send_hours.push({ issue_id: args.p_issue, hour, sent: 1 })
    return { data: 1, error: null }
  }
  return { supabase: { from, rpc } as never, data }
}

export type Sent = { to: string; subject: string; html: string; text: string; from: string; headers?: Record<string, string>; key?: string }
/** `refuse`: addresses the service does not take. `before`: runs when an e-mail arrives, before the answer (to change the tables meanwhile). */
export function mailer(refuse: (to: string) => boolean = () => false, before: (to: string) => void = () => {}): { resend: IssueMailer; sent: Sent[]; asked: string[] } {
  const sent: Sent[] = [], asked: string[] = []
  return { sent, asked, resend: { emails: { send: async (message, options) => {
    asked.push(message.to); before(message.to)
    if (refuse(message.to)) return { data: null, error: { name: 'validation_error', statusCode: 422 } }
    sent.push({ ...message, key: options?.idempotencyKey }); return { data: { id: 'x' }, error: null }
  } } } }
}

/** `n` people of a site who confirmed (their confirmation is on record), numbered from 1. */
export const people = (n: number, platform = 'ab', over: Row = {}): Row[] => Array.from({ length: n }, (_, i) => ({ id: U + String(i + 1).padStart(4, '0'), email: `p${i + 1}@example.org`, platform, status: 'subscribed', last_confirmation_sent_at: '2026-12-01T10:00:00Z', subscribed_at: '2026-12-01T10:05:00Z', ...over }))
