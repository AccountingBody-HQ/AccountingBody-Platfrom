// The quality stage (release B4): its handler, on the planner's in-memory database, which plays the functions of
// migrations/0062 to 0066 and refuses what they refuse.
import { CUT_BEFORE_A_WORD, CUT_BEFORE_A_WORD_PROBLEM, because } from '@/lib/ai-why'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ACADEMIC_AREAS, compilePrompt, isCompiled, type CompiledPrompt } from '@/lib/content-engine'
import { designOutput } from '@/lib/content-engine/fixtures/course'
import { CHECK_MODEL, MAX_OUTPUT_TOKENS_CHECK, OUTSIDE_AI_MODEL } from '@/lib/content-studio/config'
import { CHECK_PRICES } from '@/lib/content-studio/cost'
import { readItems, type DesignItem } from '@/lib/course-assessments/brief'
import { readDesign, type ApprovedDesign } from '@/lib/course-lessons/brief'
import { plannerClient, plannerDb, type PlannerDb, type Row } from '@/lib/course-planner/fixtures/fake-db'
import { designBriefOf, parsePlanChoices, type PlanChoices } from '@/lib/course-planner/plan'
import { CHECK_CUT_OFF_PROBLEM, checkPromptOf, checkSpent, checksCounted, checksMost, isCurrentCheck, isSubject, newCheckMaking, readCheckMaking, type CheckMaking } from './making'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { QUALITY_WORDING as W } from './wording'

const state = vi.hoisted(() => ({ signedIn: true, db: null as unknown, aiCalls: [] as { model: string; messages: { content: string }[]; max_tokens: number }[], aiAnswers: [] as string[], aiFails: false, reports: [] as unknown[][], stops: [] as string[], onAi: null as null | (() => void), tags: [] as string[] }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: (tag: string) => { state.tags.push(tag) } }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => state.signedIn, signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }) }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => plannerClient(state.db as PlannerDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { state.reports.push(a) } }))
vi.mock('@/lib/subjects', async () => {
  const rules = await import('@/lib/subjects-rules')
  return { readSubjects: async () => rules.sortSubjects(rules.BUILT_IN_SUBJECTS) }
})
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (params: { model: string; messages: { content: string }[]; max_tokens: number }) => {
        state.aiCalls.push(params)
        state.onAi?.()
        if (state.aiFails) throw new Error('invented failure')
        return { content: [{ type: 'text', text: state.aiAnswers.shift() ?? '{}' }], stop_reason: state.stops.shift() ?? 'end_turn', usage: { input_tokens: 1000, output_tokens: 500 } }
      },
    }
  },
}))

import { costMicros, handleCourses, handleDesign, handleSources } from '@/lib/course-planner/http'
import { handleAssessments } from '@/lib/course-assessments/http'
import { handleLessons } from '@/lib/course-lessons/http'
import { handleQuality, factsOf } from './http'

const BODY = { title: 'Working capital for a small trader', description: 'Manage the cash tied up in trading.', audience: 'Owners of small trading businesses who keep their own books.', aim: 'Manage the cash tied up in inventory, customers and suppliers.', size: 'short', level: 'acca', subject: 'financial-management', difficulty: 'intermediate' }
const CHOICES = (parsePlanChoices(BODY) as { ok: true; choices: PlanChoices }).choices
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
function designCompiled(): CompiledPrompt {
  const made = designBriefOf(CHOICES, [])
  if (!made.ok) throw new Error('no brief')
  const c = compilePrompt(made.brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}
const SAVED = designOutput(designCompiled())
const DESIGN = readDesign(1, SAVED) as ApprovedDesign
const ITEMS = readItems(SAVED) as DesignItem[]
const TOTAL = DESIGN.lessons.length
const MOST = (TOTAL + 1) * 3
const PRICE = costMicros(1000, 500, CHECK_PRICES)

type Handler = (req: NextRequest) => Promise<NextResponse>
async function send(handler: Handler, method: string, body?: unknown, query = ''): Promise<{ status: number; json: Record<string, unknown> }> {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) }
  const res = await handler(new NextRequest(`http://localhost/api/test${query}`, init))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}
let db: PlannerDb
let courseId: string
let sourceId: string
const table = (name: string): Row[] => (db.tables[name] ??= [])
const jobs = () => table('production_jobs').filter(j => j.kind === 'course-check')
const makingOf = (job: Row): CheckMaking => (job.steps as CheckMaking[])[0]
const post = (body: Record<string, unknown>) => send(handleQuality, 'POST', { courseId, ...body })
const read = (query = '') => send(handleQuality, 'GET', undefined, `?course=${courseId}${query}`)
type LessonView = { key: string; title: string; state: string; at: string; counts?: Record<string, number> }
const statesOf = async () => ((await read()).json.lessons as LessonView[]).map(l => l.state)

/** Writes lesson `i` as the lessons tool's function keeps it; every lesson but the last cites the source. */
async function writeLesson(i: number, more = ''): Promise<void> {
  const cites = i < TOTAL
  const text = `Stock is held for resale${cites ? ' [s1]' : ''}. Harbour Tiles counts it each month.${more}`
  const item = { title: DESIGN.lessons[i - 1].title, content: '<p>x</p>', excerpt: 'e', content_blocks: { sections: [{ id: 'teaching', blocks: [{ type: 'paragraph', text }] }, { id: 'sources-used', blocks: [{ type: 'paragraph', text: '[s1] What stock is.' }] }] }, read_time: 3, ai_summary: 's', ai_key_terms: [], blueprint: 'course-lesson', prompt_id: 'p', prompt_version: 'v', model: 'm', quality_score: 90, valid_as_at: null, difficulty: 'intermediate' }
  const r = await plannerClient(db).rpc('course_lesson_store', { p_course: courseId, p_version: 1, p_key: `l${i}`, p_item: item, p_cited: cites ? [{ source: sourceId, mark: 's1' }] : [], p_job: null, p_claim: null, p_steps: [] })
  expect(r.error).toBeNull()
}
const writeAll = async () => { for (let i = 1; i <= TOTAL; i++) await writeLesson(i) }
const textOf = (i: number): Row => ((((table('articles').find(a => String(a.slug).endsWith(`-l${i}`)) as Row).content_blocks as Row).sections as Row[])[0].blocks as Row[])[0]
const makeItems = () => ITEMS.forEach(i => {
  const id = `set-${i.key}`
  table('question_sets').push({ id, course_id: courseId, design_version: 1, item_key: i.key, title: i.title, status: 'draft' })
  table('questions').push({ id: `q-${i.key}`, set_id: id, question_order: 1, question_text: `What is ${i.key}?`, option_a: 'One', option_b: 'Two', option_c: 'Three', option_d: 'Four', correct_index: 1, explanation: 'Because it is two.', writing_model_answer: null, writing_explanation: null })
})
const GOOD = JSON.stringify({ statements: [{ at: 't1', verdict: 'supported', sources: ['s1'], note: '' }, { at: 't2', verdict: 'no-source', sources: [], note: '' }] })
const REVIEW = (score = 3) => JSON.stringify({ areas: ACADEMIC_AREAS.map(area => ({ area, score: area === 'depth' ? score : 5, findings: area === 'depth' ? [{ where: ['l1'], problem: 'It stops early.', suggestion: 'Add a case.' }] : [] })), overall: 'Sound. Depth comes first.' })

async function start(check: string, key: string, again?: boolean): Promise<string> {
  const r = await post({ action: 'start', check, key, ...(again === undefined ? {} : { again }) })
  expect([r.status, r.json.check, r.json.key]).toEqual([201, check, key])
  return r.json.job as string
}
const paste = async (check: string, key: string, text: string, again?: boolean) => { const job = await start(check, key, again); return post({ action: 'answer', job, text }) }
/** Everything the sign-off needs, by the free way. */
async function ready(): Promise<string> {
  await writeAll(); makeItems()
  for (let i = 1; i < TOTAL; i++) expect((await paste('claims', `l${i}`, GOOD)).status).toBe(201)
  expect((await paste('academic', 'course', REVIEW())).status).toBe(201)
  const s = (await read()).json
  expect(s.ready).toBe(true)
  return s.state as string
}

beforeEach(async () => {
  state.signedIn = true; state.aiCalls = []; state.aiAnswers = []; state.aiFails = false; state.stops = []; state.onAi = null; state.reports = []; state.tags = []
  db = plannerDb({ courses: [] })
  state.db = db
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key-not-real')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  courseId = (await send(handleCourses, 'POST', BODY)).json.id as string
  sourceId = (await send(handleSources, 'POST', { courseId, title: 'Inventories', publisher: 'A public body', note: 'Stock is what a trader holds in order to sell it.', address: 'https://example.org/stock' })).json.id as string
  table('course_designs').push({ course_id: courseId, version: 1, state: 'draft', design: clone(SAVED), approved_at: null, created_at: '2026-12-26T10:00:00Z' })
  expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 1 })).json).toEqual({ success: true })
  db.rpcs = []
})

describe('the state of the stage', () => {
  it('is behind the session, and needs an approved design', async () => {
    state.signedIn = false
    expect((await read()).status).toBe(401)
    expect((await post({ action: 'sign', state: 'x', name: 'A B' })).status).toBe(401)
    state.signedIn = true
    table('course_designs')[0].state = 'draft'
    expect([(await read()).status, (await read()).json.error]).toEqual([409, W.noDesign])
  })

  it('says of every lesson whether it is written, cites a source, is checked and is checked as it stands', async () => {
    expect((await read()).json).toMatchObject({ version: 1, limit: MOST, used: 0, spent: false, ready: false, signoff: null, making: null, review: { state: 'missing', cost: '', why: '' } })
    await writeLesson(1); await writeLesson(2)
    expect((await statesOf()).slice(0, 3)).toEqual(['unchecked', 'unchecked', 'missing'])
    expect((await paste('claims', 'l1', GOOD)).json).toEqual({ state: 'saved', check: 'claims', key: 'l1', counts: { supported: 1, notSupported: 0, noSource: 1, calculationWrong: 0, missed: 0, aside: 0, look: 1 } })
    expect((await statesOf()).slice(0, 2)).toEqual(['fresh', 'unchecked'])
    // The passage a lesson was written from is part of what was checked: another passage, another check.
    table('content_sources')[0].passage = 'Another passage.'
    expect((await statesOf()).slice(0, 2)).toEqual(['old', 'unchecked'])
    for (let i = 3; i <= TOTAL; i++) await writeLesson(i)
    expect((await statesOf())[TOTAL - 1]).toBe('uncited')
    expect((await read()).json.review).toMatchObject({ state: 'unchecked' })
  })

  // NZZZZZZZO (C): the line above the list gave the first open lesson's price for every button.
  it('says beside EACH check the most one press of it can cost, at the CHECKING model\'s prices, also when it is checked already', async () => {
    await writeAll()
    const second = table('articles').find(a => String(a.slug).endsWith('-l2')) as Row
    ;(((second.content_blocks as Row).sections as Row[])[0].blocks as Row[]).push(...Array.from({ length: 15 }, () => ({ type: 'paragraph', text: 'It says a little more. '.repeat(45).trim() })))
    expect((await paste('claims', 'l1', GOOD)).status).toBe(201)
    const s = (await read()).json, rows = s.lessons as { state: string; cost: string; why: string }[], of = (r: { cost: string }) => Number(r.cost.slice(1))
    // The answer's room alone is 32,000 x $20 a million = $0.64.
    expect([rows[0].state, of(rows[0]) >= 0.64, of(rows[0]) < 0.7]).toEqual(['fresh', true, true])
    expect(of(rows[1])).toBeGreaterThan(of(rows[0]))
    expect(of(s.review as { cost: string })).toBeGreaterThanOrEqual(0.64)
    // A lesson that cites nothing has no price: it has no button.
    expect([rows[TOTAL - 1].state, rows[TOTAL - 1].cost, rows[TOTAL - 1].why]).toEqual(['uncited', '', ''])
  })

  // NZZZZZZZO (G)
  it('a check whose prompt cannot be built says why beside its button; the stage and the other checks stay', async () => {
    await writeAll()
    const was = textOf(1).text
    textOf(1).text = 'Too long [s1]. ' + 'x'.repeat(60000)
    const s = (await read()).json, rows = s.lessons as { cost: string; why: string }[]
    expect([rows[0].cost, rows[0].why.startsWith('This cannot be checked as it stands.'), rows[1].why]).toEqual(['', true, ''])
    // A plan that can no longer be read (its level is no longer offered): the review alone stops.
    textOf(1).text = was; (table('course_plans')[0].brief as Row).size = 'no-such-size'
    const later = await read()
    expect([later.status, (later.json.review as { cost: string }).cost, (later.json.review as { why: string }).why !== '', (later.json.lessons as unknown[]).length]).toEqual([200, '', true, TOTAL])
    expect(((await read()).json.lessons as { cost: string }[])[0].cost).not.toBe('')
  })

  it('a table that cannot be read while a price is worked out is a failure, never a sentence beside a button', async () => {
    await writeAll(); db.failing.add('question_sets')
    expect([(await read()).status, (await read()).json.error]).toEqual([500, W.somethingWrong])
  })
})

describe('a check is made only on a press, and never for nothing', () => {
  it('starting one, reading its prompt and pasting an answer ask nothing of the platform\'s AI and cost nothing', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    const p = (await post({ action: 'prompt', job })).json.prompt as string
    expect(p).toContain('t1: Stock is held for resale [s1].\nt2: Harbour Tiles counts it each month.')
    expect(p).toContain('PASSAGE:\nStock is what a trader holds in order to sell it.')
    // The list of the sources says nothing of the subject: it is not checked.
    expect(p).not.toContain('What stock is.')
    expect((await post({ action: 'answer', job, text: GOOD })).status).toBe(201)
    expect([state.aiCalls.length, jobs()[0].cost_micros, jobs()[0].state, makingOf(jobs()[0]).outside, table('course_checks')[0].model]).toEqual([0, 0, 'done', 1, OUTSIDE_AI_MODEL])
  })

  it('a lesson not written, one that cites nothing, a name that is none and a review before the last lesson start nothing', async () => {
    const no = async (check: string, key: string) => { const r = await post({ action: 'start', check, key }); return [r.status, r.json.error] }
    expect(await no('claims', 'l1')).toEqual([409, W.notWritten])
    expect(await no('academic', 'course')).toEqual([409, W.reviewWaits])
    await writeAll()
    expect(await no('claims', `l${TOTAL}`)).toEqual([409, W.uncited])
    expect(await no('claims', 'l99')).toEqual([409, W.noSubject])
    for (const [check, key] of [['claims', 'course'], ['academic', 'l1'], ['style', 'l1']]) expect(await no(check, key)).toEqual([409, W.noSubject])
    table('content_sources')[0].passage = ''
    expect((await no('claims', 'l1'))[1]).toContain('This cannot be checked as it stands.')
    expect(jobs()).toEqual([])
  })

  it('a check of a text that has not changed is made again only with the clear word', async () => {
    await writeLesson(1); await paste('claims', 'l1', GOOD)
    expect((await post({ action: 'start', check: 'claims', key: 'l1' })).json.error).toBe(W.alreadyChecked)
    const id = table('course_checks')[0].id
    expect((await paste('claims', 'l1', GOOD, true)).status).toBe(201)
    expect(table('course_checks').map(k => k.id)).toEqual([id])
    textOf(1).text = 'Stock is not held [s1]. Harbour Tiles counts it.'
    await start('claims', 'l1')
  })

  it('one check at a time', async () => {
    await writeLesson(1); await writeLesson(2)
    const job = await start('claims', 'l1')
    expect((await post({ action: 'start', check: 'claims', key: 'l2' })).json).toEqual({ error: W.makingExists, job, check: 'claims', key: 'l1' })
    expect((await post({ action: 'cancel', job })).json).toEqual({ success: true })
    expect((await post({ action: 'step', job })).json).toEqual({ error: W.makingOver })
    await start('claims', 'l2')
  })
})

describe('the platform\'s way', () => {
  it('asks the CHECKING model once, counts the request, records its cost at the checking model\'s prices and keeps the answer', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiAnswers = [GOOD]
    expect((await post({ action: 'step', job })).status).toBe(201)
    expect(state.aiCalls.map(c => [c.model, c.max_tokens])).toEqual([[CHECK_MODEL, MAX_OUTPUT_TOKENS_CHECK]])
    expect([jobs()[0].cost_micros, makingOf(jobs()[0]).requests, makingOf(jobs()[0]).inputTokens, table('course_checks')[0].model]).toEqual([PRICE, 1, 1000, CHECK_MODEL])
    expect(PRICE).toBe(1000 * 4 + 500 * 20)
    expect((await read()).json).toMatchObject({ used: 1 })
    // Nothing of the lesson is touched.
    expect(textOf(1).text).toBe('Stock is held for resale [s1]. Harbour Tiles counts it each month.')
  })

  it('an answer that cannot be read is asked for again with its problems, and after three the model is not asked', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    const bad = JSON.stringify({ statements: [{ at: 't9', verdict: 'supported', sources: ['s1'], note: '' }] })
    state.aiAnswers = [bad, bad, bad, GOOD]
    expect((await post({ action: 'step', job })).json).toEqual({ state: 'running', retry: true, problems: ['Entry 1: names a sentence the lesson does not have ("t9").'] })
    await post({ action: 'step', job })
    expect(state.aiCalls[1].messages[0].content).toContain('AN EARLIER ANSWER WAS NOT ACCEPTED.')
    expect((await post({ action: 'step', job })).json).toMatchObject({ state: 'waiting', error: W.waitsTries })
    expect((await post({ action: 'step', job })).json.error).toBe(W.waitsTries)
    expect([state.aiCalls.length, table('course_checks').length, jobs()[0].cost_micros]).toEqual([3, 0, 3 * PRICE])
    // The free way still works.
    expect((await post({ action: 'answer', job, text: GOOD })).status).toBe(201)
  })

  it('a cut-off answer is never read: it is asked for once more, more briefly, then not again', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiAnswers = [GOOD, GOOD]; state.stops = ['max_tokens', 'max_tokens']
    expect((await post({ action: 'step', job })).json).toEqual({ state: 'running', retry: true, problems: [CHECK_CUT_OFF_PROBLEM] })
    expect((await post({ action: 'step', job })).json).toMatchObject({ state: 'waiting', error: W.waitsCut })
    expect([table('course_checks').length, jobs()[0].cost_micros]).toEqual([0, 2 * PRICE])
  })

  it('no answer at all is said, costs nothing known and is forgiven in the count; no key is no request', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiFails = true
    expect((await post({ action: 'step', job })).json).toEqual({ state: 'running', error: because(W.aiFailed, 'error') })
    expect([(await read()).json.used, makingOf(jobs()[0]).requests, jobs()[0].cost_micros]).toEqual([0, 1, 0])
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    expect((await post({ action: 'step', job })).json).toEqual({ state: 'running', error: W.aiNoKey })
    expect(makingOf(jobs()[0]).requests).toBe(1)
  })

  it('a design\'s checks together ask at most three times for each lesson and for the course', async () => {
    await writeLesson(1)
    table('production_jobs').push({ id: 'old', kind: 'course-check', state: 'cancelled', subject_kind: 'course', subject_id: courseId, cost_micros: 0, steps: [{ version: 1, requests: MOST }], created_at: '2026-12-01T00:00:00Z' })
    const job = await start('claims', 'l1')
    expect((await post({ action: 'step', job })).json).toMatchObject({ state: 'waiting', error: W.waitsDesign(MOST) })
    expect([state.aiCalls.length, (await read()).json.spent]).toEqual([0, true])
  })

  it('a cost that cannot be added is said and reported, and the check is kept all the same', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiAnswers = [GOOD]; db.rpcErrors.job_cost_add = 'XX000'
    expect((await post({ action: 'step', job })).status).toBe(201)
    expect([(await read()).json.costMissing, state.reports.length]).toEqual([true, 1])
  })
})

describe('an answer speaks of ONE text', () => {
  it('a lesson changed after its check was started ends it: the numbers would point at other sentences', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    textOf(1).text = 'A new first sentence. Stock is held for resale [s1]. Harbour Tiles counts it each month.'
    expect((await read()).json).toMatchObject({ making: null, stale: true, staleCost: '$0.00' })
    expect((await post({ action: 'answer', job, text: GOOD })).json).toEqual({ error: W.textChanged })
    expect([jobs()[0].state, table('course_checks').length]).toEqual(['cancelled', 0])
  })

  it('a lesson changed WHILE the model answers: the database refuses the check, what it cost stays, and the record is closed on the next press', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiAnswers = [GOOD]; state.onAi = () => { textOf(1).text = 'Changed meanwhile [s1].' }
    expect((await post({ action: 'step', job })).json).toEqual({ error: W.saveRefused })
    expect([table('course_checks').length, jobs()[0].state, jobs()[0].cost_micros]).toEqual([0, 'running', PRICE])
    await start('claims', 'l1')
    expect(jobs().map(j => j.state).sort()).toEqual(['cancelled', 'running'])
  })

  it('a check in hand that was cancelled while the model answered is not kept', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiAnswers = [GOOD]; state.onAi = () => { Object.assign(jobs()[0], { state: 'cancelled', error_code: 'cancelled' }) }
    expect((await post({ action: 'step', job })).status).toBe(409)
    expect(table('course_checks')).toEqual([])
  })
})

describe('the record of a request', () => {
  it('counts the request BEFORE the model is asked: a request that never ends is still counted', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    let atTheAsk = -1
    state.aiAnswers = [GOOD]; state.onAi = () => { atTheAsk = makingOf(jobs()[0]).requests }
    await post({ action: 'step', job })
    expect(atTheAsk).toBe(1)
  })

  it('the problems of a PASTED answer are shown in the prompt to copy, and never sent to the checking model', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    expect((await post({ action: 'answer', job, text: JSON.stringify({ statements: [{ at: 't9', verdict: 'supported', sources: ['s1'], note: '' }] }) })).json.retry).toBe(true)
    expect([makingOf(jobs()[0]).tries, makingOf(jobs()[0]).pasted]).toEqual([0, true])
    expect((await post({ action: 'prompt', job })).json.prompt).toContain('AN EARLIER ANSWER WAS NOT ACCEPTED.')
    state.aiAnswers = [GOOD]
    expect((await post({ action: 'step', job })).status).toBe(201)
    expect(state.aiCalls[0].messages[0].content).not.toContain('AN EARLIER ANSWER WAS NOT ACCEPTED.')
  })

  it('an answer cut off before its first word counts as a cut-off answer, and is not asked again by itself (D1149)', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiAnswers = ['']; state.stops = ['max_tokens']
    expect((await post({ action: 'step', job })).json).toEqual({ state: 'running', error: CUT_BEFORE_A_WORD })
    expect(makingOf(jobs()[0]).problems).toEqual([CUT_BEFORE_A_WORD_PROBLEM])
    expect([makingOf(jobs()[0]).cut, jobs()[0].cost_micros]).toEqual([1, PRICE])
  })

  it('after two cut-off answers the next press asks nothing', async () => {
    await writeLesson(1)
    const job = await start('claims', 'l1')
    state.aiAnswers = [GOOD, GOOD, GOOD]; state.stops = ['max_tokens', 'max_tokens']
    await post({ action: 'step', job }); await post({ action: 'step', job })
    expect((await post({ action: 'step', job })).json).toMatchObject({ state: 'waiting', error: W.waitsCut })
    expect(state.aiCalls.length).toBe(2)
  })

  it('two presses in the same moment: the database takes one, and the other is told which is in hand', async () => {
    await writeLesson(1)
    const both = await Promise.all([post({ action: 'start', check: 'claims', key: 'l1' }), post({ action: 'start', check: 'claims', key: 'l1' })])
    expect(both.map(r => r.status).sort()).toEqual([201, 409])
    const made = both.find(r => r.status === 201)?.json.job
    expect(both.find(r => r.status === 409)?.json).toEqual({ error: W.makingExists, job: made, check: 'claims', key: 'l1' })
    expect(jobs().length).toBe(1)
  })

  it('its rules, one by one', () => {
    const m = newCheckMaking('claims', 'l1', 2, 'p', 'f')
    expect([isCurrentCheck(m, 2, 'p', 'f'), isCurrentCheck(m, 1, 'p', 'f'), isCurrentCheck(m, 2, 'q', 'f'), isCurrentCheck(m, 2, 'p', 'g')]).toEqual([true, false, false, false])
    expect([checksMost(5), checksCounted(10, 2), checksCounted(10, 9) > 1, checksCounted(1, 3)]).toEqual([18, 8, true, 0])
    expect([checkSpent({ cut: 0, tries: 0 }, 17, 5), checkSpent({ cut: 2, tries: 3 }, 18, 5), checkSpent({ cut: 2, tries: 3 }, 0, 5), checkSpent({ cut: 1, tries: 3 }, 0, 5)]).toEqual([null, 'design', 'cut', 'tries'])
    expect([isSubject('claims', 'l12'), isSubject('claims', 'course'), isSubject('claims', 'l0'), isSubject('academic', 'course'), isSubject('academic', 'l1'), isSubject('sign', 'l1')]).toEqual([true, false, false, true, false, false])
    expect(readCheckMaking([m])).toEqual(m)
    for (const odd of [null, [], [m, m], [{ ...m, kind: 'lesson' }], [{ ...m, stamp: '' }], [{ ...m, prompt: 7 }], [{ ...m, requests: -1 }], [{ ...m, problems: [1] }], [{ ...m, pasted: 'yes' }]]) expect(readCheckMaking(odd)).toBeNull()
    expect(checkPromptOf({ problems: ['One.'] }, 'P', true)).toBe('P\n\nAN EARLIER ANSWER WAS NOT ACCEPTED. Return the whole answer again, with exactly these points mended:\n- One.')
  })
})

describe('the review of the whole course', () => {
  it('is given the level, the running case, every lesson and every question with its answer', async () => {
    await writeAll(); makeItems()
    table('question_cases').push({ id: 'c', set_id: `set-${ITEMS[2].key}`, title: 'The exhibit', exhibit_html: '<p>Figures &amp; facts.</p>' })
    const p = (await post({ action: 'prompt', job: await start('academic', 'course') })).json.prompt as string
    expect(p).toContain('Level: ACCA level, intermediate')
    expect(p).toContain(`The running case: ${DESIGN.runningCase.name}: `)
    for (const l of DESIGN.lessons) expect(p).toContain(`LESSON ${l.key} — ${l.title}\nKey concepts\nStock is held for resale`)
    expect(p).toContain('Q1. What is a1?\nA. One\nB. Two\nC. Three\nD. Four\nAnswer: B. Because it is two.')
    expect(p).toContain('Exhibit for every question of this item — The exhibit\nFigures & facts.')
  })

  it('is kept with its lowest score, and is old as soon as a lesson or an assessment changes', async () => {
    await writeAll(); makeItems()
    expect((await paste('academic', 'course', REVIEW(2))).json).toEqual({ state: 'saved', check: 'academic', key: 'course', lowest: 2 })
    expect((await read()).json.review).toMatchObject({ state: 'fresh', lowest: 2 })
    table('questions')[0].question_text = 'Another question?'
    expect((await read()).json.review).toMatchObject({ state: 'old' })
  })
})

describe('a kept check is read whole', () => {
  it('with the lesson\'s own words, who made it, and whether the text changed since', async () => {
    await writeLesson(1); await paste('claims', 'l1', GOOD)
    const r = await read('&check=claims&key=l1')
    expect([r.status, r.json.title, r.json.model, r.json.old]).toEqual([200, DESIGN.lessons[0].title, OUTSIDE_AI_MODEL, false])
    expect((r.json.result as { statements: Row[] }).statements[0]).toMatchObject({ at: 't1', text: 'Stock is held for resale [s1].', verdict: 'supported' })
    // The numbers have names, while they are the ones the check used; none is given for an old check or for the review.
    expect((r.json.sources as Row[]).map(s => Object.keys(s))).toEqual([['id', 'title', 'publisher']])
    expect((r.json.sources as Row[])[0].id).toBe('s1')
    expect((r.json.sources as Row[])[0].title).not.toBe('')
    textOf(1).text = 'Changed [s1].'
    const old = (await read('&check=claims&key=l1')).json
    expect([old.old, old.sources]).toEqual([true, []])
    expect([(await read('&check=claims&key=l2')).status, (await read('&check=academic&key=course')).json.error]).toEqual([404, W.notKept])
  })
})

describe('what a check did not judge', () => {
  it('is counted in the row, in the answer and in the summary the signer sees; a sentence with two findings is one to look at', async () => {
    await writeLesson(1)
    textOf(1).text = 'Fact one holds [s1]. Fact two holds [s1]. Fact three gives 60 days [s1]. Is it so [s1]?'
    const r = await paste('claims', 'l1', JSON.stringify({ statements: [{ at: 't1', verdict: 'supported', sources: ['s1'], note: '' }, { at: 't3', verdict: 'not-supported', sources: ['s1'], note: 'It says 61.' }, { at: 't3', verdict: 'calculation-wrong', sources: [], note: 'It gives 61.' }], not_facts: ['t4'] }))
    expect(r.json.counts).toEqual({ supported: 1, notSupported: 1, noSource: 0, calculationWrong: 1, missed: 1, aside: 1, look: 2 })
    // NZZZZZZZS (a): more set aside than judged: whether that is right is for a person to see.
    textOf(1).text = 'Fact one holds [s1]. Is it so [s1]? Why [s1]?'
    expect((await paste('claims', 'l1', JSON.stringify({ statements: [{ at: 't1', verdict: 'supported', sources: ['s1'], note: '' }], not_facts: ['t2', 't3'] }))).json.counts).toMatchObject({ supported: 1, aside: 2, look: 2 })
    textOf(1).text = 'Fact one holds [s1]. Fact two holds [s1]. Fact three holds [s1]. Is it so [s1]?'
    expect((await paste('claims', 'l1', JSON.stringify({ statements: ['t1', 't2'].map(at => ({ at, verdict: 'supported', sources: ['s1'], note: '' })), not_facts: ['t4'] }))).json.counts).toMatchObject({ missed: 1, aside: 1, look: 1 })
    const s = (await read()).json
    expect([(s.lessons as LessonView[])[0].counts?.missed, (s.summary as { missed: number; aside: number }).missed, (s.summary as { missed: number; aside: number }).aside]).toEqual([1, 1, 1])
  })
})

describe('the sign-off', () => {
  it('is refused until every check is of the text as it stands and every assessment is made', async () => {
    await writeAll()
    const before = (await read()).json
    expect(before.ready).toBe(false)
    expect((await post({ action: 'sign', state: before.state, name: 'Alex Example' })).json).toEqual({ error: W.signRefused })
    expect(table('course_signoffs')).toEqual([])
    // It is refused here, before the database is asked (which would refuse it too).
    expect(db.rpcs.filter(r => JSON.stringify(r).includes('"course_sign"'))).toEqual([])
  })

  it('keeps the name; the course that changes afterwards no longer counts as signed', async () => {
    const stamp = await ready()
    expect((await read()).json.summary).toEqual({ notSupported: 0, noSource: TOTAL - 1, calculationWrong: 0, missed: 0, aside: 0, lowestScore: 3, uncited: 1 })
    expect((await post({ action: 'sign', state: stamp, name: '  Alex   Example ' })).status).toBe(201)
    expect((await read()).json.signoff).toMatchObject({ signer: 'Alex Example', current: true })
    textOf(1).text = 'Changed after the sign-off [s1].'
    expect((await read()).json).toMatchObject({ ready: false, signoff: { signer: 'Alex Example', current: false } })
  })

  it('a check made again after the page was loaded refuses the signature: the person did not see it', async () => {
    const stamp = await ready()
    expect((await paste('claims', 'l1', GOOD, true)).status).toBe(201)
    expect((await post({ action: 'sign', state: stamp, name: 'Alex Example' })).json).toEqual({ error: W.signRefused })
  })

  it('needs a name of 2 to 120 characters', async () => {
    const stamp = await ready()
    for (const name of ['', ' H ', 'x'.repeat(121), 7]) expect((await post({ action: 'sign', state: stamp, name })).json).toEqual({ error: W.signNeedsName })
    // The name is told to nobody but the database.
    expect(state.reports).toEqual([])
  })

  it('is taken back once, and its record stays', async () => {
    const stamp = await ready()
    await post({ action: 'sign', state: stamp, name: 'Alex Example' })
    const id = ((await read()).json.signoff as { id: string }).id
    expect((await post({ action: 'withdraw', signoff: id })).json).toEqual({ success: true })
    expect([(await read()).json.signoff, table('course_signoffs').length]).toEqual([null, 1])
    expect((await post({ action: 'withdraw', signoff: id })).json).toEqual({ error: W.withdrawRefused })
  })
})

describe('P1Z: the short summaries', () => {
  it('stand in what the person who signs is shown, one for each written lesson, as search results show them', async () => {
    expect((await read()).json.short).toEqual([]); await writeLesson(1)
    const short = (await read()).json.short as { title: string; summary: string }[], kept = db.tables.articles.find(a => a.ai_summary)
    expect(short).toHaveLength(1); expect(short[0].summary).toBe(kept?.ai_summary); expect(short[0].title).not.toBe('')
  })
})

describe('publishing', () => {
  const sign = async () => { const stamp = await ready(); expect((await post({ action: 'sign', state: stamp, name: 'Alex Example' })).status).toBe(201); return stamp }
  const courseRow = () => table('courses')[0]

  it('is offered for the signed course as it stands only; the public pages are renewed in the same press', async () => {
    const stamp = await ready()
    expect((await read()).json.live).toEqual({ on: false, address: `/free-courses/${courseRow().slug}` })
    // Not signed yet.
    expect(await post({ action: 'publish', state: stamp })).toEqual({ status: 409, json: { error: W.publishRefused } })
    expect((await post({ action: 'sign', state: stamp, name: 'Alex Example' })).status).toBe(201)
    // Another state than the one the page showed.
    expect((await post({ action: 'publish', state: 'another' })).json).toEqual({ error: W.publishRefused })
    expect([courseRow().status, state.tags]).toEqual(['draft', []])
    // Both were refused before the database was asked.
    expect(JSON.stringify(db.rpcs)).not.toContain('"course_publish"')
    db.rpcs = []
    expect(await post({ action: 'publish', state: stamp })).toEqual({ status: 201, json: { success: true } })
    expect([courseRow().status, state.tags]).toEqual(['published', ['courses']])
    expect(JSON.stringify(db.rpcs)).toContain('"course_publish"')
    expect((await read()).json).toMatchObject({ live: { on: true }, signoff: { current: true } })
  })

  it('a signed course that changed since is refused, and so is a second press', async () => {
    const stamp = await sign()
    const was = textOf(1).text
    textOf(1).text = 'Changed after the sign-off [s1].'
    expect((await post({ action: 'publish', state: (await read()).json.state })).json).toEqual({ error: W.publishRefused })
    textOf(1).text = was
    expect((await post({ action: 'publish', state: stamp })).status).toBe(201)
    expect(await post({ action: 'publish', state: stamp })).toEqual({ status: 409, json: { error: W.publishRefused } })
    expect(state.tags).toEqual(['courses'])
  })

  it('while it is live nothing is checked or signed anew, and its sign-off stays; taken back, all of it opens again', async () => {
    const stamp = await sign()
    await post({ action: 'publish', state: stamp })
    state.tags = []; const made = jobs().length
    expect(await post({ action: 'start', check: 'claims', key: 'l1', again: true })).toEqual({ status: 409, json: { error: W.liveStands } })
    expect((await post({ action: 'sign', state: stamp, name: 'Kim Example' })).json).toEqual({ error: W.liveStands })
    expect([jobs().length, state.aiCalls.length, table('course_signoffs').length]).toEqual([made, 0, 1])
    const signoff = ((await read()).json.signoff as { id: string }).id
    expect((await post({ action: 'withdraw', signoff })).json).toEqual({ error: PW.standsStill })
    expect(await post({ action: 'unpublish' })).toEqual({ status: 200, json: { success: true } })
    expect([courseRow().status, state.tags]).toEqual(['draft', ['courses']])
    expect(await post({ action: 'unpublish' })).toEqual({ status: 409, json: { error: W.unpublishRefused } })
    expect((await post({ action: 'withdraw', signoff })).status).toBe(200)
  })

  it('a live course can be taken back even when its design can no longer be read', async () => {
    await post({ action: 'publish', state: await sign() })
    table('course_designs')[0].design = {}
    expect((await read()).status).toBe(409)
    expect((await post({ action: 'unpublish' })).status).toBe(200)
  })

  it('takes nothing but its own fields, and renews no page when the database refuses or fails', async () => {
    const stamp = await sign()
    for (const body of [{ action: 'publish', state: stamp, name: 'x' }, { action: 'unpublish', state: stamp }]) expect((await post(body)).status).toBe(400)
    db.rpcErrors.course_publish = 'XX000'
    expect((await post({ action: 'publish', state: stamp })).status).toBe(500)
    expect(state.tags).toEqual([])
    // CS8: no answer: it may stand, so the visitors' copy is read anew.
    db.rpcErrors.course_publish = ''; expect(await post({ action: 'publish', state: stamp })).toMatchObject({ status: 504, json: { error: PW.unsure } }); expect(state.tags).toEqual(['courses'])
    delete db.rpcErrors.course_publish; await post({ action: 'publish', state: stamp }); state.tags.length = 0
    for (const [code, renewed] of [['XX000', []], ['', ['courses']]] as const) { db.rpcErrors.course_unpublish = code; expect((await post({ action: 'unpublish' })).status).toBe(code ? 500 : 504); expect(state.tags).toEqual(renewed) }
  })
})

describe('the request is read field by field', () => {
  it('refuses a field nobody asked for, an action it does not know and an empty paste', async () => {
    await writeLesson(1)
    expect((await post({ action: 'start', check: 'claims', key: 'l1', model: 'x' })).status).toBe(400)
    const job = await start('claims', 'l1')
    expect((await post({ action: 'publish', job })).status).toBe(400)
    expect((await post({ action: 'answer', job, text: ' ' })).json).toEqual({ error: W.answerNeeded })
    expect((await send(handleQuality, 'PUT', {})).status).toBe(400)
  })

  it('a table that cannot be read is said, never taken for an empty one', async () => {
    await writeLesson(1)
    for (const name of ['course_checks', 'content_source_uses', 'course_signoffs', 'production_jobs']) {
      db.failing.add(name)
      expect([name, (await read()).status, (await read()).json.error]).toEqual([name, 500, W.somethingWrong])
      db.failing.delete(name)
    }
    db.rpcErrors.course_quality_state = 'XX000'
    expect((await read()).json.error).toBe(W.somethingWrong)
  })

  it('asks through askAi with the checking model by name, in ONE place, and never on a reading', () => {
    const handler = readFileSync(join(process.cwd(), 'lib/course-quality/http.ts'), 'utf8')
    expect(handler.split('askAi(').length - 1).toBe(1)
    expect(handler).toContain('MAX_OUTPUT_TOKENS_CHECK, CHECK_MODEL)')
    expect(handler).not.toContain('STUDIO_MODEL')
  })

  it('its address checks the session itself, on both ways in, and has the time a long answer needs', () => {
    const api = join(process.cwd(), 'app/api')
    const admin = readdirSync(api).find(name => existsSync(join(api, name, 'course-planner/quality/route.ts'))) as string
    const route = readFileSync(join(api, admin, 'course-planner/quality/route.ts'), 'utf8')
    expect(route).toContain("export const runtime = 'nodejs'\nexport const maxDuration = 300\nexport const dynamic = 'force-dynamic'")
    for (const method of ['GET', 'POST']) expect(route).toContain(`export async function ${method}(req: NextRequest) {\n  if (!(await isAuthenticated(req))) return signedOutResponse()\n  return handleQuality(req)\n}`)
    expect(route.match(/export async function/g)?.length).toBe(2)
  })
})

describe('MW7: what is to be looked at in a claims check', () => {
  it('weighs what was set aside against the cited sentences only, and counts a sentence once', () => {
    const s = (at: string, verdict: string, cites: string[]) => ({ at, verdict, cites })
    const look = (statements: unknown[], aside: string[], missed: string[] = []) => (factsOf('claims', { statements, counts: { supported: statements.length }, aside: aside.map(at => ({ at })), missed: missed.map(at => ({ at })) }).counts as { look: number }).look
    // Three cited sentences judged, seven set aside, five without a mark called supported: the seven are to be looked at.
    expect(look([...['t1', 't2', 't3'].map(t => s(t, 'supported', ['s1'])), ...['t11', 't12', 't13', 't14', 't15'].map(t => s(t, 'supported', []))], ['t4', 't5', 't6', 't7', 't8', 't9', 't10'])).toBe(7)
    expect(look(['t1', 't2', 't3'].map(t => s(t, 'supported', ['s1'])), ['t4', 't5'])).toBe(0)
    // A cited sentence whose only entry is a wrong calculation is set aside as well: one sentence, one look.
    expect(look([s('t1', 'calculation-wrong', ['s1'])], ['t1'])).toBe(1)
    expect(look([s('t1', 'supported', ['s1'])], [], ['t2'])).toBe(1)
  })
})

describe('PG2: a course published chapter by chapter', () => {
  const row = () => table('courses')[0], part = async () => (await read()).json.part, choose = (chapters: unknown) => post({ action: 'part', chapters })
  /** The lessons and tests of the first chapter: l1 to l4, and the item whose outcomes they alone teach. */
  const first = DESIGN.lessons.filter(l => l.chapter === DESIGN.chapters[0].id).length
  const out = async (name = 'Alex Example') => { const stamp = (await read()).json.state; expect((await post({ action: 'sign', state: stamp, name })).status).toBe(201); return post({ action: 'publish', state: stamp }) }
  const statusOf = (i: number) => (table('articles').find(a => String(a.slug).endsWith(`-l${i}`)) as Row).status
  const chapterOne = async () => {
    for (let i = 1; i <= first; i++) await writeLesson(i)
    expect((await choose(1)).status).toBe(200)
    makeItems(); const wanted = ((await read()).json.items as { key: string }[]).map(i => i.key)
    table('question_sets').splice(0, 99, ...table('question_sets').filter(q => wanted.includes(String(q.item_key)))); table('questions').splice(0, 99, ...table('questions').filter(q => wanted.some(k => q.id === `q-${k}`)))
    for (let i = 1; i <= first; i++) expect((await paste('claims', `l${i}`, GOOD)).status).toBe(201)
    expect((await paste('academic', 'course', REVIEW())).status).toBe(201)
  }
  it('says what can be chosen, takes a number of chapters or the whole course, and nothing else', async () => {
    expect(DESIGN.chapters).toHaveLength(2)
    expect(await part()).toEqual({ chapters: DESIGN.chapters.map(c => c.title), next: null, live: 0 })
    for (const odd of [0, 3, 1.5, '1', undefined, -1]) expect((await choose(odd)).status).toBe(400)
    expect((await choose(1)).json).toEqual({ success: true }); expect(await part()).toMatchObject({ next: 1 })
    // CW7: the number of all its chapters is the whole course.
    expect((await choose(2)).json).toEqual({ success: true }); expect(await part()).toMatchObject({ next: null }); await choose(1)
    expect((await choose(null)).json).toEqual({ success: true }); expect(await part()).toMatchObject({ next: null })
  })
  it('the first chapter is checked, reviewed, signed and published alone; the review is told that more follows, and only what these lessons teach', async () => {
    await writeAll(); await choose(1)
    expect((await statesOf())).toHaveLength(first)
    const job = await start('academic', 'course'), prompt = String((await post({ action: 'prompt', job })).json.prompt)
    expect(prompt).toContain('(chapter 1 of 2; the later chapters follow)'); expect(prompt).toContain(DESIGN.lessons[0].title); expect(prompt).not.toContain(DESIGN.lessons[first].title)
    const taught = new Set(DESIGN.lessons.slice(0, first).flatMap(l => l.outcomes))
    for (const o of DESIGN.outcomes) expect([o.id, prompt.includes(o.text)]).toEqual([o.id, taught.has(o.id)])
    expect(((await read()).json.short as unknown[])).toHaveLength(first)
  })
  it('goes on behind the published chapter: its lessons keep their checks, the next ones are chosen, checked, signed and published', async () => {
    await chapterOne()
    expect((await out()).json).toEqual({ success: true })
    expect([row().status, row().live_chapters, statusOf(1), state.tags]).toEqual(['published', 1, 'lesson', ['courses']])
    let now = (await read()).json
    expect(now).toMatchObject({ live: { on: true }, part: { next: 1, live: 1 }, signoff: { current: true, standing: true } })
    // Nothing new is chosen: nothing is checked, signed or published again.
    expect((await post({ action: 'start', check: 'academic', key: 'course', again: true })).json).toEqual({ error: W.partFirst }); db.rpcs = []; expect((await post({ action: 'publish', state: now.state })).json).toEqual({ error: W.publishRefused })
    expect(JSON.stringify(db.rpcs)).not.toContain('"course_publish"')   // refused here, before the database is asked (which would refuse it too)
    expect((await post({ action: 'withdraw', signoff: (now.signoff as { id: string }).id })).status).toBe(409)
    // The next lessons are written while visitors read the first ones.
    for (let i = first + 1; i <= TOTAL; i++) await writeLesson(i)
    expect(statusOf(first + 1)).toBe('lesson-draft')
    db.rpcs = []; expect((await choose(1)).json).toEqual({ error: W.partRefused }); expect(JSON.stringify(db.rpcs)).not.toContain('"course_release_set"'); expect((await choose(null)).json).toEqual({ success: true })
    now = (await read()).json; expect(now).toMatchObject({ live: { on: false }, part: { next: null, live: 1 }, ready: false })
    const lessons = now.lessons as { state: string; live: boolean; cost: string }[]
    expect(lessons.map(l => l.live)).toEqual(DESIGN.lessons.map((_, i) => i < first)); expect(lessons[0]).toMatchObject({ state: 'fresh', cost: '' })
    const asked = jobs().length
    expect((await post({ action: 'start', check: 'claims', key: 'l1', again: true })).json).toEqual({ error: PW.partStands }); expect(jobs()).toHaveLength(asked)
    makeItems(); const seen = new Set<unknown>(); table('question_sets').splice(0, 99, ...table('question_sets').filter(q => !seen.has(q.item_key) && seen.add(q.item_key)))
    for (let i = first + 1; i < TOTAL; i++) expect((await paste('claims', `l${i}`, GOOD)).status).toBe(201)
    expect((await paste('academic', 'course', REVIEW())).status).toBe(201)
    // Signed anew, the first sign-off stands until the new one goes live; then one is left.
    const stamp = (await read()).json.state; expect((await post({ action: 'sign', state: stamp, name: 'Kim Example' })).status).toBe(201)
    expect(table('course_signoffs').filter(s => s.withdrawn_at === null)).toHaveLength(2); expect((await read()).json.signoff).toMatchObject({ signer: 'Kim Example', standing: false })
    expect((await post({ action: 'publish', state: stamp })).status).toBe(201)
    expect([row().live_chapters, statusOf(TOTAL), table('course_signoffs').filter(s => s.withdrawn_at === null).length]).toEqual([null, 'lesson', 1])
    expect((await choose(1)).json).toEqual({ error: W.liveStands })
    expect((await post({ action: 'unpublish' })).status).toBe(200); expect([row().live_chapters, statusOf(1)]).toEqual([null, 'lesson-draft'])
  })
  it('the lessons and tests of a published chapter are not touched, in any way the desk knows; the next lesson is begun', async () => {
    await chapterOne(); await out(); const before = jobs().length + table('production_jobs').length
    const lessons = (body: Row) => send(handleLessons, 'POST', { courseId, ...body }), tests = (body: Row) => send(handleAssessments, 'POST', { courseId, ...body }), stands = { status: 409, json: { error: PW.partStands } }
    const list = (await send(handleLessons, 'GET', undefined, `?course=${courseId}`)).json.lessons as { live: boolean }[], items = (await send(handleAssessments, 'GET', undefined, `?course=${courseId}`)).json as { items: { key: string; state: string }[]; drafts: number }
    expect(list.map(l => l.live)).toEqual(DESIGN.lessons.map((_, i) => i < first)); const made = items.items.filter(i => i.state === 'published').map(i => i.key); expect(made.length).toBeGreaterThan(0); expect(items.drafts).toBe(0)
    // CW5: the quality account says so too, for the box that lists what is still to be read.
    await choose(null); const told = (await read()).json.items as { key: string; live: boolean }[]; expect(told.filter(i => i.live).map(i => i.key)).toEqual(made); expect(told.length).toBeGreaterThan(made.length)
    expect(await lessons({ action: 'start', key: `l${first}`, again: true })).toEqual(stands); expect(await lessons({ action: 'remove', key: `l${first}` })).toEqual(stands); expect(await lessons({ action: 'clear', written: first })).toEqual(stands)
    expect(await lessons({ action: 'correct', key: 'l1', section: 'teaching', block: 0, was: 'a', now: 'b' })).toEqual(stands)
    expect(await tests({ action: 'start', key: made[0], again: true })).toEqual(stands); expect(await tests({ action: 'remove', key: made[0] })).toEqual(stands); expect(await tests({ action: 'clear', drafts: made.length })).toEqual(stands)
    expect([jobs().length + table('production_jobs').length, table('question_sets').length, statusOf(1)]).toEqual([before, made.length, 'lesson'])
    expect((await lessons({ action: 'start', key: `l${first + 1}` })).status).toBe(201)
    expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json).toMatchObject({ live: false, frozen: true })
  })
  it('a check in hand of a lesson that was published meanwhile costs nothing more', async () => {
    await chapterOne(); const stamp = (await read()).json.state
    expect((await post({ action: 'sign', state: stamp, name: 'Alex Example' })).status).toBe(201)
    const job = await start('claims', 'l1', true); await post({ action: 'publish', state: stamp }); await choose(null)
    for (const body of [{ action: 'step', job }, { action: 'answer', job, text: GOOD }, { action: 'prompt', job }]) expect((await post(body)).json).toEqual({ error: PW.partStands })
    expect(state.aiCalls).toHaveLength(0); expect((await post({ action: 'cancel', job })).status).toBe(200)
  })
})

it('one published chapter and several are said rightly', async () => {
  const { QUALITY_WORDING: W } = await import('./wording')
  expect([W.partLive('Chapter 1', 3), W.partLive('Chapters 1 to 2', 3)]).toEqual(['Chapter 1 of 3 is published: visitors read it, and it stands still. Choose above what goes out next.', 'Chapters 1 to 2 of 3 are published: visitors read them, and they stand still. Choose above what goes out next.'])
})
