import { join } from 'node:path'
import { readFileSync } from 'node:fs'
// The lessons tool (the lessons release, B3): the brief of a lesson, its making and the handler, on the planner's
// in-memory database, which plays the functions of migrations/0063 and refuses what they refuse.
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type CompiledPrompt, type LessonOutput } from '@/lib/content-engine'
import { designOutput, lessonOutput, PASSAGE } from '@/lib/content-engine/fixtures/course'
import { plannerClient, plannerDb, type PlannerDb, type Row } from '@/lib/course-planner/fixtures/fake-db'
import { designBriefOf, parsePlanChoices, type PlanChoices } from '@/lib/course-planner/plan'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { earlierSummaryOf, lessonBriefOf, lessonItemOf, needsDate, readDesign, type ApprovedDesign } from './brief'
import { CUT_OFF_PROBLEM, LESSON_MAKING_LIMITS, countedRequests, cutOff, lessonPromptOf, newLessonMaking, readLessonMaking, refusedPaste, rejected, spentCause, type LessonMaking } from './making'
import { taxDateOf } from './brief'
import { LESSONS_WORDING as W } from './wording'

const state = vi.hoisted(() => ({ signedIn: true, db: null as unknown, aiCalls: [] as { messages: { content: string }[]; max_tokens: number }[], aiAnswers: [] as string[], aiFails: false, stops: [] as string[], onAi: null as null | (() => void) }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => state.signedIn, signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }) }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => plannerClient(state.db as PlannerDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/subjects', async () => {
  const rules = await import('@/lib/subjects-rules')
  return { readSubjects: async () => rules.sortSubjects(rules.BUILT_IN_SUBJECTS) }
})
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (params: { messages: { content: string }[]; max_tokens: number }) => {
        state.aiCalls.push(params)
        state.onAi?.()
        if (state.aiFails) throw new Error('invented failure')
        return { content: [{ type: 'text', text: state.aiAnswers.shift() ?? '{}' }], stop_reason: state.stops.shift() ?? 'end_turn', usage: { input_tokens: 1000, output_tokens: 500 } }
      },
    }
  },
}))

import { handleCourses, handleDesign, handleSources, costMicros } from '@/lib/course-planner/http'
import { LESSON_MAX_TOKENS, handleLessons } from './http'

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
const TOTAL = DESIGN.lessons.length

type Handler = (req: NextRequest) => Promise<NextResponse>
async function send(handler: Handler, method: string, body?: unknown, query = ''): Promise<{ status: number; json: Record<string, unknown> }> {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) }
  const res = await handler(new NextRequest(`http://localhost/api/test${query}`, init))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}
let db: PlannerDb
let courseId: string
let sourceId: string
const table = (name: string): Row[] => db.tables[name] ?? []
const jobs = () => table('production_jobs').filter(j => j.kind === 'course-lesson')
const makingOf = (job: Row): LessonMaking => (job.steps as LessonMaking[])[0]
const post = (body: Record<string, unknown>) => send(handleLessons, 'POST', { courseId, ...body })
const state_ = () => send(handleLessons, 'GET', undefined, `?course=${courseId}`)

/** A good answer for the lesson whose prompt is `prompt`: the fixture lesson, made this lesson's own (its ids, title, outcomes, terms, neighbours, case and one cited source). */
function goodAnswer(prompt: string, key: string): string {
  const ids = /"promptId": "([^"]+)",\s+"promptVersion": "([^"]+)"/.exec(prompt) as RegExpExecArray
  const n = Number(key.slice(1))
  const l = DESIGN.lessons[n - 1]
  const o = clone(lessonOutput()) as LessonOutput
  const swap = (text: string) => text.split('Measuring inventory days').join(l.title).split('The operating cycle').join(n > 1 ? DESIGN.lessons[n - 2].title : 'the course').split('Measuring receivable days').join(n < TOTAL ? DESIGN.lessons[n].title : 'the end of the course')
  const json = swap(JSON.stringify(o)).split('inventory days').join(l.introduces[0]).split('Inventory days').join(l.introduces[0])
  const out = JSON.parse(json) as LessonOutput
  out.promptId = ids[1]; out.promptVersion = ids[2]; out.title = l.title
  out.lesson.outcomesCovered = [...l.outcomes]; out.lesson.termsDefined = [...l.introduces]
  return JSON.stringify(out)
}
async function start(key: string, again?: boolean): Promise<string> {
  const r = await post({ action: 'start', key, ...(again === undefined ? {} : { again }) })
  expect([r.status, r.json.key]).toEqual([201, key])
  return r.json.job as string
}
/** Writes lesson `key` by a paste of a good answer; returns the saved answer. */
async function write(key: string, again?: boolean) {
  const job = await start(key, again)
  const prompt = (await post({ action: 'prompt', job })).json.prompt as string
  return post({ action: 'answer', job, text: goodAnswer(prompt, key) })
}

beforeEach(async () => {
  state.signedIn = true; state.aiCalls = []; state.aiAnswers = []; state.aiFails = false; state.stops = []; state.onAi = null
  db = plannerDb({ courses: [] })
  state.db = db
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key-not-real')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  courseId = (await send(handleCourses, 'POST', BODY)).json.id as string
  sourceId = (await send(handleSources, 'POST', { courseId, title: 'A guide to working capital ratios', publisher: 'An example publisher', address: 'https://example.org/guide', note: PASSAGE })).json.id as string
  db.rpcs = []
})
const approve = async () => {
  table('course_designs').push({ course_id: courseId, version: 1, state: 'draft', design: clone(SAVED), approved_at: null, created_at: '2026-12-26T10:00:00Z' })
  expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 1 })).json).toEqual({ success: true })
}

describe('the pure parts: the design as read, the brief of a lesson, what a later lesson is told, the making', () => {
  it('reads a saved design, and refuses one whose lessons are not l1, l2, … in a chapter of the design', () => {
    expect([DESIGN.version, DESIGN.lessons[0].key, DESIGN.lessons[TOTAL - 1].key, DESIGN.chapters.length, DESIGN.runningCase.name]).toEqual([1, 'l1', `l${TOTAL}`, 2, 'Harbour Tiles'])
    const broken = (change: (d: { lessons: { id: string; chapter: string }[] }) => void) => { const s = clone(SAVED); change(s.courseDesign as never); return readDesign(1, s) }
    expect([readDesign(1, {}), readDesign('1', SAVED), broken(d => { d.lessons[1].id = 'l9' }), broken(d => { d.lessons[0].chapter = 'c9' }), broken(d => { d.lessons = [] })]).toEqual([null, null, null, null, null])
  })

  it('builds lesson l3 from the design: its outcomes in words, the terms taught before it, its neighbours, the sources with their marks', () => {
    const earlier = [{ lesson: 'l1', title: DESIGN.lessons[0].title, summary: 'One.' }, { lesson: 'l2', title: DESIGN.lessons[1].title, summary: 'Two.' }]
    const made = lessonBriefOf(CHOICES, [], DESIGN, 'l3', earlier, [{ id: 's1', title: 'T', publisher: 'P', readOn: '2026-12-01', passage: PASSAGE }], null)
    expect(made.ok).toBe(true)
    if (!made.ok) return
    const b = made.brief
    expect([b.contentType, b.topic, b.course?.lessonId, b.course?.previous?.title, b.course?.next?.title, b.course?.runningCase.name]).toEqual(['course-lesson', DESIGN.lessons[2].title, 'l3', DESIGN.lessons[1].title, DESIGN.lessons[3].title, 'Harbour Tiles'])
    expect(b.course?.outcomes).toEqual(DESIGN.lessons[2].outcomes.map(id => DESIGN.outcomes.find(o => o.id === id)))
    expect(b.taught).toEqual([...DESIGN.lessons[0].introduces.map(term => ({ term, lesson: 'l1' })), ...DESIGN.lessons[1].introduces.map(term => ({ term, lesson: 'l2' }))])
    expect([b.earlier?.length, b.sources?.[0].id, 'validAsAt' in b]).toEqual([2, 's1', false])
    expect(isCompiled(compilePrompt(b))).toBe(true)
    // The first and the last lesson; the wrong number of earlier lessons; a key that is not there.
    expect([lessonBriefOf(CHOICES, [], DESIGN, 'l1', [], [], null).ok, lessonBriefOf(CHOICES, [], DESIGN, 'l3', earlier.slice(0, 1), [], null).ok, lessonBriefOf(CHOICES, [], DESIGN, 'l99', [], [], null).ok]).toEqual([true, false, false])
  })

  it('a tax course\'s lesson carries the date it was started on; another course\'s carries none', () => {
    const tax = { ...CHOICES, subject: 'taxation' }
    expect([needsDate(CHOICES, []), needsDate(tax, [])]).toEqual([false, true])
    expect(lessonBriefOf(tax, [], DESIGN, 'l1', [], [], null).ok).toBe(false)
    const dated = lessonBriefOf(tax, [], DESIGN, 'l1', [], [], '2026-12-26')
    expect(dated.ok && dated.brief.validAsAt).toBe('2026-12-26')
  })

  it('tells a later lesson the points of the written summary, whole points only, and falls back to the short summary', () => {
    const blocks = (points: string[]) => ({ sections: [{ id: 'summary', blocks: [{ type: 'takeaway', points }] }] })
    expect(earlierSummaryOf(blocks(['Inventory days measure the wait.', 'A long wait ties up cash.']), 'short')).toBe('Inventory days measure the wait. A long wait ties up cash.')
    const long = 'x'.repeat(250)
    expect(earlierSummaryOf(blocks([`A ${long}`, `B ${long}`]), 'short')).toBe(`A ${long}`)
    expect(earlierSummaryOf(blocks([`A ${'x'.repeat(500)}`, 'B']), 'The short summary.')).toBe('The short summary.')
    expect([earlierSummaryOf(null, 'S'), earlierSummaryOf({ sections: 'no' }, 'S'), earlierSummaryOf({}, `${'word '.repeat(100)}`).length <= 400]).toEqual(['S', 'S', true])
  })

  it('reads a making, refuses a record that is not one, and says the ONE cause the platform\'s AI is not asked again', () => {
    const m = newLessonMaking('l2', 1, 'abc', null, ['a', 'b'])
    expect(readLessonMaking([m])).toEqual(m)
    expect([readLessonMaking([]), readLessonMaking([{ ...m, kind: 'design' }]), readLessonMaking([{ ...m, key: 'L2' }]), readLessonMaking([{ ...m, date: 'today' }]), readLessonMaking([m, m])]).toEqual([null, null, null, null, null])
    expect([spentCause(m, 0, 12), spentCause({ ...m, tries: 3 }, 0, 12), spentCause({ ...m, cut: 2, tries: 3 }, 0, 12), spentCause({ ...m, tries: 3, cut: 2 }, 36, 12), spentCause(m, 35, 12)]).toEqual([null, 'tries', 'cut', 'course', null])
    expect(lessonPromptOf(m, 'P')).toBe('P')
    expect(lessonPromptOf({ ...m, problems: ['one', 'two'] }, 'P')).toBe('P\n\nAN EARLIER ANSWER TO THIS LESSON WAS NOT ACCEPTED. Return the whole lesson again, with exactly these points mended:\n- one\n- two')
  })
})

describe('the handler: one lesson at a time, in order, saved at once', () => {
  it('asks for a session first, and for an approved design', async () => {
    state.signedIn = false
    expect([(await state_()).status, (await post({ action: 'start', key: 'l1' })).status]).toEqual([401, 401])
    state.signedIn = true
    expect([(await state_()).json, (await post({ action: 'start', key: 'l1' })).json]).toEqual([{ error: W.noDesign }, { error: W.noDesign }])
    expect(jobs()).toEqual([])
  })

  it('shows the lessons of the approved design: the first is next, the rest later, with what they will cost', async () => {
    await approve()
    const s = (await state_()).json as { version: number; lessons: { key: string; state: string }[]; written: number; making: unknown; estimates: Record<string, string> }
    expect([s.version, s.written, s.making, s.lessons.length, s.lessons[0].state, s.lessons[1].state]).toEqual([1, 0, null, TOTAL, 'next', 'later'])
    expect(Object.values(s.estimates).every(x => /^\$[0-9]+\.[0-9]{2}$/.test(x))).toBe(true)
  })

  it('writes l1 by a paste: the fake made the chapters and the rows, the item is a draft, the cited source is kept with its mark, the record is closed', async () => {
    await approve()
    expect((await post({ action: 'start', key: 'l2' })).json).toEqual({ error: W.notNext })
    const saved = await write('l1')
    expect([saved.status, saved.json.state, saved.json.key, saved.json.number, saved.json.total]).toEqual([201, 'saved', 'l1', 1, TOTAL])
    expect(state.aiCalls).toEqual([])
    const item = table('articles')[0]
    expect([item.status, item.slug, item.content_id, item.ai_searchable, item.model, item.title, typeof item.content, (item.content as string).indexOf('<h2>Where we are</h2>') >= 0]).toEqual(['lesson-draft', 'lesson-working-capital-for-a-small-trader-l1', null, false, 'outside-ai', DESIGN.lessons[0].title, 'string', true])
    expect([table('course_chapters').length, table('course_lessons').length, table('course_lesson_articles').length]).toEqual([2, TOTAL, 1])
    expect(table('content_source_uses')).toEqual([{ source_id: sourceId, article_id: item.id, used_for: 's1' }])
    expect([jobs()[0].state, jobs()[0].error_code, jobs()[0].cost_micros, makingOf(jobs()[0]).outside]).toEqual(['done', null, 0, 1])
    const s = (await state_()).json as { lessons: { state: string; words: number }[]; written: number }
    expect([s.written, s.lessons[0].state, s.lessons[0].words > 600, s.lessons[1].state]).toEqual([1, 'written', true, 'next'])
    const read = await send(handleLessons, 'GET', undefined, `?course=${courseId}&key=l1`)
    expect([(read.json.sections as { title: string }[]).map(x => x.title).slice(0, 3), (await send(handleLessons, 'GET', undefined, `?course=${courseId}&key=l2`)).json]).toEqual([['Where we are', 'The teaching', 'Worked example'], { error: W.lessonNotFound }])
  })

  it('lesson l2 is told what l1 said, as written, and the terms l1 introduced', async () => {
    await approve()
    await write('l1')
    const job = await start('l2')
    const prompt = (await post({ action: 'prompt', job })).json.prompt as string
    expect(prompt).toContain(earlierSummaryOf(table('articles')[0].content_blocks, ''))
    expect(prompt).toContain(DESIGN.lessons[0].introduces[0])
    expect(prompt).toContain(DESIGN.lessons[1].title)
  })

  it('the platform\'s AI: one request a call; a refused answer is asked again with its problems; after three the lesson WAITS and a paste saves it', async () => {
    await approve()
    const job = await start('l1')
    state.aiAnswers = ['{}', '{}', '{}']
    const first = await post({ action: 'step', job })
    expect([first.status, first.json.state, first.json.retry, state.aiCalls.length, state.aiCalls[0].max_tokens]).toEqual([200, 'running', true, 1, LESSON_MAX_TOKENS])
    expect(makingOf(jobs()[0])).toMatchObject({ tries: 1, requests: 1 })
    await post({ action: 'step', job })
    expect(state.aiCalls[1].messages[0].content).toContain('AN EARLIER ANSWER TO THIS LESSON WAS NOT ACCEPTED')
    const third = await post({ action: 'step', job })
    expect([third.status, third.json.state, third.json.error]).toEqual([422, 'waiting', W.waitsTries])
    const again = await post({ action: 'step', job })
    expect([again.status, again.json.error, state.aiCalls.length, jobs()[0].state, jobs()[0].cost_micros]).toEqual([422, W.waitsTries, 3, 'running', 3 * costMicros(1000, 500)])
    expect(((await state_()).json.making as { waits: boolean }).waits).toBe(true)
    const prompt = (await post({ action: 'prompt', job })).json.prompt as string
    const saved = await post({ action: 'answer', job, text: goodAnswer(prompt, 'l1') })
    expect([saved.status, saved.json.state, jobs()[0].state, jobs()[0].cost_micros, state.aiCalls.length]).toEqual([201, 'saved', 'done', 3 * costMicros(1000, 500), 3])
  })

  it('the platform\'s AI answers well: the lesson is saved by that one call, with the model named', async () => {
    await approve()
    const job = await start('l1')
    const prompt = (await post({ action: 'prompt', job })).json.prompt as string
    state.aiAnswers = [goodAnswer(prompt, 'l1')]
    const saved = await post({ action: 'step', job })
    expect([saved.status, saved.json.state, table('articles')[0].model, jobs()[0].cost_micros, makingOf(jobs()[0]).requests]).toEqual([201, 'saved', 'claude-sonnet-4-6', costMicros(1000, 500), 1])
    expect((await post({ action: 'step', job })).json).toEqual({ error: W.makingOver })
  })

  it('an answer cut off by its room is asked again once without a try; a second one waits; a failed request is said and counted', async () => {
    await approve()
    const job = await start('l1')
    state.stops = ['max_tokens', 'max_tokens']
    const cut = await post({ action: 'step', job })
    expect([cut.status, cut.json.retry, cut.json.problems, makingOf(jobs()[0]).tries]).toEqual([200, true, [CUT_OFF_PROBLEM], 0])
    expect([(await post({ action: 'step', job })).json.error, (await post({ action: 'step', job })).json.error, state.aiCalls.length]).toEqual([W.waitsCut, W.waitsCut, 2])
    await post({ action: 'cancel', job })
    const other = await start('l1')
    state.aiFails = true
    const failed = await post({ action: 'step', job: other })
    expect([failed.status, failed.json.error, makingOf(jobs().find(j => j.id === other) as Row).requests]).toEqual([502, W.aiFailed, 1])
  })

  it('a refused paste spends no try and never pays; the platform is not asked by it', async () => {
    await approve()
    const job = await start('l1')
    const r = await post({ action: 'answer', job, text: '{"a": 1}' })
    expect([r.status, r.json.retry, (r.json.problems as string[]).length > 0, makingOf(jobs()[0]).tries, makingOf(jobs()[0]).outside, state.aiCalls]).toEqual([200, true, true, 0, 1, []])
    expect([(await post({ action: 'answer', job, text: '' })).json, (await post({ action: 'answer', job, text: 'x'.repeat(300001) })).status]).toEqual([{ error: W.answerNeeded }, 400])
  })

  it('the course\'s lessons together ask the platform at most three times for each lesson of the design', async () => {
    await approve()
    const job = await start('l1')
    db.tables.production_jobs.push({ id: 'old', kind: 'course-lesson', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [{ ...newLessonMaking('l1', 1, 'x', null, []), requests: TOTAL * LESSON_MAKING_LIMITS.requestsEachLesson }], error_code: 'cancelled', created_at: '2026-12-25T00:00:00Z' })
    const r = await post({ action: 'step', job })
    expect([r.status, r.json.error, state.aiCalls]).toEqual([422, W.waitsCourse(TOTAL * 3), []])
  })

  it('one lesson at a time; only the last written one again, with the clear word; a making of a changed course is closed', async () => {
    await approve()
    const job = await start('l1')
    expect((await post({ action: 'start', key: 'l1' })).json).toEqual({ error: W.makingExists, job, key: 'l1' })
    await post({ action: 'cancel', job })
    expect((await post({ action: 'step', job })).json).toEqual({ error: W.makingOver })
    await write('l1'); await write('l2')
    expect([(await post({ action: 'start', key: 'l2' })).json, (await post({ action: 'start', key: 'l1', again: true })).json]).toEqual([{ error: W.notNext }, { error: W.notNext }])
    const before = table('articles').find(a => a.slug === 'lesson-working-capital-for-a-small-trader-l2') as Row
    const id = before.id
    const l3 = await start('l3')
    // l2 is written again while l3 waits: the old making must be cancelled first (one at a time) …
    expect((await post({ action: 'start', key: 'l2', again: true })).status).toBe(409)
    await post({ action: 'cancel', job: l3 })
    const again = await write('l2', true)
    expect([again.json.state, again.json.item, table('articles').length]).toEqual(['saved', id, 2])
    // A source ADDED while l3 waits changes nothing for it (its marks were fixed at its start) …
    const other = (await send(handleSources, 'POST', { courseId, title: 'Another', publisher: 'P', address: 'https://example.org/other', note: 'A note in my own words about the second source.' })).json.id as string
    const kept = await start('l3')
    expect(makingOf(jobs().find(j => j.id === kept) as Row).sources).toEqual([sourceId, other])
    const third = (await send(handleSources, 'POST', { courseId, title: 'A third', publisher: 'P', address: 'https://example.org/third', note: 'A note in my own words about the third source.' })).json.id as string
    expect(typeof (await post({ action: 'prompt', job: kept })).json.prompt).toBe('string')
    expect((await post({ action: 'prompt', job: kept })).json.prompt as string).not.toContain('A third')
    // … but a source it was started with, taken away, ends it: its marks would point at nothing.
    // ML1: while lessons stand no source is removed through the tool, so a making's marks keep their sources …
    expect([(await send(handleSources, 'DELETE', { courseId, sourceId: third })).json, (await send(handleSources, 'DELETE', { courseId, sourceId: other })).json]).toEqual([{ error: PW.sourcesFrozen }, { error: PW.sourcesFrozen }])
    expect(typeof (await post({ action: 'prompt', job: kept })).json.prompt).toBe('string')
    // … and one that is gone all the same (taken out of the database by another hand) still ends the making, with nothing asked.
    db.tables.course_sources = table('course_sources').filter(u => !(u.course_id === courseId && u.source_id === other))
    const stale = kept
    expect([(await post({ action: 'step', job: stale })).json, (jobs().find(j => j.id === stale) as Row).state, state.aiCalls]).toEqual([{ error: W.lessonChanged }, 'cancelled', []])
    expect(((await state_()).json as { stale: boolean; making: unknown }).making).toBeNull()
  })

  it('while lessons stand the plan, another design and a cited source are refused with their own sentences; taking the lessons away lifts it', async () => {
    await approve()
    await write('l1'); await write('l2')
    expect((await send(handleCourses, 'GET', undefined, `?id=${courseId}`)).json.frozen).toBe(true)
    expect((await send(handleCourses, 'PATCH', { ...BODY, title: 'Another title', courseId })).json).toEqual({ error: PW.planFrozen })
    table('course_designs').push({ course_id: courseId, version: 2, state: 'draft', design: clone(SAVED), approved_at: null, created_at: '2026-12-26T11:00:00Z' })
    expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 2 })).json).toEqual({ error: PW.designFrozen })
    expect((await send(handleSources, 'DELETE', { courseId, sourceId })).json).toEqual({ error: PW.sourcesFrozen })
    expect((await send(handleCourses, 'DELETE', { courseId })).json).toEqual({ error: PW.holdsLessons })
    const going = await start('l3')
    expect([(await post({ action: 'remove', key: 'l1' })).json, (await post({ action: 'clear', written: 5 })).json]).toEqual([{ error: W.notLast }, { error: W.clearCount }])
    // A refused act discards nothing: the lesson that is being written goes on.
    expect((jobs().find(j => j.id === going) as Row).state).toBe('running')
    expect((await post({ action: 'cancel', job: going })).json).toEqual({ success: true })
    expect((await post({ action: 'remove', key: 'l2' })).json).toEqual({ written: 1 })
    expect((await post({ action: 'clear', written: 1 })).json).toEqual({ removed: 1 })
    expect([table('articles'), table('course_chapters'), table('course_lessons'), table('content_source_uses'), jobs().length > 0]).toEqual([[], [], [], [], true])
    expect((await send(handleCourses, 'PATCH', { ...BODY, courseId })).json).toEqual({ success: true })
    expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 2 })).json).toEqual({ success: true })
  })

  it('a making whose prompt is no longer the one it was started with (the platform changed) is ended by "step" and by "prompt", and nothing is asked', async () => {
    await approve()
    for (const action of ['step', 'prompt']) {
      const job = await start('l1')
      const row = jobs().find(j => j.id === job) as Row
      row.steps = [{ ...makingOf(row), brief: '0'.repeat(16) }]
      expect([(await post({ action, job })).json, row.state, state.aiCalls]).toEqual([{ error: W.lessonChanged }, 'cancelled', []])
    }
  })

  it('a request that was paid for is added to its record even when the making was cancelled while the AI answered', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    state.aiAnswers = ['{}']
    state.onAi = () => { row.state = 'cancelled' }
    await post({ action: 'step', job })
    expect([state.aiCalls.length, row.state, row.cost_micros]).toEqual([1, 'cancelled', costMicros(1000, 500)])
  })

  it('ML1: the request is COUNTED in the record before the AI is asked, so a call that dies while it answers still counts', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    let seen: [number, number, string] | null = null
    state.aiAnswers = ['{}']
    state.onAi = () => { seen = [makingOf(row).requests, makingOf(row).inputTokens, String(row.error_code).split('.')[0]] }
    await post({ action: 'step', job })
    // While the AI answered: the request already stood in the record, no tokens yet, the claim still held.
    expect(seen).toEqual([1, 0, 'busy'])
    // After it: ONE request, its tokens and its cost; never counted twice.
    expect([makingOf(row).requests, makingOf(row).inputTokens, makingOf(row).outputTokens, row.cost_micros]).toEqual([1, 1000, 500, costMicros(1000, 500)])
    // A call that fails while the AI answers: the record keeps the request (a call the platform ends at its time limit never comes back at all — the count above already stood).
    await post({ action: 'cancel', job })
    const other = await start('l1')
    const dying = jobs().find(j => j.id === other) as Row
    state.onAi = () => { throw new Error('the call was ended by the platform') }
    await post({ action: 'step', job: other })
    expect([state.aiCalls.length, makingOf(dying).requests]).toEqual([2, 1])
  })

  it('ML1: an EMPTY answer is paid for and its cost is recorded; a missing key makes no request and counts none', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    state.aiAnswers = ['']
    const empty = await post({ action: 'step', job })
    expect([empty.status, empty.json.error, makingOf(row).requests, makingOf(row).inputTokens, makingOf(row).outputTokens, row.cost_micros, makingOf(row).tries]).toEqual([502, W.aiFailed, 1, 1000, 500, costMicros(1000, 500), 0])
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    for (let i = 0; i < 4; i++) expect((await post({ action: 'step', job })).status).toBe(502)
    // Four presses with no key: no request was made and none is counted, so the course's ceiling is untouched.
    expect([state.aiCalls.length, makingOf(row).requests, row.cost_micros, String(row.error_code).split('.')[0]]).toEqual([1, 1, costMicros(1000, 500), 'turn'])
  })

  it('ML1: a paid request whose record is gone is said in the log with one fixed sentence', async () => {
    await approve()
    const job = await start('l1')
    state.aiAnswers = ['{}']
    state.onAi = () => { db.tables.production_jobs = table('production_jobs').filter(j => j.id !== job) }
    const lost = await post({ action: 'step', job })
    expect(lost.status).toBe(409)
    expect((console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls).toContainEqual(['course lessons: a paid request was not added to its record', 'no record'])
  })

  it('ML1: a take-away that the database refuses leaves the lesson that is being written alone; one that succeeds closes it', async () => {
    await approve()
    await write('l1')
    const job = await start('l2')
    const row = jobs().find(j => j.id === job) as Row
    db.rpcErrors.course_lesson_remove = 'CS003'
    const refused = await post({ action: 'remove', key: 'l1' })
    expect([refused.status, refused.json.error, row.state]).toEqual([409, W.notLast, 'running'])
    db.rpcErrors.course_lessons_clear = 'CS003'
    const kept = await post({ action: 'clear', written: 1 })
    expect([kept.status, kept.json.error, row.state]).toEqual([409, W.clearCount, 'running'])
    db.rpcErrors = {}
    expect([(await post({ action: 'remove', key: 'l1' })).json, row.state]).toEqual([{ written: 0 }, 'cancelled'])
  })

  it('ML1: a busy LESSON says the lessons\' own sentence, not the design\'s', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    row.error_code = `busy.0.${Math.floor(Date.now() / 1000)}`
    const busy = await post({ action: 'step', job })
    expect([busy.status, busy.json.error, busy.json.error === PW.stepBusy, state.aiCalls.length]).toEqual([409, W.stepBusy, false, 0])
    const paste = await post({ action: 'answer', job, text: '{}' })
    expect([paste.status, paste.json.error]).toEqual([409, W.stepBusy])
  })

  it('ML1: requests that were never answered cannot close the platform\'s AI for the whole course; answered ones still do', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    state.aiFails = true
    for (let i = 0; i < 5; i++) expect((await post({ action: 'step', job })).status).toBe(502)
    expect([makingOf(row).requests, makingOf(row).failed]).toEqual([5, 5])
    // The rule: each making forgives its own unanswered requests, up to three; the rest count.
    expect([spentCause({ ...makingOf(row) }, 0, TOTAL), countedRequests(makingOf(row)), countedRequests({ ...makingOf(row), failed: undefined }), countedRequests({ ...makingOf(row), requests: 2, failed: 2 })]).toEqual([null, 2, 5, 0])
    // An old making of the course that used the whole ceiling with UNANSWERED requests in three makings' worth of forgiveness does not stop this lesson …
    const most = TOTAL * LESSON_MAKING_LIMITS.requestsEachLesson
    db.tables.production_jobs.push({ id: 'out', kind: 'course-lesson', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [{ ...newLessonMaking('l1', 1, 'x', null, []), requests: 3, failed: 3 }], error_code: 'cancelled', created_at: '2026-12-25T00:00:00Z' })
    state.aiFails = false; state.aiAnswers = ['{}']
    const asked = await post({ action: 'step', job })
    expect([asked.status, asked.json.retry, state.aiCalls.length]).toEqual([200, true, 6])
    // … and one that used it with ANSWERED requests does, as before.
    db.tables.production_jobs.push({ id: 'old', kind: 'course-lesson', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [{ ...newLessonMaking('l1', 1, 'x', null, []), requests: most }], error_code: 'cancelled', created_at: '2026-12-25T00:00:00Z' })
    const stopped = await post({ action: 'step', job })
    expect([stopped.status, stopped.json.error, state.aiCalls.length]).toEqual([422, W.waitsCourse(most), 6])
    // The state says so too: why the lesson waits, and that the course has no request left.
    const now = (await state_()).json
    expect([(now.making as Row).waits, (now.making as Row).why, now.spent, now.limit]).toEqual([true, W.waitsCourse(most), true, most])
  })

  it('ML1: the state says WHY a lesson waits after three refused answers, with the last problems', async () => {
    await approve()
    const job = await start('l1')
    state.aiAnswers = ['{}', '{}', '{}']
    for (let i = 0; i < 3; i++) await post({ action: 'step', job })
    const now = (await state_()).json
    expect([(now.making as Row).waits, (now.making as Row).why, ((now.making as Row).problems as string[]).length > 0, now.spent]).toEqual([true, W.waitsTries, true, false])
    await post({ action: 'cancel', job })
    const fresh = await start('l1')
    expect([fresh !== job, ((await state_()).json.making as Row).why]).toEqual([true, null])
  })

  it('ML1: while lessons stand NO source is removed and NO new design is started, with nothing spent; a source can still be added; taking the lessons away lifts both', async () => {
    await approve()
    const other = (await send(handleSources, 'POST', { courseId, title: 'A second guide, cited by no lesson', publisher: 'An example publisher', address: 'https://example.org/second', note: PASSAGE })).json.id as string
    await write('l1')
    // An UNCITED source: its removal would move the marks [s1], [s2] of the written lesson to other sources.
    const gone = await send(handleSources, 'DELETE', { courseId, sourceId: other })
    expect([gone.status, gone.json.error, table('course_sources').filter(x => x.course_id === courseId).length]).toEqual([409, PW.sourcesFrozen, 2])
    expect((await send(handleSources, 'DELETE', { courseId, sourceId })).json.error).toBe(PW.sourcesFrozen)
    // A new design could never be approved while the lessons stand: it is not started, and the AI is not asked.
    const before = state.aiCalls.length
    const design = await send(handleDesign, 'POST', { courseId, action: 'start' })
    expect([design.status, design.json.error, state.aiCalls.length - before, table('production_jobs').filter(j => j.kind === 'course-design').length]).toEqual([409, PW.newDesignFrozen, 0, 0])
    // Adding stays possible.
    expect((await send(handleSources, 'POST', { courseId, title: 'A third guide', publisher: 'An example publisher', address: 'https://example.org/third', note: PASSAGE })).status).toBe(201)
    // Lifted when the lessons are taken away.
    expect((await post({ action: 'clear', written: 1 })).json).toEqual({ removed: 1 })
    expect((await send(handleSources, 'DELETE', { courseId, sourceId: other })).json).toEqual({ success: true })
    expect((await send(handleDesign, 'POST', { courseId, action: 'start' })).json.error).not.toBe(PW.newDesignFrozen)
  })

  it('a lesson that passes but cannot be saved says so, keeps what it cost and gives the claim back', async () => {
    await approve()
    const job = await start('l1')
    const prompt = (await post({ action: 'prompt', job })).json.prompt as string
    state.aiAnswers = [goodAnswer(prompt, 'l1')]
    db.rpcErrors.course_lesson_save = 'CS003'
    const r = await post({ action: 'step', job })
    expect([r.status, r.json, jobs()[0].state, jobs()[0].cost_micros, jobs()[0].error_code, table('articles')]).toEqual([409, { error: W.saveRefused }, 'running', costMicros(1000, 500), 'turn.1', []])
  })

  it('refuses a body it does not know, field by field', async () => {
    await approve()
    const job = await start('l1')
    for (const body of [{ action: 'step', job, extra: 1 }, { action: 'start', key: 'l1', again: 'yes' }, { action: 'nothing', job }, { action: 'clear' }, { action: 'answer', job }, { action: 'step', job: 'not-an-id' }]) {
      expect((await post(body)).status).toBe(400)
    }
    expect((await send(handleLessons, 'GET', undefined, '?course=nope')).status).toBe(400)
  })

  it('the lesson item of a checked answer holds the rendered text, the blocks and where it came from', () => {
    const o = lessonOutput()
    const made = lessonBriefOf(CHOICES, [], DESIGN, 'l1', [], [], null)
    const compiled = made.ok ? compilePrompt(made.brief) : null
    if (!compiled || !isCompiled(compiled)) throw new Error('not compiled')
    const item = lessonItemOf(o, compiled, 'outside-ai', 93.4)
    expect([item.title, item.blueprint, item.prompt_id, item.model, item.quality_score, item.valid_as_at, (item.content_blocks as { sections: unknown[] }).sections.length, (item.read_time as number) >= 4]).toEqual([o.title, 'course-lesson', compiled.promptId, 'outside-ai', 93, null, 7, true])
    expect(item.content as string).not.toContain('<script')
  })
})

describe('ML1: the tax date and a refused paste', () => {
  it('a tax lesson states the NEWEST "read on" date of its sources, and nothing when there is none', () => {
    expect(taxDateOf([{ readOn: '2026-04-06' }, { readOn: '2026-11-30' }, { readOn: '2025-12-31' }])).toBe('2026-11-30')
    expect(taxDateOf([{ readOn: '2026-04-06' }])).toBe('2026-04-06')
    expect([taxDateOf([]), taxDateOf([{ readOn: '' }, { readOn: 'last spring' }])]).toEqual([null, null])
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    // Never the day of the press; no date to take → no lesson is made, and the start says why.
    expect(route).not.toMatch(/needsDate\([^\n]*new Date\(\)/)
    expect(route).toContain('const date = fixed ? fixed.date : needsDate(choices, subjects) ? taxDateOf(now) : null\n  if (!fixed && date === null && needsDate(choices, subjects)) return null\n')
    expect(route).toContain('if (!made) throw new Refusal(409, (await undated(c)) ? W.noDatedSource : W.designUnread)')
    expect(route).toContain('undated: nextKey !== null && next === null && (await undated(c)),')
    expect(W.noDatedSource).toContain('Nothing was started and nothing was spent.')
  })

  it('the problems of a PASTED answer are shown for an outside AI and never told to the platform\'s AI as its own', () => {
    const m = newLessonMaking('l2', 3, 'sha', null, ['a'])
    const pasted = refusedPaste(m, ['the paste was short'])
    expect(pasted.pasted).toBe(true)
    expect(lessonPromptOf(pasted, 'PROMPT')).toContain('- the paste was short')
    expect(lessonPromptOf(pasted, 'PROMPT', true)).toBe('PROMPT')
    // The platform's own refused answer, and a cut-off one, are told to both.
    const own = rejected(pasted, ['its own fault'])
    expect([own.pasted, lessonPromptOf(own, 'PROMPT', true).includes('- its own fault'), lessonPromptOf(own, 'PROMPT').includes('- its own fault')]).toEqual([undefined, true, true])
    expect([cutOff(pasted).pasted, lessonPromptOf(cutOff(pasted), 'PROMPT', true).includes(CUT_OFF_PROBLEM)]).toEqual([undefined, true])
    // The record reads back with the mark, and refuses a mark that is not a yes or no.
    expect(readLessonMaking([pasted])).toEqual(pasted)
    expect(readLessonMaking([{ ...pasted, pasted: 'yes' }])).toBe(null)
    expect(readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')).toContain('const prompt = lessonPromptOf(m, made.compiled.text, true)\n')
  })
})
