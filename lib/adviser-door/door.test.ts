// TD1A: the adviser's door, held from the outside: closed until opened, no public address, four acts, written down first, a request once, limits.
import { DOOR_SCREEN } from './wording'
import { readFileSync, readdirSync, statSync, existsSync } from 'fs'
import { join } from 'path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const NOW = 1_798_771_100_000
const D = vi.hoisted(() => ({ open: true as boolean | 'error' | 'no row' | 'yes' | null, acts: [] as Record<string, unknown>[], insertError: '' as string, countError: false, hour: 0, day: 0, log: [] as string[], reports: [] as string[], closeAfter: 0, rowError: false, at: 1_798_771_100_000 }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (name: string, _e: unknown, more?: { code?: string }) => { D.reports.push(more?.code ? `${name} (${more.code})` : name) } }))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => ({
    from: (table: string) => {
      if (table === 'adviser_door') return { select: () => ({ eq: () => ({ maybeSingle: async () => { D.log.push('door read'); if (D.closeAfter > 0 && D.log.filter(x => x === 'door read').length > D.closeAfter) return { data: { open: false }, error: null }; return D.open === 'error' ? { data: null, error: { code: '57014' } } : D.open === 'no row' ? { data: null, error: null } : { data: { open: D.open }, error: null } } }) }) }
      return {
        select: (_c: string, o?: { head?: boolean }) => o?.head
          ? { gte: async (_n: string, since: string) => { const hour = Date.parse(since) > 1_798_771_100_000 - 4_000_000; D.log.push(hour ? 'count hour' : 'count day'); return D.countError ? { count: null, error: { code: '57014' } } : { count: hour ? D.hour : D.day, error: null } } }
          : { eq: (_n: string, request: string) => ({ maybeSingle: async () => { D.log.push('row read'); return D.rowError ? { data: null, error: { code: '57014' } } : { data: D.acts.find(a => a.request === request) ?? null, error: null } } }) },
        insert: (row: Record<string, unknown>) => ({ select: () => ({ single: async () => { D.log.push('written'); if (D.insertError || D.acts.some(a => a.request === row.request)) return { data: null, error: { code: D.insertError || '23505' } }; D.acts.push({ at: new Date(D.at).toISOString(), ...row, id: `id${D.acts.length}` }); return { data: { id: `id${D.acts.length - 1}` }, error: null } } }) }),
        update: (change: Record<string, unknown>) => ({ eq: async (_n: string, id: string) => { D.log.push('outcome'); Object.assign(D.acts.find(a => a.id === id) ?? {}, change); return { error: null } } }),
      }
    },
  }),
}))
import { DOOR_ACTS, DOOR_LIMITS, DOOR_WORDING, doorRequestOf, toolRequestOf, runDoor, unquoted, withoutSigner, withoutTeamAddress, newsDrafts, type DoorDeps } from './door'
import { BOX_API, WRITE_WAITS_MS, boxAddress, openRequests, requestText, writeAnswer } from './box'

const C = '94a71e39-6bb2-4ecf-84a8-2693f6280af3', JOB = '11111111-2222-4333-8444-555555555555'
const asked: { method: string; url: string; body: unknown }[] = []
let answer: { status: number; body: unknown } = { status: 200, body: { lessons: [] } }
let box: Record<string, string | null> = {}, answers: Record<string, unknown> = {}, boxDown = false, writeFails = false, clock = NOW
const deps = (): DoorDeps => ({
  now: () => clock,
  tools: Object.fromEntries((['lessons', 'assessments', 'quality', 'news', 'studio', 'shelf', 'desk'] as const).map(tool => [tool, async (req: NextRequest) => { D.log.push(tool); asked.push({ method: req.method, url: req.url, body: req.method === 'GET' ? null : await req.json() }); return NextResponse.json(answer.body, { status: answer.status }) }])) as DoorDeps['tools'],
  open: async () => { D.log.push('box listed'); return boxDown ? null : Object.keys(box).filter(n => !(n in answers)).sort() },
  read: async name => { D.log.push(`read ${name}`); return box[name] },
  write: async (name, a) => { D.log.push(`answered ${name}`); if (writeFails) return false; answers[name] = a; return true },
})
const put = (name: string, request: unknown) => { box[name] = typeof request === 'string' ? request : JSON.stringify(request) }
beforeEach(() => { Object.assign(D, { open: true, acts: [], insertError: '', countError: false, hour: 0, day: 0, log: [], reports: [], closeAfter: 0, rowError: false, at: NOW }); clock = NOW; asked.length = 0; answer = { status: 200, body: { lessons: [] } }; box = {}; answers = {}; boxDown = false; writeFails = false })

describe('the door is closed until the owner opens it', () => {
  it('closed: a run reads the switch and asks nobody anything: not the post box, not the lessons tool; nothing is written', async () => {
    D.open = false; put('a1', { act: 'lessons.read', course: C })
    expect(await runDoor(deps())).toEqual({ open: false, found: null, done: [] }); expect([D.log, D.acts, answers]).toEqual([['door read'], [], {}])
  })
  it('only the word true opens it: a door with no row, an empty word or another word is closed', async () => {
    put('a1', { act: 'lessons.read', course: C })
    for (const word of ['no row', null, 'yes'] as const) { D.open = word; expect([word, (await runDoor(deps())).open]).toEqual([word, false]) }
    expect(D.acts).toEqual([]); expect(D.log.filter(x => x !== 'door read')).toEqual([])
  })
  it('a switch that cannot be read is a closed door, and is reported', async () => {
    D.open = 'error'; put('a1', { act: 'lessons.read', course: C }); expect((await runDoor(deps())).open).toBe(false); expect(D.reports).toEqual(['adviser door switch not read (57014)']); expect(D.log).toEqual(['door read'])
  })
  it('open with nothing waiting, or with a post box that cannot be read: nothing is done', async () => {
    expect(await runDoor(deps())).toEqual({ open: true, found: 0, done: [] })
    boxDown = true; put('a1', { act: 'lessons.read', course: C }); expect(await runDoor(deps())).toEqual({ open: true, found: null, done: [] }); expect(D.acts).toEqual([]); expect(D.log).not.toContain('lessons')
  })
})

describe('the acts of the list and no other', () => {
  it('a request is one act of the list with exactly its own fields, each of its own form', () => {
    expect(DOOR_ACTS).toEqual(['lessons.read', 'lessons.text', 'lessons.start', 'lessons.prompt', 'lessons.answer', 'lessons.correct', 'assessments.read', 'assessments.text', 'assessments.start', 'assessments.again', 'assessments.prompt', 'assessments.answer', 'quality.read', 'quality.part', 'quality.start', 'quality.prompt', 'quality.answer', 'news.read', 'news.text', 'news.prompt', 'news.save', 'news.edit', 'news.checkprompt', 'news.checksave', 'studio.plan', 'studio.list', 'studio.search', 'studio.lookup', 'studio.note', 'studio.news', 'studio.prompt', 'studio.check', 'studio.shelf', 'studio.keep', 'desk.read', 'desk.listing', 'desk.advise', 'desk.approve', 'desk.totals', 'desk.list', 'desk.item', 'desk.note', 'desk.notes'])
    const good = [{ act: 'lessons.read', course: C }, { act: 'lessons.start', course: C, key: 'l4' }, { act: 'lessons.prompt', course: C, job: JOB }, { act: 'lessons.answer', course: C, job: JOB, text: '{"x":1}' }]
    for (const g of good) expect(doorRequestOf(g)).not.toBeNull()
    const bad: unknown[] = [null, [], 'x', {}, { act: 'lessons.step', course: C, job: JOB }, { act: 'lessons.remove', course: C, key: 'l3' }, { act: 'lessons.clear', course: C }, { act: 'lessons.correct', course: C }, { act: 'lessons.cancel', course: C, job: JOB },
      { act: 'lessons.start', course: C, key: 'l4', again: true }, { act: 'lessons.start', course: C, key: 'l4', action: 'step' }, { act: 'lessons.read', course: C, action: 'clear' }, { act: 'lessons.read' }, { act: 'lessons.read', course: 'x' },
      { act: 'lessons.start', course: C }, { act: 'lessons.start', course: C, key: 'L4!' }, { act: 'lessons.start', course: C, key: 4 }, { act: 'lessons.prompt', course: C, job: 'x' }, { act: 'lessons.prompt', course: C, key: 'l4' },
      { act: 'lessons.answer', course: C, job: JOB }, { act: 'lessons.answer', course: C, job: JOB, text: '  ' }, { act: 'lessons.answer', course: C, job: JOB, text: 7 }, { act: 'lessons.answer', course: C, job: JOB, text: 'x'.repeat(300001) }, { act: ['lessons.read'], course: C }]
    for (const b of bad) expect([JSON.stringify(b).slice(0, 80), doorRequestOf(b)]).toEqual([JSON.stringify(b).slice(0, 80), null])
  })
  const WORDS = { 'points.0': 'One.', 'points.1': 'Two.' }, FIX = { act: 'lessons.correct', course: C, key: 'l2', section: 'worked-example', block: 0, was: WORDS, now: { ...WORDS, 'points.1': 'Three.' } }
  it('TD2: the assessments, the checks and a correction: each act with its own fields and no other', () => {
    const good: Record<string, unknown>[] = [{ act: 'lessons.text', course: C, key: 'l1' }, FIX, { act: 'assessments.read', course: C }, { act: 'assessments.text', course: C, key: 'a1' }, { act: 'assessments.start', course: C, key: 'a1' }, { act: 'assessments.again', course: C, key: 'a1' }, { act: 'assessments.prompt', course: C, job: JOB },
      { act: 'assessments.answer', course: C, job: JOB, text: 'T' }, { act: 'quality.read', course: C }, { act: 'quality.part', course: C, chapters: 1 }, { act: 'quality.start', course: C, check: 'claims', key: 'l1' }, { act: 'quality.start', course: C, check: 'academic', key: 'course' }, { act: 'quality.prompt', course: C, job: JOB }, { act: 'quality.answer', course: C, job: JOB, text: 'T' }]
    for (const g of good) { expect([g.act, doorRequestOf(g)]).not.toEqual([g.act, null]); expect([g.act, doorRequestOf({ ...g, action: 'publish' })]).toEqual([g.act, null]); expect([g.act, doorRequestOf({ ...g, courseId: C })]).toEqual([g.act, null]); expect([g.act, doorRequestOf({ ...g, course: 'x' })]).toEqual([g.act, null]) }
    for (const act of ['sign', 'publish', 'unpublish', 'withdraw', 'step', 'cancel', 'remove', 'clear', 'declare', 'generate', 'facts-generate']) for (const tool of ['lessons', 'assessments', 'quality', 'news', 'studio']) for (const more of [{}, { key: 'l1' }, { job: JOB }, { state: 'x' }, { state: 'x', name: 'Adviser' }]) expect([act, tool, doorRequestOf({ act: `${tool}.${act}`, course: C, ...more })]).toEqual([act, tool, null])
    const bad: unknown[] = [{ act: 'quality.part', course: C, chapters: null }, { act: 'quality.part', course: C, chapters: 0 }, { act: 'quality.part', course: C, chapters: 1.5 }, { act: 'quality.part', course: C, chapters: '1' }, { act: 'quality.part', course: C }, { act: 'quality.start', course: C, check: 'sign', key: 'l1' }, { act: 'quality.start', course: C, key: 'l1' },
      { act: 'quality.start', course: C, check: 'claims', key: 'l1', again: true }, { ...FIX, block: -1 }, { ...FIX, block: '0' }, { ...FIX, section: '../x' }, { ...FIX, was: [] }, { ...FIX, now: {} }, { ...FIX, now: { 'points.0': 7 } }, { ...FIX, now: { __proto__x: 'a' } }, { ...FIX, now: { 'points.0': 'x'.repeat(4001) } }, { ...FIX, was: undefined }, { act: 'toString', course: C }, { act: 'constructor', course: C }]
    for (const b of bad) expect([JSON.stringify(b).slice(0, 120), doorRequestOf(b)]).toEqual([JSON.stringify(b).slice(0, 120), null])
  })
  it('TD2: each act reaches its own tool, with the action fixed by the act', async () => {
    const shown = async (r: unknown) => { const { tool, req } = toolRequestOf(doorRequestOf(r)!); return [tool, req.method, req.url, req.method === 'GET' ? null : await req.json()] }
    expect(await shown({ act: 'lessons.text', course: C, key: 'l1' })).toEqual(['lessons', 'GET', `http://door.invalid/lessons?course=${C}&key=l1`, null])
    expect(await shown(FIX)).toEqual(['lessons', 'POST', 'http://door.invalid/lessons', { courseId: C, action: 'correct', key: 'l2', section: 'worked-example', block: 0, was: FIX.was, now: FIX.now }])
    expect(await shown({ act: 'assessments.read', course: C })).toEqual(['assessments', 'GET', `http://door.invalid/assessments?course=${C}`, null])
    expect(await shown({ act: 'assessments.start', course: C, key: 'a1' })).toEqual(['assessments', 'POST', 'http://door.invalid/assessments', { courseId: C, action: 'start', key: 'a1' }])
    expect(await shown({ act: 'assessments.again', course: C, key: 'a1' })).toEqual(['assessments', 'POST', 'http://door.invalid/assessments', { courseId: C, action: 'start', key: 'a1', again: true }])
    expect(await shown({ act: 'quality.part', course: C, chapters: 1 })).toEqual(['quality', 'POST', 'http://door.invalid/quality', { courseId: C, action: 'part', chapters: 1 }])
    expect(await shown({ act: 'quality.start', course: C, check: 'claims', key: 'l1' })).toEqual(['quality', 'POST', 'http://door.invalid/quality', { courseId: C, action: 'start', check: 'claims', key: 'l1' }])
    expect(await shown({ act: 'quality.answer', course: C, job: JOB, text: 'T' })).toEqual(['quality', 'POST', 'http://door.invalid/quality', { courseId: C, action: 'answer', job: JOB, text: 'T' }])
    put('b1', { act: 'quality.read', course: C }); put('b2', { act: 'assessments.text', course: C, key: 'a1' }); await runDoor(deps()); expect(D.log.filter(x => ['lessons', 'assessments', 'quality'].includes(x))).toEqual(['quality', 'assessments'])
  })
  it('TD2: a correction leaves the fingerprint and the length of its new words in the record, never the words; an act without a text leaves neither', async () => {
    put('b3', FIX); answer = { status: 200, body: { state: 'corrected', key: 'l2' } }; await runDoor(deps())
    expect(D.acts[0]).toMatchObject({ act: 'lessons.correct', lesson_key: 'l2', outcome: 'done', said: 'corrected', answer_chars: JSON.stringify(FIX.now).length }); expect(String(D.acts[0].answer_sha)).toMatch(/^[0-9a-f]{64}$/); expect(JSON.stringify(D.acts)).not.toContain('Three.')
    put('b4', { act: 'quality.part', course: C, chapters: 1 }); await runDoor(deps()); expect(D.acts[1]).toMatchObject({ act: 'quality.part', lesson_key: null, answer_sha: null, answer_chars: null })
  })
  it('FS1: the checks of a signed course are told without the name of the person who signed: whether a sign-off is in force, and nothing else of it', async () => {
    put('b5', { act: 'quality.read', course: C }); answer = { status: 200, body: { ready: true, signoff: { id: 'x', signer: 'A Person', at: '2027-01-01T10:00:00Z', current: true }, live: { on: false } } }; await runDoor(deps())
    expect((answers.b5 as { body: unknown }).body).toEqual({ ready: true, signoff: { current: true }, live: { on: false } }); expect(JSON.stringify([answers, D.acts])).not.toContain('A Person')
    for (const [given, told] of [[null, null], ['A Person', null], [{ signer: 'A Person' }, { current: false }], [{ current: 'A Person' }, { current: false }]]) expect(withoutSigner({ signoff: given })).toEqual({ signoff: told })
    expect(withoutSigner({ lessons: [] })).toEqual({ lessons: [] })
  })
  const ID = '11111111-2222-4333-8444-555555555555', MARK = 'c65f96477b0213dffaede1cdcaa95713', OF = '243b0ecdb3dd0c5a', ITEM = { kind: 'news-analysis', event: 'An event', sources: [] }, EDIT = { act: 'news.edit', id: ID, mark: MARK, title: 'T', summary: 'S', texts: [{ at: 'what-happened.0', text: 'Words.' }, { at: 'background.1.term', text: '' }] }
  it('TD3: the News desk: each act with its own fields, without a course; nothing that publishes, corrects, declares, withdraws, removes or asks the paid AI', async () => {
    const good: Record<string, unknown>[] = [{ act: 'news.read' }, { act: 'news.text', id: ID }, { act: 'news.prompt', item: ITEM }, { act: 'news.save', item: ITEM, answer: 'A' }, EDIT, { act: 'news.checkprompt', id: ID, mark: MARK }, { act: 'news.checksave', id: ID, mark: MARK, answer: 'A', of: OF }]
    for (const g of good) { expect([g.act, doorRequestOf(g)]).not.toEqual([g.act, null]); for (const more of [{ course: C }, { action: 'publish' }, { door: 'generate' }, { name: 'Adviser' }, { interest: 'none' }]) expect([g.act, doorRequestOf({ ...g, ...more })]).toEqual([g.act, null]) }
    const bad: unknown[] = [{ act: 'news.text' }, { act: 'news.text', id: 'x' }, { act: 'news.text', id: `${ID}&leads=1` }, { act: 'news.prompt', item: 'x' }, { act: 'news.prompt', item: [] }, { act: 'news.prompt', item: { x: 'y'.repeat(200_001) } }, { act: 'news.save', item: ITEM }, { act: 'news.save', item: ITEM, answer: ' ' }, { act: 'news.checkprompt', id: ID, mark: 'x' },
      { act: 'news.checksave', id: ID, mark: MARK, answer: 'A' }, { act: 'news.checksave', id: ID, mark: MARK, answer: 'A', of: 7 }, { ...EDIT, texts: [] }, { ...EDIT, texts: [{ at: '../x', text: 'a' }] }, { ...EDIT, texts: [{ at: 'a.0', text: 'a', more: 1 }] }, { ...EDIT, texts: [{ at: 'a.0', text: 'x'.repeat(4001) }] }, { ...EDIT, title: '' }, { act: 'lessons.read' }]
    for (const b of bad) expect([JSON.stringify(b).slice(0, 120), doorRequestOf(b)]).toEqual([JSON.stringify(b).slice(0, 120), null])
    const shown = async (r: unknown) => { const { tool, req } = toolRequestOf(doorRequestOf(r)!); return [tool, req.method, req.url, req.method === 'GET' ? null : await req.json()] }
    expect(await shown({ act: 'news.read' })).toEqual(['news', 'GET', 'http://door.invalid/news', null]); expect(await shown({ act: 'news.text', id: ID })).toEqual(['news', 'GET', `http://door.invalid/news?id=${ID}`, null])
    expect(await shown({ act: 'news.save', item: ITEM, answer: 'A' })).toEqual(['news', 'POST', 'http://door.invalid/news', { action: 'save', item: ITEM, answer: 'A', door: 'copy' }])
    expect(await shown(EDIT)).toEqual(['news', 'POST', 'http://door.invalid/news', { action: 'edit', id: ID, mark: MARK, title: 'T', summary: 'S', texts: EDIT.texts }])
    expect(await shown({ act: 'news.checkprompt', id: ID, mark: MARK })).toEqual(['news', 'POST', 'http://door.invalid/news', { action: 'facts-prompt', id: ID, mark: MARK }])
    expect(await shown({ act: 'news.checksave', id: ID, mark: MARK, answer: 'A', of: OF })).toEqual(['news', 'POST', 'http://door.invalid/news', { action: 'facts-save', id: ID, mark: MARK, answer: 'A', of: OF, door: 'copy' }])
  })
  it('TD3: a correction of a published item is not an act of the door, in any of its names', () => { for (const act of ['news.correct', 'news.publish', 'news.declare', 'news.withdraw', 'news.remove', 'news.generate', 'news.facts-save', 'news.factssave', 'news.proposed-save', 'news.leads']) expect([act, doorRequestOf({ act }), doorRequestOf({ act, id: ID, mark: MARK })]).toEqual([act, null, null]) })
  it('TD3: an act on a kept item is done on a draft alone; a published or withdrawn one, or one that cannot be read, is left to the owner', async () => {
    const log: string[] = [], desk = (status: string, code = 200) => async (r: NextRequest) => { log.push(`${r.method} ${r.url.split('/news')[1]}`); return r.method === 'GET' ? NextResponse.json(code === 200 ? { item: { status } } : { error: 'gone' }, { status: code }) : NextResponse.json({ success: true }) }
    const ask = () => toolRequestOf(doorRequestOf({ act: 'news.checksave', id: ID, mark: MARK, answer: 'A', of: OF })!).req
    expect((await newsDrafts(ask(), desk('draft'))).status).toBe(200); expect(log).toEqual([`GET ?id=${ID}`, 'POST '])
    for (const status of ['published', 'withdrawn', '']) { log.length = 0; const r = await newsDrafts(ask(), desk(status)); expect([r.status, await r.json(), log]).toEqual([409, { error: DOOR_WORDING.draftOnly }, [`GET ?id=${ID}`]]) }
    log.length = 0; expect((await newsDrafts(ask(), desk('draft', 404))).status).toBe(404); expect(log).toEqual([`GET ?id=${ID}`])
    log.length = 0; await newsDrafts(toolRequestOf(doorRequestOf({ act: 'news.save', item: ITEM, answer: 'A' })!).req, desk('draft')); await newsDrafts(toolRequestOf(doorRequestOf({ act: 'news.read' })!).req, desk('draft')); expect(log).toEqual(['POST ', 'GET '])
  })
  it('TD3: the record keeps the fingerprint and the length of a news answer and no word of it; the interest a signer declared does not reach the post box', async () => {
    put('b6', { act: 'news.save', item: ITEM, answer: 'The whole item' }); answer = { status: 201, body: { id: ID } }; await runDoor(deps())
    expect(D.acts[0]).toMatchObject({ act: 'news.save', course_id: null, lesson_key: null, outcome: 'done', answer_chars: 14 }); expect(JSON.stringify(D.acts)).not.toContain('The whole item')
    put('b7', EDIT); answer = { status: 200, body: { success: true } }; await runDoor(deps()); expect(D.acts[1]).toMatchObject({ act: 'news.edit', answer_chars: JSON.stringify(EDIT.texts).length })
    put('b8', { act: 'news.text', id: ID }); answer = { status: 200, body: { item: { status: 'published', title: 'T', interest: 'A Person holds shares' } } }; await runDoor(deps()); expect((answers.b8 as { body: unknown }).body).toEqual({ item: { status: 'published', title: 'T' } }); expect(JSON.stringify([answers.b8, D.acts])).not.toContain('holds shares')
  })
  it('TD4: the Content Studio is only read: each act with its own fields; nothing that publishes, orders a film or asks the paid AI, in any dress', async () => {
    const ask = { film: 'documentary', topic: 'T', texts: ['AB-ART-00042'] }
    const shown = async (r: unknown) => { const { tool, req } = toolRequestOf(doorRequestOf(r)!); return [tool, req.method, new URL(req.url).search, req.method === 'GET' ? null : await req.json()] }
    expect(await shown({ act: 'studio.plan' })).toEqual(['studio', 'GET', '', null]); expect(await shown({ act: 'studio.list', group: 2, offset: 50 })).toEqual(['studio', 'GET', '?group=2&offset=50', null])
    expect(await shown({ act: 'studio.search', q: 'a&group=1', offset: 0 })).toEqual(['studio', 'GET', '?q=a%26group%3D1&offset=0', null])
    expect(await shown({ act: 'studio.lookup', what: 'accruals' })).toEqual(['studio', 'POST', '', { what: 'accruals', kinds: 'notes-and-lessons', mode: 'search' }]); expect(await shown({ act: 'studio.note', noteId: 'AB-ART-00042' })).toEqual(['studio', 'POST', '', { noteId: 'AB-ART-00042', mode: 'find' }])
    expect(await shown({ act: 'studio.news' })).toEqual(['studio', 'POST', '', { mode: 'film-news' }]); expect(await shown({ act: 'studio.prompt', kind: 'film', ask })).toEqual(['studio', 'POST', '', { ...ask, mode: 'film' }])
    expect(await shown({ act: 'studio.check', kind: 'film', ask, answer: 'A' })).toEqual(['studio', 'POST', '', { ...ask, answer: 'A', door: 'copy', mode: 'film' }])
    const bad: unknown[] = [{ act: 'studio.plan', course: C }, { act: 'studio.list', group: 3, offset: 0 }, { act: 'studio.list', group: 1, offset: -1 }, { act: 'studio.list', group: 1, offset: 1.5 }, { act: 'studio.search', q: ' ', offset: 0 }, { act: 'studio.search', q: 'x'.repeat(201), offset: 0 }, { act: 'studio.lookup', what: '' }, { act: 'studio.lookup', what: 7 }, { act: 'studio.note', noteId: { a: 1 } }, { act: 'studio.note', noteId: 'x'.repeat(301) },
      ...['film-order', 'film-maker', 'order', 'maker', 'production', 'review', 'search', 'find-set', 'constructor'].flatMap(kind => [{ act: 'studio.prompt', kind, ask }, { act: 'studio.check', kind, ask, answer: 'A' }]), ...[{ mode: 'film-order' }, { kind: 'film' }, { door: 'generate' }, { answer: 'B' }].map(more => ({ act: 'studio.prompt', kind: 'film', ask: { ...ask, ...more } })),
      { act: 'studio.prompt', kind: 'film', ask: [] }, { act: 'studio.prompt', kind: 'film', ask: 'x' }, { act: 'studio.prompt', kind: 'film', ask: { x: 'y'.repeat(20_001) } }, { act: 'studio.check', kind: 'film', ask, answer: ' ' }, { act: 'studio.generate', kind: 'film', ask }, { act: 'studio.order', kind: 'film', ask }, { act: 'studio.publish-note', ask, answer: 'A' }]
    for (const b of bad) expect([JSON.stringify(b).slice(0, 140), doorRequestOf(b)]).toEqual([JSON.stringify(b).slice(0, 140), null])
  })
  it('TD5: finished work is laid on the owner\'s shelf as it is, and how it went is read; nothing closes, publishes or takes it away', async () => {
    const WORK = { act: 'studio.keep', kind: 'document', ask: { contentType: 'study-note', topic: 'T', subject: 'taxation', level: 'aat' }, answer: 'The whole answer' }
    const { tool, req } = toolRequestOf(doorRequestOf(WORK)!); expect([tool, req.method, await req.json()]).toEqual(['shelf', 'POST', { kind: 'document', ask: WORK.ask, answer: 'The whole answer' }])
    const read = toolRequestOf(doorRequestOf({ act: 'studio.shelf' })!); expect([read.tool, read.req.method, new URL(read.req.url).search]).toEqual(['shelf', 'GET', ''])
    for (const bad of [{ act: 'studio.shelf', id: 'x' }, { ...WORK, state: 'published' }, { ...WORK, course: C }, { ...WORK, ask: { ...WORK.ask, mode: 'film-order' } }, { act: 'studio.publish', id: C }, { act: 'studio.published', id: C }, { act: 'studio.back', id: C, line: 'x y z' }]) expect(doorRequestOf(bad)).toBeNull()
    put('k1', WORK); answer = { status: 201, body: { id: C, title: 'T', state: 'waiting' } }; await runDoor(deps()); expect(D.acts[0]).toMatchObject({ act: 'studio.keep', outcome: 'done', answer_chars: 16 }); expect(JSON.stringify(D.acts)).not.toContain('The whole answer')
  })
  it('TD5: nor when a request was taken already and only its kept sentence is told', () => { const src = readFileSync(join(process.cwd(), 'lib/adviser-door/door.ts'), 'utf8'), writes = src.match(/deps\.write\(name, [^\n]*/g)!; expect(writes).toHaveLength(3); expect(writes.filter(w => !w.includes('withoutTeamAddress(') && !w.includes("{ outcome: 'refused', error: DOOR_WORDING.form }"))).toEqual([]) })
  const SEAL = `B${'A'.repeat(86)}`, MARK32 = 'c65f96477b0213dffaede1cdcaa95713', POINTS = ['company', 'sender', 'apply', 'sense', 'asks', 'field', 'lawful', 'double'].map(point => ({ point, ok: 'yes', line: 'Looked up.' }))
  it('DS1: the desk: each act with its own fields, without a course; a listing is never asked for without a key to seal the answer with', async () => {
    const good: Record<string, unknown>[] = [{ act: 'desk.read', seal: SEAL }, { act: 'desk.listing', id: C, seal: SEAL }, { act: 'desk.advise', id: C, mark: MARK32, verdict: 'ask', reason: 'The firm is not found.', checked: POINTS }, { act: 'desk.approve', id: C, mark: MARK32 }]
    for (const g of good) {
      const { tool, req } = toolRequestOf(doorRequestOf(g)!), { act, ...fields } = g; expect([tool, req.method, await req.json()]).toEqual(['desk', 'POST', { ...fields, action: String(act).split('.')[1] }])
      for (const more of [{ course: C }, { action: 'approve' }, { force: true }, { notes: 'x' }]) expect([act, doorRequestOf({ ...g, ...more })]).toEqual([act, null])
    }
    for (const bad of [{ act: 'desk.read' }, { act: 'desk.listing', id: C }, { act: 'desk.listing', id: C, seal: 'x' }, { act: 'desk.listing', id: 'x', seal: SEAL }, { act: 'desk.approve', id: C }, { act: 'desk.approve', id: C, mark: 'x' }, { ...good[2], verdict: 'yes' }, { ...good[2], reason: 'Short' }, { ...good[2], checked: POINTS.slice(1) }]) expect(doorRequestOf(bad)).toBeNull()
  })
  it('DS1: the answer about a listing stands in the post box sealed; when it cannot be sealed it is not given; a refusal stays readable; the record names the listing', async () => {
    const pub = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])).publicKey)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    put('d1', { act: 'desk.listing', id: C, seal: pub }); answer = { status: 200, body: { listing: { title: 'Senior Auditor' } } }; await runDoor(deps())
    expect(Object.keys(answers.d1 as object).sort()).toEqual(['act', 'outcome', 'sealed', 'status']); expect(JSON.stringify([answers, D.acts])).not.toContain('Auditor'); expect(D.acts[0]).toMatchObject({ act: 'desk.listing', item_id: C, course_id: null, outcome: 'done' })
    put('d2', { act: 'desk.listing', id: C, seal: SEAL }); await runDoor(deps()); expect(answers.d2).toEqual({ act: 'desk.listing', outcome: 'done', status: 200, error: DOOR_WORDING.notSealed }); expect(D.reports).toEqual(['adviser door answer not sealed'])
    put('d3', { act: 'desk.listing', id: C, seal: pub }); answer = { status: 409, body: { error: 'This listing does not wait.' } }; await runDoor(deps()); expect(answers.d3).toEqual({ act: 'desk.listing', outcome: 'refused', status: 409, body: { error: 'This listing does not wait.' } })
    put('d4', { act: 'studio.plan' }); answer = { status: 200, body: {} }; await runDoor(deps()); expect(Object.keys(D.acts[3])).not.toContain('item_id')
  })
  it('TD4: the address of the team\'s area goes into no file of the post box, whichever reply names it; the rest of the reply stands as it is', async () => {
    vi.stubEnv('ADMIN_PATH', 'an-invented-folder')
    const body = { a: [{ href: '/an-invented-folder/content-studio?x=1' }], b: 'see https://x.test/an-invented-folder.', c: 'an-invented-folder alone is a word' }
    expect(withoutTeamAddress(body)).toEqual({ a: [{ href: '/[team]/content-studio?x=1' }], b: 'see https://x.test/[team].', c: 'an-invented-folder alone is a word' })
    put('s1', { act: 'studio.plan' }); answer = { status: 200, body }; await runDoor(deps()); expect(JSON.stringify(answers.s1)).not.toContain('/an-invented-folder'); expect(D.acts[0]).toMatchObject({ act: 'studio.plan', course_id: null, outcome: 'done', answer_chars: null }); vi.unstubAllEnvs()
  })
  it('TD2: the record\'s own list of names (migration 0092, the last that made it) and the owner\'s words are those of the acts', () => {
    const sql = readFileSync(join(process.cwd(), 'migrations/0092_adviser_notes.sql'), 'utf8'), list = sql.slice(sql.indexOf('CHECK (act IN ('), sql.indexOf('COMMENT ON TABLE public.adviser_acts'))
    expect([...list.matchAll(/'([a-z.]+)'/g)].map(m => m[1]).sort()).toEqual([...DOOR_ACTS, 'refused'].sort()); expect(Object.keys(DOOR_SCREEN.act).sort()).toEqual([...DOOR_ACTS, 'refused'].sort())
    expect(sql).toContain("IF n <> 44 THEN"); expect(sql).not.toMatch(/GRANT[^;]*adviser_acts|POLICY|DELETE FROM|UPDATE public/)
  })
  it('the lessons tool is asked with an action fixed by the act, built from the checked fields alone', async () => {
    const shown = async (r: unknown) => { const q = toolRequestOf(doorRequestOf(r)!).req; return [q.method, q.url, q.method === 'GET' ? null : await q.json()] }
    expect(await shown({ act: 'lessons.read', course: C })).toEqual(['GET', `http://door.invalid/lessons?course=${C}`, null])
    expect(await shown({ act: 'lessons.start', course: C, key: 'l4' })).toEqual(['POST', 'http://door.invalid/lessons', { courseId: C, action: 'start', key: 'l4' }])
    expect(await shown({ act: 'lessons.prompt', course: C, job: JOB })).toEqual(['POST', 'http://door.invalid/lessons', { courseId: C, action: 'prompt', job: JOB }])
    expect(await shown({ act: 'lessons.answer', course: C, job: JOB, text: 'T' })).toEqual(['POST', 'http://door.invalid/lessons', { courseId: C, action: 'answer', job: JOB, text: 'T' }])
    // No word of the door's own code names an action that spends, writes over or deletes.
    const src = readFileSync(join(process.cwd(), 'lib/adviser-door/door.ts'), 'utf8').replace(/^\s*\/\/.*$/gm, '')
    expect(src.match(/action: '[a-z]+'/g)).toEqual(['start', 'prompt', 'answer', 'correct', 'start', 'start', 'prompt', 'answer', 'part', 'start', 'prompt', 'answer', 'prompt', 'save', 'edit', 'search', 'find', 'keep', 'read', 'listing', 'advise', 'approve', 'totals', 'list', 'item', 'note', 'notes'].map(x => `action: '${x}'`)); expect(src.match(/.*(\bagain\s*:|\.again').*/g)?.map(l => l.trim())).toEqual(["'assessments.again': { tool: 'assessments', action: 'start', fields: ['key'], more: { again: true } },"]); expect(src).not.toMatch(/handle(Lessons|Assessments|Quality)\b|isAuthenticated/)
    // TD3: the desk is asked through newsDrafts alone, the way that holds it to drafts.
    expect(src.match(/handleNewsDesk/g)).toHaveLength(2); expect(src).toContain('desk: (r: NextRequest) => Promise<NextResponse> = handleNewsDesk)'); expect(src.match(/news: newsDrafts/g)).toHaveLength(1)
  })
})

describe('written down first, done once, answered beside the request, within its limits', () => {
  it('an act: the row is written BEFORE the lessons tool is called; the outcome is written beside the row; the answer is put into the post box', async () => {
    answer = { status: 201, body: { job: JOB, key: 'l4', number: 4, total: 12 } }; put('b2-start', { act: 'lessons.start', course: C, key: 'l4' })
    expect(await runDoor(deps())).toEqual({ open: true, found: 1, done: [{ name: 'b2-start', outcome: 'done' }] })
    expect(D.log).toEqual(['door read', 'box listed', 'read b2-start', 'count hour', 'count day', 'written', 'lessons', 'outcome', 'answered b2-start'])
    expect(asked).toEqual([{ method: 'POST', url: 'http://door.invalid/lessons', body: { courseId: C, action: 'start', key: 'l4' } }])
    expect(D.acts).toEqual([{ id: 'id0', at: new Date(NOW).toISOString(), request: 'b2-start', act: 'lessons.start', course_id: C, lesson_key: 'l4', outcome: 'done', said: null, answer_sha: null, answer_chars: null }])
    expect(answers).toEqual({ 'b2-start': { act: 'lessons.start', outcome: 'done', status: 201, body: { job: JOB, key: 'l4', number: 4, total: 12 } } })
  })
  it('a handed-in answer: its fingerprint and length are kept, never its text; an answer the planner\'s gate sends back is "refused" with the first reason', async () => {
    answer = { status: 200, body: { state: 'running', key: 'l4', retry: true, problems: ['A citation is used as a word of its sentence.', 'Another.'] } }; put('c1', { act: 'lessons.answer', course: C, job: JOB, text: 'the whole answer' })
    expect((await runDoor(deps())).done).toEqual([{ name: 'c1', outcome: 'refused' }])
    expect(D.acts[0]).toMatchObject({ act: 'lessons.answer', outcome: 'refused', said: 'A citation is used as a word of its sentence.', answer_chars: 16 })
    expect(String(D.acts[0].answer_sha)).toMatch(/^[0-9a-f]{64}$/); expect(JSON.stringify(D.acts)).not.toContain('the whole answer')
    answer = { status: 201, body: { state: 'saved', key: 'l4', score: 100 } }; put('c2', { act: 'lessons.answer', course: C, job: JOB, text: 'the whole answer' })
    expect((await runDoor(deps())).done).toEqual([{ name: 'c2', outcome: 'done' }]); expect(D.acts[1]).toMatchObject({ outcome: 'done', said: 'saved' })
    answer = { status: 409, body: { error: 'Lessons are written in order.' } }; put('c3', { act: 'lessons.start', course: C, key: 'l9' })
    expect((await runDoor(deps())).done).toEqual([{ name: 'c3', outcome: 'refused' }]); expect(D.acts[2]).toMatchObject({ outcome: 'refused', said: 'Lessons are written in order.' })
    answer = { status: 500, body: { error: 'Something went wrong.' } }; put('c4', { act: 'lessons.read', course: C })
    expect((await runDoor(deps())).done).toEqual([{ name: 'c4', outcome: 'failed' }]); expect(D.acts[3]).toMatchObject({ outcome: 'failed' })
  })
  it('a request is done ONCE: when its answer could not be written, a later run does not do it again and says what the record holds', async () => {
    writeFails = true; put('d1', { act: 'lessons.start', course: C, key: 'l4' }); answer = { status: 409, body: { error: 'Lessons are written in order.' } }
    expect((await runDoor(deps())).done).toEqual([{ name: 'd1', outcome: 'refused' }]); expect(answers).toEqual({})
    // TD1C: a young act may still be on its way in another run: nothing is written over its answer.
    writeFails = false; clock = NOW + DOOR_LIMITS.inHandMs - 1; D.log.length = 0
    expect((await runDoor(deps())).done).toEqual([{ name: 'd1', outcome: 'in hand' }]); expect(answers).toEqual({}); expect(D.log).not.toContain('lessons')
    clock = NOW + DOOR_LIMITS.inHandMs
    expect((await runDoor(deps())).done).toEqual([{ name: 'd1', outcome: 'taken already' }]); expect(D.log).not.toContain('lessons'); expect(D.acts).toHaveLength(1)
    expect(answers).toEqual({ d1: { act: 'lessons.start', outcome: 'refused', said: 'Lessons are written in order.', error: DOOR_WORDING.used } })
  })
  it('TD1C: an act that a broken run left "begun" is never done again, and is said to be broken off; a record that cannot be read leaves it waiting', async () => {
    D.acts.push({ id: 'id0', request: 'd2', act: 'lessons.answer', outcome: 'begun', said: null, at: new Date(NOW - 900_000).toISOString() }); put('d2', { act: 'lessons.answer', course: C, job: JOB, text: 'T' })
    D.rowError = true; expect((await runDoor(deps())).done).toEqual([{ name: 'd2', outcome: 'not read' }]); expect(answers).toEqual({}); expect(D.reports).toEqual(['adviser door act not read'])
    D.rowError = false; expect((await runDoor(deps())).done).toEqual([{ name: 'd2', outcome: 'taken already' }]); expect(D.log).not.toContain('lessons')
    expect(answers.d2).toEqual({ act: 'lessons.answer', outcome: 'broken off', said: null, error: DOOR_WORDING.brokenOff }); expect(DOOR_WORDING.brokenOff).toContain('Read the course again')
  })
  it('TD1C: the owner closes the door during a run: the requests behind the one in hand are not begun', async () => {
    for (const n of ['k1', 'k2', 'k3']) put(n, { act: 'lessons.read', course: C })
    D.closeAfter = 1; expect((await runDoor(deps())).done).toEqual([{ name: 'k1', outcome: 'done' }]); expect(D.acts).toHaveLength(1)
  })
  it('TD1C: no request is begun once the run has used its ninety seconds; the route gives one begun the rest of five minutes', async () => {
    for (const n of ['m1', 'm2']) put(n, { act: 'lessons.read', course: C })
    const fast = deps(), slow: DoorDeps = { ...fast, tools: { ...fast.tools, lessons: async r => { clock += DOOR_LIMITS.startMs; return fast.tools.lessons(r) } } }
    expect((await runDoor(slow)).done).toEqual([{ name: 'm1', outcome: 'done' }]); expect(DOOR_LIMITS.startMs).toBe(90_000); expect(DOOR_LIMITS.inHandMs).toBeGreaterThanOrEqual(2 * 300_000)
  })
  it('TD1C: requests that cannot be read do not hold up the ones behind them; ten such end the run', async () => {
    for (const n of ['n1', 'n2', 'n3', 'n4']) box[n] = null
    put('n5', { act: 'lessons.read', course: C }); expect((await runDoor(deps())).done.map(d => d.outcome)).toEqual(['not read', 'not read', 'not read', 'not read', 'done'])
    for (let i = 10; i < 30; i++) box[`a${i}`] = null
    expect((await runDoor(deps())).done).toHaveLength(DOOR_LIMITS.unread)
  })
  it('TD1C: the record keeps no piece of a handed-in text that a check quotes; the adviser\'s own answer file has the sentence whole', async () => {
    const said = 'A citation is used as a word of its sentence ("According to [s1], the limit"). See “the rule” too.'
    expect(unquoted(said)).toBe('A citation is used as a word of its sentence ("…"). See "…" too.'); expect(unquoted('Says ("he said "twice" so") here.')).toBe('Says ("…") here.'); expect(unquoted('x'.repeat(700))).toHaveLength(600)
    answer = { status: 200, body: { state: 'running', problems: [said] } }; put('q1', { act: 'lessons.answer', course: C, job: JOB, text: 'T' }); await runDoor(deps())
    expect(JSON.stringify(D.acts)).not.toContain('the limit'); expect(JSON.stringify(answers.q1)).toContain('the limit')
  })
  it('an act that cannot be written down, or cannot be counted, is NOT done and waits', async () => {
    D.insertError = '57014'; put('e1', { act: 'lessons.start', course: C, key: 'l4' })
    expect((await runDoor(deps())).done).toEqual([{ name: 'e1', outcome: 'not written' }]); expect(D.log).not.toContain('lessons'); expect(answers).toEqual({}); expect(D.reports).toEqual(['adviser door act not written'])
    D.insertError = ''; D.countError = true
    expect((await runDoor(deps())).done).toEqual([{ name: 'e1', outcome: 'not counted' }]); expect(D.log).not.toContain('lessons'); expect(D.acts).toEqual([]); expect(answers).toEqual({})
    D.countError = false; box.e1 = null
    expect((await runDoor(deps())).done).toEqual([{ name: 'e1', outcome: 'not read' }]); expect(D.acts).toEqual([])
  })
  it('a request in another form: written down as refused, answered plainly, nothing done', async () => {
    put('f1', { act: 'lessons.step', course: C, job: JOB }); put('f2', { act: 'lessons.start', course: C, key: 'l4', again: true }); put('f3', 'not json'); box.f4 = ''
    expect((await runDoor(deps())).done.map(d => d.outcome)).toEqual(['refused', 'refused', 'refused']); expect((await runDoor(deps())).done).toEqual([{ name: 'f4', outcome: 'refused' }])
    expect(D.log).not.toContain('lessons'); expect(D.acts.map(a => [a.request, a.act, a.outcome, a.said])).toEqual(['f1', 'f2', 'f3', 'f4'].map(n => [n, 'refused', 'refused', DOOR_WORDING.form]))
    expect(answers.f1).toEqual({ outcome: 'refused', error: DOOR_WORDING.form })
  })
  it('the limits: three requests a run; the sixty-first act of an hour and the three-hundred-and-first of a day wait', async () => {
    expect(DOOR_LIMITS).toMatchObject({ hour: 60, day: 300, run: 3 })
    for (const n of ['g1', 'g2', 'g3', 'g4', 'g5']) put(n, { act: 'lessons.read', course: C })
    expect(await runDoor(deps())).toMatchObject({ found: 5, done: [{ name: 'g1' }, { name: 'g2' }, { name: 'g3' }] })
    // TD1C: over the limit a request WAITS: it is not written down, not answered, and its name is not used up.
    const held = D.acts.length; D.hour = 60; expect((await runDoor(deps())).done).toEqual([{ name: 'g4', outcome: 'over the limit' }]); D.hour = 59; D.day = 300; expect((await runDoor(deps())).done).toEqual([{ name: 'g4', outcome: 'over the limit' }])
    expect([D.acts.length, answers.g4]).toEqual([held, undefined])
    D.day = 299; expect((await runDoor(deps())).done).toEqual([{ name: 'g4', outcome: 'done' }, { name: 'g5', outcome: 'done' }]); expect(D.log.filter(x => x === 'lessons')).toHaveLength(5)
  })
})

describe('the post box, read and written with the site\'s own key', () => {
  const res = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  const b64 = (s: string) => Buffer.from(s).toString('base64').replace(/(.{60})/g, '$1\n')
  it('on our host the address is GitHub\'s and nothing changes it; only a copy on a developer\'s machine may name a stand-in', () => {
    expect(BOX_API).toBe('https://api.github.com/repos/AccountingBody-HQ/ab-post')
    expect(boxAddress({ VERCEL: '1', ADVISER_DOOR_BOX_URL: 'http://127.0.0.1:9' })).toBe(BOX_API); expect(boxAddress({ VERCEL_ENV: 'production', ADVISER_DOOR_BOX_URL: 'http://127.0.0.1:9' })).toBe(BOX_API)
    expect(boxAddress({ ADVISER_DOOR_BOX_URL: ' ' })).toBe(BOX_API); expect(boxAddress({})).toBe(BOX_API); expect(boxAddress({ ADVISER_DOOR_BOX_URL: 'http://127.0.0.1:9' })).toBe('http://127.0.0.1:9')
  })
  it('the requests that wait: files of the door\'s own name form on the main branch that have no answer beside them, in order; the key goes in the header alone', async () => {
    vi.stubEnv('AB_VIDEO_KEY', 'github_pat_0123456789abcdefghij'); const seen: { url: string; auth: string | null; method: string }[] = []
    const ask = (async (url: string, init: RequestInit) => { seen.push({ url, auth: new Headers(init.headers).get('authorization'), method: init.method ?? 'GET' }); return res(200, { truncated: false, tree: [{ path: 'z9-x.request.json', type: 'blob' }, { path: 'b.request.json', type: 'blob' }, { path: 'a.request.json', type: 'blob' }, { path: 'a.answer.json', type: 'blob' }, { path: 'c.request.json', type: 'tree' }, { path: 'Bad Name.request.json', type: 'blob' }, { path: 'd.request.json.bak', type: 'blob' }, { path: 'LOOK', type: 'blob' }] }) }) as unknown as typeof fetch
    expect(await openRequests(ask)).toEqual(['b', 'z9-x']); expect(seen).toEqual([{ url: `${BOX_API}/git/trees/main%3Adoor`, auth: 'Bearer github_pat_0123456789abcdefghij', method: 'GET' }])
    D.reports.length = 0; expect(await openRequests((async () => res(404, { message: 'Not Found' })) as unknown as typeof fetch)).toBeNull(); expect(D.reports).toEqual(['adviser door box not read (404)'])
    for (const bad of [async () => res(500, 'x'), async () => res(200, { not: 'a tree' }), async () => res(200, { tree: [], truncated: true }), async () => res(200, { tree: [] }), async () => res(200, 'not json'), async () => { throw new Error('down') }]) expect(await openRequests(bad as unknown as typeof fetch)).toBeNull()
    vi.stubEnv('AB_VIDEO_KEY', 'a key with spaces'); let asks = 0
    expect(await openRequests((async () => { asks++; return res(200, []) }) as unknown as typeof fetch)).toBeNull(); expect(asks).toBe(0); vi.unstubAllEnvs()
  })
  it('a request\'s text is read whole from the main branch; a folder, a file too large or of another coding is no request; a failed read is told apart', async () => {
    vi.stubEnv('AB_VIDEO_KEY', 'github_pat_0123456789abcdefghij'); const urls: string[] = []
    const file = (more: Record<string, unknown>) => (async (url: string) => { urls.push(url); return res(200, { type: 'file', encoding: 'base64', size: 40, content: b64('{"act":"lessons.read","course":"é"}'), ...more }) }) as unknown as typeof fetch
    expect(await requestText('a1', file({}))).toBe('{"act":"lessons.read","course":"é"}'); expect(urls).toEqual([`${BOX_API}/contents/door/a1.request.json?ref=main`])
    for (const more of [{ type: 'dir' }, { encoding: 'none' }, { size: 700_001 }, { content: 7 }, { content: '!!!' }, { content: Buffer.from([0xff, 0xfe]).toString('base64') }]) expect([JSON.stringify(more), await requestText('a1', file(more))]).toEqual([JSON.stringify(more), ''])
    for (const bad of [async () => res(404, { message: 'Not Found' }), async () => res(200, 'not json'), async () => { throw new Error('down') }]) expect(await requestText('a1', bad as unknown as typeof fetch)).toBeNull()
    vi.unstubAllEnvs()
  })
  it('an answer is put beside its request on the main branch; one that stands already counts as written; anything else is a failure', async () => {
    vi.stubEnv('AB_VIDEO_KEY', 'github_pat_0123456789abcdefghij'); const sent: { url: string; method: string; body: Record<string, string> }[] = []
    const ask = (status: number) => (async (url: string, init: RequestInit) => { sent.push({ url, method: init.method ?? 'GET', body: JSON.parse(String(init.body)) }); return res(status, {}) }) as unknown as typeof fetch
    expect(await writeAnswer('a1', { outcome: 'done', body: { say: 'é — ok' } }, ask(201))).toBe(true)
    expect(sent[0]).toMatchObject({ url: `${BOX_API}/contents/door/a1.answer.json`, method: 'PUT', body: { branch: 'main', message: 'door: a1 answered' } }); expect(JSON.parse(Buffer.from(sent[0].body.content, 'base64').toString('utf8'))).toEqual({ outcome: 'done', body: { say: 'é — ok' } })
    expect(await writeAnswer('a1', {}, ask(422))).toBe(true)
    // TD1C: three tries, with waits between them; the report comes once, after the last.
    const waits: number[] = [], wait = async (ms: number) => { waits.push(ms) }; D.reports = []
    sent.length = 0; expect(await writeAnswer('a1', {}, ask(409), wait)).toBe(false); expect([sent.length, waits, D.reports]).toEqual([3, [2000, 5000], ['adviser door answer not written (409)']]); expect(WRITE_WAITS_MS).toEqual([0, 2000, 5000])
    let n = 0; expect(await writeAnswer('a1', {}, (async () => { n++; if (n === 1) throw new Error('down'); return res(n === 2 ? 409 : 201, {}) }) as unknown as typeof fetch, wait)).toBe(true); expect(n).toBe(3)
    expect(await writeAnswer('a1', {}, (async () => { throw new Error('down') }) as unknown as typeof fetch, wait)).toBe(false)
    expect(await writeAnswer('big', { text: 'x'.repeat(400_000) }, ask(201))).toBe(true); vi.unstubAllEnvs()
  })
})

describe('the rules of the code, held to its source', () => {
  const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  function files(dir: string): string[] { return readdirSync(join(process.cwd(), dir)).flatMap(n => { const p = `${dir}/${n}`; return n === 'node_modules' || n.startsWith('.') ? [] : statSync(join(process.cwd(), p)).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [] }) }
  it('the way past the sign-in check is used by the door alone: no other file names `served` or one of the three ways (TD2), and the door is run by the timetable\'s route alone', () => {
    const all = [...files('app'), ...files('lib'), ...files('components'), 'proxy.ts']
    for (const tool of ['lessons', 'assessments', 'quality']) expect([tool, all.filter(f => new RegExp(`\\b${tool}ForTheDoor\\b`).test(read(f))).sort()]).toEqual([tool, ['lib/adviser-door/door.ts', `lib/course-${tool}/http.ts`]])
    expect(all.filter(f => /\bstudioForTheDoor\b/.test(read(f))).sort()).toEqual(['lib/adviser-door/door.ts', 'lib/content-studio/http.ts', 'lib/content-studio/shelf.ts'])
    expect(read('lib/adviser-door/door.ts')).toContain('studio: studioForTheDoor, shelf: shelfForTheDoor, desk: deskForTheDoor }, open:')
    // DS1: the desk has no address: the door alone calls it; no route, page or component names it.
    expect(all.filter(f => /\bdeskForTheDoor\b/.test(read(f))).sort()).toEqual(['lib/adviser-desk/desk.ts', 'lib/adviser-door/door.ts'])
    expect(all.filter(f => /\bshelfForTheDoor\b/.test(read(f))).sort()).toEqual(['lib/adviser-door/door.ts', 'lib/content-studio/shelf.ts'])
    expect(all.filter(f => /\bserved\(/.test(read(f))).sort()).toEqual(['lib/course-assessments/http.ts', 'lib/course-lessons/http.ts', 'lib/course-planner/http.ts', 'lib/course-quality/http.ts'])
    expect(all.filter(f => /adviser-door\/door'/.test(read(f))).sort()).toEqual(['app/api/cron/adviser-door/route.ts'])
  })
  it('there is NO public address of the door; the timetable\'s route takes the timetable\'s own key and no input', async () => {
    expect(existsSync(join(process.cwd(), 'app/api/adviser-door'))).toBe(false)
    const route = await import('@/app/api/cron/adviser-door/route'); expect(Object.keys(route).sort()).toEqual(['GET', 'dynamic', 'fetchCache', 'maxDuration']); expect(route.maxDuration).toBe(300)
    vi.stubEnv('CRON_SECRET', 'the-timetable-key'); put('a1', { act: 'lessons.read', course: C })
    expect((await route.GET(new NextRequest('https://x/api/cron/adviser-door'))).status).toBe(401)
    expect((await route.GET(new NextRequest('https://x/api/cron/adviser-door', { headers: { authorization: 'Bearer wrong' } }))).status).toBe(401)
    D.open = false; const ok = await route.GET(new NextRequest('https://x/api/cron/adviser-door?act=lessons.step', { headers: { authorization: 'Bearer the-timetable-key' } }))
    expect([ok.status, await ok.json()]).toEqual([200, { open: false, found: null, done: 0 }])
    vi.stubEnv('CRON_SECRET', ''); expect((await route.GET(new NextRequest('https://x/api/cron/adviser-door'))).status).toBe(503); vi.unstubAllEnvs()
    expect(read('vercel.json')).toContain('{ "path": "/api/cron/adviser-door", "schedule": "*/2 * * * *" }')
  })
  it('the migration: two tables, closed at first, the server alone, a request once, no answer text', () => {
    const sql = read('migrations/0084_adviser_door.sql')
    for (const x of ['open       boolean     NOT NULL DEFAULT false', "INSERT INTO public.adviser_door (id, open) VALUES (1, false);", 'CONSTRAINT adviser_acts_request_once UNIQUE (request)', 'ENABLE ROW LEVEL SECURITY', 'REVOKE ALL ON TABLE public.adviser_acts FROM PUBLIC, anon, authenticated, service_role;', 'GRANT SELECT, UPDATE ON TABLE public.adviser_door TO service_role;', 'GRANT SELECT, INSERT, UPDATE ON TABLE public.adviser_acts TO service_role;']) expect(sql).toContain(x)
    expect(sql).not.toMatch(/CREATE POLICY|GRANT[^;]*\b(anon|authenticated)\b|DELETE ON/); expect(sql).not.toMatch(/answer_text|email|name\s+text|pass_id|run_id/)
  })
})
