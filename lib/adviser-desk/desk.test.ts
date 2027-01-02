// DS1: the adviser's desk, held from the outside: what may pass of each screen, nothing of a person, the check, and the one approval behind its own switch.
import { existsSync, readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const D = vi.hoisted(() => ({
  door: { open: true, may_approve_jobs: true } as Record<string, unknown> | null, jobs: [] as Record<string, unknown>[], advice: [] as Record<string, unknown>[], acts: 1, fail: '' as string,
  asked: [] as { table: string; columns: string; head: boolean }[], approved: [] as string[], told: [] as string[], queued: [] as unknown[], reports: [] as string[], counts: {} as Record<string, number>, mailed: true, lost: '' as string, shutAfter: 0, doorReads: 0,
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: (name: string) => { D.reports.push(name) } }))
vi.mock('@/lib/content-waiting', () => ({ contentWaiting: async () => ({}), countsOf: () => ({ courseSign: 1, coursePublish: 0, newsSign: null, newsPublish: 0, filmWatch: 0, shelfRead: 2 }) }))
vi.mock('@/lib/providers', () => ({ getAllProviders: async () => [{ health_status: 'down' }, { health_status: 'healthy' }] }))
vi.mock('@/lib/site-settings', () => ({ keysEnding: () => 0 }))
vi.mock('@/lib/indexnow', () => ({ jobIndexNowUrl: (j: { slug: string }) => `u:${j.slug}`, queueIndexNow: (u: unknown) => { D.queued.push(u) } }))
vi.mock('@/lib/tell-employer', () => ({ tellEmployer: async (j: { id: string }) => { D.told.push(j.id); return D.mailed ? { emailed: true, emailedAt: 'x' } : { emailed: false, emailedAt: null, why: 'refused' } } }))
vi.mock('@/lib/jobs', () => ({ JOB_DECIDED_FROM: 'pending_approval', getJobById: async (id: string) => D.jobs.find(x => x.id === id) ?? null, approveJob: async (id: string, notes?: string) => { D.approved.push(notes === undefined ? id : `${id} with notes`); if (D.lost === 'before') throw new Error('down'); const j = D.jobs.find(x => x.id === id && x.status === 'pending_approval'); if (!j) return null; j.status = 'active'; if (D.lost === 'after') throw new Error('no answer'); return j } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => {
  const where: ((r: Record<string, unknown>) => boolean)[] = []; let head = false, insert: Record<string, unknown> | null = null
  const rows = () => (table === 'jobs' ? D.jobs : table === 'adviser_advice' ? D.advice : []).filter(r => where.every(f => f(r)))
  const answer = (one: boolean) => {
    if (D.fail === table) return { data: null, count: null, error: { code: '57014' } }
    if (insert) { const r = { id: `a${D.advice.length}`, at: `2027-01-02T0${D.advice.length}:00:00Z`, ...insert }; D.advice.push(r); return { data: r, error: null } }
    if (head) return { data: null, count: table === 'adviser_acts' ? D.acts : table === 'jobs' ? rows().length : D.counts[table] ?? 0, error: null }
    if (table === 'adviser_door') { D.doorReads += 1; return { data: D.shutAfter > 0 && D.doorReads > D.shutAfter ? { open: true, may_approve_jobs: false } : D.door, error: null } }
    const found = table === 'adviser_advice' ? [...rows()].sort((a, b) => (String(a.at) < String(b.at) ? 1 : -1)) : table === 'jobs' ? rows() : [{ created_at: '2026-12-30T08:00:00Z' }]
    return { data: one ? found[0] ?? null : found, error: null }
  }
  const q: Record<string, unknown> = {
    select: (columns: string, o?: { head?: boolean }) => { D.asked.push({ table, columns, head: o?.head === true }); head = o?.head === true; return q }, insert: (r: Record<string, unknown>) => { insert = r; return q },
    lt: () => q,
    eq: (c: string, v: unknown) => { if (['jobs', 'adviser_advice'].includes(table)) where.push(r => r[c] === v); return q }, neq: (c: string, v: unknown) => { if (table === 'jobs') where.push(r => r[c] !== v); return q },
    in: (c: string, v: unknown[]) => { if (['jobs', 'adviser_advice'].includes(table)) where.push(r => v.includes(r[c])); return q },
    maybeSingle: async () => answer(true), single: async () => answer(true), then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(answer(false)).then(ok, no),
  }
  for (const same of ['gte', 'or', 'order', 'limit', 'is', 'not']) q[same] = () => q
  return q
} }) }))
import { DOOR_ACTS, doorRequestOf, toolRequestOf } from '@/lib/adviser-door/door'
import { ERASED_EMAIL } from '@/lib/erased-person'
import { withoutPeople } from '@/lib/job-strip'
import { getAdminPath } from '@/lib/middleware-logic'
import { WAITING_TABLE } from '@/lib/waiting-counts'
import { CLOSED_ROUTES, DESK_ACCESS, PEOPLE_TABLES, ROUTE_SCREEN, TOOL_SCREENS } from './access'
import { DESK_LIMITS, deskForTheDoor, isChecked } from './desk'
import { LISTING_COLUMNS, listingForDesk, listingMark, listingStops, ownNameFirm, type DeskRow } from './listing'
import { isSealKey, sealFor, type Sealed } from './seal'
import { CHECK_POINTS, CHECK_POINT_NAMES, DESK_WORDING as W } from './wording'

const ID = '11111111-2222-4333-8444-555555555555'
/** A listing with a person in every place where one can stand. */
const LISTING = {
  id: ID, source: 'employer', status: 'pending_approval', created_at: '2027-01-01T20:00:00Z', slug: 'senior-auditor-x1',
  title: 'Senior Auditor', company_name: 'Example Audit Ltd', company_domain: null, employer_company: 'Example Audit Ltd',
  description: 'We look for a senior auditor in Leeds, £45,000 - £52,000 a year, from 01/02/2027. Report to Maria Keller. Questions: Ms Hannah Brook, hannah.brook@example-audit.test or 0113 496 0000 (+44 113 496 0001). You lead audits of firms with 50 to 250 people and sign off files.',
  location_text: 'Leeds, United Kingdom', location_city: 'Leeds', location_country: 'United Kingdom', location_remote: false, salary_text: '£45,000 - £52,000', salary_min: 45000, salary_max: 52000, salary_currency: 'GBP',
  employment_type: 'permanent', seniority_level: 'senior', category: 'audit', qualifications_required: ['ACCA'], skills_required: ['IFRS'], skills_nice_to_have: [], platform: ['ab'], apply_method: 'external',
  application_url: 'https://careers.example-audit.test/apply/42?ref=hbrook', application_email: 'people.desk@example-audit.test',
  employer_email: 'zoltan.ferencz@example-audit.test', employer_name: 'Zoltan Ferencz', employer_phone: '07700 900123', manage_token: 'tok-SECRET-1', admin_notes: 'a note of ours', rejection_reason: null, payment_status: 'free', stripe_session_id: 'cs_SECRET', price_paid_pence: null,
}
const row = (more: Row = {}) => ({ ...LISTING, ...more }) as unknown as DeskRow & Row
const PRIVATE = ['zoltan', 'ferencz', 'hannah', 'brook', 'keller', '07700', '900123', '496 0000', '496 0001', 'people.desk', 'tok-SECRET', 'cs_SECRET', 'a note of ours', 'hbrook']
const lines = (ok: 'yes' | 'no' | 'unsure' = 'yes') => CHECK_POINT_NAMES.map(point => ({ point, ok, line: 'Seen on the company\'s own site.' }))
const ask = async (body: Row) => { const res = await deskForTheDoor(new NextRequest('http://door.invalid/desk', { method: 'POST', body: JSON.stringify(body) })); return { status: res.status, body: await res.json() as Row } }
const advise = async (more: Row = {}) => ask({ action: 'advise', id: ID, mark: await listingMark(D.jobs[0] as unknown as DeskRow), verdict: 'approve', reason: 'A real firm with this very post on its own site.', checked: lines(), ...more })
const approve = async (more: Row = {}) => ask({ action: 'approve', id: ID, mark: await listingMark(D.jobs[0] as unknown as DeskRow), ...more })
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); Object.assign(D, { door: { open: true, may_approve_jobs: true }, jobs: [{ ...LISTING }], advice: [], acts: 1, fail: '', asked: [], approved: [], told: [], queued: [], reports: [], counts: {}, mailed: true, lost: '', shutAfter: 0, doorReads: 0 }) })

describe('what may pass of the team\'s area: one list for every screen', () => {
  const at = join(process.cwd(), 'app', getAdminPath()), api = join(process.cwd(), 'app', 'api', getAdminPath())
  const folders = (d: string) => readdirSync(d).filter(n => statSync(join(d, n)).isDirectory()).sort()
  it('every screen has its line, and every line its screen', () => {
    expect(Object.keys(DESK_ACCESS).sort()).toEqual(['', ...folders(at)]); expect(existsSync(join(at, 'page.tsx'))).toBe(true)
    for (const [screen, a] of Object.entries(DESK_ACCESS)) expect([screen, ['open', 'totals', 'closed'].includes(a.mark), a.name.length > 2, a.may.length > 5, a.never.length > 5]).toEqual([screen, true, true, true, true])
  })
  it('every route belongs to a screen of the list, or is closed', () => {
    for (const route of folders(api)) expect([route, route in DESK_ACCESS || ROUTE_SCREEN[route] in DESK_ACCESS || (CLOSED_ROUTES as readonly string[]).includes(route)]).toEqual([route, true])
    expect(Object.keys(ROUTE_SCREEN).filter(r => !folders(api).includes(r))).toEqual([])
  })
  it('the screens of people give numbers at most; personal data and the switches are closed', () => {
    for (const screen of ['', 'candidates', 'employers', 'jobs-firms', 'submissions', 'subscribers', 'recycle-bin']) expect([screen, DESK_ACCESS[screen].mark]).toEqual([screen, 'totals'])
    expect(DESK_ACCESS['personal-data'].mark).toBe('closed'); expect(CLOSED_ROUTES).toEqual(['adviser-door'])
  })
  it('no act of the door works on a closed screen, and every tool of the door says on which screens it works', () => {
    const tools = new Set(DOOR_ACTS.map(a => toolRequestOf({ act: a, course: ID, fields: {} }).tool))
    expect([...tools].sort()).toEqual(Object.keys(TOOL_SCREENS).sort())
    for (const screens of Object.values(TOOL_SCREENS)) for (const s of screens) expect([s, DESK_ACCESS[s]?.mark === 'open' || s === '']).toEqual([s, true])
  })
  it('the desk has these acts and no other: nothing that refuses, closes, features, deletes, pays, writes to a person or turns a switch', () => {
    expect(DOOR_ACTS.filter(a => a.startsWith('desk.'))).toEqual(['desk.read', 'desk.listing', 'desk.advise', 'desk.approve', 'desk.totals', 'desk.list', 'desk.item', 'desk.note', 'desk.notes'])
    for (const act of ['reject', 'close', 'expire', 'feature', 'toggle_featured', 'update_notes', 'delete', 'remove', 'tell', 'pay', 'open', 'switch', 'person', 'constructor']) expect([act, doorRequestOf({ act: `desk.${act}`, id: ID, mark: 'a'.repeat(32) })]).toEqual([act, null])
  })
})

describe('nothing of a person passes', () => {
  it('the columns the desk reads are a fixed list: no key, no payment, no note', () => {
    const columns = LISTING_COLUMNS.split(', ')
    for (const never of ['manage_token', 'admin_notes', 'rejection_reason', 'stripe_session_id', 'stripe_payment_intent_id', 'payment_status', 'price_paid_pence', 'employer_brief_id', '*']) expect(columns).not.toContain(never)
  })
  it('a listing is shown whole but for its people: the sender and everybody its words name', async () => {
    const shown = JSON.stringify(await listingForDesk(row()))
    for (const word of PRIVATE) expect([word, shown.toLowerCase().includes(word.toLowerCase())]).toEqual([word, false])
    expect(await listingForDesk(row())).toMatchObject({ id: ID, title: 'Senior Auditor', company: 'Example Audit Ltd', place: 'Leeds, United Kingdom', pay: { text: '£45,000 - £52,000', from: 45000, to: 52000, currency: 'GBP' },
      apply: { by: 'external', host: 'careers.example-audit.test', path: '/apply/42', mailbox: 'example-audit.test' }, sender: { domain: 'example-audit.test', private: false, sameAsApply: true, phoneGiven: true }, stops: [] })
    const text = String((await listingForDesk(row())).description)
    for (const kept of ['senior auditor in Leeds', '£45,000 - £52,000 a year', '01/02/2027', '50 to 250 people', 'Report to [removed]']) expect(text).toContain(kept)
  })
  it('the same holds for both reading acts from end to end, and the other kinds are numbers and days alone', async () => {
    D.counts = { help_requests: 3, contact_submissions: 0, employer_briefs: 1, job_seeker_registrations: 2, firms_applications: 0, scholarships: 0 }
    const all = await ask({ action: 'read' }), one = await ask({ action: 'listing', id: ID })
    expect([all.status, one.status]).toEqual([200, 200])
    for (const word of PRIVATE) expect([word, JSON.stringify([all, one]).toLowerCase().includes(word.toLowerCase())]).toEqual([word, false])
    for (const w of all.body.waiting as Row[]) expect(Object.keys(w).sort()).toEqual(['count', 'since', 'what'])
    expect(all.body.waiting).toContainEqual({ what: 'help requests on Accounting Body', count: 3, since: '2026-12-30T08:00:00Z' }); expect(all.body.waiting).toContainEqual({ what: 'news items to read and sign', count: null, since: null }); expect(all.body.waiting).toContainEqual({ what: 'job provider is down', count: 1, since: null })
    expect((all.body.waiting as Row[]).some(w => w.count === 0)).toBe(false)
    expect(all.body).toMatchObject({ mayApprove: true, listings: [{ id: ID, title: 'Senior Auditor', company: 'Example Audit Ltd', check: null }] })
    for (const a of D.asked.filter(x => (PEOPLE_TABLES as readonly string[]).includes(x.table))) expect([a.table, a.head || a.columns === 'created_at']).toEqual([a.table, true])
    expect(Object.values(WAITING_TABLE).filter(t => !['jobs', 'scholarships', 'newsletter_sends'].includes(t)).every(t => (PEOPLE_TABLES as readonly string[]).includes(t))).toBe(true)
  })
  it('a number that cannot be read is said to be unknown, never nothing', async () => {
    D.fail = 'help_requests'; const all = await ask({ action: 'read' })
    expect(all.body.waiting).toContainEqual({ what: 'help requests on EthioTax', count: null, since: null }); expect(D.reports).toContain('admin desk number not read')
  })
  it('somebody who works under his own name: the listing is not shown at all, and cannot be approved', async () => {
    const own = { company_name: 'Zoltan Ferencz Bookkeeping', employer_company: 'Zoltan Ferencz Bookkeeping' }
    expect([ownNameFirm(row(own)), ownNameFirm(row({ company_name: 'Ferencz Audit Ltd', employer_company: 'Ferencz Audit Ltd' })), ownNameFirm(row()), ownNameFirm(row({ employer_name: 'HR Team', company_name: 'Team Books' })), ownNameFirm(row({ employer_name: 'Abebe', company_name: 'Abebe Books', employer_company: '' }))]).toEqual([true, false, false, false, true])
    expect(Object.keys(await listingForDesk(row(own))).sort()).toEqual(['held', 'id', 'mark'])
    D.jobs = [{ ...LISTING, ...own }]; const all = await ask({ action: 'read' }); expect(JSON.stringify(all.body)).not.toMatch(/Ferencz|Senior Auditor/); expect(JSON.stringify((await ask({ action: 'listing', id: ID })).body)).not.toMatch(/Ferencz|Leeds/)
    expect((await advise()).status).toBe(409); expect(listingStops(row(own))).toEqual([W.held])
  })
  it('the general rule for words: addresses, numbers and named people go; sums, years, days and roles stay', () => {
    for (const [given, left] of [
      ['Write to jobs@firm.co.uk. We reply.', 'Write to [removed]. We reply.'], ['cv (at) firm (dot) com', '[removed]'], ['anna at firm dot com', '[removed]'], ['Ring 0911 23 45 67 today', 'Ring [removed] today'], ['WhatsApp: +251-911-234567', 'WhatsApp: [removed]'], ['Tel. 555-1234', 'Tel. [removed]'],
      ['See linkedin.com/in/some-one now', 'See [removed] now'], ['See netflix.com/jobs', 'See netflix.com/jobs'], ['Ato Kebede Alemu leads', '[removed] leads'], ['Contact Jane Smith today', 'Contact [removed] today'], ['our Finance Director, Jane O’Neill, decides', 'our Finance Director, [removed], decides'],
      ['You report to the Finance Director', 'You report to the Finance Director'], ['Contact Human Resources', 'Contact Human Resources'], ['30000 - 35000 a year', '30000 - 35000 a year'], ['in 2026 - 2027', 'in 2026 - 2027'], ['by 01/02/2027 or 2027-02-01', 'by 01/02/2027 or 2027-02-01'], ['£45,000 to £52,000', '£45,000 to £52,000'], ['IFRS 15, 16 and 18', 'IFRS 15, 16 and 18'],
    ]) expect(withoutPeople(given)).toBe(left)
    expect(withoutPeople('Ask Ferencz or abc@d.test', { name: 'Zoltan Ferencz', email: 'abc@d.test' })).toBe('Ask [removed] or [removed]')
    expect(withoutPeople('Abebe answers', { name: 'Abebe' })).toBe('[removed] answers')
  })
  it('DS2: what the reading of DS1 found: a profile as the place to apply, a name and a role in one breath, a name with a role behind it, a number in the firm\'s field', async () => {
    for (const url of ['https://www.linkedin.com/in/hannah-brook', 'https://uk.linkedin.com/in/hannah-brook/', 'https://t.me/hannahbrook']) expect([url, (await listingForDesk(row({ application_url: url }))).apply]).toEqual([url, expect.objectContaining({ path: '[removed]' })])
    const breath = { employer_name: 'Zoltan Ferencz HR Manager' }; expect(JSON.stringify(await listingForDesk(row({ ...breath, description: 'Zoltan leads the team. Ask ferencz. The HR Manager decides.' })))).not.toMatch(/zoltan|ferencz/i)
    expect(String((await listingForDesk(row({ ...breath, description: 'The HR Manager decides.' }))).description)).toBe('The HR Manager decides.')
    expect([ownNameFirm(row({ ...breath, company_name: 'Zoltan Ferencz Accounting', employer_company: '' })), ownNameFirm(row({ employer_name: 'Finance Director', company_name: 'Finance Books', employer_company: '' }))]).toEqual([true, false])
    for (const [given, left] of [['Report to Jane Smith Finance Manager today', 'Report to [removed] Finance Manager today'], ['Report to Group Finance Director', 'Report to Group Finance Director'], ['Contact Jane Smith Accounting', 'Contact [removed] Accounting'], ['Contact HR Manager Jane Smith today', 'Contact HR Manager [removed] today'], ['Ask for Tax Partner Jane Smith Audit Department', 'Ask for Tax Partner [removed] Audit Department'], ['Contact Leeds Office', 'Contact Leeds Office']]) expect(withoutPeople(given)).toBe(left)
    expect(await listingForDesk(row({ company_name: 'Example Audit Ltd 0113 496 0000', employer_company: 'x@y.test' }))).toMatchObject({ company: 'Example Audit Ltd [removed]', companySaid: '[removed]' })
  })
  it('MA1: a name without a capital letter, or in a script that has none, is a name all the same', async () => {
    for (const [name, company, text] of [['jane smith', 'jane smith', 'Ask Jane about it.'], ['ዘላለም ከበደ', 'ዘላለም አካውንቲንግ', 'ጥያቄ ካለ ከበደ'], ['jane smith', 'Smith Books', 'x']]) { const r = row({ employer_name: name, company_name: company, employer_company: '', description: text }); expect([name, ownNameFirm(r), Object.keys(await listingForDesk(r)).sort()]).toEqual([name, true, ['held', 'id', 'mark']]) }
    expect(String((await listingForDesk(row({ employer_name: 'jane smith', description: 'Ask Jane about it. ከበደ' }))).description)).toBe('Ask [removed] about it. ከበደ')
    expect(ownNameFirm(row({ employer_name: 'hr team', company_name: 'team books', employer_company: '' }))).toBe(false)
    expect((await listingForDesk(row({ application_url: 'https://m.facebook.com/jane.smith' }))).apply).toMatchObject({ path: '[removed]' })
  })
  it('DS2: a check does not name the sender, whom only the site knows; the firm may be named', async () => {
    expect((await advise({ reason: 'The site shows that Ferencz runs this firm.' })).body.error).toBe(W.person); expect((await advise({ reason: 'Example Audit Ltd stands on the public register.' })).status).toBe(201)
  })
  it('a written check holds no address, number or named person either', async () => {
    for (const reason of ['I rang 0113 496 0000 and they said yes.', 'The mail zoltan@example.test is theirs.', 'Ms Hannah Brook said it is real.']) expect(await advise({ reason })).toEqual({ status: 409, body: { error: W.person } })
    expect((await advise({ checked: lines().map((l, i) => (i === 3 ? { ...l, line: 'Ask at boss@firm.test.' } : l)) })).body.error).toBe(W.person); expect(D.advice).toEqual([])
  })
})

describe('the answer is sealed for the adviser alone', () => {
  const bytes = (t: string) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), curve = { name: 'ECDH', namedCurve: 'P-256' } as const
  const pair = async () => { const k = await crypto.subtle.generateKey(curve, false, ['deriveBits']); return { k, pub: btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') } }
  const opened = async (s: Sealed, k: CryptoKeyPair, name: string) => {
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', bytes(s.key), curve, false, []) }, k.privateKey, 256)
    const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: bytes(s.salt), info: new TextEncoder().encode('accountingbody adviser desk v1') }, await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['decrypt'])
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(s.iv), additionalData: new TextEncoder().encode(name) }, key, bytes(s.text)))) as unknown
  }
  it('the right key opens it; another key, another name or a changed sign does not; nothing readable stands outside', async () => {
    const mine = await pair(), other = await pair(), s = await sealFor(mine.pub, 'r1', { title: 'Senior Auditor £' })
    expect(await opened(s, mine.k, 'r1')).toEqual({ title: 'Senior Auditor £' }); expect(JSON.stringify(s)).not.toContain('Auditor')
    await expect(opened(s, other.k, 'r1')).rejects.toThrow(); await expect(opened(s, mine.k, 'r2')).rejects.toThrow(); await expect(opened({ ...s, text: (s.text[0] === 'A' ? 'B' : 'A') + s.text.slice(1) }, mine.k, 'r1')).rejects.toThrow()
    expect((await sealFor(mine.pub, 'r1', 1)).key).not.toBe(s.key)
  })
  it('only the form of such a key is taken, and a point that is none is refused', async () => {
    expect(isSealKey((await pair()).pub)).toBe(true); for (const bad of [undefined, '', 'x', 'B'.repeat(86), `A${'B'.repeat(86)}`, `B${'='.repeat(86)}`, 7]) expect(isSealKey(bad)).toBe(false)
    await expect(sealFor(`B${'A'.repeat(86)}`, 'r1', {})).rejects.toThrow()
  })
})

describe('the check beside a listing', () => {
  it('eight points, each once, in their order, each with its own line; nothing more', () => {
    expect(Object.keys(CHECK_POINTS)).toHaveLength(8); expect(isChecked(lines())).toBe(true)
    for (const bad of [null, {}, [], lines().slice(1), [...lines()].reverse(), [...lines(), lines()[0]], lines().map(l => ({ ...l, ok: true })), lines().map(l => ({ ...l, line: ' ' })), lines().map(l => ({ ...l, line: 'x'.repeat(DESK_LIMITS.line + 1) })), lines().map(l => ({ ...l, more: 1 }))]) expect(isChecked(bad)).toBe(false)
  })
  it('it is written beside the listing and changes nothing else', async () => {
    const mark = await listingMark(row()); expect(await advise({ verdict: 'ask', checked: lines('unsure') })).toMatchObject({ status: 201, body: { verdict: 'ask' } })
    expect(D.advice).toHaveLength(1); expect(D.advice[0]).toMatchObject({ kind: 'job', item_id: ID, mark, verdict: 'ask' }); expect([D.jobs[0].status, D.approved, D.told, D.queued]).toEqual(['pending_approval', [], [], []])
    expect((await ask({ action: 'listing', id: ID })).body).toMatchObject({ check: { verdict: 'ask', mark } })
  })
  it('"approve" needs eight times yes, and a listing that the site\'s own stops let through', async () => {
    for (const ok of ['no', 'unsure'] as const) expect((await advise({ checked: lines().map((l, i) => (i === 7 ? { ...l, ok } : l)) })).body.error).toBe(W.notAllYes)
    for (const [more, stop] of [[{ employer_email: 'firm@gmail.com' }, W.stopMailbox], [{ employer_email: ERASED_EMAIL }, W.stopPerson], [{ employer_email: '' }, W.stopPerson], [{ description: 'You pay a training fee first.' }, W.stopFee], [{ application_url: 'javascript:alert(1)' }, W.stopAddress]] as [Row, string][]) {
      D.jobs = [{ ...LISTING, ...more }]; expect(await advise()).toEqual({ status: 409, body: { error: W.stops, stops: [stop] } }); expect((await advise({ verdict: 'ask' })).status).toBe(201)
    }
  })
  it('not of a job board\'s listing, a decided one, one that is not there, or one that was changed since it was read', async () => {
    const mark = await listingMark(row())
    for (const [more, status, error] of [[{ source: 'reed' }, 409, W.notEmployer], [{ status: 'active' }, 409, W.decided], [{ status: 'rejected' }, 409, W.decided], [{ id: 'x' }, 404, W.gone], [{ description: `${LISTING.description} And more.` }, 409, W.moved], [{ employer_email: 'another@example-audit.test' }, 409, W.moved]] as [Row, number, string][]) {
      D.jobs = [{ ...LISTING, ...more }]; expect([error, await advise({ mark })]).toEqual([error, { status, body: { error } }])
    }
    expect(D.advice).toEqual([])
  })
})

describe('the one approval', () => {
  it('a genuine listing, checked with eight times yes: it goes live as by the owner\'s button, and the employer is told once', async () => {
    await advise(); expect(await approve()).toEqual({ status: 200, body: { state: 'approved, and the employer was told', page: '/jobs/senior-auditor-x1', told: true, why: null } })
    expect([D.approved, D.told, D.queued]).toEqual([[ID], [ID], [['u:senior-auditor-x1']]])
    expect((await approve()).body.error).toBe(W.decided); expect(D.told).toEqual([ID])
  })
  it('a letter that did not go out is said', async () => { D.mailed = false; await advise(); expect((await approve()).body).toMatchObject({ state: 'approved; the employer was not told', told: false, why: 'refused' }) })
  it('the second switch off, or on with the door closed, or no switch at all: nothing is approved and nobody is told', async () => {
    await advise()
    for (const door of [{ open: true, may_approve_jobs: false }, { open: false, may_approve_jobs: true }, { open: true }, { open: true, may_approve_jobs: 'yes' }, null]) { D.door = door; expect((await approve()).body.error).toBe(W.switchOff) }
    D.fail = 'adviser_door'; expect(await approve()).toEqual({ status: 500, body: { error: W.wrong } }); expect([D.approved, D.told, D.jobs[0].status]).toEqual([[], [], 'pending_approval'])
  })
  it('without a check, with an older one of another text, or when the newest says "ask" or "reject": nothing', async () => {
    expect((await approve()).body.error).toBe(W.noAdvice)
    await advise(); await advise({ verdict: 'ask' }); expect((await approve()).body.error).toBe(W.noAdvice)
    await advise(); await advise({ verdict: 'reject' }); expect((await approve()).body.error).toBe(W.noAdvice)
    D.advice = []; await advise(); D.jobs[0].title = 'Senior Auditor (new)'; expect((await approve()).body.error).toBe(W.noAdvice); expect((await approve({ mark: await listingMark(row()) })).body.error).toBe(W.moved)
    D.jobs = [{ ...LISTING }]; D.advice = [{ ...D.advice[0], checked: [] }]; expect((await approve()).body.error).toBe(W.noAdvice); D.advice = [{ ...D.advice[0], checked: lines().map((l, i) => (i === 0 ? { ...l, ok: 'no' } : l)) }]; expect((await approve()).body.error).toBe(W.noAdvice)
    expect(D.approved).toEqual([])
  })
  it('a check of another listing approves nothing', async () => { await advise(); D.advice[0].item_id = 'other'; expect((await approve()).body.error).toBe(W.noAdvice) })
  it('a job board\'s listing, a decided one and a stopped one stay as they are, whatever a check says', async () => {
    await advise(); const mark = String(D.advice[0].mark)
    for (const [more, error] of [[{ source: 'reed' }, W.notEmployer], [{ status: 'expired' }, W.decided]] as [Row, string][]) { D.jobs = [{ ...LISTING, ...more }]; expect((await approve({ mark })).body.error).toBe(error) }
    D.jobs = [{ ...LISTING, employer_email: 'firm@gmail.com' }]; D.advice[0].mark = await listingMark(D.jobs[0] as unknown as DeskRow); expect((await approve()).body).toEqual({ error: W.stops, stops: [W.stopMailbox] }); expect(D.approved).toEqual([])
  })
  it('DS2: the switch turned off in the last moment stops it', async () => { await advise(); D.shutAfter = 1; expect((await approve()).body.error).toBe(W.switchOff); expect([D.approved, D.told]).toEqual([[], []]) })
  it('DS2: an answer that was lost after the write: the employer is told all the same; lost before it: nothing was done', async () => {
    await advise(); D.lost = 'after'; expect((await approve()).body).toMatchObject({ told: true }); expect([D.told, D.reports]).toEqual([[ID], ['admin desk approval answer lost']])
    D.jobs = [{ ...LISTING }]; D.told = []; D.lost = 'before'; expect((await approve()).status).toBe(500); expect([D.told, D.jobs[0].status]).toEqual([[], 'pending_approval'])
  })
  it('DS2: more private mailboxes are known, and a fee is seen in the lists too', () => {
    for (const email of ['a@msn.com', 'a@me.com', 'a@yandex.com', 'a@pm.me', 'a@btinternet.com', 'a@yahoo.co.uk', 'a@sky.com', 'a@web.de']) expect([email, listingStops(row({ employer_email: email }))]).toEqual([email, [W.stopMailbox]])
    for (const email of ['a@messenger.com', 'a@home.org', 'a@website.co.uk', 'a@acme.com', 'a@bluesky.com']) expect([email, listingStops(row({ employer_email: email }))]).toEqual([email, []])
    expect(listingStops(row({ skills_required: ['IFRS', 'Pay a deposit before the start'] }))).toEqual([W.stopFee])
  })
  it('five within a day; the sixth waits for the owner; a count that cannot be read approves nothing', async () => {
    await advise(); D.acts = DESK_LIMITS.approvals + 1; expect((await approve()).body.error).toBe(W.enough); D.fail = 'adviser_acts'; expect((await approve()).status).toBe(500); expect(D.approved).toEqual([])
    D.fail = ''; D.acts = DESK_LIMITS.approvals; expect((await approve()).status).toBe(200); expect(DESK_LIMITS.approvals).toBe(5)
  })
  it('an act that is none, and a body that is none, do nothing', async () => {
    for (const action of ['reject', 'constructor', '', undefined]) expect((await ask({ action, id: ID })).status).toBe(400)
    expect((await deskForTheDoor(new NextRequest('http://door.invalid/desk', { method: 'POST', body: 'x' }))).status).toBe(500)
  })
})

describe('migration 0091', () => {
  const sql = readFileSync(join(process.cwd(), 'migrations', '0091_adviser_desk.sql'), 'utf8'), code = sql.split('\n').filter(l => !l.trimStart().startsWith('--')).join('\n')
  it('names every act of the door up to DS1 and "refused", and no other; the second switch starts off; a check is written once', () => {
    const list = /adviser_acts_act CHECK \(act IN \(([\s\S]*?)\)\);/.exec(code)![1]
    expect([...list.matchAll(/'([a-z.]+)'/g)].map(m => m[1]).sort()).toEqual([...DOOR_ACTS.filter(a => !['desk.totals', 'desk.list', 'desk.item', 'desk.note', 'desk.notes'].includes(a)), 'refused'].sort())
    expect(code).toContain('ADD COLUMN may_approve_jobs boolean NOT NULL DEFAULT false'); expect(code).toContain('GRANT SELECT, INSERT ON TABLE public.adviser_advice TO service_role;'); expect(code).not.toMatch(/GRANT[^;]*(UPDATE|DELETE|ALL)|DROP TABLE|DROP COLUMN|TRUNCATE|\nDELETE|\nUPDATE/)
  })
})

describe('what md1\'s reading found (CA1)', () => {
  it('a role and its place are no person, two spaces change nothing, small words of a name field are no name', async () => {
    const { withoutPeople, ownWords } = await import('../job-strip')
    for (const same of ['Contact: Finance Manager Addis Ababa', 'Contact: Finance  Manager', 'Report to: Head of Finance', 'Contact: HR  Manager  New York']) expect([same, withoutPeople(same)]).toEqual([same, same])
    for (const [given, name] of [['Contact: HR Manager Jane Smith', 'Jane'], ['Contact: Jane  Smith  HR Manager', 'Smith'], ['Contact: HR Manager  Abebe Kebede  Addis', 'Abebe']]) { const out = withoutPeople(given); expect([given, out.includes(name), /Manager/.test(out)]).toEqual([given, false, true]) }
    expect(ownWords('Jane from Selam')).toEqual(['Jane', 'Selam']); expect(ownWords('jane smith')).toEqual(['jane', 'smith']); expect(withoutPeople('We pay from 900 to 1,200 and ask Jane.', { name: 'Jane from Selam' })).toContain('We pay from 900 to 1,200')
  })
})
