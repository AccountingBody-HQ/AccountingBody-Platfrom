import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createConfirmationToken } from './newsletter-tokens'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONFIRMATION_EMAIL_FAILED_TEXT, EMAIL_NOT_ACCEPTED_TEXT, MESSAGE_NOT_IN_WORDS_TEXT, SERVER_PROBLEM_TEXT, messageTooShortText } from './message-rules'

// What visitors see from the public form routes when saving or sending an
// email fails. A real supabase-js client comes from the factory; only the
// network is fake. The database is a small in-memory store reached through
// the global `fetch`, and every request to it is logged. Emails are recorded
// instead of sent, and the recorder can be told to report a failed send the
// way the email provider does (a result with `error`, not a throw).

type Mail = { from: unknown; to: unknown; subject: unknown; replyTo: unknown }

const mail = vi.hoisted(() => ({
  sent: [] as Mail[],
  fail: (() => false) as (message: Mail) => boolean,
}))

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: Mail) => {
        mail.sent.push({ from: message.from, to: message.to, subject: message.subject, replyTo: message.replyTo })
        if (mail.fail(message)) {
          return {
            data: null,
            error: { name: 'application_error', statusCode: null, message: 'provider detail for ada@example.com' },
            headers: null,
          }
        }
        return { data: { id: 'email' }, error: null, headers: {} }
      },
    }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))

import { POST as confirmSubscriptionPost } from '@/app/api/confirm-subscription/route'
import { POST as contact } from '@/app/api/contact/route'
import { POST as firmsApplication } from '@/app/api/firms-application/route'
import { POST as helpRequest } from '@/app/api/help-request/route'
import { POST as jobSeekerApply } from '@/app/api/recruitment/job-seeker-apply/route'
import { POST as subscribe } from '@/app/api/subscribe/route'
import { pressed } from './press-link.fixture'

// LK1: the link of the e-mail opens a page; what is tested here is its button.
const confirmSubscription = pressed(confirmSubscriptionPost)

const DB_URL = 'https://example.supabase.co'
const SITE = 'https://accountingbody.com'
const JWT_TEST_VALUE = 'jwt-test-value-0123456789abcdef'
const RAW_DB_TEXT = 'raw database detail'

type Row = Record<string, unknown>
type DbRequest = { method: string; table: string; query: string; prefer: string; body: unknown }
type Rule = { method?: string; table?: string; answer: 'error' }

const db = {
  tables: {} as Record<string, Row[]>,
  requests: [] as DbRequest[],
  rules: [] as Rule[],
}
let turnstileRequests = 0

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

// Supports what these routes send: eq filters on select, update and delete,
// insert and upsert (merged on the given columns).
function eqFilters(params: URLSearchParams): [string, string][] {
  const filters: [string, string][] = []
  params.forEach((value, key) => {
    if (value.startsWith('eq.')) filters.push([key, value.slice(3)])
  })
  return filters
}
const matches = (row: Row, filters: [string, string][]) => filters.every(([key, value]) => String(row[key]) === value)

const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin === 'https://challenges.cloudflare.com') {
    turnstileRequests += 1
    return json({ success: true })
  }
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)

  const method = (init?.method ?? 'GET').toUpperCase()
  const table = url.pathname.replace('/rest/v1/', '')
  const headers = new Headers(init?.headers)
  const prefer = headers.get('prefer') ?? ''
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
  db.requests.push({ method, table, query: url.search, prefer, body })

  const rule = db.rules.find((r) => (!r.method || r.method === method) && (!r.table || r.table === table))
  if (rule?.answer === 'error') {
    return json({ message: RAW_DB_TEXT, code: 'XX000', details: null, hint: null }, 500)
  }

  const rows = (db.tables[table] ??= [])
  const filters = eqFilters(url.searchParams)
  if (method === 'GET') {
    const found = rows.filter((row) => matches(row, filters))
    if (!(headers.get('accept') ?? '').includes('vnd.pgrst.object')) return json(found)
    if (found.length === 1) return json(found[0])
    return json({ message: 'no single row', code: 'PGRST116', details: null, hint: null }, 406)
  }
  if (method === 'POST') {
    const incoming: Row[] = Array.isArray(body) ? body : [body]
    const onConflict = url.searchParams.get('on_conflict')?.split(',') ?? null
    for (const row of incoming) {
      const existing = onConflict ? rows.find((r) => onConflict.every((key) => r[key] === row[key])) : undefined
      if (existing) Object.assign(existing, row)
      else rows.push({ ...row })
    }
    return new Response(null, { status: 201 })
  }
  if (method === 'PATCH') {
    const changed = rows.filter((row) => matches(row, filters))
    for (const row of changed) Object.assign(row, body)
    if (prefer.includes('return=representation')) return json(changed)
    return new Response(null, { status: 204 })
  }
  if (method === 'DELETE') {
    const removed = rows.filter((row) => matches(row, filters))
    db.tables[table] = rows.filter((row) => !matches(row, filters))
    return new Response(null, { status: 204, headers: { 'content-range': `*/${removed.length}` } })
  }
  throw new Error(`unexpected ${method} to ${table}`)
}

const post = (path: string, body: unknown) =>
  new NextRequest(SITE + path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
  })

async function read(response: Response) {
  const text = await response.text()
  return {
    status: response.status,
    location: response.headers.get('location'),
    body: text && (response.headers.get('content-type') ?? '').includes('json') ? JSON.parse(text) : text,
  }
}

let logs: string[] = []
const logged = (...args: unknown[]) => {
  logs.push(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-01T09:00:00Z'))
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-key')
  vi.stubEnv('TURNSTILE_SECRET_KEY_AB', 'test-key')
  vi.stubEnv('JWT_SECRET', JWT_TEST_VALUE)
  vi.spyOn(console, 'error').mockImplementation(logged)
  vi.spyOn(console, 'warn').mockImplementation(logged)
  logs = []
  mail.sent.length = 0
  mail.fail = () => false
  db.tables = {}
  db.requests = []
  db.rules = []
  turnstileRequests = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const writes = () => db.requests.filter((r) => r.method !== 'GET')
const failSendsTo = (to: string) => (message: Mail) => message.to === to
const expectNothingRevealed = (body: unknown) => {
  expect(JSON.stringify(body)).not.toContain(RAW_DB_TEXT)
  expect(JSON.stringify(body)).not.toContain('provider detail')
}
// New log lines carry no visitor details and no provider or database text.
const expectQuietLogs = () => {
  for (const line of logs) {
    expect(line).not.toContain('ada@example.com')
    expect(line).not.toContain(RAW_DB_TEXT)
    expect(line).not.toContain('provider detail')
  }
}

const turnstile = { 'cf-turnstile-response': 'token' }
const contactForm = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  subject: 'Accounts',
  message: 'I would like some help with my annual accounts.',
  ...turnstile,
}
const firmsForm = {
  contact_name: 'Ada Lovelace',
  email: 'ada@example.com',
  practice_type: 'Accountancy practice',
  location: 'London',
  about: '[FIRM] A small practice serving local businesses.',
  ...turnstile,
}
const helpForm = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  service_type: 'Bookkeeping',
  message: 'I need help with my monthly bookkeeping.',
  // An introduction: the form sends the two confirmations and the wording code (the consent release).
  consent_read: true, consent_share: true, consent_code: 'INTRO-CONSENT-1.1',
  ...turnstile,
}
const jobSeekerForm = {
  full_name: 'Ada Lovelace',
  email: 'Ada@Example.com ',
  location_city: 'London',
  professional_role: 'Accountant',
  qualification: 'ACCA',
  years_experience: '5',
  employment_status: 'employed',
  biography: 'Experienced management accountant.',
  terms_agreed: true,
  data_consent: true,
  ...turnstile,
}

describe('contact form', () => {
  it('saves the message and sends both emails as before', async () => {
    const result = await read(await contact(post('/api/contact', contactForm)))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(writes().map((r) => `${r.method} ${r.table}`)).toEqual(['POST contact_submissions'])
    expect(mail.sent).toEqual([
      {
        from: 'Accounting Body <info@accountingbody.com>',
        to: 'info@accountingbody.com',
        subject: 'New Contact Submission — Accounts',
        replyTo: 'ada@example.com',
      },
      {
        from: 'Accounting Body <info@accountingbody.com>',
        to: 'ada@example.com',
        subject: 'We have received your message — Accounting Body',
        replyTo: undefined,
      },
    ])
    expect(logs).toEqual([])
  })

  it('tells the visitor when the message is too short, and saves and sends nothing', async () => {
    const result = await read(await contact(post('/api/contact', { ...contactForm, message: 'Help me please' })))
    expect(result.status).toBe(400)
    expect(result.body).toEqual({ error: messageTooShortText() })
    expect(result.body).toEqual({ error: 'Please write a little more so we can help (at least 20 characters).' })
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('keeps its existing answer for filtered submissions', async () => {
    const filtered = [
      { ...contactForm, _h: 'x' },
    ]
    for (const form of filtered) {
      const result = await read(await contact(post('/api/contact', form)))
      expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    }
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('tells the visitor when a message is too short or not in words, and never answers success for one it does not keep (GH2)', async () => {
    for (const [message, error] of [['Helpme', messageTooShortText()], ['a'.repeat(40), MESSAGE_NOT_IN_WORDS_TEXT]] as const) {
      expect(await read(await contact(post('/api/contact', { ...contactForm, message })))).toEqual({ status: 400, location: null, body: { error } })
    }
    expect(db.requests).toEqual([])
    // Words parted by line breaks, or by the Ethiopic word mark, are words.
    for (const message of ['Payroll\nfor\nthree\npeople\nplease', '\u12F0\u1218\u12C8\u12DD\u1361\u12DD\u130D\u1305\u1275\u1361\u12A5\u1348\u120D\u130B\u1208\u1201\u1361\u12A5\u1263\u12AD\u12CE']) {
      expect((await read(await contact(post('/api/contact', { ...contactForm, message })))).body).toEqual({ success: true })
    }
    expect(writes().length).toBeGreaterThanOrEqual(2)
  })

  it('shows a friendly message when the message cannot be saved, and sends nothing', async () => {
    db.rules = [{ table: 'contact_submissions', answer: 'error' }]
    const result = await read(await contact(post('/api/contact', contactForm)))
    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expectNothingRevealed(result.body)
    expect(mail.sent).toEqual([])
    expect(logs).toEqual(['contact: save failed XX000'])
  })

  // PRIV-1: the newsletter-only request uses the shared double opt-in, so a
  // failed lookup sends nothing and the visitor sees the same friendly message.
  it('shows a friendly message when a newsletter-only signup cannot be saved', async () => {
    db.rules = [{ table: 'email_subscribers', answer: 'error' }]
    const result = await read(
      await contact(post('/api/contact', { email: 'ada@example.com', subscribeOnly: true, ...turnstile })),
    )
    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expect(mail.sent).toEqual([])
    expect(logs).toEqual(['newsletter signup: lookup failed XX000'])
  })

  it('still confirms a saved message when the team notification fails, and logs it', async () => {
    mail.fail = failSendsTo('info@accountingbody.com')
    const result = await read(await contact(post('/api/contact', contactForm)))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(mail.sent).toHaveLength(2)
    expect(logs).toEqual(['email: send failed (contact team notification) application_error'])
    expectQuietLogs()
  })

  it('still confirms a saved message when the acknowledgement fails, and logs it', async () => {
    mail.fail = failSendsTo('ada@example.com')
    const result = await read(await contact(post('/api/contact', contactForm)))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(logs).toEqual(['email: send failed (contact acknowledgement) application_error'])
    expectQuietLogs()
  })
})

describe('network application form', () => {
  it('saves the application and sends ONE e-mail, the confirmation link (A1-2)', async () => {
    const result = await read(await firmsApplication(post('/api/firms-application', firmsForm)))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(writes().map((r) => `${r.method} ${r.table}`)).toEqual(['POST firms_applications'])
    expect(mail.sent.map((m) => [m.to, m.subject])).toEqual([
      ['ada@example.com', 'Confirm your email address — Accounting Body'],
    ])
    expect(logs).toEqual([])
  })

  it('keeps its existing answer for filtered submissions', async () => {
    const result = await read(await firmsApplication(post('/api/firms-application', { ...firmsForm, _h: 'x' })))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('shows a friendly message when the application cannot be saved', async () => {
    db.rules = [{ answer: 'error' }]
    const result = await read(await firmsApplication(post('/api/firms-application', firmsForm)))
    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expectNothingRevealed(result.body)
    expect(mail.sent).toEqual([])
    expect(logs).toEqual(['firms application: save failed XX000'])
  })

  it('asks the applicant to try again when the confirmation e-mail fails, and removes what it saved (A1-2)', async () => {
    mail.fail = () => true
    const result = await read(await firmsApplication(post('/api/firms-application', firmsForm)))
    // Without the link the applicant could never finish, so nothing is kept.
    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expect(writes().map((r) => `${r.method} ${r.table}`)).toEqual(['POST firms_applications', 'DELETE firms_applications'])
    expect(logs).toEqual([
      'email: send failed (network application confirmation) application_error',
    ])
    expectQuietLogs()
  })
})

describe('help request form', () => {
  it('saves the request and sends both emails as before', async () => {
    const result = await read(await helpRequest(post('/api/help-request', helpForm)))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(writes().map((r) => `${r.method} ${r.table}`)).toEqual(['POST help_requests'])
    expect(mail.sent.map((m) => [m.to, m.subject, m.replyTo])).toEqual([
      ['info@accountingbody.com', 'New Introduction Request — Bookkeeping', 'ada@example.com'],
      ['ada@example.com', 'We have received your request — Bookkeeping', undefined],
    ])
  })

  it('tells the visitor when the message is too short, and saves and sends nothing', async () => {
    const result = await read(await helpRequest(post('/api/help-request', { ...helpForm, message: 'Help me please' })))
    expect(result).toEqual({ status: 400, location: null, body: { error: messageTooShortText() } })
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('keeps its existing answer for filtered submissions', async () => {
    const filtered = [
      { ...helpForm, _h: 'x' },
    ]
    for (const form of filtered) {
      const result = await read(await helpRequest(post('/api/help-request', form)))
      expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    }
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('tells the visitor when a message is too short or not in words, and never answers success for one it does not keep (GH2)', async () => {
    for (const [message, error] of [['Helpme', messageTooShortText()], ['a'.repeat(40), MESSAGE_NOT_IN_WORDS_TEXT]] as const) {
      expect(await read(await helpRequest(post('/api/help-request', { ...helpForm, message })))).toEqual({ status: 400, location: null, body: { error } })
    }
    expect(db.requests).toEqual([])
    // Words parted by line breaks, or by the Ethiopic word mark, are words.
    for (const message of ['Payroll\nfor\nthree\npeople\nplease', '\u12F0\u1218\u12C8\u12DD\u1361\u12DD\u130D\u1305\u1275\u1361\u12A5\u1348\u120D\u130B\u1208\u1201\u1361\u12A5\u1263\u12AD\u12CE']) {
      expect((await read(await helpRequest(post('/api/help-request', { ...helpForm, message })))).body).toEqual({ success: true })
    }
    expect(writes().length).toBeGreaterThanOrEqual(2)
  })

  it('shows a friendly message when the request cannot be saved', async () => {
    db.rules = [{ answer: 'error' }]
    const result = await read(await helpRequest(post('/api/help-request', helpForm)))
    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expect(mail.sent).toEqual([])
    expect(logs).toEqual(['help request: save failed XX000'])
  })

  it('still confirms a saved request when either email fails, and logs each', async () => {
    mail.fail = () => true
    const result = await read(await helpRequest(post('/api/help-request', helpForm)))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(logs).toEqual([
      'email: send failed (help request team notification) application_error',
      'email: send failed (help request acknowledgement) application_error',
    ])
    expectQuietLogs()
  })
})

describe('newsletter signup', () => {
  const signup = () => subscribe(post('/api/subscribe', { email: 'ada@example.com', ...turnstile }))

  it('sends the confirmation email and records the pending signup as before', async () => {
    const result = await read(await signup())
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(mail.sent.map((m) => [m.from, m.to, m.subject])).toEqual([
      ['Accounting Body <noreply@accountingbody.com>', 'ada@example.com', 'Confirm your subscription - Accounting Body'],
    ])
    // PRIV-1: the row also holds the link token's hash and where they signed up.
    expect(db.tables.email_subscribers).toEqual([
      {
        email: 'ada@example.com',
        platform: 'ab',
        status: 'pending',
        last_confirmation_sent_at: '2026-06-01T09:00:00.000Z',
        confirmation_token: expect.stringMatching(/^[0-9a-f]{64}$/),
        source: 'footer',
      },
    ])
    expect(logs).toEqual([])
  })

  it('asks the visitor to try again when the confirmation email fails, and records nothing', async () => {
    mail.fail = () => true
    const result = await read(await signup())
    expect(result).toEqual({ status: 502, location: null, body: { error: CONFIRMATION_EMAIL_FAILED_TEXT } })
    expect(writes()).toEqual([])
    expect(db.tables.email_subscribers ?? []).toEqual([])
    expect(logs).toEqual(['email: send failed (subscribe confirmation) application_error'])
    expectQuietLogs()
  })

  it('lets the visitor try again straight away after a failed confirmation email', async () => {
    mail.fail = () => true
    await signup()
    mail.fail = () => false
    const result = await read(await signup())
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(mail.sent).toHaveLength(2)
  })

  it('shows a friendly message and sends nothing when the signup lookup fails', async () => {
    db.rules = [{ method: 'GET', table: 'email_subscribers', answer: 'error' }]
    const result = await read(await signup())
    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expectNothingRevealed(result.body)
    expect(mail.sent).toEqual([])
    expect(writes()).toEqual([])
  })

  it('keeps the recently-sent answer when a confirmation went out within the hour', async () => {
    db.tables.email_subscribers = [
      { email: 'ada@example.com', platform: 'ab', status: 'pending', last_confirmation_sent_at: '2026-06-01T08:30:00.000Z' },
    ]
    const result = await read(await signup())
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({ success: true, alreadySent: true })
    expect(mail.sent).toEqual([])
    expect(writes()).toEqual([])
  })

  // PRIV-1: only the new link token's hash is stored; the status never changes.
  it('sends a confirmation to an existing subscriber without changing their status, as before', async () => {
    const row = { email: 'ada@example.com', platform: 'ab', status: 'subscribed', last_confirmation_sent_at: null }
    db.tables.email_subscribers = [{ ...row }]
    const result = await read(await signup())
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(mail.sent).toHaveLength(1)
    expect(writes().map((r) => `${r.method} ${r.table}`)).toEqual(['PATCH email_subscribers'])
    expect(db.tables.email_subscribers).toEqual([{ ...row, confirmation_token: expect.stringMatching(/^[0-9a-f]{64}$/) }])
  })

  it('keeps its existing answer for filtered submissions', async () => {
    for (const form of [
      { email: 'ada@example.com', _h: 'x', ...turnstile },
    ]) {
      const result = await read(await subscribe(post('/api/subscribe', form)))
      expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    }
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })
})

describe('subscription confirmation link', () => {
  // PRIV-2b: the link carries a random token; the row holds its hash.
  const confirmation = createConfirmationToken()
  const link = () => confirmSubscription(new NextRequest(SITE + '/api/confirm-subscription?token=' + confirmation.token))

  const ROW_ID = '0f8fad5b-d9cb-469f-a165-70867728950e'
  const pendingRow = () => ({
    id: ROW_ID,
    email: 'ada@example.com',
    platform: 'ab',
    status: 'pending',
    confirmation_token: confirmation.hash,
    last_confirmation_sent_at: new Date().toISOString(),
  })

  it('confirms the subscription and notifies the team as before', async () => {
    db.tables.email_subscribers = [pendingRow()]
    const result = await read(await link())
    expect(result.location).toBe(SITE + '/?confirmed=true')
    expect(mail.sent.map((m) => m.to).sort()).toEqual(['ada@example.com', 'info@accountingbody.com'])
    expect(logs).toEqual([])
  })

  it('still confirms the subscription when the team notification fails, and logs it', async () => {
    db.tables.email_subscribers = [pendingRow()]
    mail.fail = () => true
    const result = await read(await link())
    expect(result).toEqual({ status: 303, location: SITE + '/?confirmed=true', body: '' })
    expect(db.tables.email_subscribers[0].status).toBe('subscribed')
    expect(logs.sort()).toEqual(['email: send failed (newsletter welcome) application_error', 'email: send failed (subscription team notification) application_error'])
  })
})

describe('job seeker registration form', () => {
  const register = (form: Row = jobSeekerForm) => jobSeekerApply(post('/api/recruitment/job-seeker-apply', form))

  it('saves the registration and sends the verification email as before', async () => {
    const result = await read(await register())
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(writes().map((r) => `${r.method} ${r.table}`)).toEqual(['POST job_seeker_registrations'])
    expect(db.tables.job_seeker_registrations).toHaveLength(1)
    expect(mail.sent.map((m) => [m.from, m.to, m.subject])).toEqual([
      ['Accounting Body <noreply@accountingbody.com>', 'Ada@Example.com', 'Verify your email address — Accounting Body'],
    ])
    expect(logs).toEqual([])
  })

  it('removes only the new registration and asks the visitor to try again when the verification email fails', async () => {
    const other = { email: 'ada@example.com', status: 'pending_verification', verification_token: 'earlier' }
    db.tables.job_seeker_registrations = [{ ...other }]
    mail.fail = () => true

    const result = await read(await register())

    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expect(db.tables.job_seeker_registrations).toEqual([other])
    const [insert, removal] = writes()
    expect(removal.method).toBe('DELETE')
    expect(removal.prefer).toContain('count=exact')
    const token = (insert.body as Row).verification_token as string
    const filters = new URLSearchParams(removal.query)
    expect(filters.get('verification_token')).toBe(`eq.${token}`)
    expect(filters.get('email')).toBe('eq.ada@example.com')
    expect(filters.get('status')).toBe('eq.pending_verification')
    expect(logs).toEqual(['email: send failed (job seeker verification) application_error'])
    expectQuietLogs()
  })

  it('still asks the visitor to try again when the new registration cannot be removed, and logs it', async () => {
    mail.fail = () => true
    db.rules = [{ method: 'DELETE', answer: 'error' }]
    const result = await read(await register())
    expect(result).toEqual({ status: 500, location: null, body: { error: SERVER_PROBLEM_TEXT } })
    expect(logs).toEqual([
      'email: send failed (job seeker verification) application_error',
      'job seeker apply: unsent registration not removed XX000',
    ])
    expectQuietLogs()
  })

  it('logs when no registration matched the removal', async () => {
    mail.fail = (message) => {
      db.tables.job_seeker_registrations = []
      return message.to !== undefined
    }
    const result = await read(await register())
    expect(result.status).toBe(500)
    expect(logs).toContain('job seeker apply: unsent registration not removed count 0')
  })

  it('keeps its existing answer for filtered submissions', async () => {
    const result = await read(await register({ ...jobSeekerForm, _h: 'x' }))
    expect(result).toEqual({ status: 400, location: null, body: { error: 'Invalid submission' } })
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })
})

describe('bot check calls', () => {
  it('are made as before by the forms that use them', async () => {
    await contact(post('/api/contact', contactForm))
    await firmsApplication(post('/api/firms-application', firmsForm))
    await helpRequest(post('/api/help-request', helpForm))
    await subscribe(post('/api/subscribe', { email: 'ada@example.com', ...turnstile }))
    expect(turnstileRequests).toBe(4)
  })
})

// PRIV-3 S4 (PRIV-4, PRIV-6): the job-seeker server requires both ticks, and the site of a
// registration or help request comes from the request (the brand header), never from the body.
const postOn = (site: 'ab' | 'et', path: string, body: unknown) => {
  const req = post(path, body)
  if (site === 'et') req.headers.set('x-et-platform', 'ethiotax')
  return req
}

describe('PRIV-3 S4: job seeker registration needs both ticks', () => {
  const register = (form: Row) => jobSeekerApply(post('/api/recruitment/job-seeker-apply', form))
  const cases: Array<[string, Row, string]> = [
    ['terms tick missing', { ...jobSeekerForm, terms_agreed: undefined }, 'terms_agreed'],
    ['terms tick false', { ...jobSeekerForm, terms_agreed: false }, 'terms_agreed'],
    ['terms tick as the text "true"', { ...jobSeekerForm, terms_agreed: 'true' }, 'terms_agreed'],
    ['privacy tick missing', { ...jobSeekerForm, data_consent: undefined }, 'data_consent'],
    ['privacy tick false', { ...jobSeekerForm, data_consent: false }, 'data_consent'],
    ['privacy tick as 1', { ...jobSeekerForm, data_consent: 1 }, 'data_consent'],
    ['both missing', { ...jobSeekerForm, terms_agreed: undefined, data_consent: undefined }, 'terms_agreed'],
  ]
  it.each(cases)('%s → 400, nothing saved, no e-mail', async (_label, form, field) => {
    const result = await read(await register(form))
    expect(result).toEqual({ status: 400, location: null, body: { error: `Missing required field: ${field}` } })
    expect(writes()).toEqual([])
    expect(db.tables.job_seeker_registrations ?? []).toEqual([])
    expect(mail.sent).toEqual([])
    expect(logs).toEqual([])
  })

  it('both ticks true → saved as today, both stored as true', async () => {
    const result = await read(await register(jobSeekerForm))
    expect(result).toEqual({ status: 200, location: null, body: { success: true } })
    expect(db.tables.job_seeker_registrations).toHaveLength(1)
    expect(db.tables.job_seeker_registrations[0]).toMatchObject({ terms_agreed: true, data_consent: true, platform: 'ab' })
    expect(mail.sent).toHaveLength(1)
  })
})

describe('PRIV-3 S4: the site comes from the request, never the body', () => {
  it('job seeker: an EthioTax request that says "ab" is saved as et, with the EthioTax e-mail', async () => {
    const result = await read(await jobSeekerApply(postOn('et', '/api/recruitment/job-seeker-apply', { ...jobSeekerForm, platform: 'ab' })))
    expect(result.status).toBe(200)
    expect(db.tables.job_seeker_registrations.map((r) => r.platform)).toEqual(['et'])
    expect(mail.sent.map((m) => m.from)).toEqual(['EthioTax <noreply@accountingbody.com>'])
  })

  it('job seeker: an Accounting Body request that says "et" is saved as ab', async () => {
    const result = await read(await jobSeekerApply(postOn('ab', '/api/recruitment/job-seeker-apply', { ...jobSeekerForm, platform: 'et' })))
    expect(result.status).toBe(200)
    expect(db.tables.job_seeker_registrations.map((r) => r.platform)).toEqual(['ab'])
    expect(mail.sent.map((m) => m.from)).toEqual(['Accounting Body <noreply@accountingbody.com>'])
  })

  it('help request: saved as et from EthioTax and ab from Accounting Body, whatever the body says', async () => {
    for (const [site, said, saved] of [['et', 'ab', 'et'], ['ab', 'et', 'ab'], ['et', undefined, 'et'], ['ab', undefined, 'ab']] as const) {
      db.tables = {}
      const result = await read(await helpRequest(postOn(site, '/api/help-request', { ...helpForm, platform: said })))
      expect(result).toEqual({ status: 200, location: null, body: { success: true } })
      expect(db.tables.help_requests.map((r) => r.platform)).toEqual([saved])
    }
  })

  it('both routes read the site with the shared helpers, and no longer from the body', () => {
    const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
    for (const f of ['app/api/recruitment/job-seeker-apply/route.ts', 'app/api/help-request/route.ts']) {
      const s = src(f)
      expect(s).toMatch(/import \{ isEthioTaxHeader \} from ["']@\/lib\/brand["']/)
      expect(s).toMatch(/import \{ contactPlatformValue \} from ["']@\/lib\/contact-brand["']/)
      expect(s).toContain('isEthioTaxHeader(req.headers)')
      expect(s).not.toContain('body.platform')
      expect(s).not.toMatch(/get\(["']x-et-platform["']\)/)
    }
    expect(src('app/api/help-request/route.ts')).not.toContain("platform: 'ab'")
  })
})

// VW1: a throw-away address was answered with success and nothing was kept, so a person waited for a reply that could not come.
describe('an address of a throw-away mailbox', () => {
  it('is refused with the reason, and nothing is kept or sent', async () => {
    const email = 'ada@mailinator.com', refused = { status: 400, location: null, body: { error: EMAIL_NOT_ACCEPTED_TEXT } }
    expect(await read(await contact(post('/api/contact', { ...contactForm, email })))).toEqual(refused)
    expect(await read(await contact(post('/api/contact', { email, subscribeOnly: true, ...turnstile })))).toEqual(refused)
    expect(await read(await helpRequest(post('/api/help-request', { ...helpForm, email })))).toEqual(refused)
    expect(await read(await subscribe(post('/api/subscribe', { email, ...turnstile })))).toEqual(refused)
    expect(db.requests).toEqual([])
    expect(mail.sent).toEqual([])
  })
})
