import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'
import {
  APPLICATION_KIND_LABEL, PAYROLL_NO_EMAIL_NOTE, applicationKind, isWebAddress, kindGetsDecisionEmail,
} from './network-application'
import { NETWORK_TEAM_ADDRESS, networkDecisionMail, networkReceivedMail } from './network-emails'
import { candidateReplySubject } from './freelancing-pathway'
import { networkInviteLine } from './network-invite'
import { studentApplicationText } from './student-contributor'

// A1-1 (D945, D946): every person who applies through the members' forms is
// told what is true for THEM. The kind of an application is read from the text
// it already carries; a student contributor, a contributor and a payroll
// specialist have e-mails of their own; a decision e-mail can be answered.
// Routes run for real: only the network is fake, and e-mails are recorded.

type Mail = { from: string; to: string; subject: string; html: string; replyTo?: string }
const mail = vi.hoisted(() => ({ sent: [] as Mail[] }))
vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: Mail) => {
        mail.sent.push({ ...message })
        return { data: { id: 'email' }, error: null, headers: {} }
      },
    }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))

import { POST as firmsApplication } from '@/app/api/firms-application/route'

// The folder comes from the app's own default, so its name is not repeated here.
vi.stubEnv('ADMIN_PATH', undefined)
const folder = getAdminPath()
vi.unstubAllEnvs()
const load = (suffix: string) => import(/* @vite-ignore */ join(process.cwd(), 'app', 'api', `${folder}${suffix}`, 'route.ts'))
const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), 'utf8')

const SITE = 'https://accountingbody.com'
const DB_URL = 'https://example.supabase.co'
const AB = { name: 'Accounting Body', domain: 'accountingbody.com', color: '#0C1A3D' }
const MARKUP = `<b>O'Neil</b>`
const MARKUP_SHOWN = '&lt;b&gt;O&#39;Neil&lt;/b&gt;'

type Row = Record<string, unknown>
const db = { rows: [] as Row[], inserted: [] as Row[] }
let logs: string[] = []
let session = ''

const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  if (url.origin === 'https://challenges.cloudflare.com') return json({ success: true, 'error-codes': [] })
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  if ((init?.method ?? 'GET').toUpperCase() === 'POST') {
    const body = JSON.parse(String(init?.body))
    db.inserted.push(...(Array.isArray(body) ? body : [body]))
    return new Response(null, { status: 201 })
  }
  // A1-2: a row is looked up by its id (the admin) or by its link token (the confirmation route).
  const key = url.searchParams.has('confirm_token') ? 'confirm_token' : 'id'
  const wanted = (url.searchParams.get(key) ?? '').replace('eq.', '')
  const found = db.rows.filter(r => r[key] === wanted)
  if ((init?.method ?? 'GET').toUpperCase() === 'PATCH') {
    for (const r of found) Object.assign(r, JSON.parse(String(init?.body)))
    return json(found.map(r => ({ id: r.id })))
  }
  if (found.length === 1) return json(found[0])
  return json({ message: 'no single row', code: 'PGRST116', details: null, hint: null }, 406)
}

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('ADMIN_PATH', TEST_ADMIN_PATH)
  vi.stubEnv('ADMIN_SECRET', TEST_ADMIN_SECRET)
  vi.stubEnv('ADMIN_SESSION_SECRET', TEST_SESSION_SECRET)
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.stubEnv('RESEND_API_KEY', 'test-key')
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret-et')
  vi.stubEnv('TURNSTILE_SECRET_KEY_AB', 'test-secret-ab')
  logs = []
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '))
    })
  }
  mail.sent.length = 0
  db.rows = []
  db.inserted = []
  session = await signTestSession()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const PROMISES = /guarantee|working days|professional network|introduc|income|we will find|placement/i

// ---- The kind, read from the text the forms already send
describe('A1-1 the kind of an application', () => {
  const invite = (label: string) => networkInviteLine({ label, country: 'Kenya' })

  it('reads what the forms really send', () => {
    const student = studentApplicationText({
      university: 'U', course: 'C', year: 'First year', topics: ['Tax'], about: 'Hello', country: 'Kenya',
    })
    expect(applicationKind(student)).toBe('student')
    expect(applicationKind(`[FIRM] ${invite('Experts and contributors')}Qualifications: ACCA. Hi`)).toBe('contributor')
    expect(applicationKind(`[INDEPENDENT] ${invite('Experts and contributors')}Qualifications: . Hi`)).toBe('contributor')
    expect(applicationKind(`[INDEPENDENT] ${invite('Payroll specialists')}Qualifications: . Hi`)).toBe('payroll')
    expect(applicationKind(`[FIRM] ${invite('Local payroll team')}Qualifications: . Hi`)).toBe('payroll')
    expect(applicationKind(`[FIRM] ${invite('Accountants and advisers')}Qualifications: ACCA. Hi`)).toBe('firm')
    expect(applicationKind(`[INDEPENDENT] ${invite('Accountants and advisers')}Qualifications: . Hi`)).toBe('independent')
    expect(applicationKind('[FIRM] Qualifications: ACCA. A small practice.')).toBe('firm')
    expect(applicationKind('[INDEPENDENT] Qualifications: AAT. Bookkeeper.')).toBe('independent')
  })

  it('reads the same from the text the list keeps (location and specialisms first)', () => {
    const kept = `Location: Nairobi\nSpecialisms: Payroll\n[FIRM] ${invite('Payroll specialists')}Qualifications: . Hi`
    expect(applicationKind(kept)).toBe('payroll')
    expect(applicationKind('Location: Leeds\n[STUDENT] Joining: Student contributors.')).toBe('student')
  })

  it('takes the choice only from its place after the tag, and text without a tag as before', () => {
    expect(applicationKind('[FIRM] Qualifications: ACCA. We like Joining: Payroll specialists (Kenya).')).toBe('firm')
    expect(applicationKind('[FIRM] Joining: Something else (Kenya). Qualifications: .')).toBe('firm')
    expect(applicationKind('I am an accountant. [STUDENT]')).toBe('independent')
    for (const none of ['', null, undefined]) expect(applicationKind(none)).toBe('independent')
  })

  it('names each kind for the admin, and only a payroll registration gets no decision e-mail', () => {
    expect(APPLICATION_KIND_LABEL).toStrictEqual({
      firm: 'Firm',
      independent: 'Independent professional',
      student: 'Student contributor',
      contributor: 'Contributor',
      payroll: 'Payroll specialist',
    })
    const kinds = Object.keys(APPLICATION_KIND_LABEL) as (keyof typeof APPLICATION_KIND_LABEL)[]
    expect(kinds.filter(k => !kindGetsDecisionEmail(k))).toStrictEqual(['payroll'])
    expect(PAYROLL_NO_EMAIL_NOTE).toBe('Status saved. No e-mail is sent for a payroll registration.')
  })

  it('makes a link only of an ordinary web address', () => {
    for (const ok of ['https://example.com', 'http://example.com/a?b=1', ' HTTPS://Example.com ']) {
      expect(isWebAddress(ok)).toBe(true)
    }
    for (const no of ['javascript:alert(1)', 'data:text/html,x', 'example.com', 'mailto:a@b.co', 'https://a b', '', null, undefined]) {
      expect(isWebAddress(no)).toBe(false)
    }
  })
})

// ---- The words of each e-mail
describe('A1-1 the e-mails of a student contributor, a contributor and a payroll specialist', () => {
  it('a student contributor and a contributor: received', () => {
    for (const [kind, as] of [['student', 'as a student contributor'], ['contributor', 'as a contributor']] as const) {
      const m = networkReceivedMail(kind, AB, 'a@example.com', MARKUP)!
      expect([m.from, m.to, m.subject, m.replyTo]).toStrictEqual([
        'Accounting Body <info@accountingbody.com>', 'a@example.com',
        'We have received your application — Accounting Body', undefined,
      ])
      expect(text(m.html)).toBe([
        'Accounting Body', 'Application received.', `Dear ${MARKUP_SHOWN},`,
        `Thank you for applying to the Contributor Network ${as}. We have received your application.`,
        'We read every application and will reply by email.',
        'If you have any questions in the meantime, simply reply to this email.',
        'About the Contributor Network &rarr;', 'Accounting Body &middot; Contributor Network',
      ].join(' '))
      expect(m.html).toContain('<a href="https://accountingbody.com/contributors"')
      expect(text(m.html)).not.toMatch(PROMISES)
    }
  })

  it('a payroll specialist: registration received', () => {
    const m = networkReceivedMail('payroll', AB, 'a@example.com', MARKUP)!
    expect([m.from, m.to, m.subject]).toStrictEqual([
      'Accounting Body <info@accountingbody.com>', 'a@example.com',
      'We have received your registration — Accounting Body',
    ])
    expect(text(m.html)).toBe([
      'Accounting Body', 'Registration received.', `Dear ${MARKUP_SHOWN},`,
      'Thank you for registering your interest in working with us on payroll',
      'and Employer of Record (EOR) in your country. We have received your details.',
      'We read every registration and may contact you.',
      'If you have any questions, simply reply to this email.',
      'About Global Payroll &rarr;', 'Accounting Body &middot; Global Payroll',
    ].join(' '))
    expect(m.html).toContain('<a href="https://accountingbody.com/global-payroll"')
    expect(text(m.html)).not.toMatch(PROMISES)
  })

  it('accepted and not accepted: the Contributor Network page\'s own sentences, answerable', () => {
    for (const kind of ['student', 'contributor'] as const) {
      const yes = networkDecisionMail(kind, 'approved', AB, 'a@example.com', MARKUP)!
      expect([yes.from, yes.to, yes.subject, yes.replyTo]).toStrictEqual([
        'Accounting Body <noreply@accountingbody.com>', 'a@example.com',
        'Your application has been accepted — Accounting Body', NETWORK_TEAM_ADDRESS,
      ])
      expect(text(yes.html)).toBe([
        'Accounting Body', 'Application accepted.', `Dear ${MARKUP_SHOWN},`,
        'We are pleased to tell you that your application to the Contributor Network has been accepted.',
        'Welcome to the Contributor Network.',
        'We will send you short tasks for your country by email, with clear instructions.',
        'We check every contribution before it is published, and credit the people whose work we use.',
        'If you have any questions, reply to this email.',
        'The Accounting Body Team', 'Accounting Body &middot; Contributor Network &middot; accountingbody.com',
      ].join(' '))
      const no = networkDecisionMail(kind, 'rejected', AB, 'a@example.com', MARKUP)!
      expect([no.from, no.subject, no.replyTo]).toStrictEqual([
        'Accounting Body <noreply@accountingbody.com>', 'Update on your application — Accounting Body', NETWORK_TEAM_ADDRESS,
      ])
      expect(text(no.html)).toBe([
        'Accounting Body', 'Application update.', `Dear ${MARKUP_SHOWN},`,
        'Thank you for applying to the Contributor Network.',
        'We have read your application and are not able to take it forward at this time.',
        'You are welcome to apply again in the future.', 'Thank you for your interest in Accounting Body.',
        'The Accounting Body Team', 'Accounting Body &middot; Contributor Network &middot; accountingbody.com',
      ].join(' '))
      for (const m of [yes, no]) expect(text(m.html)).not.toMatch(PROMISES)
    }
  })

  it('makes nothing for a firm or an independent professional, and no decision e-mail for payroll', () => {
    for (const kind of ['firm', 'independent'] as const) {
      expect(networkReceivedMail(kind, AB, 'a@example.com', 'Ada')).toBeNull()
      expect(networkDecisionMail(kind, 'approved', AB, 'a@example.com', 'Ada')).toBeNull()
    }
    expect(networkDecisionMail('payroll', 'approved', AB, 'a@example.com', 'Ada')).toBeNull()
    expect(networkDecisionMail('payroll', 'rejected', AB, 'a@example.com', 'Ada')).toBeNull()
  })

  it('the words agree with the pages they come from', () => {
    const page = read('lib', 'student-contributor.ts')
    expect(page).toContain("text: 'We read every application and reply by email.'")
    expect(page).toContain("text: 'We send you short tasks for your country, with clear instructions.'")
    expect(page).toContain("text: 'We check every contribution before it is published, and credit the people whose work we use.'")
    expect(read('lib', 'network-invite.ts')).toContain('work with us on payroll and Employer of Record (EOR) in your country.')
  })
})

// ---- The public route
const form = {
  contact_name: 'Ada Lovelace', email: 'ada@example.com', practice_type: 'Accountant', location: 'Nairobi',
  'cf-turnstile-response': 'token',
}
const apply = (about: string, extra: Row = {}, headers: Record<string, string> = {}) =>
  firmsApplication(new NextRequest(`${SITE}/api/firms-application`, {
    method: 'POST',
    body: JSON.stringify({ ...form, about, ...extra }),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers },
  }))

// A1-2: the application is answered with the confirmation link; the notice and the acknowledgement follow the click.
async function applyAndConfirm(about: string, extra: Row = {}, headers: Record<string, string> = {}) {
  const res = await apply(about, extra, headers)
  if (res.status !== 200) return res
  db.rows = [{ id: 'n1', ...db.inserted[db.inserted.length - 1] }]
  const { POST } = await import('@/app/api/network-application/confirm/route')
  const { pressConfirm } = await import('@/lib/test-helpers/confirm-press')
  return POST(pressConfirm(`${SITE}/api/network-application/confirm?token=${db.rows[0].confirm_token}`))
}

describe('A1-1 the application route', () => {
  const CASES: [string, string, string, string, string][] = [
    ['[STUDENT] Joining: Student contributors (Kenya). Course: C.', 'Student contributor',
      'We have received your application — Accounting Body', 'as a student contributor', 'Contributor Network'],
    ['[FIRM] Joining: Experts and contributors (Kenya). Qualifications: . Hi', 'Contributor (professional)',
      'We have received your application — Accounting Body', 'as a contributor', 'Contributor Network'],
    ['[INDEPENDENT] Joining: Payroll specialists (Kenya). Qualifications: . Hi', 'Payroll specialist',
      'We have received your registration — Accounting Body', 'registering your interest in working with us on payroll', 'Global Payroll'],
  ]
  it.each(CASES)('%s', async (about, label, subject, words, area) => {
    expect((await applyAndConfirm(about)).status).toBe(303)
    expect(db.inserted).toHaveLength(1)
    expect(mail.sent).toHaveLength(3)
    expect([mail.sent[0].to, mail.sent[0].subject]).toStrictEqual(['ada@example.com', 'Confirm your email address — Accounting Body'])
    expect(mail.sent[1].subject).toBe(`New Network Application — ${label}: Ada Lovelace`)
    expect(mail.sent[1].html).toContain(`font-weight:600;">${label}</span>`)
    expect([mail.sent[2].to, mail.sent[2].subject]).toStrictEqual(['ada@example.com', subject])
    const t = text(mail.sent[2].html)
    expect(t).toContain(words)
    expect(t).toContain(`Accounting Body &middot; ${area}`)
    expect(t).not.toMatch(/professional network|5 working days|Professional Services Network/)
  })

  it('a firm and an independent professional keep the words the owner approved (D913, D806)', async () => {
    for (const [about, label] of [
      ['[FIRM] Qualifications: ACCA. A practice.', 'Firm'],
      ['[INDEPENDENT] Qualifications: AAT. A bookkeeper.', 'Independent professional'],
    ]) {
      mail.sent.length = 0
      await applyAndConfirm(about)
      expect(mail.sent[1].subject).toBe(`New Network Application — ${label}: Ada Lovelace`)
      const t = text(mail.sent[2].html)
      expect(t).toContain('Thank you for applying to join the Accounting Body professional network.')
      expect(t).toContain('We aim to review all applications within 5 working days.')
      expect(t).toContain('Accounting Body &middot; Professional Services Network')
    }
  })

  it('on EthioTax every kind keeps the acknowledgement it has today', async () => {
    await applyAndConfirm('[STUDENT] Joining: Student contributors (Kenya).', {}, { 'x-et-platform': 'ethiotax' })
    expect(mail.sent[0].subject).toBe('Confirm your email address — EthioTax')
    expect(mail.sent[1].subject).toBe('New Network Application — Student contributor: Ada Lovelace')
    expect(text(mail.sent[2].html)).toContain('Thank you for applying to join the EthioTax professional network.')
  })

  it('shows a typed website as a link only when it is a web address, and logs codes only', async () => {
    await applyAndConfirm('[FIRM] Hi', { website: 'https://example.com/?a=1&b=2' })
    expect(mail.sent[1].html).toContain('<a href="https://example.com/?a=1&amp;b=2" style="color:#0C1A3D;font-size:14px;">')
    mail.sent.length = 0
    db.inserted = []
    // A1-2: an address that is not a web address is refused at the door; nothing is saved or sent.
    const refused = await apply('[FIRM] Hi', { website: 'javascript:alert(1)' })
    expect(refused.status).toBe(400)
    expect(await refused.json()).toStrictEqual({ error: 'Please enter a web address like example.com or https://example.com.' })
    expect([db.inserted, mail.sent]).toStrictEqual([[], []])
    const route = read('app', 'api', 'network-application', 'confirm', 'route.ts')
    expect(route).toContain("console.error('Notification email error:', errorCode(emailErr))")
    expect(route).toContain("console.error('Acknowledgment email error:', errorCode(emailErr))")
    for (const file of [route, read('app', 'api', 'firms-application', 'route.ts')]) {
      expect(file).not.toMatch(/console\.error\([^)]*, (emailErr|error|err)\)/)
    }
  })
})

// ---- The admin's decision e-mail
const adminPost = (path: string, body: unknown) =>
  new NextRequest(`${SITE}/api/${TEST_ADMIN_PATH}${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', cookie: `${ADMIN_SESSION_COOKIE}=${session}` },
  })
const row = (message: string, extra: Row = {}): Row => ({
  id: 'a1', contact_name: MARKUP, contact_email: 'ada@example.com', firm_name: 'Ada & Co', platform: 'ab',
  message: `Location: Nairobi\n${message}`, ...extra,
})
async function decide(status: string) {
  // PA1: only the decision that stands on the record is told.
  // A new decision empties the day of the e-mail, as the route of the states does (lib/pa1-records.test.ts).
  for (const r of db.rows) Object.assign(r, { status, decision_emailed_at: null })
  const { POST } = await load('/notify-firm')
  const res: Response = await POST(adminPost('/notify-firm', { id: 'a1', status }))
  return { status: res.status, body: await res.json() }
}

describe('A1-1 the decision e-mail', () => {
  it('a payroll specialist: the status is saved elsewhere and NO e-mail goes out', async () => {
    db.rows = [row('[INDEPENDENT] Joining: Payroll specialists (Kenya). Qualifications: . Hi')]
    for (const status of ['approved', 'rejected']) {
      expect(await decide(status)).toStrictEqual({ status: 200, body: { success: true, emailed: false, reason: 'payroll' } })
    }
    expect(mail.sent).toStrictEqual([])
  })

  it('a student contributor and a contributor: the Contributor Network\'s words', async () => {
    for (const message of ['[STUDENT] Joining: Student contributors (Kenya).', '[FIRM] Joining: Experts and contributors (Kenya). Qualifications: .']) {
      db.rows = [row(message)]
      mail.sent.length = 0
      expect(await decide('approved')).toStrictEqual({ status: 200, body: { success: true, emailedAt: expect.any(String) } })
      expect(await decide('rejected')).toStrictEqual({ status: 200, body: { success: true, emailedAt: expect.any(String) } })
      expect(mail.sent.map(m => m.subject)).toStrictEqual([
        'Your application has been accepted — Accounting Body', 'Update on your application — Accounting Body',
      ])
      for (const m of mail.sent) {
        expect(m.replyTo).toBe(NETWORK_TEAM_ADDRESS)
        expect(m.html).toContain(`Dear ${MARKUP_SHOWN},`)
        expect(text(m.html)).not.toMatch(/professional network|Professional Services Network|Welcome to the network/)
      }
    }
  })

  it('a firm and an independent professional: two sentences changed, the name as plain text, replies arrive', async () => {
    for (const message of ['[FIRM] Qualifications: ACCA. Hi', '[INDEPENDENT] Qualifications: AAT. Hi', 'no tag at all']) {
      db.rows = [row(message)]
      mail.sent.length = 0
      await decide('approved')
      await decide('rejected')
      const [yes, no] = mail.sent
      expect(yes.subject).toBe('Your application has been approved — Accounting Body')
      // A1-2 (D953): the approval names the Membership Terms, which are now on the site.
      expect(text(yes.html)).toContain('Your membership is free and starts when you confirm the points in our Membership Terms; we will write to you about that.')
      expect(yes.html).toContain('href="https://accountingbody.com/firms-freelancers/membership-terms"')
      expect(yes.html).toContain('href="https://accountingbody.com/firms-freelancers/introduction-terms"')
      expect(text(yes.html)).toContain('We look forward to having you in the network. The Accounting Body Team')
      expect(text(yes.html)).not.toContain('working with you')
      expect(text(no.html)).toContain('This decision is not a reflection of your professional standing. You are welcome to reapply')
      expect(text(no.html)).not.toMatch(/needs and capacity/)
      for (const m of mail.sent) {
        expect(m.replyTo).toBe(NETWORK_TEAM_ADDRESS)
        expect(m.html).toContain(`Dear ${MARKUP_SHOWN},`)
        expect(m.html).not.toContain('<b>O')
        expect(text(m.html)).toContain('Professional Services Network')
      }
    }
  })

  it('on EthioTax a firm keeps the professional network\'s e-mail, now answerable; a payroll registration gets none (A1-3)', async () => {
    db.rows = [row('[INDEPENDENT] Joining: Payroll specialists (Kenya). Qualifications: .', { platform: 'et' })]
    expect(await decide('approved')).toStrictEqual({ status: 200, body: { success: true, emailed: false, reason: 'payroll' } })
    expect(mail.sent).toStrictEqual([])
    db.rows = [row('[FIRM] Hi', { platform: 'et' })]
    expect(await decide('approved')).toStrictEqual({ status: 200, body: { success: true, emailedAt: expect.any(String) } })
    expect(mail.sent).toHaveLength(1)
    expect(mail.sent[0].subject).toBe('Your application has been approved — EthioTax')
    expect(mail.sent[0].replyTo).toBe(NETWORK_TEAM_ADDRESS)
  })

  it('still refuses a visitor who is not signed in, and sends nothing for other statuses', async () => {
    db.rows = [row('[FIRM] Hi')]
    const { POST } = await load('/notify-firm')
    const out: Response = await POST(new NextRequest(`${SITE}/api/${TEST_ADMIN_PATH}/notify-firm`, {
      method: 'POST', body: JSON.stringify({ id: 'a1', status: 'approved' }), headers: { 'content-type': 'application/json' },
    }))
    expect(out.status).toBe(401)
    expect(await decide('under_review')).toStrictEqual({ status: 200, body: { success: true, skipped: true } })
    expect(mail.sent).toStrictEqual([])
  })
})

// ---- The admin's reply e-mail
describe('A1-1 the reply e-mail', () => {
  // PA1: who is written to, the name and the site come from the record; the page gives its number, the subject and the text.
  async function reply({ to, name = null, platform, ...words }: Row) {
    db.rows = [{ id: 'r1', status: 'open', email: to, name, platform }]
    const body = { table: 'help_requests', id: 'r1', key: 'key-of-this-reply', ...words }
    const { POST } = await load('/reply')
    const res: Response = await POST(adminPost('/reply', body))
    return res.status
  }

  it('shows the name, the subject and the message as plain text and keeps line breaks', async () => {
    expect(await reply({ to: 'a@example.com', name: MARKUP, subject: `Re: ${MARKUP}`, message: `Line one\n${MARKUP}`, platform: 'ab' })).toBe(200)
    const m = mail.sent[0]
    expect(m.subject).toBe(`Re: ${MARKUP}`)
    expect(m.html).toContain(`line-height:1.3;">Re: ${MARKUP_SHOWN}</h1>`)
    expect(m.html).toContain(`Dear ${MARKUP_SHOWN},</p>`)
    expect(m.html).toContain(`white-space:pre-line;">Line one\n${MARKUP_SHOWN}</div>`)
    expect(m.html).not.toContain('<b>O')
    expect(m.replyTo).toBe('info@accountingbody.com')
    // A1-2 (D953): a reply goes to anyone who wrote to us, so its foot names the site, not the network.
    expect(m.html).toContain('Accounting Body · accountingbody.com')
    expect(m.html).not.toContain('Professional Services Network')
  })

  it('EthioTax: the foot names the site and no longer calls it a consulting platform (D884)', async () => {
    await reply({ to: 'a@example.com', subject: 'Re: x', message: 'Hello', platform: 'et' })
    const t = text(mail.sent[0].html)
    expect(t).toContain('Dear there,')
    expect(t).toContain('EthioTax · ethiotax.com. We are not affiliated with any government tax authority.')
    expect(t).not.toMatch(/consult|independent accounting/i)
  })

  it('logs a code, not the whole problem', () => {
    const route = read('app', 'api', folder, 'reply', 'route.ts')
    expect(route).toContain("console.error('Reply error:', errorCode(error))")
    expect(route).not.toContain("console.error('Reply error:', error)")
  })
})

// ---- The pages and the admin screens
describe('A1-1 the pages', () => {
  const joinPage = read('app', 'firms-freelancers', 'join', 'page.tsx')
  // The seven fields that must be filled (A1-2: the city has a box of its own); the two recruitment questions are not among them.
  const JOIN_REQUIRED = 7

  it('the join form: its words', () => {
    expect(joinPage).toContain('I am applying as</h2>')
    expect(joinPage).not.toContain('I am applying as a<')
    expect(joinPage).toContain('tax adviser')
    expect(joinPage).not.toMatch(/tax advisor|Tax Advisor/)
    for (const file of [['app', 'freelancing-pathways', 'FreelancingPathwaysClient.tsx'], ['app', 'jobs', 'find-work', 'FindWorkClient.tsx']]) {
      expect(read(...file)).toContain("'Tax Adviser'")
      expect(read(...file)).not.toContain('Tax Advisor')
    }
    expect(read('app', 'firms-freelancers', 'page.tsx')).toContain('Open to graduates, job seekers and employed professionals')
  })

  it('the two recruitment questions are optional and the form says so, a firm in the singular', () => {
    expect(joinPage).toContain("'This question is for our recruitment service: your answer tells us whether to contact you about hiring. It is optional.'")
    expect(joinPage).toContain("'These questions are for our recruitment service: your answers tell us whether to contact you about jobs or hiring. Both are optional.'")
    expect(joinPage).not.toContain('Both are required')
    expect(joinPage).not.toMatch(/errors\.(open_to_employment|currently_hiring) = true/)
    expect(joinPage).not.toContain('opportunities? <span aria-hidden="true">*</span>')
    expect(joinPage).not.toContain("currently hiring?'} <span aria-hidden=\"true\">*</span>")
    expect(joinPage.split('aria-required="true"').length).toBe(JOIN_REQUIRED + 1)
  })

  it('a form that cannot be sent shows the reason the site gives', () => {
    expect(joinPage).toContain("{errorText || 'Something went wrong. Please try again.'}")
  })
})

describe('A1-1 the admin screens', () => {
  const card = read('components', folder, 'AdminActions.tsx')

  it('each application shows its kind, and a payroll registration says no e-mail went', () => {
    // A1-2: the kind comes from its own column when the application has one, else from the text.
    expect(card).toContain('const kindLabel = applicationLabelOf(item)')
    expect(card).toContain('data-kind-badge')
    expect(card).toContain('{kindLabel}')
    expect(card).toContain('if (notifyRes.ok && sent?.emailed === false) {')
    expect(card).toContain("if (notifyRes.ok && sent?.emailed === false) {\n              setToast({ msg: sent.reason === 'unconfirmed' ? UNCONFIRMED_NO_EMAIL_NOTE : PAYROLL_NO_EMAIL_NOTE, ok: true })")
  })

  it('the qualifications of an application from a country page are read, and its choice stays in the text', () => {
    const msg = 'Location: Nairobi\n[FIRM] Joining: Experts and contributors (Kenya). Qualifications: ACCA, CPA. We write.'
    const found = msg.match(/\[(FIRM|INDEPENDENT)\]\s*(?:Joining: [^.]*\.\s*)?Qualifications:\s*([^.]+)/)
    expect(found?.[2]).toBe('ACCA, CPA')
    expect(card).toContain(String.raw`msg.match(/\[(FIRM|INDEPENDENT)\]\s*(?:Joining: [^.]*\.\s*)?Qualifications:\s*([^.]+)/)`)
    const about = msg.replace(/Location: [^\n]+\n?/g, '')
      .replace(/\[(FIRM|INDEPENDENT)\]\s*(Joining: [^.]*\.\s*)?Qualifications:[^.]*\.?/g, '$2').trim()
    // (a browser shows the two spaces left behind as one)
    expect(about.replace(/ +/g, ' ')).toBe('Joining: Experts and contributors (Kenya). We write.')
    expect(card).toContain(String.raw`.replace(/\[(FIRM|INDEPENDENT)\]\s*(Joining: [^.]*\.\s*)?Qualifications:[^.]*\.?/g, '$2')`)
  })

  it('a typed website is a link only when it is a web address', () => {
    expect(card).toContain('{isWebAddress(item.website)')
    expect(card.split('href={item.website}')).toHaveLength(2)
  })

  it('the reply to a registration is named for the form it came from', () => {
    expect(candidateReplySubject('freelancing-pathways', 'Ada Lovelace')).toBe('Re: Your Freelancing Pathways registration — Ada Lovelace')
    for (const other of ['direct', null, undefined, '']) {
      expect(candidateReplySubject(other, 'Ada Lovelace')).toBe('Re: Candidate Registration — Ada Lovelace')
    }
    expect(read('app', folder, 'candidates', 'page.tsx')).toContain('subject={candidateReplySubject(c.pathway, c.full_name)}')
  })
})

describe('A1-1 the confirmation link', () => {
  it('keeps the link token, so a second click finds the registration (the run is in public-form-safety)', () => {
    const route = read('app', 'api', 'recruitment', 'verify-email', 'route.ts')
    expect(route).toContain('.update({ status: "pending_review", verified_at: new Date().toISOString() })')
    expect(route).not.toContain('verification_token: null')
  })

  it('the Freelancing Pathways e-mails use the page\'s word', () => {
    const mails = read('lib', 'freelancing-emails.ts')
    expect(mails).not.toMatch(/[Vv]erif(y|ied) (my|your)|been verified/)
    expect(mails.split(/[Cc]onfirm (my|your) email address/).length - 1).toBe(8)
  })
})
