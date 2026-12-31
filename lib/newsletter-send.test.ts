// W2-1: one issue of the newsletter to the confirmed subscribers of one site.
import { beforeAll, describe, expect, it } from 'vitest'
import { CONFIRMED_RULE, OWNER_STATEMENT_AT, ISSUE_BATCH, ISSUE_DAY_ALLOWANCE, ISSUE_PAUSE_MS, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, issueHash, issueHtml, issueParts, issueKey, issuePlain, issueSubject, issueText, readIssue, sendIssueBatch, sendIssueTest, withinAllowance, type IssueMailer, type IssueRow } from './newsletter-send'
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
    expect(html).toContain('<a href="https://accountingbody.com/unsubscribe?token=a&amp;b" style="color:#64748b;">Unsubscribe</a>')
    expect(html).toContain('Accounting Body')
    expect(html).not.toMatch(/<img|open\.|track/i)
    expect(issueHtml(ET_CONTACT_BRAND, 'S', 'T', 'u')).toContain('ethiotax.com')
    expect(issuePlain(AB_CONTACT_BRAND, 'Hello.', 'https://accountingbody.com/unsubscribe?token=a')).toBe('Hello.\n\n--\nYou get this e-mail because you confirmed your subscription at accountingbody.com.\nUnsubscribe: https://accountingbody.com/unsubscribe?token=a\n')
  })
})

describe('the allowance of a day', () => {
  it('a send begins only when it fits beside what already went out', () => {
    expect([withinAllowance(1, 0), withinAllowance(ISSUE_DAY_ALLOWANCE, 0), withinAllowance(ISSUE_DAY_ALLOWANCE + 1, 0), withinAllowance(10, ISSUE_DAY_ALLOWANCE - 10), withinAllowance(10, ISSUE_DAY_ALLOWANCE - 9), withinAllowance(0, 0)]).toEqual([true, true, false, true, false, false])
    expect(ISSUE_DAY_ALLOWANCE).toBeLessThanOrEqual(100)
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
  const run = async (w: ReturnType<typeof store>, resend: IssueMailer, more: { skipFirst?: boolean; skipAt?: number; pause?: (ms: number) => Promise<void> } = {}) => sendIssueBatch({ pause: NO_PAUSE, supabase: w.supabase, resend, issue: await readIssue(w.supabase, ID) as IssueRow, now: NOW, ...more })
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
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'refused', sent: 1, failed: 0 })
    expect(row(w)).toMatchObject({ state: 'sending', sent: 1, failed: 0, cursor: U + '0001' })
    expect(await run(w, m.resend)).toEqual({ kind: 'stopped', why: 'refused', sent: 1, failed: 0 })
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
  it('a send taken up again more than a day after its start is held against the day anew', async () => {
    const old = { started_at: '2026-12-30T04:00:00Z', total: 30, sent: 10, cursor: U + '0010' }
    const busy = world(people(30), old); busy.data.newsletter_sends.push({ id: U + '0902', platform: 'et', state: 'sent', total: ISSUE_DAY_ALLOWANCE - 19, sent: ISSUE_DAY_ALLOWANCE - 19, started_at: '2026-12-31T03:00:00Z' })
    const m = mailer()
    expect(await run(busy, m.resend)).toEqual({ kind: 'stopped', why: 'day', sent: 10, failed: 0 })
    expect(m.asked).toHaveLength(0)
    const free = world(people(30), old); free.data.newsletter_sends.push({ id: U + '0902', platform: 'et', state: 'sent', total: ISSUE_DAY_ALLOWANCE - 20, sent: ISSUE_DAY_ALLOWANCE - 20, started_at: '2026-12-31T03:00:00Z' })
    expect(await run(free, m.resend)).toEqual({ kind: 'done', sent: 30, failed: 0 })
    // Inside its first day a send was held against the day at its start, and is not asked again.
    const young = world(people(30), { ...old, started_at: '2026-12-31T04:00:00Z' }); young.data.newsletter_sends.push({ id: U + '0902', platform: 'et', state: 'sent', total: 70, sent: 70, started_at: '2026-12-31T03:00:00Z' })
    expect((await run(young, mailer().resend)).kind).toBe('done')
  })
  it('NL5: a row with no confirmation on record that subscribed BEFORE the owner\'s statement gets the issue; one from the statement on does not', async () => {
    const before = '2026-12-31T09:59:59Z'
    const list = [people(1)[0], { ...people(2)[1], last_confirmation_sent_at: null, subscribed_at: before }, { ...people(3)[2], last_confirmation_sent_at: null, subscribed_at: AFTER }, { ...people(4)[3], last_confirmation_sent_at: null, subscribed_at: '2027-01-05T00:00:00Z' },
      { ...people(5)[4], last_confirmation_sent_at: null, subscribed_at: before, status: 'unsubscribed' }, { ...people(6, 'et')[5], last_confirmation_sent_at: null, subscribed_at: before }, { ...people(7)[6], last_confirmation_sent_at: '2027-01-06T00:00:00Z', subscribed_at: '2027-01-06T00:05:00Z' }]
    const m = mailer(), w = store({ newsletter_sends: [sending({ total: 3 })], email_subscribers: list })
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
    const faulty = store({ newsletter_sends: [sending({ total: 5 })], email_subscribers: people(5) }, { table: 'newsletter_sends', on: 'write', after: 1, times: 1 })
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
  it('says so when the progress cannot be written, and the next call sends that one address under the same key', async () => {
    const m = mailer(), w = world(people(2), {}, { table: 'newsletter_sends', on: 'write' })
    expect(await run(w, m.resend)).toEqual({ kind: 'server-error' })
    expect(await run(w, m.resend)).toEqual({ kind: 'server-error' })
    expect(m.sent.map(e => e.key)).toEqual([issueKey(ID, 'p1@example.org'), issueKey(ID, 'p1@example.org')])
  })
})
