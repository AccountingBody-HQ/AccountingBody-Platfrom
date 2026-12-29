import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createConfirmationToken } from './newsletter-tokens'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMAIL_NOT_ACCEPTED_TEXT, HUMAN_CHECK_FAILED_TEXT, MESSAGE_NOT_IN_WORDS_TEXT } from './message-rules'

// Public form and link routes: the person check is verified on the server
// before anything is saved or sent, and visitor text appears in our emails as
// plain text. A real supabase-js client comes from the factory; only the
// network is fake. The database is a small in-memory store reached through the
// global `fetch`; Cloudflare's check answers as each test sets it; emails are
// recorded instead of sent.

type Mail = { from: unknown; to: unknown; subject: unknown; html: unknown; replyTo: unknown }

const mail = vi.hoisted(() => ({ sent: [] as Mail[] }))

vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: Mail) => {
        mail.sent.push({
          from: message.from,
          to: message.to,
          subject: message.subject,
          html: message.html,
          replyTo: message.replyTo,
        })
        return { data: { id: 'email' }, error: null, headers: {} }
      },
    }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))

import { POST as confirmSubscriptionPost } from '@/app/api/confirm-subscription/route'
import { POST as contact } from '@/app/api/contact/route'
import { POST as firmsApplication } from '@/app/api/firms-application/route'
import { POST as confirmApplication } from '@/app/api/network-application/confirm/route'
import { pressConfirm } from '@/lib/test-helpers/confirm-press'
import { POST as helpRequest } from '@/app/api/help-request/route'
import { POST as confirmBriefPost } from '@/app/api/recruitment/confirm-brief/route'
import { POST as employerBrief } from '@/app/api/recruitment/employer-brief/route'
import { POST as jobSeekerApply } from '@/app/api/recruitment/job-seeker-apply/route'
import { POST as updateCandidate } from '@/app/api/recruitment/update-candidate/route'
import { POST as updateEmployer } from '@/app/api/recruitment/update-employer/route'
import { POST as verifyEmailPost } from '@/app/api/recruitment/verify-email/route'
import { POST as subscribe } from '@/app/api/subscribe/route'
import { pressed } from './press-link.fixture'

// LK1: the link of the e-mail opens a page; what is tested here is its button.
const confirmSubscription = pressed(confirmSubscriptionPost)
const confirmBrief = pressed(confirmBriefPost)
const verifyEmail = pressed(verifyEmailPost)

const DB_URL = 'https://example.supabase.co'
const SITE = 'https://accountingbody.com'
const JWT_TEST_VALUE = 'jwt-test-value-0123456789abcdef'
const TOKEN = 'widget-token-value'
const VISITOR_IP = '203.0.113.7'

// A value with each of the five HTML characters, and how it must appear.
const SPECIAL = `Tom & "Jerry" <b>O'Neil</b>`
const SPECIAL_SHOWN = 'Tom &amp; &quot;Jerry&quot; &lt;b&gt;O&#39;Neil&lt;/b&gt;'
const RAW_MARKUP = '<b>O'

type Row = Record<string, unknown>
const db = {
  tables: {} as Record<string, Row[]>,
  requests: [] as { method: string; table: string }[],
  keepRowsOnUpdate: false,
}

type CheckAnswer = 'confirmed' | 'rejected' | 'unreadable' | 'down' | 'silent'
const check = { answer: 'confirmed' as CheckAnswer, requests: [] as Row[] }

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
}

function filtersOf(params: URLSearchParams): ((row: Row) => boolean)[] {
  const filters: ((row: Row) => boolean)[] = []
  params.forEach((value, key) => {
    if (value.startsWith('eq.')) filters.push((row) => String(row[key]) === value.slice(3))
    if (value.startsWith('in.(')) {
      const allowed = value.slice(4, -1).split(',')
      filters.push((row) => allowed.includes(String(row[key])))
    }
  })
  return filters
}

const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin === 'https://challenges.cloudflare.com') {
    check.requests.push(JSON.parse(String(init?.body)))
    if (check.answer === 'confirmed') return json({ success: true, 'error-codes': [] })
    if (check.answer === 'rejected') return json({ success: false, 'error-codes': ['invalid-input-response'] })
    if (check.answer === 'unreadable') return new Response('<html>gateway</html>', { status: 502 })
    if (check.answer === 'down') throw new TypeError('fetch failed')
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    })
  }
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)

  const method = (init?.method ?? 'GET').toUpperCase()
  const table = url.pathname.replace('/rest/v1/', '')
  db.requests.push({ method, table })
  const headers = new Headers(init?.headers)
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
  const rows = (db.tables[table] ??= [])
  const filters = filtersOf(url.searchParams)
  const matches = (row: Row) => filters.every((f) => f(row))

  if (method === 'GET') {
    const found = rows.filter(matches)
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
    const changed = db.keepRowsOnUpdate ? [] : rows.filter(matches)
    for (const row of changed) Object.assign(row, body)
    if ((headers.get('prefer') ?? '').includes('return=representation')) return json(changed)
    return new Response(null, { status: 204 })
  }
  if (method === 'DELETE') {
    const removed = rows.filter(matches)
    db.tables[table] = rows.filter((row) => !matches(row))
    return new Response(null, { status: 204, headers: { 'content-range': `*/${removed.length}` } })
  }
  throw new Error(`unexpected ${method} to ${table}`)
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(SITE + path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': VISITOR_IP, ...headers },
  })
const get = (path: string) => new NextRequest(SITE + path)

async function read(response: Response) {
  const text = await response.text()
  return {
    status: response.status,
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
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret-et')
  vi.stubEnv('TURNSTILE_SECRET_KEY_AB', 'test-secret-ab')
  vi.stubEnv('JWT_SECRET', JWT_TEST_VALUE)
  for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(logged)
  logs = []
  mail.sent.length = 0
  db.tables = {}
  db.requests = []
  db.keepRowsOnUpdate = false
  check.answer = 'confirmed'
  check.requests = []
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// Only the time-limit timers are fake, so reading the request body still
// works; the clock is moved on once the request to Cloudflare has gone out.
function startTimeLimitClock() {
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date('2026-06-01T09:00:00Z'))
}
async function untilCheckRequested() {
  for (let i = 0; i < 200 && check.requests.length === 0; i++) await new Promise((r) => setImmediate(r))
  expect(check.requests).toHaveLength(1)
}

const writes = () => db.requests.filter((r) => r.method !== 'GET')
const htmlOf = (index: number) => String(mail.sent[index]?.html)
const expectPlainTextShown = (html: string) => {
  expect(html).toContain(SPECIAL_SHOWN)
  expect(html).not.toContain(RAW_MARKUP)
}

const turnstile = { 'cf-turnstile-response': TOKEN }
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

const failingChecks: [string, () => void, Record<string, unknown>][] = [
  ['no token is sent', () => {}, { 'cf-turnstile-response': '' }],
  ['Cloudflare does not confirm the token', () => (check.answer = 'rejected'), {}],
  ['Cloudflare sends an unreadable reply', () => (check.answer = 'unreadable'), {}],
  ['Cloudflare cannot be reached', () => (check.answer = 'down'), {}],
]

describe('contact form and the person check', () => {
  it('saves and sends as today when the person check passes', async () => {
    const result = await read(await contact(post('/api/contact', contactForm)))
    expect(result).toEqual({ status: 200, body: { success: true } })
    expect(writes()).toEqual([{ method: 'POST', table: 'contact_submissions' }])
    expect(mail.sent).toHaveLength(2)
    expect(check.requests).toEqual([{ secret: 'test-secret-ab', response: TOKEN, remoteip: VISITOR_IP }])
  })

  it.each(failingChecks)('asks the visitor to refresh when %s, and saves and sends nothing', async (_name, arrange, override) => {
    arrange()
    const result = await read(await contact(post('/api/contact', { ...contactForm, subscribe: true, ...override })))
    expect(result).toEqual({ status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } })
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('asks the visitor to refresh when Cloudflare gives no answer within 5 seconds', async () => {
    startTimeLimitClock()
    check.answer = 'silent'
    let settled = false
    const pending = contact(post('/api/contact', contactForm)).then((r) => {
      settled = true
      return r
    })
    await untilCheckRequested()
    await vi.advanceTimersByTimeAsync(4999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await read(await pending)).toEqual({ status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } })
    expect(check.requests).toHaveLength(1)
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
    expect(logs).toEqual(['person check: contact unavailable'])
  })

  it('needs the person check for a newsletter-only request too', async () => {
    check.answer = 'rejected'
    const result = await read(await contact(post('/api/contact', { email: 'ada@example.com', subscribeOnly: true, ...turnstile })))
    expect(result).toEqual({ status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } })
    expect(writes()).toEqual([])
  })

  it('uses the second site secret when the request is marked for the second site', async () => {
    await contact(post('/api/contact', contactForm, { 'x-et-platform': 'ethiotax' }))
    expect(check.requests.map((r) => r.secret)).toEqual(['test-secret-et'])
  })

  it('keeps its existing answer for filtered submissions that pass the person check', async () => {
    for (const form of [
      { ...contactForm, _h: 'x' },
    ]) {
      expect(await read(await contact(post('/api/contact', form)))).toEqual({ status: 200, body: { success: true } })
    }
    expect(check.requests).toHaveLength(1)
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('writes log lines without the token, secret, visitor email or address', async () => {
    for (const arrange of [() => (check.answer = 'rejected'), () => (check.answer = 'down')]) {
      arrange()
      await contact(post('/api/contact', contactForm))
      await firmsApplication(post('/api/firms-application', firmsForm))
      await helpRequest(post('/api/help-request', helpForm))
    }
    expect(logs.length).toBeGreaterThan(0)
    for (const line of logs) {
      for (const hidden of [TOKEN, 'test-secret', 'ada@example.com', VISITOR_IP]) expect(line).not.toContain(hidden)
    }
  })
})

describe('network application form and the person check', () => {
  it('saves, and sends the confirmation link, when the person check passes (A1-2)', async () => {
    const result = await read(await firmsApplication(post('/api/firms-application', firmsForm)))
    expect(result).toEqual({ status: 200, body: { success: true } })
    expect(writes()).toEqual([{ method: 'POST', table: 'firms_applications' }])
    expect(mail.sent).toHaveLength(1)
    expect(mail.sent[0].subject).toBe('Confirm your email address — Accounting Body')
  })

  it.each(failingChecks)('asks the visitor to refresh when %s, and saves and sends nothing', async (_name, arrange, override) => {
    arrange()
    const result = await read(await firmsApplication(post('/api/firms-application', { ...firmsForm, ...override })))
    expect(result).toEqual({ status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } })
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('asks the visitor to refresh when Cloudflare gives no answer within 5 seconds', async () => {
    startTimeLimitClock()
    check.answer = 'silent'
    const pending = firmsApplication(post('/api/firms-application', firmsForm))
    await untilCheckRequested()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await read(await pending)).toEqual({ status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } })
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('keeps its existing answer for filtered submissions that pass the person check', async () => {
    const result = await read(await firmsApplication(post('/api/firms-application', { ...firmsForm, _h: 'x' })))
    expect(result).toEqual({ status: 200, body: { success: true } })
    expect(check.requests).toHaveLength(1)
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Every public form: the person check decides first
// ---------------------------------------------------------------------------

const jobSeekerForm = {
  full_name: 'Ada Lovelace',
  email: 'ada@example.com',
  location_city: 'London',
  professional_role: 'Accountant',
  qualification: 'ACCA',
  years_experience: '5',
  employment_status: 'Employed',
  biography: 'Experienced accountant.',
  terms_agreed: true,
  data_consent: true,
  ...turnstile,
}
const briefForm = {
  company_name: 'Example Ltd',
  contact_name: 'Ada Lovelace',
  contact_email: 'ada@example.com',
  role_title: 'Accountant',
  contract_type: 'Permanent',
  location: 'London',
  role_description: 'Prepare monthly management accounts.',
  ...turnstile,
}

type Answer = { status: number; body: unknown }
type FormCase = {
  name: string
  path: string
  route: (req: NextRequest) => Promise<Response>
  form: Row
  // Other fields a submission can carry, with today's answer when the
  // person check passes.
  others: [string, Row, Answer][]
}

const ok: Answer = { status: 200, body: { success: true } }
const formCases: FormCase[] = [
  {
    name: 'contact form',
    path: '/api/contact',
    route: contact,
    form: contactForm,
    others: [
      ['the submission is filtered (1)', { _h: 'x' }, ok],
      ['the address is not accepted', { email: 'ada@mailinator.com' }, { status: 400, body: { error: EMAIL_NOT_ACCEPTED_TEXT } }],
      ['the message is not in words', { message: 'nospacesatallinthismessage' }, { status: 400, body: { error: MESSAGE_NOT_IN_WORDS_TEXT } }],
    ],
  },
  {
    name: 'network application form',
    path: '/api/firms-application',
    route: firmsApplication,
    form: firmsForm,
    others: [
      ['the submission is filtered (1)', { _h: 'x' }, ok],
      ['a required field is empty', { about: '' }, { status: 400, body: { error: 'Required fields are missing.' } }],
    ],
  },
  {
    name: 'help request form',
    path: '/api/help-request',
    route: helpRequest,
    form: helpForm,
    others: [
      ['the submission is filtered (1)', { _h: 'x' }, ok],
      ['the address is not accepted', { email: 'ada@mailinator.com' }, { status: 400, body: { error: EMAIL_NOT_ACCEPTED_TEXT } }],
      ['the message is not in words', { message: 'nospacesatallinthismessage' }, { status: 400, body: { error: MESSAGE_NOT_IN_WORDS_TEXT } }],
      ['a required field is empty', { name: '' }, { status: 400, body: { error: 'Name, email, service and message are required.' } }],
    ],
  },
  {
    name: 'job seeker registration form',
    path: '/api/recruitment/job-seeker-apply',
    route: jobSeekerApply,
    form: jobSeekerForm,
    others: [
      ['the submission is filtered (1)', { _h: 'x' }, { status: 400, body: { error: 'Invalid submission' } }],
      ['a required field is empty', { biography: '' }, { status: 400, body: { error: 'Missing required field: biography' } }],
    ],
  },
  {
    name: 'hiring brief form',
    path: '/api/recruitment/employer-brief',
    route: employerBrief,
    form: briefForm,
    others: [
      ['the submission is filtered (1)', { _h: 'x' }, { status: 400, body: { error: 'Invalid submission' } }],
      ['a required field is empty', { role_description: '' }, { status: 400, body: { error: 'Missing required field: role_description' } }],
    ],
  },
]

const withoutToken = (form: Row) => Object.fromEntries(Object.entries(form).filter(([key]) => key !== 'cf-turnstile-response'))
const failingCheckCases: [string, () => void, (form: Row) => Row][] = [
  ['no token is sent', () => {}, withoutToken],
  ['the token is empty', () => {}, (form) => ({ ...form, 'cf-turnstile-response': '' })],
  ['Cloudflare does not confirm the token', () => (check.answer = 'rejected'), (form) => form],
  ['Cloudflare sends an unreadable reply', () => (check.answer = 'unreadable'), (form) => form],
  ['Cloudflare cannot be reached', () => (check.answer = 'down'), (form) => form],
]
const refused: Answer = { status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } }

describe.each(formCases)('$name: the person check decides first', ({ path, route, form, others }) => {
  it('saves and sends as today when the person check passes', async () => {
    const result = await read(await route(post(path, form)))
    expect(result).toEqual(ok)
    expect(writes().length).toBeGreaterThan(0)
    expect(mail.sent.length).toBeGreaterThan(0)
    expect(check.requests).toEqual([{ secret: 'test-secret-ab', response: TOKEN, remoteip: VISITOR_IP }])
  })

  it('uses the second site secret when the request is marked for the second site', async () => {
    await route(post(path, form, { 'x-et-platform': 'ethiotax' }))
    expect(check.requests.map((r) => r.secret)).toEqual(['test-secret-et'])
  })

  it.each(others)('keeps its existing answer when %s and the person check passes', async (_name, extra, answer) => {
    expect(await read(await route(post(path, { ...form, ...extra })))).toEqual(answer)
    expect(check.requests).toHaveLength(1)
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  const variants: [string, Row][] = [['all fields are as normal', {}], ...others.map(([name, extra]): [string, Row] => [name, extra])]
  describe.each(failingCheckCases)('when %s', (_check, arrange, shape) => {
    it.each(variants)('gets the refresh message, and nothing is saved or sent, when %s', async (_name, extra) => {
      arrange()
      const result = await read(await route(post(path, shape({ ...form, ...extra }))))
      expect(result).toEqual(refused)
      expect(writes()).toEqual([])
      expect(mail.sent).toEqual([])
      expect(check.requests.length).toBeLessThanOrEqual(1)
    })
  })

  it('gets the refresh message when Cloudflare gives no answer within 5 seconds', async () => {
    startTimeLimitClock()
    check.answer = 'silent'
    let settled = false
    const pending = route(post(path, { ...form, _h: 'x' })).then((r) => {
      settled = true
      return r
    })
    await untilCheckRequested()
    await vi.advanceTimersByTimeAsync(4999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await read(await pending)).toEqual(refused)
    expect(check.requests).toHaveLength(1)
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Newsletter sign-up: its own answers, with the shared check and time limit
// ---------------------------------------------------------------------------

const SUBSCRIBE_FAILED = {
  error: "We couldn't verify your request. If you're using an ad blocker or privacy extension, please disable it for this page and try again.",
  code: 'turnstile_failed',
}
const SUBSCRIBE_UNREACHABLE = {
  error: "We couldn't verify your request right now. Please try again in a moment.",
  code: 'turnstile_unreachable',
}
const signupForm = { email: 'ada@example.com', ...turnstile }

describe('newsletter sign-up and the person check', () => {
  const subscribeCases: [string, () => void, (form: Row) => Row, Answer][] = [
    ['no token is sent', () => {}, withoutToken, { status: 400, body: SUBSCRIBE_FAILED }],
    ['the token is empty', () => {}, (form) => ({ ...form, 'cf-turnstile-response': '' }), { status: 400, body: SUBSCRIBE_FAILED }],
    ['Cloudflare does not confirm the token', () => (check.answer = 'rejected'), (form) => form, { status: 400, body: SUBSCRIBE_FAILED }],
    ['Cloudflare sends an unreadable reply', () => (check.answer = 'unreadable'), (form) => form, { status: 503, body: SUBSCRIBE_UNREACHABLE }],
    ['Cloudflare cannot be reached', () => (check.answer = 'down'), (form) => form, { status: 503, body: SUBSCRIBE_UNREACHABLE }],
    ['the site secret is not set', () => vi.stubEnv('TURNSTILE_SECRET_KEY_AB', ''), (form) => form, { status: 503, body: SUBSCRIBE_UNREACHABLE }],
  ]

  it.each(subscribeCases)('keeps its own answer when %s, whatever else was sent', async (_name, arrange, shape, answer) => {
    arrange()
    for (const extra of [{}, { _h: 'x' }, { email: 'ada@mailinator.com' }]) {
      expect(await read(await subscribe(post('/api/subscribe', shape({ ...signupForm, ...extra }))))).toEqual(answer)
    }
    expect(check.requests.length).toBeLessThanOrEqual(3)
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('keeps its existing answer for filtered sign-ups that pass the person check', async () => {
    for (const extra of [{ _h: 'x' }]) {
      expect(await read(await subscribe(post('/api/subscribe', { ...signupForm, ...extra })))).toEqual(ok)
    }
    expect(check.requests).toHaveLength(1)
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('answers that Cloudflare could not be reached after 5 seconds without an answer', async () => {
    startTimeLimitClock()
    check.answer = 'silent'
    let settled = false
    const pending = subscribe(post('/api/subscribe', signupForm)).then((r) => {
      settled = true
      return r
    })
    await untilCheckRequested()
    await vi.advanceTimersByTimeAsync(4999)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await read(await pending)).toEqual({ status: 503, body: SUBSCRIBE_UNREACHABLE })
    expect(check.requests).toEqual([{ secret: 'test-secret-ab', response: TOKEN, remoteip: VISITOR_IP }])
    expect(writes()).toEqual([])
  })

  it('uses the second site secret when the request is marked for the second site', async () => {
    check.answer = 'rejected'
    await subscribe(post('/api/subscribe', signupForm, { 'x-et-platform': 'ethiotax' }))
    expect(check.requests.map((r) => r.secret)).toEqual(['test-secret-et'])
  })
})

describe('visitor text appears as plain text in emails', () => {
  it('contact emails', async () => {
    const result = await read(
      await contact(
        post('/api/contact', {
          ...contactForm,
          name: SPECIAL,
          email: "o'neil@example.com",
          subject: `${SPECIAL}\r\nBcc: someone@example.com`,
          message: `Hello there, ${SPECIAL}\nsecond line`,
        }),
      ),
    )
    expect(result.status).toBe(200)
    expectPlainTextShown(htmlOf(0))
    expectPlainTextShown(htmlOf(1))
    expect(htmlOf(0)).toContain('href="mailto:o&#39;neil@example.com"')
    expect(htmlOf(0)).toContain(`Hello there, ${SPECIAL_SHOWN}<br>second line`)
    expect(htmlOf(1)).toContain(`Dear ${SPECIAL_SHOWN},`)
    expect(mail.sent[0].subject).toBe(`New Contact Submission — ${SPECIAL}  Bcc: someone@example.com`)
    expect(mail.sent[0].replyTo).toBe("o'neil@example.com")
  })

  it('contact emails keep plain text exactly as typed', async () => {
    await contact(post('/api/contact', contactForm))
    expect(htmlOf(0)).toContain('<span style="color:#0C1A3D;font-size:14px;">Ada Lovelace</span>')
    expect(htmlOf(0)).toContain('<a href="mailto:ada@example.com" style="color:#0C1A3D;font-size:14px;">ada@example.com</a>')
    expect(htmlOf(0)).toContain('<span style="color:#0C1A3D;font-size:14px;">Accounts</span>')
    expect(htmlOf(1)).toContain('I would like some help with my annual accounts.</p>')
    expect(mail.sent[0].subject).toBe('New Contact Submission — Accounts')
  })

  it('network application emails', async () => {
    await firmsApplication(
      post('/api/firms-application', {
        ...firmsForm,
        practice_name: `${SPECIAL}\nLtd`,
        contact_name: SPECIAL,
        phone: SPECIAL,
        practice_type: SPECIAL,
        location: SPECIAL,
        years_of_experience: SPECIAL,
        languages: SPECIAL,
        specialisms: SPECIAL,
        website: `https://example.com/?a=1&b="2"`,
        about: `[FIRM] ${SPECIAL}`,
      }),
    )
    // A1-2: the first e-mail is the confirmation link (it names the first word of the name only);
    // the team's notice and the acknowledgement follow the click.
    expect(mail.sent).toHaveLength(1)
    expect(htmlOf(0)).not.toContain(RAW_MARKUP)
    const saved = db.tables.firms_applications[0]
    saved.id = 'a1'
    expect(String(saved.confirm_token)).toMatch(/^[0-9a-f]{64}$/)
    const landed = await confirmApplication(pressConfirm(SITE + '/api/network-application/confirm?token=' + saved.confirm_token))
    expect(landed.headers.get('location')).toBe('https://accountingbody.com/firms-freelancers/join?confirmed=true')
    expect(mail.sent).toHaveLength(3)
    const team = htmlOf(1)
    expectPlainTextShown(team)
    expectPlainTextShown(htmlOf(2))
    expect(team.split(SPECIAL_SHOWN).length - 1).toBeGreaterThanOrEqual(9)
    expect(team).toContain('<a href="https://example.com/?a=1&amp;b=&quot;2&quot;"')
    expect(mail.sent[1].subject).toBe(`New Network Application — Firm: ${SPECIAL} Ltd`)
    expect(mail.sent[2].subject).toBe('We have received your application — Accounting Body')
  })

  it('help request emails', async () => {
    await helpRequest(
      post('/api/help-request', {
        ...helpForm,
        name: SPECIAL,
        phone: SPECIAL,
        service_type: `${SPECIAL}\r\n`,
        message: `Please help ${SPECIAL}`,
      }),
    )
    expectPlainTextShown(htmlOf(0))
    expectPlainTextShown(htmlOf(1))
    expect(htmlOf(1)).toContain(`<strong style="color:#0C1A3D;">${SPECIAL_SHOWN}</strong>`)
    expect(mail.sent[0].subject).toBe(`New Introduction Request — ${SPECIAL}`)
    expect(mail.sent[1].subject).toBe(`We have received your request — ${SPECIAL}`)
  })

  it('newsletter team notification', async () => {
    // PRIV-1: a link confirms an existing pending row; it never creates one.
    // PRIV-2b: the link carries a random token; the row holds its hash.
    const { token, hash } = createConfirmationToken()
    db.tables.email_subscribers = [
      {
        id: '0f8fad5b-d9cb-469f-a165-70867728950e',
        email: `<b>o'neil@example.com\n`,
        platform: 'ab',
        status: 'pending',
        confirmation_token: hash,
        last_confirmation_sent_at: new Date().toISOString(),
      },
    ]
    await confirmSubscription(get('/api/confirm-subscription?token=' + token))
    expect(htmlOf(0)).toContain('&lt;b&gt;o&#39;neil@example.com')
    expect(htmlOf(0)).not.toContain('<b>o')
    expect(mail.sent[0].subject).toBe("New subscriber - <b>o'neil@example.com")
  })

  it('job-seeker verification email', async () => {
    await jobSeekerApply(
      post('/api/recruitment/job-seeker-apply', {
        full_name: `<b>O'Neil</b> Smith`,
        email: 'ada@example.com',
        location_city: 'London',
        professional_role: 'Accountant',
        qualification: 'ACCA',
        years_experience: '5',
        employment_status: 'Employed',
        biography: 'Experienced accountant.',
        terms_agreed: true,
        data_consent: true,
        ...turnstile,
      }),
    )
    expect(htmlOf(0)).toContain('Thank you for registering, &lt;b&gt;O&#39;Neil&lt;/b&gt;')
    expect(htmlOf(0)).not.toContain(RAW_MARKUP)
    expect(htmlOf(0)).toMatch(/verify-email\?token=[0-9a-z]+"/)
  })

  it('hiring brief confirmation email', async () => {
    await employerBrief(
      post('/api/recruitment/employer-brief', {
        company_name: SPECIAL,
        contact_name: `<b>O'Neil</b> Smith`,
        contact_email: 'ada@example.com',
        role_title: SPECIAL,
        contract_type: SPECIAL,
        location: SPECIAL,
        salary_budget: SPECIAL,
        start_date: SPECIAL,
        role_description: SPECIAL,
        must_haves: SPECIAL,
        ...turnstile,
      }),
    )
    const html = htmlOf(0)
    expect(html.split(SPECIAL_SHOWN).length - 1).toBe(8)
    expect(html).toContain('Dear &lt;b&gt;O&#39;Neil&lt;/b&gt;')
    expect(html).not.toContain(RAW_MARKUP)
    expect(html).toMatch(/confirm-brief\?token=[0-9a-f-]{36}&action=confirm"/)
  })

  it('job-seeker verified emails', async () => {
    db.tables.job_seeker_registrations = [
      {
        id: 'r1',
        verification_token: 'vt1',
        status: 'pending_verification',
        platform: `ab<i>`,
        full_name: `<b>O'Neil</b> Smith`,
        email: SPECIAL,
        phone: SPECIAL,
        location_city: SPECIAL,
        location_country: SPECIAL,
        linkedin_url: `https://example.com/in/a"b`,
        professional_role: `${SPECIAL}\n`,
        qualification: SPECIAL,
        years_experience: SPECIAL,
        employment_status: SPECIAL,
        salary_expectation: SPECIAL,
        role_types: [SPECIAL],
        jurisdictions: SPECIAL,
        languages: [SPECIAL, 'English'],
        biography: SPECIAL,
        created_at: '2026-05-01T00:00:00Z',
      },
    ]
    await verifyEmail(get('/api/recruitment/verify-email?token=vt1'))
    expect(htmlOf(0)).toContain('Thank you, &lt;b&gt;O&#39;Neil&lt;/b&gt;')
    const team = htmlOf(1)
    expect(team.split(SPECIAL_SHOWN).length - 1).toBeGreaterThanOrEqual(12)
    expect(team).toContain('href="https://example.com/in/a&quot;b"')
    expect(team).toContain('AB&lt;I&gt;')
    expect(team).not.toContain(RAW_MARKUP)
    expect(team).not.toContain('<I>')
    expect(mail.sent[1].subject).toBe(`[AB<I>] New candidate verified — <b>O'Neil</b> Smith — ${SPECIAL}`)
  })

  it('WB-3c: a Freelancing Pathways registration gets its own first e-mail and link', async () => {
    await jobSeekerApply(
      post('/api/recruitment/job-seeker-apply', {
        full_name: `<b>O'Neil</b> Smith`, email: 'ada@example.com', location_city: 'London', professional_role: 'Accountant', qualification: 'ACCA',
        years_experience: '5', employment_status: 'Employed full-time', biography: 'Experienced accountant.', terms_agreed: true, data_consent: true,
        pathway: 'freelancing-pathways', ...turnstile,
      }),
    )
    expect(mail.sent).toHaveLength(1)
    expect(htmlOf(0)).toContain('Thank you for registering your interest in freelancing, &lt;b&gt;O&#39;Neil&lt;/b&gt;.')
    expect(htmlOf(0)).toContain('Freelancing Pathways</p>')
    expect(htmlOf(0)).not.toMatch(/Candidate|finance recruitment|working days|suitable role/)
    expect(htmlOf(0)).toMatch(/verify-email\?token=[0-9a-z]+&from=freelancing-pathways"/)
    expect(db.tables.job_seeker_registrations.map((r) => r.pathway)).toEqual(['freelancing-pathways'])
  })

  it('WB-3c: any other pathway value is stored as a job seeker\'s', async () => {
    await jobSeekerApply(
      post('/api/recruitment/job-seeker-apply', {
        full_name: 'Ada Smith', email: 'ada@example.com', location_city: 'London', professional_role: 'Accountant', qualification: 'ACCA',
        years_experience: '5', employment_status: 'Employed', biography: 'Experienced accountant.', terms_agreed: true, data_consent: true,
        pathway: SPECIAL, ...turnstile,
      }),
    )
    expect(db.tables.job_seeker_registrations.map((r) => r.pathway)).toEqual(['direct'])
    expect(htmlOf(0)).toContain('Candidate Registration</p>')
    expect(htmlOf(0)).toMatch(/verify-email\?token=[0-9a-z]+"/)
  })

  it('WB-3c: the link of a Freelancing Pathways registration sends its own two e-mails and opens its own page', async () => {
    db.tables.job_seeker_registrations = [
      { id: 'r1', verification_token: 'vt1', status: 'pending_verification', platform: 'et', pathway: 'freelancing-pathways', full_name: `<b>O'Neil</b> Smith`, email: 'ada@example.com',
        phone: null, location_city: SPECIAL, location_country: null, linkedin_url: null, professional_role: 'Accountant', qualification: 'ACCA', years_experience: '5',
        employment_status: 'Employed full-time', biography: SPECIAL, created_at: '2026-05-01T00:00:00Z' },
    ]
    const response = await verifyEmail(get('/api/recruitment/verify-email?token=vt1&from=freelancing-pathways'))
    expect(response.headers.get('location')).toBe('https://ethiotax.com/freelancing-pathways?verified=true#register')
    expect(mail.sent).toHaveLength(2)
    expect(htmlOf(0)).toContain('Your registration of interest is complete. We read every registration and may contact you.')
    expect(htmlOf(0)).not.toMatch(/Candidate|recruitment|working days|suitable role|for review/)
    expect(mail.sent[1].subject).toBe(`[ET] New Freelancing Pathways registration — <b>O'Neil</b> Smith — Accountant`)
    expect(htmlOf(1)).toContain('New Freelancing Pathways registration, email confirmed.')
    expect(htmlOf(1)).not.toContain('Salary Expectation')
    expect(htmlOf(1)).not.toContain(RAW_MARKUP)
    expect(db.tables.job_seeker_registrations[0].status).toBe('pending_review')
    // A1-1: a second click finds the registration and says so; a link that is not known is still invalid
    expect((await verifyEmail(get('/api/recruitment/verify-email?token=vt1&from=freelancing-pathways'))).headers.get('location')).toMatch(/\/freelancing-pathways\?verified=already#register$/)
    expect(mail.sent).toHaveLength(2)
    expect((await verifyEmail(get('/api/recruitment/verify-email?token=nope'))).headers.get('location')).toMatch(/\/jobs\/find-work\?verified=invalid$/)
  })

  it('hiring brief confirmed emails', async () => {
    db.tables.employer_briefs = [
      {
        id: 'b1',
        confirmation_token: 'ct1',
        status: 'pending_confirmation',
        platform: 'ab<i>',
        company_name: SPECIAL,
        contact_name: `<b>O'Neil</b> Smith`,
        contact_email: SPECIAL,
        contact_phone: SPECIAL,
        role_title: `${SPECIAL}\r\n`,
        contract_type: SPECIAL,
        location: SPECIAL,
        salary_budget: SPECIAL,
        start_date: SPECIAL,
        role_description: SPECIAL,
      },
    ]
    await confirmBrief(get('/api/recruitment/confirm-brief?token=ct1&action=confirm'))
    expect(htmlOf(0)).toContain('Dear &lt;b&gt;O&#39;Neil&lt;/b&gt;')
    expect(htmlOf(0).split(SPECIAL_SHOWN).length - 1).toBe(2)
    expect(htmlOf(0)).toMatch(/[A-Z]{2}-E-\d{4}-[0-9A-F]{8}/)
    const team = htmlOf(1)
    expect(team.split(SPECIAL_SHOWN).length - 1).toBeGreaterThanOrEqual(9)
    expect(team).toContain('AB&lt;I&gt;')
    expect(team).not.toContain(RAW_MARKUP)
    expect(mail.sent[1].subject).toBe(`[AB<I>] Employer confirmed brief - ${SPECIAL} at ${SPECIAL}`)
  })

  it('profile update notifications', async () => {
    db.keepRowsOnUpdate = true
    db.tables.job_seeker_registrations = [
      { id: 'r1', update_token: 'ut1', status: 'active', platform: 'ab\n', full_name: SPECIAL, email: 'a@example.com', reference_number: 'AB-C-2026-0000ABCD', biography: 'old' },
    ]
    db.tables.employer_briefs = [
      { id: 'b1', update_token: 'ut2', status: 'pending', platform: 'ab', company_name: SPECIAL, reference_number: 'AB-E-2026-0000ABCD', must_haves: 'old' },
    ]
    await updateCandidate(post('/api/recruitment/update-candidate', { token: 'ut1', biography: 'new', ...turnstile }))
    await updateEmployer(post('/api/recruitment/update-employer', { token: 'ut2', must_haves: 'new', ...turnstile }))
    expect(mail.sent).toHaveLength(2)
    for (const index of [0, 1]) {
      expect(htmlOf(index)).toContain(`<strong>${SPECIAL_SHOWN}</strong>`)
      expect(htmlOf(index)).not.toContain(RAW_MARKUP)
    }
    expect(mail.sent[0].subject).toBe('[AB] Candidate profile updated - AB-C-2026-0000ABCD')
    expect(mail.sent[1].subject).toBe('[AB] Employer brief updated - AB-E-2026-0000ABCD')
  })
})

// GH2: the two screens reached from a link in our e-mails showed the person check, but their routes never asked for it.
describe('a change made through a link of our e-mails: the person check decides first', () => {
  const cases = [
    ['job_seeker_registrations', () => updateCandidate, '/api/recruitment/update-candidate', { id: 'r1', update_token: 'ut', status: 'active', platform: 'ab', email: 'a@example.com', full_name: 'Ada', reference_number: 'AB-C-1', biography: 'old' }, { biography: 'new' }],
    ['employer_briefs', () => updateEmployer, '/api/recruitment/update-employer', { id: 'b1', update_token: 'ut', status: 'pending', platform: 'ab', company_name: 'Ada', reference_number: 'AB-E-1', must_haves: 'old' }, { must_haves: 'new' }],
  ] as const
  it.each(cases)('%s: nothing is saved or sent without it', async (table, route, path, row, change) => {
    db.tables[table] = [{ ...row }]
    expect(await read(await route()(post(path, { token: 'ut', ...change })))).toEqual({ status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } })
    check.answer = 'rejected'
    expect(await read(await route()(post(path, { token: 'ut', ...change, ...turnstile })))).toEqual({ status: 400, body: { error: HUMAN_CHECK_FAILED_TEXT } })
    expect(writes()).toEqual([]); expect(mail.sent).toEqual([])
  })
  it.each(cases)('%s: each site asks with its own secret', async (table, route, path, row, change) => {
    db.tables[table] = [{ ...row }]
    await route()(post(path, { token: 'ut', ...change, ...turnstile }, { 'x-et-platform': 'ethiotax' }))
    expect(check.requests.map((r) => r.secret)).toEqual(['test-secret-et'])
    expect(writes().length).toBe(1)
  })
  it.each(cases)('%s: one odd field is refused, a body or a token that is none too; nothing is saved', async (table, route, path, row, change) => {
    db.tables[table] = [{ ...row }]
    const send = async (body: Row) => read(await route()(post(path, { token: 'ut', ...body, ...turnstile })))
    for (const field of Object.keys(change)) expect((await send({ [field]: 'x '.repeat(20_000) })).status).toBe(400)
    for (const token of [7, ['ut'], { a: 1 }, true]) expect(await send({ ...change, token })).toEqual({ status: 400, body: { error: 'Missing token' } })
    for (const body of ['', '{', 'null', '[]']) {
      expect(await read(await route()(new NextRequest(SITE + path, { method: 'POST', body, headers: { 'content-type': 'application/json' } })))).toEqual({ status: 400, body: { error: 'Invalid request body' } })
    }
    expect(writes()).toEqual([]); expect(mail.sent).toEqual([])
    expect((await send(change)).status).toBe(200)
  })
})

// FM1: a form's own page sends words of a sensible length; anything can be sent to its address by hand. Whatever ONE
// field holds, the answer is a plain one (never a fault of ours), and nothing odd is stored or written to.
describe('FM1: one odd field in a form', () => {
  const LONG = 'x '.repeat(20_000)
  const long20 = 'Prepare the monthly management accounts.'
  const forms: [string, (req: NextRequest) => Promise<Response>, Record<string, unknown>][] = [
    ['/api/contact', contact, contactForm],
    ['/api/help-request', helpRequest, { ...helpForm, phone: '0123' }],
    ['/api/subscribe', subscribe, signupForm],
    ['/api/recruitment/employer-brief', employerBrief, { company_name: 'Example Ltd', contact_name: 'Ada Lovelace', contact_email: 'ada@example.com', contact_phone: '1', role_title: 'Accountant', contract_type: 'permanent', location: 'London', salary_budget: '1', start_date: '1', jurisdiction: 'uk', role_description: long20, must_haves: 'x', nice_to_haves: 'x', ...turnstile }],
    ['/api/recruitment/job-seeker-apply', jobSeekerApply, { full_name: 'Ada Lovelace', email: 'ada@example.com', phone: '1', location_city: 'London', location_country: 'UK', linkedin_url: 'linkedin.com/in/ada', professional_role: 'Accountant', qualification: 'ACCA', years_experience: '5', employment_status: 'employed', salary_expectation: '1', role_types: 'Permanent', jurisdictions: 'UK', languages: 'English', biography: long20, terms_agreed: true, data_consent: true, ...turnstile }],
  ]
  const stored = () => JSON.stringify(db.tables)
  const cases = forms.flatMap(([path, call, form]) => Object.keys(form).filter((f) => f !== 'cf-turnstile-response').map((field) => [path, field, call, form] as const))

  it.each(cases)('%s %s', async (path, field, call, form) => {
    const long = LONG
    for (const odd of [7, true, null, { a: 1 }, ['a', 1, null], long, 'a\u0000b']) {
      db.tables = {}; db.requests.length = 0; mail.sent.length = 0
      const result = await read(await call(post(path, { ...form, [field]: odd })))
      const name = `${field}: ${JSON.stringify(odd)?.slice(0, 30)}`
      expect([200, 400], name).toContain(result.status)
      if (odd === long) { expect(result.status, name).toBe(400); expect(writes(), name).toEqual([]); expect(mail.sent, name).toEqual([]) }
      expect(stored(), name).not.toContain('\\u0000')
      expect(stored(), name).not.toContain(`"${field}":{"a"`)
      expect(stored(), name).not.toContain(`"${field}":["a",1`)
      expect(stored(), name).not.toContain(`"${field}":7`)
    }
  })

  it.each(forms)('%s: an address that is none, and a body that is none', async (path, call, form) => {
    const field = 'contact_email' in form ? 'contact_email' : 'email'
    for (const odd of ['x@', 'ada@example', 'ada', 'ada lovelace@example.com', '<b>@example.com']) {
      expect((await read(await call(post(path, { ...form, [field]: odd })))).status, odd).toBe(400)
    }
    for (const body of ['', '{', 'null', '[]', '"x"']) {
      const result = await read(await call(new NextRequest(SITE + path, { method: 'POST', body, headers: { 'content-type': 'application/json' } })))
      expect(result, body).toEqual({ status: 400, body: { error: 'Invalid request body' } })
    }
    expect(writes()).toEqual([])
    expect(mail.sent).toEqual([])
  })

  it('the network application: a body that is none', async () => {
    for (const body of ['', '{', 'null', '[]']) {
      expect(await read(await firmsApplication(new NextRequest(SITE + '/api/firms-application', { method: 'POST', body, headers: { 'content-type': 'application/json' } })))).toEqual({ status: 400, body: { error: 'Invalid request body' } })
    }
    expect(writes()).toEqual([])
  })

  // FX1: the first version of the check took these three for lists, the page sends one text each, and the answers were lost
  // without a word. The body is built as the page builds it, and those three lines of the page's source are held here.
  it('the choices of a registration are stored as the page sends them: one text each', async () => {
    const [, , , , [path, call, form]] = forms
    const page = readFileSync(join(process.cwd(), 'app/jobs/find-work/FindWorkClient.tsx'), 'utf8')
    for (const [field, list] of [['role_types', 'roleTypes'], ['jurisdictions', 'jurisdictions'], ['languages', 'languages']]) expect(page).toContain(`      ${field}: ${list}.join(', '),\n`)
    const chosen = { role_types: ['Permanent', 'Contract / Freelance'].join(', '), jurisdictions: ['United Kingdom', 'Ethiopia'].join(', '), languages: ['English'].join(', ') }
    expect((await read(await call(post(path, { ...form, ...chosen })))).status).toBe(200)
    expect(db.tables.job_seeker_registrations[0]).toMatchObject(chosen)
    db.tables = {}
    expect((await read(await call(post(path, { ...form, role_types: '', jurisdictions: '', languages: '' })))).status).toBe(200)
    expect(db.tables.job_seeker_registrations[0]).toMatchObject({ role_types: null, jurisdictions: null, languages: null })
  })

  it('the choices of the candidate\'s own edit page, a list each, are stored in the same form', async () => {
    const page = readFileSync(join(process.cwd(), 'app/jobs/find-work/manage/FindWorkManageClient.tsx'), 'utf8')
    expect(page).toContain('JSON.stringify({ ...form, role_types: roleTypes, jurisdictions, languages, token,')
    for (const field of ['role_types', 'jurisdictions', 'languages']) expect(page).toContain(`(choicesOf(data.${field}))`)
    db.tables.job_seeker_registrations = [{ id: 'r1', update_token: 'ut', status: 'active', platform: 'ab', email: 'a@example.com', full_name: 'Ada', reference_number: 'AB-C-1', role_types: 'Permanent', languages: 'English' }]
    expect((await read(await updateCandidate(post('/api/recruitment/update-candidate', { token: 'ut', role_types: ['Permanent', 'Remote only'], jurisdictions: [], languages: ['English'], 'cf-turnstile-response': TOKEN })))).status).toBe(200)
    expect(db.tables.job_seeker_registrations[0]).toMatchObject({ role_types: 'Permanent, Remote only', jurisdictions: null, languages: 'English' })
  })

  it('a link is a web address, and never a script', async () => {
    const [, , , , [path, call, form]] = forms
    expect((await read(await call(post(path, { ...form, linkedin_url: 'javascript:alert(1)' })))).status).toBe(400)
    expect(writes()).toEqual([])
    expect((await read(await call(post(path, form)))).status).toBe(200)
    expect(stored()).toContain('"linkedin_url":"https://linkedin.com/in/ada"')
  })

  it('the site of a hiring brief is the one it was sent through, not the one it names', async () => {
    const [, , , [path, call, form]] = forms
    await call(post(path, { ...form, platform: 'et' }))
    expect(stored()).toContain('"platform":"ab"')
    db.tables = {}; db.requests.length = 0
    await call(post(path, { ...form, platform: 'ab' }, { 'x-et-platform': 'ethiotax' }))
    expect(stored()).toContain('"platform":"et"')
  })
})
