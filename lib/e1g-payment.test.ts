// E1G: a message of the payment service that comes twice, or comes for a listing that waits for no payment.
import { createHmac } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const w = vi.hoisted(() => ({ paid: null as unknown, stands: null as unknown, writes: 0, mails: [] as string[], reports: [] as string[] }))
vi.mock('@/lib/jobs', () => ({ markJobPaid: async () => w.paid }))
vi.mock('@/lib/jobEmails', () => ({ sendJobConfirmationEmail: async () => { w.mails.push('employer') }, sendAdminJobNotificationEmail: async () => { w.mails.push('team') } }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { w.reports.push(label) } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: () => {
  const q = { select: () => q, eq: () => q, update: () => { w.writes += 1; return q }, maybeSingle: async () => ({ data: w.stands, error: null }), then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) }
  return q
} }) }))
const send = async () => {
  const raw = JSON.stringify({ meta: { custom_data: { job_id: '11111111-1111-4111-8111-111111111111' } }, data: { id: 4242, attributes: { status: 'paid', total: 4900 } } })
  const { POST } = await import('@/app/api/jobs/employer/webhook/route')
  const res = await POST(new NextRequest('https://accountingbody.com/api/jobs/employer/webhook', { method: 'POST', body: raw, headers: { 'X-Signature': createHmac('sha256', 'webhook-test-value').update(raw).digest('hex'), 'X-Event-Name': 'order_created' } }))
  return [res.status, await res.json()]
}
beforeEach(() => { vi.stubEnv('LEMONSQUEEZY_WEBHOOK_SECRET', 'webhook-test-value'); vi.stubEnv('RESEND_API_KEY', 're_test'); vi.spyOn(console, 'error').mockImplementation(() => {}); Object.assign(w, { paid: null, stands: null, writes: 0, mails: [], reports: [] }) })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('the first message is worked through, as before', async () => {
  w.paid = { id: 'j', manage_token: 't' }
  expect(await send()).toEqual([200, { received: true }]); expect([w.writes, w.mails, w.reports]).toEqual([1, ['employer', 'team'], []])
})
it('the same message again changes nothing and writes to nobody', async () => {
  w.stands = { stripe_payment_intent_id: '4242' }
  expect(await send()).toEqual([200, { received: true }]); expect([w.writes, w.mails, w.reports]).toEqual([0, [], []])
})
it('money for a listing that waits for none is told to a person, once a message, and changes nothing', async () => {
  for (const stands of [{ stripe_payment_intent_id: '4100' }, { stripe_payment_intent_id: null }, null]) {
    Object.assign(w, { stands, reports: [] }); expect(await send()).toEqual([200, { received: true }])
    expect([w.writes, w.mails, w.reports]).toEqual([0, [], ['payment for a listing that waits for none']])
  }
})
