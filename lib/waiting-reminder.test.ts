// WR1: who waits longer than we promised is named to the team each working morning, in numbers and days; otherwise nothing is sent.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { PROMISED_DAYS, overdueNow, promisedSince, reminderLetter, runWaitingReminder } from './waiting-reminder'
import { WAITING_RECORDS, WAITING_TABLE } from './waiting-counts'

const H = vi.hoisted(() => ({ sent: [] as { mail: Record<string, string>; key?: string }[], keys: new Set<string>(), refuse: false, told: [] as string[] }))
vi.mock('resend', () => ({ Resend: class { emails = { send: async (mail: Record<string, string>, o?: { idempotencyKey?: string }) => {
  if (H.refuse) return { data: null, error: { name: 'application_error', statusCode: 500 } }
  if (o?.idempotencyKey && H.keys.has(o.idempotencyKey)) return { data: null, error: { name: 'invalid_idempotent_request', statusCode: 409 } }
  if (o?.idempotencyKey) H.keys.add(o.idempotencyKey); H.sent.push({ mail, key: o?.idempotencyKey }); return { data: { id: 'x' }, error: null }
} } } }))
vi.mock('./report-error', () => ({ reportServerError: (label: string, _e: unknown, x?: { code?: string }) => { H.told.push(label + (x?.code ? ` (${x.code})` : '')) } }))
beforeEach(() => { H.sent.length = 0; H.keys.clear(); H.told.length = 0; H.refuse = false; vi.stubEnv('RESEND_API_KEY', 're_test'); vi.stubEnv('ADMIN_EMAIL', 'team@example.com'); vi.spyOn(console, 'error').mockImplementation(() => {}) })

type Row = { table: string; created_at: string; verified_at?: string | null; confirmed_at?: string | null; platform?: string; status: string; name?: string }
/** The tables as the questions ask them: equals, `or` (every row of ours is confirmed), earlier than, the oldest first. */
function db(rows: Row[], broken = ''): { db: never; asked: string[] } {
  const asked: string[] = []
  return { asked, db: { from: (table: string) => {
    const tests: ((r: Row) => boolean)[] = [r => r.table === table]; let head = false, most = Infinity, untold = false
    const q = {
      select: (columns: string, o?: { head?: boolean }) => { asked.push(columns + (o?.head ? ' head' : '')); head = Boolean(o?.head); return q },
      eq: (k: keyof Row, v: unknown) => { tests.push(r => r[k] === v); return q }, or: () => q, in: () => { untold = true; return q }, is: () => { untold = true; return q }, not: () => { untold = true; return q }, neq: () => q, gte: () => q,
      lt: (k: keyof Row, v: string) => { tests.push(r => Date.parse(String(r[k])) < Date.parse(v)); return q }, order: () => q, limit: (n: number) => { most = n; return q },
      then: (done: (v: unknown) => void) => { if (table === broken) return done({ data: null, count: null, error: { code: '57014' } }); const hit = untold ? [] : rows.filter(r => tests.every(t => t(r))).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)); done(head ? { data: null, count: hit.length, error: null } : { data: hit.slice(0, most).map(r => ({ created_at: r.created_at, verified_at: r.verified_at ?? null, confirmed_at: r.confirmed_at ?? null })), error: null }) },
    }
    return q
  } } as never }
}
const MONDAY = new Date('2027-01-04T08:12:00Z'), help = (created_at: string, over: Partial<Row> = {}): Row => ({ table: 'help_requests', platform: 'ab', status: 'open', created_at, name: 'Ada Person', ...over })

describe('what "too long" means', () => {
  it('counts working days: a request of Friday morning waits too long on Monday only from that hour on', () => {
    expect(promisedSince(MONDAY, 1).toISOString()).toBe('2027-01-01T08:12:00.000Z'); expect(promisedSince(MONDAY, 2).toISOString()).toBe('2026-12-31T08:12:00.000Z'); expect(promisedSince(new Date('2027-01-06T08:12:00Z'), 1).toISOString()).toBe('2027-01-05T08:12:00.000Z')
  })
  it('every kind of person who waits has the promise of its own page', () => {
    expect(Object.keys(PROMISED_DAYS).sort()).toEqual(WAITING_RECORDS.filter(k => k !== 'scholarships').sort())
    const says = (f: string) => readFileSync(f, 'utf8')
    expect(says('app/get-help/page.tsx')).toContain('within one working day'); expect(says('app/contact/page.tsx')).toContain('within 2 business days'); expect(says('app/jobs/hire-talent/HireTalentClient.tsx')).toContain('within 2 working days')
    expect(says('app/jobs/find-work/FindWorkClient.tsx')).toContain('within 5 working days'); expect(says('lib/network-emails.ts')).toContain('within 5 working days'); expect(says('app/jobs/post-a-job/PostAJobClient.tsx')).toContain('within 24 hours')
    expect([PROMISED_DAYS.helpAb, PROMISED_DAYS.contactEt, PROMISED_DAYS.briefs, PROMISED_DAYS.candidates, PROMISED_DAYS.firms, PROMISED_DAYS.jobs]).toEqual([1, 2, 2, 5, 5, 1])
  })
})

describe('the letter', () => {
  const rows = [help('2026-09-20T10:00:00Z'), help('2026-12-30T10:00:00Z'), help('2027-01-03T10:00:00Z'), help('2026-12-10T10:00:00Z', { platform: 'et' }), help('2026-08-01T10:00:00Z', { status: 'closed' }), { table: 'jobs', status: 'pending_approval', created_at: '2026-12-31T20:13:00Z' }, { table: 'job_seeker_registrations', status: 'pending_review', created_at: '2026-12-29T10:00:00Z' }]
  it('names those who wait too long, the longest first, in numbers and days, and nobody by name', async () => {
    const d = db(rows); expect(await runWaitingReminder(d.db, MONDAY)).toEqual({ kind: 'sent', late: 4, unread: 0 })
    const { mail, key } = H.sent[0]; expect([mail.to, mail.subject, key]).toEqual(['team@example.com', '4 wait longer than we promised, the longest since 20 Sept 2026', 'waiting-reminder/2027-01-04'])
    expect(mail.text.split('\n').filter(l => l.startsWith('- '))).toEqual(['- 2 help requests on Accounting Body, the oldest since 20 Sept 2026 (we say: one working day)', '- 1 help request on EthioTax, since 10 Dec 2026 (we say: one working day)', '- 1 job to approve, since 31 Dec 2026 (we say: 24 hours)'])
    for (const form of [mail.text, mail.html]) { expect(form).not.toContain('Ada'); expect(form).not.toMatch(/https?:\/\//) }
    expect(d.asked.every(c => /^created_at(?:, (?:verified|confirmed|reviewed|updated|started)_at)?$/.test(c))).toBe(true); expect(H.told).toEqual([])
  })
  it('IM2: the days count from the moment the page names: the address confirmed, or else the day of the form; a listing\'s 24 hours are hours', async () => {
    const person = (created_at: string, verified_at: string | null): Row => ({ table: 'job_seeker_registrations', status: 'pending_review', created_at, verified_at })
    expect((await overdueNow(db([person('2026-12-01T10:00:00Z', '2026-12-31T10:00:00Z')]).db, MONDAY)).late).toEqual([])
    expect((await overdueNow(db([person('2026-12-01T10:00:00Z', '2026-12-20T10:00:00Z'), person('2026-12-05T10:00:00Z', null)]).db, MONDAY)).late).toEqual([{ kind: 'candidates', count: 2, since: '2026-12-05T10:00:00.000Z' }])
    const member: Row = { table: 'firms_applications', status: 'pending', created_at: '2026-11-01T10:00:00Z', confirmed_at: '2026-12-10T10:00:00Z' }; const firm = await overdueNow(db([member]).db, MONDAY)
    expect(firm.late).toEqual([{ kind: 'firms', count: 1, since: '2026-12-10T10:00:00.000Z' }]); expect(reminderLetter(firm.late, [])?.text).toContain('(we say to members: 5 working days)')
    const listing = (created_at: string): Row => ({ table: 'jobs', status: 'pending_approval', created_at }); for (const [at, late] of [['2027-01-01T10:00:00Z', 1], ['2027-01-03T08:00:00Z', 1], ['2027-01-03T09:00:00Z', 0]] as const) expect((await overdueNow(db([listing(at)]).db, MONDAY)).late.map(l => l.count)).toEqual(late ? [1] : [])
  })
  it('is not sent when nobody waits too long, on a Saturday or Sunday, or twice on one day', async () => {
    expect(await runWaitingReminder(db([help('2027-01-03T10:00:00Z')]).db, MONDAY)).toEqual({ kind: 'nobody' }); for (const day of ['2027-01-02', '2027-01-03']) expect(await runWaitingReminder(db(rows).db, new Date(`${day}T08:12:00Z`))).toEqual({ kind: 'rest-day' }); expect(H.sent).toEqual([])
    await runWaitingReminder(db(rows).db, MONDAY); expect((await runWaitingReminder(db(rows).db, MONDAY)).kind).toBe('sent'); expect(H.sent).toHaveLength(1)
  })
  it('a kind that could not be read is said, never left out; a letter that did not go is a failed run', async () => {
    const d = db(rows, WAITING_TABLE.jobs); expect((await overdueNow(d.db, MONDAY)).unread).toEqual(['jobs', 'untoldJobs']); expect(await runWaitingReminder(d.db, MONDAY)).toEqual({ kind: 'sent', late: 3, unread: 2 })
    expect(H.sent[0].mail.text).toContain('- Could not be read just now: jobs to approve'); expect(H.told).toEqual(['waiting reminder could not read everything (jobs)'])
    expect(reminderLetter([], ['helpAb'])?.subject).toBe('Who waits could not be read this morning'); expect(reminderLetter([{ kind: 'helpAb', count: 1, since: '2026-09-20T10:00:00Z' }], [])?.subject).toBe('One waits longer than we promised, since 20 Sept 2026')
    H.refuse = true; expect(await runWaitingReminder(db(rows).db, MONDAY)).toEqual({ kind: 'not-sent' })
  })
  it('only the timetable\'s own key starts it', async () => {
    const { GET } = await import('@/app/api/cron/waiting-reminder/route'), ask = (key?: string) => GET(new NextRequest('https://x/api/cron/waiting-reminder', key ? { headers: { authorization: `Bearer ${key}` } } : undefined))
    vi.stubEnv('CRON_SECRET', ''); expect((await ask('a')).status).toBe(503); vi.stubEnv('CRON_SECRET', 'right'); expect([(await ask()).status, (await ask('wrong')).status]).toEqual([401, 401])
  })
})
