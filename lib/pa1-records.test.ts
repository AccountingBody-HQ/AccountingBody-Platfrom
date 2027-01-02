// @vitest-environment node
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdminPath } from './middleware-logic'
import { FREELANCING_PATHWAY } from './freelancing-pathway'
import { waitingItems } from './admin-waiting'
import { NOTED_SINCE, TOLD_WORDS, decidedBefore, mailRefused, untoldIn } from './decision-told'
import { DECISION_WORDS, RECORD_WORDS, REPLY_WORDS, countStatuses, inboxStatus, isPersonTable, londonDate, statusAfterReply, statusChange } from './admin-records'

// PA1 (part 2): the records of people. The real routes on a played table and a played mail service.

type Row = Record<string, unknown>
const w = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null, signedIn: true, writes: [] as { patch: Record<string, unknown>; where: [string, unknown][] }[],
  mails: [] as { mail: Record<string, unknown>; options: { idempotencyKey?: string } | undefined }[], answer: { data: { id: 'm1' }, error: null } as unknown,
  gone: false, writeFails: 0, reports: [] as string[], during: undefined as (() => void) | undefined,
}))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => w.signedIn, signedOutResponse: () => new Response('{}', { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { w.reports.push(label) } }))
vi.mock('resend', () => ({ Resend: class { emails = { send: async (mail: Row, options?: { idempotencyKey?: string }) => { w.mails.push({ mail, options }); w.during?.(); return w.answer } } } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: () => {
  let patch: Row | null = null; const where: [string, unknown][] = []
  const run = async () => {
    if (!patch) return { data: w.row && { ...w.row }, error: null }
    w.writes.push({ patch, where })
    if (w.writeFails > 0) { w.writeFails -= 1; return { data: null, error: { code: 'XX000', message: 'a person\'s row' } } }
    if (w.gone || !w.row || where.some(([k, v]) => k !== 'id' && w.row![k] !== v)) return { data: [], error: null }
    Object.assign(w.row, patch)
    return { data: [{ id: w.row.id }], error: null }
  }
  const q = {
    select: () => q, update: (p: Row) => { patch = p; return q }, eq: (k: string, v: unknown) => { where.push([k, v]); return q }, is: (k: string, v: unknown) => { where.push([k, v]); return q },
    maybeSingle: run, single: run, then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no),
  }
  return q
} }) }))

const folder = getAdminPath()
const post = async (route: string, body: Row) => {
  const { POST } = await import(/* @vite-ignore */ join(process.cwd(), 'app', 'api', folder, route, 'route.ts')) as { POST: (r: NextRequest) => Promise<Response> }
  const res = await POST(new NextRequest('https://accountingbody.com/api/x', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }))
  return { status: res.status, body: await res.json() as Row }
}
const NOW = '2026-12-30T10:00:00.000Z'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(w, { row: null, signedIn: true, writes: [], mails: [], answer: { data: { id: 'm1' }, error: null }, gone: false, writeFails: 0, reports: [], during: undefined })
})

describe('what a new state writes', () => {
  it('the day a request was resolved goes when it is opened again, and stays when it is closed', () => {
    expect(statusChange('help_requests', 'open', 'resolved', NOW)).toStrictEqual({ ok: true, update: { status: 'resolved', resolved_at: NOW } })
    expect(statusChange('help_requests', 'resolved', 'resolved', NOW)).toStrictEqual({ ok: true, update: { status: 'resolved' } })
    expect(statusChange('help_requests', 'resolved', 'closed', NOW)).toStrictEqual({ ok: true, update: { status: 'closed' } })
    expect(statusChange('contact_submissions', 'resolved', 'spam', NOW)).toStrictEqual({ ok: true, update: { status: 'spam' } })
    expect(statusChange('contact_submissions', 'resolved', 'new', NOW)).toStrictEqual({ ok: true, update: { status: 'new', resolved_at: null } })
    // The live table refuses the words of the other one.
    for (const to of ['open', 'closed']) expect(statusChange('contact_submissions', 'new', to, NOW)).toMatchObject({ ok: false, status: 400 })
    for (const to of ['new', 'spam']) expect(statusChange('help_requests', 'open', to, NOW)).toMatchObject({ ok: false, status: 400 })
    expect([inboxStatus('contact_submissions', 'open'), inboxStatus('help_requests', 'open'), inboxStatus('contact_submissions', 'closed'), inboxStatus('help_requests', 'spam'), inboxStatus('contact_submissions', 'resolved')]).toStrictEqual(['new', 'open', null, null, 'resolved'])
  })
  it('nobody is subscribed by hand, and the day they left is kept', () => {
    // NL8: a brief that the team moves on has its day of last activity (its 7 years count from it).
    expect(statusChange('employer_briefs', 'pending', 'closed', NOW)).toStrictEqual({ ok: true, update: { status: 'closed', reviewed_at: NOW } })
    expect(statusChange('email_subscribers', 'unsubscribed', 'subscribed', NOW)).toStrictEqual({ ok: false, error: RECORD_WORDS.ownYes, status: 409 })
    expect(statusChange('email_subscribers', 'subscribed', 'unsubscribed', NOW)).toStrictEqual({ ok: true, update: { status: 'unsubscribed', unsubscribed_at: NOW } })
    expect(statusChange('email_subscribers', 'unsubscribed', 'unsubscribed', NOW)).toStrictEqual({ ok: true, update: { status: 'unsubscribed' } })
  })
  it('an unknown word, a wrong type and a person who has not confirmed are refused', () => {
    for (const to of ['nonsense', '', null, 5, { a: 1 }]) expect(statusChange('help_requests', 'open', to, NOW)).toMatchObject({ ok: false, status: 400 })
    expect(statusChange('jobs', 'open', 'open', NOW)).toMatchObject({ ok: false, status: 400 })
    expect(statusChange('job_seeker_registrations', 'pending_verification', 'active', NOW)).toStrictEqual({ ok: false, error: RECORD_WORDS.waits, status: 409 })
    expect(statusChange('employer_briefs', 'pending_confirmation', 'reviewing', NOW)).toStrictEqual({ ok: false, error: RECORD_WORDS.waits, status: 409 })
  })
  it('a candidate gets the day of the decision; a brief the day it was moved on (NL8)', () => {
    expect(statusChange('job_seeker_registrations', 'pending_review', 'active', NOW)).toStrictEqual({ ok: true, update: { status: 'active', reviewed_at: NOW } })
    expect(statusChange('job_seeker_registrations', 'active', 'pending_review', NOW)).toStrictEqual({ ok: true, update: { status: 'pending_review', reviewed_at: null } })
    expect(statusChange('employer_briefs', 'pending', 'placed', NOW)).toStrictEqual({ ok: true, update: { status: 'placed', reviewed_at: NOW } })
  })
})

describe('the route of the states and the notes', () => {
  it('saves a state, and says when the record is gone, before and during the write', async () => {
    w.row = { id: 'r1', status: 'open' }
    expect(await post('actions', { action: 'update_status', table: 'help_requests', id: 'r1', payload: { status: 'closed' } })).toStrictEqual({ status: 200, body: { success: true } })
    expect(w.row.status).toBe('closed')
    w.gone = true
    expect(await post('actions', { action: 'update_status', table: 'help_requests', id: 'r1', payload: { status: 'open' } })).toStrictEqual({ status: 404, body: { error: RECORD_WORDS.gone } })
    expect(await post('actions', { action: 'update_notes', table: 'help_requests', id: 'r1', payload: { notes: 'x' } })).toStrictEqual({ status: 404, body: { error: RECORD_WORDS.gone } })
    w.row = null
    expect(await post('actions', { action: 'update_status', table: 'help_requests', id: 'r1', payload: { status: 'open' } })).toStrictEqual({ status: 404, body: { error: RECORD_WORDS.gone } })
  })
  it('a person who has not confirmed the address cannot be decided on by hand', async () => {
    w.row = { id: 'c1', status: 'pending_verification' }
    expect(await post('actions', { action: 'update_status', table: 'job_seeker_registrations', id: 'c1', payload: { status: 'active' } })).toStrictEqual({ status: 409, body: { error: RECORD_WORDS.waits } })
    expect(w.writes).toStrictEqual([])
  })
  it('a subscriber is never put back', async () => {
    w.row = { id: 's1', status: 'unsubscribed' }
    expect(await post('actions', { action: 'update_status', table: 'email_subscribers', id: 's1', payload: { status: 'subscribed' } })).toStrictEqual({ status: 409, body: { error: RECORD_WORDS.ownYes } })
    expect(w.writes).toStrictEqual([])
  })
  it('notes are words of a limited length; the database\'s own message never comes back', async () => {
    w.row = { id: 'r1', status: 'open' }
    await post('actions', { action: 'update_notes', table: 'contact_submissions', id: 'r1', payload: { notes: 'n'.repeat(6000) } })
    expect(String(w.writes[0].patch.notes)).toHaveLength(5000)
    await post('actions', { action: 'update_notes', table: 'contact_submissions', id: 'r1', payload: { notes: { a: 1 } } })
    expect(w.writes[1].patch.notes).toBeNull()
    w.writeFails = 1
    expect(await post('actions', { action: 'update_notes', table: 'contact_submissions', id: 'r1', payload: { notes: 'x' } })).toStrictEqual({ status: 500, body: { error: RECORD_WORDS.notSaved } })
  })
})

describe('a reply', () => {
  const reply = { table: 'help_requests', id: 'r1', subject: 'Re: Payroll\r\nBcc: x@example.com', message: ' Hello ', key: 'abcdef-123456' }
  it('goes to the address on the record, whatever the page sends, once for each written reply', async () => {
    w.row = { id: 'r1', status: 'open', email: 'ada@example.com', name: 'Ada', platform: 'et' }
    const done = await post('reply', { ...reply, to: 'other@example.com', name: 'Other', platform: 'ab' })
    expect(done).toMatchObject({ status: 200, body: { success: true, noted: true, status: 'in_progress' } })
    expect(w.mails).toHaveLength(1)
    expect(w.mails[0].mail).toMatchObject({ to: 'ada@example.com', subject: 'Re: Payroll Bcc: x@example.com' })
    expect(String(w.mails[0].mail.from)).toMatch(/^EthioTax </)
    expect(String(w.mails[0].mail.html)).toContain('Dear Ada,')
    expect(w.mails[0].options).toStrictEqual({ idempotencyKey: 'admin-reply/r1/abcdef-123456' })
    expect(w.row).toMatchObject({ status: 'in_progress', last_reply_at: done.body.repliedAt })
    expect(JSON.stringify(w.writes)).not.toContain('Hello')
  })
  it('the fields of a brief and of a member; a state that is further on stays', async () => {
    w.row = { id: 'r1', status: 'placed', contact_email: 'b@example.com', contact_name: 'Ben', platform: 'ab' }
    expect((await post('reply', { ...reply, table: 'employer_briefs' })).body).toMatchObject({ noted: true, status: null })
    expect(w.mails[0].mail).toMatchObject({ to: 'b@example.com' }); expect(w.row.status).toBe('placed')
    expect([statusAfterReply('employer_briefs', 'pending'), statusAfterReply('contact_submissions', null), statusAfterReply('contact_submissions', 'new'), statusAfterReply('contact_submissions', 'resolved'), statusAfterReply('job_seeker_registrations', 'pending_review'), statusAfterReply('firms_applications', 'pending')]).toStrictEqual(['reviewing', 'in_progress', 'in_progress', null, null, null])
  })
  it('says refused, says no answer, and says sent-but-not-noted: each as it is', async () => {
    w.row = { id: 'r1', status: 'open', email: 'ada@example.com', name: null, platform: 'ab' }
    w.answer = { data: null, error: { name: 'validation_error', statusCode: 422 } }
    expect(await post('reply', reply)).toStrictEqual({ status: 502, body: { error: REPLY_WORDS.refused } })
    w.answer = { data: null, error: { name: 'application_error', statusCode: null } }
    expect(await post('reply', reply)).toStrictEqual({ status: 502, body: { error: REPLY_WORDS.maybe } })
    w.answer = { data: null, error: { name: 'internal_server_error', statusCode: 500 } }
    expect(await post('reply', reply)).toStrictEqual({ status: 502, body: { error: REPLY_WORDS.maybe } })
    expect(w.writes).toStrictEqual([])
    w.answer = { data: { id: 'm2' }, error: null }; w.writeFails = 1
    expect(await post('reply', reply)).toMatchObject({ status: 200, body: { success: true, noted: false, status: null } })
    expect(w.reports).toContain('admin reply not noted')
    expect(String(w.mails[3].mail.html)).toContain('Dear there,')
  })
  it('an unknown table, no key, no text, no record and no address send nothing', async () => {
    w.row = { id: 'r1', status: 'open', email: null, name: null, platform: 'ab' }
    expect((await post('reply', { ...reply, table: 'email_subscribers' })).status).toBe(400)
    expect((await post('reply', { ...reply, key: 'a b' })).status).toBe(400)
    expect((await post('reply', { ...reply, message: '   ' })).status).toBe(400)
    expect((await post('reply', { ...reply, message: 'x'.repeat(20001) })).status).toBe(400)
    expect(await post('reply', reply)).toStrictEqual({ status: 409, body: { error: REPLY_WORDS.noAddress } })
    w.row = null
    expect(await post('reply', reply)).toStrictEqual({ status: 404, body: { error: RECORD_WORDS.gone } })
    w.signedIn = false
    expect((await post('reply', reply)).status).toBe(401)
    expect(w.mails).toStrictEqual([])
    expect([isPersonTable('help_requests'), isPersonTable('constructor'), isPersonTable('jobs'), isPersonTable(null)]).toStrictEqual([true, false, false, false])
  })
})

describe('a candidate\'s decision', () => {
  const person = (extra: Row = {}): Row => ({ id: 'c1', status: 'pending_review', email: 'ada@example.com', full_name: 'Ada Lovelace', platform: 'ab', pathway: 'direct', reference_number: null, update_token: null, reviewed_at: null, ...extra })
  it('one call saves the state, the number and the link, tells the person and notes the day', async () => {
    w.row = person()
    const done = await post('notify-candidate', { id: 'c1', status: 'active', email: 'other@example.com' })
    expect(done).toMatchObject({ status: 200, body: { status: 'active', emailed: true } })
    expect(w.row).toMatchObject({ status: 'active', decision_emailed_at: done.body.emailedAt })
    expect(String(w.row.reference_number)).toMatch(/^AB-C-/)
    expect(w.mails[0].mail.to).toBe('ada@example.com')
    expect(String(w.mails[0].mail.html)).toContain('manage?token=' + w.row.update_token)
  })
  it('a failed e-mail is told, and it can be sent again with the same number and link', async () => {
    w.row = person(); w.answer = { data: null, error: { name: 'rate_limit_exceeded', statusCode: 429 } }
    expect(await post('notify-candidate', { id: 'c1', status: 'active' })).toStrictEqual({ status: 200, body: { success: true, status: 'active', emailed: false, emailedAt: null, why: TOLD_WORDS.refused } })
    const { reference_number, update_token } = w.row, key = w.mails[0].options?.idempotencyKey
    expect(w.row.decision_emailed_at).toBeNull()
    w.answer = { data: { id: 'm2' }, error: null }
    expect((await post('notify-candidate', { id: 'c1', status: 'active', again: true })).body).toMatchObject({ emailed: true })
    expect(w.row).toMatchObject({ status: 'active', reference_number, update_token })
    expect(w.mails[1].options?.idempotencyKey).toBe(key)
    expect(String(w.mails[1].mail.html)).toContain(String(reference_number))
  })
  it('the first number and link stay when a rejected person is approved again, and the new decision has its own key', async () => {
    w.row = person({ status: 'rejected', reference_number: 'AB-C-1', update_token: 'tok', reviewed_at: '2026-01-01T00:00:00Z', decision_emailed_at: '2026-01-01T00:00:00Z' })
    await post('notify-candidate', { id: 'c1', status: 'active' })
    expect(w.row).toMatchObject({ status: 'active', reference_number: 'AB-C-1', update_token: 'tok' })
    expect(w.mails[0].options?.idempotencyKey).toBe('candidate-decision/c1/active/' + Date.parse(String(w.row.reviewed_at)))
    expect(w.writes[0].patch.decision_emailed_at).toBeNull()
  })
  it('an old approval without a link gets one before the e-mail that carries it', async () => {
    w.row = person({ status: 'active' })
    await post('notify-candidate', { id: 'c1', status: 'active', again: true })
    expect(w.row.update_token).toBeTruthy(); expect(String(w.mails[0].mail.html)).toContain('token=' + w.row.update_token)
  })
  it('somebody else was faster, the same state twice, a person who has not confirmed, nobody there: nothing is sent', async () => {
    w.row = person({ status: 'active' })
    expect(await post('notify-candidate', { id: 'c1', status: 'active' })).toStrictEqual({ status: 409, body: { error: DECISION_WORDS.moved } })
    expect(await post('notify-candidate', { id: 'c1', status: 'rejected', again: true })).toStrictEqual({ status: 409, body: { error: DECISION_WORDS.moved } })
    w.gone = true
    expect(await post('notify-candidate', { id: 'c1', status: 'rejected' })).toStrictEqual({ status: 409, body: { error: DECISION_WORDS.moved } })
    w.gone = false; w.row = person({ status: 'pending_verification' })
    expect((await post('notify-candidate', { id: 'c1', status: 'active' })).body).toStrictEqual({ error: RECORD_WORDS.waits })
    expect((await post('notify-candidate', { id: 'c1', status: 'pending_review' })).status).toBe(400)
    w.row = null
    expect((await post('notify-candidate', { id: 'c1', status: 'active' })).status).toBe(404)
    expect(w.mails).toStrictEqual([])
  })
  it('the write asks for the state it has read', async () => {
    w.row = person(); await post('notify-candidate', { id: 'c1', status: 'rejected' })
    expect(w.writes[0].where).toStrictEqual([['id', 'c1'], ['status', 'pending_review']])
    expect(w.writes[0].patch).not.toHaveProperty('update_token')
  })
  it('a registration of interest is saved without an e-mail, a number or a link', async () => {
    w.row = person({ pathway: FREELANCING_PATHWAY })
    expect((await post('notify-candidate', { id: 'c1', status: 'active' })).body).toStrictEqual({ success: true, status: 'active', emailed: false, silent: true })
    expect(w.row).toMatchObject({ status: 'active', update_token: null }); expect(w.mails).toStrictEqual([])
  })
})

describe('a network application\'s decision', () => {
  const member = (extra: Row = {}): Row => ({ id: 'n1', status: 'approved', contact_email: 'ada@example.com', contact_name: 'Ada', firm_name: 'Ada Ltd', platform: 'ab', message: '[FIRM] x', member_kind: 'firm', confirm_token: null, confirmed_at: null, reviewed_at: NOW, ...extra })
  it('only the decision on the record is told, once, and its day is noted', async () => {
    w.row = member()
    expect(await post('notify-firm', { id: 'n1', status: 'rejected' })).toStrictEqual({ status: 409, body: { error: DECISION_WORDS.moved } })
    expect(w.mails).toStrictEqual([])
    const done = await post('notify-firm', { id: 'n1', status: 'approved' })
    expect(done).toMatchObject({ status: 200, body: { success: true } }); expect(w.row.decision_emailed_at).toBe(done.body.emailedAt)
    expect(w.mails[0].options).toStrictEqual({ idempotencyKey: `network-decision/n1/approved/${Date.parse(NOW)}` })
  })
  it('a new decision has not been told; the same one saved again changes nothing', async () => {
    w.row = member({ decision_emailed_at: NOW })
    await post('actions', { action: 'update_status', table: 'firms_applications', id: 'n1', payload: { status: 'approved' } })
    expect(w.writes[0].patch).toStrictEqual({ status: 'approved' })
    await post('actions', { action: 'update_status', table: 'firms_applications', id: 'n1', payload: { status: 'rejected' } })
    expect(w.writes[1].patch).toStrictEqual({ status: 'rejected', reviewed_at: expect.any(String), decision_emailed_at: null })
  })
})

describe('what waits for the team', () => {
  const none = { helpAb: 0, helpEt: 0, contactAb: 0, contactEt: 0, briefs: 0, candidates: 0, firms: 0, firmsReview: 0, jobs: 0, scholarships: 0, providersDown: 0, keysEnding: 0, untoldCandidates: 0, untoldFirms: 0, untoldJobs: 0, sendAsks: 0, courseSign: 0, coursePublish: 0, newsSign: 0, newsPublish: 0, filmWatch: 0, shelfRead: 0 }
  it('nothing, one, many, and a number that could not be read', () => {
    expect(waitingItems(none, '/x')).toStrictEqual([])
    expect(waitingItems({ ...none, helpEt: 1, jobs: 12, briefs: null }, '/x')).toStrictEqual([
      { label: 'help request on EthioTax', count: 1, href: '/x/submissions?platform=et&status=open' },
      { label: 'hiring briefs nobody has looked at', count: null, href: '/x/employers?status=pending' },
      { label: 'jobs to approve', count: 12, href: '/x/jobs?status=pending_approval' },
    ])
  })
  it('the notes of a candidate and of a brief go into the column those tables have', async () => {
    for (const [table, column] of [['job_seeker_registrations', 'admin_notes'], ['employer_briefs', 'admin_notes'], ['help_requests', 'notes'], ['firms_applications', 'notes']]) {
      w.row = { id: 'r1', status: 'x' }; w.writes = []
      expect((await post('actions', { action: 'update_notes', table, id: 'r1', payload: { notes: 'seen' } })).status).toBe(200)
      expect(w.writes[0].patch).toStrictEqual({ [column]: 'seen' })
    }
    const base = readFileSync(join(process.cwd(), 'migrations', '0001_baseline.sql'), 'utf8')
    for (const table of ['job_seeker_registrations', 'employer_briefs']) expect(base.slice(base.indexOf(`public.${table} (`)).split(');')[0]).toMatch(/\n  admin_notes +text/)
  })
})

describe('small things the pages use', () => {
  it('a day is London\'s, with its hour where asked; no day is a dash', () => {
    expect(londonDate('2026-07-01T23:30:00Z')).toBe('2 Jul 2026')
    expect(londonDate('2026-07-01T23:30:00Z', true)).toBe('2 Jul 2026, 00:30')
    expect([londonDate(null), londonDate(''), londonDate('never')]).toStrictEqual(['—', '—', '—'])
  })
  it('a number that could not be read is null, not 0', async () => {
    const counts = await countStatuses(['a', 'b', 'c', 'd'], async s => { if (s === 'd') throw new Error('x'); return s === 'a' ? { count: 4, error: null } : s === 'b' ? { count: null, error: { code: 'x' } } : { count: null, error: null } })
    expect(counts).toStrictEqual({ a: 4, b: null, c: 0, d: null })
  })
  it('no page of these lists hands an address or a site to the routes, and the state filter reaches both lists', () => {
    const page = (name: string) => readFileSync(join(process.cwd(), 'app', folder, name, 'page.tsx'), 'utf8')
    for (const name of ['submissions', 'candidates', 'employers']) expect(page(name)).not.toMatch(/<ReplyButton (?![^>]*table=)/)
    expect(page('submissions')).toContain("contactQuery.eq('status', inboxStatus('contact_submissions', filters.status)")
    expect(page('employers')).not.toContain('line-clamp')
    const parts = ['ReplyButton', 'CandidateActions'].map(name => readFileSync(join(process.cwd(), 'components', folder, name + '.tsx'), 'utf8')).join('')
    expect(parts).not.toMatch(/JSON\.stringify\(\{[^}]*(?:email|platform)/)
  })
})

describe('PA3: told, refused, unsure', () => {
  const candidate = (extra: Row = {}): Row => ({ id: 'c1', status: 'pending_review', email: 'ada@example.com', full_name: 'Ada', platform: 'ab', pathway: 'direct', reference_number: null, update_token: null, reviewed_at: null, decision_emailed_at: null, ...extra })
  it('a refusal and a silence are told apart; an e-mail on its way is no refusal', async () => {
    expect([mailRefused({ error: { statusCode: 422 } }), mailRefused({ error: { statusCode: 429 } })]).toStrictEqual([true, true])
    expect([mailRefused({ error: { statusCode: 409 } }), mailRefused({ error: { statusCode: 500 } }), mailRefused({ error: { statusCode: null } }), mailRefused(null)]).toStrictEqual([false, false, false, false])
    for (const [code, why] of [[422, TOLD_WORDS.refused], [409, TOLD_WORDS.unsure], [null, TOLD_WORDS.unsure]] as const) {
      w.row = candidate(); w.answer = { data: null, error: { name: 'x', statusCode: code } }
      expect((await post('notify-candidate', { id: 'c1', status: 'rejected' })).body).toMatchObject({ emailed: false, why })
      w.row = { ...candidate(), id: 'n1', status: 'approved', contact_email: 'ada@example.com', contact_name: 'Ada', message: '', member_kind: 'firm', reviewed_at: NOW }
      expect(await post('notify-firm', { id: 'n1', status: 'approved' })).toStrictEqual({ status: 502, body: { error: why } })
    }
  })
  it('the day of an e-mail never stands beside a decision made meanwhile', async () => {
    w.row = candidate(); w.during = () => { Object.assign(w.row!, { status: 'rejected', reviewed_at: '2026-12-30T11:00:00.000Z' }) }
    expect((await post('notify-candidate', { id: 'c1', status: 'active' })).body).toMatchObject({ emailed: true })
    expect(w.row).toMatchObject({ status: 'rejected', decision_emailed_at: null })
    // another state alone is enough
    w.row = candidate(); w.during = () => { w.row!.status = 'rejected' }
    await post('notify-candidate', { id: 'c1', status: 'active' }); expect(w.row.decision_emailed_at).toBeNull()
    // the same decision made anew is another one, too
    w.row = candidate(); w.during = () => { Object.assign(w.row!, { reviewed_at: '2026-12-30T11:00:00.000Z' }) }
    await post('notify-candidate', { id: 'c1', status: 'active' }); expect(w.row.decision_emailed_at).toBeNull()
    w.row = { id: 'n1', status: 'approved', contact_email: 'a@example.com', contact_name: 'Ada', platform: 'ab', message: '', member_kind: 'firm', reviewed_at: NOW, decision_emailed_at: null }
    w.during = () => { Object.assign(w.row!, { reviewed_at: '2026-12-30T11:00:00.000Z' }) }
    await post('notify-firm', { id: 'n1', status: 'approved' }); expect(w.row.decision_emailed_at).toBeNull()
    // an old record without a day of decision is still noted
    w.during = undefined; w.row = { ...w.row, reviewed_at: null }; await post('notify-firm', { id: 'n1', status: 'approved' }); expect(w.row.decision_emailed_at).toEqual(expect.any(String))
  })
  it('a decision that stands as told is not told again from an old tab (E1G)', async () => {
    w.row = candidate({ status: 'active', reviewed_at: NOW, decision_emailed_at: NOW, reference_number: 'AB-C-1', update_token: 't' })
    expect(await post('notify-candidate', { id: 'c1', status: 'active', again: true })).toStrictEqual({ status: 409, body: { error: TOLD_WORDS.already } })
    w.row = { id: 'n1', status: 'approved', contact_email: 'a@example.com', contact_name: 'Ada', platform: 'ab', message: '', member_kind: 'firm', reviewed_at: NOW, decision_emailed_at: NOW }
    expect(await post('notify-firm', { id: 'n1', status: 'approved' })).toStrictEqual({ status: 409, body: { error: TOLD_WORDS.already } }); expect(w.mails).toStrictEqual([])
  })
  it('a reply does not reopen what a colleague resolved meanwhile, and its day is noted', async () => {
    w.row = { id: 'r1', status: 'open', email: 'ada@example.com', name: 'Ada', platform: 'ab' }; w.during = () => { w.row!.status = 'resolved' }
    const done = await post('reply', { table: 'help_requests', id: 'r1', subject: 'Re: x', message: 'Hello', key: 'abcdef-123456' })
    expect(done.body).toMatchObject({ success: true, status: null, noted: true }); expect(w.row).toMatchObject({ status: 'resolved', last_reply_at: done.body.repliedAt })
    w.during = undefined; w.row = { id: 'r1', status: null, email: 'ada@example.com', name: 'Ada', platform: 'ab' }
    expect((await post('reply', { table: 'help_requests', id: 'r1', subject: 'Re: x', message: 'Hello', key: 'abcdef-123457' })).body).toMatchObject({ status: 'in_progress' }); expect(w.row.status).toBe('in_progress')
  })
  it('a reply whose key is in use gets "no answer", not "not sent"', async () => {
    w.row = { id: 'r1', status: 'open', email: 'ada@example.com', name: 'Ada', platform: 'ab' }; w.answer = { data: null, error: { name: 'concurrent_idempotent_requests', statusCode: 409 } }
    expect((await post('reply', { table: 'help_requests', id: 'r1', subject: 'Re: x', message: 'Hello', key: 'abcdef-123456' })).body).toStrictEqual({ error: REPLY_WORDS.maybe })
  })
  it('notes that a colleague changed are shown, not replaced', async () => {
    const save = (notes: string, was?: string) => post('actions', { action: 'update_notes', table: 'job_seeker_registrations', id: 'c1', payload: { notes, was } })
    w.row = candidate({ admin_notes: 'theirs' })
    expect(await save('mine', 'what I read')).toStrictEqual({ status: 409, body: { error: RECORD_WORDS.notesMoved, held: 'theirs' } }); expect(w.row.admin_notes).toBe('theirs')
    expect((await save('mine', 'theirs')).status).toBe(200); expect(w.row.admin_notes).toBe('mine')
    expect((await save('mine', 'older')).status).toBe(200) // a save whose answer was lost, once more
    w.row = candidate({ admin_notes: null }); expect((await save('first', '')).status).toBe(200)
    w.row = null; expect((await save('x', '')).status).toBe(404)
  })
  it('a decision from before the days were kept is not taken for one that nobody was told of', () => {
    expect([decidedBefore(null), decidedBefore(''), decidedBefore('no day'), decidedBefore('2026-12-29T10:00:00Z')]).toStrictEqual([true, true, true, true])
    expect([decidedBefore(NOTED_SINCE), decidedBefore('2026-12-30T01:39:00.001+00:00')]).toStrictEqual([false, false])
  })
  it('counts only the decisions that somebody should have been told of', () => {
    const asked = (table: Parameters<typeof untoldIn>[0]) => {
      const seen: unknown[][] = [], q: Record<string, (...a: unknown[]) => unknown> = {}
      for (const n of ['in', 'is', 'gte', 'eq', 'neq', 'not', 'or']) q[n] = (...a) => { seen.push([n, ...a]); return q }
      untoldIn(table, q); return seen
    }
    expect(asked('job_seeker_registrations')).toStrictEqual([['is', 'decision_emailed_at', null], ['in', 'status', ['active', 'rejected']], ['gte', 'reviewed_at', NOTED_SINCE], ['or', 'pathway.is.null,pathway.neq.freelancing-pathways']])
    expect(asked('firms_applications')).toStrictEqual([['is', 'decision_emailed_at', null], ['in', 'status', ['approved', 'rejected']], ['gte', 'reviewed_at', NOTED_SINCE], ['or', 'member_kind.is.null,member_kind.neq.payroll'], ['or', 'confirm_token.is.null,confirmed_at.not.is.null']])
    expect(asked('jobs')).toStrictEqual([['is', 'decision_emailed_at', null], ['in', 'status', ['active', 'rejected']], ['eq', 'source', 'employer'], ['not', 'employer_email', 'is', null], ['neq', 'employer_email', 'noreply+erased@accountingbody.com'], ['or', `published_at.gte.${NOTED_SINCE},and(status.eq.rejected,updated_at.gte.${NOTED_SINCE})`]])
  })
})
