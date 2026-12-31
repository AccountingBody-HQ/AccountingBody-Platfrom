import { describe, expect, it } from 'vitest'
import {
  OUTSIDE_OUR_DATABASE,
  PD_SOURCES,
  containsEmail,
  exactLikePattern,
  normaliseEmail,
  OTHER_PERSON, exportRow, redactRow,
  sameEmail,
  INTRODUCTIONS_NOTE,
  STRIP_NOTE,
} from './personal-data'
import { FORM_TABLES } from './recycle-bin'

describe('normaliseEmail', () => {
  it('trims and lower-cases one sane address', () => {
    expect(normaliseEmail('  Person@Example.COM ')).toBe('person@example.com')
    expect(normaliseEmail("o'neil+jobs@mail.example.co.uk")).toBe("o'neil+jobs@mail.example.co.uk")
    expect(normaliseEmail('a_b%c@example.com')).toBe('a_b%c@example.com')
  })

  it.each([
    undefined, null, 42, '', '   ', 'person', 'person@', '@example.com', 'person@example', 'two words@example.com',
    'a@b@example.com', 'person*@example.com', 'per\\son@example.com', 'person@exa_mple.com', 'person@-example.com',
    'a,b@example.com', `${'a'.repeat(250)}@example.com`,
  ])('refuses %j', (input) => {
    expect(normaliseEmail(input)).toBeNull()
  })
})

describe('exactLikePattern', () => {
  it('escapes \\ % and _ so they match only themselves', () => {
    expect(exactLikePattern('a_b%c\\d@example.com')).toBe('a\\_b\\%c\\\\d@example.com')
    expect(exactLikePattern('plain.name@example.com')).toBe('plain.name@example.com')
  })
})

describe('matching', () => {
  it('sameEmail is exact and case-insensitive', () => {
    expect(sameEmail('Person@Example.com', 'person@example.com')).toBe(true)
    expect(sameEmail('person@example.com.au', 'person@example.com')).toBe(false)
    expect(sameEmail('xperson@example.com', 'person@example.com')).toBe(false)
    expect(sameEmail(' person@example.com', 'person@example.com')).toBe(false)
    expect(sameEmail(null, 'person@example.com')).toBe(false)
  })

  it('containsEmail walks objects and arrays for an equal string', () => {
    const email = 'person@example.com'
    expect(containsEmail({ help_requests: [{ id: 1, email: 'PERSON@example.com' }] }, email)).toBe(true)
    expect(containsEmail({ a: { b: [{ c: ['x', 'person@example.com'] }] } }, email)).toBe(true)
    expect(containsEmail({ help_requests: [{ id: 1, email: 'other@example.com', message: 'write to person@example.com' }] }, email)).toBe(false)
    expect(containsEmail(null, email)).toBe(false)
  })

  it('redactRow replaces working keys only', () => {
    expect(redactRow({ id: 'x', email: 'person@example.com', update_token: 'abc', confirmation_token: null, status: 'new' })).toEqual({
      id: 'x', email: 'person@example.com', update_token: '[removed]', confirmation_token: null, status: 'new',
    })
  })
})

describe('PD_SOURCES', () => {
  it('lists every table that holds an e-mail, with only the records of introductions kept and an employer’s posts stripped', () => {
    expect(PD_SOURCES.map((s) => [s.table, s.emailColumns.join(','), s.action])).toEqual([
      ['help_requests', 'email', 'erase'],
      ['contact_submissions', 'email', 'erase'],
      ['email_subscribers', 'email', 'erase'],
      ['firms_applications', 'contact_email', 'erase'],
      ['job_seeker_registrations', 'email', 'erase'],
      ['employer_briefs', 'contact_email', 'erase'],
      ['job_applications', 'applicant_email', 'erase'],
      ['introductions', 'customer_email,member_email', 'keep'],
      ['jobs', 'employer_email,application_email', 'strip'],
    ])
    expect(PD_SOURCES.find((s) => s.table === 'jobs')?.only).toEqual({ source: 'employer' })
    // Each source that is not deleted says why, in its own words.
    expect(PD_SOURCES.filter((s) => s.action !== 'erase').map((s) => [s.table, s.note])).toEqual([['introductions', INTRODUCTIONS_NOTE], ['jobs', STRIP_NOTE]])
    for (const table of FORM_TABLES) expect(PD_SOURCES.some((s) => s.table === table)).toBe(true)
  })

  it('names the six places outside the database (PRIV-3 S5 adds Sentry and Vercel logs)', () => {
    expect(OUTSIDE_OUR_DATABASE).toHaveLength(6)
    for (const words of ['info@accountingbody.com', 'Resend', 'Lemon Squeezy', 'WhatsApp']) {
      expect(OUTSIDE_OUR_DATABASE.some((line) => line.includes(words))).toBe(true)
    }
    expect(OUTSIDE_OUR_DATABASE.slice(4)).toStrictEqual([
      "Sentry (error reports): reports have personal details removed, but check for this person's address in any report and delete it.",
      "Vercel logs: server logs are kept for a short time by Vercel; they hold codes, not addresses. Nothing to delete unless a log shows this person's details.",
    ])
  })
})

describe('the file of one side of an introduction (CS9)', () => {
  const row = { id: 'i', customer_name: 'Cara', customer_email: 'Cara@example.com', member_name: 'Mo Ltd', member_email: 'mo@example.com', passed: 'Cara needs a tax return', commission: '10%' }
  it('gives the customer who received the request, not how to reach that person', () => {
    expect(exportRow('introductions', row, 'cara@example.com')).toEqual({ ...row, member_email: OTHER_PERSON })
  })
  it('gives the member nothing of the customer', () => {
    expect(exportRow('introductions', row, 'mo@example.com')).toEqual({ ...row, customer_name: OTHER_PERSON, customer_email: OTHER_PERSON, passed: OTHER_PERSON })
  })
  it('a listing with two people gives each only their own details (PA5)', () => {
    const job = { employer_name: 'Ada', employer_email: 'ada@example.com', employer_phone: '1', application_email: 'bo@example.com', title: 'Clerk' }
    expect(exportRow('jobs', job, 'ada@example.com')).toEqual({ ...job, application_email: OTHER_PERSON })
    expect(exportRow('jobs', job, 'bo@example.com')).toEqual({ ...job, employer_name: OTHER_PERSON, employer_email: OTHER_PERSON, employer_phone: OTHER_PERSON })
    const same = { ...job, application_email: 'ADA@example.com' }; expect(exportRow('jobs', same, 'ada@example.com')).toEqual(same)
    expect(exportRow('jobs', { ...job, application_email: null }, 'ada@example.com').application_email).toBeNull()
  })
  it('leaves a person who is both sides, other tables and empty fields as they are; tokens go everywhere', () => {
    expect(exportRow('introductions', { ...row, member_email: 'cara@example.com' }, 'cara@example.com')).toEqual({ ...row, member_email: 'cara@example.com' })
    expect(exportRow('introductions', { ...row, passed: null }, 'mo@example.com').passed).toBeNull()
    expect(exportRow('jobs', { employer_email: 'a@example.com', manage_token: 't' }, 'a@example.com')).toEqual({ employer_email: 'a@example.com', manage_token: '[removed]' })
  })
})
