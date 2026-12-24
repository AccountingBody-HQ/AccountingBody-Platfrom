import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'
import {
  MEMBER_KINDS, MEMBER_KIND_LABEL, applicationKindOf, applicationLabelOf, storedMemberKind, webAddress,
} from './network-application'
import {
  CONFIRM_WORDS, UNCONFIRMED_DAYS, confirmLandingPath, confirmLinkFor, confirmLinkState, doorOf, isNotYetConfirmed,
} from './network-confirm'
import { FORM_VERSION, REQUIRED_MISSING_TEXT, TOO_LONG_TEXT, WEB_ADDRESS_TEXT, readApplication } from './network-form'
import { memberReceivedMail, networkConfirmMail } from './network-emails'
import { noticeRows, networkTeamNotice } from './network-notice'
import { INTRODUCTION_TERMS, MEMBERSHIP_TERMS, NETWORK_TERMS, termsAddress, termsParts, termsText } from './network-terms'
import { CONTRIBUTOR_PURPOSE, contributorApplicationText, contributorKindFrom } from './contributor-form'
import {
  EARLIER_KIND, applicationReplySubject, countryChoices, kindChoices, notConfirmedCount, waitingLine, waitingSummary,
} from './network-admin'
import NetworkTermsPage from '@/components/NetworkTermsPage'

;(globalThis as { React?: typeof React }).React = React

// A1-2 (D951, D953): two doors — the contributor form and the member form; every application is confirmed by
// e-mail before anyone is told; the two terms a member accepts are on the site word for word; the admin sees
// the details and what still waits. Routes run for real: only the network is fake, and e-mails are recorded.

type Mail = { from: string; to: string; subject: string; html: string; replyTo?: string }
const mail = vi.hoisted(() => ({ sent: [] as Mail[], fail: false }))
vi.mock('resend', () => ({
  Resend: class {
    emails = {
      send: async (message: Mail) => {
        mail.sent.push({ ...message })
        return mail.fail
          ? { data: null, error: { name: 'application_error', message: 'x' }, headers: {} }
          : { data: { id: 'email' }, error: null, headers: {} }
      },
    }
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))

import { POST as firmsApplication } from '@/app/api/firms-application/route'
import { GET as confirmApplication } from '@/app/api/network-application/confirm/route'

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
const db = { rows: [] as Row[], writes: [] as string[] }
let logs: string[] = []
let session = ''

const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  if (url.origin === 'https://challenges.cloudflare.com') return json({ success: true, 'error-codes': [] })
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  const method = (init?.method ?? 'GET').toUpperCase()
  if (method !== 'GET') db.writes.push(method)
  if (method === 'POST') {
    const body = JSON.parse(String(init?.body))
    for (const row of Array.isArray(body) ? body : [body]) db.rows.push({ id: `n${db.rows.length + 1}`, confirmed_at: null, ...row })
    return new Response(null, { status: 201 })
  }
  const key = url.searchParams.has('confirm_token') ? 'confirm_token' : 'id'
  const wanted = (url.searchParams.get(key) ?? '').replace('eq.', '')
  const open = url.searchParams.get('confirmed_at') === 'is.null'
  const found = db.rows.filter(r => r[key] === wanted && (!open || !r.confirmed_at))
  if (method === 'PATCH') {
    for (const r of found) Object.assign(r, JSON.parse(String(init?.body)))
    return new Response(null, { status: 204 })
  }
  if (method === 'DELETE') {
    db.rows = db.rows.filter(r => !found.includes(r))
    return new Response(null, { status: 204, headers: { 'content-range': `*/${found.length}` } })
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
  mail.fail = false
  db.rows = []
  db.writes = []
  session = await signTestSession()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const sha16 = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16)

// ---- The two terms, word for word
describe('A1-2 the terms a member accepts', () => {
  it('each document is the company\'s own, to the letter (the fingerprint of its whole text)', () => {
    expect([MEMBERSHIP_TERMS.title, MEMBERSHIP_TERMS.version, MEMBERSHIP_TERMS.date])
      .toStrictEqual(['Accounting Body Network — Membership Terms', '1.0', '22 December 2026'])
    expect([INTRODUCTION_TERMS.title, INTRODUCTION_TERMS.version, INTRODUCTION_TERMS.date])
      .toStrictEqual(['Accounting Body Network — Introduction and Commission Terms', '1.1', '22 December 2026'])
    expect([sha16(termsText(MEMBERSHIP_TERMS)), termsText(MEMBERSHIP_TERMS).length, MEMBERSHIP_TERMS.sections.length])
      .toStrictEqual(['43118174bd332b57', 7066, 10])
    expect([sha16(termsText(INTRODUCTION_TERMS)), termsText(INTRODUCTION_TERMS).length, INTRODUCTION_TERMS.sections.length])
      .toStrictEqual(['5711ad4b3297fbfc', 4628, 7])
    expect(NETWORK_TERMS.map(termsAddress)).toStrictEqual(['/firms-freelancers/membership-terms', '/firms-freelancers/introduction-terms'])
  })

  it('the sentences the form and the e-mails lean on are in them', () => {
    const one = termsText(MEMBERSHIP_TERMS)
    for (const s of [
      '2.2 Membership is free. There is no joining fee and no subscription.',
      'We do not promise you any Introduction, work or income.',
      '1.4 You accept these terms when you confirm your membership.',
      'We do not show your contact details on any public page without your agreement.',
      '(c) you hold professional indemnity insurance that is appropriate to the services you offer',
    ]) expect(one).toContain(s)
    expect(termsText(INTRODUCTION_TERMS)).toContain('the commission is **10% of your fees**')
  })

  it('a page shows every heading and every paragraph, bold where the document is bold, and nothing else in its text', () => {
    for (const doc of NETWORK_TERMS) {
      const html = renderToStaticMarkup(<NetworkTermsPage doc={doc} />)
      expect(html).toContain(`>${doc.title}</h1>`)
      expect(html).toContain(`Version ${doc.version} · ${doc.date}`)
      for (const s of doc.sections) expect(html).toContain(`>${s.heading}</h2>`)
      const paragraphs = [...doc.intro, ...doc.sections.flatMap(s => s.paragraphs)]
      expect(html.split('<p class="text-slate-600 leading-relaxed text-sm">').length - 1).toBe(paragraphs.length)
      const shown = text(html.replace(/<\/?strong[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&'))
      for (const p of paragraphs) expect(shown).toContain(p.split('**').join('').replace(/\s+/g, ' '))
      expect(html.split('<strong').length - 1).toBe(paragraphs.reduce((n, p) => n + termsParts(p).filter(x => x.bold).length, 0))
    }
    expect(termsParts('a **b** c')).toStrictEqual([{ text: 'a ', bold: false }, { text: 'b', bold: true }, { text: ' c', bold: false }])
  })

  it('the pages take their address like the join form beside them, and are listed', () => {
    for (const d of NETWORK_TERMS) {
      const page = read('app', 'firms-freelancers', d.slug, 'page.tsx')
      expect(page).toContain('...(await canonicalMetadata(termsAddress(')
      expect(page).toContain('<NetworkTermsPage doc={')
    }
    expect(read('components', 'layout', 'Footer.tsx')).toContain("{ label: 'Membership Terms',  href: '/firms-freelancers/membership-terms' },")
  })
})

// ---- What the forms store
const base = { contact_name: 'Ada Lovelace', email: 'ada@example.com', practice_type: 'Accountant', about: '[FIRM] Hi' }
const modern = { ...base, form_version: FORM_VERSION, member_kind: 'firm', country: 'Kenya', city: 'Nairobi' }

describe('A1-2 what an application must hold', () => {
  it('the kinds, their labels and their doors', () => {
    expect(MEMBER_KINDS).toStrictEqual(['firm', 'independent', 'payroll', 'student', 'professional', 'freelancer'])
    expect(MEMBER_KINDS.map(k => [MEMBER_KIND_LABEL[k], doorOf(k), applicationKindOf({ member_kind: k })])).toStrictEqual([
      ['Firm', 'member', 'firm'], ['Independent professional', 'member', 'independent'], ['Payroll specialist', 'member', 'payroll'],
      ['Student contributor', 'contributor', 'student'], ['Contributor (professional)', 'contributor', 'contributor'],
      ['Contributor (freelancer)', 'contributor', 'contributor'],
    ])
    for (const none of ['expert', '', null, undefined, 7]) expect(storedMemberKind(none)).toBeNull()
    // an application from before A1-2 has no column: its kind is read from its text, as before
    expect(applicationKindOf({ member_kind: null, message: 'Location: X\n[STUDENT] Joining: Student contributors.' })).toBe('student')
    expect(applicationLabelOf({ message: '[INDEPENDENT] Joining: Payroll specialists (Kenya). x' })).toBe('Payroll specialist')
    expect(applicationKindOf({ message: '[CONTRIBUTOR] Contributor Network. Professional.' })).toBe('contributor')
    expect(doorOf(null)).toBe('member')
  })

  it('a form of today: the row, with the details in their own fields', () => {
    const out = readApplication({
      ...modern, member_kind: 'professional', phone: '+254 700 000000', whatsapp: ' ', adult: true, linkedin_url: 'linkedin.com/in/ada',
      website: '', qualifications: ['ACCA', ' CPA '], specialisms: ['Tax', 'Payroll'], current_work: 'Ada & Co', availability: 'A few hours a week',
      about: '[CONTRIBUTOR] Contributor Network (Kenya). Professional. I write.',
    })
    expect(out).toStrictEqual({
      ok: true,
      firstName: 'Ada',
      row: {
        firm_name: 'Ada Lovelace', contact_name: 'Ada Lovelace', contact_email: 'ada@example.com', contact_phone: '+254 700 000000',
        website: null, firm_type: 'Accountant', years_of_experience: null, languages: null,
        message: 'Location: Nairobi, Kenya\nSpecialisms: Tax, Payroll\n[CONTRIBUTOR] Contributor Network (Kenya). Professional. I write.',
        member_kind: 'professional', country: 'Kenya', city: 'Nairobi', whatsapp: null, linkedin_url: 'https://linkedin.com/in/ada',
        qualifications: ['ACCA', 'CPA'], expertise: ['Tax', 'Payroll'], current_work: 'Ada & Co', availability: 'A few hours a week',
        purpose_version: 'a12',
      },
    })
  })

  it('what must be filled in, by door', () => {
    for (const missing of ['contact_name', 'email', 'practice_type', 'about', 'country', 'city']) {
      expect(readApplication({ ...modern, [missing]: ' ' })).toStrictEqual({ ok: false, error: REQUIRED_MISSING_TEXT })
    }
    const contributor = { ...modern, member_kind: 'student', phone: '+254 7', adult: true }
    expect(readApplication(contributor).ok).toBe(true)
    expect(readApplication({ ...contributor, phone: '' })).toStrictEqual({ ok: false, error: REQUIRED_MISSING_TEXT })
    expect(readApplication({ ...contributor, adult: 'true' })).toStrictEqual({ ok: false, error: REQUIRED_MISSING_TEXT })
    // the member form asks for neither a mobile number nor the 18-or-over tick
    expect(readApplication(modern).ok).toBe(true)
  })

  it('a page that was open before the release still posts the older shape, and is accepted as it was', () => {
    const older = readApplication({ ...base, location: 'London', specialisms: 'Tax, VAT', about: '[INDEPENDENT] Joining: Payroll specialists (Kenya). Hi' })
    expect(older.ok && [older.row.member_kind, older.row.country, older.row.city, older.row.purpose_version, older.row.expertise, older.row.message])
      .toStrictEqual(['payroll', 'London', null, null, ['Tax', 'VAT'], 'Location: London\nSpecialisms: Tax, VAT\n[INDEPENDENT] Joining: Payroll specialists (Kenya). Hi'])
    expect(readApplication({ ...base })).toStrictEqual({ ok: false, error: REQUIRED_MISSING_TEXT })
    // a kind is taken from the posted field only on a form of today
    const forged = readApplication({ ...base, location: 'X', member_kind: 'payroll' })
    expect(forged.ok && forged.row.member_kind).toBe('firm')
  })

  it('web addresses: with or without https, never another scheme', () => {
    expect(webAddress('linkedin.com/in/ada')).toBe('https://linkedin.com/in/ada')
    expect(webAddress(' HTTP://Example.com/a ')).toBe('HTTP://Example.com/a')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'not a site', 'localhost', 'https://', '', null, 5]) {
      expect(webAddress(bad)).toBeNull()
    }
    expect(readApplication({ ...modern, website: 'javascript:alert(1)' })).toStrictEqual({ ok: false, error: WEB_ADDRESS_TEXT })
    expect(readApplication({ ...modern, linkedin_url: 'not a site' })).toStrictEqual({ ok: false, error: WEB_ADDRESS_TEXT })
  })

  it('the limits of the database check are applied first', () => {
    const long = (n: number) => 'a'.repeat(n)
    const tooLong: Row[] = [
      { country: long(81) }, { city: long(81) }, { whatsapp: long(41) }, { current_work: long(301) }, { availability: long(41) },
      { linkedin_url: 'https://example.com/' + long(300) }, { specialisms: Array.from({ length: 21 }, (_, i) => `s${i}`) },
      { qualifications: [long(700), long(501)] }, { about: long(6001) },
    ]
    for (const extra of tooLong) expect(readApplication({ ...modern, ...extra })).toStrictEqual({ ok: false, error: TOO_LONG_TEXT })
    for (const extra of [{ country: long(80) }, { city: long(80) }, { whatsapp: long(40) }, { specialisms: Array.from({ length: 20 }, (_, i) => `s${i}`) }]) {
      expect(readApplication({ ...modern, ...extra }).ok).toBe(true)
    }
  })

  it('the contributor form: its kinds, its text for the admin, its purpose line', () => {
    expect(['?kind=student', '?kind=professional', '?kind=freelancer', '?kind=firm', ''].map(contributorKindFrom))
      .toStrictEqual(['student', 'professional', 'freelancer', null, null])
    const a = { university: 'U', course: 'C', year: '', work: ' Ada & Co ', qualifications: ['ACCA'], topics: ['Tax'], time: 'More', about: ' I write. ', country: 'Kenya' }
    expect(contributorApplicationText({ ...a, kind: 'freelancer' }))
      .toBe('[CONTRIBUTOR] Contributor Network (Kenya). Freelancer. Employer or business: Ada & Co. Qualifications: ACCA. Topics: Tax. Time: More. Confirmed 18 or over. I write.')
    expect(contributorApplicationText({ ...a, kind: 'professional', work: '', qualifications: [], topics: [], time: '', country: null }))
      .toBe('[CONTRIBUTOR] Contributor Network. Professional. Confirmed 18 or over. I write.')
    expect(contributorApplicationText({ ...a, kind: 'student' }))
      .toBe('[STUDENT] Joining: Student contributors (Kenya). University or college: U. Course: C. Topics: Tax. Confirmed 18 or over. I write.')
    expect(CONTRIBUTOR_PURPOSE).toBe('We use these details to review your application and to contact you about contributing. Your contact details are never shown on a public page. You can ask us to update or remove them at any time.')
  })
})

// ---- The confirmation link
describe('A1-2 the confirmation link: its rules and words', () => {
  it('the link, where it lands and what the form reads back', () => {
    expect(confirmLinkFor(SITE, 'ab c', 'member')).toBe(`${SITE}/api/network-application/confirm?token=ab%20c`)
    expect(confirmLinkFor(SITE, 't', 'contributor')).toBe(`${SITE}/api/network-application/confirm?token=t&door=contributor`)
    expect((['true', 'already', 'invalid', 'error'] as const).map(a => confirmLandingPath('student', a)))
      .toStrictEqual(['/contributors/apply?confirmed=true', '/contributors/apply?confirmed=already', '/contributors/apply?confirmed=invalid', '/contributors/apply?confirmed=error'])
    expect((['true', 'already', 'invalid', 'error'] as const).map(a => confirmLandingPath('payroll', a)))
      .toStrictEqual(['/firms-freelancers/join?confirmed=true&as=payroll', '/firms-freelancers/join?confirmed=already&as=payroll', '/firms-freelancers/join?confirmed=invalid', '/firms-freelancers/join?confirmed=error'])
    expect(confirmLandingPath('firm', 'true')).toBe('/firms-freelancers/join?confirmed=true')
    expect(confirmLandingPath(null, 'invalid')).toBe('/firms-freelancers/join?confirmed=invalid')
    expect(['?confirmed=true', '?confirmed=already&as=payroll', '?confirmed=invalid', '?confirmed=error', '', '?confirmed=yes', '?as=payroll'].map(confirmLinkState))
      .toStrictEqual([
        { state: 'confirmed', payroll: false }, { state: 'already', payroll: true }, { state: 'invalid', payroll: false },
        { state: 'linkRetry', payroll: false }, { state: 'idle', payroll: false }, { state: 'idle', payroll: false }, { state: 'idle', payroll: false },
      ])
  })

  it('an application waits only when it has a token and no confirmation time', () => {
    expect(isNotYetConfirmed({ confirm_token: 't', confirmed_at: null })).toBe(true)
    expect(isNotYetConfirmed({ confirm_token: 't', confirmed_at: '2026-12-24T00:00:00Z' })).toBe(false)
    for (const earlier of [{}, { confirm_token: null }, { confirm_token: '' }]) expect(isNotYetConfirmed(earlier)).toBe(false)
    expect(UNCONFIRMED_DAYS).toBe(30)
  })

  it('the approved words (D953)', () => {
    expect(CONFIRM_WORDS).toStrictEqual({
      sent: {
        heading: 'Check Your Email',
        application: 'Thank you. We have sent a link to your email address. Please click it to confirm your email. Your application is complete only once you do.',
        payroll: 'Thank you. We have sent a link to your email address. Please click it to confirm your email. Your registration is complete only once you do.',
      },
      confirmed: {
        heading: 'Email Confirmed',
        contributor: 'Thank you. Your application is complete. We read every application and will reply by email.',
        member: 'Thank you. Your application is complete. Our team will read it. We aim to review all applications within 5 working days, and you will hear from us once yours has been reviewed.',
        payroll: 'Thank you. Your registration of interest is complete. We read every registration and may contact you.',
      },
      already: { heading: 'Already Confirmed', text: 'Your email address has already been confirmed.' },
      invalid: { heading: 'Invalid Link', text: 'This link is not valid. Please apply again.' },
    })
  })

  it('the first e-mail, by kind, and the member\'s acknowledgement with the words it had', () => {
    const cases = [
      ['student', 'Thank you for applying to the Contributor Network', 'Your application is complete only once you do.', 'Contributor Network'],
      ['contributor', 'Thank you for applying to the Contributor Network', 'Your application is complete only once you do.', 'Contributor Network'],
      ['payroll', 'Thank you for registering your interest in working with us on payroll', 'Your registration is complete only once you do.', 'Global Payroll'],
      ['firm', 'Thank you for applying to join the Accounting Body network', 'Your application is complete only once you do.', 'Professional Services Network'],
      ['independent', 'Thank you for applying to join the Accounting Body network', 'Your application is complete only once you do.', 'Professional Services Network'],
    ] as const
    for (const [kind, thanks, done, area] of cases) {
      const m = networkConfirmMail(kind, AB, 'a@example.com', MARKUP, `${SITE}/api/network-application/confirm?token=t&door=contributor`)
      expect([m.from, m.to, m.subject, m.replyTo]).toStrictEqual([
        'Accounting Body <noreply@accountingbody.com>', 'a@example.com', 'Confirm your email address — Accounting Body', undefined,
      ])
      expect(text(m.html)).toBe([
        'Accounting Body', 'Confirm your email address.', `${thanks}, ${MARKUP_SHOWN}.`,
        `Please confirm your email address by clicking the button below. ${done}`, 'Confirm my email address &rarr;',
        'If you did not apply to Accounting Body, you can safely ignore this email.', `Accounting Body &middot; ${area}`,
      ].join(' '))
      expect(m.html).toContain(`<a href="${SITE}/api/network-application/confirm?token=t&amp;door=contributor"`)
    }
    const ack = memberReceivedMail(AB, 'a@example.com', MARKUP)
    expect([ack.from, ack.subject]).toStrictEqual(['Accounting Body <info@accountingbody.com>', 'We have received your application — Accounting Body'])
    expect(text(ack.html)).toBe([
      'Accounting Body', 'Application received.', `Dear ${MARKUP_SHOWN},`,
      'Thank you for applying to join the Accounting Body professional network. We have received your application and our team will review it carefully.',
      'We aim to review all applications within 5 working days. You will hear from us once your application has been assessed.',
      'If you have any questions in the meantime, simply reply to this email.', 'Learn more &rarr;',
      'Accounting Body &middot; Professional Services Network',
    ].join(' '))
  })
})

const post = (body: Row, headers: Record<string, string> = {}) =>
  firmsApplication(new NextRequest(`${SITE}/api/firms-application`, {
    method: 'POST',
    body: JSON.stringify({ ...body, 'cf-turnstile-response': 'token' }),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers },
  }))
const click = (query: string) => confirmApplication(new NextRequest(`${SITE}/api/network-application/confirm${query}`))
const landed = (res: Response) => res.headers.get('location')

describe('A1-2 the two routes, run offline', () => {
  it('an application is saved with a random token and answered with ONE e-mail; nobody else is told yet', async () => {
    expect((await post({ ...modern, member_kind: 'student', phone: '+254 7', adult: true })).status).toBe(200)
    expect(db.rows).toHaveLength(1)
    const saved = db.rows[0]
    expect(String(saved.confirm_token)).toMatch(/^[0-9a-f]{64}$/)
    expect([saved.member_kind, saved.platform, saved.confirmed_at, saved.purpose_version]).toStrictEqual(['student', 'ab', null, 'a12'])
    expect(mail.sent.map(m => [m.to, m.subject])).toStrictEqual([['ada@example.com', 'Confirm your email address — Accounting Body']])
    expect(mail.sent[0].html).toContain(`/api/network-application/confirm?token=${saved.confirm_token}&amp;door=contributor"`)
    expect(logs).toStrictEqual([])
  })

  it('two applications never share a token', async () => {
    await post(modern)
    await post(modern)
    expect(new Set(db.rows.map(r => r.confirm_token)).size).toBe(2)
  })

  it('the first e-mail cannot be sent: the applicant is asked to try again and nothing is kept', async () => {
    mail.fail = true
    const res = await post(modern)
    expect([res.status, await res.json()]).toStrictEqual([500, { error: 'Something went wrong on our side. Please try again in a few minutes.' }])
    expect(db.rows).toStrictEqual([])
    expect(db.writes).toStrictEqual(['POST', 'DELETE'])
    expect(logs).toStrictEqual(['email: send failed (network application confirmation) application_error'])
  })

  it('a refused form saves and sends nothing', async () => {
    for (const bad of [{ ...modern, city: '' }, { ...modern, website: 'javascript:x' }, { ...modern, country: 'a'.repeat(81) }]) {
      expect((await post(bad)).status).toBe(400)
    }
    expect((await post({ ...modern, _h: 'bot' })).status).toBe(200)
    expect([db.rows, mail.sent, db.writes]).toStrictEqual([[], [], []])
  })

  it('the click: confirmed once, the team told, the acknowledgement of the kind sent, the form\'s own page', async () => {
    const cases: [Row, string, string, string][] = [
      [{ member_kind: 'student', phone: '+1', adult: true }, '/contributors/apply?confirmed=true', 'Student contributor', 'We have received your application — Accounting Body'],
      [{ member_kind: 'freelancer', phone: '+1', adult: true }, '/contributors/apply?confirmed=true', 'Contributor (freelancer)', 'We have received your application — Accounting Body'],
      [{ member_kind: 'payroll' }, '/firms-freelancers/join?confirmed=true&as=payroll', 'Payroll specialist', 'We have received your registration — Accounting Body'],
      [{ member_kind: 'independent' }, '/firms-freelancers/join?confirmed=true', 'Independent professional', 'We have received your application — Accounting Body'],
    ]
    for (const [extra, path, label, subject] of cases) {
      db.rows = []
      mail.sent.length = 0
      await post({ ...modern, ...extra })
      const token = db.rows[0].confirm_token
      const res = await click(`?token=${token}`)
      expect([res.status, landed(res)]).toStrictEqual([307, SITE + path])
      expect(typeof db.rows[0].confirmed_at).toBe('string')
      expect(db.rows[0].confirm_token).toBe(token)
      expect(mail.sent.map(m => [m.to, m.subject])).toStrictEqual([
        ['ada@example.com', 'Confirm your email address — Accounting Body'],
        ['info@accountingbody.com', `New Network Application — ${label}: Ada Lovelace`],
        ['ada@example.com', subject],
      ])
      expect(mail.sent[1].replyTo).toBe('ada@example.com')
      // a second click: the same page says "already"; nothing is written or sent again
      const writes = db.writes.length
      const again = await click(`?token=${token}`)
      expect(landed(again)).toBe(SITE + path.replace('confirmed=true', 'confirmed=already'))
      expect([mail.sent.length, db.writes.length]).toStrictEqual([3, writes])
    }
  })

  it('a contributor is told what the Contributor Network page says; a firm keeps the five working days', async () => {
    await post({ ...modern, member_kind: 'professional', phone: '+1', adult: true })
    await click(`?token=${db.rows[0].confirm_token}`)
    expect(text(mail.sent[2].html)).toContain('Thank you for applying to the Contributor Network as a contributor.')
    expect(text(mail.sent[2].html)).not.toMatch(/professional network|working days/)
    db.rows = []
    mail.sent.length = 0
    await post(modern)
    await click(`?token=${db.rows[0].confirm_token}`)
    expect(text(mail.sent[2].html)).toContain('We aim to review all applications within 5 working days.')
  })

  it('EthioTax: its own name and site, and the professional network\'s acknowledgement for every kind', async () => {
    await post({ ...modern, member_kind: 'payroll' }, { 'x-et-platform': 'ethiotax' })
    expect(mail.sent[0].subject).toBe('Confirm your email address — EthioTax')
    expect(mail.sent[0].html).toContain('<a href="https://ethiotax.com/api/network-application/confirm?token=')
    const res = await click(`?token=${db.rows[0].confirm_token}`)
    expect(landed(res)).toBe('https://ethiotax.com/firms-freelancers/join?confirmed=true&as=payroll')
    expect(mail.sent[2].subject).toBe('We have received your application — EthioTax')
    expect(text(mail.sent[2].html)).toContain('Thank you for applying to join the EthioTax professional network.')
  })

  it('a link that is not known, or has no token, opens the form it names and changes nothing', async () => {
    expect(landed(await click('?token=nope'))).toBe(`${SITE}/firms-freelancers/join?confirmed=invalid`)
    expect(landed(await click('?token=nope&door=contributor'))).toBe(`${SITE}/contributors/apply?confirmed=invalid`)
    expect(landed(await click(''))).toBe(`${SITE}/firms-freelancers/join?confirmed=invalid`)
    expect([mail.sent, db.writes]).toStrictEqual([[], []])
  })

  it('the team\'s notice: labelled rows, visitor text as plain text, a link only for a web address', () => {
    const a = {
      firm_name: `${MARKUP} Ltd`, contact_name: MARKUP, contact_email: 'ada@example.com', contact_phone: '+1', whatsapp: '+2',
      website: 'https://example.com/?a=1&b=2', linkedin_url: 'javascript:alert(1)', firm_type: 'Accountant', member_kind: 'freelancer',
      country: 'Kenya', city: 'Nairobi', years_of_experience: '3–5 years', languages: 'English', qualifications: ['ACCA'], expertise: ['Tax'],
      current_work: 'Self-employed', availability: 'More', message: `Location: Nairobi, Kenya\n${MARKUP}`,
    }
    expect(noticeRows(a).map(r => r[0])).toStrictEqual([
      'Type', 'Name', 'Contact', 'Email', 'Phone', 'WhatsApp', 'Role / Type', 'Country', 'City', 'LinkedIn', 'Website', 'Experience',
      'Languages', 'Qualifications', 'Topics / Specialisms', 'Studies or work', 'Time', 'Application',
    ])
    expect(noticeRows({ contact_name: 'Ada', contact_email: 'a@example.com' }).map(r => r[0])).toStrictEqual(['Type', 'Contact', 'Email'])
    const m = networkTeamNotice(AB, a)
    expect(m.subject).toBe(`New Network Application — Contributor (freelancer): ${MARKUP} Ltd`)
    expect(m.html).not.toContain('<b>O')
    expect(m.html.split(MARKUP_SHOWN).length - 1).toBe(3)
    expect(m.html).toContain('<a href="https://example.com/?a=1&amp;b=2" style="color:#0C1A3D;font-size:14px;">')
    expect(m.html).not.toContain('href="javascript:')
    expect(m.html).toContain('<br>')
    expect(m.html).not.toContain(folder)
  })
})

// ---- The admin
const adminPost = (path: string, body: unknown) =>
  new NextRequest(`${SITE}/api/${TEST_ADMIN_PATH}${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', cookie: `${ADMIN_SESSION_COOKIE}=${session}` },
  })

describe('A1-2 the admin', () => {
  it('no decision e-mail goes to an address that was never confirmed', async () => {
    db.rows = [{ id: 'a1', contact_name: 'Ada', contact_email: 'ada@example.com', firm_name: 'Ada', platform: 'ab', message: '[FIRM] x', member_kind: 'firm', confirm_token: 't', confirmed_at: null }]
    const { POST } = await load('/notify-firm')
    for (const status of ['approved', 'rejected']) {
      const res: Response = await POST(adminPost('/notify-firm', { id: 'a1', status }))
      expect([res.status, await res.json()]).toStrictEqual([200, { success: true, emailed: false }])
    }
    expect(mail.sent).toStrictEqual([])
    db.rows[0].confirmed_at = '2026-12-24T10:00:00Z'
    await POST(adminPost('/notify-firm', { id: 'a1', status: 'approved' }))
    expect(mail.sent.map(m => m.subject)).toStrictEqual(['Your application has been approved — Accounting Body'])
  })

  it('the kind comes from its column: a stored contributor gets the Contributor Network\'s decision whatever the text says', async () => {
    db.rows = [{ id: 'a1', contact_name: 'Ada', contact_email: 'ada@example.com', firm_name: 'Ada', platform: 'ab', message: '[FIRM] x', member_kind: 'freelancer' }]
    const { POST } = await load('/notify-firm')
    await POST(adminPost('/notify-firm', { id: 'a1', status: 'approved' }))
    expect(mail.sent.map(m => m.subject)).toStrictEqual(['Your application has been accepted — Accounting Body'])
  })

  it('what still waits, and the filters with their counts', () => {
    const rows = [
      { status: 'pending', member_kind: 'firm', country: 'Kenya', created_at: '2026-12-10T09:00:00Z' },
      { status: 'under_review', member_kind: 'student', country: 'Kenya', created_at: '2026-12-01T09:00:00Z', confirm_token: 't', confirmed_at: '2026-12-01T10:00:00Z' },
      { status: null, created_at: '2026-11-20T09:00:00Z' },
      { status: 'pending', member_kind: 'payroll', country: 'Ethiopia', created_at: '2026-10-01T09:00:00Z', confirm_token: 't', confirmed_at: null },
      { status: 'approved', member_kind: 'firm', country: ' Ethiopia ', created_at: '2026-09-01T09:00:00Z' },
      { status: 'rejected', member_kind: 'student', created_at: '2026-08-01T09:00:00Z' },
    ]
    expect(waitingSummary(rows)).toStrictEqual({ count: 3, oldest: '2026-11-20' })
    expect(waitingLine(rows)).toBe('Waiting for a decision: 3 — the oldest since 20 Nov 2026')
    expect(waitingLine([])).toBe('Waiting for a decision: 0')
    expect(notConfirmedCount(rows)).toBe(1)
    expect(kindChoices(rows)).toStrictEqual([
      { value: 'firm', label: 'Firm', count: 2 }, { value: 'payroll', label: 'Payroll specialist', count: 1 },
      { value: 'student', label: 'Student contributor', count: 2 }, { value: EARLIER_KIND, label: 'Earlier applications', count: 1 },
    ])
    expect(kindChoices([{ status: 'pending' }])).toStrictEqual([])
    expect(countryChoices(rows)).toStrictEqual([{ value: 'Ethiopia', label: 'Ethiopia', count: 2 }, { value: 'Kenya', label: 'Kenya', count: 2 }])
    expect(countryChoices(Array.from({ length: 14 }, (_, i) => ({ country: `C${i}` })))).toHaveLength(12)
    expect(applicationReplySubject({ member_kind: 'payroll', firm_name: 'Ada' })).toBe('Re: Your registration of interest — Ada')
    expect(applicationReplySubject({ member_kind: 'firm', firm_name: 'Ada & Co' })).toBe('Re: Your application — Ada & Co')
    expect(applicationReplySubject({ firm_name: 'Ada' })).toBe('Re: Your application — Ada')
  })

  it('the list and the card use them', () => {
    const page = read('app', folder, 'jobs-firms', 'page.tsx')
    expect(page).toContain('const waitingNote = waitingLine(statRows)')
    expect(page).toContain("if (filters.kind === EARLIER_KIND) firmsQuery = firmsQuery.is('member_kind', null)")
    expect(page).toContain("else if (filters.kind) firmsQuery = firmsQuery.eq('member_kind', filters.kind)")
    expect(page).toContain("if (filters.country) firmsQuery = firmsQuery.eq('country', filters.country)")
    expect(page).toContain("{c.label} ({c.count})")
    const card = read('components', folder, 'AdminActions.tsx')
    expect(card).toContain('const unconfirmed = isNotYetConfirmed(item)')
    expect(card).toContain('data-not-confirmed')
    expect(card).toContain("filter(o => !unconfirmed || o === 'pending' || o === 'rejected')")
    expect(card).toContain('subject={applicationReplySubject(item)}')
  })
})

// ---- The two forms as pages
describe('A1-2 the two forms', () => {
  const joinPage = read('app', 'firms-freelancers', 'join', 'page.tsx')
  const form = read('components', 'ContributorApplyForm.tsx')

  it('the member form: what members confirm, the terms, the payroll words, the link answers, the older links', () => {
    for (const t of [
      '<h2 className="font-display text-xl text-navy-950">What members confirm</h2>',
      'If we accept your application, we will ask you to confirm, before your membership starts and each year:',
      "'that you hold professional indemnity insurance appropriate to your services',",
      "'whether your professional body allows you to pay a fee for introductions',",
      '<a href={termsAddress(MEMBERSHIP_TERMS)}', '<a href={termsAddress(INTRODUCTION_TERMS)}',
      "{payroll ? 'Register Your Interest' : 'Apply to Join Our Network'}</h1>",
      '<>You are registering your interest: <strong className="font-semibold">payroll and Employer of Record (EOR)</strong> in {invite.country}.</>',
      'Registering your interest brings no promise of work or income.',
      "payroll ? 'Register my interest' : 'Submit Application'",
      "{!payroll && ' We use this to choose which customer requests to offer you as introductions.'}",
      "if (interest === 'contributor' || interest === 'student') {",
      "window.location.replace(networkJoinHref(interest, params.get('country') ?? ''))",
      "member_kind: payroll ? 'payroll' : applicantType === 'firm' ? 'firm' : 'independent',",
      '(payroll ? CONFIRM_WORDS.confirmed.payroll : CONFIRM_WORDS.confirmed.member)',
      '>Country <span aria-hidden="true">*</span></label>', '>City <span aria-hidden="true">*</span></label>',
      '>LinkedIn profile</label>', 'placeholder="example.com" />',
    ]) expect(joinPage, t).toContain(t)
    for (const gone of ['Location / Country', 'LinkedIn or Website', 'type="url"', 'Are you a student?', 'Submit another application', 'Please select an option to continue.']) {
      expect(joinPage, gone).not.toContain(gone)
    }
    expect(joinPage.split('{!payroll && (').length - 1).toBe(1)
  })

  it('the contributor form: three kinds, the details, the 18-or-over tick, the purpose line, the link answers', () => {
    for (const t of [
      'I am applying as <span aria-hidden="true">*</span>', "{err('kind', 'Please choose one.')}",
      'Applying for introductions to customers, or for a firm?', "{label('phone', 'Mobile number')}", "{label('whatsapp', 'WhatsApp number', false)}",
      "{label('city', 'City')}", "{label('linkedin_url', 'LinkedIn profile', false)}", 'Include your country code, for example +251 91 234 5678.',
      'if (!adult) found.adult = true', 'adult: true,', 'form_version: FORM_VERSION,', 'member_kind: kind,',
      "fetch('/api/firms-application'", '{CONTRIBUTOR_PURPOSE} See our', 'CONFIRM_WORDS.confirmed.contributor',
      "{errorText || 'Something went wrong. Please try again.'}",
    ]) expect(form, t).toContain(t)
    expect(form).not.toMatch(/localStorage|sessionStorage|document\.cookie/)
    // the words lib/wb3-one.test.ts keeps off the members' pages stay off this form too
    expect(form).not.toMatch(/verified|guarantee/i)
  })
})
