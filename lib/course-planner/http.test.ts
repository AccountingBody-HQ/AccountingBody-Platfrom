import { CUT_BEFORE_A_WORD, CUT_BEFORE_A_WORD_PROBLEM, because } from '@/lib/ai-why'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, planDesignSteps, type CompiledPrompt, type DesignPlan } from '@/lib/content-engine'
import { sha16 } from '@/lib/content-engine/canonical'
import { designOutput } from '@/lib/content-engine/fixtures/course'
import { plannerClient, plannerDb, type PlannerDb, type Row } from './fixtures/fake-db'
import { CUT_OFF_PROBLEM, MAKING_LIMITS, newMaking, readMaking, type Making } from './making'
import { BUILT_IN_SUBJECTS, sortSubjects } from '@/lib/subjects-rules'
import { levelOptions, subjectOptions } from '@/components/course-planner/planner-view'
import { COURSE_SIZE_IDS } from '@/lib/content-engine'
import { DIFFICULTIES } from '@/lib/content-engine/types'
import { designBriefOf, parsePlanChoices, type PlanChoices } from './plan'
import { PLANNER_WORDING as W } from './wording'

const state = vi.hoisted(() => ({
  signedIn: true,
  db: null as unknown,
  aiCalls: [] as { messages: { content: string }[]; max_tokens: number; tools?: unknown }[],
  aiAnswers: [] as string[],
  aiFails: false,
  stops: [] as string[],
  onAi: null as null | (() => void),
  reports: [] as unknown[][],
  gone: [] as string[],
}))

vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => plannerClient(state.db as PlannerDb) }))
vi.mock('@/lib/podcast/store', () => ({ deleteCourseFile: async (key: string) => { state.gone.push(key); return !key.includes('stays') } }))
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
        state.onAi?.()
        if (state.aiFails) throw new Error('invented failure')
        return { content: [{ type: 'text', text: state.aiAnswers.shift() ?? '{}' }], stop_reason: state.stops.shift() ?? 'end_turn', usage: { input_tokens: 1000, output_tokens: 500, server_tool_use: { web_search_requests: 2 } } }
      },
    }
  },
}))

import { CLAIM_SECONDS, DESIGN_STEP_MAX_TOKENS, MAX_ANSWER_BODY_CHARS, MAX_BODY_CHARS, costMicros, markerOf, designEstimateUsd, handleCourses, handleDesign, handleResearch, handleSources, requestsByPrompt } from './http'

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
/** Spoils the LAST lesson of the kept last step in the record itself: a step kept before the gate read each step (MB2E), which only the whole design's check can find. */
const spoilKept = (at = 0): string => {
  const kept = makingOf(jobs()[at]).lessons as { lessons: { id: string; buildsOn: string[] }[] }[]
  const lesson = kept[kept.length - 1].lessons[kept[kept.length - 1].lessons.length - 1]
  lesson.buildsOn = ['l99']
  return lesson.id
}

beforeEach(async () => {
  state.signedIn = true
  state.aiCalls = []
  state.aiAnswers = []
  state.aiFails = false
  state.stops = []
  state.onAi = null
  state.reports = []; state.gone = []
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
    expect(one.json.estimates).toEqual({ design: expect.stringMatching(/^\$[0-9]+\.[0-9]{2}$/), designMost: expect.stringMatching(/^\$[0-9]+\.[0-9]{2}$/), research: expect.stringMatching(/^\$[0-9]+\.[0-9]{2}$/) })
    const money = one.json.estimates as { design: string; designMost: string }
    expect(Number(money.designMost.slice(1))).toBeGreaterThan(Number(money.design.slice(1)))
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
  it('CL1: a course whose files cannot be read is not deleted', async () => {
    db.failing.add('course_files'); expect((await send(handleCourses, 'DELETE', { courseId })).status).toBe(500); expect(table('courses').some(c => c.id === courseId)).toBe(true); expect(state.gone).toEqual([])
  })
  it('CL1: the files of a deleted course leave our store; one that stays there is reported; nothing is deleted when the course stays', async () => {
    const files = () => { db.tables.course_files = [{ course_id: courseId, file_key: 'course/a-0a1b2c3d.pdf' }, { course_id: courseId, file_key: 'course/stays-0a1b2c3d.csv' }, { course_id: 'another', file_key: 'course/b-0a1b2c3d.pdf' }] }
    files(); db.rpcErrors.course_plan_delete = 'CS003'
    expect((await send(handleCourses, 'DELETE', { courseId })).status).toBe(409); expect(state.gone).toEqual([])
    delete db.rpcErrors.course_plan_delete; state.reports.length = 0
    expect((await send(handleCourses, 'DELETE', { courseId })).json).toEqual({ success: true })
    expect(state.gone).toEqual(['course/a-0a1b2c3d.pdf', 'course/stays-0a1b2c3d.csv']); expect(state.reports.map(r => r[0])).toEqual(['planner: files of a deleted course stay in the store'])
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

// FINDINGS NZZZZZZP mend 1 and L871: every value the screen offers is walked through make → open → start.
describe('every choice the screen offers makes a course that opens and can be designed', () => {
  const SUBJECTS = sortSubjects(BUILT_IN_SUBJECTS)
  const subjectIds = subjectOptions(SUBJECTS).map(o => o.id)
  const levelIds = levelOptions(SUBJECTS).map(o => o.id)
  const walk = async (choice: Record<string, string>, n: number) => {
    const made = await send(handleCourses, 'POST', { ...BODY, ...choice, title: `Course number ${n}` })
    expect([choice, made.status]).toEqual([choice, 201])
    const id = made.json.id as string
    const opened = await send(handleCourses, 'GET', undefined, `?id=${id}`)
    expect([choice, opened.status, opened.json.unusable]).toEqual([choice, 200, false])
    expect((opened.json.estimates as { design: string }).design).toMatch(/^\$[0-9]+\.[0-9]{2}$/)
    const started = await send(handleDesign, 'POST', { courseId: id, action: 'start' })
    expect([choice, started.status]).toEqual([choice, 201])
  }

  it('offers taxation, a general subject and more than one level (so the walk means something)', () => {
    expect(subjectIds).toContain('taxation')
    expect(subjectIds).toContain('general')
    expect(subjectIds.length).toBeGreaterThan(5)
    expect(levelIds.length).toBeGreaterThan(3)
  })

  it('every subject with every level', async () => {
    let n = 0
    for (const subject of subjectIds) for (const level of levelIds) await walk({ subject, level }, ++n)
    expect(n).toBe(subjectIds.length * levelIds.length)
  }, 60000)

  it('every size with every difficulty, for a tax course', async () => {
    let n = 0
    for (const size of COURSE_SIZE_IDS) for (const difficulty of DIFFICULTIES) await walk({ subject: 'taxation', size, difficulty }, ++n)
    expect(n).toBe(9)
  })
})

describe('a saved plan that can no longer be used still opens, changes and deletes', () => {
  const breakPlan = () => { for (const plan of table('course_plans')) if (plan.course_id === courseId) (plan.brief as Row).level = 'a-level-that-was-removed' }

  it('opens with its saved texts and says so; nothing that needs the plan runs', async () => {
    breakPlan()
    const opened = await send(handleCourses, 'GET', undefined, `?id=${courseId}`)
    expect(opened.status).toBe(200)
    // CS6: assessments that still stand are told, so that their stage stays on the page.
    expect(opened.json.assessments).toBe(false)
    ;(db.tables.question_sets ??= []).push({ id: 'q1', course_id: courseId, status: 'draft' }); expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json.assessments).toBe(true); db.tables.question_sets.length = 0
    expect(opened.json).toMatchObject({ unusable: true, making: null, estimates: { design: '', research: '' }, choices: { title: BODY.title, audience: BODY.audience, aim: BODY.aim, size: 'short', level: 'a-level-that-was-removed', subject: 'financial-management', difficulty: 'intermediate' } })
    const started = await send(handleDesign, 'POST', { courseId, action: 'start' })
    expect([started.status, started.json]).toEqual([409, { error: W.planBroken }])
    const searched = await send(handleResearch, 'POST', { courseId })
    expect([searched.status, searched.json]).toEqual([409, { error: W.planBroken }])
    expect([jobs(), state.aiCalls, db.rpcs]).toEqual([[], [], []])
  })

  it('is usable again once its choices are saved again', async () => {
    breakPlan()
    expect((await send(handleCourses, 'PATCH', { ...BODY, courseId })).json).toEqual({ success: true })
    expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json.unusable).toBe(false)
    expect((await send(handleDesign, 'POST', { courseId, action: 'start' })).status).toBe(201)
  })

  it('CS4: says whether lessons stand, so that the page keeps the stages where they are taken away', async () => {
    breakPlan()
    const frozen = async () => (await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json.frozen
    expect(await frozen()).toBe(false)
    db.tables.course_chapters = [{ id: 'ch', course_id: courseId, chapter_title: 'One', chapter_order: 1 }]
    expect(await frozen()).toBe(true)
  })

  it('can be deleted', async () => {
    breakPlan()
    expect((await send(handleCourses, 'DELETE', { courseId })).json).toEqual({ success: true })
    expect(table('courses').some(c => c.id === courseId)).toBe(false)
  })

  it('a plan with no saved brief at all opens the same way', async () => {
    db.tables.course_plans = []
    const opened = await send(handleCourses, 'GET', undefined, `?id=${courseId}`)
    expect(opened.json).toMatchObject({ unusable: true, choices: { title: BODY.title, audience: '', level: '' } })
  })
})

describe('a field the server does not know is refused when a course is made or changed (mend 13)', () => {
  it('refuses it, and nothing is made or changed', async () => {
    const before = table('courses').length
    expect((await send(handleCourses, 'POST', { ...BODY, title: 'One more course', kind: 'ordinary' })).status).toBe(400)
    expect((await send(handleCourses, 'PATCH', { ...BODY, courseId, status: 'published' })).status).toBe(400)
    expect((await send(handleCourses, 'PATCH', { ...BODY, courseId, slug: 'another-address' })).status).toBe(400)
    expect([table('courses').length, db.rpcs]).toEqual([before, []])
    expect((await send(handleCourses, 'POST', { title: BODY.title })).status).toBe(400)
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
    const again = await send(handleSources, 'POST', { courseId, ...SOURCE, title: 'Another title', address: 'https://example.org/s3' })
    // The course itself already keeps that address: the sentence says so, and does not say "kept for this course too".
    expect([again.status, again.json.already, again.json.message]).toEqual([200, true, W.sourceHere(SOURCE.title)])
    expect(W.sourceHere(SOURCE.title)).not.toBe(W.sourceAlready(SOURCE.title))
    expect(table('course_sources')).toHaveLength(12)
  })

  it('refuses a source for a course that is not planned', async () => {
    const r = await send(handleSources, 'POST', { courseId: '11111111-1111-4111-8111-111111111111', ...SOURCE })
    expect([r.status, r.json]).toEqual([404, { error: W.notFound }])
    expect(db.rpcs).toEqual([])
  })
})

describe('research: a cut-off answer', () => {
  it('that holds no proposal is said to be cut off, and what it cost is still kept', async () => {
    state.aiAnswers = ['{"sources": [{"title": "Half a so']; state.stops = ['max_tokens']
    const r = await send(handleResearch, 'POST', { courseId })
    expect([r.status, r.json]).toEqual([502, { error: W.aiCutOff }])
    expect(jobs()).toMatchObject([{ kind: 'course-research', state: 'done', cost_micros: costMicros(1000, 500) + 20000 }])
  })
  it('a cut-off or paused answer gives the whole sources before the stop and says so; an answer cut before its first word is a cut-off answer', async () => {
    const one = { title: 'Source 1', publisher: 'A public body', address: 'https://example.org/source-1', note: 'What it is.' }
    const cut = JSON.stringify({ sources: [one, one] }).slice(0, -40)
    for (const stop of ['max_tokens', 'pause_turn']) {
      state.aiAnswers = [cut]; state.stops = [stop]
      expect([stop, (await send(handleResearch, 'POST', { courseId })).json]).toEqual([stop, { proposals: [one], searches: 2, cut: true }])
      state.aiAnswers = ['']; state.stops = [stop]
      expect([stop, (await send(handleResearch, 'POST', { courseId })).json]).toEqual([stop, { error: W.aiCutOff }])
    }
    expect((await send(handleResearch, 'POST', { courseId, action: 'answer', text: cut })).json).toEqual({ proposals: [one], searches: null, cut: true })
  })
  it('a pasted cut answer whose finished sources are all in the list already says so', async () => {
    const one = { title: 'A code of good practice', publisher: 'A professional institute', address: 'https://example.org/code', note: 'What it asks.' }
    expect((await send(handleSources, 'POST', { courseId, ...one })).status).toBeLessThan(300)
    const r = await send(handleResearch, 'POST', { courseId, action: 'answer', text: JSON.stringify({ sources: [one, one] }).slice(0, -40) })
    expect([r.status, r.json]).toEqual([400, { error: W.cutAllKept }])
  })
  it('a refused or an empty answer was paid for: its cost is kept, and nothing of it is used', async () => {
    const whole = JSON.stringify({ sources: [{ title: 'Source 1', publisher: 'A public body', address: 'https://example.org/source-1', note: 'What it is.' }] })
    for (const [text, stop] of [[whole, 'refusal'], ['', 'end_turn']]) {
      state.aiAnswers = [text]; state.stops = [stop]
      const r = await send(handleResearch, 'POST', { courseId })
      expect([stop, r.status, r.json]).toEqual([stop, 502, { error: because(W.aiFailed, stop === 'refusal' ? 'refused' : 'empty') }])
    }
    expect(jobs().map(j => j.cost_micros)).toEqual([costMicros(1000, 500) + 20000, costMicros(1000, 500) + 20000])
  })
  it('a missing key is said, and is no request', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    expect((await send(handleResearch, 'POST', { courseId })).json).toEqual({ error: W.findNoKey })
    expect([jobs(), state.aiCalls]).toEqual([[], []])
  })
  it('an answer that is whole and proposes nothing is no failure', async () => {
    state.aiAnswers = ['{"sources": []}']
    expect(await send(handleResearch, 'POST', { courseId })).toMatchObject({ status: 200, json: { proposals: [], searches: 2 } })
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
    // Nothing of the course is written; what the search cost is noted beside it (mend 12).
    expect([db.rpcs, db.writes]).toEqual([[], ['insert:production_jobs']])
    expect(jobs()).toMatchObject([{ kind: 'course-research', state: 'done', subject_id: courseId, steps: [{ requests: 1, searches: 2, inputTokens: 1000, outputTokens: 500 }], cost_micros: costMicros(1000, 500) + 20000 }])
  })

  it('says the AI did not answer, and refuses six named sources or one that is too long', async () => {
    state.aiFails = true
    expect((await send(handleResearch, 'POST', { courseId })).json).toEqual({ error: because(W.aiFailed, 'error') })
    state.aiFails = false
    expect((await send(handleResearch, 'POST', { courseId, named: ['a', 'b', 'c', 'd', 'e', 'f'] })).status).toBe(400)
    expect((await send(handleResearch, 'POST', { courseId, named: ['a'.repeat(201)] })).status).toBe(400)
    expect(state.aiCalls).toHaveLength(1)
  })
})

describe('FINDINGS NZZZZZZP mends 9 and 11: one address is one source, and a refusal says its own sentence', () => {
  const SOURCE = { title: 'A code of good practice', publisher: 'A professional institute', note: 'What it asks of a model, in my own words.', address: 'https://example.org/code' }

  it('keeps an address once for every course, and tells the second course whose title and note stand', async () => {
    await send(handleSources, 'POST', { courseId, ...SOURCE })
    const other = (await send(handleCourses, 'POST', { ...BODY, title: 'Another planned course' })).json.id as string
    const second = await send(handleSources, 'POST', { courseId: other, ...SOURCE, title: 'My own name for it', note: 'Another note.' })
    expect([second.status, second.json.already, second.json.message]).toEqual([200, true, W.sourceAlready(SOURCE.title)])
    expect(table('content_sources')).toHaveLength(1)
    const seen = (await send(handleCourses, 'GET', undefined, `?id=${other}`)).json.sources as Row[]
    expect(seen).toMatchObject([{ title: SOURCE.title, note: SOURCE.note }])
    // The source stays while a course keeps it, and goes with the last one (as the migration does).
    await send(handleSources, 'DELETE', { courseId, sourceId: second.json.id })
    expect(table('content_sources')).toHaveLength(1)
    await send(handleCourses, 'DELETE', { courseId: other })
    expect(table('content_sources')).toHaveLength(0)
  })

  it('refuses a source with no address that this course already keeps under the same title and publisher', async () => {
    const { address: _address, ...bare } = SOURCE
    void _address
    expect((await send(handleSources, 'POST', { courseId, ...bare })).status).toBe(201)
    const twice = await send(handleSources, 'POST', { courseId, ...bare, title: ' a CODE of good practice ', note: 'Other words.' })
    expect([twice.status, twice.json]).toEqual([409, { error: W.sourceTwice }])
    expect((await send(handleSources, 'POST', { courseId, ...bare, publisher: 'Another publisher' })).status).toBe(201)
    expect(table('course_sources')).toHaveLength(2)
  })

  it('never says "a course with this address already exists" for a source, and tries a clash of two adds once more', async () => {
    db.rpcErrors.course_source_add = '23505'
    const r = await send(handleSources, 'POST', { courseId, ...SOURCE })
    expect([r.status, r.json]).toEqual([500, { error: W.somethingWrong }])
    expect(db.rpcs.filter(c => c.fn === 'course_source_add')).toHaveLength(2)
    db.rpcErrors = { course_plan_create: '23505' }
    expect((await send(handleCourses, 'POST', { ...BODY, title: 'One more course' })).json).toEqual({ error: W.addressTaken })
  })

  it('refuses the delete of a course that holds a lesson with no chapter, as the migration does', async () => {
    db.tables.course_lessons = [{ id: 'l', course_id: courseId }]
    const r = await send(handleCourses, 'DELETE', { courseId })
    expect([r.status, r.json]).toEqual([409, { error: W.holdsLessons }])
  })
})

describe('THE OWNER\'S RULE D1047: finding sources with an outside AI', () => {
  const proposal = (n: number) => ({ title: `Source ${n}`, publisher: 'A public body', address: `https://example.org/source-${n}`, note: 'What it is and what to take from it.' })

  it('gives the search prompt to copy, asking and writing nothing', async () => {
    const r = await send(handleResearch, 'POST', { courseId, named: ['The Financial Modelling Code'], action: 'prompt' })
    expect(r.status).toBe(200)
    expect(r.json.prompt as string).toContain('- The Financial Modelling Code')
    expect(r.json.prompt as string).toContain(BODY.aim)
    expect([state.aiCalls, db.rpcs, db.writes]).toEqual([[], [], []])
  })

  it('reads a pasted answer exactly as the platform\'s own, keeps nothing and asks nothing', async () => {
    await send(handleSources, 'POST', { courseId, title: 'Kept', publisher: 'A body', note: 'Mine.', address: 'https://example.org/source-2' })
    db.rpcs = []
    db.writes = []
    const text = `I searched the web. Here it is:\n${JSON.stringify({ sources: [proposal(1), proposal(2), { ...proposal(3), address: 'http://example.org/not-https' }, proposal(4)] })}`
    const r = await send(handleResearch, 'POST', { courseId, action: 'answer', text })
    expect([r.status, r.json]).toEqual([200, { proposals: [proposal(1), proposal(4)], searches: null }])
    expect([state.aiCalls, db.rpcs, db.writes, jobs()]).toEqual([[], [], [], []])
    // FINDINGS NZZZZZZR C15: a paste that holds no source is said to be unreadable; one whose sources are all kept already answers an empty list.
    const unread = await send(handleResearch, 'POST', { courseId, action: 'answer', text: 'no sources in here' })
    expect([unread.status, unread.json]).toEqual([400, { error: W.findUnread }])
    expect((await send(handleResearch, 'POST', { courseId, action: 'answer', text: JSON.stringify({ sources: [] }) })).json).toEqual({ error: W.findUnread })
    expect((await send(handleResearch, 'POST', { courseId, action: 'answer', text: JSON.stringify({ sources: [proposal(2)] }) })).json).toEqual({ proposals: [], searches: null })
    expect([state.aiCalls, db.rpcs, db.writes, jobs()]).toEqual([[], [], [], []])
  })

  it('refuses an answer with no text, a text with no answer, and an action it does not know', async () => {
    expect((await send(handleResearch, 'POST', { courseId, action: 'answer' })).status).toBe(400)
    expect((await send(handleResearch, 'POST', { courseId, action: 'answer', text: '  ' })).json).toEqual({ error: W.answerNeeded })
    expect((await send(handleResearch, 'POST', { courseId, action: 'prompt', text: 'x' })).status).toBe(400)
    expect((await send(handleResearch, 'POST', { courseId, text: 'x' })).status).toBe(400)
    expect((await send(handleResearch, 'POST', { courseId, action: 'search' })).status).toBe(400)
    expect(state.aiCalls).toEqual([])
  })

  it('notes no cost when the platform\'s AI did not answer', async () => {
    state.aiFails = true
    expect((await send(handleResearch, 'POST', { courseId })).status).toBe(502)
    expect(jobs()).toEqual([])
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
    expect(db.rpcs.filter(r => r.fn !== 'job_cost_add' && r.fn !== 'course_requests')).toEqual([{ fn: 'course_design_save', args: { p_course: courseId, p_design: clone(FULL) } }])
    // M64: one add for each paid answer, each of that answer's own cost.
    expect(db.rpcs.filter(r => r.fn === 'job_cost_add').map(r => r.args.p_micros)).toEqual(Array.from({ length: TOTAL }, () => costMicros(1000, 500)))
    // B3b: the plan's ceiling is held against the database's own count — one read a step that asks the AI, never the makings in pages.
    expect(db.rpcs.filter(r => r.fn === 'course_requests')).toEqual(Array.from({ length: TOTAL }, () => ({ fn: 'course_requests', args: { p_course: courseId } })))
    const planner = readFileSync(join(process.cwd(), 'lib/course-planner/http.ts'), 'utf8')
    expect(planner).toContain('    if (requestsByPrompt(await courseRequests(courseId), m.promptSha) >= MAKING_LIMITS.requestsEachPlan) {')
    expect(planner).not.toMatch(/\.range\(|planRequests/)
    const line = (kind: string, prompt: string | null, requests: number) => ({ kind, version: null, prompt, makings: 1, requests, failed: 0, unread: 0 })
    expect(requestsByPrompt([line('course-design', 'aaaa', 4), line('course-design', 'bbbb', 2), line('course-design', 'aaaa', 3), line('course-lesson', 'aaaa', 50), line('course-design', null, 9)], 'aaaa')).toBe(7)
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
    expect(one.json.making).toEqual({ job, started: true, done: 1, total: TOTAL, costMissing: false })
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
    expect(state.aiCalls[1].messages[0].content).toContain('AN EARLIER ANSWER TO THIS STEP WAS NOT ACCEPTED.')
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
    expect([(await step(job)).status, state.aiCalls.length, db.rpcs.filter(r => r.fn !== 'job_cost_add' && r.fn !== 'course_requests')]).toEqual([409, 3, []])
  })

  // FINDINGS NZZZZZZZP (E), D1149: no paid request without a press.
  it('a step cut off before its first word is not asked again by itself', async () => {
    const job = await start()
    state.aiAnswers = ['']; state.stops = ['max_tokens']
    const r = await step(job)
    expect([r.status, r.json, makingOf(jobs()[0]).cut, state.aiCalls.length]).toEqual([502, { state: 'running', done: 0, total: null, error: CUT_BEFORE_A_WORD }, 1, 1])
    expect(makingOf(jobs()[0]).problems).toEqual([CUT_BEFORE_A_WORD_PROBLEM])
  })

  it('keeps the steps already made when the AI does not answer, and tries the same step again', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    await step(job)
    state.aiFails = true
    const failed = await step(job)
    expect([failed.status, failed.json]).toEqual([502, { state: 'running', done: 1, total: TOTAL, error: because(W.aiFailedStep, 'error') }])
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
    state.aiAnswers = [...answers, answers[answers.length - 1]]
    for (let i = 1; i <= TOTAL; i++) await step(job)
    const lesson = { id: spoilKept() }
    const refused = await step(job)
    expect([refused.status, refused.json]).toEqual([200, { state: 'running', done: TOTAL - 1, total: TOTAL, retry: true, problems: [`Lesson ${lesson.id} builds on "l99", which is not a lesson of the design.`] }])
    expect(db.rpcs.filter(r => r.fn !== 'job_cost_add' && r.fn !== 'course_requests')).toEqual([])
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

  // FINDINGS NZZZZZZP mend 6: a part-made design is never discarded without the caller saying so, and its record is closed, not deleted.
  it('cancels a making; a new start needs a clear word when one is part made, and closes the old record instead of deleting it', async () => {
    const first = await start()
    state.aiAnswers = GOOD_ANSWERS()
    for (let i = 0; i <= TOTAL; i++) await step(first)
    const second = await start()
    await step(second)
    const refused = await send(handleDesign, 'POST', { courseId, action: 'start' })
    expect([refused.status, refused.json]).toEqual([409, { error: W.makingExists, job: second }])
    expect(jobs().map(j => j.state)).toEqual(['done', 'running'])
    expect((await send(handleDesign, 'POST', { courseId, action: 'start', replace: 'yes' })).status).toBe(400)
    const third = (await send(handleDesign, 'POST', { courseId, action: 'start', replace: true })).json.job as string
    expect(jobs().map(j => [j.id, j.state, j.error_code])).toEqual([[first, 'done', null], [second, 'cancelled', 'cancelled'], [third, 'running', 'turn.0']])
    expect(makingOf(jobs()[1])).toMatchObject({ frame: null, lessons: [], requests: 1, inputTokens: 1000 })
    expect((await step(second)).json).toEqual({ error: W.makingOver })
    expect((await send(handleDesign, 'POST', { courseId, action: 'cancel', job: third })).json).toEqual({ success: true })
    expect(jobs().map(j => j.state)).toEqual(['done', 'cancelled', 'cancelled'])
    expect((await send(handleDesign, 'POST', { courseId, action: 'start' })).status).toBe(201)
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
    expect((await send(handleDesign, 'POST', { courseId, action: 'start', replace: true })).status).toBe(500)
    expect(jobs()).toHaveLength(1)
  })

  // ── FINDINGS NZZZZZZP mends 2 and 3: one step at a time ──
  it('two step calls at the same moment: the AI is asked ONCE, the second caller is told to wait, and the accepted answer is kept', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    const both = await Promise.all([step(job), step(job)])
    expect(both.map(r => r.status).sort()).toEqual([200, 409])
    expect(both.find(r => r.status === 409)?.json).toEqual({ error: W.stepBusy })
    expect(both.find(r => r.status === 200)?.json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: false })
    expect(state.aiCalls).toHaveLength(1)
    expect(makingOf(jobs()[0])).toMatchObject({ requests: 1, inputTokens: 1000 })
    expect(makingOf(jobs()[0]).frame).not.toBeNull()
    expect(jobs()[0].error_code).toBe('turn.1')
    for (let i = 2; i <= TOTAL; i++) await step(job)
    const joins = await Promise.all([step(job), step(job)])
    expect(joins.map(r => r.status).sort()).toEqual([201, 409])
    expect(table('course_designs')).toHaveLength(1)
  })

  it('a step that is being made blocks a second one, and a claim older than the route\'s time limit is taken over', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    const now = Math.floor(Date.now() / 1000)
    jobs()[0].error_code = `busy.0.${now - 20}`
    const blocked = await step(job)
    expect([blocked.status, blocked.json, state.aiCalls.length]).toEqual([409, { error: W.stepBusy }, 0])
    jobs()[0].error_code = `busy.0.${now - CLAIM_SECONDS - 5}`
    expect((await step(job)).json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: false })
    expect(jobs()[0].error_code).toBe('turn.1')
    jobs()[0].error_code = 'something-else'
    expect((await step(job)).json).toEqual({ error: W.makingOver })
    expect([markerOf('turn.0'), markerOf('busy.3.1766700000'), markerOf('busy.3'), markerOf('turn.1.1766700000'), markerOf(null)]).toEqual([{ turn: 0, busySince: null }, { turn: 3, busySince: 1766700000 }, null, null, null])
  })

  it('a making cancelled while its step is at the AI is not written: the caller is told the step was not kept and was paid for', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    state.onAi = () => { Object.assign(jobs()[0], { state: 'cancelled', finished_at: '2026-12-25T10:00:00Z', error_code: 'cancelled' }) }
    const r = await step(job)
    expect([r.status, r.json]).toEqual([409, { error: W.makingLost }])
    expect(makingOf(jobs()[0]).frame).toBeNull()
    expect(jobs()[0].state).toBe('cancelled')
  })

  // ── mend 4: the join asks the AI nothing, so the request limit never stops it ──
  it('saves a good design whose last step was the 30th request, and stops a making that needs a 31st', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    for (let i = 1; i < TOTAL; i++) await step(job)
    makingOf(jobs()[0]).requests = MAKING_LIMITS.requests - 1
    expect((await step(job)).json).toEqual({ state: 'running', done: TOTAL, total: TOTAL, retry: false })
    expect(makingOf(jobs()[0]).requests).toBe(MAKING_LIMITS.requests)
    expect((await step(job)).json).toMatchObject({ state: 'saved', version: 1 })

    const second = await start()
    makingOf(jobs()[1]).requests = MAKING_LIMITS.requests
    const stopped = await step(second)
    expect([stopped.status, stopped.json]).toEqual([422, { state: 'failed', error: W.gaveUpRequests, problems: [] }])
    expect(jobs()[1]).toMatchObject({ state: 'failed', error_code: 'stopped' })
    expect(state.aiCalls).toHaveLength(TOTAL)
  })

  // ── mend 5, and MB2G: a refused join is asked again twice; then the step waits for an outside AI and nothing kept is emptied ──
  it('waits when a paid-for design is refused a third time: the platform\'s AI is not asked again, and a paste goes on', async () => {
    const job = await start()
    const good = GOOD_ANSWERS()
    state.aiAnswers = [...good, good[good.length - 1], good[good.length - 1]]
    for (let i = 1; i <= TOTAL; i++) await step(job)
    const lesson = { id: spoilKept() }
    for (let round = 1; round <= MAKING_LIMITS.joins; round++) {
      expect((await step(job)).json).toMatchObject({ state: 'running', retry: true })
      expect(makingOf(jobs()[0]).joins).toBe(round)
      expect((await step(job)).json).toMatchObject({ state: 'running', retry: false })
      spoilKept()
    }
    const waits = await step(job)
    expect([waits.status, waits.json]).toEqual([422, { state: 'running', done: TOTAL - 1, total: TOTAL, error: W.joinRefused, problems: [`Lesson ${lesson.id} builds on "l99", which is not a lesson of the design.`] }])
    expect([state.aiCalls.length, db.rpcs.filter(r => r.fn !== 'job_cost_add' && r.fn !== 'course_requests'), jobs()[0].state]).toEqual([TOTAL + MAKING_LIMITS.joins, [], 'running'])
    expect(makingOf(jobs()[0]).frame).not.toBeNull()
    expect(makingOf(jobs()[0]).lessons).toHaveLength(TOTAL - 2)
    // Pressed again, the same sentence and no request; a good paste and the check of the whole design save it.
    expect([(await step(job)).json.error, state.aiCalls.length]).toEqual([W.joinRefused, TOTAL + MAKING_LIMITS.joins])
    expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: good[good.length - 1] })).json).toMatchObject({ state: 'running', done: TOTAL, retry: false })
    expect((await send(handleDesign, 'POST', { courseId, action: 'join', job })).json).toMatchObject({ state: 'saved', version: 1 })
  })

  // ── mend 7: an answer cut off by its room ──
  it('asks a cut-off answer again once, more briefly, without spending a try; a second one ends the making', async () => {
    const job = await start()
    state.aiAnswers = ['{"courseDesign": {"audi', ...GOOD_ANSWERS()]
    state.stops = ['max_tokens']
    const cut = await step(job)
    expect([cut.status, cut.json]).toEqual([200, { state: 'running', done: 0, total: null, retry: true, problems: [CUT_OFF_PROBLEM] }])
    expect(makingOf(jobs()[0])).toMatchObject({ tries: 0, cut: 1, requests: 1 })
    expect((await step(job)).json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: false })
    expect(state.aiCalls[1].messages[0].content).toContain(`- ${CUT_OFF_PROBLEM}`)
    expect(makingOf(jobs()[0]).cut).toBe(0)

    const second = (await send(handleDesign, 'POST', { courseId, action: 'start', replace: true })).json.job as string
    state.stops = ['max_tokens', 'max_tokens']
    await step(second)
    const ended = await step(second)
    expect([ended.status, ended.json]).toEqual([422, { state: 'failed', error: W.cutOff, problems: [] }])
  })

  // ── THE OWNER'S RULE D1047: the second way — the prompt copied out, the answer pasted back through the same checks ──
  it('gives the prompt of the step now due, asking and keeping nothing', async () => {
    const job = await start()
    const r = await send(handleDesign, 'POST', { courseId, action: 'prompt', job })
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ state: 'running', done: 0, total: null })
    expect((r.json.prompt as string).indexOf(COMPILED.text)).toBe(0)
    expect(r.json.prompt as string).toContain('STEP 1 — THE FRAME')
    expect([state.aiCalls, db.writes.filter(w => w !== 'insert:production_jobs'), jobs()[0].error_code]).toEqual([[], [], 'turn.0'])
  })

  it('makes a whole design from pasted answers alone: the same checks, no AI request, no cost', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    const paste = (text: string) => send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    for (let i = 1; i <= TOTAL; i++) {
      const prompt = await send(handleDesign, 'POST', { courseId, action: 'prompt', job })
      expect(prompt.json.prompt as string).toContain(i === 1 ? 'STEP 1 — THE FRAME' : `STEP ${i} OF ${TOTAL}`)
      expect((await paste(`Here is the answer:\n${answers[i - 1]}`)).json).toEqual({ state: 'running', done: i, total: TOTAL, retry: false })
    }
    expect((await send(handleDesign, 'POST', { courseId, action: 'prompt', job })).json).toMatchObject({ prompt: null, done: TOTAL })
    const late = await paste(answers[0])
    expect([late.status, late.json]).toEqual([409, { error: W.nothingToAsk }])
    const saved = await step(job)
    expect(saved.json).toMatchObject({ state: 'saved', version: 1 })
    expect(state.aiCalls).toEqual([])
    expect(jobs()[0]).toMatchObject({ state: 'done', cost_micros: 0, error_code: null })
    expect(makingOf(jobs()[0])).toMatchObject({ outside: TOTAL, requests: 0, version: 1 })
    expect(table('course_designs')[0].design).toEqual(clone(FULL))
  })

  it('refuses a pasted answer that fails the checks, says the problems, and never ends the making for it', async () => {
    const job = await start()
    const paste = (text: string) => send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    for (let i = 1; i <= MAKING_LIMITS.tries + 2; i++) {
      const r = await paste('This is not the answer.')
      expect([r.status, r.json]).toEqual([200, { state: 'running', done: 0, total: null, retry: true, problems: ['The frame has no "courseDesign".'] }])
    }
    expect([jobs()[0].state, makingOf(jobs()[0]).frame, state.aiCalls]).toEqual(['running', null, []])
    expect((await send(handleDesign, 'POST', { courseId, action: 'prompt', job })).json.prompt as string).toContain('AN EARLIER ANSWER TO THIS STEP WAS NOT ACCEPTED.')
    expect((await paste(GOOD_ANSWERS()[0])).json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: false })
    expect((await paste('   ')).json).toEqual({ error: W.answerNeeded })
    expect((await paste('a'.repeat(300001))).status).toBe(400)
    expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: 'x', also: 1 })).status).toBe(400)
    expect((await send(handleDesign, 'POST', `{"courseId":"${courseId}","action":"answer","job":"${job}","text":"${'a'.repeat(MAX_ANSWER_BODY_CHARS)}"}`)).status).toBe(400)
  })

  // ── FINDINGS NZZZZZZR: the mends of the MB2C report ──────────────────────────────────────────────────────

  // C1: the GET hides a making of an earlier plan, so a new start must not be refused because of it.
  it('C1: after the plan or a source changes, the part-made design is shown as stale and a plain start closes it and starts anew', async () => {
    const first = await start()
    state.aiAnswers = GOOD_ANSWERS()
    await step(first)
    expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json).toMatchObject({ making: { job: first, done: 1 }, stale: false })
    // While the plan is unchanged a plain start is still refused: nothing is discarded without a word.
    expect((await send(handleDesign, 'POST', { courseId, action: 'start' })).json).toEqual({ error: W.makingExists, job: first })
    await send(handleSources, 'POST', { courseId, title: 'One more source', publisher: 'A public body', note: 'Gathered after the design was paused.', address: 'https://example.org/later' })
    const opened = (await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json
    expect([opened.making, opened.stale]).toEqual([null, true])
    expect(jobs()[0].state).toBe('running')
    const second = await send(handleDesign, 'POST', { courseId, action: 'start' })
    expect(second.status).toBe(201)
    expect(jobs().map(j => [j.id, j.state, j.error_code])).toEqual([[first, 'cancelled', 'cancelled'], [second.json.job, 'running', 'turn.0']])
    // What the old one cost is kept; its texts are not.
    expect(makingOf(jobs()[0])).toMatchObject({ frame: null, requests: 1, inputTokens: 1000 })
    expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json).toMatchObject({ making: { job: second.json.job, done: 0 }, stale: false })
    expect(state.aiCalls).toHaveLength(1)
  })

  // C10: a making of a plan that can no longer be used can still be closed.
  it('C10: cancels a making although the plan can no longer be used, and refuses every other action of it', async () => {
    const job = await start()
    for (const plan of table('course_plans')) if (plan.course_id === courseId) (plan.brief as Row).level = 'a-level-that-was-removed'
    expect((await step(job)).json).toEqual({ error: W.planBroken })
    expect((await send(handleDesign, 'POST', { courseId, action: 'cancel', job, also: 1 })).status).toBe(400)
    expect((await send(handleDesign, 'POST', { courseId, action: 'cancel', job })).json).toEqual({ success: true })
    expect([jobs()[0].state, jobs()[0].error_code]).toEqual(['cancelled', 'cancelled'])
    expect((await send(handleDesign, 'POST', { courseId, action: 'cancel', job })).json).toEqual({ error: W.makingOver })
    expect(state.aiCalls).toEqual([])
  })

  // C2: the second way's last call checks and saves, and never asks the platform's AI for a step.
  it('C2: the join call saves a whole design, and asks nothing when a step is still to be made', async () => {
    const job = await start()
    const join = () => send(handleDesign, 'POST', { courseId, action: 'join', job })
    const answers = GOOD_ANSWERS()
    state.aiAnswers = GOOD_ANSWERS()
    const early = await join()
    expect([early.status, early.json]).toEqual([409, { error: W.stepLeft }])
    expect([state.aiCalls.length, jobs()[0].error_code, makingOf(jobs()[0]).frame]).toEqual([0, 'turn.1', null])
    for (const text of answers) await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    const saved = await join()
    expect([saved.status, saved.json.state, saved.json.version]).toEqual([201, 'saved', 1])
    expect(state.aiCalls).toEqual([])
    expect(jobs()[0]).toMatchObject({ state: 'done', cost_micros: 0 })
    expect((await send(handleDesign, 'POST', { courseId, action: 'join', job, also: 1 })).status).toBe(400)
  })

  it('C2: a whole design refused at the join call drops the lessons to make again and asks the platform\'s AI nothing', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    for (const text of answers) expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })).json).toMatchObject({ retry: false })
    spoilKept()
    const r = await send(handleDesign, 'POST', { courseId, action: 'join', job })
    expect([r.status, r.json.state, r.json.retry, r.json.done]).toEqual([200, 'running', true, TOTAL - 1])
    expect((r.json.problems as string[]).join(' ')).toContain('l99')
    expect([state.aiCalls.length, table('course_designs').length, makingOf(jobs()[0]).joins]).toEqual([0, 0, 1])
    // The step to make again has its prompt, with the problems; the good answer pasted then ends in a saved design.
    expect((await send(handleDesign, 'POST', { courseId, action: 'prompt', job })).json.prompt as string).toContain('l99')
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[answers.length - 1] })
    expect((await send(handleDesign, 'POST', { courseId, action: 'join', job })).json).toMatchObject({ state: 'saved', version: 1 })
    expect(state.aiCalls).toEqual([])
  })

  // C3: refused pastes never end the making at the next press of the platform's way.
  it('C3: refused pastes spend no try: the platform\'s AI is still asked afterwards, and its own three tries still stop it being asked', async () => {
    const job = await start()
    for (let i = 0; i < MAKING_LIMITS.tries + 1; i++) await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: 'This is not the answer.' })
    expect(makingOf(jobs()[0])).toMatchObject({ tries: 0, outside: MAKING_LIMITS.tries + 1, problems: ['The frame has no "courseDesign".'] })
    state.aiAnswers = GOOD_ANSWERS()
    expect((await step(job)).json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: false })
    expect(state.aiCalls).toHaveLength(1)
    // Two refused answers of the platform's AI, a refused paste between them, then the third: only the three count.
    state.aiAnswers = ['{}', '{}', '{}']
    await step(job)
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: '{}' })
    expect(makingOf(jobs()[0]).tries).toBe(1)
    await step(job)
    const third = await step(job)
    expect([third.status, third.json.error, jobs()[0].state]).toEqual([422, W.stepWaits, 'running'])
  })

  // C6: an error after the claim gives the claim back.
  it('C6: a save that fails or is refused gives the claim back, and the next press saves the design', async () => {
    const job = await start()
    for (const text of GOOD_ANSWERS()) await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    const before = markerOf(jobs()[0].error_code) as { turn: number }
    db.rpcErrors.course_design_save = 'XX000'
    const failed = await step(job)
    expect([failed.status, failed.json]).toEqual([500, { error: W.somethingWrong }])
    expect(jobs()[0].error_code).toBe(`turn.${before.turn + 1}`)
    db.rpcErrors.course_design_save = 'CS003'
    const refused = await step(job)
    expect([refused.status, refused.json]).toEqual([409, { error: W.refused }])
    expect([jobs()[0].state, jobs()[0].error_code]).toEqual(['running', `turn.${before.turn + 2}`])
    db.rpcErrors = {}
    expect((await step(job)).json).toMatchObject({ state: 'saved', version: 1 })
    expect(table('course_designs')).toHaveLength(1)
  })

  it('C6: giving a claim back never touches a record that was cancelled or taken over meanwhile, and never throws', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    state.onAi = () => { Object.assign(jobs()[0], { state: 'cancelled', finished_at: '2026-12-25T10:00:00Z', error_code: 'cancelled' }) }
    expect((await step(job)).json).toEqual({ error: W.makingLost })
    expect([jobs()[0].state, jobs()[0].error_code]).toEqual(['cancelled', 'cancelled'])
    // Another press takes the claim over while the step is at the AI: the step is not kept, and the other's claim is left as it stands.
    const second = (await send(handleDesign, 'POST', { courseId, action: 'start' })).json.job as string
    state.onAi = () => { jobs()[1].error_code = 'busy.0.1' }
    const taken = await step(second)
    expect([taken.status, taken.json]).toEqual([409, { error: W.makingLost }])
    expect(jobs()[1].error_code).toBe('busy.0.1')
  })

  // C12: a claim from a wrong clock.
  it('C12: a claim dated far in the future holds nothing; one dated a little ahead still does', async () => {
    const job = await start()
    state.aiAnswers = GOOD_ANSWERS()
    const now = Math.floor(Date.now() / 1000)
    jobs()[0].error_code = `busy.0.${now + 30}`
    expect((await step(job)).json).toEqual({ error: W.stepBusy })
    jobs()[0].error_code = `busy.0.${now + CLAIM_SECONDS + 60}`
    expect((await step(job)).json).toEqual({ state: 'running', done: 1, total: TOTAL, retry: false })
    expect(jobs()[0].error_code).toBe('turn.1')
  })

  // C14: the body limit allows for the escaping of a paste's quotes.
  it('C14: a paste under the limit that is full of quotes is read and judged, not refused for its body', async () => {
    const job = await start()
    const text = '"'.repeat(200000)
    expect(JSON.stringify({ courseId, action: 'answer', job, text }).length).toBeGreaterThan(400000)
    const r = await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    expect([r.status, r.json.state, r.json.retry]).toEqual([200, 'running', true])
    const long = await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: 'a'.repeat(300001) })
    expect([long.status, long.json]).toEqual([400, { error: W.answerNeeded }])
    expect(MAX_ANSWER_BODY_CHARS).toBe(602000)
  })

  // ── MB2E: what the owner's first real design showed (FINDINGS NZZZZZZS) ─────────────────────────────────

  it('MB2E: the gate reads a lesson step before it is kept: a text over its limit is asked again at the step, never at the join', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    const long = stepOf(0)
    long.lessons[0].example = `${FULL.courseDesign.runningCase.name} ${'x'.repeat(301 - FULL.courseDesign.runningCase.name.length - 1)}`
    const lost = stepOf(0)
    lost.lessons[lost.lessons.length - 1].buildsOn = ['l99']
    state.aiAnswers = [answers[0], JSON.stringify(long), JSON.stringify(lost), answers[1]]
    await step(job)
    const first = await step(job)
    expect([first.status, first.json]).toEqual([200, { state: 'running', done: 1, total: TOTAL, retry: true, problems: [`The example of lesson ${long.lessons[0].id} has 301 characters; at most 300.`] }])
    const second = await step(job)
    expect(second.json.problems).toEqual([`Lesson ${lost.lessons[lost.lessons.length - 1].id} builds on "l99", which is not a lesson of the design.`])
    expect(makingOf(jobs()[0])).toMatchObject({ tries: 2, joins: 0, lessons: [] })
    expect((await step(job)).json).toEqual({ state: 'running', done: 2, total: TOTAL, retry: false })
    // The same answer at exactly the limit stands.
    const edge = stepOf(0)
    edge.lessons[0].example = `${FULL.courseDesign.runningCase.name} ${'x'.repeat(300 - FULL.courseDesign.runningCase.name.length - 1)}`
    const other = (await send(handleDesign, 'POST', { courseId, action: 'start', replace: true })).json.job as string
    await send(handleDesign, 'POST', { courseId, action: 'answer', job: other, text: answers[0] })
    expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job: other, text: JSON.stringify(edge) })).json).toMatchObject({ retry: false, done: 2 })
  })

  it('MB2E: at the LAST lesson step the rules of the whole design that only lessons can mend are read at once', async () => {
    expect(PLAN.steps).toHaveLength(TOTAL - 1)
    const job = await start()
    const answers = GOOD_ANSWERS()
    for (const text of answers.slice(0, -1)) await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    // No example of the whole course names the running case: every earlier step is spoiled in the record, the last is pasted so.
    const plain = 'A shop works the figure out from its year-end numbers.'
    for (const kept of makingOf(jobs()[0]).lessons as { lessons: { example: string }[] }[]) for (const l of kept.lessons) l.example = plain
    const last = stepOf(PLAN.steps.length - 1)
    for (const l of last.lessons) l.example = plain
    const r = await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: JSON.stringify(last) })
    expect(r.json).toMatchObject({ state: 'running', retry: true, done: TOTAL - 1, problems: [`No lesson's example names the running case ("${FULL.courseDesign.runningCase.name}").`] })
    expect(makingOf(jobs()[0]).joins).toBe(0)
    // The name without its company ending is enough.
    for (const l of last.lessons) l.example = `${FULL.courseDesign.runningCase.name} works the figure out from its year-end numbers.`
    expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: JSON.stringify(last) })).json).toMatchObject({ retry: false, done: TOTAL })
    expect(state.aiCalls).toEqual([])
  })

  it('MB2E (C7): a paste of another step\'s answer is named as such; the platform\'s own answers are not', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    const early = await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[1] })
    expect(early.json.problems).toEqual(['This is the answer to a lessons step, and step 1 (the frame of the course) is due first. Run the prompt that is shown now and paste its answer.'])
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[0] })
    const again = await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[0] })
    expect(again.json).toMatchObject({ state: 'running', retry: true, done: 1 })
    expect(again.json.problems).toEqual([`This is the answer to step 1 (the frame of the course), which is already kept. Step 2 of ${TOTAL} is due: lessons l${PLAN.steps[0].from} to l${PLAN.steps[0].to}. Run the prompt that is shown now and paste its answer.`])
    // It is said to the person only: the next prompt does not show the model a mistake it did not make (MB2F).
    expect(makingOf(jobs()[0])).toMatchObject({ tries: 0, lessons: [], problems: [] })
    expect((await send(handleDesign, 'POST', { courseId, action: 'prompt', job })).json.prompt).not.toContain('NOT ACCEPTED')
    // The platform's AI answering with the frame again is told the shape it must give, as before.
    state.aiAnswers = [answers[0]]
    expect((await step(job)).json.problems).toEqual(['The step\'s answer must be exactly { "lessons": [ … ] }.'])
  })

  it('MB2E (N1): a design made only by pasting is never ended by a refused whole design; one the platform\'s AI was asked for still is', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    for (const text of answers) await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    for (let round = 1; round <= MAKING_LIMITS.joins + 2; round++) {
      spoilKept()
      const r = await send(handleDesign, 'POST', { courseId, action: 'join', job })
      expect([r.status, r.json.state, r.json.retry]).toEqual([200, 'running', true])
      expect([jobs()[0].state, makingOf(jobs()[0]).joins, makingOf(jobs()[0]).frame !== null]).toEqual(['running', round, true])
      await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[answers.length - 1] })
    }
    expect((await send(handleDesign, 'POST', { courseId, action: 'join', job })).json).toMatchObject({ state: 'saved', version: 1 })
    expect(state.aiCalls).toEqual([])
  })

  it('MH3: "Continue the design" over a design made only by pasting never goes straight on to a paid request', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    for (const text of answers) await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    const lesson = { id: spoilKept() }
    const r = await step(job)
    // Not a "running" answer with status 200: the screen's loop would ask for the next step at once.
    expect([r.status, r.json]).toEqual([422, { state: 'running', done: TOTAL - 1, total: TOTAL, error: W.joinRedoFree, problems: [`Lesson ${lesson.id} builds on "l99", which is not a lesson of the design.`] }])
    expect([state.aiCalls, jobs()[0].state, makingOf(jobs()[0]).joins]).toEqual([[], 'running', 1])
    // Pasted again, the same button saves it, still with nothing asked.
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[answers.length - 1] })
    expect((await step(job)).json).toMatchObject({ state: 'saved', version: 1 })
    expect(state.aiCalls).toEqual([])
  })

  it('MH3: a tax course is designed from its first step to the saved design', async () => {
    expect((await send(handleCourses, 'PATCH', { ...BODY, subject: 'taxation', courseId })).json).toEqual({ success: true })
    const job = await start()
    for (const text of GOOD_ANSWERS()) {
      const prompt = (await send(handleDesign, 'POST', { courseId, action: 'prompt', job })).json.prompt as string
      const ids = /"promptId": "([^"]+)",\s+"promptVersion": "([^"]+)"/.exec(prompt)
      const value = JSON.parse(text)
      if (value.promptId && ids) { value.promptId = ids[1]; value.promptVersion = ids[2] }
      expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: JSON.stringify(value) })).json).toMatchObject({ state: 'running', retry: false })
    }
    expect((await send(handleDesign, 'POST', { courseId, action: 'join', job })).json).toMatchObject({ state: 'saved', version: 1 })
  })

  it('CS6: aims and lessons are counted in words: one, two, and more', () => {
    expect([W.lessonServes('2'), W.lessonServes('1, 3'), W.lessonBuildsOn('1, 2, 4'), W.assessmentProves('1, 2'), W.assessmentProves('12')]).toEqual(['Works towards aim 2', 'Works towards aims 1 and 3', 'Builds on lessons 1, 2 and 4', 'shows aims 1 and 2', 'shows aim 12'])
  })

  it('MH3 and MH4: the sentences name every cause that closes a part-made design, and the two refusals of a whole design share one frame', () => {
    for (const text of [W.planChanged, W.designStale]) expect(text).toMatch(/omething (this design|it) was built on has changed since/)
    expect(W.designWaiting(2, 3)).toContain('Subjects tool')
    expect(W.joinRefused).toContain('more than twice')
    expect(W.joinRefused).toContain('The problems shown are the ones found last.')
    // MH4: one frame — what must be made again, then the free way; only the free refusal names the paid way, only the final one says the AI will not be asked.
    const frame = 'The step that holds those lessons, and every step after it, must be made again; the steps before it are kept. Free: press “Show the prompt for this step” and paste an outside AI’s answer.'
    expect([W.joinRefused.includes(frame), W.joinRedoFree.includes(frame)]).toEqual([true, true])
    expect([W.joinRedoFree.endsWith(' Paid: press “Continue the design”.'), W.joinRefused.includes('Paid:')]).toEqual([true, false])
    expect([W.joinRefused.includes('the platform’s AI will not be asked for this step'), W.joinRedoFree.includes('the platform’s AI was not asked')]).toEqual([true, true])
    expect(W.joinRedoFree.split('. ').length).toBeLessThanOrEqual(5)
  })

  // MB2F: the platform's AI has had its tries, and what is kept (pasted or paid for) is not thrown away.
  it('MB2F: after three refused answers the making WAITS with its kept steps; the AI is not asked again until a paste is accepted', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[0] })
    state.aiAnswers = ['{}', '{}', '{}']
    await step(job)
    await step(job)
    const third = await step(job)
    expect([third.status, third.json]).toEqual([422, { state: 'running', done: 1, total: TOTAL, error: W.stepWaits, problems: ['The step\'s answer must be exactly { "lessons": [ … ] }.'] }])
    expect(makingOf(jobs()[0])).toMatchObject({ tries: MAKING_LIMITS.tries, requests: 3 })
    expect(makingOf(jobs()[0]).frame).not.toBeNull()
    // Pressing on asks nothing, costs nothing and loses nothing; the record is free for the next press.
    const more = await step(job)
    expect([more.status, more.json.error, state.aiCalls.length, jobs()[0].state, markerOf(jobs()[0].error_code)?.busySince]).toEqual([422, W.stepWaits, 3, 'running', null])
    // The prompt can still be shown; a refused paste changes nothing; an accepted one sets the tries back and the AI may be asked again.
    expect((await send(handleDesign, 'POST', { courseId, action: 'prompt', job })).json.prompt).toContain('NOT ACCEPTED')
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: '{}' })
    expect((await step(job)).status).toBe(422)
    expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[1] })).json).toMatchObject({ state: 'running', done: 2, retry: false })
    expect(makingOf(jobs()[0]).tries).toBe(0)
    state.aiAnswers = answers.slice(2)
    for (let i = 3; i <= TOTAL; i++) await step(job)
    expect((await step(job)).json).toMatchObject({ state: 'saved', version: 1 })
  })

  it('MB2F: the same when a lesson step is cut off twice, or the thirty requests are used', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[0] })
    state.stops = ['max_tokens', 'max_tokens']
    await step(job)
    const second = await step(job)
    expect([second.status, second.json]).toEqual([422, { state: 'running', done: 1, total: TOTAL, error: W.stepWaitsCut, problems: [CUT_OFF_PROBLEM] }])
    expect([(await step(job)).status, state.aiCalls.length, jobs()[0].state]).toEqual([422, 2, 'running'])
    expect((await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[1] })).json).toMatchObject({ done: 2, retry: false })
    const other = (await send(handleDesign, 'POST', { courseId, action: 'start', replace: true })).json.job as string
    await send(handleDesign, 'POST', { courseId, action: 'answer', job: other, text: answers[0] })
    makingOf(jobs()[1]).requests = MAKING_LIMITS.requests
    expect((await step(other)).json).toMatchObject({ state: 'running', error: W.stepWaitsRequests, done: 1 })
    for (const text of answers.slice(1)) await send(handleDesign, 'POST', { courseId, action: 'answer', job: other, text })
    expect((await send(handleDesign, 'POST', { courseId, action: 'join', job: other })).json).toMatchObject({ state: 'saved' })
    expect(state.aiCalls).toHaveLength(2)
  })

  it('MB2F: a kept frame that can no longer be read ends the making with its own sentence', async () => {
    const job = await start()
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: GOOD_ANSWERS()[0] })
    ;(makingOf(jobs()[0]) as unknown as { frame: unknown }).frame = { courseDesign: {} }
    const r = await step(job)
    expect([r.status, r.json, jobs()[0].state]).toEqual([422, { state: 'failed', error: W.stepBroken, problems: [] }, 'failed'])
    expect(state.aiCalls).toEqual([])
  })

  it('MB2G: a whole design with a fault no lesson can mend keeps every step, and checking again asks nothing', async () => {
    const job = await start()
    for (const text of GOOD_ANSWERS()) await send(handleDesign, 'POST', { courseId, action: 'answer', job, text })
    const frame = makingOf(jobs()[0]).frame as { courseDesign: { completion: string } }
    frame.courseDesign.completion = 'x'.repeat(301)
    for (const action of ['step', 'join']) {
      const r = await send(handleDesign, 'POST', { courseId, action, job })
      expect([r.status, r.json]).toEqual([422, { state: 'running', done: TOTAL, total: TOTAL, error: W.designRefused, problems: ['The completion rule has 301 characters; at most 300.'] }])
    }
    expect([state.aiCalls, jobs()[0].state, makingOf(jobs()[0]).lessons.length, makingOf(jobs()[0]).joins]).toEqual([[], 'running', TOTAL - 1, 0])
    expect(table('course_designs')).toEqual([])
  })

  it('mixes the two ways in one making', async () => {
    const job = await start()
    const answers = GOOD_ANSWERS()
    state.aiAnswers = answers.slice(1)
    await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: answers[0] })
    for (let i = 2; i <= TOTAL; i++) await step(job)
    expect((await step(job)).json).toMatchObject({ state: 'saved' })
    expect(makingOf(jobs()[0])).toMatchObject({ outside: 1, requests: TOTAL - 1 })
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

describe('M64: the design step adds what each request cost and never writes a total', () => {
  it('a cost added to the record by another call stands after the next step', async () => {
    const route = readFileSync(join(process.cwd(), 'lib/course-planner/http.ts'), 'utf8')
    const at = route.indexOf('    const answer = await askAi(prompt, DESIGN_STEP_MAX_TOKENS)\n')
    expect(at).toBeGreaterThan(0)
    // Straight after the answer, before any check of it: the cost is added in the database.
    expect(route.slice(at, at + 600)).toContain('await paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))')
    expect(route.slice(at, at + 600)).toContain('const added = !answer.ok && answer.noKey ? true : await paidFor(job, ')
    expect((route.match(/await paidFor\(job, /g) ?? []).length).toBe(1)
    // B3b: the adding itself is the ONE piece of lib/course-money.ts, called with the planner's name.
    expect(route).toContain("const paidFor = (job: Job, micros: number): Promise<boolean> => costAdded('course planner', micros, () => call('job_cost_add', { p_job: job.id, p_micros: micros }, 'add a cost'))")
    expect(readFileSync('lib/course-money.ts', 'utf8')).toContain("    if ((await add()) !== false) return true\n    console.error(`${tool}: a paid request was not added to its record`, 'no record')")
  })
})

describe('M64 part 3: one design is made at a time, and a missing key is said as that', () => {
  it('a second running making of a design for the same course is refused by the database (the index of 0064), beside a lesson\'s making', async () => {
    const row = (kind: string, state = 'running') => plannerClient(db).from('production_jobs').insert({ kind, state, subject_kind: 'course', subject_id: courseId, steps: [], error_code: 'turn.0' }).select('id').single()
    const [first, lesson, second, closed] = [await row('course-design'), await row('course-lesson'), await row('course-design'), await row('course-design', 'cancelled')]
    expect([first.error, lesson.error, second.data, second.error?.code, closed.error]).toEqual([null, null, null, '23505', null])
    const route = readFileSync(join(process.cwd(), 'lib/course-planner/http.ts'), 'utf8')
    expect(route).toContain("      if (made.error && errorCode(made.error) === '23505') {")
  })

  it('a design step with no key says so and counts nothing', () => {
    const route = readFileSync(join(process.cwd(), 'lib/course-planner/http.ts'), 'utf8')
    expect(route).toContain('error: answer.noKey ? W.aiNoKey : because(W.aiFailedStep, answer.why) }, 502)')
    expect(W.aiNoKey).toContain('Nothing was asked and nothing was spent')
    expect(W.makingGone).toContain('Nothing was asked and nothing was spent')
    expect(W.makingLost).not.toMatch(/has been paid for/)
    expect(W.cancelDesignAsk).toBe('Cancel this design? The steps already made are discarded, pasted answers too. What they cost stays in the record.')
  })
})

describe('MM1 part 2: the design\'s money and its one making', () => {
  const start = async (extra: Record<string, unknown> = {}) => send(handleDesign, 'POST', { courseId, action: 'start', ...extra })
  const step = async (job: string) => send(handleDesign, 'POST', { courseId, action: 'step', job })
  const rowOf = (job: string) => jobs().find(j => j.id === job) as Row
  const old = (id: string, requests: number, state_ = 'cancelled', sha = sha16(COMPILED.text)) => ({ id, kind: 'course-design', state: state_, subject_kind: 'course', subject_id: courseId, steps: [{ ...newMaking(COMPILED), promptSha: sha, requests }], error_code: state_ === 'running' ? 'turn.0' : 'cancelled', cost_micros: 0, created_at: '2026-12-20T00:00:00Z' })

  it('a cost that could not be added is REPORTED, kept in the making and carried by the course\'s state', async () => {
    const job = (await start()).json.job as string
    state.reports = []
    db.rpcErrors.job_cost_add = 'XX000'
    state.aiAnswers = ['{}']
    const r = await step(job)
    db.rpcErrors = {}
    expect([r.status, rowOf(job).cost_micros ?? 0, makingOf(rowOf(job)).requests, makingOf(rowOf(job)).unpaid]).toEqual([200, 0, 1, 1])
    expect(state.reports).toEqual([['course planner cost not added', expect.any(Error), { area: 'admin', code: 'add-failed' }]])
    const detail = (await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json
    expect((detail.making as Row).costMissing).toBe(true)
    expect(readMaking([{ ...makingOf(rowOf(job)), unpaid: -1 }])).toBe(null)
    expect(W.costMissing).toBe('What at least one AI request for this design cost could not be added to its record, so the cost kept for this course is too low. It was reported; the figures needed to work it out are kept in the record.')
  })

  it('the designs of ONE plan share a ceiling over all their makings: cancel-and-start-again cannot ask without end', async () => {
    const most = MAKING_LIMITS.requestsEachPlan
    expect(most).toBe(3 * MAKING_LIMITS.requests)
    // Earlier makings of the SAME prompt text used the whole ceiling but one; a making of ANOTHER plan's text does not count.
    ;(db.tables.production_jobs ??= []).push(old('gone-1', MAKING_LIMITS.requests), old('gone-2', MAKING_LIMITS.requests), old('gone-3', MAKING_LIMITS.requests - 1), old('other-plan', 500, 'cancelled', 'ffffffffffffffff'))
    const job = (await start()).json.job as string
    state.aiAnswers = ['{}']
    const asked = await step(job)
    expect([asked.status, state.aiCalls.length]).toEqual([200, 1])
    const stopped = await step(job)
    expect([stopped.status, stopped.json.error, state.aiCalls.length, rowOf(job).state]).toEqual([422, W.planSpent(most), 1, 'running'])
    // The free road stays open: the prompt is shown for it.
    expect((await send(handleDesign, 'POST', { courseId, action: 'prompt', job })).status).toBe(200)
    expect(W.planSpent(90)).toBe('The platform’s AI will not be asked again for a design of this plan: the designs made of it have together used their 90 requests (three designs’ worth). The steps already made are kept. To go on, press “Show the prompt for this step”, run it in an outside AI and paste its answer, which costs nothing here — or change the plan, which starts a new count.')
  })

  it('a start closes EVERY running design record of the course that it does not continue — one it cannot read too', async () => {
    // A running record of another release's shape: the code cannot read it.
    (db.tables.production_jobs ??= []).push({ id: 'unreadable', kind: 'course-design', state: 'running', subject_kind: 'course', subject_id: courseId, steps: [{ shape: 'of another release' }], error_code: 'turn.0', cost_micros: 5, created_at: '2026-12-20T00:00:00Z' })
    const r = await start()
    expect([r.status, rowOf('unreadable').state, rowOf('unreadable').cost_micros, jobs().filter(j => j.state === 'running').length]).toEqual([201, 'cancelled', 5, 1])
    // … and "Cancel" of such a record closes it instead of saying it is over while it stays running.
    jobs().push({ id: '22222222-2222-4222-8222-222222222222', kind: 'course-design', state: 'running', subject_kind: 'course', subject_id: courseId, steps: [{ shape: 'of another release' }], error_code: 'turn.0', cost_micros: 0, created_at: '2026-12-21T00:00:00Z' })
    const c = await send(handleDesign, 'POST', { courseId, action: 'cancel', job: '22222222-2222-4222-8222-222222222222' })
    expect([c.status, rowOf('22222222-2222-4222-8222-222222222222').state]).toEqual([200, 'cancelled'])
  })

  it('a start the database refuses names the making that runs', async () => {
    const first = (await start()).json.job as string
    const hidden = rowOf(first)
    hidden.state = 'paused-for-the-test'
    db.onWrite = (mode, table) => { if (mode === 'insert' && table === 'production_jobs') hidden.state = 'running' }
    const second = await start()
    db.onWrite = undefined
    expect([second.status, second.json.error, second.json.job]).toEqual([409, W.makingExists, first])
  })

  it('"Make a new design" confirmed late closes only the making the question was asked about', async () => {
    const first = (await start()).json.job as string
    // The press was about `first`; meanwhile another making runs in its place.
    const wrong = await start({ replace: true, job: '33333333-3333-4333-8333-333333333333' })
    expect([wrong.status, wrong.json.error, wrong.json.job, rowOf(first).state]).toEqual([409, W.makingExists, first, 'running'])
    const right = await start({ replace: true, job: first })
    expect([right.status, rowOf(first).state, jobs().filter(j => j.state === 'running').length]).toEqual([201, 'cancelled', 1])
    expect((await start({ job: first })).status).toBe(400)
    expect((await start({ replace: true, job: 'not-an-id' })).status).toBe(400)
  })

  it('a PASTED step that comes back to a closed record is told so in its own words', async () => {
    const job = (await start()).json.job as string
    let n = 0
    db.onWrite = (mode, table) => { if (mode === 'update' && table === 'production_jobs') { n += 1; if (n === 2) { db.onWrite = undefined; rowOf(job).state = 'cancelled'; rowOf(job).error_code = 'cancelled' } } }
    const r = await send(handleDesign, 'POST', { courseId, action: 'answer', job, text: '{}' })
    db.onWrite = undefined
    expect([r.status, r.json.error, state.aiCalls.length]).toEqual([409, W.pasteLost, 0])
    expect(W.pasteLost).toBe('This pasted answer was not kept: while it was being checked, the design was cancelled, replaced or taken on by another press. The platform’s AI was not asked and nothing was spent. Reload the page to see where the design stands.')
  })
})

// Migration 0067: a published course stands still, and the database says so with a code of its own.
describe('a change of a live course', () => {
  it('is refused with its own sentence, whichever tool asked; nothing was changed', async () => {
    const { call } = await import('./http')
    db.rpcErrors.course_lesson_remove = 'CS004'
    await expect(call('course_lesson_remove', { p_course: courseId }, 'take a lesson away', 'ANOTHER SENTENCE')).rejects.toMatchObject({ status: 409, error: W.standsStill })
    db.rpcErrors.course_lesson_remove = 'CS003'
    await expect(call('course_lesson_remove', { p_course: courseId }, 'take a lesson away', 'ANOTHER SENTENCE')).rejects.toMatchObject({ status: 409, error: 'ANOTHER SENTENCE' })
    expect(W.standsStill).toContain('Nothing was changed.')
  })
  it('is refused before the AI is asked or a source is added, and works again once the course is taken back', async () => {
    db.tables.courses.find(c => c.id === courseId)!.status = 'published'
    expect(await send(handleResearch, 'POST', { courseId })).toMatchObject({ status: 409, json: { error: W.standsStill } })
    expect(await send(handleSources, 'POST', { courseId, title: 'T', publisher: 'P', note: 'N' })).toMatchObject({ status: 409, json: { error: W.standsStill } })
    expect([state.aiCalls.length, db.rpcs.length]).toEqual([0, 0])
    db.tables.courses.find(c => c.id === courseId)!.status = 'draft'
    expect((await send(handleSources, 'POST', { courseId, title: 'T', publisher: 'P', note: 'N' })).status).toBe(201)
  })
  it('a design left waiting from before is not continued and paid for on a published course; "Cancel" still closes it', async () => {
    const job = (await send(handleDesign, 'POST', { courseId, action: 'start' })).json.job as string
    db.tables.courses.find(c => c.id === courseId)!.status = 'published'
    for (const body of [{ action: 'step', job }, { action: 'answer', job, text: 'x' }, { action: 'prompt', job }, { action: 'start' }]) expect([body.action, (await send(handleDesign, 'POST', { courseId, ...body })).json.error]).toEqual([body.action, W.standsStill])
    expect(state.aiCalls.length).toBe(0)
    expect((await send(handleDesign, 'POST', { courseId, action: 'cancel', job })).status).toBe(200)
  })
})
