// W2-1: one issue of the newsletter to the confirmed subscribers of one site.
import { beforeAll, describe, expect, it } from 'vitest'
import { BUSY_PAUSES_MS, ISSUE_COLUMNS, KEY_ENDED_MS, PENDING_SAFE_MS, audienceRule, CONFIRMED_RULE, OWNER_STATEMENT_AT, ISSUE_BATCH, ISSUE_DAY_ALLOWANCE, ISSUE_PAUSE_MS, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, issueHash, issueHtml, issueParts, issueKey, issuePlain, issueSubject, issueText, readIssue, sendIssueBatch, sendIssueTest, roomNow, type IssueMailer, type IssueRow } from './newsletter-send'
import { verifyUnsubscribeToken } from './newsletter-tokens'
import { AB_CONTACT_BRAND, ET_CONTACT_BRAND } from './contact-brand'

beforeAll(() => { process.env.JWT_SECRET ??= 'a-made-up-secret-for-this-test-only-0123456789' })

import { NO_PAUSE, U, mailer, people, store, type Row } from './newsletter-testkit'

// NL5: the first moment that the owner's statement does NOT cover (a row with no confirmation on record from then on gets nothing).
const AFTER = OWNER_STATEMENT_AT

const issue = (over: Partial<IssueRow> = {}): IssueRow => ({ id: 'issue-1', platform: 'ab', subject: 'This week', body: 'Hello.\n\nhttps://accountingbody.com/jobs', body_hash: 'h', state: 'sending', total: 3, sent: 0, failed: 0, cursor: null, ...over })


describe('the words of an issue', () => {
  it('a subject is one line of at most 150 signs', () => {
    expect(issueSubject('  New  jobs\r\nthis week\t ')).toBe('New jobs this week')
    expect(issueSubject('a' + String.fromCharCode(0x2028) + 'b')).toBe('a b')
    expect([issueSubject(''), issueSubject('   '), issueSubject(7), issueSubject('x'.repeat(ISSUE_SUBJECT_MOST + 1))]).toEqual([null, null, null, null])
    expect(issueSubject('x'.repeat(ISSUE_SUBJECT_MOST))).toHaveLength(ISSUE_SUBJECT_MOST)
  })
  it('a text keeps its paragraphs and loses control signs', () => {
    expect(issueText(' One\r\nline.\r\rTwo' + String.fromCharCode(0, 7) + '\ttabs ')).toBe('One\nline.\n\nTwo tabs')
    expect([issueText(''), issueText(' \n '), issueText(null), issueText('x'.repeat(ISSUE_TEXT_MOST + 1))]).toEqual([null, null, null, null])
    expect(issueText('x'.repeat(ISSUE_TEXT_MOST))).toHaveLength(ISSUE_TEXT_MOST)
  })
  it('the fingerprint changes with the site, the subject and the text, and with nothing else', () => {
    const h = issueHash('ab', 'S', 'T')
    expect(h).toMatch(/^[0-9a-f]{32}$/)
    expect([issueHash('ab', 'S', 'T') === h, issueHash('et', 'S', 'T') === h, issueHash('ab', 'S2', 'T') === h, issueHash('ab', 'S', 'T2') === h, issueHash('ab', 'S\nT', '') === h, issueHash('ab', 'ST', '') === h, issueHash('ab', '', 'ST') === h]).toEqual([true, false, false, false, false, false, false])
  })
  it('a line that is only an address of one of our two sites is a button; everything else is words', () => {
    expect(issueParts('https://accountingbodyxcom/\n\nhttps://ethiotax-com')).toEqual([{ kind: 'words', value: 'https://accountingbodyxcom/' }, { kind: 'words', value: 'https://ethiotax-com' }])
    expect(issueParts('Hello.\n\nhttps://accountingbody.com/jobs?x=1\n\n\nhttps://www.ethiotax.com\n\nSee https://accountingbody.com/jobs\n\nhttps://evil.example/accountingbody.com\n\nhttp://accountingbody.com/\n\nhttps://accountingbody.com.evil.example/\n\nhttps://accountingbody.com/a b')).toEqual([
      { kind: 'words', value: 'Hello.' }, { kind: 'button', value: 'https://accountingbody.com/jobs?x=1' }, { kind: 'button', value: 'https://www.ethiotax.com' }, { kind: 'words', value: 'See https://accountingbody.com/jobs' },
      { kind: 'words', value: 'https://evil.example/accountingbody.com' }, { kind: 'words', value: 'http://accountingbody.com/' }, { kind: 'words', value: 'https://accountingbody.com.evil.example/' }, { kind: 'words', value: 'https://accountingbody.com/a b' }])
  })
  it('no HTML of the text reaches the e-mail, and both forms carry the unsubscribe link', () => {
    const html = issueHtml(AB_CONTACT_BRAND, 'A <b>bold</b> "week"', '<script>x</script> & <a href="https://evil.example">here</a>\nsecond line\n\nhttps://accountingbody.com/jobs', 'https://accountingbody.com/unsubscribe?token=a&b')
    expect(html).not.toMatch(/<script|<b>|evil\.example">/)
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt; &amp; &lt;a href=&quot;https://evil.example&quot;&gt;here&lt;/a&gt;<br>second line')
    expect(html).toContain('A &lt;b&gt;bold&lt;/b&gt; &quot;week&quot;')
    expect(html).toContain('<a href="https://accountingbody.com/jobs" style=')
    expect(html).toContain('<a href="https://accountingbody.com/unsubscribe?token=a&amp;b" style="color:#64748b;">unsubscribe</a>')
    expect(html).toContain('Accounting Body')
    expect(html).not.toMatch(/<img|open\.|track/i)
    expect(issueHtml(ET_CONTACT_BRAND, 'S', 'T', 'u')).toContain('ethiotax.com')
    expect(issuePlain(AB_CONTACT_BRAND, 'Hello.', 'https://accountingbody.com/unsubscribe?token=a')).toBe('Hello.\n\n--\nYou get this e-mail because you subscribed at accountingbody.com.\nChoose what we send you: https://accountingbody.com/newsletter/choices\nUnsubscribe: https://accountingbody.com/unsubscribe?token=a\n')
  })
})

describe('the allowance of a day', () => {
  it('NL6: the room of the 24 hours is what the allowance leaves, and never below nothing', () => {
    expect([roomNow(0), roomNow(1), roomNow(ISSUE_DAY_ALLOWANCE - 1), roomNow(ISSUE_DAY_ALLOWANCE), roomNow(ISSUE_DAY_ALLOWANCE + 40)]).toEqual([ISSUE_DAY_ALLOWANCE, ISSUE_DAY_ALLOWANCE - 1, 1, 0, 0])
    expect(ISSUE_DAY_ALLOWANCE).toBe(80)
    // NL6: no e-mail tells a reader that they 'confirmed': not every reader did (sign-ups before 16 June 2026 had no such step).
    for (const out of [issueHtml(AB_CONTACT_BRAND, 'S', 'T', 'https://accountingbody.com/unsubscribe?token=a'), issuePlain(ET_CONTACT_BRAND, 'T', 'https://ethiotax.com/unsubscribe?token=a')]) { expect(out).toContain('because you subscribed at'); expect(out).not.toMatch(/confirmed/) }
    expect(ISSUE_BATCH).toBeLessThanOrEqual(ISSUE_DAY_ALLOWANCE)
  })
})

describe('the test e-mail', () => {
  it('goes to the one address given, marked as a test, with no key and no list headers, and its link changes nothing', async () => {
    const m = mailer()
    expect(await sendIssueTest(m.resend, issue({ platform: 'et' }), 'team@example.org')).toBe(true)
    expect(m.sent).toHaveLength(1)
    expect([m.sent[0].to, m.sent[0].subject, m.sent[0].key, m.sent[0].headers, m.sent[0].from]).toEqual(['team@example.org', '[TEST] This week', undefined, undefined, 'EthioTax <noreply@accountingbody.com>'])
    expect(m.sent[0].text).toContain('Unsubscribe: https://ethiotax.com/unsubscribe\n')
  })
  it('says no when the mail service refuses or throws', async () => {
    expect(await sendIssueTest(mailer(() => true).resend, issue(), 'team@example.org')).toBe(false)
    expect(await sendIssueTest({ emails: { send: async () => { throw new Error('down') } } }, issue(), 'team@example.org')).toBe(false)
  })
})

describe('a batch', () => {
  const NOW = new Date('2026-12-31T05:00:00Z'), ID = U + '0901'
  const sending = (over: Row = {}): Row => ({ id: ID, platform: 'ab', subject: 'This week', body: 'Hello.', body_hash: 'h', state: 'sending', total: 3, sent: 0, failed: 0, cursor: null, started_at: '2026-12-31T04:59:00Z', finished_at: null, ...over })
  const world = (list: Row[], over: Row = {}, fail = {}) => store({ newsletter_sends: [sending({ total: list.filter(r => r.platform === 'ab' && r.status === 'subscribed' && r.last_confirmation_sent_at).length, ...over })], email_subscribers: list }, fail)
  const run = async (w: ReturnType<typeof store>, resend: IssueMailer, more: { skipFirst?: boolean; skipAt?: number; skipWho?: string; again?: boolean; now?: Date; pause?: (ms: number) => Promise<void> } = {}) => sendIssueBatch({ pause: NO_PAUSE, supabase: w.supabase, resend, issue: await readIssue(w.supabase, ID) as IssueRow, now: NOW, ...more })
  const row = (w: ReturnType<typeof store>) => w.data.newsletter_sends[0]

  it('writes to the confirmed subscribers of the issue\'s site alone, each once, each with its own link and headers', async () => {
    const list = [...people(1), { ...people(2)[1], status: 'unsubscribed' }, { ...people(3, 'et')[2] }, { ...people(4)[3], status: 'pending' }, people(5)[4], { ...people(6)[5], last_confirmation_sent_at: null, subscribed_at: AFTER }]
    const m = mailer(), w = world(list)
    expect(row(w).total).toBe(2)
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p5@example.org'])
    expect(m.sent.map(e => e.key)).toEqual([issueKey(ID, 'p1@example.org'), issueKey(ID, 'p5@example.org')])
    expect(m.sent[0].from).toBe('Accounting Body <noreply@accountingbody.com>')
    for (const [i, id] of [[0, U + '0001'], [1, U + '0005']] as const) {
      const link = /Unsubscribe: (\S+)/.exec(m.sent[i].text)?.[1] ?? '', token = decodeURIComponent(link.split('token=')[1] ?? '')
      expect(link.startsWith('https://accountingbody.com/unsubscribe?token=')).toBe(true)
      expect(await verifyUnsubscribeToken(token)).toMatchObject({ id, platform: 'ab' })
      expect(m.sent[i].html).toContain(link.replace(/&/g, '&amp;'))
      expect(m.sent[i].headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
      const one = /^<https:\/\/accountingbody\.com\/api\/unsubscribe\?token=([^>]+)>$/.exec(m.sent[i].headers?.['List-Unsubscribe'] ?? '')
      expect(await verifyUnsubscribeToken(decodeURIComponent(one?.[1] ?? ''))).toMatchObject({ id, platform: 'ab' })
    }
    expect(row(w)).toMatchObject({ state: 'sent', sent: 2, failed: 0, cursor: U + '0005', finished_at: '2026-12-31T05:00:00.000Z' })
  })
  it('a row with no recorded confirmation gets nothing, wherever it stands in the list and whatever number the send set out with', async () => {
    const m = mailer(), w = world([people(1)[0], { ...people(2)[1], last_confirmation_sent_at: null, subscribed_at: AFTER }, { ...people(3)[2] }, { id: U + '0004', email: 'p4@example.org', platform: 'ab', status: 'subscribed' }], { total: 4 })
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.asked).toEqual(['p1@example.org', 'p3@example.org'])
  })
  it('a send that the team stopped meanwhile takes no further progress and sends no further e-mail', async () => {
    const w = world(people(3)), m = mailer(() => false, to => { if (to === 'p1@example.org') Object.assign(row(w), { state: 'sent', finished_at: 'x' }) })
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 0, failed: 0 })
    expect(row(w)).toMatchObject({ state: 'sent', sent: 0, cursor: null })
    expect(m.asked).toEqual(['p1@example.org'])
  })
  it('the key is made of the address, so two rows of one address in other letter cases are one e-mail for the mail service', () => {
    expect(issueKey(ID, 'Name@Example.org')).toBe(issueKey(ID, ' name@example.ORG '))
    expect(issueKey(ID, 'name@example.org')).toMatch(new RegExp('^newsletter/' + ID + '/[0-9a-f]{32}$'))
    expect([issueKey(ID, 'a@example.org') === issueKey(ID, 'b@example.org'), issueKey(ID, 'a@example.org') === issueKey(U + '0902', 'a@example.org')]).toEqual([false, false])
    expect(issueKey(ID, 'a@example.org')).not.toContain('example')
  })
  it('takes the next addresses behind the last one done, a batch at a time, and writes its progress after every e-mail', async () => {
    const m = mailer(), w = world(people(ISSUE_BATCH + 3)), seen: unknown[] = []
    const watching = mailer(() => false, () => seen.push(row(w).sent))
    expect(await run(w, watching.resend)).toEqual({ kind: 'more', sent: ISSUE_BATCH, failed: 0 })
    expect(seen).toEqual(Array.from({ length: ISSUE_BATCH }, (_, i) => i))
    expect(row(w)).toMatchObject({ state: 'sending', sent: ISSUE_BATCH, cursor: U + String(ISSUE_BATCH).padStart(4, '0') })
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: ISSUE_BATCH + 3, failed: 0 })
    expect(new Set([...watching.sent, ...m.sent].map(e => e.to)).size).toBe(ISSUE_BATCH + 3)
    expect(row(w).state).toBe('sent')
  })
  it('never goes beyond the number fixed at the start: who confirmed since is for the next issue', async () => {
    const m = mailer(), w = world(people(5), { total: 2 })
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org'])
    const full = world(people(ISSUE_BATCH)), all = mailer()
    expect(await run(full, all.resend)).toEqual({ kind: 'done', sent: ISSUE_BATCH, failed: 0 })
    expect(await run(world(people(3), { total: 3, sent: 3, cursor: U + '0003' }), m.resend)).toEqual({ kind: 'done', sent: 3, failed: 0 })
    expect(m.sent).toHaveLength(2)
  })
  it('stops at an address that the mail service refuses, keeps what went, and goes on behind it only when told to step over it', async () => {
    const m = mailer(to => to === 'p2@example.org'), w = world(people(3))
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'refused', sent: 1, failed: 0, who: U + '0002' })
    expect(row(w)).toMatchObject({ state: 'sending', sent: 1, failed: 0, cursor: U + '0001' })
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'refused', sent: 1, failed: 0, who: U + '0002' })
    expect(await run(w, m.resend, { skipFirst: true })).toEqual({ kind: 'done', sent: 2, failed: 1 })
    expect(row(w)).toMatchObject({ state: 'sent', sent: 2, failed: 1, cursor: U + '0003' })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p3@example.org'])
    expect(m.asked.filter(to => to === 'p2@example.org')).toHaveLength(2)
  })
  it('stops, with nothing sent to that address, when its unsubscribe link cannot be made, and says that this is why', async () => {
    const m = mailer(), w = world([people(1)[0], { ...people(2)[1], id: 'not-an-id' }])
    row(w).total = 2
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'link', sent: 1, failed: 0 })
    expect(m.asked).toEqual(['p1@example.org'])
  })
  it('one who unsubscribes after the list was read gets nothing and is not counted as stepped over', async () => {
    const w = world(people(3)), m = mailer(() => false, to => { if (to === 'p1@example.org') w.data.email_subscribers[1].status = 'unsubscribed' })
    // The number fixed at the start is not reached, so the send asks once more, finds the list at its end, and ends.
    expect(await run(w, m.resend)).toEqual({ kind: 'more', sent: 2, failed: 0 })
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p3@example.org'])
    expect(row(w)).toMatchObject({ state: 'sent', sent: 2, failed: 0, cursor: U + '0003' })
  })
  it('stops when another call has moved the send on, and does not overwrite its numbers', async () => {
    const w = world(people(4)), m = mailer(() => false, to => { if (to === 'p2@example.org') Object.assign(row(w), { sent: 3, cursor: U + '0003' }) })
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 1, failed: 0 })
    expect(row(w)).toMatchObject({ state: 'sending', sent: 3, cursor: U + '0003' })
    expect(m.asked).toEqual(['p1@example.org', 'p2@example.org'])
    // The same for a step over, and for the end.
    const two = world(people(2)); Object.assign(row(two), { cursor: U + '0001', sent: 1 })
    const stale = { ...(await readIssue(two.supabase, ID) as IssueRow), cursor: null }
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: two.supabase, resend: mailer().resend, issue: stale, skipFirst: true })).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 1, failed: 0 })
    const ended = world(people(1), { total: 1, sent: 1, cursor: U + '0001' })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: ended.supabase, resend: mailer().resend, issue: { ...(await readIssue(ended.supabase, ID) as IssueRow), cursor: null } })).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 1, failed: 0 })
    expect(row(ended).state).toBe('sending')
  })
  it('NL6: every batch is held against what went in the last 24 hours, on both sites; a full day sends nothing and says when room returns', async () => {
    const other = { issue_id: U + '0902', hour: '2026-12-30T09:00:00.000Z', sent: ISSUE_DAY_ALLOWANCE }
    const full = world(people(30)); full.data.newsletter_send_hours.push(other)
    const m = mailer()
    expect(await run(full, m.resend)).toEqual({ kind: 'stopped', why: 'day', sent: 0, failed: 0, back: '2026-12-31T10:00:00.000Z' })
    expect(m.asked).toHaveLength(0)
    // A full day stops before the list is read at all: the same answer when the list cannot be read.
    const blind = world(people(30), {}, { table: 'email_subscribers', on: 'read' }); blind.data.newsletter_send_hours.push(other)
    expect(await run(blind, mailer().resend)).toEqual({ kind: 'stopped', why: 'day', sent: 0, failed: 0, back: '2026-12-31T10:00:00.000Z' })
    // Room for seven: seven go, the place is kept, and the send waits with the same time.
    const some = world(people(30)); some.data.newsletter_send_hours.push({ ...other, sent: ISSUE_DAY_ALLOWANCE - 7 })
    const m2 = mailer()
    expect(await run(some, m2.resend)).toEqual({ kind: 'stopped', why: 'day', sent: 7, failed: 0, back: '2026-12-31T10:00:00.000Z' })
    expect(m2.sent.map(e => e.to)).toEqual(people(7).map(p => p.email))
    expect(row(some)).toMatchObject({ state: 'sending', sent: 7, cursor: U + '0007' })
    // Each e-mail that went is counted in its own clock hour.
    expect(some.data.newsletter_send_hours.find(h => h.issue_id === ID)).toEqual({ issue_id: ID, hour: '2026-12-31T05:00:00.000Z', sent: 7 })
    // Pressed again at once: nothing goes.
    expect(await run(some, m2.resend)).toMatchObject({ kind: 'stopped', why: 'day', sent: 7 })
    expect(m2.sent).toHaveLength(7)
    // A failed read of the hours is never room.
    expect(await run(world(people(3), {}, { table: 'newsletter_send_hours', on: 'read' }), mailer().resend)).toEqual({ kind: 'server-error' })
  })
  it('NL6: an issue to 127 goes out over two days, 80 and then 47, each address once', async () => {
    const w = world(people(127)), m = mailer(); let clock = new Date('2026-12-31T05:10:00Z')
    const step = async () => sendIssueBatch({ pause: NO_PAUSE, supabase: w.supabase, resend: m.resend, issue: await readIssue(w.supabase, ID) as IssueRow, now: clock })
    const kinds: string[] = []
    for (let i = 0; i < 6; i++) { const r = await step(); kinds.push(r.kind === 'stopped' ? 'stopped:' + r.why : r.kind); if (r.kind !== 'more') break }
    expect(kinds).toEqual(['more', 'more', 'more', 'stopped:day'])
    expect([m.sent.length, row(w).sent, row(w).state]).toEqual([80, 80, 'sending'])
    expect(await step()).toEqual({ kind: 'stopped', why: 'day', sent: 80, failed: 0, back: '2027-01-01T06:00:00.000Z' })
    // 24 hours later the hour of yesterday's e-mails still counts (we know the hour, not the minute): nothing goes.
    clock = new Date('2027-01-01T05:10:00Z')
    expect((await step()).kind).toBe('stopped')
    expect(m.sent).toHaveLength(80)
    // From the moment it said: the other 47 go, and the send ends.
    clock = new Date('2027-01-01T06:00:00Z')
    expect(await step()).toEqual({ kind: 'more', sent: 105, failed: 0 })
    expect(await step()).toEqual({ kind: 'done', sent: 127, failed: 0 })
    expect(new Set(m.sent.map(e => e.to)).size).toBe(127)
    expect(w.data.newsletter_send_hours.map(h => [h.hour, h.sent])).toEqual([['2026-12-31T05:00:00.000Z', 80], ['2027-01-01T06:00:00.000Z', 47]])
    expect(row(w)).toMatchObject({ state: 'sent', sent: 127 })
  })
  it('NL6: the mail service\'s own quota of the day and of the month each stop the send as a wait of its own, with no address to step over; any other clear refusal is about the address', async () => {
    for (const [name, why] of [['daily_quota_exceeded', 'quota'], ['monthly_quota_exceeded', 'month']] as const) {
      const w = world(people(3)), sent: string[] = []
      const resend: IssueMailer = { emails: { send: async message => { if (message.to === 'p2@example.org') return { data: null, error: { name, statusCode: 429 } }; sent.push(message.to); return { data: { id: 'x' }, error: null } } } }
      expect(await run(w, resend)).toEqual({ kind: 'stopped', why, sent: 1, failed: 0 })
      // The e-mail that the service refused never left: no mark of it stays, so a go-on days later asks nothing about it.
      expect([sent, row(w).cursor, row(w).pending_id ?? null]).toEqual([['p1@example.org'], U + '0001', null])
    }
    const w = world(people(3))
    expect(await run(w, mailer(to => to === 'p2@example.org').resend)).toEqual({ kind: 'stopped', why: 'refused', sent: 1, failed: 0, who: U + '0002' })
    expect(row(w).pending_id ?? null).toBeNull()
  })
  it('NL6: a count of the hour that failed is no reason to send again: the place still moves on', async () => {
    const w = world(people(3), {}, { table: 'newsletter_send_hours', on: 'write', times: 1 }), m = mailer()
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 3, failed: 0 })
    expect(m.sent).toHaveLength(3)
    expect(w.data.newsletter_send_hours).toEqual([{ issue_id: ID, hour: '2026-12-31T05:00:00.000Z', sent: 2 }])
  })
  it('NL5: a row with no confirmation on record that subscribed BEFORE the owner\'s statement gets the issue; one from the statement on does not', async () => {
    const before = '2026-12-31T09:59:59Z'
    const list = [people(1)[0], { ...people(2)[1], last_confirmation_sent_at: null, subscribed_at: before }, { ...people(3)[2], last_confirmation_sent_at: null, subscribed_at: AFTER }, { ...people(4)[3], last_confirmation_sent_at: null, subscribed_at: '2027-01-05T00:00:00Z' },
      { ...people(5)[4], last_confirmation_sent_at: null, subscribed_at: before, status: 'unsubscribed' }, { ...people(6, 'et')[5], last_confirmation_sent_at: null, subscribed_at: before }, { ...people(7)[6], last_confirmation_sent_at: '2027-01-06T00:00:00Z', subscribed_at: '2027-01-06T00:05:00Z' }]
    // (The issue began after all of them stood on the list: an issue goes to those who were there at its start.)
    const m = mailer(), w = store({ newsletter_sends: [sending({ total: 3, started_at: '2027-01-07T00:00:00Z' })], email_subscribers: list })
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 3, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org', 'p7@example.org'])
    expect(OWNER_STATEMENT_AT).toBe('2026-12-31T10:00:00Z')
    expect(CONFIRMED_RULE).toBe('last_confirmation_sent_at.not.is.null,subscribed_at.lt.2026-12-31T10:00:00Z')
  })
  it('NL4: a step over names its place: if the send has moved on since the screen asked, nobody is stepped over', async () => {
    const m = mailer(), w = world(people(4), { sent: 1, failed: 0, cursor: U + '0001' })
    // The screen saw nobody done; one is done by now: the address that would be stepped over is another one.
    expect(await run(w, m.resend, { skipFirst: true, skipAt: 0 })).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 1, failed: 0 })
    expect(m.asked).toHaveLength(0)
    expect(row(w)).toMatchObject({ sent: 1, failed: 0, cursor: U + '0001', state: 'sending' })
    // The place fits (one sent, none stepped over): the next address is stepped over, the others get the issue.
    expect(await run(w, m.resend, { skipFirst: true, skipAt: 1 })).toEqual({ kind: 'done', sent: 3, failed: 1 })
    expect(m.sent.map(e => e.to)).toEqual(['p3@example.org', 'p4@example.org'])
    // Stepped-over addresses count as done: one sent and one stepped over is the place 2.
    const again = world(people(4), { sent: 1, failed: 1, cursor: U + '0002' })
    expect((await run(again, mailer().resend, { skipFirst: true, skipAt: 1 })).kind).toBe('stopped')
    expect((await run(again, mailer().resend, { skipFirst: true, skipAt: 2 })).kind).toBe('done')
    // A place is asked only of a step over.
    expect((await run(world(people(2), { sent: 0 }), mailer().resend, { skipAt: 7 })).kind).toBe('done')
  })
  it('NL4: an e-mail on its way when the team stops the send is counted, and no further one goes out', async () => {
    const w = world(people(5))
    // The stop arrives while the second e-mail is with the mail service.
    const m = mailer(() => false, to => { if (to === 'p2@example.org') Object.assign(row(w), { state: 'sent', finished_at: 'x', stopped_at: 'x' }) })
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org'])
    expect(row(w)).toMatchObject({ state: 'sent', sent: 2, cursor: U + '0002', stopped_at: 'x' })
    // Another call that moved the send on is no stop: nothing is counted on top of its numbers.
    const two = world(people(5))
    const other = mailer(() => false, to => { if (to === 'p2@example.org') Object.assign(row(two), { sent: 4, cursor: U + '0004' }) })
    expect(await run(two, other.resend)).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 1, failed: 0 })
    expect(row(two)).toMatchObject({ state: 'sending', sent: 4, cursor: U + '0004' })
    // A stop that came after another call had moved the send on: this call's place is not the row's, nothing is counted.
    const moved = world(people(5))
    const fourth = mailer(() => false, to => { if (to === 'p2@example.org') Object.assign(row(moved), { state: 'sent', finished_at: 'x', stopped_at: 'x', sent: 4, cursor: U + '0004' }) })
    expect(await run(moved, fourth.resend)).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 1, failed: 0 })
    expect(row(moved)).toMatchObject({ sent: 4, cursor: U + '0004' })
    // The progress could not be written (a fault of the database, once), and the send was stopped meanwhile: a fault is told,
    // and nothing is counted on the strength of a write that failed.
    const faulty = store({ newsletter_sends: [sending({ total: 5 })], email_subscribers: people(5) }, { table: 'newsletter_sends', on: 'write', after: 3, times: 1 })   // the writes: the mark and the place of the first, the mark of the second, then its place
    const fifth = mailer(() => false, to => { if (to === 'p2@example.org') Object.assign(faulty.data.newsletter_sends[0], { stopped_at: 'x' }) })
    expect(await run(faulty, fifth.resend)).toEqual({ kind: 'server-error' })
    expect(faulty.data.newsletter_sends[0].sent).toBe(1)
    // A send that ended by itself at that moment (no stop time) is not counted into either.
    const ended = world(people(5))
    const third = mailer(() => false, to => { if (to === 'p2@example.org') Object.assign(row(ended), { state: 'sent', finished_at: 'x' }) })
    expect(await run(ended, third.resend)).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 1, failed: 0 })
    expect(row(ended).sent).toBe(1)
  })
  it('pauses between two e-mails, and not before the first, behind the last or for an address that is stepped over', async () => {
    const waits: number[] = [], m = mailer(), w = world(people(4))
    await run(w, m.resend, { skipFirst: true, pause: async ms => { waits.push(ms) } })
    expect(m.sent).toHaveLength(3)
    expect(waits).toEqual([ISSUE_PAUSE_MS, ISSUE_PAUSE_MS])
    expect(ISSUE_PAUSE_MS).toBeGreaterThanOrEqual(500)
    // A slow mail service (two seconds an e-mail) still fits the route's 120 seconds with room.
    expect(ISSUE_BATCH * (ISSUE_PAUSE_MS + 2500)).toBeLessThan(100_000)
  })
  it('sends nothing for an issue that is not being sent, and nothing when the list cannot be read', async () => {
    for (const state of ['draft', 'tested', 'sent']) { const m = mailer(), w = world(people(1), { state }); expect(await run(w, m.resend)).toEqual({ kind: 'not-sending' }); expect(m.asked).toHaveLength(0) }
    const m = mailer(), w = world(people(1), {}, { table: 'email_subscribers', on: 'read' })
    expect(await run(w, m.resend)).toEqual({ kind: 'server-error' })
    expect([m.asked.length, row(w).sent]).toEqual([0, 0])
    // The second look at a row fails: nothing goes to it.
    const second = mailer(), w2 = world(people(2), {}, { table: 'email_subscribers', on: 'read', after: 1 })
    expect(await run(w2, second.resend)).toEqual({ kind: 'server-error' })
    expect(second.asked).toHaveLength(0)
  })
  it('NL6: with no write possible nothing is sent at all: whom an e-mail goes to is noted BEFORE it goes', async () => {
    const m = mailer(), w = world(people(2), {}, { table: 'newsletter_sends', on: 'write' })
    expect(await run(w, m.resend)).toEqual({ kind: 'server-error' })
    expect([m.asked, m.sent]).toEqual([[], []])
  })
  it('NL6: an e-mail that went and whose place could not be written is sent again under the same key within the mail service\'s memory, never unasked after it', async () => {
    const K1 = issueKey(ID, 'p1@example.org'), K2 = issueKey(ID, 'p2@example.org'), at = (h: number) => new Date(NOW.getTime() + h * 3_600_000)
    // The writes: the mark of the first (passes), its place (fails once).
    const fault = () => world(people(2), {}, { table: 'newsletter_sends', on: 'write', after: 1, times: 1 })
    const m = mailer(), w = fault()
    expect(await run(w, m.resend)).toEqual({ kind: 'server-error' })
    expect(row(w)).toMatchObject({ sent: 0, cursor: null, pending_id: U + '0001', pending_at: NOW.toISOString() })
    // The next call, soon: the same address under the SAME key (the service sends a key once in its 24 hours), then the next one.
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.key)).toEqual([K1, K1, K2])
    expect(row(w)).toMatchObject({ pending_id: null, pending_at: null })
    expect(PENDING_SAFE_MS).toBe(20 * 3_600_000)
    // 19 hours later it still goes on unasked; from 20 hours on it does not.
    const soon = fault(), ms = mailer(); await run(soon, ms.resend)
    expect((await run(soon, ms.resend, { now: at(19) })).kind).toBe('done')
    const late = fault(), ml = mailer(); await run(late, ml.resend)
    expect(await run(late, ml.resend, { now: at(20) })).toEqual({ kind: 'stopped', why: 'unsure', sent: 0, failed: 0, who: U + '0001' })
    expect(await run(late, ml.resend, { now: at(48) })).toEqual({ kind: 'stopped', why: 'unsure', sent: 0, failed: 0, who: U + '0001' })
    expect(ml.sent.map(e => e.to)).toEqual(['p1@example.org'])
    // The team chooses "send to it again": that address, then the rest; the mark is gone.
    expect(await run(late, ml.resend, { now: at(48), again: true })).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(ml.sent.map(e => e.to)).toEqual(['p1@example.org', 'p1@example.org', 'p2@example.org'])
    // Or the team steps over it: it is counted as stepped over and gets nothing more; the rest goes.
    const over = fault(), mo = mailer(); await run(over, mo.resend)
    expect(await run(over, mo.resend, { now: at(30), skipFirst: true, skipAt: 0 })).toEqual({ kind: 'done', sent: 1, failed: 1 })
    expect(mo.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org'])
    // The time of the mark is the FIRST try's: a second lost place 19 hours later does not make the e-mail young again.
    const twice = store({ newsletter_sends: [sending({ total: 2 })], email_subscribers: people(2) }, { table: 'newsletter_sends', on: 'write', after: 1, times: 1 }), mt = mailer()
    await run(twice, mt.resend)
    const again = store({ newsletter_sends: twice.data.newsletter_sends, email_subscribers: people(2) }, { table: 'newsletter_sends', on: 'write', after: 1, times: 1 })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: again.supabase, resend: mt.resend, issue: await readIssue(again.supabase, ID) as IssueRow, now: at(19) })).toEqual({ kind: 'server-error' })
    expect(again.data.newsletter_sends[0]).toMatchObject({ pending_id: U + '0001', pending_at: NOW.toISOString() })
    // A mark of someone who has left the list since (10 hours old) is not the next one's: the next e-mail's mark has its own time.
    const gone = store({ newsletter_sends: [sending({ total: 2, pending_id: U + '0777', pending_at: at(-10).toISOString() })], email_subscribers: people(2) }, { table: 'newsletter_sends', on: 'write', after: 1, times: 1 })
    expect(await run(gone, mailer().resend)).toEqual({ kind: 'server-error' })
    expect(gone.data.newsletter_sends[0]).toMatchObject({ pending_id: U + '0001', pending_at: NOW.toISOString() })
    // A mark with no time counts as old: the team is asked.
    expect(await run(world(people(2), { pending_id: U + '0001', pending_at: null }), mailer().resend)).toEqual({ kind: 'stopped', why: 'unsure', sent: 0, failed: 0, who: U + '0001' })
    // The mark is read with the issue's row.
    expect(ISSUE_COLUMNS.split(', ').slice(-3, -1)).toEqual(['pending_id', 'pending_at'])
    // When the line to the mail service broke, nobody knows whether the e-mail went: the mark stays.
    const broke = world(people(2))
    expect(await run(broke, { emails: { send: async () => { throw new Error('down') } } })).toEqual({ kind: 'stopped', why: 'unclear', sent: 0, failed: 0 })
    expect(row(broke)).toMatchObject({ pending_id: U + '0001' })
  })
  it('NL7: only a clear no of the mail service is a refusal; what the mail library gives back for a broken line or a fault of the service is no answer, and the mark stays', async () => {
    const answer = (error: { name?: string; statusCode?: number | null } | null): IssueMailer => ({ emails: { send: async () => ({ data: null, error }) } })
    // As node_modules/resend gives them back (it does not throw): the line broke (no status); a page that is no JSON from a failing
    // service; the service's own 500; the same e-mail still being handled; and an answer with neither data nor error.
    for (const error of [{ name: 'application_error', statusCode: null }, { name: 'application_error', statusCode: 502 }, { name: 'application_error', statusCode: 422 }, { name: 'internal_server_error', statusCode: 500 }, { name: 'concurrent_idempotent_requests', statusCode: 409 }, { name: 'something_new' }, { statusCode: 503 }, { name: 'moved', statusCode: 302 }, { name: 'odd', statusCode: 200 }, null]) {
      const w = world(people(2))
      expect([JSON.stringify(error), await run(w, answer(error))]).toEqual([JSON.stringify(error), { kind: 'stopped', why: 'unclear', sent: 0, failed: 0 }])
      expect(row(w)).toMatchObject({ pending_id: U + '0001', pending_at: NOW.toISOString(), sent: 0, cursor: null })
    }
    // A clear no (the service's own answer, 400 to 499): the e-mail never left, and no mark of it stays.
    for (const error of [{ name: 'validation_error', statusCode: 422 }, { name: 'validation_error', statusCode: 400 }, { name: 'something_new', statusCode: 404 }, { statusCode: 499 }]) {
      const w = world(people(2))
      expect([JSON.stringify(error), await run(w, answer(error))]).toEqual([JSON.stringify(error), { kind: 'stopped', why: 'refused', sent: 0, failed: 0, who: U + '0001' }])
      expect(row(w).pending_id ?? null).toBeNull()
    }
    // After no clear answer, going on the same day sends that address under the SAME key and then the rest.
    const w = world(people(2)), m = mailer(); await run(w, answer({ name: 'application_error', statusCode: null }))
    expect(await run(w, m.resend)).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.key)).toEqual([issueKey(ID, 'p1@example.org'), issueKey(ID, 'p2@example.org')])
    // …and 20 hours later the team is asked first.
    const late = world(people(2)); await run(late, answer({ name: 'application_error', statusCode: null }))
    expect(await run(late, mailer().resend, { now: new Date(NOW.getTime() + 20 * 3_600_000) })).toEqual({ kind: 'stopped', why: 'unsure', sent: 0, failed: 0, who: U + '0001' })
  })
  it('NL7: a mark that was FOUND is not taken off by a later no: the earlier try may have gone', async () => {
    // The first try went and its place was lost (the mark stays); the second try, an hour later, is refused by the service.
    const w = world(people(2), {}, { table: 'newsletter_sends', on: 'write', after: 1, times: 1 }); await run(w, mailer().resend)
    expect(row(w)).toMatchObject({ pending_id: U + '0001', pending_at: NOW.toISOString() })
    for (const refuse of [(): IssueMailer => mailer(() => true).resend, (): IssueMailer => ({ emails: { send: async () => ({ data: null, error: { name: 'daily_quota_exceeded', statusCode: 429 } }) } }), (): IssueMailer => ({ emails: { send: async () => ({ data: null, error: { name: 'monthly_quota_exceeded', statusCode: 429 } }) } })]) {
      await run(w, refuse(), { now: new Date(NOW.getTime() + 3_600_000) })
      expect(row(w)).toMatchObject({ pending_id: U + '0001', pending_at: NOW.toISOString() })
    }
    // So a day later the team is still asked about that address.
    expect(await run(w, mailer().resend, { now: new Date(NOW.getTime() + 30 * 3_600_000) })).toEqual({ kind: 'stopped', why: 'unsure', sent: 0, failed: 0, who: U + '0001' })
  })
  it('NL7: a step over is for the marked subscriber: when that one has left the list, nobody else is stepped over', async () => {
    // The mark names one who is gone; the first of the list never had an e-mail.
    const w = world(people(2), { pending_id: U + '0777', pending_at: new Date(NOW.getTime() - 30 * 3_600_000).toISOString() }), m = mailer()
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'unsure', sent: 0, failed: 0, who: U + '0777' })
    expect(await run(w, m.resend, { skipFirst: true, skipAt: 0 })).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org'])
    expect(row(w)).toMatchObject({ pending_id: null, failed: 0 })
    // When the mark names the first of the list, that one is stepped over, as asked.
    const own = world(people(2), { pending_id: U + '0001', pending_at: new Date(NOW.getTime() - 30 * 3_600_000).toISOString() }), mo = mailer()
    expect(await run(own, mo.resend, { skipFirst: true, skipAt: 0 })).toEqual({ kind: 'done', sent: 1, failed: 1 })
    expect(mo.sent.map(e => e.to)).toEqual(['p2@example.org'])
    // A mark that names one who is gone is not the first of the list's: after a clear no for the first, no mark stays.
    const left = world(people(2), { pending_id: U + '0777', pending_at: new Date(NOW.getTime() - 10 * 3_600_000).toISOString() })
    expect(await run(left, mailer(() => true).resend)).toEqual({ kind: 'stopped', why: 'refused', sent: 0, failed: 0, who: U + '0001' })
    expect(row(left).pending_id ?? null).toBeNull()
  })
  // NL8 ────────────────────────────────────────────────────────────────────
  const says = (answers: (object | null)[]): { resend: IssueMailer; asked: string[]; keys: (string | undefined)[] } => {
    const asked: string[] = [], keys: (string | undefined)[] = []
    return { asked, keys, resend: { emails: { send: async (m, o) => { asked.push(m.to); keys.push(o?.idempotencyKey); const error = answers.shift() ?? null; return error ? { data: null, error } : { data: { id: 'x' }, error: null } } } } }
  }
  const BUSY = { name: 'rate_limit_exceeded', statusCode: 429 }
  it('NL8: too many requests in one second is no refusal: the same e-mail goes again under the same key after a pause, twice at most', async () => {
    const w = world(people(2)), m = says([BUSY, BUSY]), pauses: number[] = []
    expect(await run(w, m.resend, { pause: async ms => { pauses.push(ms) } })).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.asked).toEqual(['p1@example.org', 'p1@example.org', 'p1@example.org', 'p2@example.org']); expect(new Set(m.keys.slice(0, 3)).size).toBe(1)
    expect(pauses).toEqual([...BUSY_PAUSES_MS, ISSUE_PAUSE_MS])
    // Still too many after that: the send waits, nobody is named and nobody is stepped over, and no mark stays (nothing went).
    const b = world(people(2)), mb = says([BUSY, BUSY, BUSY])
    expect(await run(b, mb.resend)).toEqual({ kind: 'stopped', why: 'busy', sent: 0, failed: 0 })
    expect([mb.asked.length, row(b).pending_id ?? null, row(b).cursor]).toEqual([3, null, null])
    // A 429 with no name of its own is the same; a quota is not (it is not tried again).
    expect(await run(world(people(1)), says([{ statusCode: 429 }, { statusCode: 429 }, { statusCode: 429 }]).resend)).toMatchObject({ why: 'busy' })
    const q = says([{ name: 'daily_quota_exceeded', statusCode: 429 }]); expect(await run(world(people(1)), q.resend)).toMatchObject({ why: 'quota' }); expect(q.asked).toHaveLength(1)
  })
  it('NL8: what comes after the pause is read as the first answer would be', async () => {
    const no = world(people(2)); expect(await run(no, says([BUSY, { name: 'validation_error', statusCode: 422 }]).resend)).toEqual({ kind: 'stopped', why: 'refused', sent: 0, failed: 0, who: U + '0001' }); expect(row(no).pending_id ?? null).toBeNull()
    const none = world(people(2)); expect(await run(none, says([BUSY, { name: 'application_error', statusCode: null }]).resend)).toMatchObject({ why: 'unclear' }); expect(row(none)).toMatchObject({ pending_id: U + '0001', pending_at: NOW.toISOString() })
    // A mark that was FOUND before the pause is still a found one after it.
    const found = world(people(2), { pending_id: U + '0001', pending_at: new Date(NOW.getTime() - 3_600_000).toISOString() })
    expect(await run(found, says([BUSY, BUSY, BUSY]).resend)).toMatchObject({ why: 'busy' }); expect(row(found)).toMatchObject({ pending_id: U + '0001', pending_at: new Date(NOW.getTime() - 3_600_000).toISOString() })
  })
  it('NL8: a send that the team stopped during the pause stays stopped: the e-mail is not tried again', async () => {
    const w = world(people(2)), m = says([BUSY])
    expect(await run(w, m.resend, { pause: async () => { Object.assign(row(w), { state: 'sent', stopped_at: 'x', pending_id: null, pending_at: null }) } })).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 0, failed: 0 })
    expect(m.asked).toHaveLength(1); expect(row(w)).toMatchObject({ state: 'sent', pending_id: null })
    const f = world(people(2), {}, { table: 'newsletter_sends', on: 'write', after: 1 }); expect(await run(f, says([BUSY]).resend)).toEqual({ kind: 'server-error' })
  })
  it('NL8: a key or a sender that the service does not accept is our fault, not the address\'s', async () => {
    for (const error of [{ name: 'missing_api_key', statusCode: 401 }, { name: 'invalid_api_key', statusCode: 403 }, { name: 'validation_error', statusCode: 403 }]) {
      const w = world(people(2)), m = says([error]); expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'key', sent: 0, failed: 0 })
      expect([m.asked.length, row(w).pending_id ?? null]).toEqual([1, null])
    }
    // A page that is no JSON with such a number is still no clear answer.
    for (const statusCode of [401, 403, 429]) expect(await run(world(people(1)), says([{ name: 'application_error', statusCode }]).resend)).toMatchObject({ why: 'unclear' })
  })
  it('PD1: a refusal that names a fault of ours in every e-mail alike is ours, whatever its number between 400 and 499', async () => {
    for (const name of ['invalid_from_address', 'missing_required_field', 'invalid_parameter', 'not_found', 'security_error']) for (const statusCode of [400, 422, 499]) {
      const w = world(people(2)); expect([name, statusCode, await run(w, says([{ name, statusCode }]).resend)]).toEqual([name, statusCode, { kind: 'stopped', why: 'key', sent: 0, failed: 0 }]); expect(row(w).pending_id ?? null).toBeNull()
    }
    for (const statusCode of [500, undefined]) expect(await run(world(people(1)), says([{ name: 'invalid_from_address', statusCode }]).resend)).toMatchObject({ why: 'unclear' })
  })
  it('PD1: the step over of an unsure subscriber names the row too: when another window has moved past that one, the next is not left out', async () => {
    const old = new Date(NOW.getTime() - 30 * 3_600_000).toISOString(), w = world(people(3), { pending_id: U + '0001', pending_at: old })
    expect(await run(w, mailer().resend)).toMatchObject({ why: 'unsure', who: U + '0001' })
    // The reader leaves; another window passes them by and stops at the next (busy): the count is the same, the mark is gone.
    w.data.email_subscribers[0].status = 'unsubscribed'; expect(await run(w, says([BUSY, BUSY, BUSY]).resend, { again: true })).toMatchObject({ why: 'busy', sent: 0 }); expect(row(w).pending_id ?? null).toBeNull()
    const m = mailer(); expect(await run(w, m.resend, { skipFirst: true, skipAt: 0, skipWho: U + '0001' })).toMatchObject({ sent: 2, failed: 0 }); expect(m.sent.map(e => e.to)).toEqual(['p2@example.org', 'p3@example.org'])
  })
  it('PD1: a step over, or a reader passed by, never empties the mark that another window set meanwhile', async () => {
    const w = world(people(2)), early = await readIssue(w.supabase, ID) as IssueRow; Object.assign(row(w), { pending_id: U + '0001', pending_at: NOW.toISOString() })
    const go = (more = {}) => sendIssueBatch({ pause: NO_PAUSE, supabase: w.supabase, resend: mailer().resend, issue: early, now: NOW, ...more })
    expect(await go({ skipFirst: true, skipAt: 0, skipWho: U + '0001' })).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 0, failed: 0 })
    w.data.email_subscribers[0].status = 'subscribed'; const gone = sendIssueBatch({ pause: NO_PAUSE, supabase: w.supabase, resend: mailer().resend, issue: { ...early, total: 0 }, now: NOW }); expect(await gone).toMatchObject({ why: 'elsewhere' })
    expect(row(w)).toMatchObject({ pending_id: U + '0001', failed: 0, cursor: null, state: 'sending' })
  })
  it('FR1: a window that gave up on the same subscriber took the mark off while this window\'s e-mail went: the place is written all the same, so nobody gets it twice', async () => {
    const w = world(people(2)), m = mailer(), send = m.resend.emails.send
    m.resend.emails.send = (async (...args: Parameters<typeof send>) => { const answer = await send(...args); if (m.sent.length === 1) Object.assign(row(w), { pending_id: null, pending_at: null }); return answer }) as typeof send
    expect(await run(w, m.resend)).toMatchObject({ kind: 'done', sent: 2 }); expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org']); expect(row(w)).toMatchObject({ sent: 2, state: 'sent' })
    // But a mark that the other window set for SOMEBODY ELSE stands: this window stops and takes nothing off.
    const v = world(people(2)), n = mailer(), post = n.resend.emails.send
    n.resend.emails.send = (async (...args: Parameters<typeof post>) => { const answer = await post(...args); Object.assign(row(v), { pending_id: U + '0002', pending_at: NOW.toISOString() }); return answer }) as typeof post
    expect(await run(v, n.resend)).toMatchObject({ why: 'elsewhere', sent: 0 }); expect(row(v)).toMatchObject({ pending_id: U + '0002', sent: 0, cursor: null })
  })
  it('NL8: a step over is for the refused subscriber by name: when that one has left the list, the next is sent, not stepped over', async () => {
    const w = world(people(3)), no = mailer(to => to === 'p1@example.org'); expect(await run(w, no.resend)).toMatchObject({ why: 'refused', who: U + '0001' })
    w.data.email_subscribers[0].status = 'unsubscribed'; const m = mailer()
    expect(await run(w, m.resend, { skipFirst: true, skipAt: 0, skipWho: U + '0001' })).toMatchObject({ sent: 2, failed: 0 }); expect(m.sent.map(e => e.to)).toEqual(['p2@example.org', 'p3@example.org'])
    const own = world(people(2)), mo = mailer(); expect(await run(own, mo.resend, { skipFirst: true, skipAt: 0, skipWho: U + '0001' })).toEqual({ kind: 'done', sent: 1, failed: 1 }); expect(mo.sent.map(e => e.to)).toEqual(['p2@example.org'])
  })
  it('NL8: two windows on one send: the one that read the row before the other marked it stops, sends nothing and leaves the mark', async () => {
    const w = world(people(2)), early = await readIssue(w.supabase, ID) as IssueRow
    Object.assign(row(w), { pending_id: U + '0001', pending_at: NOW.toISOString() }); const m = mailer(() => true)
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: w.supabase, resend: m.resend, issue: early, now: NOW })).toEqual({ kind: 'stopped', why: 'elsewhere', sent: 0, failed: 0 })
    expect(m.asked).toEqual([]); expect(row(w)).toMatchObject({ pending_id: U + '0001', pending_at: NOW.toISOString() })
    // The same when the other window has moved to another mark.
    const o = world(people(2), { pending_id: U + '0777', pending_at: NOW.toISOString() }), before = await readIssue(o.supabase, ID) as IssueRow; row(o).pending_id = U + '0001'
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: o.supabase, resend: m.resend, issue: before, now: NOW })).toMatchObject({ why: 'elsewhere' }); expect(m.asked).toEqual([])
  })
  it('NL8: "Send to it again" begins new hours of safety only when the first key has surely ended', async () => {
    const old = (h: number) => ({ pending_id: U + '0001', pending_at: new Date(NOW.getTime() - h * 3_600_000).toISOString() }), none = { name: 'application_error', statusCode: null }
    expect(KEY_ENDED_MS).toBe(25 * 3_600_000)
    for (const [h, since] of [[21, 21], [24.9, 24.9], [25, 0], [60, 0]]) {
      const w = world(people(2), old(h)); expect(await run(w, says([none]).resend, { again: true })).toMatchObject({ why: 'unclear' })
      expect([h, row(w).pending_at]).toEqual([h, new Date(NOW.getTime() - since * 3_600_000).toISOString()])
      // So "Go on" a moment later tries again unasked in the one case, and asks first in the other.
      expect(await run(w, mailer().resend)).toMatchObject(since === 0 ? { kind: 'done', sent: 2 } : { kind: 'stopped', why: 'unsure' })
    }
  })
  it('NL6: the service holding the e-mail\'s key with other words means that it went: counted as gone, not sent again', async () => {
    const w = world(people(2)), sent: string[] = []
    const resend: IssueMailer = { emails: { send: async (message, options) => { if (message.to === 'p1@example.org' && options?.idempotencyKey) return { data: null, error: { name: 'invalid_idempotent_request', statusCode: 409 } }; sent.push(message.to); return { data: { id: 'x' }, error: null } } } }
    expect(await run(w, resend)).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(sent).toEqual(['p2@example.org'])
    // A test e-mail has no key: the same answer there is a refusal.
    expect(await sendIssueTest({ emails: { send: async () => ({ data: null, error: { name: 'invalid_idempotent_request', statusCode: 409 } }) } }, issue(), 'team@example.org')).toBe(false)
  })
  it('NL6: an issue goes to those who stood on the list when it began: a newcomer of a later day takes nobody\'s place', async () => {
    // Four at the start (04:59). A fifth, whose id sorts FIRST, subscribes a day later; one row has no time of subscribing at all.
    const list = [{ ...people(1)[0], id: U + '0000', email: 'new@example.org', subscribed_at: '2027-01-01T08:00:00Z' }, ...people(4)]; delete (list[2] as Row).subscribed_at
    const m = mailer(), w = store({ newsletter_sends: [sending({ total: 4 })], email_subscribers: list })
    expect(await run(w, m.resend, { now: new Date('2027-01-01T09:00:00Z') })).toEqual({ kind: 'done', sent: 4, failed: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org', 'p3@example.org', 'p4@example.org'])
    expect(audienceRule('2026-12-31T04:59:00Z')).toBe('subscribed_at.is.null,subscribed_at.lte.2026-12-31T04:59:00Z')
  })
  it('NL6: the room and the hour are read afresh for every e-mail', async () => {
    // Another send (the other site's) uses the room while this batch runs: this one stops and waits.
    const w = world(people(6)); w.data.newsletter_send_hours.push({ issue_id: U + '0902', hour: '2026-12-30T09:00:00.000Z', sent: ISSUE_DAY_ALLOWANCE - 6 })
    const m = mailer(() => false, to => { if (to === 'p2@example.org') w.data.newsletter_send_hours.push({ issue_id: U + '0903', hour: '2026-12-31T05:00:00.000Z', sent: 4 }) })
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'day', sent: 2, failed: 0, back: '2026-12-31T10:00:00.000Z' })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org'])
    // A batch that crosses the hour counts each e-mail in the hour in which IT went.
    const x = world(people(3)), times = ['2026-12-31T05:59:58Z', '2026-12-31T05:59:59Z', '2026-12-31T06:00:01Z', '2026-12-31T06:00:02Z']; let tick = 0
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: x.supabase, resend: mailer().resend, issue: await readIssue(x.supabase, ID) as IssueRow, clock: () => new Date(times[Math.min(tick++, times.length - 1)]) })).toMatchObject({ kind: 'done', sent: 3 })
    expect(x.data.newsletter_send_hours.map(h => h.hour).sort()).toEqual(['2026-12-31T05:00:00.000Z', '2026-12-31T06:00:00.000Z'])
    expect(x.data.newsletter_send_hours.reduce((n, h) => n + Number(h.sent), 0)).toBe(3)
  })
})
