// The News desk's server (releases D1c, ND2), on one table of rows that plays the trigger of migrations 0070 and 0071. Every company and
// person is invented; no AI is asked.
import { writeFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, sentencesOf, type CompiledPrompt } from '@/lib/content-engine'
import { NEWS_BRIEF_FIXTURE, newsOutput } from '@/lib/content-engine/fixtures/news'

type Row = Record<string, unknown>
const D = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], writes: [] as unknown[], ai: [] as unknown[], answer: null as unknown, tags: [] as string[], reports: [] as unknown[], fail: '', failWrite: '', race: false, failTag: false, n: 0 }))
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f, revalidateTag: (t: string) => { if (D.failTag) throw new Error('no cache'); D.tags.push(t) } }))
vi.mock('react', async o => ({ ...(await o<typeof import('react')>()), cache: (f: unknown) => f }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { D.reports.push(a) } }))
vi.mock('@/lib/content-studio/ai', () => ({ askAi: async (...a: unknown[]) => { D.ai.push(a); return D.answer } }))
vi.mock('@/lib/supabase-server', () => {
  const mark = (r: Row) => JSON.stringify([r.kind, r.title, r.summary, r.sections, r.sources, r.happened_on])
  /** The rules of the trigger that a write of the desk can meet (proven on PostgreSQL itself: ab-control d1c/db/prove71.py). */
  const guard = (next: Row, old: Row | null): string => {
    next.text_mark = mark(next)
    if (next.checked_at && (!old || next.checked_at !== old.checked_at)) next.checked_mark = next.text_mark
    if (next.signed_at && (!old || next.signed_at !== old.signed_at)) next.signed_mark = next.text_mark
    if (old && next.status === 'published' && (old.status !== 'published' || next.text_mark !== old.text_mark)) {
      if (next.checked_mark !== next.text_mark) return 'NW003'
      const said = (next.facts_check as { statements?: { verdict: string }[] } | null)?.statements ?? []
      if (said.length === 0 || said.some(s => !['supported', 'no-source', 'calculation-right'].includes(s.verdict))) return 'NW007'
      if (!old.published_at) next.published_at = '2026-12-04T10:00:00Z'
    }
    const now = next.corrections as { on: string; text: string }[], was = (old?.corrections ?? []) as unknown[]
    if (old?.published_at && now.length > was.length) { const c = now[now.length - 1]; if (!c.text || c.text.length < 10 || c.on !== new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())) return 'NW008'; if (was.length >= 50 && next.status !== 'withdrawn') return 'NW009' }
    if (old?.published_at && (next.text_mark !== old.text_mark || next.status !== old.status || next.interest !== old.interest || next.signed_by !== old.signed_by) && now.length === was.length) return 'NW006'
    if (next.status === 'published' && (next.signed_mark !== next.text_mark || !next.interest)) return '23514'
    return ''
  }
  const from = () => {
    let rows = [...D.rows], change: Row | null = null, gone = false
    const run = () => {
      if (D.fail) return { data: null, error: { code: D.fail } }
      if (gone) { D.rows = D.rows.filter(r => !rows.includes(r)); return { data: rows, error: null } }
      if (change && D.failWrite) return { data: null, error: { code: D.failWrite } }
      if (change) for (const r of rows) { const next = { ...r, ...change }, code = guard(next, r); if (code) return { data: null, error: { code } }; Object.assign(r, next) }
      return { data: rows, error: null }
    }
    const q = {
      select: () => q, order: () => q, limit: () => q, delete: () => { gone = true; return q }, eq: (f: string, v: unknown) => { rows = rows.filter(r => r[f] === v); return q },
      update: (v: Row) => { if (D.race) for (const r of D.rows) r.text_mark = 'another'; change = v; D.writes.push(['update', v]); return q },
      insert: (v: Row) => { D.writes.push(['insert', v]); const next: Row = { status: 'draft', corrections: [], show_on_sites: ['ab'], interest: null, facts_check: null, checked_mark: null, checked_at: null, signed_at: null, published_at: null, ...structuredClone(v), id: `00000000-0000-4000-8000-00000000000${++D.n}` }; const taken = D.rows.some(r => r.slug === v.slug); if (!taken) { guard(next, null); D.rows.push(next) } const answer = { data: taken ? null : { id: next.id }, error: taken ? { code: '23505' } : null }; return { select: () => ({ single: async () => answer }) } },
      maybeSingle: async () => { const r = run(); return { data: structuredClone(r.data?.[0] ?? null), error: r.error } },
      then: (done: (r: unknown) => unknown) => Promise.resolve(run()).then(done),
    }
    return q
  }
  return { getServerSupabase: () => ({ from }) }
})
vi.mock('./feeds', () => ({ readLeads: async () => ({ leads: [{ title: 'A title' }], silent: [] }) }))
import { briefOf, factsOf, handleNewsDesk, headText } from './http'
import { DESK_WORDING as W } from './wording'

const TODAY = new Date().toISOString().slice(0, 10)
const F = NEWS_BRIEF_FIXTURE
const ITEM = { kind: 'news-brief', event: F.news!.event, day: F.news!.happenedOn, audience: F.news!.audience, subject: 'financial-accounting', readOn: '', sources: F.sources!.map((s, i) => ({ kind: F.news!.kinds[i], title: s.title, publisher: s.publisher, address: `https://example.org/${i}`, passage: s.passage })) }
const compiled = (): CompiledPrompt => { const c = compilePrompt(briefOf(ITEM).brief); if (!isCompiled(c)) throw new Error('not compiled'); return c }
const ANSWER = () => JSON.stringify(newsOutput(compiled()))
/** A check's answer in these tests names its prompt as "@": before it is sent, the prompt is asked for and its id put there, as a person who copies the whole prompt gets it. */
const PROMPT_OF: Record<string, string> = { 'facts-save': 'facts-prompt', 'proposed-check': 'proposed-prompt', correct: 'proposed-prompt' }
const promptId = (text: unknown): string => /"prompt": "([^"]+)"/.exec(String(text))?.[1] ?? ''
const send = async (given: Row | null, query = '') => {
  let body = given && String(given.action) in PROMPT_OF ? { of: '', ...given, door: given.door ?? 'copy' } : given
  if (body && String(body.answer ?? '').includes('"prompt":"@"')) { const id = promptId((await post({ action: PROMPT_OF[String(body.action)], id: body.id, mark: body.mark, ...('texts' in body ? { title: body.title, summary: body.summary, texts: body.texts } : {}) })).json.prompt); body = { ...body, answer: String(body.answer).replace('"@"', `"${id || 'none'}"`) } }
  return post(body, query)
}
const post = async (body: Row | null, query = '') => { const r = await handleNewsDesk(body ? new NextRequest('https://x.test/n', { method: 'POST', body: JSON.stringify(body) }) : new NextRequest(`https://x.test/n${query}`)); return { status: r.status, json: (await r.json()) as Row } }
const item = async (id: string) => (await send(null, `?id=${id}`)).json.item as Row
async function draft(): Promise<string> { const r = await send({ action: 'save', item: ITEM, answer: ANSWER(), door: 'copy' }); expect(r).toMatchObject({ status: 201 }); return r.json.id as string }
/** A check that bears out every cited sentence, but those named. */
const check = (row: Row, bad: string[] = []) => {
  const sections = [{ id: 'head', title: 'Title and summary', text: headText(row.title as string, row.summary as string, row.sections) }, ...(row.sections as { id: string; blocks: { text: string }[] }[]).filter(s => s.id !== 'sources-used').map(s => ({ id: s.id, title: s.id, text: s.blocks.map(b => b.text).join('\n') }))]
  return JSON.stringify({ statements: sentencesOf(sections).filter(t => t.cites.length > 0).map(t => ({ at: t.at, verdict: bad.includes(t.at) ? 'not-supported' : 'supported', sources: t.cites, note: bad.includes(t.at) ? 'The passage gives another figure.' : '' })), not_facts: [], prompt: '@' })
}
async function checkedDraft(): Promise<string> { const id = await draft(), i = await item(id); expect(await send({ action: 'facts-save', id, mark: i.mark, answer: check(D.rows[0]), door: 'copy' })).toMatchObject({ status: 200 }); return id }
/** What a press on "Publish" sends: the item and the check that the screen shows. */
const sign = async (id: string, more: Row = {}): Promise<Row> => { const i = await item(id); return { action: 'publish', id, mark: i.mark, checked: i.checked ?? '', name: 'A Person', interest: 'none', ...more } }
async function published(): Promise<string> { const id = await checkedDraft(); expect(await send({ ...await sign(id), name: 'A Person', interest: 'none' })).toMatchObject({ status: 200 }); return id }
const edited = (i: Row, more: Row) => ({ action: 'edit', id: i.id, mark: i.mark, title: i.title, summary: i.summary, texts: (i.texts as Row[]).map(t => ({ at: t.at, text: t.text })), ...more })
/** The words proposed for a published item, and a check of them made from the item as they would stand. */
const propose = (i: Row, more: Row, action: string, also: Row = {}) => ({ ...edited(i, more), action, ...also })
const NEW_TITLE = { title: 'Harrow Lane Stores corrects its stock figure' }, WHY = 'The title was longer than it needed to be.'
beforeEach(() => { Object.assign(D, { rows: [], writes: [], ai: [], answer: null, tags: [], reports: [], fail: '', failWrite: '', race: false, failTag: false, n: 0 }); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('from the form to a draft', () => {
  it('the prompt comes from the form alone, with today as the day the sources were read, and costs nothing', async () => {
    const r = await send({ action: 'prompt', item: ITEM })
    expect(r.status).toBe(200); expect(r.json.prompt).toContain('[s1] OFFICIAL'); expect(r.json.prompt).toContain(`read on ${TODAY}`); expect(r.json.cost).toMatch(/^\$0\.\d\d$/); expect(D.ai).toEqual([])
  })
  it('says in words what is missing: no official source, no text, an address that is not https', async () => {
    const bad = await send({ action: 'prompt', item: { ...ITEM, sources: [{ ...ITEM.sources[1], address: 'http://example.org' }] } })
    expect(bad.status).toBe(400); expect(bad.json.error).toBe(W.briefWrong); expect((bad.json.problems as string[]).join(' ')).toContain(W.badAddress(1)); expect((bad.json.problems as string[]).join(' ')).toContain('at least one official source')
    expect((await send({ action: 'prompt', item: { ...ITEM, event: '' } })).status).toBe(400)
    expect(await send({ action: 'prompt', item: { ...ITEM, sources: [{ ...ITEM.sources[0], address: 'http://example.org' }, ITEM.sources[1]] } })).toMatchObject({ status: 400, json: { problems: [W.badAddress(1)] } })
  })
  it('takes no field, action or kind of content it does not know', async () => {
    for (const body of [{ action: 'prompt', item: ITEM, more: 1 }, { action: 'constructor' }, { action: 'prompt', item: { ...ITEM, prompt: 'x' } }, { action: 'prompt', item: { ...ITEM, kind: 'article' } }, { action: 'save', item: ITEM, answer: 'x', door: 'side' }]) expect([(await send(body)).status, D.rows.length]).toEqual([400, 0])
  })
  it('a check shows what must change and keeps nothing; only an answer that passes is saved, with its way named', async () => {
    const o = newsOutput(compiled()); (o.news.sections[0].blocks[0] as { text: string }).text = 'The shares fell [s2].'
    const refused = await send({ action: 'check', item: ITEM, answer: JSON.stringify(o) }); expect([refused.json.ready, (refused.json.problems as string[]).length > 0, refused.json.html]).toEqual([false, true, ''])
    expect(await send({ action: 'save', item: ITEM, answer: JSON.stringify(o), door: 'copy' })).toMatchObject({ status: 409, json: { error: W.refused } }); expect(D.rows).toEqual([])
    const good = await send({ action: 'check', item: ITEM, answer: ANSWER() }); expect(good.json.ready).toBe(true); expect(good.json.html).toContain('What happened'); expect((good.json.warnings as string[]).join()).toContain('Mara Holt')
    await draft(); expect(D.rows[0]).toMatchObject({ kind: 'brief', status: 'draft', model: 'outside-ai', slug: 'harrow-lane-stores-corrects-its-half-year-stock-figure-by-4-2-million' })
    expect((D.rows[0].sources as Row[])[0]).toEqual({ mark: 's1', title: ITEM.sources[0].title, publisher: ITEM.sources[0].publisher, address: 'https://example.org/0', readOn: TODAY, kind: 'official' })
    expect(await send({ action: 'save', item: ITEM, answer: ANSWER(), door: 'copy' })).toMatchObject({ status: 409, json: { error: W.taken } })
  })
  it('the AI is asked once a press; its answer comes back whole, a cut one marked, a missing key said', async () => {
    D.answer = { ok: true, text: 'RAW', stopReason: 'end_turn' }; expect((await send({ action: 'generate', item: ITEM })).json).toEqual({ raw: 'RAW' }); expect(D.ai).toHaveLength(1)
    D.answer = { ok: true, text: 'HALF', stopReason: 'max_tokens' }; expect((await send({ action: 'generate', item: ITEM })).json).toEqual({ raw: 'HALF', cut: W.aiCut })
    D.answer = { ok: false, noKey: true }; expect(await send({ action: 'generate', item: ITEM })).toEqual({ status: 502, json: { error: W.aiNoKey } })
  })
})

describe('the facts', () => {
  it('the check reads the item without its list of sources, by the checking model, and is kept for this text', async () => {
    const id = await draft(), i = await item(id)
    expect([i.facts, i.factsFresh, String(i.factsCost).startsWith('$')]).toEqual([null, false, true])
    const p = await send({ action: 'facts-prompt', id, mark: i.mark }); expect(p.json.prompt).toContain('t1:'); expect(p.json.prompt).toContain('has one more field, its last: "prompt": "'); expect(p.json.prompt).not.toContain('The correction, its cause')
    D.answer = { ok: true, text: check(D.rows[0]), stopReason: 'end_turn' }; const raw = (await send({ action: 'facts-generate', id, mark: i.mark })).json.raw
    expect((D.ai[0] as unknown[])[2]).toBe('claude-opus-5-6'); expect(D.rows[0].facts_check).toBeNull()
    await send({ action: 'facts-save', id, mark: i.mark, answer: raw, door: 'generate' }); const after = await item(id)
    expect([after.factsFresh, (after.facts as { bad: Row[] }).bad]).toEqual([true, []])
  })
  it('an answer that cannot be read keeps nothing and says why', async () => {
    const id = await draft(), i = await item(id), r = await send({ action: 'facts-save', id, mark: i.mark, answer: '{"statements": [], "prompt":"@"}', door: 'copy' })
    expect([r.status, r.json.error, (r.json.problems as string[]).length > 0, D.rows[0].facts_check]).toEqual([409, W.factsRefused, true, null])
  })
  it('what the check found is sorted: to be mended, and to be looked at', () => {
    const s = (at: string, verdict: string) => ({ at, section: 'a', text: at, cites: [], verdict, sources: [], note: 'n' })
    const f = factsOf({ statements: [s('t1', 'supported'), s('t2', 'not-supported'), s('t3', 'calculation-wrong'), s('t4', 'no-source'), s('t5', 'calculation-right')], missed: [s('t6', '')], aside: [{ ...s('t7', ''), why: 'no-fact' }] })!
    expect([f.yes, f.bad.map(l => l.why), f.look.map(l => l.why), factsOf(null)]).toEqual([1, ['not-supported', 'calculation-wrong'], ['no-source', 'missed', 'no-fact'], null])
  })
})

describe('sign, publish and after', () => {
  it('nothing is published unchecked, with a sentence not borne out, unsigned or with nothing said of an interest', async () => {
    const id = await draft(), i = await item(id), publish = async (more: Row = {}) => (await send(await sign(id, more))).json.error
    expect(await publish()).toBe(W.needsCheck)
    await send({ action: 'facts-save', id, mark: i.mark, answer: check(D.rows[0], ['t1']), door: 'copy' }); const tried = D.writes.length; expect(await publish()).toBe(W.needsMending); expect(D.writes.length).toBe(tried)
    await send({ action: 'facts-save', id, mark: i.mark, answer: check(D.rows[0]), door: 'copy' }); expect(await publish({ name: ' ' })).toBe(W.needsName); expect(await publish({ interest: '' })).toBe(W.needsInterest)
    expect([D.rows[0].status, D.tags]).toEqual(['draft', []]); expect(await publish()).toBeUndefined(); expect([D.rows[0].status, D.rows[0].signed_by, D.tags]).toEqual(['published', 'A Person', ['news']])
  })
  it('a change of a draft goes through the gate, and its facts must be checked again', async () => {
    const id = await checkedDraft(), i = await item(id)
    expect((await send(edited(i, {}))).json.error).toBe(W.nothingNew)
    expect((await send(edited(i, { title: 'Harrow Lane Stores misled the market' }))).json.error).toBe(W.refused)
    expect((await send(edited(i, { texts: (i.texts as Row[]).slice(1).map(t => ({ at: t.at, text: t.text })) }))).status).toBe(400)
    expect((await send(edited(i, { ...NEW_TITLE, texts: (i.texts as Row[]).map((t, n) => ({ at: n === 0 ? 'nowhere.0' : t.at, text: t.text })) }))).status).toBe(400)
    expect(await send(edited(i, { title: 'Harrow Lane Stores corrects its stock figure' }))).toMatchObject({ status: 200 })
    const after = await item(id); expect([after.title, after.factsFresh, D.rows[0].slug, D.tags]).toEqual(['Harrow Lane Stores corrects its stock figure', false, expect.stringContaining('half-year'), []])
  })
  it('a published item is corrected with a check of the new words, a reason and a name, all in one write; the correction stands with today\'s date', async () => {
    const id = await published(), i = await item(id), good = check(D.rows[0]), send1 = (also: Row, more: Row = NEW_TITLE) => send(propose(i, more, 'correct', { answer: good, door: 'copy', reason: WHY, name: 'A Person', ...also }))
    expect((await send(edited(i, NEW_TITLE))).json.error).toBe(W.refusedByRule)
    for (const [also, error] of [[{ reason: 'short' }, W.needsReason], [{ name: '' }, W.needsName], [{ answer: ' ' }, W.pasteFirst], [{ answer: '{"statements": [], "prompt":"@"}' }, W.factsRefused], [{ answer: check(D.rows[0], ['t1']) }, W.needsMending]] as const) expect([error, (await send1(also)).json.error]).toEqual([error, error])
    expect((await send1({}, {})).json.error).toBe(W.nothingNew); expect((await send1({}, { title: 'Harrow Lane Stores misled the market' })).json.error).toBe(W.refused)
    // Not one of these refusals reached the database: the insert, the check and the publishing are the only writes so far.
    expect([D.rows[0].corrections, D.tags, D.writes.length]).toEqual([[], ['news'], 3])
    expect(await send1({})).toMatchObject({ status: 200 }); expect(D.writes.length).toBe(4)
    expect(D.rows[0].corrections).toEqual([{ on: TODAY, text: WHY }]); expect(D.tags).toEqual(['news', 'news']); expect([D.rows[0].title, (await item(id)).factsFresh]).toEqual([NEW_TITLE.title, true])
  })
  it('the check of proposed words reads the new words, keeps nothing, and is not asked for of a draft', async () => {
    const id = await published(), i = await item(id), texts = (i.texts as Row[]).map((t, n) => ({ at: t.at, text: n === 1 ? String(t.text).replace('are due on', 'are expected on') : t.text })), before = JSON.stringify(D.rows)
    const p = await send(propose(i, { texts }, 'proposed-prompt')); expect(p.status).toBe(200); expect(p.json.prompt).toContain('are expected on 14 April 2027'); expect(p.json.prompt).not.toContain('are due on 14 April 2027')
    D.answer = { ok: true, text: 'RAW', stopReason: 'end_turn' }; expect((await send(propose(i, { texts }, 'proposed-generate'))).json).toEqual({ raw: 'RAW', of: promptId(p.json.prompt) }); expect((D.ai[0] as unknown[])[2]).toBe('claude-opus-5-6')
    const shown = await send(propose(i, { texts }, 'proposed-check', { answer: check(D.rows[0], ['t2']) })); expect((shown.json.facts as { bad: Row[] }).bad).toHaveLength(1); expect(JSON.stringify(D.rows)).toBe(before)
    D.rows = []; const second = await draft(); expect((await send(propose(await item(second), NEW_TITLE, 'proposed-prompt'))).json.error).toBe(W.refusedByRule)
  })
  it('a full list of corrections: no more of them, but a withdrawal still', async () => {
    const id = await published(); D.rows[0].corrections = Array.from({ length: 50 }, () => ({ on: TODAY, text: 'An older correction.' })); const i = await item(id)
    expect((await send(propose(i, NEW_TITLE, 'correct', { answer: check(D.rows[0]), door: 'copy', reason: WHY, name: 'A Person' }))).json.error).toBe(W.fullList); expect(D.writes).toHaveLength(3)
    expect(await send({ action: 'withdraw', id, mark: i.mark, reason: 'The source was withdrawn by the company.' })).toMatchObject({ status: 200 })
  })
  it('what the gate shows is kept with the item for the person who signs, and "None." is no interest', async () => {
    const id = await checkedDraft(); expect(((await item(id)).warnings as string[]).join()).toContain('Mara Holt')
    expect(await send(await sign(id, { interest: 'None.' }))).toMatchObject({ status: 200 }); expect(D.rows[0].interest).toBe('none')
  })
  it('a text that changes between the reading and the write is left as it is', async () => {
    const id = await draft(), i = await item(id); D.race = true; expect(await send(edited(i, NEW_TITLE))).toMatchObject({ status: 409, json: { error: W.changed } }); expect(D.rows[0].title).toBe(i.title)
  })
  it('each rule of the database has its sentence', async () => {
    const id = await draft(), i = await item(id)
    for (const [code, error] of [['NW003', W.needsCheck], ['NW004', W.refusedByRule], ['NW007', W.needsMending], ['NW008', W.reasonOrDay], ['NW009', W.fullList], ['23505', W.taken]] as const) { D.failWrite = code; expect([code, (await send(edited(i, NEW_TITLE))).json.error]).toEqual([code, error]) }
  })
  it('an item is withdrawn with its reason; after that nothing of it changes, and only a draft is deleted', async () => {
    const id = await published(); let i = await item(id)
    expect((await send({ action: 'remove', id, mark: i.mark })).json.error).toBe(W.changed); expect((await send({ action: 'withdraw', id, mark: i.mark, reason: 'short' })).json.error).toBe(W.needsReason)
    expect(await send({ action: 'withdraw', id, mark: i.mark, reason: 'The source was withdrawn by the company.' })).toMatchObject({ status: 200 }); i = await item(id)
    expect(i.status).toBe('withdrawn'); expect((await send(edited(i, { title: 'Another title here' }))).json.error).toBe(W.refusedByRule); expect((await send({ action: 'facts-prompt', id, mark: i.mark })).json.error).toBe(W.refusedByRule)
    D.rows = []; const second = await draft(); expect(await send({ action: 'remove', id: second, mark: (await item(second)).mark })).toMatchObject({ status: 200 }); expect(D.rows).toEqual([])
  })
  it('a page that shows an older text changes nothing; a rule of the database is said in a sentence', async () => {
    const id = await draft(); for (const body of [{ action: 'facts-prompt', id, mark: 'old' }, { action: 'publish', id, mark: 'old', checked: '', name: 'A Person', interest: 'none' }, { action: 'remove', id, mark: 'old' }]) expect(await send(body)).toMatchObject({ status: 409, json: { error: W.changed } })
    expect(await send(null, '?id=00000000-0000-4000-8000-0000000000ff')).toMatchObject({ status: 404, json: { error: W.notFound } }); expect((await send(null, '?id=x')).status).toBe(400)
    D.fail = '57014'; expect(await send(null)).toEqual({ status: 500, json: { error: W.somethingWrong } }); expect((D.reports[0] as unknown[])[0]).toBe('admin news desk request failed')
  })
  it('the list says what stands where, and no more than the screen shows', async () => {
    await published(); const r = await send(null); expect(r.json.items).toEqual([expect.objectContaining({ status: 'published', checked: true, publishedOn: '2026-12-04' })]); expect(JSON.stringify(r.json)).not.toContain('A Person')
    if (process.env.DESK_WRITES) writeFileSync(process.env.DESK_WRITES, JSON.stringify(D.writes))
  })
})

describe('the mends of the first reading (ND2)', () => {
  const NIGHT = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
  const HEAD_LINES = (prompt: unknown) => String(prompt).split('SECTION — ')[1].split('\n').filter(l => /^t\d+:/.test(l))
  it('the check reads the title and each sentence of the summary, held to the sources the item cites; the screen shows them without marks', async () => {
    const id = await draft(), i = await item(id), p = await send({ action: 'facts-prompt', id, mark: i.mark })
    expect(p.json.prompt).toContain('SECTION — Title and summary')
    expect(HEAD_LINES(p.json.prompt)).toEqual([`t1: ${i.title} [s1][s2]`, 't2: Harrow Lane Stores has corrected its half-year report: goods on the road were counted twice, and the profit falls. [s1][s2]', 't3: The cut-off test matters. [s1][s2]'])
    await send({ action: 'facts-save', id, mark: i.mark, answer: check(D.rows[0], ['t1', 't4']), door: 'copy' })
    const bad = ((await item(id)).facts as { bad: Row[] }).bad; expect(bad[0].text).toBe(i.title); expect(bad[1].text).toContain('[s1]')
    expect((await send(await sign(id))).json.error).toBe(W.needsMending)
  })
  it('a title that no source bears out is a fault, not a thing to look at; a check that leaves the title out is no check', async () => {
    const id = await draft(), i = await item(id), a = JSON.parse(check(D.rows[0])) as { statements: Row[] }
    a.statements[0] = { at: 't1', verdict: 'no-source' }; await send({ action: 'facts-save', id, mark: i.mark, answer: JSON.stringify(a), door: 'copy' }); expect(((await item(id)).facts as { bad: Row[] }).bad.map(l => l.text)).toEqual([i.title])
    const before = JSON.stringify(D.rows[0].facts_check); a.statements.shift()
    expect(await send({ action: 'facts-save', id, mark: i.mark, answer: JSON.stringify(a), door: 'copy' })).toMatchObject({ status: 409, json: { error: W.factsRefused, problems: [W.headLeftOut('t1')] } }); expect(JSON.stringify(D.rows[0].facts_check)).toBe(before)
  })
  it('the check\'s own warnings are shown: a citation that points elsewhere, and how many sentences it did not speak of', () => {
    const s = (sources: string[], cites: string[]) => ({ at: 't1', section: 'a', text: 'x', cites, verdict: 'supported', sources, note: 'n' })
    const f = factsOf({ statements: [s(['s2'], ['s1']), s(['s1'], ['s1', 's2']), s(['s1'], [])], missed: [], aside: [], unlisted: 4 })!
    expect([f.yes, f.look.map(l => l.why), f.unread]).toEqual([3, ['elsewhere'], 4])
  })
  it('a title that the press alone bears out is shown to the person who signs', async () => {
    const id = await draft(), i = await item(id), a = JSON.parse(check(D.rows[0])) as { statements: Row[] }; const look = async () => ((await item(id)).facts as { look: Row[] }).look
    await send({ action: 'facts-save', id, mark: i.mark, answer: JSON.stringify(a), door: 'copy' }); expect(await look()).toEqual([])
    a.statements[0].sources = ['s2']; await send({ action: 'facts-save', id, mark: i.mark, answer: JSON.stringify(a), door: 'copy' }); expect(await look()).toEqual([{ text: i.title, why: 'press', note: '' }])
  })
  it('a check belongs to the words it was asked about: another one, or one that names none, is refused, and nothing is kept', async () => {
    const id = await draft(), i = await item(id), good = check(D.rows[0]), save = (answer: string, more: Row = {}) => send({ action: 'facts-save', id, mark: i.mark, answer, door: 'copy', ...more })
    expect(await save(good.replace('"@"', '"another"'))).toMatchObject({ status: 409, json: { error: W.checkOfOther } }); expect(await save(good.replace(',"prompt":"@"', ''))).toMatchObject({ status: 409, json: { error: W.checkOfNothing } }); expect(D.rows[0].facts_check).toBeNull()
    // A paid answer may leave the field out: the page keeps beside it which prompt it was asked with; a pasted one cannot borrow that.
    const own = promptId((await send({ action: 'facts-prompt', id, mark: i.mark })).json.prompt), bare = good.replace(',"prompt":"@"', '')
    expect(await save(bare, { of: own })).toMatchObject({ status: 409 });
    // Curly quotation marks and a capital letter are read as they are meant; the new prompt's words around an old answer prove nothing; for a paid answer the page's own word counts.
    expect(await save(`{"prompt": "${own}"} was the prompt. ${good.replace('"@"', '"another"')}`)).toMatchObject({ status: 409 }); expect(await save(good.replace('"prompt":"@"', `"Prompt":"${own}"`))).toMatchObject({ status: 200 }); expect(await save(good.replace('"prompt":"@"', `\u201cprompt\u201d:\u201c${own}\u201d`))).toMatchObject({ status: 200 }); expect(await save(good.replace('"@"', '"mistyped"'), { door: 'generate', of: own })).toMatchObject({ status: 200 }); expect(await save(bare, { door: 'generate', of: 'another' })).toMatchObject({ status: 409, json: { error: W.checkOfOther } }); expect(await save(bare, { door: 'generate', of: own })).toMatchObject({ status: 200 })
  })
  it('the check of one proposed figure does not pass for another: the correction is refused', async () => {
    const id = await published(), i = await item(id), words = (to: string) => (i.texts as Row[]).map(t => ({ at: t.at, text: String(t.text).replace('14 April 2027', to) }))
    const seen = await send(propose(i, { texts: words('15 April 2027') }, 'proposed-prompt')), answer = check(D.rows[0]).replace('"@"', JSON.stringify(promptId(seen.json.prompt)))
    const correct = (to: string) => send(propose(i, { texts: words(to) }, 'correct', { answer, door: 'copy', reason: WHY, name: 'A Person' }))
    expect(await correct('16 April 2027')).toMatchObject({ status: 409, json: { error: W.checkOfOther } }); expect(D.rows[0].corrections).toEqual([]); expect(await correct('15 April 2027')).toMatchObject({ status: 200 })
  })
  it('a check kept before its answer named its prompt, or by older rules of a check, is no check of today', async () => {
    const id = await checkedDraft(), facts = D.rows[0].facts_check as Row; expect((await item(id)).factsFresh).toBe(true)
    for (const was of [undefined, 'older rules']) { D.rows[0].facts_check = { ...facts, answered: was }; expect([(await item(id)).factsFresh, (await send(await sign(id))).json.error]).toEqual([false, W.needsCheck]) }
    D.rows[0].facts_check = facts; expect(await send(await sign(id))).toMatchObject({ status: 200 })
  })
  it('nobody signs an item anew while its own check says that something is wrong', async () => {
    const id = await published(), i = await item(id); await send({ action: 'facts-save', id, mark: i.mark, answer: check(D.rows[0], ['t2']), door: 'copy' })
    expect((await send({ action: 'declare', id, mark: i.mark, interest: 'The company holds shares.', reason: 'An interest was not declared.', name: 'B Person' })).json.error).toBe(W.needsMending); expect(D.rows[0].interest).toBe('none')
  })
  it('an item whose brief no rule reads any more is opened, withdrawn or deleted; nothing else, and no error page', async () => {
    const id = await published(), other = structuredClone(D.rows[0]); (D.rows[0].brief as { brief: Row }).brief.contentType = 'gone'
    const i = await item(id); expect([i.stale, i.title, i.factsCost]).toEqual([true, other.title, '']); expect(String(i.html)).toContain('What happened')
    expect(await send({ action: 'facts-prompt', id, mark: i.mark })).toMatchObject({ status: 409, json: { error: W.stale } })
    expect(await send({ action: 'withdraw', id, mark: i.mark, reason: 'The source was withdrawn by the company.' })).toMatchObject({ status: 200 }); expect(D.rows[0].status).toBe('withdrawn'); expect(D.reports).toEqual([])
    D.rows = []; const second = await draft(); D.rows[0].brief = {}; expect(await send({ action: 'remove', id: second, mark: (await item(second)).mark })).toMatchObject({ status: 200 })
  })
  it('who signs, signs the check that was shown: another check kept since is refused, by the desk and in the write', async () => {
    const id = await checkedDraft(), seen = await sign(id); D.rows[0].checked_at = '2026-12-04T11:00:00Z'
    expect(await send(seen)).toMatchObject({ status: 409, json: { error: W.otherCheck } }); expect(D.rows[0].status).toBe('draft'); expect(await send(await sign(id))).toMatchObject({ status: 200 })
  })
  it('the declared interest of a published item is changed with a reason and a name; the text and its check stand', async () => {
    const id = await published(), i = await item(id), say = (more: Row) => send({ action: 'declare', id, mark: i.mark, interest: 'The company holds shares in the group.', reason: 'An interest was not declared.', name: 'B Person', ...more })
    for (const [more, error] of [[{ interest: 'None' }, W.sameInterest], [{ interest: '' }, W.needsInterest], [{ reason: 'short' }, W.needsReason], [{ name: '' }, W.needsName]] as const) expect((await say(more)).json.error).toBe(error)
    expect(await say({})).toMatchObject({ status: 200 }); expect(D.rows[0]).toMatchObject({ interest: 'The company holds shares in the group.', signed_by: 'B Person', status: 'published', title: i.title, corrections: [{ on: TODAY, text: 'An interest was not declared.' }] })
    expect([(await item(id)).factsFresh, D.tags]).toEqual([true, ['news', 'news']])
    D.rows[0].corrections = Array.from({ length: 50 }, () => ({ on: TODAY, text: 'An older correction.' })); const tried = D.writes.length; expect((await say({ interest: 'none' })).json.error).toBe(W.fullList); expect(D.writes.length).toBe(tried)
    D.rows = []; const second = await draft(); expect((await send({ action: 'declare', id: second, mark: (await item(second)).mark, interest: 'none', reason: WHY, name: 'A Person' })).json.error).toBe(W.refusedByRule)
  })
  it('an answer asked for before midnight is kept after it; a prompt of more than seven days, or of tomorrow, is not', async () => {
    const at = (readOn: string) => ({ ...ITEM, readOn }), c = compilePrompt(briefOf(at(NIGHT)).brief); if (!isCompiled(c)) throw new Error('not compiled')
    const answer = JSON.stringify(newsOutput(c))
    expect((await send({ action: 'prompt', item: ITEM })).json.readOn).toBe(TODAY)
    expect((await send({ action: 'check', item: at(NIGHT), answer })).json.ready).toBe(true); expect((await send({ action: 'check', item: at(TODAY), answer })).json.ready).toBe(false)
    expect(await send({ action: 'save', item: at(NIGHT), answer, door: 'copy' })).toMatchObject({ status: 201 }); expect((D.rows[0].sources as Row[])[0].readOn).toBe(NIGHT)
    expect(await send({ action: 'check', item: at('2026-01-01'), answer })).toMatchObject({ status: 409, json: { error: W.oldPrompt } }); for (const no of ['2999-01-01', 'today', 3]) expect((await send({ action: 'check', item: { ...ITEM, readOn: no }, answer })).status).toBe(400)
  })
  it('a title that makes no address is refused in words, before anything is written', async () => {
    for (const title of ['Corrections', '\u6536\u5165']) {
      const o = newsOutput(compiled()); o.title = title; const answer = JSON.stringify(o), r = await send({ action: 'check', item: ITEM, answer })
      expect([title, r.json.ready, r.json.problems, r.json.html]).toEqual([title, false, [W.badTitle], '']); expect(await send({ action: 'save', item: ITEM, answer, door: 'copy' })).toMatchObject({ status: 409, json: { problems: [W.badTitle] } })
    }
    expect(D.writes).toEqual([])
  })
  it('an emptied box takes its words out; the sections still go through the gate', async () => {
    const id = await draft(); const s = D.rows[0].sections as { id: string; blocks: Row[] }[]
    s[0].blocks.push({ type: 'heading', level: 3, text: 'The figures' }, { type: 'table', caption: 'Profit before tax', columns: ['Item', 'Amount [s1]'], rows: [['Before', '£18.6 million'], ['After', '£14.4 million']] }, { type: 'definition', term: 'Cut-off', text: 'The day a period ends for the count [s1].' }, { type: 'list', style: 'bullet', items: ['One entry [s1].', 'Another entry [s1].'] })
    const i = await item(id), t = i.texts as { at: string; what: string; text: string }[], texts = (now: Record<string, string>) => t.map(x => ({ at: x.at, text: now[x.text] ?? x.text }))
    expect(t.filter(x => x.what !== 'text').map(x => [x.what, x.text])).toEqual([['heading', 'The figures'], ['caption', 'Profit before tax'], ['cell', 'Item'], ['cell', 'Amount [s1]'], ['cell', 'Before'], ['cell', '£18.6 million'], ['cell', 'After'], ['cell', '£14.4 million'], ['term', 'Cut-off']])
    expect(await send(edited(i, { texts: texts({ 'The figures': '', Before: 'As first told', 'The day a period ends for the count [s1].': '', 'One entry [s1].': '' }) }))).toMatchObject({ status: 200 })
    const kept = (D.rows[0].sections as { blocks: Row[] }[])[0].blocks.slice(2); expect(kept).toEqual([{ type: 'table', caption: 'Profit before tax', columns: ['Item', 'Amount [s1]'], rows: [['As first told', '£18.6 million'], ['After', '£14.4 million']] }, { type: 'paragraph', text: 'Another entry [s1].' }])
    const j = await item(id); expect(await send(edited(j, { texts: (j.texts as Row[]).map(x => ({ at: x.at, text: ['Profit before tax', 'Another entry [s1].'].includes(x.text as string) ? '' : x.text })) }))).toMatchObject({ status: 200 }); expect((D.rows[0].sections as { blocks: Row[] }[])[0].blocks).toHaveLength(2)
    ;(D.rows[0].sections as { blocks: Row[] }[])[0].blocks.push({ type: 'definition', term: 'Cut-off', text: 'The day a period ends for the count [s1].' }); const d = await item(id)
    expect(await send(edited(d, { texts: (d.texts as Row[]).map(x => ({ at: x.at, text: x.text === 'Cut-off' ? 'Cut-off day' : x.text })) }))).toMatchObject({ status: 200 }); expect((D.rows[0].sections as { blocks: Row[] }[])[0].blocks[2]).toMatchObject({ term: 'Cut-off day', text: 'The day a period ends for the count [s1].' })
    // A heading left with nothing under it goes; one that had nothing under it before is left alone. A row emptied whole goes.
    ;(D.rows[0].sections as { blocks: Row[] }[])[0].blocks.splice(2, 1, { type: 'heading', level: 3, text: 'Dates' }, { type: 'paragraph', text: 'The office was open [s1].' }, { type: 'heading', level: 3, text: 'Amounts' }, { type: 'table', caption: 'Profit', columns: ['Item', 'Amount [s1]'], rows: [['Before', '£18.6 million'], ['After', '£14.4 million'], ['Third', '£4.2 million']] }, { type: 'heading', level: 3, text: 'Last' }); const h = await item(id)
    expect(await send(edited(h, { texts: (h.texts as Row[]).map(x => ({ at: x.at, text: ['The office was open [s1].', 'Third', '£4.2 million'].includes(x.text as string) ? '' : x.text })) }))).toMatchObject({ status: 200 })
    const left = (D.rows[0].sections as { blocks: Row[] }[])[0].blocks; expect(left.map(b => b.type)).toEqual(['paragraph', 'paragraph', 'heading', 'table', 'heading']) ; expect((left[3].rows as unknown[]).length).toBe(2)
    const k = await item(id); expect(await send(edited(k, { texts: (k.texts as Row[]).map(x => ({ at: x.at, text: String(x.at).startsWith('what-happened') ? '' : x.text })) }))).toMatchObject({ status: 409, json: { error: W.refused } })
  })
  it('the desk is given what the official sources published, and asks the database for nothing', async () => { D.fail = '57014'; expect(await send(null, '?leads=1')).toEqual({ status: 200, json: { leads: [{ title: 'A title' }], silent: [] } }) })
  it('a change that is kept but not yet shown says so', async () => {
    const id = await checkedDraft(); D.failTag = true; expect((await send(await sign(id))).json).toEqual({ success: true, late: W.late }); expect((D.reports[0] as unknown[])[0]).toBe('admin news cache refresh failed')
  })
})
