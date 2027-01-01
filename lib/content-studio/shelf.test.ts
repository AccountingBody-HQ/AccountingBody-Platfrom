// The shelf of the Content Studio (TD5): only work that the Studio's own check passes is laid down; the door lays down and
// reads, the owner alone closes. No note, title or person here is real.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const D = vi.hoisted(() => ({ signedIn: true, rows: [] as Record<string, unknown>[], asked: [] as Record<string, unknown>[], check: { status: 200, body: {} as Record<string, unknown> }, fail: '', set: null as string | null, reports: [] as string[], n: 0 }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => D.signedIn, signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (name: string) => { D.reports.push(name) } }))
vi.mock('./http', () => ({ studioForTheDoor: async (req: NextRequest) => { const body = await req.json() as Row; D.asked.push(body); return body.mode === 'find' ? NextResponse.json({ note: { title: 'An invented note', setMessage: D.set } }) : NextResponse.json(D.check.body, { status: D.check.status }) } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => {
  const on: ((r: Row) => boolean)[] = []; let act: 'read' | 'insert' | 'update' = 'read', values: Row = {}
  const run = () => {
    if (table !== 'studio_shelf' || D.fail === act) return { data: null, error: { message: 'invented', code: 'XX000' } }
    if (act === 'insert') { const row = { id: `00000000-0000-4000-8000-${String(++D.n).padStart(12, '0')}`, state: 'waiting', line: null, created_at: `2027-01-01T10:0${D.n}:00Z`, closed_at: null, ...values }; D.rows.push(row); return { data: [row], error: null } }
    const hit = D.rows.filter(r => on.every(f => f(r))); if (act === 'update') hit.forEach(r => Object.assign(r, values)); return { data: hit, error: null }
  }
  const q = { select: () => q, order: () => q, limit: () => q, eq: (c: string, v: unknown) => { on.push(r => (c === 'ask->>noteId' ? (r.ask as Row).noteId : r[c]) === v); return q }, insert: (v: Row) => { act = 'insert'; values = v; return q }, update: (v: Row) => { act = 'update'; values = v; return q },
    single: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } }, maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error } }, then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok) }
  return q
} }) }))

import { handleShelf, shelfForTheDoor, SHELF_LIMITS } from './shelf'
import { WORDING } from './wording'
import { publishBody, publishedWords } from '@/components/content-studio/shelf-view'

const GOOD = { card: { ok: true, score: 96.4, problems: [], warnings: [] }, preview: { title: 'An invented guide', sections: [] }, ready: true, publishProblem: null }
const NOTE = { contentType: 'study-note', topic: 'An invented topic', subject: 'taxation', level: 'aat' }, WORK = { kind: 'document', ask: NOTE, answer: 'The whole answer' }
type Handler = (r: NextRequest) => Promise<NextResponse>
const post = async (h: Handler, body: unknown) => { const r = await h(new NextRequest('http://x/shelf', { method: 'POST', body: JSON.stringify(body) })); return { status: r.status, json: await r.json() as Row } }
const get = async (h: Handler, q = '') => { const r = await h(new NextRequest(`http://x/shelf${q}`)); return { status: r.status, json: await r.json() as Row } }
beforeEach(() => { Object.assign(D, { signedIn: true, check: { status: 200, body: GOOD }, fail: '', set: null, n: 0 }); D.rows.length = 0; D.asked.length = 0; D.reports.length = 0; vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('laying finished work down (the door)', () => {
  it('asks the Studio\'s own check as for a pasted answer, and keeps what passed under the title of its page', async () => {
    const r = await post(shelfForTheDoor, WORK); expect([r.status, r.json.title, r.json.state]).toEqual([201, 'An invented guide', 'waiting'])
    expect(D.asked).toEqual([{ ...NOTE, door: 'copy', answer: 'The whole answer', mode: 'document' }]); expect(D.rows[0]).toMatchObject({ kind: 'document', title: 'An invented guide', ask: NOTE, answer: 'The whole answer', score: 96, state: 'waiting' })
  })
  it('a set of questions carries the title of its note, and must be ready for the site\'s own publishing', async () => {
    const set = { kind: 'questions', ask: { noteId: 'AB-ART-00042', level: 'aat', questionCount: 10 }, answer: 'A' }
    D.check.body = { card: { ok: true, score: 100 }, preview: [], publish: null, publishProblem: null }; expect(await post(shelfForTheDoor, set)).toEqual({ status: 409, json: { error: WORDING.shelfNotReady, problems: [WORDING.notPublishable] } })
    D.check.body = { card: { ok: true, score: 100 }, preview: [], publish: { bundle: {} }, publishProblem: null }; expect((await post(shelfForTheDoor, set)).json.title).toBe('An invented note'); expect(D.asked.at(-1)).toEqual({ mode: 'find', noteId: 'AB-ART-00042' })
  })
  it('CW1: a second set for a note is not laid down; one whose note got a set meanwhile cannot be published, and says why', async () => {
    const set = { kind: 'questions', ask: { noteId: 'AB-ART-00042', level: 'aat', questionCount: 10 }, answer: 'A' }; D.check.body = { card: { ok: true, score: 100 }, preview: [], publish: { bundle: {} }, publishProblem: null }
    await post(shelfForTheDoor, set); const q = `?id=${String(D.rows[0].id)}`; expect((await get(handleShelf, q)).json.against).toEqual([])
    D.set = 'This note has a set.'; expect((await get(handleShelf, q)).json.against).toEqual(['This note has a set.']); D.rows.length = 0
    expect(await post(shelfForTheDoor, set)).toEqual({ status: 409, json: { error: WORDING.shelfNotReady, problems: ['This note has a set.'] } }); expect(D.rows).toEqual([])
  })
  it('work that the check does not pass, or that could not be published, is not kept; its faults are told', async () => {
    D.check.body = { ...GOOD, card: { ok: false, score: 60, problems: [{ message: 'Too short.' }] }, ready: false }; expect(await post(shelfForTheDoor, WORK)).toEqual({ status: 409, json: { error: WORDING.shelfNotReady, problems: ['Too short.'] } })
    D.check.body = { ...GOOD, ready: false, publishProblem: 'The title is taken.' }; expect((await post(shelfForTheDoor, WORK)).json.problems).toEqual(['The title is taken.'])
    D.check.body = { ...GOOD, ready: false }; expect((await post(shelfForTheDoor, WORK)).status).toBe(409)
    // Each of the check's three words counts by itself.
    D.check.body = { ...GOOD, card: { ok: false, score: 90 } }; expect((await post(shelfForTheDoor, WORK)).status).toBe(409); D.check.body = { ...GOOD, publishProblem: 'The title is taken.' }; expect((await post(shelfForTheDoor, WORK)).status).toBe(409)
    D.check = { status: 404, body: { error: 'No such note.' } }; expect(await post(shelfForTheDoor, WORK)).toEqual({ status: 404, json: { error: 'No such note.' } })
    for (const title of ['', 'x'.repeat(301)]) { D.check = { status: 200, body: { ...GOOD, preview: { title } } }; expect((await post(shelfForTheDoor, WORK)).json.problems).toEqual([WORDING.shelfNoTitle]) }
    expect(D.rows).toEqual([])
  })
  it('CW4: the id of a note is kept in its one true spelling, however it was written; work without a note keeps its choices', async () => {
    D.check.body = { card: { ok: true, score: 100 }, preview: [], publish: { bundle: {} }, publishProblem: null }
    await post(shelfForTheDoor, { kind: 'questions', ask: { noteId: ' ab-art-00042 ', level: 'aat', questionCount: 10 }, answer: 'A' })
    expect(D.rows[0].ask).toEqual({ noteId: 'AB-ART-00042', level: 'aat', questionCount: 10 }); expect(D.asked.at(-1)).toEqual({ mode: 'find', noteId: 'AB-ART-00042' })
    D.check.body = GOOD; await post(shelfForTheDoor, WORK); expect(D.rows[1].ask).toEqual(NOTE)
  })
  it('takes its four kinds of work alone, and no choice that says what is asked', async () => {
    for (const bad of [{ ...WORK, kind: 'film' }, { ...WORK, kind: 'video' }, { ...WORK, kind: undefined }, { ...WORK, ask: 'x' }, { ...WORK, ask: [] }, { ...WORK, ask: { ...NOTE, mode: 'film-order' } }, { ...WORK, ask: { ...NOTE, door: 'generate' } }, { ...WORK, answer: ' ' }, { ...WORK, answer: 7 }, { ...WORK, answer: 'x'.repeat(300_001) }]) expect((await post(shelfForTheDoor, bad)).status).toBe(400)
    expect(D.asked).toEqual([]); expect(D.rows).toEqual([])
  })
  it('the same work waits once; thirty wait at most', async () => {
    await post(shelfForTheDoor, WORK); expect(await post(shelfForTheDoor, WORK)).toEqual({ status: 409, json: { error: WORDING.shelfThere } })
    for (let i = 1; i < SHELF_LIMITS.waiting; i++) { D.check.body = { ...GOOD, preview: { title: `T${i}` } }; expect((await post(shelfForTheDoor, WORK)).status).toBe(201) }
    D.check.body = { ...GOOD, preview: { title: 'One more' } }; expect(await post(shelfForTheDoor, WORK)).toEqual({ status: 409, json: { error: WORDING.shelfFull } }); expect(D.rows).toHaveLength(30)
  })
  it('tells how each went, with the owner\'s line and without any text; it has no way to close one', async () => {
    await post(shelfForTheDoor, WORK); const id = D.rows[0].id; await post(handleShelf, { action: 'back', id, line: ' Make it  shorter. ' })
    expect((await get(shelfForTheDoor)).json).toEqual({ work: [{ id, kind: 'document', title: 'An invented guide', score: 96, state: 'back', line: 'Make it shorter.', madeAt: '2027-01-01T10:01:00Z', closedAt: expect.any(String) }] })
    await post(shelfForTheDoor, WORK); expect((await post(shelfForTheDoor, { action: 'published', id: D.rows[1].id })).status).toBe(400); expect(D.rows[1].state).toBe('waiting')
  })
  it('a database that fails is said to have failed, and nothing is guessed', async () => {
    for (const fail of ['read', 'insert']) { D.fail = fail; expect((await post(shelfForTheDoor, WORK)).status).toBe(500) } D.fail = 'read'; expect((await get(shelfForTheDoor)).status).toBe(500); expect(D.reports).toHaveLength(3)
  })
})

describe('the owner\'s side', () => {
  it('is his alone: signed out, nothing is read, checked or closed', async () => {
    await post(shelfForTheDoor, WORK); D.asked.length = 0; D.signedIn = false
    expect([(await get(handleShelf)).status, (await get(handleShelf, `?id=${String(D.rows[0].id)}`)).status, (await post(handleShelf, { action: 'published', id: D.rows[0].id })).status]).toEqual([401, 401, 401]); expect(D.asked).toEqual([]); expect(D.rows[0].state).toBe('waiting')
  })
  it('lists what waits without its text, and checks a piece of work again when it is opened', async () => {
    await post(shelfForTheDoor, WORK); const id = String(D.rows[0].id), list = (await get(handleShelf)).json.work as Row[]
    expect(list).toEqual([{ id, kind: 'document', title: 'An invented guide', score: 96, madeAt: '2027-01-01T10:01:00Z' }])
    D.check.body = { ...GOOD, ready: false, publishProblem: 'The title is taken.' }; const one = (await get(handleShelf, `?id=${id}`)).json
    expect(one).toMatchObject({ id, kind: 'document', ask: NOTE, answer: 'The whole answer', against: ['The title is taken.'] })
    D.check = { status: 404, body: { error: 'The note is gone.' } }; expect((await get(handleShelf, `?id=${id}`)).json).toMatchObject({ check: null, against: ['The note is gone.'] })
  })
  it('CW3: a better version of a note waits while a set for the same note waits; no other piece does', async () => {
    const lay = (kind: string, noteId: string, title: string) => { const id = `00000000-0000-4000-8000-${String(++D.n).padStart(12, '0')}`; D.rows.push({ id, kind, title, ask: { noteId, level: 'aat' }, answer: 'A', score: 90, state: 'waiting', line: null, created_at: '', closed_at: null }); return id }
    const first = async (id: string) => (await get(handleShelf, `?id=${id}`)).json.first
    const up = lay('upgrade', 'AB-ART-00042', 'The note'), set = lay('questions', 'AB-ART-00042', 'The set'), other = lay('upgrade', 'AB-ART-00043', 'Another note'), twin = lay('upgrade', 'AB-ART-00042', 'Its twin')
    expect([await first(up), await first(twin), await first(set), await first(other)]).toEqual([WORDING.shelfSetFirst, WORDING.shelfSetFirst, null, null])
    await post(handleShelf, { action: 'published', id: set }); expect([await first(up), await first(twin)]).toEqual([null, null])
  })
  it('closes it once: published, or sent back with a line; its text goes', async () => {
    await post(shelfForTheDoor, WORK); const id = D.rows[0].id
    for (const bad of [{ action: 'back', id }, { action: 'back', id, line: ' a ' }, { action: 'back', id, line: 'x'.repeat(501) }, { action: 'published', id, line: 'x' }, { action: 'remove', id }, { action: 'published', id: 'x' }, { action: 'published' }, 'x']) expect((await post(handleShelf, bad)).status).toBe(400)
    expect(D.rows[0].state).toBe('waiting'); expect((await post(handleShelf, { action: 'published', id })).json).toEqual({ success: true }); expect(D.rows[0]).toMatchObject({ state: 'published', answer: '', line: null })
    expect((await post(handleShelf, { action: 'back', id, line: 'Too late.' })).status).toBe(409); expect(D.rows[0].state).toBe('published'); expect((await get(handleShelf, `?id=${String(id)}`)).status).toBe(404); D.fail = 'read'; expect((await get(handleShelf, '?id=x')).status).toBe(404); D.fail = ''; expect((await get(handleShelf)).json.work).toEqual([])
  })
  it('publishing goes to the Studio\'s own routes with the very bodies the makers send', () => {
    const w = { ask: NOTE, answer: 'A', check: { publish: { bundle: 'b', articleSlug: 's', registry: 'r', more: 1 } } }
    expect(publishBody({ ...w, kind: 'document' }, 'ethiotax')).toEqual({ route: 'publish-note', body: { ...NOTE, door: 'copy', answer: 'A', canonicalOwner: 'ethiotax' } })
    expect(publishBody({ ...w, kind: 'explainer' }, '')).toEqual({ route: 'publish-explainer', body: { ...NOTE, door: 'copy', answer: 'A' } }); expect(publishBody({ ...w, kind: 'upgrade' }, '').route).toBe('publish-upgrade')
    expect(publishBody({ ...w, kind: 'questions' }, '')).toEqual({ route: null, body: { bundle: 'b', articleSlug: 's', registry: 'r' } })
  })
  it('CW1: once it is published he is told of a set without its link, and of a line that stayed open', () => {
    const set = { kind: 'questions' as const, title: 'T' }, answer = { contentId: 'AB-QZ-1', questionCount: 10, linkWarning: 'Not linked.' }
    expect(publishedWords(set, answer, true)).toBe('Published: T. Not linked.'); expect(publishedWords(set, answer, false)).toBe(`Published: T. Not linked. ${WORDING.shelfNotClosed}`)
    expect([publishedWords(set, null, true), publishedWords(set, { ...answer, linkWarning: undefined }, true), publishedWords({ kind: 'document', title: 'T' }, answer, true)]).toEqual(Array(3).fill('Published: T.')); expect(WORDING.shelfNotClosed).toContain(WORDING.shelfOnSite.split(':')[0])
  })
})

it('the table: the server alone, no deletion, its text gone when it is closed (migration 0088)', () => {
  const sql = readFileSync(join(process.cwd(), 'migrations/0088_studio_shelf.sql'), 'utf8')
  for (const x of ['ENABLE ROW LEVEL SECURITY', 'REVOKE ALL ON TABLE public.studio_shelf FROM PUBLIC, anon, authenticated, service_role;', 'GRANT SELECT, INSERT, UPDATE ON TABLE public.studio_shelf TO service_role;', "(state = 'waiting') = (answer <> '')"]) expect(sql).toContain(x)
  expect(sql).not.toMatch(/CREATE POLICY|GRANT[^;]*\b(anon|authenticated|DELETE)\b/)
})

it('CW4: migration 0089 makes the short texts plain and touches nothing else: no body, no address, no date, nothing of a course', () => {
  const sql = readFileSync(join(process.cwd(), 'migrations/0089_titles_plain.sql'), 'utf8'), run = sql.replace(/^--.*$/gm, '')
  const sets = [...run.matchAll(/(\w+) = replace\(replace\((\w+), '&amp;amp;', '&amp;'\), '&amp;', '&'\)/g)].map(m => [m[1], m[2]])
  expect(sets).toEqual(['title', 'excerpt', 'seo_title', 'seo_description', 'title', 'excerpt', 'topic', 'seo_title', 'seo_description'].map(c => [c, c]))
  expect(run.match(/\b(UPDATE|DELETE|INSERT|DROP|ALTER|GRANT|TRUNCATE|CREATE)\b/g)).toEqual(['UPDATE', 'UPDATE']); expect(run).not.toMatch(/\bcontent\b|slug|updated_at/)
  expect(run.match(/status NOT IN \('lesson-draft', 'lesson'\)/g)).toHaveLength(3); expect(run.match(/course_id IS NULL/g)).toHaveLength(3)
})
