import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from './admin-session-fixtures'
import { ADMIN_SESSION_COOKIE, getAdminPath } from './middleware-logic'
import { VERIFICATION_WORDS as W, londonDay } from './network-verification'

// VP-1 (D761, D762): the admin actions route's `update_verification`. The route
// runs with a real supabase-js client; only the network is fake.

vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(),
}))

// The folder comes from the app's own default, so its name is not repeated here.
vi.stubEnv('ADMIN_PATH', undefined)
const ADMIN = getAdminPath()
vi.unstubAllEnvs()

type Handler = (req: NextRequest, context: { params: unknown }) => Promise<Response>
const route = (): Promise<Record<string, Handler>> => import(/* @vite-ignore */ join(process.cwd(), `app/api/${ADMIN}/actions/route.ts`))

const DB_URL = 'https://example.supabase.co'
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'
type Call = { method: string; table: string; query: string; body: unknown }
const network = { status: 'approved' as string | null, found: true, failOn: '' as '' | 'GET' | 'PATCH', written: 1, calls: [] as Call[] }

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.origin !== DB_URL) throw new Error(`unexpected request to ${url.href}`)
  const method = (init?.method ?? 'GET').toUpperCase()
  const call: Call = { method, table: url.pathname.replace('/rest/v1/', ''), query: decodeURIComponent(url.search), body: init?.body ? JSON.parse(String(init.body)) : undefined }
  network.calls.push(call)
  if (network.failOn === method) return json({ code: 'XX000', message: 'database detail', details: null, hint: null }, 500)
  if (method === 'GET') return json(network.found ? [{ status: network.status }] : [], 200)
  if (method === 'PATCH') return json(Array.from({ length: network.written }, () => ({ id: ID })), 200)
  throw new Error(`unexpected ${method}`)
}

let session = ''
const post = async (body: unknown, signedIn = true) => {
  const req = new NextRequest(`https://accountingbody.com/api/${TEST_ADMIN_PATH}/actions`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(signedIn ? { cookie: `${ADMIN_SESSION_COOKIE}=${session}` } : {}) },
  })
  const res = await (await route()).POST(req, { params: {} })
  return { status: res.status, body: await res.json().catch(() => null) }
}
const verify = (payload: unknown, table = 'firms_applications') => post({ action: 'update_verification', table, id: ID, payload })

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(fakeFetch))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', DB_URL)
  vi.stubEnv('SUPABASE_SECRET_KEY', 'test-key')
  vi.stubEnv('ADMIN_PATH', TEST_ADMIN_PATH)
  vi.stubEnv('ADMIN_SECRET', TEST_ADMIN_SECRET)
  vi.stubEnv('ADMIN_SESSION_SECRET', TEST_SESSION_SECRET)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  Object.assign(network, { status: 'approved', found: true, failOn: '', written: 1, calls: [] })
  session = await signTestSession()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('VP-1: update_verification on the admin actions route', () => {
  it('is closed to anyone signed out, before any read', async () => {
    const res = await post({ action: 'update_verification', table: 'firms_applications', id: ID, payload: { verified: true, body: 'ACCA' } }, false)
    expect(res.status).toBe(401)
    expect(network.calls).toStrictEqual([])
  })

  it('is allowed for firms_applications only', async () => {
    for (const table of ['help_requests', 'contact_submissions', 'email_subscribers', 'job_seeker_registrations', 'employer_briefs', 'job_listings']) {
      expect((await verify({ verified: true, body: 'ACCA' }, table)).status).toBe(403)
    }
    expect(network.calls).toStrictEqual([])
  })

  it('marks an approved application as verified today and asks for the status again inside the write', async () => {
    const res = await verify({ verified: true, body: ' ICAEW ', evidence: 'Public register checked', verified_on: '1999-01-01' })
    const update = { verified_on: londonDay(), verified_body: 'ICAEW', verified_evidence: 'Public register checked' }
    expect(res).toStrictEqual({ status: 200, body: { success: true, verification: update } })
    expect(network.calls.map(c => `${c.method} ${c.table}`)).toStrictEqual(['GET firms_applications', 'PATCH firms_applications'])
    expect(network.calls[0].query).toContain('select=status')
    expect(network.calls[0].query).toContain(`id=eq.${ID}`)
    expect(network.calls[1].query).toContain(`id=eq.${ID}`)
    expect(network.calls[1].query).toContain('status=eq.approved')
    expect(network.calls[1].body).toStrictEqual(update)
  })

  it('writes nothing for an application that is not approved', async () => {
    for (const status of ['pending', 'under_review', 'rejected', null]) {
      network.status = status
      network.calls = []
      expect(await verify({ verified: true, body: 'ACCA' })).toStrictEqual({ status: 400, body: { error: W.onlyApproved } })
      expect(network.calls.map(c => c.method)).toStrictEqual(['GET'])
    }
  })

  it('refuses when the application left Approved between the read and the write', async () => {
    network.written = 0
    expect(await verify({ verified: true, body: 'ACCA' })).toStrictEqual({ status: 400, body: { error: W.onlyApproved } })
  })

  it('refuses a missing body or texts that are too long, with no write', async () => {
    expect(await verify({ verified: true, body: ' ' })).toStrictEqual({ status: 400, body: { error: W.needBody } })
    expect(await verify({ verified: true, body: 'a'.repeat(121) })).toStrictEqual({ status: 400, body: { error: W.tooLong } })
    expect(await verify({ verified: 'yes' })).toStrictEqual({ status: 400, body: { error: W.failed } })
    expect(network.calls.every(c => c.method === 'GET')).toBe(true)
  })

  it('removes the record at any status, without the status condition', async () => {
    network.status = 'rejected'
    const res = await verify({ verified: false })
    const cleared = { verified_on: null, verified_body: null, verified_evidence: null }
    expect(res).toStrictEqual({ status: 200, body: { success: true, verification: cleared } })
    expect(network.calls[1].body).toStrictEqual(cleared)
    expect(network.calls[1].query).not.toContain('status=eq.')
  })

  it('answers not found for an unknown application', async () => {
    network.found = false
    expect(await verify({ verified: true, body: 'ACCA' })).toStrictEqual({ status: 404, body: { error: W.notFound } })
    expect(network.calls.map(c => c.method)).toStrictEqual(['GET'])
  })

  it('reports a database failure and never returns its detail as a success', async () => {
    for (const failOn of ['GET', 'PATCH'] as const) {
      network.failOn = failOn
      const res = await verify({ verified: true, body: 'ACCA' })
      expect(res.status).toBe(500)
      expect(res.body?.success).toBeUndefined()
    }
  })

  it('leaves the older actions as they were', async () => {
    expect((await post({ action: 'update_notes', table: 'firms_applications', id: ID, payload: { notes: 'Called' } })).body).toStrictEqual({ success: true })
    expect(network.calls.at(-1)?.body).toStrictEqual({ notes: 'Called' })
  })
})
