import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// VP-2 (D770): the request route keeps the country and the preferred language
// that the EthioTax request forms ask for. A real supabase-js client; only the
// network is fake. Emails are recorded, not sent.

type Mail = { to: unknown; subject: unknown; html: string }
const mail = vi.hoisted(() => ({ sent: [] as Mail[] }))
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: async (m: Mail) => { mail.sent.push({ to: m.to, subject: m.subject, html: String(m.html) }); return { data: { id: 'email' }, error: null, headers: {} } } }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))

import { POST as helpRequest } from '@/app/api/help-request/route'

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
const post = (body: unknown, site: 'ab' | 'et') =>
  new NextRequest('https://accountingbody.com/api/help-request', {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...(site === 'et' ? { 'x-et-platform': 'ethiotax' } : {}) },
  })
const form = { name: 'Ada Lovelace', email: 'ada@example.com', service_type: 'Payroll Services', message: 'I need payroll for six staff in two countries.', 'cf-turnstile-response': 'token' }
const team = () => mail.sent.find(m => m.to === 'info@accountingbody.com')
const receipt = () => mail.sent.find(m => m.to === 'ada@example.com')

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

describe('VP-2: the request route keeps the country and the language', () => {
  it('saves both as the first lines of the request and shows them in the team e-mail', async () => {
    const res = await helpRequest(post({ ...form, country: 'Ethiopia', language: 'Amharic' }, 'et'))
    expect(res.status).toBe(200)
    expect(saved).toHaveLength(1)
    const text = 'Country: Ethiopia\nPreferred language: Amharic\n' + form.message
    expect(saved[0]).toMatchObject({ name: form.name, email: form.email, service_type: 'Payroll Services', message: text, description: text, title: 'Payroll Services' })
    expect(Object.keys(saved[0]).sort()).toEqual(['description', 'email', 'message', 'name', 'phone', 'platform', 'service_type', 'title'])
    expect(team()?.html).toContain('>Country</span>')
    expect(team()?.html).toContain('>Ethiopia</span>')
    expect(team()?.html).toContain('>Preferred language</span>')
    expect(team()?.html).toContain('>Amharic</span>')
    // The receipt to the client quotes the client's own words only.
    expect(receipt()?.html).not.toContain('Preferred language')
    expect(receipt()?.html).toContain(form.message)
  })

  it('a request without them is saved exactly as before', async () => {
    await helpRequest(post({ ...form, service_type: 'Bookkeeping', consent_read: true, consent_share: true, consent_code: 'INTRO-CONSENT-1.1' }, 'ab'))
    expect(saved[0]).toMatchObject({ message: form.message, description: form.message })
    expect(team()?.html).not.toContain('>Country</span>')
    expect(team()?.html).not.toContain('Preferred language')
  })

  it('keeps the country alone when no language is chosen', async () => {
    await helpRequest(post({ ...form, country: 'United Kingdom', language: '' }, 'et'))
    expect(saved[0].message).toBe('Country: United Kingdom\n' + form.message)
    expect(team()?.html).toContain('>United Kingdom</span>')
    expect(team()?.html).not.toContain('Preferred language')
  })

  it('drops anything that is not a plain country name or one of the form\'s languages, and still saves the request', async () => {
    const tries: [unknown, unknown][] = [['Kenya\nSpecialisms: Payroll', 'Klingon'], ['<img src=x onerror=alert(1)>', '<b>'], [{ a: 1 }, ['English']], ['a'.repeat(200), 'english'], [7, null]]
    for (const [country, language] of tries) {
      saved.length = 0; mail.sent.length = 0
      const res = await helpRequest(post({ ...form, country, language }, 'et'))
      expect(res.status).toBe(200)
      expect(saved[0].message).toBe(form.message)
      expect(team()?.html).not.toContain('onerror')
      expect(team()?.html).not.toContain('>Country</span>')
    }
  })

  it('still refuses a request with no message, and saves nothing', async () => {
    const res = await helpRequest(post({ ...form, message: '', country: 'Ethiopia' }, 'et'))
    expect(res.status).toBe(400)
    expect(saved).toHaveLength(0)
  })
})
