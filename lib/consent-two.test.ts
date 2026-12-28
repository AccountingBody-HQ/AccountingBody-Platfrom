import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The consent release, part two: the request route decides. A request for an introduction is saved only with both
// confirmations for the current wording; the record (both values, the server's time, the code) is kept with it; the
// customer's e-mail repeats what was confirmed. The company's own services ask for nothing and keep nothing.
// A real supabase-js client; only the network is fake. E-mails are recorded, not sent.

type Mail = { to: unknown; subject: unknown; html: string }
const mail = vi.hoisted(() => ({ sent: [] as Mail[] }))
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: async (m: Mail) => { mail.sent.push({ to: m.to, subject: m.subject, html: String(m.html) }); return { data: { id: 'email' }, error: null, headers: {} } } }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))

import { POST as helpRequest } from '@/app/api/help-request/route'
import { CONSENT_REFUSED_TEXT, consentTimeText } from './consent-rules'
import { CONSENT_CODE } from './introduction-consent'

const DB_URL = 'https://example.supabase.co'
const saved: Record<string, unknown>[] = []
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin === 'https://challenges.cloudflare.com') return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  if (url.origin !== DB_URL || url.pathname !== '/rest/v1/help_requests' || (init?.method ?? 'GET').toUpperCase() !== 'POST') throw new Error(`unexpected request to ${url.href}`)
  const body = JSON.parse(String(init?.body))
  saved.push(...(Array.isArray(body) ? body : [body]))
  return new Response(null, { status: 201 })
}
const post = (body: unknown, site: 'ab' | 'et' = 'ab') =>
  new NextRequest('https://accountingbody.com/api/help-request', {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...(site === 'et' ? { 'x-et-platform': 'ethiotax' } : {}) },
  })
const base = { name: 'Ada Lovelace', email: 'ada@example.com', message: 'I need help with my accounts for last year.', 'cf-turnstile-response': 'token' }
const intro = { ...base, service_type: 'Tax Advice' }
const own = { ...base, service_type: 'Payroll Services' }
const ticks = { consent_read: true, consent_share: true, consent_code: CONSENT_CODE }
const team = () => mail.sent.find(m => m.to === 'info@accountingbody.com')
const receipt = () => mail.sent.find(m => m.to === 'ada@example.com')
const OLD_KEYS = ['description', 'email', 'message', 'name', 'phone', 'platform', 'service_type', 'title']
const CONSENT_KEYS = ['consent_at', 'consent_code', 'consent_read', 'consent_share']

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-key')
  vi.stubEnv('TURNSTILE_SECRET_KEY_AB', 'test-key')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  saved.length = 0
  mail.sent.length = 0
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('a request for an introduction needs both confirmations', () => {
  it('without them it is refused with its own sentence; nothing is saved, nothing is sent', async () => {
    const bodies: Record<string, unknown>[] = [
      intro, { ...intro, consent_read: true, consent_code: CONSENT_CODE }, { ...intro, consent_share: true, consent_code: CONSENT_CODE },
      { ...intro, ...ticks, consent_read: false }, { ...intro, ...ticks, consent_share: 'true' }, { ...intro, consent_read: true, consent_share: true },
      { ...intro, ...ticks, consent_code: 'INTRO-CONSENT-1.0' }, { ...intro, ...ticks, service_type: 'A Service Nobody Listed', consent_code: '' },
    ]
    for (const body of bodies) {
      const res = await helpRequest(post(body))
      expect(res.status).toBe(400)
      expect(await res.json()).toStrictEqual({ error: CONSENT_REFUSED_TEXT })
    }
    expect(saved).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('with them it is saved with the record: both values, the SERVER\'s time, the code', async () => {
    const before = Date.now()
    const res = await helpRequest(post({ ...intro, ...ticks, consent_at: '1999-01-01T00:00:00.000Z' }))
    const after = Date.now()
    expect(res.status).toBe(200)
    expect(saved).toHaveLength(1)
    expect(Object.keys(saved[0]).sort()).toEqual([...CONSENT_KEYS, ...OLD_KEYS].sort())
    expect(saved[0]).toMatchObject({ consent_read: true, consent_share: true, consent_code: CONSENT_CODE, service_type: 'Tax Advice', platform: 'ab' })
    const at = Date.parse(String(saved[0].consent_at))
    expect(at).toBeGreaterThanOrEqual(before)
    expect(at).toBeLessThanOrEqual(after)
    expect(String(saved[0].consent_at)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  })

  it('the customer\'s e-mail repeats what was confirmed, when, the link to the terms and the version', async () => {
    await helpRequest(post({ ...intro, ...ticks }))
    const m = receipt()!
    expect(m.subject).toBe('We have received your request — Tax Advice')
    const when = consentTimeText(String(saved[0].consent_at))
    expect(when).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4} at \d{2}:\d{2} UTC$/)
    for (const piece of [
      'We have received your request.</h1>',
      'We have received your request to be introduced to an independent professional for <strong style="color:#0C1A3D;">Tax Advice</strong>. We aim to reply within one working day.',
      `<strong style="color:#0C1A3D;">What you confirmed</strong> on ${when}:`,
      '1. You have read our notice and the Introduction Terms, and you understand that Accounting Body is an introducer and not your adviser.',
      '2. You agree that we may pass your name, contact details and request to the professional or professionals we select for you, so that they can contact you.',
      'You can withdraw your request at any time before we pass your details on: reply to this e-mail.',
      `<a href="https://accountingbody.com/get-help/introduction-terms" style="color:#0C1A3D;">Introduction Terms</a>. Version of the notice: ${CONSENT_CODE}.`,
      'Accounting Body · Professional Services Network',
    ]) expect(m.html).toContain(piece)
    expect(m.html).not.toContain('service brief')
    expect(m.html).not.toContain('will be in contact with you shortly')
  })

  it('the team\'s notice is named for an introduction and carries the Consent row', async () => {
    await helpRequest(post({ ...intro, ...ticks }))
    const m = team()!
    expect(m.subject).toBe('New Introduction Request — Tax Advice')
    expect(m.html).toContain('New Introduction Request Received</h1>')
    expect(m.html).toContain('>Consent</span>')
    expect(m.html).toContain(`>Both confirmations, ${consentTimeText(String(saved[0].consent_at))}, ${CONSENT_CODE}</span>`)
    expect(m.html).toContain('Pass this customer&#39;s details to a member only if the Consent row above is present.')
  })

  it('on EthioTax the e-mail names the site and links to the terms on ethiotax.com', async () => {
    await helpRequest(post({ ...intro, service_type: 'Accounting & Bookkeeping', country: 'Ethiopia', ...ticks }, 'et'))
    expect(saved[0]).toMatchObject({ platform: 'et', consent_code: CONSENT_CODE })
    const m = receipt()!
    expect(m.html).toContain('you understand that EthioTax is an introducer and not your adviser.')
    expect(m.html).toContain('<a href="https://ethiotax.com/get-help/introduction-terms"')
  })
})

describe('the company\'s own services ask for nothing and keep nothing', () => {
  it('a request is saved exactly as before, even when the browser sends the confirmations', async () => {
    for (const body of [own, { ...own, ...ticks }]) {
      saved.length = 0
      const res = await helpRequest(post(body))
      expect(res.status).toBe(200)
      expect(Object.keys(saved[0]).sort()).toEqual(OLD_KEYS)
    }
  })

  it('its two e-mails keep their names, say what happens next, and show no consent', async () => {
    await helpRequest(post(own))
    expect(team()!.subject).toBe('New Service Brief — Payroll Services')
    expect(team()!.html).toContain('New Service Brief Received</h1>')
    expect(team()!.html).not.toContain('>Consent</span>')
    expect(team()!.html).toContain('Reply directly to this email to respond to the enquiry, or log in to the admin panel to manage this brief.')
    const m = receipt()!
    expect(m.subject).toBe('We have received your enquiry — Payroll Services')
    expect(m.html).toContain('We have received your brief for <strong style="color:#0C1A3D;">Payroll Services</strong>. We aim to reply within one working day. Nothing starts without a signed agreement.')
    expect(m.html).toContain('<p style="margin:0;color:#94a3b8;font-size:12px;">Accounting Body</p>')
    expect(m.html).not.toContain('What you confirmed')
    expect(m.html).not.toContain('Professional Services Network')
    expect(m.html).not.toContain('will be in contact with you shortly')
  })
})

describe('the time as the e-mails show it', () => {
  it('is always UTC, whatever the clock of the server', () => {
    expect(consentTimeText('2026-12-25T05:30:09.123Z')).toBe('25 December 2026 at 05:30 UTC')
    expect(consentTimeText('2027-01-01T00:05:00.000+03:00')).toBe('31 December 2026 at 21:05 UTC')
    expect(consentTimeText('not a time')).toBe('')
  })
})

describe('what the admin sees on a request\'s card', () => {
  it('the record, when the row holds a whole one', async () => {
    const { consentAdminLine } = await import('./consent-rules')
    expect(consentAdminLine({ service_type: 'Tax Advice', consent_read: true, consent_share: true, consent_at: '2026-12-25T05:30:00.000Z', consent_code: CONSENT_CODE }))
      .toStrictEqual({ recorded: true, text: `Consent recorded: both confirmations, 25 December 2026 at 05:30 UTC, ${CONSENT_CODE}.` })
  })

  it('that there is no record, for an introduction request without a whole one (every request received before the release)', async () => {
    const { consentAdminLine } = await import('./consent-rules')
    const none = { recorded: false, text: 'No consent record. Get both confirmations in writing first; they are entered with the introduction below.' }
    const rows: Record<string, unknown>[] = [
      { service_type: 'Tax Advice' }, { service_type: 'Bookkeeping', consent_read: null, consent_share: null, consent_at: null, consent_code: null },
      { service_type: 'Audit', consent_read: true, consent_share: true, consent_at: 'not a time', consent_code: CONSENT_CODE },
      { service_type: 'Audit', consent_read: true, consent_share: false, consent_at: '2026-12-25T05:30:00.000Z', consent_code: CONSENT_CODE },
      { service_type: 'A Service Nobody Listed' }, { service_type: null },
    ]
    for (const row of rows) expect(consentAdminLine(row)).toStrictEqual(none)
  })

  it('nothing, for one of the company\'s own services', async () => {
    const { consentAdminLine } = await import('./consent-rules')
    for (const s of ['Payroll Services', 'Company Formation', 'Employer of Record (EOR)']) expect(consentAdminLine({ service_type: s })).toBeNull()
  })
})
