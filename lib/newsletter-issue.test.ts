// W2-1: the steps before a send (the draft, the test, the start), against a small stand-in for the two tables.
import { beforeAll, describe, expect, it } from 'vitest'
import { ISSUE_BATCH, ISSUE_DAY_ALLOWANCE, OWNER_STATEMENT_AT, countConfirmed, countOnStatement, countPressed, hoursLoad, countUnproven, dayLoad, isIssueId, issueHash, readIssue, saveIssueDraft, sendIssueBatch, startIssue, stopIssue, testIssue, type IssueMailer, type IssueRow } from './newsletter-send'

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
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'started', total: 3, now: 3 })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sending', total: 3, started_at: '2026-12-31T05:00:00.000Z' })
  })
  it('does not begin for words that were not tested, for nobody, over the allowance, or beside another send to the same site', async () => {
    for (const row of [tested({ state: 'draft' }), tested({ state: 'sending', started_at: 'x' }), tested({ state: 'sent' }), tested({ body: 'changed behind the test' })]) expect(await startIssue({ supabase: store({ newsletter_sends: [row], email_subscribers: people(3) }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ email_subscribers: people(3) }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested()], email_subscribers: people(3, 'et') }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'nobody' })
    // Words that were not tested are told so first, whatever the list's size.
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested({ state: 'draft' })], email_subscribers: people(ISSUE_DAY_ALLOWANCE + 1) }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    expect(await startIssue({ supabase: store({ newsletter_sends: [tested({ state: 'draft' })] }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'not-tested' })
    // NL6: an issue of ANY size begins while the 24 hours have room for one e-mail; it says how many fit now.
    const large = store({ newsletter_sends: [tested()], email_subscribers: people(ISSUE_DAY_ALLOWANCE + 47) })
    expect(await startIssue({ supabase: large.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'started', total: ISSUE_DAY_ALLOWANCE + 47, now: ISSUE_DAY_ALLOWANCE })
    expect(large.data.newsletter_sends[0]).toMatchObject({ state: 'sending', total: ISSUE_DAY_ALLOWANCE + 47 })
    const hour = (sent: number) => [{ issue_id: U + '0902', hour: '2026-12-30T06:00:00.000Z', sent }]
    const beside = store({ newsletter_sends: [tested()], email_subscribers: people(3), newsletter_send_hours: hour(ISSUE_DAY_ALLOWANCE - 2) })
    expect(await startIssue({ supabase: beside.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'started', total: 3, now: 2 })
    // The 24 hours are full: nothing begins, and the answer says when room begins to return.
    const full = store({ newsletter_sends: [tested()], email_subscribers: people(3), newsletter_send_hours: hour(ISSUE_DAY_ALLOWANCE) })
    expect(await startIssue({ supabase: full.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'no-room', back: '2026-12-31T07:00:00.000Z' })
    expect(full.data.newsletter_sends[0]).toMatchObject({ state: 'tested', started_at: null })
    expect((await startIssue({ supabase: store({ newsletter_sends: [tested()], email_subscribers: people(3), newsletter_send_hours: hour(ISSUE_DAY_ALLOWANCE + 9) }).supabase, id: U + '0901', seen: SEEN, now: NOW })).kind).toBe('no-room')
    const running = store({ newsletter_sends: [tested(), { id: U + '0902', platform: 'ab', state: 'sending', total: 3, sent: 0, started_at: '2026-12-31T04:59:00Z' }], email_subscribers: people(3) })
    expect(await startIssue({ supabase: running.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'another-running' })
    expect(running.data.newsletter_sends[0].state).toBe('tested')
  })
  it('NL6: the load is what went in the last 24 hours by the clock hours, the hour at the edge kept whole, on both sites', async () => {
    // NOW is 05:00. An hour counts from its beginning for 25 hours: 05:00 yesterday still counts, 04:00 yesterday does not.
    const hours = [{ issue_id: 'a', hour: '2026-12-30T04:00:00.000Z', sent: 40 }, { issue_id: 'a', hour: '2026-12-30T05:00:00.000Z', sent: 7 }, { issue_id: 'b', hour: '2026-12-31T04:00:00.000Z', sent: 5 }, { issue_id: 'c', hour: '2026-12-31T05:00:00.000Z', sent: 4 }]
    const s = store({ newsletter_send_hours: hours })
    expect(await hoursLoad(s.supabase, NOW)).toEqual({ load: 7 + 5 + 4, back: '2026-12-31T06:00:00.000Z' })
    expect(await dayLoad(s.supabase, NOW)).toBe(16)
    // Half an hour later the same hours count; at 06:00 the hour of 05:00 yesterday has gone.
    expect((await hoursLoad(s.supabase, new Date('2026-12-31T05:59:59Z')))?.load).toBe(16)
    expect(await hoursLoad(s.supabase, new Date('2026-12-31T06:00:00Z'))).toEqual({ load: 9, back: '2027-01-01T05:00:00.000Z' })
    // Nothing counted: no load, and no time to wait for. An hour with nothing in it gives no time either.
    expect(await hoursLoad(store({}).supabase, NOW)).toEqual({ load: 0, back: null })
    expect(await hoursLoad(store({ newsletter_send_hours: [{ issue_id: 'a', hour: '2026-12-31T01:00:00.000Z', sent: 0 }] }).supabase, NOW)).toEqual({ load: 0, back: null })
  })
  it('NL6: the time named is the one at which the load has fallen below the allowance', async () => {
    const hours = (rows: [string, number][]) => store({ newsletter_send_hours: rows.map(([hour, sent], i) => ({ issue_id: 'i' + i, hour, sent })) }).supabase
    // 100 counted (two sends at once passed the allowance): the first hour's end frees 30 and leaves 70, which is below 80.
    expect(await hoursLoad(hours([['2026-12-30T09:00:00.000Z', 30], ['2026-12-30T15:00:00.000Z', 70]]), NOW)).toEqual({ load: 100, back: '2026-12-31T10:00:00.000Z' })
    // 100 counted, 15 then 85: the first hour's end leaves 85, still full: room returns only when the SECOND hour ends.
    expect(await hoursLoad(hours([['2026-12-30T09:00:00.000Z', 15], ['2026-12-30T15:00:00.000Z', 85]]), NOW)).toEqual({ load: 100, back: '2026-12-31T16:00:00.000Z' })
    // Exactly the allowance in one hour: its end. Two rows of one hour (two issues) count as that hour.
    expect((await hoursLoad(hours([['2026-12-30T09:00:00.000Z', 40], ['2026-12-30T09:00:00.000Z', 40], ['2026-12-30T20:00:00.000Z', 5]]), NOW))?.back).toBe('2026-12-31T10:00:00.000Z')
    // 100 counted, 20 then 80: the first hour's end leaves exactly the allowance, which is still no room: the second hour's end.
    expect((await hoursLoad(hours([['2026-12-30T09:00:00.000Z', 20], ['2026-12-30T15:00:00.000Z', 80]]), NOW))?.back).toBe('2026-12-31T16:00:00.000Z')
    // Two issues in ONE hour are that hour's whole: 50 and 50 at nine, 30 at three: nine's end frees 100 and leaves 30.
    expect(await hoursLoad(hours([['2026-12-30T09:00:00.000Z', 50], ['2026-12-30T09:00:00.000Z', 50], ['2026-12-30T15:00:00.000Z', 30]]), NOW)).toEqual({ load: 130, back: '2026-12-31T10:00:00.000Z' })
    // Room is there: the time says when it begins to grow (the oldest hour's end); nothing counted: no time.
    expect((await hoursLoad(hours([['2026-12-30T09:00:00.000Z', 10], ['2026-12-30T20:00:00.000Z', 5]]), NOW))?.back).toBe('2026-12-31T10:00:00.000Z')
    expect(await hoursLoad(hours([]), NOW)).toEqual({ load: 0, back: null })
  })
  it('NL6: e-mails of a send from before the hours were kept count too, once; a failed read is never room', async () => {
    // An issue begun in the last day says 30 sent and its hours say 12: the other 18 went before the hours were kept.
    const s = store({ newsletter_sends: [{ id: 'a', state: 'sent', total: 30, sent: 30, started_at: '2026-12-30T20:00:00Z' }, { id: 'old', state: 'sent', total: 9, sent: 9, started_at: '2026-12-29T20:00:00Z' }, { id: 'c', state: 'sending', total: 50, sent: 6, started_at: '2026-12-31T04:00:00Z' }], newsletter_send_hours: [{ issue_id: 'a', hour: '2026-12-30T21:00:00.000Z', sent: 12 }, { issue_id: 'c', hour: '2026-12-31T04:00:00.000Z', sent: 6 }] })
    expect((await hoursLoad(s.supabase, NOW))?.load).toBe(12 + 18 + 6)
    // Hours that say more than the row (a fault between the count and the place) are never taken off the load.
    expect((await hoursLoad(store({ newsletter_sends: [{ id: 'a', state: 'sending', total: 30, sent: 3, started_at: '2026-12-31T04:00:00Z' }, { id: 'b', state: 'sent', total: 4, sent: 4, started_at: '2026-12-31T04:00:00Z' }], newsletter_send_hours: [{ issue_id: 'a', hour: '2026-12-31T04:00:00.000Z', sent: 5 }, { issue_id: 'b', hour: '2026-12-31T04:00:00.000Z', sent: 4 }] }).supabase, NOW))?.load).toBe(9)
    // A running send counts what went, not all it set out with.
    expect((await hoursLoad(store({ newsletter_sends: [{ id: 'c', state: 'sending', total: 50, sent: 0, started_at: '2026-12-31T04:59:00Z' }] }).supabase, NOW))?.load).toBe(0)
    for (const table of ['newsletter_send_hours', 'newsletter_sends']) expect(await hoursLoad(store({}, { table, on: 'read' }).supabase, NOW)).toBeNull()
    expect(await dayLoad(store({}, { table: 'newsletter_send_hours', on: 'read' }).supabase, NOW)).toBeNull()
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
  it('a row that says subscribed with no recorded confirmation is not counted and not written to', async () => {
    const s = store({ newsletter_sends: [tested()], email_subscribers: [...people(2), { id: U + '0500', email: 'old@example.org', platform: 'ab', status: 'subscribed', last_confirmation_sent_at: null, subscribed_at: OWNER_STATEMENT_AT }, { id: U + '0501', email: 'older@example.org', platform: 'ab', status: 'subscribed', subscribed_at: '2027-02-01T00:00:00Z' }] }), m = mailer()
    expect([await countConfirmed(s.supabase, 'ab'), await countUnproven(s.supabase, 'ab'), await countUnproven(s.supabase, 'et')]).toEqual([2, 2, 0])
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: SEEN, now: NOW })).toEqual({ kind: 'started', total: 2, now: 2 })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: s.supabase, resend: m.resend, issue: await readIssue(s.supabase, U + '0901') as IssueRow })).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org'])
    expect([await countConfirmed(store({}, { table: 'email_subscribers', on: 'read' }).supabase, 'ab'), await countUnproven(store({}, { table: 'email_subscribers', on: 'read' }).supabase, 'ab')]).toEqual([null, null])
  })
  it('says so when the list or the day cannot be read, and begins nothing', async () => {
    for (const table of ['email_subscribers', 'newsletter_sends', 'newsletter_send_hours']) expect(await startIssue({ supabase: store({ newsletter_sends: [tested()], email_subscribers: people(3) }, { table, on: 'read' }).supabase, id: U + '0901', seen: SEEN })).toEqual({ kind: 'server-error' })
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
    expect(await startIssue({ supabase: s.supabase, id: made.id, seen: made.hash, now: NOW })).toEqual({ kind: 'started', total: 53, now: 53 })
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
    // NL7: an e-mail was on its way when the team stopped: a stopped send keeps no subscriber's id.
    const s = store({ newsletter_sends: [{ ...row('sending'), pending_id: U + '0021', pending_at: '2026-12-31T04:59:00Z' }], email_subscribers: people(60) }), m = mailer()
    expect(await stopIssue({ supabase: s.supabase, id: U + '0901', now: NOW })).toEqual({ kind: 'stopped', sent: 20, total: 60 })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sent', sent: 20, failed: 1, finished_at: '2026-12-31T05:00:00.000Z', stopped_at: '2026-12-31T05:00:00.000Z', pending_id: null, pending_at: null })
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
