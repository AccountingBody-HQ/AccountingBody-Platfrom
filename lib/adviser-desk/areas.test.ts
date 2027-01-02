// DS2: the open screens through the adviser's desk, held from the outside: named columns alone, no person, no key, and a note that changes nothing.
import { readFileSync } from 'fs'
import { join } from 'path'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const D = vi.hoisted(() => ({ rows: {} as Record<string, Record<string, unknown>[]>, fail: '', asked: [] as { table: string; columns: string; head: boolean; where: unknown[][] }[], changed: [] as { table: string; change: Record<string, unknown> }[], reports: [] as string[] }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (name: string) => { D.reports.push(name) } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => {
  const ask = { table, columns: '', head: false, where: [] as unknown[][] }; let insert: Record<string, unknown> | null = null, update: Record<string, unknown> | null = null, cut: [number, number] = [0, 999]
  const answer = (one: boolean) => {
    if (D.fail === `${table} past` && cut[0] > 0) return { data: null, count: null, error: { code: 'PGRST103' } }
    if (D.fail === table) return { data: null, count: null, error: { code: '57014' } }
    const all = (D.rows[table] ??= [])
    if (insert) { const r = { id: `n${all.length}`, done_at: null, ...insert }; all.push(r); D.changed.push({ table, change: insert }); return { data: r, error: null } }
    const found = all.filter(r => ask.where.every(([how, c, v]) => how === 'eq' || how === 'is' ? (r[String(c)] ?? null) === v : how === 'ilike' ? String(r[String(c)]).toLowerCase().includes(String(v).replace(/^%|%$/g, '').replace(/\\(.)/g, '$1').toLowerCase()) : true))
    if (update) { for (const r of found) Object.assign(r, update); D.changed.push({ table, change: update }); return { data: found.map(r => ({ id: r.id })), error: null } }
    // Only what was asked for comes back, as from the real database.
    const shown = found.map(r => Object.fromEntries(ask.columns.split(', ').map(c => [c, r[c] ?? null]))).slice(cut[0], cut[1] + 1)
    return { data: ask.head ? null : one ? shown[0] ?? null : shown, count: found.length, error: null }
  }
  const q: Record<string, unknown> = {
    select: (columns: string, o?: { head?: boolean }) => { if (!insert && !update) { Object.assign(ask, { columns, head: o?.head === true }); D.asked.push(ask) } return q }, insert: (r: Row) => { insert = r; return q }, update: (r: Row) => { update = r; return q }, range: (a: number, b: number) => { cut = [a, b]; return q },
    maybeSingle: async () => answer(true), single: async () => answer(true), then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(answer(false)).then(ok, no),
  }
  for (const how of ['eq', 'is', 'ilike', 'or']) q[how] = (c: string, v: unknown) => { ask.where.push([how, c, v]); return q }
  for (const same of ['order', 'limit']) q[same] = () => q
  return q
} }) }))
import { doorRequestOf } from '@/lib/adviser-door/door'
import { DESK_ACCESS, PEOPLE_TABLES, TOOL_SCREENS } from './access'
import { DESK_AREAS, DESK_AREA_NAMES, NEVER_COLUMNS, withoutAddresses } from './areas'
import { deskForTheDoor } from './desk'
import { NOTE_LIMITS, openNotes, putNoteAway } from './notes'
import { DESK_WORDING as W, NOTES_CARD } from './wording'

const ID = '11111111-2222-4333-8444-555555555555', SEAL = `B${'A'.repeat(86)}`
const ask = async (body: Row) => { const res = await deskForTheDoor(new NextRequest('http://door.invalid/desk', { method: 'POST', body: JSON.stringify(body) })); return { status: res.status, body: await res.json() as Row } }
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); Object.assign(D, { fail: '', asked: [], changed: [], reports: [], rows: {
  articles: [{ id: ID, title: 'Accruals 100% clear', slug: 'accruals', status: 'draft', content: '<p>Text</p>', author_name: 'A Person' }, { id: 'b', title: 'Cash', status: 'published' }],
  job_providers: [{ id: ID, slug: 'a-source', name: 'A source', auth_config: { key: 'SECRET-KEY' }, request_config: { k: 'SECRET-KEY' }, base_url: 'https://x.test?key=SECRET-KEY', notes: 'our note' }],
  provider_errors: [{ provider_id: ID, error_type: 'http', error_code: '403', error_message: 'GET https://api.x.test/v1/jobs?app_id=77&app_key=SECRET-KEY gave 403', raw_job_data: { email: 'a@b.test' } }],
  provider_runs: [{ provider_id: ID, status: 'failed', error_message: 'refused: app_key=SECRET-KEY' }],
  job_seeker_registrations: [{ id: 'p', full_name: 'A Candidate', email: 'c@d.test' }], email_subscribers: [{ id: 's', platform: 'ab', status: 'subscribed', email: 'reader@d.test' }], admin_recycle_bin: [{ id: 'r', kind: 'article', label: 'A Candidate' }, { id: 'r2', kind: 'article', label: 'x' }],
} }) })

describe('the open screens: named columns and no other', () => {
  it('no area names a column of the closed list, every one is of an open screen, and the desk says so of each', () => {
    for (const [name, a] of Object.entries(DESK_AREAS)) {
      const columns = [...a.list, ...a.item, ...('parts' in a ? a.parts.flatMap(p => [...p.columns]) : [])] as string[]
      expect([name, columns.filter(c => NEVER_COLUMNS.test(c) || !/^[a-z_]+$/.test(c))]).toEqual([name, []]); expect([name, DESK_ACCESS[a.screen].mark, TOOL_SCREENS.desk.includes(a.screen)]).toEqual([name, 'open', true])
      expect([name, (PEOPLE_TABLES as readonly string[]).includes(a.table)]).toEqual([name, false]); expect(a.list[0]).toBe('id'); expect(a.list as readonly string[]).toContain(a.title)
    }
    for (const never of ['author_name', 'auth_config', 'request_config', 'base_url', 'published_signoff', 'raw_job_data', 'employer_phone', 'manage_token', 'email']) expect([never, NEVER_COLUMNS.test(never)]).toEqual([never, true])
  })
  it('a list: fifty of an area, and what is searched is taken as it is written', async () => {
    const all = await ask({ action: 'list', area: 'articles', offset: 0, find: '' }); expect(all).toMatchObject({ status: 200, body: { area: 'articles', total: 2 } }); expect(JSON.stringify(all.body)).not.toMatch(/A Person|<p>Text/)
    expect((await ask({ action: 'list', area: 'articles', offset: 0, find: '100%' })).body).toMatchObject({ total: 1 }); expect(D.asked.at(-1)?.where).toContainEqual(['ilike', 'title', '%100\\%%'])
    D.fail = 'articles past'; expect((await ask({ action: 'list', area: 'articles', offset: 50, find: '' })).body).toMatchObject({ total: 2, items: [] })
    D.fail = 'articles'; expect(await ask({ action: 'list', area: 'articles', offset: 0, find: '' })).toEqual({ status: 500, body: { error: W.wrong } }); expect(D.reports).toEqual(['admin desk act failed'])
  })
  it('one item whole, without the author; one that is not there is said', async () => {
    const one = await ask({ action: 'item', area: 'articles', id: ID }); expect(one.body).toMatchObject({ area: 'articles', item: { title: 'Accruals 100% clear', content: '<p>Text</p>' } }); expect(JSON.stringify(one.body)).not.toContain('A Person')
    expect(await ask({ action: 'item', area: 'articles', id: 'zzz' })).toEqual({ status: 404, body: { error: W.noItem } })
  })
  it('a job source with its runs and errors: no key, no setting of it, and no address with a key inside an error', async () => {
    const one = await ask({ action: 'item', area: 'providers', id: ID }), text = JSON.stringify(one.body); expect(one.status).toBe(200)
    expect(text).not.toMatch(/SECRET-KEY|app_id=77|a@b\.test|our note/); expect(text).toContain('GET https://api.x.test gave 403'); expect((one.body.item as Row).runs).toHaveLength(1); expect((one.body.item as Row).errors).toHaveLength(1)
    for (const [given, left] of [['https://u:p@h.test/a/b?c=1 x', 'https://h.test x'], ['token: abc123', 'token: [removed]'], ['"api_key":"abc"', '"api_key":"[removed]"'], ['Authorization: Bearer abc', 'Authorization: [removed]'], ['timeout after 30 s', 'timeout after 30 s'], ['Authorization: Basic YWJj', 'Authorization: [removed]'], ['client_secret=abc', 'client_secret=[removed]'], ['provider 7 gave 403', 'provider 7 gave 403'],
      // CA1: a word that only ends like a key's name keeps its words; a key behind a scheme nobody listed goes.
      ['invalid: missing field', 'invalid: missing field'], ['paid=5', 'paid=5'], ['grid: 3 rows', 'grid: 3 rows'], ['Authorization: ApiKey abc', 'Authorization: [removed]'], ['x-api-key: abc', 'x-api-key: [removed]'], ['appId=77', 'appId=[removed]'], ['publisherID: 9', 'publisherID: [removed]'], ['refresh_token=abc', 'refresh_token=[removed]'], ['userId: 5, invalid: yes', 'userId: [removed], invalid: yes'], ['error: api_key=abc', 'error: api_key=[removed]'],
      // PV1: names run together in one case.
      ['subscriptionkey=abc', 'subscriptionkey=[removed]'], ['hapikey: abc', 'hapikey: [removed]'], ['accesskeyid=abc', 'accesskeyid=[removed]'], ['dbpassword=abc', 'dbpassword=[removed]'], ['PGPASSWORD=abc', 'PGPASSWORD=[removed]'], ['dbPassword: abc', 'dbPassword: [removed]'], ['Turkey: 12 jobs', 'Turkey: 12 jobs']]) expect(withoutAddresses(given)).toBe(left)
  })
  it('the other screens give numbers alone: no person, no label of the bin, no value of a setting', async () => {
    vi.stubEnv('RESEND_API_KEY', 're_A_VALUE'); const t = await ask({ action: 'totals' }); vi.unstubAllEnvs()
    expect(t.body).toMatchObject({ people: { job_seeker_registrations: 1, email_subscribers: 1 }, readers: { 'ab subscribed': 1, 'et subscribed': 0 }, recycleBin: { article: 2 } }); expect((t.body.settings as Row[]).find(s => s.name === 'RESEND_API_KEY')).toEqual({ name: 'RESEND_API_KEY', needed: true, there: true })
    expect(JSON.stringify(t.body)).not.toMatch(/A Candidate|@d\.test|re_A_VALUE/)
    for (const a of D.asked.filter(x => (PEOPLE_TABLES as readonly string[]).includes(x.table))) expect([a.table, a.head || (a.table === 'admin_recycle_bin' && a.columns === 'kind')]).toEqual([a.table, true])
    D.fail = 'employer_briefs'; expect(((await ask({ action: 'totals' })).body.people as Row).employer_briefs).toBeNull()
  })
  it('the requests: an area of the list, a number, words, and a key to seal the answer with', () => {
    for (const good of [{ act: 'desk.totals', seal: SEAL }, { act: 'desk.list', area: 'articles', offset: 0, find: '', seal: SEAL }, { act: 'desk.item', area: 'providers', id: ID, seal: SEAL }, { act: 'desk.note', area: 'questions', id: ID, line: 'Question 4 has two right answers.' }, { act: 'desk.notes', seal: SEAL }]) expect([good.act, doorRequestOf(good) !== null]).toEqual([good.act, true])
    for (const bad of [{ act: 'desk.totals' }, { act: 'desk.notes' }, { act: 'desk.list', area: 'candidates', offset: 0, find: '', seal: SEAL }, { act: 'desk.list', area: 'constructor', offset: 0, find: '', seal: SEAL }, { act: 'desk.list', area: 'articles', offset: -1, find: '', seal: SEAL }, { act: 'desk.list', area: 'articles', offset: 0, find: 'x'.repeat(101), seal: SEAL }, { act: 'desk.list', area: 'articles', offset: 0, find: '' }, { act: 'desk.item', area: 'articles', id: 'x', seal: SEAL }, { act: 'desk.note', area: 'questions', id: ID, line: 'Short' }, { act: 'desk.note', area: 'questions', id: ID, line: 'Long enough a line.', state: 'done' }]) expect(doorRequestOf(bad)).toBeNull()
  })
})

describe('a recommendation', () => {
  const leave = (more: Row = {}) => ask({ action: 'note', area: 'articles', id: ID, line: 'The rate of 2025 stands in it; the new one is 25%.', ...more })
  it('it stands on the Command Centre with its title and the way to its screen, and the item itself is not touched', async () => {
    const before = JSON.stringify(D.rows.articles); expect((await leave()).status).toBe(201); expect(JSON.stringify(D.rows.articles)).toBe(before); expect(D.changed.map(c => c.table)).toEqual(['adviser_notes'])
    expect(await openNotes()).toMatchObject([{ area: 'articles', title: 'Accruals 100% clear', page: `articles/${ID}` }]); expect(NOTES_CARD.area.articles).toBe('Article')
  })
  it('the owner puts it away, once; the adviser reads how it went', async () => {
    await leave(); expect([await putNoteAway('n0'), await putNoteAway('n0'), await openNotes()]).toEqual([true, false, []]); expect(((await ask({ action: 'notes' })).body.notes as Row[])[0].done_at).toMatch(/^20/)
  })
  it('not about a person, not about an item that is not there, not without a line, and no more than fifty', async () => {
    expect((await leave({ line: 'Ask hannah@example.test about this one.' })).body.error).toBe(W.person); expect((await leave({ id: 'zzz' })).body.error).toBe(W.noItem); expect((await leave({ line: 'Short' })).status).toBe(400); expect((await leave({ area: 'candidates' })).status).toBe(400)
    D.rows.adviser_notes = Array.from({ length: NOTE_LIMITS.open }, (_, i) => ({ id: `o${i}`, done_at: null })); expect((await leave()).body.error).toBe(W.notesFull); expect(D.changed).toEqual([])
  })
  it('notes that cannot be read are said to be unknown, never none', async () => { D.fail = 'adviser_notes'; expect(await openNotes()).toBeNull(); expect(D.reports).toEqual(['admin desk notes not read']) })
  it('every area has its word for the owner and its place in the table\'s own rule', () => {
    const sql = readFileSync(join(process.cwd(), 'migrations/0092_adviser_notes.sql'), 'utf8'), list = /adviser_notes_area CHECK \(area IN \(([^)]*)\)/.exec(sql)![1]
    expect([...list.matchAll(/'([a-z]+)'/g)].map(m => m[1]).sort()).toEqual([...DESK_AREA_NAMES].sort()); expect(Object.keys(NOTES_CARD.area).sort()).toEqual([...DESK_AREA_NAMES].sort()); expect(sql).not.toMatch(/GRANT[^;]*DELETE/)
  })
})
