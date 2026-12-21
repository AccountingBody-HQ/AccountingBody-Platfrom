// SC-5b (D732, D733): the Monday reminder is sent at most once a day (the
// mail provider's once-only key, no database column), and nothing in the
// reminder can change the link check's own answer; the review panel shows an
// address as a link only when it is an https page of the listing's official
// website, and says so when the browser refuses a copy; shared hosting is
// told apart by its longest ending. No network (Resend is a stand-in).
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const H = vi.hoisted(() => ({
  calls: [] as { message: Record<string, unknown>; options: unknown }[],
  answer: { data: { id: 'e1' }, error: null } as { data: unknown; error: { name: string; statusCode: number } | null },
  reports: [] as string[],
}))
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: async (message: Record<string, unknown>, options?: unknown) => { H.calls.push({ message, options }); return H.answer } }
  },
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { H.reports.push(label) } }))

import { reminderKey, sendReminder, type ReminderMail } from '@/lib/scholarships-reminder'
import { organisationDomain, sameOrganisation } from '@/lib/scholarships-parse'
import { officialCheck } from '@/lib/scholarships-review'
import { SCHOLARSHIPS_WORDING as W } from '@/lib/scholarships-wording'

const mail: ReminderMail = { subject: 's', text: 't', html: '<p>t</p>', count: 1 }
beforeEach(() => { H.calls = []; H.answer = { data: { id: 'e1' }, error: null }; H.reports = [] })

describe('SC-5b: the reminder is sent at most once a day', () => {
  it('the day\'s once-only key goes to the mail provider', async () => {
    expect(reminderKey('2026-12-28')).toBe('scholarship-reminder/2026-12-28')
    expect(await sendReminder(mail, '2026-12-28')).toBe(true)
    expect(H.calls).toHaveLength(1)
    expect(H.calls[0].options).toStrictEqual({ idempotencyKey: 'scholarship-reminder/2026-12-28' })
  })
  it('a second call the same day that the provider turns away is not a failure and is not reported', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const name of ['invalid_idempotent_request', 'concurrent_idempotent_requests']) {
      H.answer = { data: null, error: { name, statusCode: 409 } }
      expect(await sendReminder(mail, '2026-12-28')).toBe(true)
    }
    expect(H.reports).toStrictEqual([])
    H.answer = { data: null, error: { name: 'validation_error', statusCode: 422 } }
    expect(await sendReminder(mail, '2026-12-28')).toBe(false)
    expect(H.reports).toStrictEqual(['email: scholarship reminder'])
    vi.restoreAllMocks()
  })
  it('without a day (or with a text that is not a date) no key is sent, and a turned-away answer is a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await sendReminder(mail)).toBe(true)
    expect(await sendReminder(mail, 'today')).toBe(true)
    expect(H.calls.map(c => c.options)).toStrictEqual([undefined, undefined])
    H.answer = { data: null, error: { name: 'invalid_idempotent_request', statusCode: 409 } }
    expect(await sendReminder(mail)).toBe(false)
    vi.restoreAllMocks()
  })
  it('the route passes the London date and wraps the whole reminder', () => {
    const route = readFileSync('app/api/cron/check-scholarships/route.ts', 'utf8')
    expect(route).toContain("return (await sendReminder(mail, today)) ? 'sent' : 'failed'")
    expect(route).toContain('reminder: await safeReminder(new Date())')
    expect(route).not.toContain('reminder: await weeklyReminder(')
    const safe = route.slice(route.indexOf('async function safeReminder'), route.indexOf('// SC-4: the daily link check'))
    expect(safe).toContain('try {')
    expect(safe).toContain("return 'failed'")
  })
})

describe('SC-5b: shared hosting is told apart by its longest ending', () => {
  it('sites.google.com is not one organisation; google.com sub-hosts stay per host', () => {
    expect(organisationDomain('sites.google.com')).toBeNull()
    expect(sameOrganisation('sites.google.com', 'sites.google.com')).toBe(false)
    expect(organisationDomain('scholar.google.com')).toBe('scholar.google.com')
    expect(sameOrganisation('scholar.google.com', 'docs.google.com')).toBe(false)
  })
  it('storage and service hosts stand alone', () => {
    expect(sameOrganisation('a.s3.amazonaws.com', 'b.s3.amazonaws.com')).toBe(false)
    expect(sameOrganisation('a.s3.eu-west-2.amazonaws.com', 'b.s3.eu-west-2.amazonaws.com')).toBe(false)
    expect(organisationDomain('a.s3.eu-west-2.amazonaws.com')).toBe('a.s3.eu-west-2.amazonaws.com')
    expect(sameOrganisation('one.blob.core.windows.net', 'two.blob.core.windows.net')).toBe(false)
    expect(organisationDomain('storage.googleapis.com')).toBeNull()
    expect(sameOrganisation('x.storage.googleapis.com', 'y.storage.googleapis.com')).toBe(false)
    expect(sameOrganisation('one.appspot.com', 'two.appspot.com')).toBe(false)
  })
  it('blogs under any country\'s blogspot address are separate', () => {
    expect(sameOrganisation('a.blogspot.com', 'b.blogspot.com')).toBe(false)
    expect(sameOrganisation('a.blogspot.co.uk', 'b.blogspot.co.uk')).toBe(false)
    expect(organisationDomain('www.a.blogspot.de')).toBe('a.blogspot.de')
    expect(organisationDomain('blogspot.com')).toBeNull()
  })
  it('real organisations read as before', () => {
    expect(organisationDomain('www2.daad.de')).toBe('daad.de')
    expect(organisationDomain('study.unimelb.edu.au')).toBe('unimelb.edu.au')
    expect(organisationDomain('www.niied.go.kr')).toBe('niied.go.kr')
    expect(organisationDomain('x.github.io')).toBe('x.github.io')
    expect(sameOrganisation('www2.daad.de', 'www.daad.de')).toBe(true)
    expect(sameOrganisation('cscuk.fcdo.gov.uk', 'www.fcdo.gov.uk')).toBe(true)
  })
})

describe('SC-5b: the review panel', () => {
  const panel = readFileSync('components/scholarships/ScholarshipsReview.tsx', 'utf8')
  it('an address Claude gave is a link only when it is an https page of the listing\'s official website', () => {
    const official = officialCheck({ officialUrl: 'https://www.chevening.org/scholarships/', applyUrl: '', sources: [] })
    expect(official('https://www.chevening.org/apply')).toBe(true)
    expect(official('http://www.chevening.org/apply')).toBe(false)
    expect(official('https://chevening.example.com/')).toBe(false)
    expect(official('javascript:alert(1)')).toBe(false)
    expect(panel).toContain('return listing !== undefined && officialCheck(listing)(url)')
    expect(panel).toContain('{isOfficialLink(c.slug, e.url) ? <a href={e.url} target="_blank" rel="noopener noreferrer" style={C.gold}>{e.url}</a> : <span className="text-white">{e.url}</span>}')
    expect(panel).toContain('{isHttpsUrl(m.draft.officialUrl) ? <a href={m.draft.officialUrl}')
    expect(panel.match(/<a href=/g)).toHaveLength(2)
  })
  it('a refused copy is said, and the batch is remembered only after a real copy', () => {
    expect(W.review.copyRefused).toBe('Your browser did not allow the copy. Click anywhere on this page, then press the button again.')
    expect(panel).toContain('setNote(\'\'); setError(W.review.copyRefused)')
    expect(panel).toContain('if (await copy(reviewPrompt(b, today), W.review.copiedReview(b.length))) setBatch(b.map(s => s.slug))')
  })
})
