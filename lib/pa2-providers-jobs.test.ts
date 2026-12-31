// @vitest-environment node
import { join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdminPath } from './middleware-logic'
import { DECISION_WORDS } from './admin-records'
import { TOLD_WORDS } from './decision-told'
import { listingWarnings } from './job-reading'
import { PROVIDER_NOT_SAVED, applyProviderAuth, isProviderKeyName, providerProblem } from './provider-rules'

// PA2 (part 2): the sources of jobs and the listings. The real routes on a played table and a played mail service.
type Row = Record<string, unknown>
const w = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, writes: [] as { patch: Record<string, unknown>; where: [string, unknown][] }[], mails: [] as { mail: Record<string, unknown>; key?: string }[], answer: null as unknown, fails: false, reports: [] as string[] }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => true, signedOutResponse: () => new Response('{}', { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { w.reports.push(label) } }))
vi.mock('@/lib/indexnow', () => ({ jobIndexNowUrl: () => 'x', queueIndexNow: () => {} }))
vi.mock('resend', () => ({ Resend: class { emails = { send: async (mail: Row, o?: { idempotencyKey?: string }) => { w.mails.push({ mail, key: o?.idempotencyKey }); return w.answer } } } }))
vi.mock('@/lib/supabase-server', async original => ({ ...await original<typeof import('@/lib/supabase-server')>(), getServerSupabase: () => ({ from: () => {
  let patch: Row | null = null, one = false; const where: [string, unknown][] = []
  const run = async () => {
    const fits = !!w.row && where.every(([k, v]) => k === 'id' || w.row![k] === v)
    if (!patch) return { data: fits ? w.row : null, error: null, status: 200 }
    w.writes.push({ patch, where }); if (w.fails) return { data: null, error: { code: 'XX000', message: 'secret words of the database' }, status: 500 }
    if (fits) Object.assign(w.row!, patch)
    return { data: one ? (fits ? w.row : null) : fits ? [{ id: w.row!.id }] : [], error: null, status: 200 }
  }
  const q = { select: () => q, update: (p: Row) => { patch = p; return q }, insert: (p: Row) => { patch = p; return q }, eq: (k: string, v: unknown) => { where.push([k, v]); return q }, single: () => { one = true; return run() }, maybeSingle: () => { one = true; return run() }, then: (a: (v: unknown) => unknown, b: (e: unknown) => unknown) => run().then(a, b) }
  return q
} }) }))

const folder = getAdminPath()
async function call(route: string, method: 'POST' | 'PATCH', body: unknown, params: Row = {}) {
  const mod = await import(/* @vite-ignore */ join(process.cwd(), 'app', 'api', folder, route, 'route.ts')) as Record<string, (r: NextRequest, c: unknown) => Promise<Response>>
  const res = await mod[method](new NextRequest('https://accountingbody.com/api/x', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }), { params: Promise.resolve(params) })
  return { status: res.status, body: await res.json() as Row }
}
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); Object.assign(w, { row: null, writes: [], mails: [], answer: { data: { id: 'm' }, error: null }, fails: false, reports: [] }) })
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('the key of a source', () => {
  const url = () => new URL('https://jobs.example.org/api'), sent = (type: string, config: Row) => { const u = url(), h: Record<string, string> = {}; applyProviderAuth(type, config, u, h); return [u.search, h] }
  it('only a setting made for a source is ever read; one of our own secrets never leaves', () => {
    vi.stubEnv('SUPABASE_SECRET_KEY', 'ours'); vi.stubEnv('PROVIDER_REED_KEY', 'theirs')
    for (const type of ['api_key', 'api_key_query', 'api_key_header', 'bearer', 'basic']) expect(sent(type, { env_var: 'SUPABASE_SECRET_KEY', param_name: 'k', header_name: 'X-Key' })).toStrictEqual(['', {}])
    expect(sent('api_key', { env_var: 'PROVIDER_REED_KEY' })).toStrictEqual(['?api_key=theirs', {}]); expect(sent('api_key_query', { env_var: 'PROVIDER_REED_KEY', param_name: 'k' })).toStrictEqual(['?k=theirs', {}])
    expect(sent('api_key_header', { env_var: 'PROVIDER_REED_KEY', header_name: 'X-Key' })).toStrictEqual(['', { 'X-Key': 'theirs' }]); expect(sent('api_key_header', { env_var: 'PROVIDER_REED_KEY', header_name: 'X Key: y' })).toStrictEqual(['', {}])
    expect(sent('bearer', { env_var: 'PROVIDER_REED_KEY' })).toStrictEqual(['', { Authorization: 'Bearer theirs' }]); expect(sent('basic', { env_var: 'PROVIDER_REED_KEY' })).toStrictEqual(['', { Authorization: 'Basic ' + Buffer.from('theirs').toString('base64') }])
    expect(sent('none', { env_var: 'PROVIDER_REED_KEY' })).toStrictEqual(['', {}]); expect(sent('bearer', { env_var: 'PROVIDER_NOT_SET' })).toStrictEqual(['', {}])
  })
  it('names', () => { expect(['PROVIDER_REED_KEY', 'ADZUNA_APP_ID', 'provider_x_key', 'MY_PROVIDER_KEY', 'PROVIDER_', 'AB_VIDEO_KEY', 'PROVIDER_XX KEY', null].map(isProviderKeyName)).toStrictEqual([true, true, false, false, false, false, false, false]) })
  it('nowhere else is a setting read by a name that stands in the database', () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(d, e.name)] : []))
    const found = ['lib/adapters', 'lib/ingestion', join('app', 'api')].flatMap(files).filter(f => /process\.env\[/.test(readFileSync(f, 'utf8'))); expect(found).toStrictEqual([])
  })
})

describe('what may be saved of a source', () => {
  it('the values of the nine live sources and of the forms pass', () => {
    expect(providerProblem({ status: 'active', auth_type: 'api_key_query', pagination_style: 'page_number', priority: 50, fetch_interval_minutes: 1440, fetch_offset_minutes: 0, max_pages_per_run: 1, source_score: 0.5, rate_limit_rpm: null, rate_limit_daily: '250', keyword_cursor: 0, request_config: '', auth_config: '{"app_id_env":"ADZUNA_APP_ID","app_key_env":"ADZUNA_APP_KEY"}', field_mapping: { title: 'title' } })).toBeNull()
    expect([providerProblem({}), providerProblem({ status: 'paused' })]).toStrictEqual([null, null])
  })
  it.each<[Row, string]>([
    [{ status: 'off' }, 'state'], [{ auth_type: 'secret' }, 'key'], [{ pagination_style: 'x' }, 'paging'], [{ fetch_interval_minutes: 0 }, 'from 60 to 43,200'], [{ fetch_interval_minutes: -5 }, 'time between'], [{ max_pages_per_run: 9999 }, 'Pages per run'], [{ priority: 'high' }, 'Priority'], [{ priority: 1.5 }, 'Priority'], [{ priority: '' }, 'Priority'], [{ fetch_offset_minutes: ' ' }, 'offset'], [{ source_score: 2 }, 'score'],
    [{ field_mapping: '{"title": ' }, 'field mapping cannot be read'], [{ request_config: '[1]' }, 'request settings'], [{ auth_config: 5 }, 'key settings'], [{ auth_config: { env_var: 'SUPABASE_SECRET_KEY' } }, 'PROVIDER_'], [{ auth_config: '{"app_key_env":"RESEND_API_KEY"}' }, 'PROVIDER_'],
  ])('%j is said', (sent, words) => { expect(providerProblem(sent)).toContain(words) })
  it('the routes use it, say when nothing was there, and keep the database\'s words to themselves', async () => {
    const live = { id: 'p1', slug: 'x', name: 'X', base_url: 'https://x.example', adapter_key: 'generic-rest', status: 'active', auth_type: 'none', provider_type: 'api_rest', keywords: [], country_codes: [], regions: [], platform_tags: ['ab'], auth_config: {}, request_config: {}, field_mapping: {}, notes: null }
    w.row = { ...live }; expect(await call('providers/[slug]/edit', 'PATCH', { field_mapping: '{bad' }, { slug: 'x' })).toMatchObject({ status: 400, body: { ok: false } }); expect(w.writes).toStrictEqual([])
    expect(await call('providers/[slug]/edit', 'PATCH', { priority: 40 }, { slug: 'x' })).toStrictEqual({ status: 200, body: { ok: true } })
    // PA5: only what was sent is written, an emptied text goes, and nothing sent writes nothing.
    expect(w.writes.at(-1)?.patch).toStrictEqual({ priority: 40 }); w.writes.length = 0
    expect((await call('providers/[slug]/edit', 'PATCH', { notes: '', request_config: {} }, { slug: 'x' })).status).toBe(200); expect(w.writes.at(-1)?.patch).toStrictEqual({ notes: null, request_config: {} }); w.writes.length = 0
    expect(await call('providers/[slug]/edit', 'PATCH', {}, { slug: 'x' })).toStrictEqual({ status: 200, body: { ok: true } }); expect(w.writes).toStrictEqual([])
    expect(await call('providers/[slug]/edit', 'PATCH', { priority: null }, { slug: 'x' })).toMatchObject({ status: 400 })
    w.fails = true; expect(await call('providers/[slug]/edit', 'PATCH', { priority: 41 }, { slug: 'x' })).toStrictEqual({ status: 500, body: { ok: false, error: PROVIDER_NOT_SAVED } }); expect(await call('providers', 'PATCH', { slug: 'x', status: 'paused' })).toStrictEqual({ status: 500, body: { error: PROVIDER_NOT_SAVED } })
    expect(await call('providers/create', 'POST', { ...live, slug: 'y' })).toStrictEqual({ status: 500, body: { error: PROVIDER_NOT_SAVED } }); w.fails = false
    expect((await call('providers/create', 'POST', { ...live, slug: 'y', auth_config: { env_var: 'CRON_SECRET' } })).status).toBe(400)
    w.row = null; expect((await call('providers', 'PATCH', { slug: 'x', status: 'paused' })).status).toBe(404)
  })
})

describe('a decision on a listing', () => {
  const job = (extra: Row = {}): Row => ({ id: 'j1', slug: 'a-job', source: 'employer', status: 'pending_approval', title: 'Auditor', company_name: 'Holt Ltd', location_text: 'Leeds', platform: ['ab'], employer_name: 'Ada Holt', employer_email: 'ada@holt.example', manage_token: 't', published_at: null, rejection_reason: null, is_featured: false, ...extra })
  const act = (body: Row) => call('jobs/[id]', 'PATCH', body, { id: 'j1' })
  it('approve: live, told once, and the day is kept', async () => {
    w.row = job(); const done = await act({ action: 'approve' })
    expect(done).toMatchObject({ status: 200, body: { emailed: true } }); expect(w.row).toMatchObject({ status: 'active', decision_emailed_at: done.body.emailedAt }); expect(w.writes[0].where).toStrictEqual([['id', 'j1'], ['status', 'pending_approval']])
    expect(w.mails[0].key).toBe(`job-decision/j1/active/${Date.parse(String(w.row.published_at))}`)
  })
  it('a listing that no longer waits is left as it is, and nobody is written to', async () => {
    for (const status of ['active', 'closed', 'rejected', 'expired']) { w.row = job({ status }); for (const body of [{ action: 'approve' }, { action: 'reject', reason: 'x' }]) expect(await act(body)).toStrictEqual({ status: 409, body: { error: DECISION_WORDS.moved } }); expect(w.row.status).toBe(status) }
    expect(w.mails).toStrictEqual([])
  })
  it('an e-mail that did not go is told, and can be sent later, once', async () => {
    w.answer = { data: null, error: { name: 'rate_limit_exceeded', statusCode: 429 } }
    // A date left by an earlier decision never stands beside a new one that was not told.
    w.row = job({ decision_emailed_at: '2026-11-01T08:00:00Z' }); expect((await act({ action: 'approve' })).body).toMatchObject({ emailed: false }); expect(w.row).toMatchObject({ status: 'active', decision_emailed_at: null }); w.mails.length = 0
    w.row = job({ decision_emailed_at: '2026-11-01T08:00:00Z' })
    expect((await act({ action: 'reject', reason: 'No pay given' })).body).toMatchObject({ emailed: false, emailedAt: null }); expect(w.row).toMatchObject({ status: 'rejected', rejection_reason: 'No pay given' }); expect(w.row.decision_emailed_at).toBeNull()
    w.answer = { data: { id: 'm' }, error: null }; expect((await act({ action: 'tell' })).body).toMatchObject({ emailed: true }); expect(w.mails[1].key).toBe(w.mails[0].key); expect(String(w.mails[1].mail.html)).toContain('No pay given'); expect(w.row.decision_emailed_at).toBeTruthy()
    w.row = job(); expect((await act({ action: 'tell' })).status).toBe(409)
    const before = w.mails.length; w.row = job({ status: 'active', decision_emailed_at: '2026-12-30T10:00:00Z' }); expect(await act({ action: 'tell' })).toMatchObject({ status: 409, body: { error: TOLD_WORDS.already } }); expect(w.mails).toHaveLength(before)
  })
  it('a note that a colleague changed is shown, not replaced (PA4)', async () => {
    w.row = job({ admin_notes: 'theirs' }); expect(await act({ action: 'update_notes', admin_notes: 'mine', was: '' })).toMatchObject({ status: 409, body: { held: 'theirs' } }); expect(w.row.admin_notes).toBe('theirs')
    expect((await act({ action: 'update_notes', admin_notes: 'mine', was: 'theirs' })).status).toBe(200); expect(w.row.admin_notes).toBe('mine')
    expect((await act({ action: 'update_notes', admin_notes: 'mine', was: 'older' })).status).toBe(200)
  })
  it('SM1: a post whose person was erased has nobody to tell', async () => { w.row = job({ employer_email: 'noreply+erased@accountingbody.com' }); expect((await act({ action: 'approve' })).body).toMatchObject({ emailed: false, nobody: true }); expect(w.mails).toStrictEqual([]) })
  it('an imported listing has nobody to tell', async () => { w.row = job({ source: 'adzuna' }); expect((await act({ action: 'approve' })).body).toMatchObject({ emailed: false, nobody: true }); expect(w.mails).toStrictEqual([]) })
  it('a note of the e-mail that could not be kept does not undo the answer', async () => {
    w.row = job({ status: 'active' }); w.fails = true; expect((await act({ action: 'tell' })).body).toMatchObject({ emailed: true }); expect(w.reports).toStrictEqual(['admin job decision not noted'])
  })
})

describe('what to look at twice in a listing', () => {
  const good = { description: 'x'.repeat(300), application_url: 'https://careers.holt.example/1', application_email: null, employer_email: 'ada@holt.example', salary_text: '£40,000', salary_min: 40000, salary_max: 40000, location_text: 'London, UK', location_country: 'United Kingdom' }
  it('nothing, for a plain good one, also on a host beneath the company\'s', () => { expect(listingWarnings(good)).toStrictEqual([]); expect(listingWarnings({ ...good, application_url: 'https://www.holt.example/jobs' })).toStrictEqual([]); expect(listingWarnings({ ...good, application_url: 'https://www.holt.example/jobs', employer_email: 'ada@mail.holt.example' })).toStrictEqual([]); expect(listingWarnings({ ...good, salary_text: null, salary_min: 30000 } as unknown as typeof good)).toStrictEqual([]) })
  it.each<[Partial<typeof good>, string]>([
    [{ application_url: 'https://evil.example/x' }, 'evil.example'], [{ application_url: 'https://notholt.example/x' }, 'notholt.example'], [{ application_url: 'http://holt.example' }, 'http'], [{ application_url: 'javascript:alert(1)' }, 'no web address'], [{ application_url: null as unknown as string }, 'No way to apply'],
    [{ employer_email: 'ada@gmail.com' }, 'private mailbox'], [{ employer_email: 'ada@yahoo.co.uk' }, 'private mailbox'], [{ description: 'Short.' }, 'very short'], [{ description: 'x'.repeat(300) + ' A registration fee of £20 applies.' }, 'never pay'], [{ salary_text: null as unknown as string, salary_min: null as unknown as number, salary_max: null as unknown as number }, 'No pay'],
  ])('%j', (change, words) => { const said = listingWarnings({ ...good, ...change }); expect(said).toHaveLength(1); expect(said[0]).toContain(words) })
  it('the card shows the text, and a listing that waits stands open', () => {
    const page = readFileSync(join(process.cwd(), 'app', folder, 'jobs', 'page.tsx'), 'utf8'); expect(page).toContain("<JobReading job={job} open={job.status === 'pending_approval'} />")
    expect(readFileSync(join(process.cwd(), 'components', folder, 'JobReading.tsx'), 'utf8')).not.toContain('dangerouslySetInnerHTML')
  })
})
