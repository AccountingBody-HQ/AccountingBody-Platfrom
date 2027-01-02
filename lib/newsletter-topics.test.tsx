// MK1: a reader chooses what the newsletter sends; an issue says what it covers; the count, the list and the last look use one rule.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { TOPICS, keptTopics, readTopics, readersRule, topicsSaid, wants, type Topic } from './newsletter-topics'
import { ISSUE_DAY_ALLOWANCE, countConfirmed, issueHash, saveIssueDraft, sendIssueBatch, startIssue, testIssue } from './newsletter-send'
import { NO_PAUSE, U, mailer, people, store, type Row } from './newsletter-testkit'
import { signChoicesToken, signUnsubscribeToken, verifyChoicesToken, verifyUnsubscribeToken } from './newsletter-tokens'
import { readChoices, saveChoices } from './newsletter-choices'
import { unsubscribeByToken } from './newsletter-unsubscribe'
import ChoicesForm from '@/app/newsletter/choices/ChoicesForm'

vi.mock('./report-error', () => ({ reportServerError: () => {} }))
beforeAll(() => { process.env.JWT_SECRET ??= 'a-made-up-secret-for-this-test-only-0123456789' })
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
const NOW = new Date('2027-01-02T05:00:00Z')

describe('the rule', () => {
  it('a choice is our topics, each once and in our order; all of them is everything', () => {
    expect(readTopics(['news', 'jobs', 'news'])).toEqual({ ok: true, topics: ['jobs', 'news'] })
    expect(readTopics([...TOPICS].reverse())).toEqual({ ok: true, topics: null })
    for (const bad of [[], ['jobs', 'cars'], 'jobs', null, undefined, {}, [1], ['jobs', 'jobs', 'jobs', 'jobs', 'jobs']]) expect(readTopics(bad)).toEqual({ ok: false })
    expect([keptTopics(null), keptTopics(['cars']), keptTopics(['cars', 'study']), keptTopics([...TOPICS]), keptTopics('jobs')]).toEqual([null, null, ['study'], null, null])
  })
  it('a reader gets an issue that covers one wanted thing; who never chose gets each, and an issue of everything goes to each', () => {
    expect([wants(null, ['jobs']), wants(['jobs'], null), wants(['jobs', 'news'], ['news', 'study']), wants(['jobs'], ['news', 'study'])]).toEqual([true, true, true, false])
    expect([readersRule(null), readersRule(['jobs', 'news'])]).toEqual([null, 'topics.is.null,topics.ov.{jobs,news}'])
    expect([topicsSaid(null), topicsSaid(['jobs']), topicsSaid(['jobs', 'study', 'news'])]).toEqual(['everything', 'Jobs', 'Jobs, Study and exams and News'])
  })
  it('the words, the database step and the list name the same topics', () => {
    const step = readFileSync('migrations/0093_newsletter_topics.sql', 'utf8')
    expect(step.split(`ARRAY['${TOPICS.join("', '")}']`).length - 1).toBe(2)
    expect(step).not.toMatch(/^\s*(UPDATE|DELETE|INSERT)\b/m)
  })
})

describe('an issue that covers some topics', () => {
  const readers = (): Row[] => people(5).map((p, i) => ({ ...p, topics: [null, ['jobs'], ['news'], ['jobs', 'study'], null][i] }))
  const issue = (topics: Topic[] | null, over: Row = {}): Row => ({ id: U + '0901', platform: 'ab', subject: 'S', body: 'T', body_hash: issueHash('ab', 'S', 'T', topics), state: 'tested', total: 0, sent: 0, failed: 0, cursor: null, started_at: null, finished_at: null, topics, ...over })
  it('is counted, begun and sent to those who want it or never chose, and to nobody else', async () => {
    const s = store({ newsletter_sends: [issue(['jobs'])], email_subscribers: readers() }), m = mailer()
    expect([await countConfirmed(s.supabase, 'ab'), await countConfirmed(s.supabase, 'ab', ['jobs']), await countConfirmed(s.supabase, 'ab', ['scholarships'])]).toEqual([5, 4, 2])
    expect(await startIssue({ supabase: s.supabase, id: U + '0901', seen: issueHash('ab', 'S', 'T', ['jobs']), now: NOW })).toMatchObject({ kind: 'started', total: 4 })
    expect(await sendIssueBatch({ supabase: s.supabase, resend: m.resend, issue: s.data.newsletter_sends[0] as never, now: NOW, pause: NO_PAUSE })).toMatchObject({ kind: 'done', sent: 4 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org', 'p4@example.org', 'p5@example.org'])
  })
  it('passes by one who chose other things while the send ran', async () => {
    const s = store({ newsletter_sends: [issue(['jobs'], { state: 'sending', total: 4, started_at: NOW.toISOString() })], email_subscribers: readers() })
    const m = mailer(() => false, to => { if (to === 'p2@example.org') s.data.email_subscribers[3].topics = ['news'] })
    await sendIssueBatch({ supabase: s.supabase, resend: m.resend, issue: s.data.newsletter_sends[0] as never, now: NOW, pause: NO_PAUSE })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org', 'p5@example.org'])
  })
  it('a reader who begins to want it while it goes out takes nobody\'s place: the last of the list still gets it', async () => {
    const s = store({ newsletter_sends: [issue(['jobs'], { state: 'sending', total: 4, started_at: NOW.toISOString() })], email_subscribers: readers() })
    const m = mailer(() => false, to => { if (to === 'p1@example.org') s.data.email_subscribers[2].topics = ['jobs'] })
    const later = people(1).map(p => ({ ...p, id: U + '0099', email: 'new@example.org', subscribed_at: '2027-01-03T00:00:00Z' })); s.data.email_subscribers.push(...later)
    let step; do { step = await sendIssueBatch({ supabase: s.supabase, resend: m.resend, issue: s.data.newsletter_sends[0] as never, now: NOW, pause: NO_PAUSE }) } while (step.kind === 'more')
    expect(step).toMatchObject({ kind: 'done' }); expect(m.sent.map(e => e.to)).toContain('p5@example.org'); expect(m.sent.map(e => e.to)).not.toContain('new@example.org'); expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sent', sent: m.sent.length }); expect(Number(s.data.newsletter_sends[0].total)).toBeGreaterThanOrEqual(m.sent.length)
  })
  it('of more than a batch, the places of those who began to want it are added to the number', async () => {
    const many = people(30).map((p, i) => ({ ...p, topics: i === 27 ? ['news'] : ['jobs'] })), s = store({ newsletter_sends: [issue(['jobs'], { state: 'sending', total: 29, started_at: NOW.toISOString() })], email_subscribers: many as Row[] }), m = mailer(() => false, to => { if (to === 'p3@example.org') s.data.email_subscribers[27].topics = ['jobs'] })
    let step; do { step = await sendIssueBatch({ supabase: s.supabase, resend: m.resend, issue: s.data.newsletter_sends[0] as never, now: NOW, pause: NO_PAUSE }) } while (step.kind === 'more')
    expect([step.kind, m.sent.length, s.data.newsletter_sends[0].total]).toEqual(['done', 30, 30])
  })
  it('a list that ends with the last place of the day is at its end; one more reader and it waits for room', async () => {
    const other = { issue_id: U + '0902', hour: '2027-01-02T04:00:00.000Z', sent: ISSUE_DAY_ALLOWANCE - 4 }
    for (const [n, kind] of [[4, 'done'], [5, 'stopped']] as const) for (const topics of [['jobs'], null] as (Topic[] | null)[]) {
      const s = store({ newsletter_sends: [issue(topics, { state: 'sending', total: n, started_at: NOW.toISOString() })], email_subscribers: people(n) as Row[], newsletter_send_hours: [other] }), m = mailer()
      const step = await sendIssueBatch({ supabase: s.supabase, resend: m.resend, issue: s.data.newsletter_sends[0] as never, now: NOW, pause: NO_PAUSE })
      expect([step.kind, m.sent.length, s.data.newsletter_sends[0].state]).toEqual([kind, 4, n === 4 ? 'sent' : 'sending'])
    }
  })
  it('every e-mail carries its own link to choose, which is no link to leave; the test carries the bare page', async () => {
    const s = store({ newsletter_sends: [issue(null, { state: 'sending', total: 5, started_at: NOW.toISOString() })], email_subscribers: readers() }), m = mailer()
    await sendIssueBatch({ supabase: s.supabase, resend: m.resend, issue: s.data.newsletter_sends[0] as never, now: NOW, pause: NO_PAUSE })
    const token = decodeURIComponent(/Choose what we send you: https:\/\/accountingbody\.com\/newsletter\/choices\?token=(\S+)/.exec(m.sent[1].text)?.[1] ?? '')
    expect(await verifyChoicesToken(token)).toEqual({ id: U + '0002', platform: 'ab' })
    expect(await verifyUnsubscribeToken(token)).toBeNull()
    expect(m.sent[1].html).toContain('/newsletter/choices?token=')
    const t = store({ newsletter_sends: [issue(['news'], { state: 'draft' })] }), mt = mailer()
    expect(await testIssue({ supabase: t.supabase, resend: mt.resend, id: U + '0901', to: 'team@example.org' })).toEqual({ kind: 'tested' })
    expect(mt.sent[0].text).toContain('Choose what we send you: https://accountingbody.com/newsletter/choices\n')
  })
  it('what an issue covers is part of what was tested: another choice needs another test', async () => {
    const s = store({ newsletter_sends: [], email_subscribers: readers() })
    const made = await saveIssueDraft({ supabase: s.supabase, id: null, platform: 'ab', subject: 'S', text: 'T', topics: ['news', 'jobs'] })
    expect(made).toMatchObject({ kind: 'saved', hash: issueHash('ab', 'S', 'T', ['jobs', 'news']) })
    expect(s.data.newsletter_sends[0].topics).toEqual(['jobs', 'news'])
    s.data.newsletter_sends[0].state = 'tested'; s.data.newsletter_sends[0].topics = ['jobs']
    expect(await startIssue({ supabase: s.supabase, id: String(s.data.newsletter_sends[0].id), seen: issueHash('ab', 'S', 'T', ['jobs', 'news']) })).toEqual({ kind: 'not-tested' })
    expect(await saveIssueDraft({ supabase: s.supabase, id: null, platform: 'ab', subject: 'S', text: 'T', topics: [] })).toEqual({ kind: 'no-topic' })
  })
})

describe('the choice of a reader', () => {
  const own = () => signChoicesToken({ id: U + '0001', platform: 'ab' })
  it('is read and kept by the link of the reader alone', async () => {
    const s = store({ email_subscribers: people(2) }), db = () => s.supabase, token = await own()
    expect(await readChoices(db, token)).toEqual({ kind: 'read', topics: null })
    expect(await saveChoices(db, token, ['news'])).toEqual({ kind: 'saved', topics: ['news'] })
    expect(s.data.email_subscribers.map(r => r.topics ?? null)).toEqual([['news'], null])
    expect(await readChoices(db, token)).toEqual({ kind: 'read', topics: ['news'] })
    expect(await saveChoices(db, token, [...TOPICS])).toEqual({ kind: 'saved', topics: null })
    expect(s.data.email_subscribers[0]).toMatchObject({ topics: null, status: 'subscribed' })
  })
  it('no other link, no empty choice and no person who has left changes anything', async () => {
    const s = store({ email_subscribers: people(1) }), db = () => s.supabase
    for (const token of ['', 'x', undefined, await signUnsubscribeToken({ id: U + '0001', platform: 'ab' })]) {
      expect(await saveChoices(db, token, ['news'])).toEqual({ kind: 'invalid' }); expect(await readChoices(db, token)).toEqual({ kind: 'invalid' })
    }
    expect(await saveChoices(db, await signChoicesToken({ id: U + '0001', platform: 'et' }), ['news'])).toEqual({ kind: 'left' })
    expect(await saveChoices(db, await own(), [])).toEqual({ kind: 'nothing-chosen' })
    for (const status of ['unsubscribed', 'bounced', 'complained']) {
      s.data.email_subscribers[0].status = status
      expect([await readChoices(db, await own()), await saveChoices(db, await own(), ['news'])]).toEqual([{ kind: 'left' }, { kind: 'left' }])
      expect(s.data.email_subscribers[0]).toMatchObject({ status }); expect(s.data.email_subscribers[0].topics ?? null).toBeNull()
    }
  })
  it('a database that does not answer is said as such', async () => {
    const read = store({ email_subscribers: people(1) }, { table: 'email_subscribers', on: 'read' }), write = store({ email_subscribers: people(1) }, { table: 'email_subscribers', on: 'write' })
    expect(await readChoices(() => read.supabase, await own())).toEqual({ kind: 'server-error' })
    expect(await saveChoices(() => write.supabase, await own(), ['news'])).toEqual({ kind: 'server-error' })
  })
  it('the form shows the choice as it stands, each box with its name', () => {
    const html = renderToStaticMarkup(<ChoicesForm token="t" kept={['news']} site="AccountingBody" />)
    expect(html.match(/<input type="checkbox"/g)).toHaveLength(4)
    expect(/<input[^>]*value="news"[^>]*>/.exec(html)?.[0]).toContain('checked')
    expect(/<input[^>]*value="jobs"[^>]*>/.exec(html)?.[0]).not.toContain('checked')
    expect(renderToStaticMarkup(<ChoicesForm token="t" kept={null} site="EthioTax" />).match(/checked=""/g)).toHaveLength(4)
  })
  it('leaving takes the choice along; one made while waiting for the confirmation is kept, by the sign-up and by the press', async () => {
    const s = store({ email_subscribers: [{ ...people(1)[0], topics: ['news'] }] })
    expect(await unsubscribeByToken(s.supabase, await signUnsubscribeToken({ id: U + '0001', platform: 'ab' }), NOW)).toEqual({ kind: 'done' })
    expect(s.data.email_subscribers[0]).toMatchObject({ status: 'unsubscribed', topics: null })
    s.data.email_subscribers[0].status = 'pending'; expect(await saveChoices(() => s.supabase, await own(), ['jobs'])).toEqual({ kind: 'saved', topics: ['jobs'] })
    for (const file of ['app/api/confirm-subscription/route.ts', 'lib/newsletter-signup.ts']) expect(readFileSync(file, 'utf8')).not.toContain('topics')
    expect(readFileSync('lib/newsletter-returns.ts', 'utf8')).toContain('unsubscribed_at: new Date().toISOString(), topics: null })')
  })
})
