// E1G, PW1: the messages of the payment service. One that comes twice, one that fits no listing, one that our database or the
// mail service could not answer. The route and the real writes of lib/jobs.ts run against one listing in memory.
import { createHmac } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const w = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], down: false, mails: [] as { to: string; key?: string }[], texts: [] as string[], keys: new Set<string>(), refuse: '' as string, reports: [] as string[], each: null as (() => void) | null }))
vi.mock('resend', () => ({ Resend: class { emails = { send: async (m: { to: string; html?: string }, o?: { idempotencyKey?: string }) => {
  if (w.refuse && m.to === w.refuse) return { data: null, error: { name: 'application_error', statusCode: 500 } }
  if (o?.idempotencyKey && w.keys.has(o.idempotencyKey)) return { data: { id: 'same' }, error: null }   // one key, one e-mail
  if (o?.idempotencyKey) w.keys.add(o.idempotencyKey)
  w.mails.push({ to: m.to, key: o?.idempotencyKey }); w.texts.push(m.html ?? ''); return { data: { id: 'x' }, error: null }
} } } }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string, _e: unknown, extra?: { code?: string }) => { w.reports.push(label + (extra?.code ? ` [${extra.code}]` : '')) } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: () => {
  const tests: ((r: Row) => boolean)[] = []; let change: Row | null = null
  const run = () => {
    w.each?.()
    if (w.down) return { data: null, error: { code: '57014' } }
    const rows = w.rows.filter(r => tests.every(t => t(r))); if (change) rows.forEach(r => Object.assign(r, change))
    return { data: rows[0] ? { ...rows[0] } : null, error: null }
  }
  const q = { select: () => q, eq: (k: string, v: unknown) => { tests.push(r => r[k] === v); return q }, neq: (k: string, v: unknown) => { tests.push(r => r[k] !== v); return q }, update: (c: Row) => { change = c; return q }, maybeSingle: async () => run() }
  return q
} }) }))

const ID = '11111111-1111-4111-8111-111111111111'
const listing = (over: Row = {}): Row => ({ id: ID, status: 'pending_payment', payment_status: 'pending', stripe_payment_intent_id: null, title: 'Accountant', company_name: 'A Ltd', employer_company: 'A Ltd', employer_name: 'Sam Example', employer_email: 'hr@example.com', platform: ['ab'], manage_token: 't', ...over })
const send = async (event: 'order_created' | 'order_refunded' = 'order_created', attributes: Row = {}, id: unknown = 4242, job: string | null = ID) => {
  const raw = JSON.stringify({ meta: { custom_data: job ? { job_id: job } : {} }, data: { id, attributes: { status: event === 'order_created' ? 'paid' : 'refunded', total: 4900, created_at: new Date().toISOString(), refunded_at: new Date().toISOString(), ...attributes } } })
  const { POST } = await import('@/app/api/jobs/employer/webhook/route')
  return (await POST(new NextRequest('https://accountingbody.com/api/jobs/employer/webhook', { method: 'POST', body: raw, headers: { 'X-Signature': createHmac('sha256', 'webhook-test-value').update(raw).digest('hex'), 'X-Event-Name': event } }))).status
}
beforeEach(() => { vi.stubEnv('LEMONSQUEEZY_WEBHOOK_SECRET', 'webhook-test-value'); vi.stubEnv('RESEND_API_KEY', 're_test'); vi.stubEnv('ADMIN_EMAIL', 'team@example.com'); vi.spyOn(console, 'error').mockImplementation(() => {}); Object.assign(w, { rows: [listing()], down: false, mails: [], refuse: '', reports: [], each: null, texts: [] }); w.keys.clear() })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })
const went = () => w.mails.map(m => m.to)

describe('a paid order', () => {
  it('marks its listing paid, keeps the order in both columns and writes two e-mails', async () => {
    expect(await send()).toBe(200)
    expect(w.rows[0]).toMatchObject({ status: 'pending_approval', payment_status: 'paid', stripe_payment_intent_id: '4242', stripe_session_id: '4242', price_paid_pence: 4900 })
    expect([w.mails, w.reports]).toEqual([[{ to: 'hr@example.com', key: 'paid/4242/employer' }, { to: 'team@example.com', key: 'paid/4242/team' }], []])
  })
  it('the same message again writes to nobody twice', async () => {
    await send(); expect(await send()).toBe(200); expect([went(), w.reports]).toEqual([['hr@example.com', 'team@example.com'], []])
  })
  it('an e-mail that did not go is asked for again, and the repeat sends that one alone', async () => {
    w.refuse = 'hr@example.com'; expect(await send()).toBe(500); expect(went()).toEqual(['team@example.com']); expect(w.rows[0].payment_status).toBe('paid')
    w.refuse = ''; expect(await send()).toBe(200); expect(went()).toEqual(['team@example.com', 'hr@example.com'])
  })
  it('a repeat after the keys have ended, or after the listing was decided, writes to nobody', async () => {
    await send(); w.keys.clear(); w.mails = []
    expect(await send('order_created', { created_at: new Date(Date.now() - 21 * 3_600_000).toISOString() })).toBe(200); expect(await send('order_created', { created_at: undefined })).toBe(200)
    w.rows[0].status = 'active'; expect(await send()).toBe(200)
    expect([went(), w.reports]).toEqual([[], []])
  })
  it('a database that does not answer is not "done": the message is wanted again', async () => {
    w.down = true; expect(await send()).toBe(500); expect([w.mails, w.reports]).toEqual([[{ to: 'team@example.com', key: 'money/message-not-worked-through/4242/order_created' }], ['payment notice failed [4242]']]); expect(await send()).toBe(500); expect(w.mails).toHaveLength(1)
    w.down = false; expect(await send()).toBe(200); expect(w.rows[0].payment_status).toBe('paid')
  })
  it('money for a listing that waits for none, or that names none, is told to a person with the order, and changes nothing', async () => {
    for (const rows of [[listing({ status: 'active', stripe_payment_intent_id: '4100' })], [listing({ status: 'active' })], []]) {
      Object.assign(w, { rows, reports: [], mails: [] }); w.keys.clear(); const before = JSON.stringify(rows); expect(await send()).toBe(200)
      expect([JSON.stringify(w.rows), w.mails, w.reports]).toEqual([before, [{ to: 'team@example.com', key: 'money/payment-for-a-listing-that-waits-for-none/4242' }], ['payment for a listing that waits for none [4242.11111111]']])
    }
    w.reports = []; expect(await send('order_created', {}, 7, null)).toBe(200); expect(w.reports).toEqual(['payment that names no listing [7.]'])
  })
})

describe('FN1: money that a person has to look at', () => {
  it('each order has a letter of its own, once; one that did not go has the message sent again', async () => {
    w.rows = [listing({ status: 'active' })]; for (const id of [51, 52, 52]) expect(await send('order_created', {}, id)).toBe(200)
    expect(w.mails.map(m => m.key)).toEqual([51, 52].map(n => `money/payment-for-a-listing-that-waits-for-none/${n}`)); expect(new Set(went())).toEqual(new Set(['team@example.com']))
    w.refuse = 'team@example.com'; expect(await send('order_created', {}, 53)).toBe(500); w.refuse = ''; expect(await send('order_created', {}, 53)).toBe(200); expect(w.mails).toHaveLength(3)
  })
  it('a refund that comes before its payment is asked for again until the payment is in, and then closes the listing', async () => {
    expect(await send('order_refunded')).toBe(500); expect(w.rows[0]).toMatchObject({ status: 'pending_payment', payment_status: 'pending' }); expect(w.mails.map(m => m.key)).toEqual(['money/refund-before-its-payment/4242'])
    expect(await send()).toBe(200); expect(w.rows[0].payment_status).toBe('paid'); expect(await send('order_refunded')).toBe(200); expect(w.rows[0]).toMatchObject({ status: 'closed', payment_status: 'refunded' })
  })
  it('SM1: a payment that is written in the moment between the two questions does not hide the refund', async () => {
    for (const before of [1, 2, 3]) {   // the payment arrives just before the first, second, … question of the refund's message
      let asked = 0; Object.assign(w, { rows: [listing()], mails: [], each: () => { if (++asked === before) Object.assign(w.rows[0], { status: 'pending_approval', payment_status: 'paid', stripe_payment_intent_id: '4242', stripe_session_id: '4242' }) } }); w.keys.clear()
      const first = await send('order_refunded'); w.each = null; if (first === 500) await send('order_refunded')   // the service sends it again
      expect([before, w.rows[0].status, w.rows[0].payment_status]).toEqual([before, 'closed', 'refunded'])
    }
  })
  it('SM1: an order that is not paid is told to a person, one that failed is not; a second part of the money is a second letter', async () => {
    for (const status of ['pending', 'fraudulent', 'failed', undefined]) expect(await send('order_created', { status })).toBe(200)
    expect(w.mails.map(m => m.key)).toEqual(['money/order-that-is-not-paid/4242/pending', 'money/order-that-is-not-paid/4242/fraudulent', 'money/order-that-is-not-paid/4242']); expect(w.rows[0].payment_status).toBe('pending')
    w.mails = []; w.rows = [listing({ status: 'active', payment_status: 'paid', stripe_payment_intent_id: '4242' })]
    for (const refunded_amount of [1000, 1000, 2500]) expect(await send('order_refunded', { status: 'partial_refund', refunded_amount })).toBe(200)
    expect(w.mails.map(m => m.key)).toEqual([1000, 2500].map(n => `money/part-of-a-payment-refunded/4242/${n}`))
  })
})

describe('WR1: the letter about a silent database', () => {
  it('says whether money came in or went back', async () => {
    w.down = true; await send(); await send('order_refunded'); expect(w.texts.map(t => [/This order came in/.test(t), /REFUNDED/.test(t)])).toEqual([[true, false], [false, true]])
  })
})

describe('a refunded order', () => {
  const paid = (over: Row = {}) => listing({ status: 'active', payment_status: 'paid', stripe_payment_intent_id: '4242', ...over })
  it('closes the listing it paid for and tells the employer once, however often it comes', async () => {
    w.rows = [paid()]; expect(await send('order_refunded')).toBe(200); expect(w.rows[0].closed_at).toBeTruthy(); w.rows[0].closed_at = 'the first day'
    expect(w.rows[0]).toMatchObject({ status: 'closed', payment_status: 'refunded' }); expect(w.mails).toEqual([{ to: 'hr@example.com', key: 'refund/4242/employer' }])
    expect(await send('order_refunded')).toBe(200); expect([went(), w.rows[0].closed_at]).toEqual([['hr@example.com'], 'the first day'])
    w.keys.clear(); expect(await send('order_refunded', { refunded_at: new Date(Date.now() - 21 * 3_600_000).toISOString() })).toBe(200); expect(went()).toEqual(['hr@example.com'])
  })
  it('never closes a listing that another order paid, and never for a part of the money: a person is told', async () => {
    w.rows = [paid({ stripe_payment_intent_id: '4100' })]; expect(await send('order_refunded')).toBe(200)
    expect(w.rows[0].status).toBe('active')
    w.rows = [paid()]; expect(await send('order_refunded', { status: 'partial_refund' })).toBe(200); expect(w.rows[0].status).toBe('active')
    expect(w.reports).toEqual(['refund for a listing that does not carry its order [4242.11111111]', 'part of a payment refunded [4242.11111111]']); expect(went()).toEqual(['team@example.com', 'team@example.com'])
  })
  it('an e-mail that did not go and a database that does not answer are asked for again; an erased employer is not written to', async () => {
    w.rows = [paid()]; w.refuse = 'hr@example.com'; expect(await send('order_refunded')).toBe(500); w.refuse = ''; expect(await send('order_refunded')).toBe(200); expect(went()).toEqual(['hr@example.com'])
    w.down = true; expect(await send('order_refunded')).toBe(500); w.down = false
    const { ERASED_EMAIL } = await import('./erased-person'); w.mails = []; w.keys.clear(); w.rows = [paid({ employer_email: ERASED_EMAIL })]; expect(await send('order_refunded')).toBe(200); expect(w.mails).toEqual([])
  })
})
