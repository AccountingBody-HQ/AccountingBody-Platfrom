// W2-1: the steps before a send (the draft, the test, the start), against a small stand-in for the two tables.
import { beforeAll, describe, expect, it } from 'vitest'
import { ISSUE_DAY_ALLOWANCE, isIssueId, issueHash, readIssue, saveIssueDraft, sendIssueBatch, sentInLastDay, startIssue, testIssue, type IssueMailer, type IssueRow } from './newsletter-send'

beforeAll(() => { process.env.JWT_SECRET ??= 'a-made-up-secret-for-this-test-only-0123456789' })

type Row = Record<string, unknown>
/** Two tables in memory that answer the few questions the library asks, in the mail of the real client. */
function store(tables: { newsletter_sends?: Row[]; email_subscribers?: Row[] }, fail: { table?: string; on?: 'read' | 'write'; code?: string } = {}) {
  const data: Record<string, Row[]> = { newsletter_sends: tables.newsletter_sends ?? [], email_subscribers: tables.email_subscribers ?? [] }
  let made = 0
  const from = (table: string) => {
    const tests: ((r: Row) => boolean)[] = []
    let mode: 'read' | 'update' | 'insert' = 'read', change: Row = {}, most = Infinity, single = false, head = false, sorted = false
    const run = () => {
      const broken = fail.table === table && fail.on === (mode === 'read' ? 'read' : 'write')
      if (broken) return { data: null, count: null, error: { code: fail.code ?? '57014' } }
      if (mode === 'insert') { const row = { id: `00000000-0000-4000-8000-0000000009${String(++made).padStart(2, '0')}`, total: 0, sent: 0, failed: 0, cursor: null, started_at: null, finished_at: null, ...change }; data[table].push(row); return { data: [row], error: null } }
      let rows = data[table].filter(r => tests.every(t => t(r)))
      if (mode === 'update') {
        if (table === 'newsletter_sends' && change.state === 'sending' && rows.some(r => data[table].some(o => o !== r && o.state === 'sending' && o.platform === r.platform))) return { data: null, error: { code: '23505' } }
        rows.forEach(r => Object.assign(r, change)); return { data: rows, error: null }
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
      gt: (k: string, v: string) => { tests.push(r => String(r[k]) > v); return q }, gte: (k: string, v: string) => { tests.push(r => r[k] != null && String(r[k]) >= v); return q },
      order: () => { sorted = true; return q }, limit: (n: number) => { most = n; return q }, maybeSingle: () => { single = true; return q },
      then: (done: (v: unknown) => void) => done(run()),
    }
    return q
  }
  return { supabase: { from } as never, data }
}
function mailer(refuse = false): { resend: IssueMailer; sent: { to: string; subject: string; key?: string }[] } {
  const sent: { to: string; subject: string; key?: string }[] = []
  return { sent, resend: { emails: { send: async (m, o) => { if (refuse) return { data: null, error: { name: 'x', statusCode: 422 } }; sent.push({ to: m.to, subject: m.subject, key: o?.idempotencyKey }); return { data: { id: 'x' }, error: null } } } } }
}
const U = '00000000-0000-4000-8000-00000000'
const people = (n: number, platform = 'ab') => Array.from({ length: n }, (_, i) => ({ id: U + String(i + 1).padStart(4, '0'), email: `p${i + 1}@example.org`, platform, status: 'subscribed' }))
const NOW = new Date('2026-12-31T05:00:00Z')

const NO_PAUSE = async () => {}

describe('the draft', () => {
  it('keeps clean words as a draft with their fingerprint, and refuses words that are no issue', async () => {
    const s = store({})
    const made = await saveIssueDraft({ supabase: s.supabase, id: null, platform: 'et', subject: ' This  week ', text: 'Hello.\r\n' })
    expect(made.kind).toBe('saved')
    expect(s.data.newsletter_sends[0]).toMatchObject({ platform: 'et', subject: 'This week', body: 'Hello.', state: 'draft', tested_at: null, body_hash: issueHash('et', 'This week', 'Hello.') })
    for (const bad of [{ platform: 'xx', subject: 'S', text: 'T' }, { platform: 'ab', subject: '', text: 'T' }, { platform: 'ab', subject: 'S', text: ' ' }, { platform: 'ab', subject: 'S', text: 7 }]) expect(await saveIssueDraft({ supabase: s.supabase, id: null, ...bad })).toEqual({ kind: 'bad-words' })
    expect(s.data.newsletter_sends).toHaveLength(1)
  })
  it('changed words are a draft again, and words cannot be changed once the sending has begun', async () => {
    const id = U + '0901'
    for (const [state, kind] of [['draft', 'saved'], ['tested', 'saved'], ['sending', 'not-a-draft'], ['sent', 'not-a-draft']] as const) {
      const s = store({ newsletter_sends: [{ id, platform: 'ab', subject: 'Old', body: 'Old', body_hash: 'old', state, tested_at: '2026-12-30T00:00:00Z' }] })
      expect((await saveIssueDraft({ supabase: s.supabase, id, platform: 'ab', subject: 'New', text: 'New' })).kind).toBe(kind)
      expect(s.data.newsletter_sends[0]).toMatchObject(kind === 'saved' ? { subject: 'New', state: 'draft', tested_at: null, body_hash: issueHash('ab', 'New', 'New') } : { subject: 'Old', state, body_hash: 'old' })
    }
    expect(await saveIssueDraft({ supabase: store({}).supabase, id: U + '0999', platform: 'ab', subject: 'S', text: 'T' })).toEqual({ kind: 'not-a-draft' })
    expect(await saveIssueDraft({ supabase: store({}, { table: 'newsletter_sends', on: 'write' }).supabase, id: null, platform: 'ab', subject: 'S', text: 'T' })).toEqual({ kind: 'server-error' })
  })
  it('an id is an id', () => {
    expect([isIssueId(U + '0001'), isIssueId('x'), isIssueId(U + '0001 '), isIssueId(null), isIssueId(U.toUpperCase() + '000A')]).toEqual([true, false, false, false, false])
  })
})

describe('the test', () => {
  const draft = (over: Row = {}) => ({ id: U + '0901', platform: 'ab', subject: 'S', body: 'T', body_hash: issueHash('ab', 'S', 'T'), state: 'draft', tested_at: null, ...over })
  it('sends the kept words to the one address and notes that they were tested', async () => {
    const s = store({ newsletter_sends: [draft()], email_subscribers: people(3) }), m = mailer()
    expect(await testIssue({ supabase: s.supabase, resend: m.resend, id: U + '0901', to: 'team@example.org', now: NOW })).toEqual({ kind: 'tested' })
    expect(m.sent).toEqual([{ to: 'team@example.org', subject: '[TEST] S', key: undefined }])
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'tested', tested_at: '2026-12-31T05:00:00.000Z' })
  })
  it('notes nothing when the e-mail did not go, when there is no such draft, or when the sending has begun', async () => {
    const s = store({ newsletter_sends: [draft()] })
    expect(await testIssue({ supabase: s.supabase, resend: mailer(true).resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'send-failed' })
    expect(s.data.newsletter_sends[0].state).toBe('draft')
    expect(await testIssue({ supabase: s.supabase, resend: mailer().resend, id: U + '0999', to: 't@example.org' })).toEqual({ kind: 'not-a-draft' })
    for (const state of ['sending', 'sent']) { const m = mailer(); expect(await testIssue({ supabase: store({ newsletter_sends: [draft({ state })] }).supabase, resend: m.resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'not-a-draft' }); expect(m.sent).toHaveLength(0) }
    expect(await testIssue({ supabase: store({ newsletter_sends: [draft()] }, { table: 'newsletter_sends', on: 'read' }).supabase, resend: mailer().resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'server-error' })
  })
  it('words that were changed while the test went out stay a draft', async () => {
    const s = store({ newsletter_sends: [draft()] })
    const resend: IssueMailer = { emails: { send: async () => { s.data.newsletter_sends[0].body_hash = issueHash('ab', 'S', 'other'); return { data: { id: 'x' }, error: null } } } }
    expect(await testIssue({ supabase: s.supabase, resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'not-a-draft' })
    expect(s.data.newsletter_sends[0].state).toBe('draft')
  })
})

describe('the start', () => {
  const tested = (over: Row = {}) => ({ id: U + '0901', platform: 'ab', subject: 'S', body: 'T', body_hash: issueHash('ab', 'S', 'T'), state: 'tested', tested_at: '2026-12-31T04:00:00Z', total: 0, sent: 0, failed: 0, cursor: null, started_at: null, finished_at: null, ...over })
  it('counts the confirmed subscribers of the issue\'s site now and begins', async () => {
    const s = store({ newsletter_sends: [tested()], email_subscribers: [...people(3), ...people(5, 'et'), { id: U + '0777', email: 'gone@example.org', platform: 'ab', status: 'unsubscribed' }] })
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', now: NOW })).toEqual({ kind: 'started', total: 3 })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sending', total: 3, started_at: '2026-12-31T05:00:00.000Z' })
  })
  it('does not begin for words that were not tested, for nobody, over the allowance, or beside another send to the same site', async () => {
    for (const row of [tested({ state: 'draft' }), tested({ state: 'sending', started_at: 'x' }), tested({ state: 'sent' }), tested({ body: 'changed behind the test' })]) expect(await startIssue({ supabase: store({ newsletter_sends: [row], email_subscribers: people(3) }).supabase, id: U + '0901' })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ email_subscribers: people(3) }).supabase, id: U + '0901' })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested()], email_subscribers: people(3, 'et') }).supabase, id: U + '0901' })).toEqual({ kind: 'nobody' })
    // Words that were not tested are told so first, whatever the list's size.
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested({ state: 'draft' })], email_subscribers: people(ISSUE_DAY_ALLOWANCE + 1) }).supabase, id: U + '0901' })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested({ state: 'draft' })] }).supabase, id: U + '0901' })).toEqual({ kind: 'not-tested' })
    const over = store({ newsletter_sends: [tested()], email_subscribers: people(ISSUE_DAY_ALLOWANCE + 1) })
    expect(await startIssue({ supabase: over.supabase, id: U + '0901' })).toEqual({ kind: 'over-allowance', total: ISSUE_DAY_ALLOWANCE + 1, sentToday: 0 })
    expect(over.data.newsletter_sends[0].state).toBe('tested')
    const beside = store({ newsletter_sends: [tested(), { id: U + '0902', platform: 'et', state: 'sent', sent: ISSUE_DAY_ALLOWANCE - 2, started_at: '2026-12-30T06:00:00Z' }], email_subscribers: people(3) })
    expect(await startIssue({ supabase: beside.supabase, id: U + '0901', now: NOW })).toEqual({ kind: 'over-allowance', total: 3, sentToday: ISSUE_DAY_ALLOWANCE - 2 })
    const running = store({ newsletter_sends: [tested(), { id: U + '0902', platform: 'ab', state: 'sending', sent: 0, started_at: '2026-12-31T04:59:00Z' }], email_subscribers: people(3) })
    expect(await startIssue({ supabase: running.supabase, id: U + '0901', now: NOW })).toEqual({ kind: 'another-running' })
    expect(running.data.newsletter_sends[0].state).toBe('tested')
  })
  it('what went out more than a day ago, or was never begun, does not count against the day', async () => {
    const s = store({ newsletter_sends: [{ sent: 40, started_at: '2026-12-30T04:59:59Z' }, { sent: 7, started_at: '2026-12-30T05:00:00Z' }, { sent: 5, started_at: '2026-12-31T04:00:00Z' }, { sent: 99, started_at: null }] })
    expect(await sentInLastDay(s.supabase, NOW)).toBe(12)
    expect(await sentInLastDay(store({}, { table: 'newsletter_sends', on: 'read' }).supabase, NOW)).toBeNull()
  })
  it('says so when the list or the day cannot be read, and begins nothing', async () => {
    for (const table of ['email_subscribers', 'newsletter_sends']) expect(await startIssue({ supabase: store({ newsletter_sends: [tested()], email_subscribers: people(3) }, { table, on: 'read' }).supabase, id: U + '0901' })).toEqual({ kind: 'server-error' })
    const s = store({ newsletter_sends: [tested()], email_subscribers: people(3) }, { table: 'newsletter_sends', on: 'write' })
    expect(await startIssue({ supabase: s.supabase, id: U + '0901' })).toEqual({ kind: 'server-error' })
  })
})

describe('from the draft to the last e-mail', () => {
  it('a draft, its test, the start and two batches reach every confirmed subscriber once', async () => {
    const s = store({ email_subscribers: [...people(53), ...people(4, 'et')] }), m = mailer()
    const made = await saveIssueDraft({ supabase: s.supabase, id: null, platform: 'ab', subject: 'This week', text: 'Hello.' })
    if (made.kind !== 'saved') throw new Error('not saved')
    expect(await startIssue({ supabase: s.supabase, id: made.id })).toEqual({ kind: 'not-tested' })
    expect(await testIssue({ supabase: s.supabase, resend: m.resend, id: made.id, to: 'team@example.org' })).toEqual({ kind: 'tested' })
    expect(await startIssue({ supabase: s.supabase, id: made.id, now: NOW })).toEqual({ kind: 'started', total: 53 })
    const first = await readIssue(s.supabase, made.id) as IssueRow
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: s.supabase, resend: m.resend, issue: first })).toEqual({ kind: 'more', sent: 50, failed: 0 })
    const second = await readIssue(s.supabase, made.id) as IssueRow
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: s.supabase, resend: m.resend, issue: second, now: NOW })).toEqual({ kind: 'done', sent: 53, failed: 0 })
    const last = await readIssue(s.supabase, made.id) as IssueRow
    expect(last).toMatchObject({ state: 'sent', total: 53, sent: 53, failed: 0, finished_at: '2026-12-31T05:00:00.000Z' })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: s.supabase, resend: m.resend, issue: last })).toEqual({ kind: 'not-sending' })
    const real = m.sent.filter(e => e.key)
    expect(real).toHaveLength(53)
    expect(new Set(real.map(e => e.to)).size).toBe(53)
    expect(real.every(e => e.to.endsWith('@example.org') && e.subject === 'This week')).toBe(true)
    expect(await saveIssueDraft({ supabase: s.supabase, id: made.id, platform: 'ab', subject: 'Changed', text: 'after' })).toEqual({ kind: 'not-a-draft' })
  })
})
