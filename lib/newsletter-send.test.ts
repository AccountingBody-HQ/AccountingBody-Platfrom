// W2-1: one issue of the newsletter to the confirmed subscribers of one site.
import { beforeAll, describe, expect, it } from 'vitest'
import { ISSUE_BATCH, ISSUE_DAY_ALLOWANCE, ISSUE_PAUSE_MS, ISSUE_SUBJECT_MOST, ISSUE_TEXT_MOST, issueHash, issueHtml, issueParts, issuePlain, issueSubject, issueText, sendIssueBatch, sendIssueTest, withinAllowance, type IssueMailer, type IssueRow } from './newsletter-send'
import { verifyUnsubscribeToken } from './newsletter-tokens'
import { AB_CONTACT_BRAND, ET_CONTACT_BRAND } from './contact-brand'

beforeAll(() => { process.env.JWT_SECRET ??= 'a-made-up-secret-for-this-test-only-0123456789' })

type Sent = { to: string; subject: string; html: string; text: string; headers?: Record<string, string>; key?: string; from: string }
function mailer(refuse: (to: string) => boolean = () => false): { resend: IssueMailer; sent: Sent[]; asked: string[] } {
  const sent: Sent[] = [], asked: string[] = []
  return { sent, asked, resend: { emails: { send: async (message, options) => {
    asked.push(message.to)
    if (refuse(message.to)) return { data: null, error: { name: 'validation_error', statusCode: 422 } }
    sent.push({ ...message, key: options?.idempotencyKey }); return { data: { id: 'x' }, error: null }
  } } } }
}
type Person = { id: string; email: string; platform: string; status: string }
/** A stand-in for the two tables: it answers the reads and keeps the writes that sendIssueBatch makes. */
function db(people: Person[], opts: { readFails?: boolean; writeFails?: boolean } = {}) {
  const writes: { change: Record<string, unknown>; id?: string; state?: string }[] = []
  const supabase = { from: (table: string) => {
    if (table === 'newsletter_sends') return { update: (change: Record<string, unknown>) => { const w: { change: Record<string, unknown>; id?: string; state?: string } = { change }; writes.push(w)
      const step = { eq: (k: string, v: string) => { if (k === 'id') w.id = v; if (k === 'state') w.state = v; return step }, then: (done: (v: { error: unknown }) => void) => done({ error: opts.writeFails ? { code: '57014' } : null }) }; return step } }
    let rows = people.slice(), most = 1000
    const q = {
      select: () => q, eq: (k: keyof Person, v: string) => { rows = rows.filter(r => r[k] === v); return q }, gt: (k: keyof Person, v: string) => { rows = rows.filter(r => r[k] > v); return q },
      order: () => { rows.sort((a, b) => (a.id < b.id ? -1 : 1)); return q }, limit: (n: number) => { most = n; return q },
      then: (done: (v: { data: unknown; error: unknown }) => void) => done(opts.readFails ? { data: null, error: { code: '57014' } } : { data: rows.slice(0, most).map(r => ({ id: r.id, email: r.email })), error: null }),
    }
    return q
  } }
  return { supabase: supabase as never, writes }
}
const person = (n: number, over: Partial<Person> = {}): Person => ({ id: '00000000-0000-4000-8000-00000000' + String(n).padStart(4, '0'), email: `p${n}@example.org`, platform: 'ab', status: 'subscribed', ...over })
const issue = (over: Partial<IssueRow> = {}): IssueRow => ({ id: 'issue-1', platform: 'ab', subject: 'This week', body: 'Hello.\n\nhttps://accountingbody.com/jobs', body_hash: 'h', state: 'sending', total: 3, sent: 0, failed: 0, cursor: null, ...over })

const NO_PAUSE = async () => {}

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
  it('writes to the confirmed subscribers of the issue\'s site alone, each once, each with its own link and headers', async () => {
    const people = [person(1), person(2, { status: 'unsubscribed' }), person(3, { platform: 'et' }), person(4, { status: 'pending' }), person(5)]
    const m = mailer(), d = db(people)
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue(), now: new Date('2026-12-31T05:00:00Z') })).toEqual({ kind: 'done', sent: 2, failed: 0 })
    expect(m.sent.map(s => s.to)).toEqual(['p1@example.org', 'p5@example.org'])
    expect(m.sent.map(s => s.key)).toEqual(['newsletter/issue-1/00000000-0000-4000-8000-000000000001', 'newsletter/issue-1/00000000-0000-4000-8000-000000000005'])
    expect(m.sent[0].from).toBe('Accounting Body <noreply@accountingbody.com>')
    for (const [i, id] of [[0, '00000000-0000-4000-8000-000000000001'], [1, '00000000-0000-4000-8000-000000000005']] as const) {
      const link = /Unsubscribe: (\S+)/.exec(m.sent[i].text)?.[1] ?? '', token = decodeURIComponent(link.split('token=')[1] ?? '')
      expect(link.startsWith('https://accountingbody.com/unsubscribe?token=')).toBe(true)
      expect(await verifyUnsubscribeToken(token)).toMatchObject({ id, platform: 'ab' })
      expect(m.sent[i].html).toContain(link.replace(/&/g, '&amp;'))
      expect(m.sent[i].headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
      const one = /^<https:\/\/accountingbody\.com\/api\/unsubscribe\?token=([^>]+)>$/.exec(m.sent[i].headers?.['List-Unsubscribe'] ?? '')
      expect(await verifyUnsubscribeToken(decodeURIComponent(one?.[1] ?? ''))).toMatchObject({ id, platform: 'ab' })
    }
    expect(d.writes).toEqual([{ change: { sent: 2, failed: 0, cursor: '00000000-0000-4000-8000-000000000005', state: 'sent', finished_at: '2026-12-31T05:00:00.000Z' }, id: 'issue-1', state: 'sending' }])
  })
  it('takes the next addresses behind the last one done, a batch at a time, and ends when fewer than a batch are left', async () => {
    const people = Array.from({ length: ISSUE_BATCH + 3 }, (_, i) => person(i + 1)), m = mailer(), d = db(people)
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue() })).toEqual({ kind: 'more', sent: ISSUE_BATCH, failed: 0 })
    const last = '00000000-0000-4000-8000-00000000' + String(ISSUE_BATCH).padStart(4, '0')
    expect(d.writes[0].change).toEqual({ sent: ISSUE_BATCH, failed: 0, cursor: last })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue({ sent: ISSUE_BATCH, cursor: last }) })).toMatchObject({ kind: 'done', sent: ISSUE_BATCH + 3 })
    expect(m.sent).toHaveLength(ISSUE_BATCH + 3)
    expect(new Set(m.sent.map(s => s.to)).size).toBe(ISSUE_BATCH + 3)
    expect(new Set(m.sent.map(s => s.key)).size).toBe(ISSUE_BATCH + 3)
  })
  it('a list of exactly one batch asks once more and then ends with nothing sent', async () => {
    const people = Array.from({ length: ISSUE_BATCH }, (_, i) => person(i + 1)), m = mailer(), d = db(people)
    expect((await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue() })).kind).toBe('more')
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue({ sent: ISSUE_BATCH, cursor: d.writes[0].change.cursor as string }) })).toEqual({ kind: 'done', sent: ISSUE_BATCH, failed: 0 })
    expect(m.sent).toHaveLength(ISSUE_BATCH)
  })
  it('stops at an address that the mail service refuses, keeps what went, and goes on behind it only when told to step over it', async () => {
    const people = [person(1), person(2), person(3)], m = mailer(to => to === 'p2@example.org'), d = db(people)
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue() })).toEqual({ kind: 'stopped', sent: 1, failed: 0 })
    expect(d.writes[0].change).toEqual({ sent: 1, failed: 0, cursor: '00000000-0000-4000-8000-000000000001' })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue({ sent: 1, cursor: '00000000-0000-4000-8000-000000000001' }) })).toEqual({ kind: 'stopped', sent: 1, failed: 0 })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue({ sent: 1, cursor: '00000000-0000-4000-8000-000000000001' }), skipFirst: true })).toMatchObject({ kind: 'done', sent: 2, failed: 1 })
    expect(d.writes[2].change).toMatchObject({ sent: 2, failed: 1, cursor: '00000000-0000-4000-8000-000000000003', state: 'sent' })
    expect(m.sent.map(s => s.to)).toEqual(['p1@example.org', 'p3@example.org'])
    expect(m.asked.filter(to => to === 'p2@example.org')).toHaveLength(2)
  })
  it('stops, with nothing sent to that address, when its unsubscribe link cannot be made', async () => {
    const m = mailer(), d = db([person(1), { ...person(2), id: 'not-an-id' }])
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue() })).toEqual({ kind: 'stopped', sent: 1, failed: 0 })
    expect(m.asked).toEqual(['p1@example.org'])
  })
  it('pauses between two e-mails, and not before the first, behind the last or for an address that is stepped over', async () => {
    const waits: number[] = [], m = mailer(), d = db([person(1), person(2), person(3), person(4)])
    await sendIssueBatch({ supabase: d.supabase, resend: m.resend, issue: issue(), skipFirst: true, pause: async ms => { waits.push(ms) } })
    expect(m.sent).toHaveLength(3)
    expect(waits).toEqual([ISSUE_PAUSE_MS, ISSUE_PAUSE_MS])
    expect(ISSUE_PAUSE_MS).toBeGreaterThanOrEqual(500)
    expect(ISSUE_BATCH * (ISSUE_PAUSE_MS + 1500)).toBeLessThan(120_000)
  })
  it('sends nothing for an issue that is not being sent, and nothing when the list cannot be read', async () => {
    for (const state of ['draft', 'tested', 'sent'] as const) { const m = mailer(), d = db([person(1)]); expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue({ state }) })).toEqual({ kind: 'not-sending' }); expect([m.asked.length, d.writes.length]).toEqual([0, 0]) }
    const m = mailer(), d = db([person(1)], { readFails: true })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue() })).toEqual({ kind: 'server-error' })
    expect([m.asked.length, d.writes.length]).toEqual([0, 0])
  })
  it('says so when the progress cannot be written, and the same keys go out again on the next call', async () => {
    const m = mailer(), d = db([person(1), person(2)], { writeFails: true })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue() })).toEqual({ kind: 'server-error' })
    expect(await sendIssueBatch({ pause: NO_PAUSE, supabase: d.supabase, resend: m.resend, issue: issue() })).toEqual({ kind: 'server-error' })
    expect(m.sent.map(s => s.key)).toEqual(['newsletter/issue-1/00000000-0000-4000-8000-000000000001', 'newsletter/issue-1/00000000-0000-4000-8000-000000000002', 'newsletter/issue-1/00000000-0000-4000-8000-000000000001', 'newsletter/issue-1/00000000-0000-4000-8000-000000000002'])
  })
})
