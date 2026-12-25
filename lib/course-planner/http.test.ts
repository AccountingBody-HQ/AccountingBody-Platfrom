import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, planDesignSteps, type CompiledPrompt, type DesignPlan } from '@/lib/content-engine'
import { sha16 } from '@/lib/content-engine/canonical'
import { designOutput } from '@/lib/content-engine/fixtures/course'
import { plannerClient, plannerDb, type PlannerDb, type Row } from './fixtures/fake-db'
import { MAKING_LIMITS, type Making } from './making'
import { designBriefOf, parsePlanChoices, type PlanChoices } from './plan'
import { PLANNER_WORDING as W } from './wording'

const state = vi.hoisted(() => ({
  signedIn: true,
  db: null as unknown,
  aiCalls: [] as { messages: { content: string }[]; max_tokens: number; tools?: unknown }[],
  aiAnswers: [] as string[],
  aiFails: false,
  reports: [] as unknown[][],
}))

vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => plannerClient(state.db as PlannerDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...args: unknown[]) => state.reports.push(args) }))
vi.mock('@/lib/subjects', async () => {
  const rules = await import('@/lib/subjects-rules')
  return { readSubjects: async () => rules.sortSubjects(rules.BUILT_IN_SUBJECTS) }
})
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (params: { messages: { content: string }[]; max_tokens: number; tools?: unknown }) => {
        state.aiCalls.push(params)
        if (state.aiFails) throw new Error('invented failure')
        return { content: [{ type: 'text', text: state.aiAnswers.shift() ?? '{}' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 500, server_tool_use: { web_search_requests: 2 } } }
      },
    }
  },
}))

import { DESIGN_STEP_MAX_TOKENS, MAX_BODY_CHARS, costMicros, designEstimateUsd, handleCourses, handleDesign, handleResearch, handleSources } from './http'

const BODY = {
  title: 'Working capital for a small trader',
  description: 'Manage the cash tied up in inventory, customers and suppliers.',
  audience: 'Owners of small trading businesses who keep their own books.',
  aim: 'Manage the cash tied up in inventory, customers and suppliers.',
  size: 'short',
  level: 'acca',
  subject: 'financial-management',
  difficulty: 'intermediate',
}
const CHOICES = (parsePlanChoices(BODY) as { ok: true; choices: PlanChoices }).choices

function compiledOf(choices: PlanChoices = CHOICES): CompiledPrompt {
  const made = designBriefOf(choices, [])
  if (!made.ok) throw new Error(made.message)
  const c = compilePrompt(made.brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}
const COMPILED = compiledOf()
const FULL = designOutput(COMPILED)
const LESSONS = FULL.courseDesign.lessons
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
function frameOf(): Record<string, unknown> {
  const o = clone(FULL) as unknown as { courseDesign: Record<string, unknown> }
  o.courseDesign.lessonPlan = (o.courseDesign.chapters as { id: string }[]).map(c => ({ chapter: c.id, lessons: LESSONS.filter(l => l.chapter === c.id).length }))
  o.courseDesign.lessons = []
  return o as unknown as Record<string, unknown>
}
const PLAN = planDesignSteps(frameOf(), COMPILED).plan as DesignPlan
const stepOf = (index: number) => ({ lessons: clone(LESSONS.slice(PLAN.steps[index].from - 1, PLAN.steps[index].to)) })
const GOOD_ANSWERS = () => [JSON.stringify(frameOf()), ...PLAN.steps.map((_, i) => JSON.stringify(stepOf(i)))]

type Handler = (req: NextRequest) => Promise<NextResponse>
async function send(handler: Handler, method: string, body?: unknown, query = ''): Promise<{ status: number; json: Record<string, unknown> }> {
  const init = body === undefined ? { method } : { method, body: typeof body === 'string' ? body : JSON.stringify(body) }
  const res = await handler(new NextRequest(`http://localhost/api/test${query}`, init))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

let db: PlannerDb
let courseId: string
const table = (name: string): Row[] => db.tables[name] ?? []
const jobs = () => table('production_jobs')
const makingOf = (job: Row): Making => (job.steps as Making[])[0]

beforeEach(async () => {
  state.signedIn = true
  state.aiCalls = []
  state.aiAnswers = []
  state.aiFails = false
  state.reports = []
  db = plannerDb({ courses: [{ id: '11111111-1111-4111-8111-111111111111', title: 'An ordinary course', slug: 'ordinary', kind: null, status: 'published', updated_at: '2026-01-01T00:00:00Z' }] })
  state.db = db
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key-not-real')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const made = await send(handleCourses, 'POST', BODY)
  courseId = made.json.id as string
  db.rpcs = []
  db.writes = []
})

describe('every handler asks for a session first', () => {
  it.each<[string, Handler, string]>([
    ['courses', handleCourses, 'GET'], ['sources', handleSources, 'POST'], ['research', handleResearch, 'POST'], ['design', handleDesign, 'POST'],
  ])('%s: signed out is 401 and nothing is read, written or asked', async (_name, handler, method) => {
    state.signedIn = false
    const r = await send(handler, method, method === 'GET' ? undefined : { courseId })
    expect(r.status).toBe(401)
    expect([db.rpcs, db.writes, state.aiCalls]).toEqual([[], [], []])
  })
})

describe('planned courses', () => {
  it('makes one through the course system\'s function, with the address made from the title', async () => {
    const r = await send(handleCourses, 'POST', { ...BODY, title: 'Cash  flow: a First Course!' })
    expect(r.status).toBe(201)
    expect(r.json.slug).toBe('cash-flow-a-first-course')
    expect(db.rpcs).toEqual([{ fn: 'course_plan_create', args: { p_title: 'Cash flow: a First Course!', p_slug: 'cash-flow-a-first-course', p_description: BODY.description, p_level: 'intermediate', p_brief: { audience: BODY.audience, aim: BODY.aim, size: 'short', level: 'acca', subject: 'financial-management', difficulty: 'intermediate' } } }])
    expect(db.writes).toEqual([])
  })

  it.each<[string, Record<string, unknown>, number, string]>([
    ['a title of two characters', { title: 'ab' }, 400, W.titleNeeded],
    ['no audience', { audience: '' }, 400, W.audienceNeeded],
    ['an address with a capital', { slug: 'Cash' }, 400, W.addressNeeded],
    ['an address already used', { slug: 'ordinary' }, 409, W.addressTaken],
  ])('refuses %s, and nothing is made', async (_name, change, status, error) => {
    const before = table('courses').length
    const r = await send(handleCourses, 'POST', { ...BODY, ...change })
    expect([r.status, r.json.error]).toEqual([status, error])
    expect(table('courses')).toHaveLength(before)
  })

  it('lists planned courses only, and shows one with its plan, sources, designs and the most each step can cost', async () => {
    const list = await send(handleCourses, 'GET')
    expect((list.json.courses as Row[]).map(c => c.id)).toEqual([courseId])
    const one = await send(handleCourses, 'GET', undefined, `?id=${courseId}`)
    expect(one.status).toBe(200)
    expect(one.json.choices).toEqual(CHOICES)
    expect([one.json.sources, one.json.designs, one.json.design, one.json.making]).toEqual([[], [], null, null])
    expect(one.json.estimates).toEqual({ design: expect.stringMatching(/^\$[0-9]+\.[0-9]{2}$/), research: expect.stringMatching(/^\$[0-9]+\.[0-9]{2}$/) })
    expect(designEstimateUsd(20000, 48)).toBeGreaterThan(designEstimateUsd(20000, 12))
  })

  it('answers 404 for an ordinary course or an unknown one, and 400 for an id that is not one', async () => {
    expect((await send(handleCourses, 'GET', undefined, '?id=11111111-1111-4111-8111-111111111111')).json).toEqual({ error: W.notFound })
    expect((await send(handleCourses, 'GET', undefined, '?id=22222222-2222-4222-8222-222222222222')).status).toBe(404)
    expect((await send(handleCourses, 'GET', undefined, '?id=abc')).status).toBe(400)
  })

  it('changes and deletes through the course system\'s functions', async () => {
    const changed = await send(handleCourses, 'PATCH', { ...BODY, courseId, title: 'Working capital, second cut' })
    expect(changed.json).toEqual({ success: true })
    expect(table('courses').find(c => c.id === courseId)?.title).toBe('Working capital, second cut')
    const gone = await send(handleCourses, 'DELETE', { courseId })
    expect(gone.json).toEqual({ success: true })
    expect(db.rpcs.map(r => r.fn)).toEqual(['course_plan_update', 'course_plan_delete'])
    expect(table('courses').some(c => c.id === courseId)).toBe(false)
  })

  it.each<[string, string, number, string]>([
    ['a course that already holds lessons', 'CS003', 409, W.holdsLessons],
    ['a stop by the database\'s own guard', 'CS001', 409, W.holdsLessons],
    ['a failure with no known code', 'XX000', 500, W.somethingWrong],
  ])('says its own sentence for %s, never the database\'s words', async (_name, code, status, error) => {
    db.rpcErrors.course_plan_delete = code
    const r = await send(handleCourses, 'DELETE', { courseId })
    expect([r.status, r.json]).toEqual([status, { error }])
    expect(table('courses').some(c => c.id === courseId)).toBe(true)
  })

  it('refuses a body that is too long, not JSON, or has a field too many', async () => {
    expect((await send(handleCourses, 'POST', `{"title":"${'a'.repeat(MAX_BODY_CHARS)}"}`)).status).toBe(400)
    expect((await send(handleCourses, 'POST', 'not json')).json).toEqual({ error: W.somethingWrong })
    expect((await send(handleCourses, 'DELETE', { courseId, also: 1 })).status).toBe(400)
    expect(db.rpcs).toEqual([])
  })

  it('answers 500 with its own sentence when the database cannot be read', async () => {
    db.failing.add('courses')
    expect((await send(handleCourses, 'GET')).json).toEqual({ error: W.somethingWrong })
    expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).status).toBe(500)
  })
})

describe('sources', () => {
  const SOURCE = { title: 'A code of good practice', publisher: 'A professional institute', note: 'What it asks of a model, in my own words.', address: 'https://example.org/code' }

  it('adds one through the course system\'s function, dated today, and removes it', async () => {
    const added = await send(handleSources, 'POST', { courseId, ...SOURCE })
    expect(added.status).toBe(201)
    expect(db.rpcs[0]).toEqual({ fn: 'course_source_add', args: { p_course: courseId, p_title: SOURCE.title, p_publisher: SOURCE.publisher, p_address: SOURCE.address, p_read_on: new Date().toISOString().slice(0, 10), p_passage: SOURCE.note, p_used_for: null } })
    const one = await send(handleCourses, 'GET', undefined, `?id=${courseId}`)
    expect(one.json.sources).toEqual([{ id: added.json.id, title: SOURCE.title, publisher: SOURCE.publisher, address: SOURCE.address, readOn: new Date().toISOString().slice(0, 10), note: SOURCE.note }])
    const removed = await send(handleSources, 'DELETE', { courseId, sourceId: added.json.id })
    expect(removed.json).toEqual({ success: true })
    expect(table('course_sources')).toEqual([])
  })

  it.each<[string, Record<string, unknown>, string]>([
    ['no note', { note: ' ' }, W.sourceNeeded],
    ['a note of 4,001 characters', { note: 'a'.repeat(4001) }, W.sourceNeeded],
    ['an address that is not https', { address: 'http://example.org/code' }, W.sourceAddress],
    ['an address with a space', { address: 'https://example.org/a b' }, W.sourceAddress],
  ])('refuses a source with %s, and nothing is added', async (_name, change, error) => {
    const r = await send(handleSources, 'POST', { courseId, ...SOURCE, ...change })
    expect([r.status, r.json]).toEqual([400, { error }])
    expect(db.rpcs).toEqual([])
  })

  it('keeps at most twelve sources for a course', async () => {
    for (let i = 0; i < 12; i++) expect((await send(handleSources, 'POST', { courseId, ...SOURCE, address: `https://example.org/s${i}` })).status).toBe(201)
    const r = await send(handleSources, 'POST', { courseId, ...SOURCE, address: 'https://example.org/s12' })
    expect([r.status, r.json]).toEqual([409, { error: W.tooManySources }])
    expect(table('course_sources')).toHaveLength(12)
    expect((await send(handleSources, 'POST', { courseId, ...SOURCE, address: 'https://example.org/s3' })).status).toBe(201)
  })

  it('refuses a source for a course that is not planned', async () => {
    const r = await send(handleSources, 'POST', { courseId: '11111111-1111-4111-8111-111111111111', ...SOURCE })
    expect([r.status, r.json]).toEqual([404, { error: W.notFound }])
    expect(db.rpcs).toEqual([])
  })
})

describe('research: proposals only', () => {
  const proposal = (n: number) => ({ title: `Source ${n}`, publisher: 'A public body', address: `https://example.org/source-${n}`, note: 'What it is and what to take from it.' })

  it('asks the AI once with the search tool, saves nothing, and leaves out a source already kept', async () => {
    await send(handleSources, 'POST', { courseId, title: 'Kept', publisher: 'A body', note: 'Mine.', address: 'https://example.org/source-2' })
    db.rpcs = []
    state.aiAnswers = [JSON.stringify({ sources: [proposal(1), proposal(2), proposal(3)] })]
    const r = await send(handleResearch, 'POST', { courseId, named: ['The Financial Modelling Code'] })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({ proposals: [proposal(1), proposal(3)], searches: 2 })
    expect(state.aiCalls).toHaveLength(1)
    expect(state.aiCalls[0].tools).toEqual([{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }])
    expect(state.aiCalls[0].messages[0].content).toContain('- The Financial Modelling Code')
    expect([db.rpcs, db.writes]).toEqual([[], []])
  })

  it('says the AI did not answer, and refuses six named sources or one that is too long', async () => {
    state.aiFails = true
    expect((await send(handleResearch, 'POST', { courseId })).json).toEqual({ error: W.aiFailed })
    state.aiFails = false
    expect((await send(handleResearch, 'POST', { courseId, named: ['a', 'b', 'c', 'd', 'e', 'f'] })).status).toBe(400)
    expect((await send(handleResearch, 'POST', { courseId, named: ['a'.repeat(201)] })).status).toBe(400)
    expect(state.aiCalls).toHaveLength(1)
  })
})

describe('a design: made in steps that the server keeps', () => {
  const start = async () => (await send(handleDesign, 'POST', { courseId, action: 'start' })).json.job as string
  const step = (job: string) => send(handleDesign, 'POST', { courseId, action: 'step', job })
  const TOTAL = PLAN.steps.length + 1

  it('starts a making that names the prompt by id, version and text, and asks the AI nothing yet', async () => {
    const r = await send(handleDesign, 'POST', { courseId, action: 'start' })
    expect([r.status, r.json]).toEqual([201, { job: jobs()[0].id, state: 'running', done: 0, total: null }])
    expect(jobs()).toHaveLength(1)
    expect(jobs()[0]).toMatchObject({ kind: 'course-design', state: 'running', subject_kind: 'course', subject_id: courseId })
    expect(makingOf(jobs()[0])).toMatchObject({ promptId: COMPILED.promptId, promptVersion: COMPILED.promptVersion, promptSha: sha16(COMPILED.text), frame: null, lessons: [], requests: 0 })
    expect(state.aiCalls).toEqual([])
  })

  it('makes the frame, each lesson step and the join, one call each, and saves a design that passes', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    for (let i = 1; i <= TOTAL; i++) {
      const r = await step(job)
      expect([r.status, r.json]).toEqual([200, { state: 'running', done: i, total: TOTAL, retry: false }])
      expect(state.aiCalls).toHaveLength(i)
      expect(makingOf(jobs()[0]).requests).toBe(i)
    }
    expect(state.aiCalls.every(c => c.max_tokens === DESIGN_STEP_MAX_TOKENS && c.messages[0].content.indexOf(COMPILED.text) === 0)).toBe(true)
    expect(state.aiCalls[0].messages[0].content).toContain('STEP 1 — THE FRAME')
    expect(state.aiCalls[1].messages[0].content).toContain(`STEP 2 OF ${TOTAL}`)
    const saved = await step(job)
    expect(saved.status).toBe(201)
    expect(saved.json).toMatchObject({ state: 'saved', version: 1 })
    expect(state.aiCalls).toHaveLength(TOTAL)
    expect(db.rpcs).toEqual([{ fn: 'course_design_save', args: { p_course: courseId, p_design: clone(FULL) } }])
    expect(table('course_designs')).toMatchObject([{ course_id: courseId, version: 1, state: 'draft' }])
    expect(jobs()[0]).toMatchObject({ state: 'done', cost_micros: costMicros(1000 * TOTAL, 500 * TOTAL) })
    expect(jobs()[0].finished_at).toEqual(expect.any(String))
    expect(makingOf(jobs()[0])).toMatchObject({ version: 1, promptSha: sha16(COMPILED.text), inputTokens: 1000 * TOTAL, outputTokens: 500 * TOTAL })
    const after = await step(job)
    expect([after.status, after.json]).toEqual([409, { error: W.makingOver }])
    const one = await send(handleCourses, 'GET', undefined, `?id=${courseId}`)
    expect(one.json.designs).toMatchObject([{ version: 1, state: 'draft' }])
    expect(one.json.making).toBeNull()
  })

  it('shows a making that can be continued, and continues it after the tab was closed', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    await step(job)
    const one = await send(handleCourses, 'GET', undefined, `?id=${courseId}`)
    expect(one.json.making).toEqual({ job, done: 1, total: TOTAL })
    for (let i = 2; i <= TOTAL; i++) await step(job)
    expect((await step(job)).json).toMatchObject({ state: 'saved', version: 1 })
  })

  it('does not keep a frame that fails its checks: it asks again with the problems, before any lesson step', async () => {
    const job = await start()
    const bad = frameOf()
    ;(bad.courseDesign as Record<string, unknown>).lessons = clone(LESSONS)
    state.aiAnswers = [JSON.stringify(bad), ...GOOD_ANSWERS()]
    const first = await step(job)
    expect([first.status, first.json]).toEqual([200, { state: 'running', done: 0, total: null, retry: true, problems: ['The frame\'s "lessons" must be an empty list: the lessons are planned in the next steps.'] }])
    expect(makingOf(jobs()[0])).toMatchObject({ frame: null, tries: 1, requests: 1 })
    const second = await step(job)
    expect(second.json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: false })
    expect(state.aiCalls[1].messages[0].content).toContain('YOUR LAST ANSWER TO THIS STEP WAS NOT ACCEPTED.')
    expect(state.aiCalls[1].messages[0].content).toContain('- The frame\'s "lessons" must be an empty list: the lessons are planned in the next steps.')
    expect(state.aiCalls[2]).toBeUndefined()
    expect(makingOf(jobs()[0])).toMatchObject({ tries: 0, problems: [] })
  })

  it('stops after three refused answers to one step, and saves nothing', async () => {
    const job = await start()
    state.aiAnswers = ['not json', '{}', '{"courseDesign":{}}', ...GOOD_ANSWERS()]
    expect((await step(job)).json).toMatchObject({ state: 'running', retry: true })
    expect((await step(job)).json).toMatchObject({ state: 'running', retry: true })
    const third = await step(job)
    expect(third.status).toBe(422)
    expect(third.json).toMatchObject({ state: 'failed', error: W.gaveUp })
    expect((third.json.problems as string[]).length).toBeGreaterThan(0)
    expect(jobs()[0]).toMatchObject({ state: 'failed' })
    expect(makingOf(jobs()[0]).tries).toBe(MAKING_LIMITS.tries)
    expect([(await step(job)).status, state.aiCalls.length, db.rpcs]).toEqual([409, 3, []])
  })

  it('keeps the steps already made when the AI does not answer, and tries the same step again', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    await step(job)
    state.aiFails = true
    const failed = await step(job)
    expect([failed.status, failed.json]).toEqual([502, { state: 'running', done: 1, total: TOTAL, error: W.aiFailedStep }])
    expect(makingOf(jobs()[0])).toMatchObject({ requests: 2, tries: 0 })
    expect(jobs()[0].state).toBe('running')
    state.aiFails = false
    expect((await step(job)).json).toEqual({ state: 'running', done: 2, total: TOTAL, retry: false })
  })

  it('does not keep a lesson step that uses a title twice, and asks that step again', async () => {
    const job = await start()
    const repeat = stepOf(0)
    repeat.lessons[1].title = repeat.lessons[0].title
    state.aiAnswers = [JSON.stringify(frameOf()), JSON.stringify(repeat), JSON.stringify(stepOf(0))]
    await step(job)
    const refused = await step(job)
    expect(refused.json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: true, problems: ['Lesson l2 has the same title as lesson l1; every lesson has its own title.'] })
    expect(makingOf(jobs()[0]).lessons).toHaveLength(0)
    expect((await step(job)).json).toEqual({ state: 'running', done: 2, total: TOTAL, retry: false })
    expect(makingOf(jobs()[0]).lessons).toHaveLength(1)
  })

  it('asks a lesson step again when the joined design is refused for one of its lessons, and saves nothing meanwhile', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    const lastIndex = PLAN.steps.length - 1
    const broken = stepOf(lastIndex)
    const lesson = broken.lessons[broken.lessons.length - 1]
    lesson.buildsOn = ['l99']
    state.aiAnswers = [...answers.slice(0, -1), JSON.stringify(broken), answers[answers.length - 1]]
    for (let i = 1; i <= TOTAL; i++) await step(job)
    const refused = await step(job)
    expect([refused.status, refused.json]).toEqual([200, { state: 'running', done: TOTAL - 1, total: TOTAL, retry: true, problems: [`Lesson ${lesson.id} builds on "l99", which is not a lesson of the design.`] }])
    expect(db.rpcs).toEqual([])
    expect((await step(job)).json).toEqual({ state: 'running', done: TOTAL, total: TOTAL, retry: false })
    expect(state.aiCalls[TOTAL].messages[0].content).toContain(`- Lesson ${lesson.id} builds on "l99", which is not a lesson of the design.`)
    expect((await step(job)).json).toMatchObject({ state: 'saved', version: 1 })
  })

  it('stops a making when the plan changed after it was started', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    await step(job)
    await send(handleCourses, 'PATCH', { ...BODY, courseId, aim: 'A different aim for the same course.' })
    const r = await step(job)
    expect([r.status, r.json]).toEqual([409, { error: W.planChanged }])
    expect(jobs()[0].state).toBe('cancelled')
    expect(state.aiCalls).toHaveLength(1)
    expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json.making).toBeNull()
  })

  it('cancels a making, and a new start clears the unfinished one but keeps a finished one', async () => {
    const first = await start()
    state.aiAnswers = GOOD_ANSWERS()
    for (let i = 0; i <= TOTAL; i++) await step(first)
    const second = await start()
    expect((await send(handleDesign, 'POST', { courseId, action: 'cancel', job: second })).json).toEqual({ success: true })
    expect(jobs().map(j => j.state)).toEqual(['done', 'cancelled'])
    expect((await step(second)).json).toEqual({ error: W.makingOver })
    const third = await start()
    expect(jobs().map(j => [j.id, j.state])).toEqual([[first, 'done'], [third, 'running']])
  })

  it('refuses a job of another course, an unknown action and a field too many', async () => {
    const job = await start()
    const other = (await send(handleCourses, 'POST', { ...BODY, title: 'Another planned course' })).json.id as string
    expect((await send(handleDesign, 'POST', { courseId: other, action: 'step', job })).json).toEqual({ error: W.makingOver })
    expect((await send(handleDesign, 'POST', { courseId, action: 'finish', job })).status).toBe(400)
    expect((await send(handleDesign, 'POST', { courseId, action: 'step', job, frame: '{}' })).status).toBe(400)
    expect((await send(handleDesign, 'POST', { courseId, action: 'start', job })).status).toBe(400)
    expect(state.aiCalls).toEqual([])
  })

  it('answers 500 with its own sentence when the making cannot be kept, and keeps nothing', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    db.failing.add('production_jobs:write')
    const r = await step(job)
    expect([r.status, r.json]).toEqual([500, { error: W.somethingWrong }])
    expect(makingOf(jobs()[0]).frame).toBeNull()
    expect((await send(handleDesign, 'POST', { courseId, action: 'start' })).status).toBe(500)
  })

  it('approves the newest draft through the course system\'s function, and says its own sentence when it is not one', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    for (let i = 0; i <= TOTAL; i++) await step(job)
    db.rpcs = []
    expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 1 })).json).toEqual({ success: true })
    expect(db.rpcs).toEqual([{ fn: 'course_design_approve', args: { p_course: courseId, p_version: 1 } }])
    expect(table('course_designs')[0].state).toBe('approved')
    const again = await send(handleDesign, 'POST', { courseId, action: 'approve', version: 1 })
    expect([again.status, again.json]).toEqual([409, { error: W.notDraft }])
    expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 0 })).status).toBe(400)
    expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 1, also: true })).status).toBe(400)
  })

  it('counts the cost from the tokens the AI reported', () => {
    expect(costMicros(0, 0)).toBe(0)
    expect(costMicros(1000000, 0)).toBeGreaterThan(0)
    expect(costMicros(0, 1000000)).toBeGreaterThan(costMicros(1000000, 0))
  })
})
