// W2-1: the steps before a send (the draft, the test, the start), against a small stand-in for the two tables.
import { beforeAll, describe, expect, it } from 'vitest'
import { ISSUE_BATCH, ISSUE_DAY_ALLOWANCE, OWNER_STATEMENT_AT, countConfirmed, countOnStatement, countPressed, countUnproven, dayLoad, isIssueId, issueHash, readIssue, saveIssueDraft, sendIssueBatch, startIssue, stopIssue, testIssue, type IssueMailer, type IssueRow } from './newsletter-send'

beforeAll(() => { process.env.JWT_SECRET ??= 'a-made-up-secret-for-this-test-only-0123456789' })

import { NO_PAUSE, U, mailer as kitMailer, people, store, type Row } from './newsletter-testkit'

const mailer = (refuse = false) => kitMailer(() => refuse)
const NOW = new Date('2026-12-31T05:00:00Z')


// The fingerprint of the words that the tests' issue holds: what the asking screen shows.
const SEEN = issueHash('ab', 'S', 'T')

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
    expect(m.sent.map(e => [e.to, e.subject, e.key])).toEqual([['team@example.org', '[TEST] S', undefined]])
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'tested', tested_at: '2026-12-31T05:00:00.000Z' })
  })
  it('notes nothing when the e-mail did not go, when there is no such draft, or when the sending has begun', async () => {
    const s = store({ newsletter_sends: [draft()] })
    expect(await testIssue({ supabase: s.supabase, resend: mailer(true).resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'send-failed' })
    expect(s.data.newsletter_sends[0].state).toBe('draft')
    expect(await testIssue({ supabase: s.supabase, resend: mailer().resend, id: U + '0999', to: 't@example.org' })).toEqual({ kind: 'not-a-draft' })
    for (const state of ['sending', 'sent']) { const m = mailer(); expect(await testIssue({ supabase: store({ newsletter_sends: [draft({ state })] }).supabase, resend: m.resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'not-a-draft' }); expect(m.sent).toHaveLength(0) }
    expect(await testIssue({ supabase: store({ newsletter_sends: [draft()] }, { table: 'newsletter_sends', on: 'read' }).supabase, resend: mailer().resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'send-failed' })
    // The test went out and the note could not be written: said as such, so that the team sends it again.
    const m = mailer()
    expect(await testIssue({ supabase: store({ newsletter_sends: [draft()] }, { table: 'newsletter_sends', on: 'write' }).supabase, resend: m.resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'not-noted' })
    expect(m.sent).toHaveLength(1)
  })
  it('words that were changed while the test went out stay a draft', async () => {
    const s = store({ newsletter_sends: [draft()] })
    const resend: IssueMailer = { emails: { send: async () => { s.data.newsletter_sends[0].body_hash = issueHash('ab', 'S', 'other'); return { data: { id: 'x' }, error: null } } } }
    expect(await testIssue({ supabase: s.supabase, resend, id: U + '0901', to: 't@example.org' })).toEqual({ kind: 'changed' })
    expect(s.data.newsletter_sends[0].state).toBe('draft')
  })
})

describe('the start', () => {
  const tested = (over: Row = {}) => ({ id: U + '0901', platform: 'ab', subject: 'S', body: 'T', body_hash: issueHash('ab', 'S', 'T'), state: 'tested', tested_at: '2026-12-31T04:00:00Z', total: 0, sent: 0, failed: 0, cursor: null, started_at: null, finished_at: null, ...over })
  it('counts the confirmed subscribers of the issue\'s site now and begins', async () => {
    const s = store({ newsletter_sends: [tested()], email_subscribers: [...people(3), ...people(5, 'et'), { id: U + '0777', email: 'gone@example.org', platform: 'ab', status: 'unsubscribed' }] })
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'started', total: 3 })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sending', total: 3, started_at: '2026-12-31T05:00:00.000Z' })
  })
  it('does not begin for words that were not tested, for nobody, over the allowance, or beside another send to the same site', async () => {
    for (const row of [tested({ state: 'draft' }), tested({ state: 'sending', started_at: 'x' }), tested({ state: 'sent' }), tested({ body: 'changed behind the test' })]) expect(await startIssue({ supabase: store({ newsletter_sends: [row], email_subscribers: people(3) }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ email_subscribers: people(3) }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested()], email_subscribers: people(3, 'et') }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'nobody' })
    // Words that were not tested are told so first, whatever the list's size.
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested({ state: 'draft' })], email_subscribers: people(ISSUE_DAY_ALLOWANCE + 1) }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested({ state: 'draft' })] }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    const over = store({ newsletter_sends: [tested()], email_subscribers: people(ISSUE_DAY_ALLOWANCE + 1) })
    expect(await startIssue({ supabase: over.supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'over-allowance', total: ISSUE_DAY_ALLOWANCE + 1, sentToday: 0 })
    expect(over.data.newsletter_sends[0].state).toBe('tested')
    const beside = store({ newsletter_sends: [tested(), { id: U + '0902', platform: 'et', state: 'sent', total: ISSUE_DAY_ALLOWANCE - 2, sent: ISSUE_DAY_ALLOWANCE - 2, started_at: '2026-12-30T06:00:00Z' }], email_subscribers: people(3) })
    expect(await startIssue({ supabase: beside.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'over-allowance', total: 3, sentToday: ISSUE_DAY_ALLOWANCE - 2 })
    const running = store({ newsletter_sends: [tested(), { id: U + '0902', platform: 'ab', state: 'sending', total: 3, sent: 0, started_at: '2026-12-31T04:59:00Z' }], email_subscribers: people(3) })
    expect(await startIssue({ supabase: running.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'another-running' })
    expect(running.data.newsletter_sends[0].state).toBe('tested')
  })
  it('the day holds what went out in the last 24 hours and what a running send still owes, on both sites', async () => {
    const s = store({ newsletter_sends: [{ id: 'a', state: 'sent', total: 40, sent: 40, started_at: '2026-12-30T04:59:59Z' }, { id: 'b', state: 'sent', total: 9, sent: 7, started_at: '2026-12-30T05:00:00Z' }, { id: 'c', state: 'sent', total: 5, sent: 5, started_at: '2026-12-31T04:00:00Z' }, { id: 'd', state: 'sending', total: 30, sent: 4, started_at: '2026-12-31T04:30:00Z' }, { id: 'e', state: 'tested', total: 0, sent: 0, started_at: null }] })
    expect(await dayLoad(s.supabase, NOW)).toBe(7 + 5 + 30)
    expect(await dayLoad(store({}, { table: 'newsletter_sends', on: 'read' }).supabase, NOW)).toBeNull()
  })
  it('NL4: a send that is still running counts whole whenever it began, and once', async () => {
    // Begun three days ago and not ended: its rest may go out today.
    const old = store({ newsletter_sends: [{ id: 'a', state: 'sending', total: 50, sent: 20, started_at: '2026-12-28T05:00:00Z' }, { id: 'b', state: 'sent', total: 6, sent: 6, started_at: '2026-12-31T04:00:00Z' }, { id: 'c', state: 'sent', total: 9, sent: 9, started_at: '2026-12-28T05:00:00Z' }] })
    expect(await dayLoad(old.supabase, NOW)).toBe(50 + 6)
    // Begun today and running: it is in both readings and counts once.
    expect(await dayLoad(store({ newsletter_sends: [{ id: 'a', state: 'sending', total: 50, sent: 20, started_at: '2026-12-31T04:00:00Z' }] }).supabase, NOW)).toBe(50)
    // Either reading failing is a failure: the first alone, and the second alone.
    expect(await dayLoad(store({ newsletter_sends: [{ id: 'a', state: 'sent', total: 5, sent: 5, started_at: '2026-12-31T04:00:00Z' }] }, { table: 'newsletter_sends', on: 'read', times: 1 }).supabase, NOW)).toBeNull()
    expect(await dayLoad(store({ newsletter_sends: [{ id: 'a', state: 'sent', total: 5, sent: 5, started_at: '2026-12-31T04:00:00Z' }] }, { table: 'newsletter_sends', on: 'read', after: 1 }).supabase, NOW)).toBeNull()
  })
  it('NL4: other words on record than the asking screen showed are not sent', async () => {
    const s = store({ newsletter_sends: [tested()], email_subscribers: people(3) })
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: issueHash('ab', 'S', 'older words') })).toEqual({ kind: 'words-moved' })
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: '' })).toEqual({ kind: 'words-moved' })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'tested', total: 0, started_at: null })
    // Untested words are told as untested, whatever the screen named.
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested({ state: 'draft' })], email_subscribers: people(3) }).supabase, id: U + '0901', seen: 'x' })).toEqual({ kind: 'not-tested' })
  })
  it('NL5: the three bases add up: by the confirmation e-mail, by the owner\'s statement, and left out', async () => {
    const row = (n: number, over: Row) => ({ id: U + '07' + String(n).padStart(2, '0'), email: `s${n}@example.org`, platform: 'ab', status: 'subscribed', last_confirmation_sent_at: null, ...over })
    const s = store({ email_subscribers: [...people(4), row(1, { subscribed_at: '2026-03-01T00:00:00Z' }), row(2, { subscribed_at: '2026-12-31T09:59:59.999Z' }), row(3, { subscribed_at: OWNER_STATEMENT_AT }), row(4, { subscribed_at: '2027-01-01T00:00:00Z' }), row(5, { subscribed_at: '2026-03-01T00:00:00Z', status: 'pending' }), row(6, { subscribed_at: '2026-03-01T00:00:00Z', platform: 'et' })] })
    const [all, said, left] = [await countConfirmed(s.supabase, 'ab'), await countOnStatement(s.supabase, 'ab'), await countUnproven(s.supabase, 'ab')]
    expect([all, said, left]).toEqual([6, 2, 2])
    expect([await countConfirmed(s.supabase, 'et'), await countOnStatement(s.supabase, 'et'), await countUnproven(s.supabase, 'et')]).toEqual([1, 1, 0])
    expect(await countOnStatement(store({}, { table: 'email_subscribers', on: 'read' }).supabase, 'ab')).toBeNull()
  })
  it('NL4: how many of the confirmed pressed the button of the confirmation page', async () => {
    const s = store({ email_subscribers: [...people(3), ...people(2, 'ab', { confirmed_at: '2026-12-31T04:00:00Z' }).map((p, i) => ({ ...p, id: U + '06' + i + '0' })), { id: U + '0700', email: 'x@example.org', platform: 'ab', status: 'unsubscribed', last_confirmation_sent_at: '2026-12-01T10:00:00Z', confirmed_at: '2026-12-02T10:00:00Z' }, { id: U + '0701', email: 'y@example.org', platform: 'ab', status: 'subscribed', last_confirmation_sent_at: null, confirmed_at: '2026-12-02T10:00:00Z' }, ...people(1, 'et', { confirmed_at: '2026-12-31T04:00:00Z' }).map(p => ({ ...p, id: U + '0800' }))] })
    expect([await countConfirmed(s.supabase, 'ab'), await countPressed(s.supabase, 'ab'), await countPressed(s.supabase, 'et')]).toEqual([5, 2, 1])
    expect(await countPressed(store({}, { table: 'email_subscribers', on: 'read' }).supabase, 'ab')).toBeNull()
  })
  it('a send that has just begun on the other site counts with all it set out with', async () => {
    const s = store({ newsletter_sends: [tested(), { id: U + '0902', platform: 'et', state: 'sending', total: ISSUE_DAY_ALLOWANCE - 2, sent: 0, started_at: '2026-12-31T04:59:30Z' }], email_subscribers: people(3) })
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'over-allowance', total: 3, sentToday: ISSUE_DAY_ALLOWANCE - 2 })
  })
  it('a row that says subscribed with no recorded confirmation is not counted and not written to', async () => {
    const s = store({ newsletter_sends: [tested()], email_subscribers: [...people(2), { id: U + '0500', email: 'old@example.org', platform: 'ab', status: 'subscribed', last_confirmation_sent_at: null, subscribed_at: OWNER_STATEMENT_AT }, { id: U + '0501', email: 'older@example.org', platform: 'ab', status: 'subscribed', subscribed_at: '2027-02-01T00:00:00Z' }] }), m = mailer()
    expect([await countConfirmed(s.supabase, 'ab'), await countUnproven(s.supabase, 'ab'), await countUnproven(s.supabase, 'et')]).toEqual([2, 2, 0])
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'started', total: 2 })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: s.supabase, resend: m.resend, issue: await readIssue(s.supabase, U + '0901') as IssueRow })).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org'])
    expect([await countConfirmed(store({}, { table: 'email_subscribers', on: 'read' }).supabase, 'ab'), await countUnproven(store({}, { table: 'email_subscribers', on: 'read' }).supabase, 'ab')]).toEqual([null, null])
  })
  it('says so when the list or the day cannot be read, and begins nothing', async () => {
    for (const table of ['email_subscribers', 'newsletter_sends']) expect(await startIssue({ supabase: store({ newsletter_sends: [tested()], email_subscribers: people(3) }, { table, on: 'read' }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'server-error' })
    const s = store({ newsletter_sends: [tested()], email_subscribers: people(3) }, { table: 'newsletter_sends', on: 'write' })
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'server-error' })
  })
})

describe('from the draft to the last e-mail', () => {
  it('a draft, its test, the start and two batches reach every confirmed subscriber once', async () => {
    const s = store({ email_subscribers: [...people(53), ...people(4, 'et')] }), m = mailer()
    const made = await saveIssueDraft({ supabase: s.supabase, id: null, platform: 'ab', subject: 'This week', text: 'Hello.' })
    if (made.kind !== 'saved') throw new Error('not saved')
    expect(await startIssue({ supabase: s.supabase, id: made.id, seen: made.hash })).toEqual({ kind: 'not-tested' })
    expect(await testIssue({ supabase: s.supabase, resend: m.resend, id: made.id, to: 'team@example.org' })).toEqual({ kind: 'tested' })
    expect(made.hash).toBe(issueHash('ab', 'This week', 'Hello.'))
    expect(await startIssue({ supabase: s.supabase, id: made.id, seen: made.hash, now: NOW })).toEqual({ kind: 'started', total: 53 })
    const step = async () => sendIssueBatch({ pause: NO_PAUSE, supabase: s.supabase, resend: m.resend, issue: await readIssue(s.supabase, made.id) as IssueRow, now: NOW })
    expect(await step()).toEqual({ kind: 'more', sent: ISSUE_BATCH, failed: 0 })
    expect(await step()).toEqual({ kind: 'more', sent: 2 * ISSUE_BATCH, failed: 0 })
    expect(await step()).toEqual({ kind: 'done', sent: 53, failed: 0 })
    const last = await readIssue(s.supabase, made.id) as IssueRow
    expect(last).toMatchObject({ state: 'sent', total: 53, sent: 53, failed: 0, finished_at: '2026-12-31T05:00:00.000Z' })
    expect(await step()).toEqual({ kind: 'not-sending' })
    const real = m.sent.filter(e => e.key)
    expect(real).toHaveLength(53)
    expect(new Set(real.map(e => e.to)).size).toBe(53)
    expect(real.every(e => e.to.endsWith('@example.org') && e.subject === 'This week')).toBe(true)
    expect(await saveIssueDraft({ supabase: s.supabase, id: made.id, platform: 'ab', subject: 'Changed', text: 'after' })).toEqual({ kind: 'not-a-draft' })
  })
})

describe('stopping a send', () => {
  it('ends a send that has begun with the numbers it reached, and nothing else', async () => {
    const row = (state: string) => ({ id: U + '0901', platform: 'ab', subject: 'S', body: 'T', body_hash: 'h', state, total: 60, sent: 20, failed: 1, cursor: U + '0020', started_at: '2026-12-31T04:00:00Z', finished_at: null })
    const s = store({ newsletter_sends: [row('sending')], email_subscribers: people(60) }), m = mailer()
    expect(await stopIssue({ supabase: s.supabase, id: U + '0901', now: NOW })).toEqual({ kind: 'stopped', sent: 20, total: 60 })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sent', sent: 20, failed: 1, finished_at: '2026-12-31T05:00:00.000Z', stopped_at: '2026-12-31T05:00:00.000Z' })
    // NL4: asked again, it answers with the numbers as they stand now (an e-mail on its way at the stop was counted since).
    s.data.newsletter_sends[0].sent = 21
    expect(await stopIssue({ supabase: s.supabase, id: U + '0901' })).toEqual({ kind: 'stopped', sent: 21, total: 60 })
    expect(s.data.newsletter_sends[0].stopped_at).toBe('2026-12-31T05:00:00.000Z')
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: s.supabase, resend: m.resend, issue: await readIssue(s.supabase, U + '0901') as IssueRow })).toEqual({ kind: 'not-sending' })
    expect(m.asked).toHaveLength(0)
    // The look at a send that was not stopped by this call failing is told as a fault, not as 'not being sent'.
    expect(await stopIssue({ supabase: store({ newsletter_sends: [{ ...row('sent'), stopped_at: 'x' }] }, { table: 'newsletter_sends', on: 'read' }).supabase, id: U + '0901' })).toEqual({ kind: 'server-error' })
    // A send that ran to its end was not stopped: it holds no stop time, and is told as not being sent.
    for (const state of ['draft', 'tested', 'sent']) expect(await stopIssue({ supabase: store({ newsletter_sends: [row(state)] }).supabase, id: U + '0901' })).toEqual({ kind: 'not-sending' })
    expect(await stopIssue({ supabase: store({ newsletter_sends: [row('sending')] }, { table: 'newsletter_sends', on: 'write' }).supabase, id: U + '0901' })).toEqual({ kind: 'server-error' })
  })
})
