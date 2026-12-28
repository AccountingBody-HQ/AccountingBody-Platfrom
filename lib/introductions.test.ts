// @vitest-environment node
// The record of an introduction (IR-1): when it may be made, what is kept, the two texts, and the admin's steps on the server.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
const DB = vi.hoisted(() => ({ signedIn: true, asked: [] as { table: string; op: string; row?: unknown; where: [string, unknown][] }[], rows: {} as Record<string, Record<string, unknown> | null>, error: null as null | { code: string; message: string } }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => DB.signedIn, signedOutResponse: () => new Response('{}', { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => {
  const q = { table, op: 'select', row: undefined as unknown, where: [] as [string, unknown][] }; DB.asked.push(q)
  const fits = () => { const row = DB.rows[table]; return row && q.where.every(([k, v]) => (row[k] ?? null) === v) ? row : null }
  const answer = () => DB.error ? { data: null, error: DB.error } : q.op === 'insert' ? { data: [{ id: 'new', ...(q.row as object[])[0] }], error: null } : { data: fits() ? [{ ...fits(), ...(q.op === 'update' ? q.row as object : {}) }] : [], error: null }
  const chain: Record<string, unknown> = { then: (f: (v: unknown) => unknown) => Promise.resolve(answer()).then(f), select: () => chain, maybeSingle: async () => DB.error ? { data: null, error: DB.error } : { data: fits(), error: null },
    eq: (k: string, v: unknown) => { q.where.push([k, v]); return chain }, is: (k: string, v: unknown) => { q.where.push([k, v]); return chain },
    update: (row: unknown) => { q.op = 'update'; q.row = row; return chain }, insert: (row: unknown) => { q.op = 'insert'; q.row = row; return chain } }
  return chain
} }) }))
import { getAdminPath } from './middleware-logic'
import { CONSENT_CODE } from './introduction-consent'
import { COMMISSION_TEXT, INTRO_REFUSED as R, INTRO_WORDS, IN_WRITING, introductionOf, memberStop, requestStop, strikeReason, textForCustomer, textForMember, yearlyState, type IntroductionRow } from './introductions'

const NOW = new Date('2026-12-28T21:00:00Z')
const REQUEST = { id: 'r1', platform: 'et', name: 'Client  One', email: ' one@example.org ', phone: '+44 20 0000', service_type: 'Audit & Assurance', message: 'Country: Ethiopia\nPreferred language: Amharic\nWe need an audit.', created_at: '2024-12-01T10:00:00Z', withdrawn_at: null, consent_read: true, consent_share: true, consent_at: '2026-12-27T10:00:00Z', consent_code: CONSENT_CODE }
const MEMBER = { id: 'm1', status: 'approved', firm_name: 'Invented Audit Ltd', contact_name: 'A Person', contact_email: 'member@example.org', verified_on: '2026-06-01', confirmed_at: '2026-05-01T09:00:00Z', yearly_confirmed_on: null }
const PAY = { memberId: 'm1', offerAcceptedOn: '2026-12-28', commissionKind: 'standard' }
const made = (p: object = {}, r: object = {}, m: object = {}) => { const d = introductionOf({ ...PAY, ...p }, { ...REQUEST, ...r }, { ...MEMBER, ...m }, NOW); return d.ok ? d.row : d.error }

describe('when an introduction may be made', () => {
  it('keeps a copy of both sides, the terms and the customer’s agreement', () => {
    expect(made()).toEqual({ request_id: 'r1', member_id: 'm1', platform: 'et', service_type: 'Audit & Assurance', customer_name: 'Client One', customer_email: 'one@example.org', member_name: 'Invented Audit Ltd', member_email: 'member@example.org', passed: 'Name, contact details and request',
      commission_kind: 'standard', commission: COMMISSION_TEXT.standard, offer_accepted_on: '2026-12-28', consent_source: 'form', consent_at: '2026-12-27T10:00:00Z', consent_code: CONSENT_CODE })
    expect(made({ commissionKind: 'none' })).toMatchObject({ commission_kind: 'none', commission: COMMISSION_TEXT.none }); expect(made({ commissionKind: 'other', commission: ' A fixed  fee of £200 ' })).toMatchObject({ commission: 'A fixed fee of £200' })
    expect(made({}, { platform: 'ab' }, { firm_name: ' ' })).toMatchObject({ platform: 'ab', member_name: 'A Person' })
  })
  it.each<[string, object, object, object, string]>([
    ['our own service', {}, { service_type: 'Payroll' }, {}, R.own], ['withdrawn', {}, { withdrawn_at: '2026-12-28T08:00:00Z' }, {}, R.withdrawn], ['no address', {}, { email: ' ' }, {}, R.noAddress], ['no name', {}, { name: null }, {}, R.noAddress],
    ['a member not approved', {}, {}, { status: 'pending' }, R.notApproved], ['a member who left', {}, {}, { status: 'left' }, R.notApproved], ['a member without an address', {}, {}, { contact_email: '' }, R.noMemberAddress],
    ['never checked', {}, {}, { verified_on: null }, R.notVerified], ['checked too long ago', {}, {}, { verified_on: '2025-12-28' }, R.recheck], ['no yearly word', {}, {}, { confirmed_at: null }, R.yearlyNone], ['an old yearly word', {}, {}, { confirmed_at: '2025-12-20T00:00:00Z' }, R.yearlyDue],
    ['no day of the offer', { offerAcceptedOn: '' }, {}, {}, R.offer], ['an offer in the future', { offerAcceptedOn: '2026-12-29' }, {}, {}, R.offer], ['an old offer', { offerAcceptedOn: '2025-12-27' }, {}, {}, R.offer], ['an offer before the request', { offerAcceptedOn: '2026-12-25' }, { created_at: '2026-12-26T10:00:00Z' }, {}, R.offer], ['an agreement before the request', { consentInWritingOn: '2026-12-25' }, { created_at: '2026-12-26T10:00:00Z', consent_at: null }, {}, R.writing],
    ['a day that is none', { offerAcceptedOn: '2026-02-30' }, {}, {}, R.offer],
    ['an unknown commission', { commissionKind: 'gift' }, {}, {}, R.commission], ['another commission without words', { commissionKind: 'other', commission: ' ' }, {}, {}, R.commission], ['too many words', { commissionKind: 'other', commission: 'a'.repeat(201) }, {}, {}, R.commission],
    ['no agreement', {}, { consent_at: null }, {}, R.consent], ['half an agreement', {}, { consent_share: false }, {}, R.consent], ['an agreement in the future', { consentInWritingOn: '2027-01-01' }, { consent_at: null }, {}, R.writing], ['a very old agreement', { consentInWritingOn: '2024-12-27' }, { consent_at: null }, {}, R.writing],
  ])('refuses: %s', (_n, p, r, m, says) => { expect(made(p, r, m)).toBe(says) })
  it('takes both confirmations in writing where the form holds none, and never beside a form’s record', () => {
    expect(made({ consentInWritingOn: '2024-12-28' }, { consent_at: null })).toMatchObject({ consent_source: 'writing', consent_at: '2024-12-28T00:00:00.000Z', consent_code: IN_WRITING })
    expect(made({ consentInWritingOn: '2026-12-01' })).toMatchObject({ consent_source: 'form' })
    // Half past midnight of a summer day in London is still the day before for the database: the agreement never stands after the record.
    const summer = new Date('2027-07-10T23:30:00Z'), d = introductionOf({ ...PAY, offerAcceptedOn: '2027-07-11', consentInWritingOn: '2027-07-11' }, { ...REQUEST, consent_at: null }, { ...MEMBER, verified_on: '2027-07-01', yearly_confirmed_on: '2027-07-01' }, summer)
    expect(d.ok && d.row.consent_at).toBe('2027-07-10T23:30:00.000Z')
    expect([made({}, { service_type: null }), made({}, { service_type: 'a'.repeat(300) })].map(r => (r as { service_type: string }).service_type.length)).toEqual(['Not named'.length, 200])
    expect(made({ offerAcceptedOn: '2025-12-28' })).toMatchObject({ offer_accepted_on: '2025-12-28' })
  })
  it('the later of joining and the yearly word counts; the screen, which does not read the address, says the same', () => {
    const day = '2026-12-28', y = (confirmed_at: string | null, yearly_confirmed_on: string | null) => yearlyState({ confirmed_at, yearly_confirmed_on }, day)
    expect([y(null, null), y('2024-01-01T00:00:00Z', null), y('2024-01-01T00:00:00Z', '2026-01-02'), y('2026-03-01T00:00:00Z', '2025-01-02'), y(null, '2025-12-29'), y(null, '2025-12-28')]).toEqual(['none', 'due', 'current', 'current', 'current', 'due'])
    const { contact_email: _address, ...seen } = MEMBER; void _address; expect([memberStop(seen, day), memberStop(MEMBER, day), requestStop(REQUEST)]).toEqual([null, null, null])
  })
  it('a record is struck out with a reason, never a blank', () => { expect([strikeReason(' The  wrong member '), strikeReason('oops'), strikeReason('a'.repeat(201)), strikeReason(null)]).toEqual(['The wrong member', null, null, null]) })
})

describe('the two texts', () => {
  const row = (more: object = {}) => ({ id: 'i1', introduced_at: NOW.toISOString(), customer_told_on: null, struck_at: null, struck_reason: null, ...(made() as object), ...more }) as IntroductionRow
  it('the member gets the details the customer agreed to, and what the terms ask', () => {
    expect(textForMember(row(), REQUEST)).toBe(['Hello Invented Audit Ltd,', 'Thank you for accepting this introduction on 28 Dec 2026. The customer agreed that we pass you these details so that you can contact them:',
      'Name: Client One\nE-mail: one@example.org\nPhone: +44 20 0000\nCountry: Ethiopia\nPreferred language: Amharic\nService: Audit & Assurance\nRequest: We need an audit.', 'Please use these details only to answer this request, and keep them secure.',
      `The commission you accepted: ${COMMISSION_TEXT.standard}. Before the customer engages you, please tell them in writing that you will pay us a commission, and its amount or how it is worked out.`, 'EthioTax (operated by Accounting Body Ltd)'].join('\n\n'))
    const none = textForMember(row({ commission_kind: 'none', platform: 'ab' }), { ...REQUEST, phone: null, message: 'An audit.' }); expect(none).toContain('no commission is payable'); expect(none).not.toMatch(/Phone|Country|tell them in writing/); expect(none.endsWith('Accounting Body Ltd')).toBe(true)
  })
  it('the customer is told who has their details, that the professional is independent, and of the commission; never the member’s address', () => {
    const t = textForCustomer(row()); expect(t).toContain('we have passed your name, contact details and request to Invented Audit Ltd'); expect(t).toContain('independent of us'); expect(t).toContain('must tell you about it in writing before you engage them'); expect(t).toContain('https://ethiotax.com/get-help/introduction-terms'); expect(t).not.toContain('member@example.org')
    expect(textForCustomer(row({ commission_kind: 'none', platform: 'ab' }))).not.toContain('commission')
    // The operating rules, part A8: words we never use of a member's work.
    for (const text of [t, textForMember(row(), REQUEST), ...Object.values(INTRO_WORDS).filter(v => typeof v === 'string'), ...Object.values(R)]) expect(text).not.toMatch(/recommend|guarantee|we manage|we oversee|our client|on your behalf|quality.checked/i)
  })
})

describe('the admin’s steps', () => {
  const ADMIN = getAdminPath(), post = async (table: string, action: string, id: string, payload?: object) => {
    const { POST } = await import(/* @vite-ignore */ join(process.cwd(), `app/api/${ADMIN}/actions/route.ts`)) as { POST: (r: NextRequest) => Promise<Response> }
    const res = await POST(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify({ table, action, id, payload }) })); return [res.status, await res.json()] as [number, Record<string, unknown>]
  }
  const writes = () => DB.asked.filter(q => q.op !== 'select')
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); vi.spyOn(console, 'error').mockImplementation(() => {}); DB.signedIn = true; DB.asked = []; DB.error = null; DB.rows = { help_requests: { ...REQUEST }, firms_applications: { ...MEMBER }, introductions: { id: 'i1', customer_told_on: null, struck_at: null } } })
  it('records an introduction with the server’s time, from rows read at that moment', async () => {
    const [status, body] = await post('help_requests', 'introduce', 'r1', PAY); expect([status, (body.introduction as { member_name: string }).member_name]).toEqual([200, 'Invented Audit Ltd'])
    expect(writes()).toHaveLength(1); expect((writes()[0].row as Record<string, unknown>[])[0]).toEqual({ ...(made() as object), introduced_at: NOW.toISOString() })
    DB.rows.help_requests!.withdrawn_at = '2026-12-28T20:59:00Z'; expect(await post('help_requests', 'introduce', 'r1', PAY)).toEqual([400, { error: R.withdrawn }]); expect(writes()).toHaveLength(1)
  })
  it('says what is missing, and what was done already', async () => {
    expect(await post('help_requests', 'introduce', 'r1', {})).toEqual([400, { error: R.notApproved }]); expect((await post('help_requests', 'introduce', 'r9', PAY))[0]).toBe(404); expect((await post('help_requests', 'introduce', 'r1', { ...PAY, memberId: 'm9' }))[0]).toBe(404)
    DB.rows.firms_applications!.verified_on = null; expect(await post('help_requests', 'introduce', 'r1', PAY)).toEqual([400, { error: R.notVerified }]); expect(writes()).toEqual([])
    const { handleIntroAction } = await import('./introductions-admin'), twice = { from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === 'help_requests' ? REQUEST : MEMBER, error: null }) }) }), insert: () => ({ select: async () => ({ data: null, error: { code: '23505' } }) }) }) }
    expect(await handleIntroAction(twice as never, 'help_requests', 'introduce', 'r1', PAY, NOW)).toEqual({ status: 409, body: { error: INTRO_WORDS.already } })
  })
  it('withdraws a request and takes that back; marks the customer as told once; strikes out once; keeps a member’s yearly word', async () => {
    expect(await post('help_requests', 'withdraw', 'r1')).toEqual([200, { success: true, withdrawn_at: NOW.toISOString() }])
    // A second press, from another tab, finds the first day and leaves it.
    DB.rows.help_requests!.withdrawn_at = '2026-12-27T09:00:00Z'; expect(await post('help_requests', 'withdraw', 'r1')).toEqual([200, { success: true, withdrawn_at: '2026-12-27T09:00:00Z' }]); expect((await post('help_requests', 'withdraw', 'r9'))[0]).toBe(404); DB.rows.help_requests!.withdrawn_at = null; expect(await post('help_requests', 'withdraw_undo', 'r1')).toEqual([200, { success: true, withdrawn_at: null }])
    expect((await post('introductions', 'customer_told', 'i1'))[1].introduction).toMatchObject({ customer_told_on: '2026-12-28' }); DB.rows.introductions!.customer_told_on = '2026-12-27'; expect((await post('introductions', 'customer_told', 'i1'))[0]).toBe(404)
    expect(await post('introductions', 'strike', 'i1', { reason: 'no' })).toEqual([400, { error: R.reason }]); expect((await post('introductions', 'strike', 'i1', { reason: 'The wrong member' }))[1].introduction).toMatchObject({ struck_at: NOW.toISOString(), struck_reason: 'The wrong member' }); DB.rows.introductions!.struck_at = 'x'; expect((await post('introductions', 'strike', 'i1', { reason: 'The wrong member' }))[0]).toBe(404)
    DB.rows.introductions = { id: 'i1', customer_told_on: null, struck_at: 'x' }; expect((await post('introductions', 'customer_told', 'i1'))[0]).toBe(404)
    expect(await post('firms_applications', 'yearly_confirmed', 'm1')).toEqual([200, { success: true, yearly_confirmed_on: '2026-12-28' }]); DB.rows.firms_applications!.status = 'left'; expect((await post('firms_applications', 'yearly_confirmed', 'm1'))[0]).toBe(400)
  })
  it('only for a signed-in admin, only on the right table, and a record is never deleted by hand', async () => {
    for (const [t, a] of [['introductions', 'delete'], ['introductions', 'update_status'], ['introductions', 'introduce'], ['contact_submissions', 'withdraw'], ['constructor', 'introduce']]) expect((await post(t, a, 'x'))[0]).toBe(403)
    DB.asked = []; DB.signedIn = false; expect((await post('help_requests', 'withdraw', 'r1'))[0]).toBe(401); expect(DB.asked).toEqual([])
    // The hosting log gets the code alone: the database puts the refused row, a name and an address with it, into its details.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {}); DB.signedIn = true; DB.error = { code: '23514', message: 'x', details: 'Failing row contains (Client One, one@example.org)' } as never; expect((await post('help_requests', 'introduce', 'r1', PAY))[0]).toBe(500)
    expect(logged.mock.calls).toEqual([['admin/actions error:', '23514']])
  })
  it('migration 0072 stands as proven', () => {
    const file = readFileSync(join(process.cwd(), 'migrations/0072_introductions.sql'), 'utf8'); expect(createHash('sha256').update(file).digest('hex').slice(0, 16)).toBe('888388eae45b431f')
  })
})
