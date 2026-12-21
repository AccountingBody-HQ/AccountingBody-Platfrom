// SC-5 (D724): the weekly reminder e-mail. Monday in London only; nothing is
// sent when nothing needs attention; the mail uses the admin screen's own
// words, escapes listing titles, never carries a link into the admin area;
// a failed read or send never fails the daily link check. No network, no
// database (Resend and the database client are stand-ins).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import type { Scholarship } from '@/lib/scholarships-rules'

const H = vi.hoisted(() => ({
  sent: [] as Record<string, unknown>[],
  sendFails: false,
  rows: [] as Record<string, unknown>[],
  readFails: false,
  reports: [] as string[],
  selects: [] as string[],
}))
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: async (m: Record<string, unknown>) => { H.sent.push(m); return H.sendFails ? { data: null, error: { name: 'validation_error', statusCode: 422 } } : { data: { id: 'e1' }, error: null } } }
  },
}))
vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.216.34', family: 4 }] }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { H.reports.push(label) } }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      let cols = ''
      Object.assign(q, {
        select: (c: string) => { cols = c; H.selects.push(c); return q },
        update: () => q, eq: () => q, or: () => q, order: () => q, limit: () => q,
        then: (res: (v: unknown) => void) => res(cols.includes('page_fingerprint,')
          ? (H.readFails ? { data: null, error: { code: '57014' } } : { data: H.rows, error: null })
          : { data: [], error: null }),
      })
      return q
    },
  }),
}))

import { REMINDER_MAX_LISTED, isReminderDay, reminderEmail, sendReminder } from '@/lib/scholarships-reminder'
import { GET } from '@/app/api/cron/check-scholarships/route'

function listing(over: Partial<Scholarship> = {}): Scholarship {
  return {
    id: 'id-1', slug: 's-1', title: 'Chevening Scholarships', provider: 'UK government', kind: 'scholarship', status: 'published',
    levels: ['master'], fields: ['any'], funding: 'full', summary: 's', benefits: '', eligibility: '', howToApply: '', destinationRegion: 'europe', destinationCountries: ['GB'],
    eligibleAll: true, eligibleCountries: [], eligibilityNote: '', opensOn: null, deadline: null, deadlineNote: 'x', recurring: true, usualOpenMonth: null,
    officialUrl: 'https://www.chevening.org/', applyUrl: '', sources: [], lastCheckedAt: '2027-01-01T00:00:00Z', linkOk: true, linkCheckedAt: null, linkFailCount: 0,
    pageFingerprint: null, pageFingerprintReviewed: null, updatedAt: null, publishedAt: null, ...over,
  }
}
const row = (s: Scholarship) => ({
  id: s.id, slug: s.slug, title: s.title, provider: s.provider, kind: s.kind, status: s.status, levels: s.levels, fields: s.fields, funding: s.funding,
  summary: s.summary, benefits: s.benefits, eligibility: s.eligibility, how_to_apply: s.howToApply, destination_region: s.destinationRegion, destination_countries: s.destinationCountries,
  eligible_all: s.eligibleAll, eligible_countries: s.eligibleCountries, eligibility_note: s.eligibilityNote, opens_on: s.opensOn, deadline: s.deadline, deadline_note: s.deadlineNote,
  recurring: s.recurring, usual_open_month: s.usualOpenMonth, official_url: s.officialUrl, apply_url: s.applyUrl, sources: [], last_checked_at: s.lastCheckedAt, link_ok: s.linkOk,
  link_checked_at: s.linkCheckedAt, link_fail_count: s.linkFailCount, page_fingerprint: s.pageFingerprint, page_fingerprint_reviewed: s.pageFingerprintReviewed, updated_at: null, published_at: null,
})

beforeEach(() => { H.sent = []; H.sendFails = false; H.rows = []; H.readFails = false; H.reports = []; H.selects = [] })

describe('the reminder day', () => {
  it('Monday in London, across the clock changes', () => {
    expect(isReminderDay(new Date('2027-01-04T04:23:00Z'))).toBe(true)   // Monday, winter
    expect(isReminderDay(new Date('2027-01-05T04:23:00Z'))).toBe(false)  // Tuesday
    expect(isReminderDay(new Date('2027-06-27T23:30:00Z'))).toBe(true)   // Sunday 23:30 UTC = Monday 00:30 London (summer)
    expect(isReminderDay(new Date('2027-01-03T23:30:00Z'))).toBe(false)  // Sunday 23:30 in winter
  })
})

describe('the mail', () => {
  it('nothing when nothing needs attention', () => {
    expect(reminderEmail([listing()], '2027-01-04')).toBeNull()
    expect(reminderEmail([listing({ status: 'draft', lastCheckedAt: null })], '2027-01-04')).toBeNull()
  })
  it('names each listing with its reasons in the screen\'s words, escapes titles, and carries no admin link', () => {
    const m = reminderEmail([
      listing({ title: 'Zeta <Award> & Co', lastCheckedAt: null }),
      listing({ id: 'id-2', title: 'Alpha Grant', deadline: '2027-01-01', recurring: false }),
    ], '2027-01-04')
    expect(m?.count).toBe(2)
    expect(m?.subject).toBe('2 scholarships need your attention')
    expect(m?.text).toContain('- Alpha Grant: Deadline passed and it does not run every year — close or archive it')
    expect(m?.text.indexOf('Alpha Grant')).toBeLessThan(m?.text.indexOf('Zeta') ?? 0)
    expect(m?.text).toContain('Open Admin → Scholarships and press "Needs attention".')
    expect(m?.html).toContain('Zeta &lt;Award&gt; &amp; Co')
    expect(m?.html).not.toContain('<Award>')
    expect(m?.html).not.toMatch(/href=/)
  })
  it('one listing reads in the singular; a long list is cut and counted', () => {
    expect(reminderEmail([listing({ lastCheckedAt: null })], '2027-01-04')?.subject).toBe('1 scholarship needs your attention')
    const many = Array.from({ length: REMINDER_MAX_LISTED + 5 }, (_, n) => listing({ id: `id-${n}`, title: `S ${String(n).padStart(2, '0')}`, lastCheckedAt: null }))
    const m = reminderEmail(many, '2027-01-04')
    expect(m?.count).toBe(REMINDER_MAX_LISTED + 5)
    expect(m?.text.split('\n').filter(l => l.startsWith('- S '))).toHaveLength(REMINDER_MAX_LISTED)
    expect(m?.text).toContain('…and 5 more.')
  })
  it('sends to the admin address from noreply; true only when Resend really sent it', async () => {
    vi.stubEnv('ADMIN_EMAIL', 'owner@example.com')
    const m = reminderEmail([listing({ lastCheckedAt: null })], '2027-01-04')
    if (!m) throw new Error('mail')
    expect(await sendReminder(m)).toBe(true)
    expect(H.sent[0]).toMatchObject({ from: 'Accounting Body <noreply@accountingbody.com>', to: 'owner@example.com', subject: m.subject })
    H.sendFails = true
    expect(await sendReminder(m)).toBe(false)
    vi.unstubAllEnvs()
  })
})

describe('the Monday run of the daily check', () => {
  const call = () => GET(new NextRequest('https://x.test/api/cron/check-scholarships', { headers: { authorization: 'Bearer right' } }))
  beforeEach(() => { vi.stubEnv('CRON_SECRET', 'right'); vi.useFakeTimers({ toFake: ['Date'] }) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })
  it('Monday with something due: one mail, and the run still answers its link-check summary', async () => {
    vi.setSystemTime(new Date('2027-01-04T04:23:00Z'))
    H.rows = [row(listing({ lastCheckedAt: null }))]
    const res = await call()
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ due: 0, checked: 0, reminder: 'sent' })
    expect(H.sent).toHaveLength(1)
  })
  it('Monday with nothing due: no mail', async () => {
    vi.setSystemTime(new Date('2027-01-04T04:23:00Z'))
    H.rows = [row(listing())]
    expect(await (await call()).json()).toMatchObject({ reminder: 'none-due' })
    expect(H.sent).toHaveLength(0)
  })
  it('any other day: the published list is not even read', async () => {
    vi.setSystemTime(new Date('2027-01-05T04:23:00Z'))
    expect(await (await call()).json()).toMatchObject({ reminder: 'not-today' })
    expect(H.selects.some(c => c.includes('page_fingerprint,'))).toBe(false)
  })
  it('a failed read or send is reported, and the run still answers 200', async () => {
    vi.setSystemTime(new Date('2027-01-04T04:23:00Z'))
    H.readFails = true
    const a = await call()
    expect(a.status).toBe(200)
    expect(await a.json()).toMatchObject({ reminder: 'failed' })
    expect(H.reports).toContain('scholarship reminder read failed')
    H.readFails = false
    H.sendFails = true
    H.rows = [row(listing({ lastCheckedAt: null }))]
    expect(await (await call()).json()).toMatchObject({ reminder: 'failed' })
  })
})
