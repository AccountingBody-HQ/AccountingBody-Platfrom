// MK2: an issue begins at the time the team gave it, and a send that waits goes on by itself; nobody gets anything twice and
// nothing begins that nobody asked for.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { londonField, londonMoment } from './london-time'
import { ISSUE_DAY_ALLOWANCE, issueHash, planIssue, saveIssueDraft, sendIssueBatch } from './newsletter-send'
import { IN_A_WINDOW_MS, RUN_MS, STEPS_MOST, TOO_LATE_MS, WAIT_MOST_MS, runNewsletterTimetable } from './newsletter-timetable'
import { NO_PAUSE, U, mailer, people, store, type Row } from './newsletter-testkit'

const told = vi.hoisted(() => [] as string[])
vi.mock('./report-error', () => ({ reportServerError: (label: string, _e: unknown, x?: { code?: string }) => { told.push(label + (x?.code ? ` (${x.code})` : '')) } }))
beforeAll(() => { process.env.JWT_SECRET ??= 'a-made-up-secret-for-this-test-only-0123456789' })
beforeEach(() => { told.length = 0; vi.spyOn(console, 'error').mockImplementation(() => {}) })

const NOW = new Date('2027-01-05T09:01:00Z'), HASH = issueHash('ab', 'S', 'T'), ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString()
const issue = (over: Row = {}): Row => ({ id: U + '0901', platform: 'ab', subject: 'S', body: 'T', body_hash: HASH, state: 'tested', total: 0, sent: 0, failed: 0, cursor: null, started_at: null, finished_at: null, begin_at: ago(60_000), moved_at: null, topics: null, ...over })
const sending = (over: Row = {}): Row => issue({ state: 'sending', begin_at: null, total: 3, started_at: ago(30 * 3_600_000), moved_at: ago(3_600_000), ...over })
const run = (s: ReturnType<typeof store>, m: ReturnType<typeof mailer>, clock = () => NOW) => runNewsletterTimetable({ supabase: s.supabase, resend: m.resend, clock, pause: NO_PAUSE })

describe('a time for an issue', () => {
  it('is read as London means it, in winter, in summer and where the clocks change', () => {
    expect([londonMoment('2027-01-05T09:00'), londonMoment('2027-07-05T09:00')].map(d => d?.toISOString())).toEqual(['2027-01-05T09:00:00.000Z', '2027-07-05T08:00:00.000Z'])
    expect([londonMoment('2027-03-28T01:30'), londonMoment('2027-02-30T09:00'), londonMoment('tomorrow'), londonMoment(''), londonMoment(null)]).toEqual([null, null, null, null, null])
    expect(londonMoment('2027-10-31T01:30')?.toISOString()).toBe('2027-10-31T00:30:00.000Z')
    expect(londonField(new Date('2027-07-05T08:00:00Z'))).toBe('2027-07-05T09:00')
  })
  it('is kept only for a tested issue with the words on the screen, from five minutes to sixty days ahead; it can be taken back', async () => {
    const s = store({ newsletter_sends: [issue({ begin_at: null })] }), id = U + '0901', plan = (at: Date | null, seen = HASH) => planIssue({ supabase: s.supabase, id, seen, at, now: NOW }), ahead = (ms: number) => new Date(NOW.getTime() + ms)
    for (const ms of [-1, 0, 4 * 60_000, 61 * 86_400_000]) expect(await plan(ahead(ms))).toEqual({ kind: 'bad-time' })
    expect(await plan(new Date('x'))).toEqual({ kind: 'bad-time' })
    expect(await plan(ahead(3_600_000), 'f'.repeat(32))).toEqual({ kind: 'words-moved' })
    expect(await plan(ahead(3_600_000))).toEqual({ kind: 'planned', at: '2027-01-05T10:01:00.000Z' }); expect(s.data.newsletter_sends[0].begin_at).toBe('2027-01-05T10:01:00.000Z')
    expect(await plan(null)).toEqual({ kind: 'taken-back' }); expect(s.data.newsletter_sends[0].begin_at).toBeNull()
    for (const state of ['draft', 'sending', 'sent']) { s.data.newsletter_sends[0].state = state; expect(await plan(ahead(3_600_000))).toEqual({ kind: 'not-tested' }) }
  })
  it('other words take the time away: they need a test of their own', async () => {
    const s = store({ newsletter_sends: [issue()] }); await saveIssueDraft({ supabase: s.supabase, id: U + '0901', platform: 'ab', subject: 'S', text: 'Other' })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'draft', begin_at: null })
  })
})

describe('the run of the timetable', () => {
  it('begins what is due and sends it whole; what is not due, not tested or has no time stands still', async () => {
    const s = store({ newsletter_sends: [issue(), issue({ id: U + '0902', platform: 'et', begin_at: new Date(NOW.getTime() + 60_000).toISOString() }), issue({ id: U + '0903', begin_at: null }), issue({ id: U + '0904', state: 'draft', begin_at: null })], email_subscribers: [...people(3), ...people(2, 'et').map((p, i) => ({ ...p, id: U + `005${i}` }))] }), m = mailer()
    expect(await run(s, m)).toEqual({ kind: 'done', begun: 1, moved: 1, ended: 1, sent: 3, asks: 0, late: 0 })
    expect(m.sent.map(e => e.to)).toEqual(['p1@example.org', 'p2@example.org', 'p3@example.org'])
    expect(s.data.newsletter_sends.map(r => [r.state, r.begin_at === null])).toEqual([['sent', true], ['tested', false], ['tested', true], ['draft', true]])
    expect(await run(s, m)).toMatchObject({ begun: 0, sent: 0 }); expect(told).toEqual([])
  })
  it('an issue larger than the 24 hours goes on by itself when room is back, and nobody gets it twice', async () => {
    const s = store({ newsletter_sends: [issue()], email_subscribers: people(ISSUE_DAY_ALLOWANCE + 20) }), m = mailer(); let now = NOW
    expect(await run(s, m, () => now)).toMatchObject({ begun: 1, ended: 0, sent: ISSUE_DAY_ALLOWANCE })
    now = new Date(NOW.getTime() + 3 * 3_600_000); expect(await run(s, m, () => now)).toMatchObject({ sent: 0, asks: 0 })
    now = new Date(NOW.getTime() + 26 * 3_600_000); expect(await run(s, m, () => now)).toMatchObject({ ended: 1, sent: 20 })
    expect(new Set(m.sent.map(e => e.to)).size).toBe(ISSUE_DAY_ALLOWANCE + 20); expect(m.sent).toHaveLength(ISSUE_DAY_ALLOWANCE + 20); expect(told).toEqual([])
  })
  it('leaves a send alone that somebody runs in a window, and takes it up when it has stood still', async () => {
    const s = store({ newsletter_sends: [sending({ moved_at: ago(IN_A_WINDOW_MS - 1000) })], email_subscribers: people(3) }), m = mailer()
    expect(await run(s, m)).toMatchObject({ sent: 0 }); s.data.newsletter_sends[0].moved_at = ago(IN_A_WINDOW_MS); expect(await run(s, m)).toMatchObject({ sent: 3, ended: 1 })
    // One begun before the timetable was there is never taken up by itself: a person left it, and a person is asked.
    const old = store({ newsletter_sends: [sending({ moved_at: null })], email_subscribers: people(3) }), none = mailer(); expect(await run(old, none)).toMatchObject({ sent: 0, asks: 1 }); expect(none.sent).toEqual([]); expect(old.data.newsletter_sends[0].state).toBe('sending')
  })
  it('a stopped send stays stopped', async () => {
    const s = store({ newsletter_sends: [sending({ state: 'sent', stopped_at: ago(1), finished_at: ago(1) })], email_subscribers: people(3) }), m = mailer()
    expect(await run(s, m)).toMatchObject({ sent: 0 }); expect(m.asked).toEqual([])
  })
  it('steps over an address that is refused, and waits for a person when too many are', async () => {
    const s = store({ newsletter_sends: [sending()], email_subscribers: people(3) }), m = mailer(to => to === 'p2@example.org')
    expect(await run(s, m)).toMatchObject({ sent: 2, ended: 1, asks: 0 }); expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sent', sent: 2, failed: 1 })
    const all = store({ newsletter_sends: [sending({ total: 20 })], email_subscribers: people(20) }), none = mailer(() => true)
    expect(await run(all, none)).toMatchObject({ sent: 0, asks: 1 }); expect(all.data.newsletter_sends[0]).toMatchObject({ state: 'sending', failed: STEPS_MOST }); expect(told.filter(t => t.startsWith('newsletter'))).toEqual(['newsletter send waits for a person (refused)'])
  })
  it('FN1: what waits for a person waits in the next run too, stands in "Waiting for you", and goes on after her press', async () => {
    const s = store({ newsletter_sends: [sending({ total: 20 })], email_subscribers: people(20) }), none = mailer(() => true); let now = NOW
    await run(s, none, () => now); const asked = none.asked.length
    for (const quarter of [1, 2, 30]) { now = new Date(NOW.getTime() + quarter * 900_000); expect(await run(s, none, () => now)).toMatchObject({ sent: 0, asks: 1 }) }
    expect([none.asked.length, s.data.newsletter_sends[0].failed, s.data.newsletter_sends[0].moved_at]).toEqual([asked, STEPS_MOST, null])
    const { waitingCount } = await import('./waiting-counts'); expect((await waitingCount(s.supabase, 'sendAsks')).count).toBe(1)
    const good = mailer(); await sendIssueBatch({ supabase: s.supabase, resend: good.resend, issue: s.data.newsletter_sends[0] as never, clock: () => now, pause: NO_PAUSE })
    expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'sent', sent: 20 - STEPS_MOST }); expect((await waitingCount(s.supabase, 'sendAsks')).count).toBe(0)
  })
  it('FN1: an issue that waits for room keeps its time, however long it waits; a site that was down for so long takes it off', async () => {
    const s = store({ newsletter_sends: [issue()], email_subscribers: people(3), newsletter_send_hours: [{ issue_id: U + '0990', hour: ago(3_600_000), sent: ISSUE_DAY_ALLOWANCE }] }), m = mailer(); let now = NOW
    for (let quarter = 0; quarter < 88; quarter++) { now = new Date(NOW.getTime() + quarter * 900_000); expect(await run(s, m, () => now)).toMatchObject({ begun: 0, late: 0 }) }
    expect(s.data.newsletter_sends[0].begin_at).toBeTruthy(); now = new Date(NOW.getTime() + 25 * 3_600_000); expect(await run(s, m, () => now)).toMatchObject({ begun: 1, sent: 3, ended: 1 })
    const down = store({ newsletter_sends: [issue({ moved_at: ago(TOO_LATE_MS + 1000), begin_at: ago(2 * TOO_LATE_MS) })], email_subscribers: people(3) }); expect(await run(down, m)).toMatchObject({ begun: 0, late: 1 }); expect(down.data.newsletter_sends[0].begin_at).toBeNull()
  })
  it('SM1: an issue behind a send that waits for a person does not go out days late: after two days its time is taken off, and it is told', async () => {
    const s = store({ newsletter_sends: [sending({ moved_at: null }), issue({ id: U + '0902' })], email_subscribers: people(3) }), m = mailer(); let now = NOW
    for (let hour = 0; hour < 47; hour += 5) { now = new Date(NOW.getTime() + hour * 3_600_000); expect(await run(s, m, () => now)).toMatchObject({ begun: 0, late: 0, asks: 1 }) }
    now = new Date(NOW.getTime() + WAIT_MOST_MS); expect(await run(s, m, () => now)).toMatchObject({ begun: 0, late: 1 }); expect(s.data.newsletter_sends[1]).toMatchObject({ state: 'tested', begin_at: null }); expect([m.sent, told]).toEqual([[], ['newsletter did not begin at its time (late)']])
  })
  it('WR1: behind a healthy send that needs more than two days an issue keeps its time, and begins when the send has ended', async () => {
    const s = store({ newsletter_sends: [issue(), issue({ id: U + '0902' })], email_subscribers: people(ISSUE_DAY_ALLOWANCE * 3 + 5) }), m = mailer(); let now = NOW, late = 0
    for (let hour = 0; hour <= 24 * 9; hour += 3) { now = new Date(NOW.getTime() + hour * 3_600_000); const r = await run(s, m, () => now); if (r.kind === 'done') late += r.late }
    expect([late, s.data.newsletter_sends.map(r => r.state), m.sent.length, told]).toEqual([0, ['sent', 'sent'], 2 * (ISSUE_DAY_ALLOWANCE * 3 + 5), []])
  })
  it('IM2: a question on the other site, or a way that is free by now, takes no time off', async () => {
    const asks = (platform: string): Row => sending({ id: U + '0903', platform, moved_at: null }), old = { begin_at: ago(WAIT_MOST_MS + 3_600_000), moved_at: ago(900_000) }
    const other = store({ newsletter_sends: [asks('et'), sending({ total: 500, moved_at: ago(60_000) }), issue({ id: U + '0902', ...old })], email_subscribers: people(3) }); expect(await run(other, mailer())).toMatchObject({ begun: 0, late: 0 }); expect(other.data.newsletter_sends[2].begin_at).toBeTruthy()
    const free = store({ newsletter_sends: [asks('et'), issue({ id: U + '0902', ...old })], email_subscribers: people(3) }); expect(await run(free, mailer())).toMatchObject({ begun: 1, late: 0 })
    const full = store({ newsletter_sends: [asks('ab'), issue({ id: U + '0902', ...old })], email_subscribers: people(3), newsletter_send_hours: [{ issue_id: U + '0990', hour: ago(3_600_000), sent: ISSUE_DAY_ALLOWANCE }] }); expect(await run(full, mailer())).toMatchObject({ begun: 0, late: 0 })   // no room: that passes by itself, and is no reason
    const own = store({ newsletter_sends: [asks('ab'), issue({ id: U + '0902', ...old })], email_subscribers: people(3) }); expect(await run(own, mailer())).toMatchObject({ begun: 0, late: 1 })
  })
  it('SM1: a new time that a person sets in the moment of a late run stands', async () => {
    const s = store({ newsletter_sends: [issue({ begin_at: ago(TOO_LATE_MS + 1000) })], email_subscribers: people(3) }), fresh = new Date(NOW.getTime() + 3_600_000).toISOString(); let asked = 0
    const db = new Proxy(s.supabase as object, { get: (o, k) => k === 'from' ? (t: string) => { if (t === 'newsletter_sends' && ++asked === 2) s.data.newsletter_sends[0].begin_at = fresh; return (o as { from: (t: string) => unknown }).from(t) } : Reflect.get(o, k) })
    await run({ ...s, supabase: db as typeof s.supabase }, mailer()); expect([asked > 1, s.data.newsletter_sends[0].begin_at]).toEqual([true, fresh])
  })
  it('FN1: a time taken back, or moved, in the very moment of a run does not begin, and nothing is told', async () => {
    for (const begin_at of [null, new Date(NOW.getTime() + 3_600_000).toISOString()]) {
      const s = store({ newsletter_sends: [issue()], email_subscribers: people(3) }), m = mailer()
      const db = new Proxy(s.supabase as object, { get: (o, k) => k === 'from' ? (t: string) => { if (t === 'email_subscribers') s.data.newsletter_sends[0].begin_at = begin_at; return (o as { from: (t: string) => unknown }).from(t) } : Reflect.get(o, k) })
      expect(await run({ ...s, supabase: db as typeof s.supabase }, m)).toMatchObject({ begun: 0, late: 0, sent: 0 }); expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'tested', begin_at }); expect([m.sent, told]).toEqual([[], []])
    }
  })
  it('an e-mail that was on its way long ago is a question for a person: nothing is sent', async () => {
    const s = store({ newsletter_sends: [sending({ pending_id: U + '0001', pending_at: ago(21 * 3_600_000) })], email_subscribers: people(3) }), m = mailer()
    expect(await run(s, m)).toMatchObject({ sent: 0, asks: 1 }); expect([m.asked, s.data.newsletter_sends[0].pending_id]).toEqual([[], U + '0001'])
  })
  it('an issue whose time passed long ago, or that has nobody to go to, does not begin: its time is taken off and it is told', async () => {
    const s = store({ newsletter_sends: [issue({ begin_at: ago(TOO_LATE_MS + 1000) })], email_subscribers: people(3) }), m = mailer()
    expect(await run(s, m)).toMatchObject({ begun: 0, late: 1, sent: 0 }); expect(s.data.newsletter_sends[0]).toMatchObject({ state: 'tested', begin_at: null })
    const empty = store({ newsletter_sends: [issue()] }); expect(await run(empty, m)).toMatchObject({ begun: 0, late: 1 })
    expect(told).toEqual(['newsletter did not begin at its time (late)', 'newsletter did not begin at its time (nobody)'])
  })
  it('two issues for one site at one time: the second begins when the first has ended', async () => {
    const s = store({ newsletter_sends: [issue(), issue({ id: U + '0902', begin_at: ago(30_000) })], email_subscribers: people(2) }), m = mailer()
    expect(await run(s, m)).toMatchObject({ begun: 1, ended: 1, sent: 2 }); expect(s.data.newsletter_sends[1]).toMatchObject({ state: 'tested', begin_at: ago(30_000) }); expect(await run(s, m)).toMatchObject({ begun: 1, sent: 2 })
  })
  it('ends well inside its time, and a database that does not answer ends the run', async () => {
    let t = NOW.getTime(); const s = store({ newsletter_sends: [sending({ total: 60 })], email_subscribers: people(60) }), m = mailer(() => false, () => { t += 8_000 })
    await run(s, m, () => new Date(t)); expect(m.sent.length).toBeLessThanOrEqual(25); expect(t - NOW.getTime()).toBeLessThan(300_000); expect(RUN_MS).toBeLessThanOrEqual(180_000)
    for (const on of ['read', 'write'] as const) expect(await run(store({ newsletter_sends: [issue()], email_subscribers: people(1) }, { table: 'newsletter_sends', on }), mailer())).toEqual({ kind: 'server-error' })
  })
  it('only the timetable\'s own key starts it', async () => {
    vi.resetModules(); const { GET } = await import('@/app/api/cron/newsletter/route'), ask = (key?: string) => GET(new NextRequest('https://x/api/cron/newsletter', key ? { headers: { authorization: `Bearer ${key}` } } : undefined))
    vi.stubEnv('CRON_SECRET', ''); expect((await ask('a')).status).toBe(503); vi.stubEnv('CRON_SECRET', 'right'); expect([(await ask()).status, (await ask('wrong')).status]).toEqual([401, 401]); vi.unstubAllEnvs()
  })
})
