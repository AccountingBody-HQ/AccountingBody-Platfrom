// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdminPath } from './middleware-logic'
import { INTRO_WORDS as I } from './introductions'
import { MATCH_WORDS as W } from './network-match'

// VP-2 (D770): the two admin screens as first rendered - the members line on a
// client request, and the counts on Jobs & Firms. A real supabase-js client;
// only the network is fake.

;(globalThis as unknown as { React: typeof React }).React = React

vi.mock('@/lib/admin-auth', () => ({ requireAdmin: async () => {} }))
vi.mock('@/lib/admin-fetch', () => ({ adminFetch: async () => { throw new Error('no request is made while rendering') } }))
vi.mock('next/cache', () => ({ unstable_noStore: () => {} }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }))
vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))

vi.stubEnv('ADMIN_PATH', undefined)
const ADMIN = getAdminPath()
vi.unstubAllEnvs()

type Page = (props: { searchParams: Promise<Record<string, string>> }) => Promise<React.ReactElement>
const page = async (file: string): Promise<Page> => (await import(/* @vite-ignore */ join(process.cwd(), `app/${ADMIN}/${file}/page.tsx`))).default
const html = async (file: string, params: Record<string, string> = {}) => renderToStaticMarkup(await (await page(file))({ searchParams: Promise.resolve(params) }))

const DB_URL = 'https://example.supabase.co'
const application = (location: string, specialisms: string) => `Location: ${location}\nSpecialisms: ${specialisms}\n[FIRM] Qualifications: ACCA. A stand-in practice.`
const members = [
  { id: 'm1', firm_name: 'Zed <Practice>', contact_name: 'Z', contact_email: 'z-private@example.invalid', firm_type: 'Accounting Firm', platform: 'ab', status: 'approved', verified_on: null, message: application('Leeds, United Kingdom', 'Payroll, Bookkeeping'), created_at: '2026-12-01T10:00:00Z' },
  { id: 'm2', firm_name: 'Alpha Payroll', contact_name: 'A', contact_email: 'a-private@example.invalid', firm_type: 'Payroll Bureau', platform: 'et', status: 'approved', verified_on: '2026-06-01', verified_body: 'ACCA', message: application('Addis Ababa, Ethiopia', 'Bookkeeping'), created_at: '2026-12-02T10:00:00Z' },
  { id: 'm3', firm_name: 'Old Check Ltd', contact_name: 'O', contact_email: 'o-private@example.invalid', firm_type: 'Accounting Firm', platform: 'ab', status: 'approved', verified_on: '2025-01-10', verified_body: 'ICAEW', message: application('London', 'Tax Advice'), created_at: '2026-12-03T10:00:00Z' },
  { id: 'm4', firm_name: 'Waiting Co', contact_name: 'W', contact_email: 'w-private@example.invalid', firm_type: 'Accounting Firm', platform: 'ab', status: 'pending', verified_on: null, message: application('Paris', 'Payroll'), created_at: '2026-12-04T10:00:00Z' },
  { id: 'm5', firm_name: 'No Thanks Co', contact_name: 'N', contact_email: 'n-private@example.invalid', firm_type: 'Accounting Firm', platform: 'ab', status: 'rejected', verified_on: null, message: application('Rome', 'Payroll'), created_at: '2026-12-05T10:00:00Z' },
]
const requests = [
  { id: 'r1', name: 'Client One', email: 'one@example.invalid', service_type: 'Accounting & Bookkeeping', status: 'open', platform: 'et', created_at: '2026-12-20T10:00:00Z', message: 'Country: Ethiopia\nPreferred language: Amharic\nI need payroll for six staff.' },
  { id: 'r2', name: 'Client Two', email: 'two@example.invalid', service_type: 'Audit & Assurance', status: 'open', platform: 'et', created_at: '2026-12-19T10:00:00Z', message: 'Please find an auditor.' },
  { id: 'r3', name: 'Client Three', email: 'three@example.invalid', service_type: 'Gardening', status: 'open', platform: 'et', created_at: '2026-12-18T10:00:00Z', message: 'An old service name.' },
  { id: 'r4', name: 'Client Four', email: 'four@example.invalid', service_type: 'Payroll Services', status: 'open', platform: 'et', created_at: '2026-12-17T10:00:00Z', message: 'Payroll for six staff.' },
  { id: 'r5', name: 'Client Five', email: 'five@example.invalid', service_type: 'Company Formation', status: 'open', platform: 'et', created_at: '2026-12-16T10:00:00Z', message: 'Please set up a company.' },
]
const introductions = [{ id: 'i1', request_id: 'r1', member_id: 'm2', platform: 'et', service_type: 'Accounting & Bookkeeping', customer_name: 'Client One', customer_email: 'one@example.invalid', member_name: 'Alpha Payroll', member_email: 'a-private@example.invalid', passed: 'Name, contact details and request',
  commission_kind: 'standard', commission: '10% for 12 months', offer_accepted_on: '2026-12-20', consent_source: 'writing', consent_at: '2026-12-20T00:00:00Z', consent_code: 'IN-WRITING', introduced_at: '2026-12-20T12:00:00Z', customer_told_on: null, struck_at: null, struck_reason: null }]
const net = { failIntroductions: false, failMembers: false, calls: [] as string[] }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fakeFetch: typeof fetch = async (input) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  const table = url.pathname.replace('/rest/v1/', '')
  const q = url.searchParams
  net.calls.push(`${table}?${decodeURIComponent(url.search)}`)
  if (table === 'help_requests') return json(requests)
  if (table === 'contact_submissions') return json([])
  if (table === 'introductions') return net.failIntroductions ? json({ code: 'XX000', message: 'database detail', details: null, hint: null }, 500) : json(introductions)
  if (table === 'firms_applications') {
    const select = q.get('select') ?? ''
    if (select.startsWith('id, firm_name') || select.startsWith('id,firm_name')) {
      if (net.failMembers) return json({ code: 'XX000', message: 'database detail', details: null, hint: null }, 500)
      return json(members.filter(m => m.status === 'approved').map(({ id, firm_name, contact_name, firm_type, message, status, verified_on }) => ({ id, firm_name, contact_name, firm_type, message, status, verified_on })))
    }
    let rows = members
    const status = q.get('status'); if (status?.startsWith('eq.')) rows = rows.filter(m => m.status === status.slice(3))
    if (q.get('verified_on') === 'is.null') rows = rows.filter(m => m.verified_on === null)
    if (select.replace(/\s/g, '') === 'status,verified_on') return json(rows.map(({ status: s, verified_on }) => ({ status: s, verified_on })))
    return json(rows)
  }
  throw new Error(`unexpected table ${table}`)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  net.failMembers = false; net.failIntroductions = false; net.calls = []
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const block = (markup: string, id: string) => { const i = markup.indexOf(`data-match="${id}"`); return markup.slice(i, markup.indexOf('</div>', i)) }

describe('VP-2: the members line on a client request', () => {
  it('lists approved members who offer the service, verified first, with a link to each', async () => {
    const out = await html('submissions', { platform: 'et' })
    const r1 = block(out, 'r1')
    expect(r1).toContain(W.heading)
    expect(r1.indexOf('Alpha Payroll')).toBeGreaterThan(-1)
    expect(r1.indexOf('Alpha Payroll')).toBeLessThan(r1.indexOf('Zed &lt;Practice&gt;'))
    expect(r1).toContain('>Verified</span>')
    expect(r1).toContain('>Not verified yet</span>')
    expect(r1).toContain('Addis Ababa, Ethiopia')
    expect(r1).toContain(`href="/${ADMIN}/jobs-firms?status=approved&amp;search=Alpha%20Payroll"`)
    for (const hidden of ['Waiting Co', 'No Thanks Co', 'Old Check Ltd', 'private@example.invalid']) expect(r1).not.toContain(hidden)
    expect(r1).not.toContain('<Practice>')
  })

  it('says so when no one offers it, and when the service name is not known', async () => {
    const out = await html('submissions', { platform: 'et' })
    expect(block(out, 'r2')).toContain(W.none)
    expect(block(out, 'r3')).toContain(W.unknownService)
    // batch 2b (D882): payroll and company formation are the company's own services — no member is suggested
    for (const id of ['r4', 'r5']) {
      expect(block(out, id)).toContain(W.own)
      expect(block(out, id)).not.toContain('Alpha Payroll')
      expect(block(out, id)).not.toContain(W.unknownService)
    }
  })

  it('shows the request\'s country and language, and the client\'s message without those lines', async () => {
    const out = await html('submissions', { platform: 'et' })
    expect(out).toContain('<span>Country: Ethiopia</span>')
    expect(out).toContain('<span>Preferred language: Amharic</span>')
    expect(out).toContain('>I need payroll for six staff.</p>')
    expect(out).not.toContain('Country: Ethiopia\n')
  })

  it('reads the members once, approved only, and no private column', async () => {
    await html('submissions', { platform: 'et' })
    const reads = net.calls.filter(c => c.startsWith('firms_applications'))
    expect(reads).toHaveLength(1)
    expect(reads[0]).toContain('status=eq.approved')
    expect(reads[0]).not.toMatch(/contact_email|contact_phone|notes|select=\*/)
  })

  it('a failed members read is said on the screen, never shown as "no member"', async () => {
    net.failMembers = true
    const out = await html('submissions', { platform: 'et' })
    expect(block(out, 'r1')).toContain(W.failed)
    expect(out).not.toContain(W.none)
    expect(out).not.toContain('database detail')
  })
})

describe('IR-1: introductions on the submissions page', () => {
  const card = (markup: string, id: string) => { const i = markup.indexOf(`data-introductions="${id}"`); return i < 0 ? '' : markup.slice(i, markup.indexOf('Notes', i)) }
  it('stand on their request and in the list of all, with what is still to do; none for our own services', async () => {
    const out = await html('submissions', { platform: 'et' })
    expect(card(out, 'r1')).toContain('Introduced to Alpha Payroll on 20 Dec 2026'); expect(card(out, 'r1')).toContain(I.notTold); expect(card(out, 'r1')).toContain(I.copyMember)
    expect(card(out, 'r2')).not.toContain('Introduced to'); expect(card(out, 'r2')).toContain(I.record)
    expect([card(out, 'r4'), card(out, 'r5')]).toEqual(['', ''])
    const list = out.slice(out.indexOf(I.listHeading)); expect(list).toContain('Client One · one@example.invalid'); expect(list).toContain('download="introductions.csv"'); expect(list).not.toContain(I.copyMember)
  })
  it('once the customer withdrew, the text with their details is not offered any more', async () => {
    const r1 = requests[0] as (typeof requests)[0] & { withdrawn_at?: string }; r1.withdrawn_at = '2026-12-20T15:00:00Z'
    const out = await html('submissions', { platform: 'et' }); delete r1.withdrawn_at
    expect(card(out, 'r1')).toContain('Withdrawn on 20 Dec 2026. Do not pass any details.'); expect(card(out, 'r1')).not.toContain(I.copyMember); expect(card(out, 'r1')).toContain(I.copyCustomer); expect(card(out, 'r1')).toContain(I.withdrawnAfter); expect(card(out, 'r1')).not.toContain(I.record)
  })
  it('a failed read is said, and nothing can be recorded then', async () => {
    net.failIntroductions = true; const out = await html('submissions', { platform: 'et' })
    expect(card(out, 'r1')).toContain(I.readFailed); expect(card(out, 'r1')).not.toContain(I.record); expect(card(out, 'r1')).toContain(I.withdraw); expect(out).not.toContain(I.listNone); expect(out).not.toContain('database detail')
  })
})

describe('VP-2: the counts on Jobs & Firms', () => {
  const tile = (markup: string, label: string) => { const i = markup.indexOf(`>${label}</p>`); return markup.slice(markup.lastIndexOf('<div', i), markup.indexOf('</div>', i)) }

  it('count the whole list, also under "Approved, not verified", and name the re-checks due', async () => {
    const tries: Record<string, string>[] = [{}, { status: 'approved_unverified' }, { status: 'rejected' }]
    for (const params of tries) {
      const out = await html('jobs-firms', params)
      expect(tile(out, 'Pending Review')).toContain('>1</p>')
      expect(tile(out, 'Approved')).toContain('>3</p>')
      expect(tile(out, 'Verified')).toContain('>2</p>')
      expect(tile(out, 'Verified')).toContain('>1 re-check due</p>')
      expect(tile(out, 'Rejected')).toContain('>1</p>')
    }
  })

  it('the list itself still follows the filter', async () => {
    const out = await html('jobs-firms', { status: 'approved_unverified' })
    expect(out).toContain('Zed &lt;Practice&gt;')
    for (const other of ['Alpha Payroll', 'Old Check Ltd', 'Waiting Co', 'No Thanks Co']) expect(out).not.toContain(other)
  })
})

describe('VP-2: the card', () => {
  const src = readFileSync(join(process.cwd(), `components/${ADMIN}/AdminActions.tsx`), 'utf8')

  it('the two verification boxes have a visible focus style', () => {
    expect(src).toContain("const input = 'w-full rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'")
  })

  it('the badge and the block follow the status saved from the card', () => {
    expect(src).toContain('onChange?.(newStatus)')
    expect(src).toContain("currentStatus={item.status ?? 'pending'} onChange={next => { setStatus(next); setTouched(true) }} unconfirmed={unconfirmed} />")
    expect(src).toContain("{status === 'approved' && <VerificationBlock")
    expect(src).not.toContain("{item.status === 'approved' && <VerificationBlock")
  })
})
