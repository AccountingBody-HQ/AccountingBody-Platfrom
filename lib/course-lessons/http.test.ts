import { CUT_BEFORE_A_WORD, CUT_BEFORE_A_WORD_PROBLEM, because } from '@/lib/ai-why'
import { CLAIM_SECONDS } from '@/lib/course-planner/http'
import { AI_TIMEOUT_MS } from '@/lib/content-studio/config'
import { existsSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
// The lessons tool (the lessons release, B3): the brief of a lesson, its making and the handler, on the planner's
// in-memory database, which plays the functions of migrations/0063 and 0064 and refuses what they refuse.
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type CompiledPrompt, type LessonOutput } from '@/lib/content-engine'
import { designOutput, lessonOutput, PASSAGE } from '@/lib/content-engine/fixtures/course'
import { plannerClient, plannerDb, type PlannerDb, type Row } from '@/lib/course-planner/fixtures/fake-db'
import { designBriefOf, parsePlanChoices, type PlanChoices } from '@/lib/course-planner/plan'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { earlierSummaryOf, lessonBriefOf, lessonItemOf, needsDate, readDesign, type ApprovedDesign } from './brief'
import { CUT_OFF_PROBLEM, LESSON_MAKING_LIMITS, requestsCounted, cutOff, lessonPromptOf, newLessonMaking, readLessonMaking, refusedPaste, rejected, spentCause, type LessonMaking } from './making'
import { isDay, londonDay, notAfter, taxDateOf } from './brief'
import { LESSONS_WORDING as W } from './wording'

const state = vi.hoisted(() => ({ signedIn: true, db: null as unknown, aiCalls: [] as { messages: { content: string }[]; max_tokens: number }[], aiAnswers: [] as string[], aiFails: false, reports: [] as unknown[][], stops: [] as string[], onAi: null as null | (() => void) }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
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

  it('a tax course\'s lesson carries the date its figures are stated as at; another course\'s carries none', () => {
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
    expect([item.status, item.slug, item.content_id, item.ai_searchable, item.model, item.title, typeof item.content, (item.content as string).indexOf('<h2>Introduction</h2>') >= 0]).toEqual(['lesson-draft', 'lesson-working-capital-for-a-small-trader-l1', null, false, 'outside-ai', DESIGN.lessons[0].title, 'string', true])
    expect([table('course_chapters').length, table('course_lessons').length, table('course_lesson_articles').length]).toEqual([2, TOTAL, 1])
    expect(table('content_source_uses')).toEqual([{ source_id: sourceId, article_id: item.id, used_for: 's1' }])
    expect([jobs()[0].state, jobs()[0].error_code, jobs()[0].cost_micros, makingOf(jobs()[0]).outside]).toEqual(['done', null, 0, 1])
    const s = (await state_()).json as { lessons: { state: string; words: number }[]; written: number }
    expect([s.written, s.lessons[0].state, s.lessons[0].words > 600, s.lessons[1].state]).toEqual([1, 'written', true, 'next'])
    const read = await send(handleLessons, 'GET', undefined, `?course=${courseId}&key=l1`)
    expect([(read.json.sections as { title: string }[]).map(x => x.title).slice(0, 3), (await send(handleLessons, 'GET', undefined, `?course=${courseId}&key=l2`)).json]).toEqual([['Introduction', 'Key concepts', 'Worked example'], { error: W.lessonNotFound }])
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
    expect([saved.status, saved.json.state, table('articles')[0].model, jobs()[0].cost_micros, makingOf(jobs()[0]).requests]).toEqual([201, 'saved', 'claude-sonnet-5-6', costMicros(1000, 500), 1])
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
    expect([failed.status, failed.json.error, makingOf(jobs().find(j => j.id === other) as Row).requests]).toEqual([502, because(W.aiFailed, 'error'), 1])
  })

  // FINDINGS NZZZZZZZP (E), D1149: no paid request without a press.
  it('an answer cut off before its first word is not asked again by itself; a second one waits', async () => {
    await approve()
    const job = await start('l1')
    state.aiAnswers = ['', '']; state.stops = ['max_tokens', 'max_tokens']
    const r = await post({ action: 'step', job })
    expect([r.status, r.json, makingOf(jobs()[0]).cut, state.aiCalls.length]).toEqual([502, { state: 'running', key: 'l1', error: CUT_BEFORE_A_WORD }, 1, 1])
    expect(makingOf(jobs()[0]).problems).toEqual([CUT_BEFORE_A_WORD_PROBLEM])
    expect((await post({ action: 'step', job })).json.error).toBe(W.waitsCut)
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

  it('a part-made lesson that can no longer be continued shows what its record COST, not its tokens at today\'s prices', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    row.cost_micros = 340000
    row.steps = [{ ...makingOf(row), brief: 'another', inputTokens: 1000, outputTokens: 500 }]
    const s = (await state_()).json as { stale: boolean; staleCost: string }
    expect([s.stale, s.staleCost]).toEqual([true, '$0.34'])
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
    expect([empty.status, empty.json.error, makingOf(row).requests, makingOf(row).inputTokens, makingOf(row).outputTokens, row.cost_micros, makingOf(row).tries]).toEqual([502, because(W.aiFailed, 'empty'), 1, 1000, 500, costMicros(1000, 500), 0])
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
    // The rule (M64): of ALL the makings of this design's lessons, up to three unanswered requests are forgiven — once, not for each making.
    expect([spentCause({ ...makingOf(row) }, 0, TOTAL), requestsCounted([makingOf(row)]), requestsCounted([{ ...makingOf(row), failed: undefined }]), requestsCounted([{ ...makingOf(row), requests: 2, failed: 2 }])]).toEqual([null, 2, 5, 0])
    expect(requestsCounted([makingOf(row), { ...makingOf(row), requests: 3, failed: 3 }, { ...makingOf(row), requests: 3, failed: 3 }])).toBe(8)
    // An old, cancelled making with three unanswered requests of its own adds all three (the forgiveness is used up): this lesson is still asked, well under the ceiling …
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
    db.rpcErrors.course_lesson_store = 'CS003'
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
    expect(taxDateOf([{ readOn: '2026-04-06' }, { readOn: '2026-11-30' }, { readOn: '2025-12-31' }], '2026-12-26')).toBe('2026-11-30')
    expect(taxDateOf([{ readOn: '2026-04-06' }], '2026-12-26')).toBe('2026-04-06')
    expect([taxDateOf([], '2026-12-26'), taxDateOf([{ readOn: '' }, { readOn: 'last spring' }], '2026-12-26')]).toEqual([null, null])
    // M64: a day after today, and a date that is no day of the calendar, are not taken; today itself is.
    expect([taxDateOf([{ readOn: '2026-12-27' }, { readOn: '2026-11-30' }], '2026-12-26'), taxDateOf([{ readOn: '2026-13-45' }, { readOn: '2026-02-30' }], '2026-12-26'), taxDateOf([{ readOn: '2026-12-26' }], '2026-12-26')]).toEqual(['2026-11-30', null, '2026-12-26'])
    expect([isDay('2024-02-29'), isDay('2026-02-29'), isDay('2026-1-05'), londonDay(new Date('2026-06-30T23:30:00Z')), londonDay(new Date('2026-12-26T23:30:00Z'))]).toEqual([true, false, false, '2026-07-01', '2026-12-26'])
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    // Never the day of the press; no date to take → no lesson is made, and the start says why.
    expect(route).not.toMatch(/needsDate\([^\n]*new Date\(\)/)
    expect(route).toContain('const date = fixed ? fixed.date : needsDate(choices, subjects) ? taxDateOf(now, londonDay()) : null\n  if (!fixed && date === null && needsDate(choices, subjects)) return null\n')
    expect(route).toContain('if (!made) throw new Refusal(409, (await undated(c)) ? W.noDatedSource : W.designUnread)')
    expect(route).toContain('undated: works && nextKey !== null && next === null && (await undated(c)),')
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

describe('M64: the cost of a making is a sum kept by the database, and one lesson of a course is written at a time', () => {
  it('a cost that was added to the record by another call is NEVER overwritten by a later keep or by the save', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    // A refused answer: one request paid.
    state.aiAnswers = ['{}']
    await post({ action: 'step', job })
    expect(row.cost_micros).toBe(costMicros(1000, 500))
    // Something else adds to the record (a call that lost its claim adds its cost this way): 777 more.
    row.cost_micros = Number(row.cost_micros) + 777
    // The next refused answer, then a good one that is saved: each ADDS its own cost; the 777 stands to the end.
    state.aiAnswers = ['{}']
    await post({ action: 'step', job })
    expect(row.cost_micros).toBe(2 * costMicros(1000, 500) + 777)
    const prompt = (await post({ action: 'prompt', job })).json.prompt as string
    const saved = await post({ action: 'answer', job, text: goodAnswer(prompt, 'l1') })
    expect([saved.status, row.state, row.cost_micros]).toEqual([201, 'done', 2 * costMicros(1000, 500) + 777])
  })

  it('the cost is added the moment the answer is back: a keep that then fails still leaves it in the record', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    state.aiAnswers = ['{}']
    // The record is taken over while the AI answers: the keep is refused, the cost stands, once.
    state.onAi = () => { row.error_code = 'busy.9.1' }
    const r = await post({ action: 'step', job })
    expect([r.status, r.json.error, row.cost_micros, db.rpcs.filter(x => x.fn === 'job_cost_add').length]).toEqual([409, W.makingLost, costMicros(1000, 500), 1])
  })

  it('the lesson is stored by course_lesson_store with nothing more to add, never by course_lesson_save', async () => {
    await approve()
    const saved = await write('l1')
    expect(saved.status).toBe(201)
    expect([db.rpcs.some(x => x.fn === 'course_lesson_store'), db.rpcs.some(x => x.fn === 'course_lesson_save')]).toEqual([true, false])
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    // B3b: the EIGHT-parameter function of migration 0065 — no cost is passed at all.
    expect(route).toContain("p_steps: [{ ...m, tries: 0, problems: [] }] }, 'save a lesson', W.saveRefused)")
    expect(route).not.toMatch(/p_paid|p_cost/)
    expect(Object.keys((db.rpcs.find(x => x.fn === 'course_lesson_store') as { args: Row }).args).sort()).toEqual(['p_cited', 'p_claim', 'p_course', 'p_item', 'p_job', 'p_key', 'p_steps', 'p_version'])
    // No write of a making's record names its cost: the database keeps the sum.
    for (const file of ['lib/course-lessons/http.ts', 'lib/course-planner/http.ts']) {
      const text = readFileSync(join(process.cwd(), file), 'utf8')
      expect([file, /update\(\{[^}]*cost_micros/.test(text), /const change: Row = \{[^}]*cost_micros/.test(text)]).toEqual([file, false, false])
    }
  })

  it('a second running making for the same course is refused by the database, and the press is told a lesson is already being written', async () => {
    await approve()
    await start('l1')
    // The database's rule (the partial unique index of 0064), played by the stand-in: a second running record for the course is 23505.
    const second = await plannerClient(db).from('production_jobs').insert({ kind: 'course-lesson', state: 'running', subject_kind: 'course', subject_id: courseId, steps: [], error_code: 'turn.0' }).select('id').single()
    expect([second.data, second.error?.code]).toEqual([null, '23505'])
    // Another course, and a closed record of this one, are not touched by it.
    const other = await plannerClient(db).from('production_jobs').insert({ kind: 'course-lesson', state: 'running', subject_kind: 'course', subject_id: 'another-course', steps: [], error_code: 'turn.0' }).select('id').single()
    const closed = await plannerClient(db).from('production_jobs').insert({ kind: 'course-lesson', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [], error_code: 'cancelled' }).select('id').single()
    expect([other.error, closed.error]).toEqual([null, null])
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    // Two presses in the same moment: the one the database refuses is told what the first would be told.
    expect(route).toContain("if (inserted.error && errorCode(inserted.error) === '23505') {")
    expect(route).toContain("throw new Refusal(409, W.makingExists, other ? { job: other.id, key: other.making.key } : undefined)")
  })

  it('migration 0064 is the file that was proven: its fingerprint, its guards, and no write of a row', () => {
    const sql = readFileSync(join(process.cwd(), 'migrations/0064_course_money.sql'), 'utf8')
    expect(createHash('sha256').update(sql).digest('hex')).toBe('5e26bd20494d73ec66035e67a633ed52d8524d7c13b0088816c75f5e49abc33d')
    expect(sql).toContain("CREATE UNIQUE INDEX production_jobs_one_course_making ON public.production_jobs (subject_id, kind) WHERE kind IN ('course-lesson', 'course-design') AND subject_kind = 'course' AND state = 'running';")
    expect(sql).toContain("PERFORM pg_advisory_xact_lock(hashtext('public.course_lessons.slug'));")
    expect((sql.match(/cost_micros = cost_micros \+ p_(paid|cost)/g) ?? []).length).toBe(2)
    expect((sql.match(/c64_stop:/g) ?? []).length).toBeGreaterThanOrEqual(8)
    // Part B itself changes no row: its own statements hold no INSERT, UPDATE or DELETE outside the function bodies.
    const outside = sql.replace(/\$fn\$[\s\S]*?\$fn\$;/g, '').replace(/^--.*$/gm, '')
    expect(/\b(INSERT INTO|UPDATE|DELETE FROM)\b/.test(outside)).toBe(false)
    expect(readFileSync(join(process.cwd(), 'migrations/README.md'), 'utf8')).toContain('| `0064_course_money.sql` |')
  })
})

describe('M64 part 3: the forgiveness is the course\'s, sentences say what happened, and the page knows the tax date', () => {
  it('cancelling and starting again cannot ask without end: unanswered requests are forgiven three times for the design\'s lessons, over all makings', async () => {
    await approve()
    const most = TOTAL * LESSON_MAKING_LIMITS.requestsEachLesson
    // Many cancelled makings, each with three requests that were never answered (an outage, cancel, start again …).
    const each = 3; const many = Math.ceil(most / each) + 1
    for (let i = 0; i < many; i++) (db.tables.production_jobs ??= []).push({ id: `gone-${i}`, kind: 'course-lesson', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [{ ...newLessonMaking('l1', 1, 'x', null, []), requests: each, failed: each }], error_code: 'cancelled', created_at: '2026-12-25T00:00:00Z' })
    const job = await start('l1')
    const stopped = await post({ action: 'step', job })
    expect([stopped.status, stopped.json.error, state.aiCalls.length]).toEqual([422, W.waitsCourse(most), 0])
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    expect(route).toContain('const makingsOf = (jobs: readonly Row[], version: number): LessonMaking[] => jobs.map(j => readLessonMaking(j.steps)).filter((m): m is LessonMaking => m !== null && m.version === version)')
    // B3b: the count is the database's own (course_requests, migration 0065), in ONE call; the makings are no longer read in pages.
    expect(route).toContain('  return requestsCounted([countedFor(await courseRequests(courseId, W.somethingWrong), JOB_KIND, version)])\n')
    expect(route).toContain(".order('created_at', { ascending: false }).order('id', { ascending: true }).limit(JOBS_SHOWN), 'makings')")
    expect(route).not.toMatch(/\.range\(/)
    db.rpcs = []
    await state_()
    expect(db.rpcs.filter(x => x.fn === 'course_requests')).toEqual([{ fn: 'course_requests', args: { p_course: courseId } }])
  })

  it('a start at the ceiling is still taken (a pasted answer needs a making), and its reply says the platform\'s AI has no request left', async () => {
    await approve()
    const first = await post({ action: 'start', key: 'l1' })
    expect([first.status, first.json.spent]).toEqual([201, false])
    await post({ action: 'cancel', job: first.json.job })
    const most = TOTAL * LESSON_MAKING_LIMITS.requestsEachLesson
    db.tables.production_jobs.push({ id: 'old', kind: 'course-lesson', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [{ ...newLessonMaking('l1', 1, 'x', null, []), requests: most }], error_code: 'cancelled', created_at: '2026-12-25T00:00:00Z' })
    const second = await post({ action: 'start', key: 'l1' })
    expect([second.status, second.json.spent]).toEqual([201, true])
    // The outside road stays open: the prompt is shown for the making.
    expect((await post({ action: 'prompt', job: second.json.job })).status).toBe(200)
  })

  it('with no key the press is told so — nothing asked, nothing spent, and that trying again will not help', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    const r = await post({ action: 'step', job })
    expect([r.status, r.json.error, makingOf(row).requests, row.cost_micros ?? 0, state.aiCalls.length]).toEqual([502, W.aiNoKey, 0, 0, 0])
    expect(W.aiNoKey).toContain('Nothing was asked and nothing was spent')
    expect(W.aiNoKey).not.toMatch(/try this lesson again/)
  })

  it('a record that was closed or taken over BEFORE the AI was asked is said as that, never as a paid answer that was lost', () => {
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    const planner = readFileSync(join(process.cwd(), 'lib/course-planner/http.ts'), 'utf8')
    expect(planner).toContain('  if (!held) throw new Refusal(409, W.makingGone)')
    // B3b: the lessons tool keeps its records through the ONE shared store, with its own sentences.
    expect(readFileSync(join(process.cwd(), 'lib/course-making.ts'), 'utf8')).toContain('      if (!held) throw new Refusal(409, words.gone)')
    expect(route).toContain("const store = makingStore('course lessons', { lost: W.makingLost, pasteLost: W.pasteLost, gone: W.makingGone, busy: W.stepBusy, over: W.makingOver })")
    expect((route.match(/\.from\('production_jobs'\)\.update/g) ?? []).length).toBe(0)
    for (const text of [route, planner]) expect((text.match(/W\.makingGone/g) ?? []).length).toBe(1)
    expect(W.makingGone).toContain('Nothing was asked and nothing was spent')
    // The sentence for an answer that came back to a closed record promises a cost only IF the AI answered.
    expect(W.makingLost).toContain('If the platform’s AI answered, what that answer cost is in the course’s costs')
    expect(W.makingLost).not.toMatch(/has been paid for/)
  })

  it('the state of a tax course carries the date the next lesson will state; any other course carries none', async () => {
    await approve()
    expect((await state_()).json.date).toBe(null)
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    expect(route).toContain('        date: running && current ? running.making.date : next?.date ?? null,\n')
    expect((route.match(/taxDateOf\([a-zA-Z.()]+, londonDay\(\)\)/g) ?? []).length).toBe(2)
  })

  it('the AI client gives up before the route\'s time is over, and the route\'s time is over before a claim on a making can be taken by another press', () => {
    const api = join(process.cwd(), 'app/api')
    const routes = readdirSync(api, { withFileTypes: true }).filter(d => d.isDirectory()).flatMap(d => ['lessons', 'design', 'research'].map(n => join(api, d.name, 'course-planner', n, 'route.ts'))).filter(f => existsSync(f))
    expect(routes.length).toBe(3)
    for (const f of routes) {
      const seconds = Number(/^export const maxDuration = ([0-9]+)$/m.exec(readFileSync(f, 'utf8'))?.[1])
      expect(AI_TIMEOUT_MS / 1000).toBeLessThan(seconds)
      expect(seconds).toBeLessThan(CLAIM_SECONDS)
    }
  })
})

describe('MM1 part 1: a cost that could not be added is seen, the count is the database\'s, and each refusal says what happened', () => {
  // FINDINGS NZZZZZZZG (2): the lessons screen is told of a record that could not be read, in the ONE call that counts.
  it('a record of a making that cannot be read is said in the state, from the one count', async () => {
    await approve()
    expect((await state_()).json.unread).toBe(0)
    table('production_jobs').push({ id: 'odd', kind: 'course-lesson', state: 'failed', subject_kind: 'course', subject_id: courseId, steps: [], error_code: 'stopped', created_at: '2026-12-01T00:00:00Z' })
    db.rpcs = []
    expect((await state_()).json.unread).toBe(1)
    expect(db.rpcs.filter(x => x.fn === 'course_requests').length).toBe(1)
  })

  it('a cost that could not be added is REPORTED, kept in the making and said in the state — never only a log line', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    state.reports = []
    const calm = (await state_()).json
    expect([calm.costMissing, calm.used, calm.limit]).toEqual([false, 0, TOTAL * LESSON_MAKING_LIMITS.requestsEachLesson])
    db.rpcErrors.job_cost_add = 'XX000'
    state.aiAnswers = ['{}']
    const r = await post({ action: 'step', job })
    db.rpcErrors = {}
    expect([r.status, r.json.retry, row.cost_micros ?? 0, makingOf(row).requests, makingOf(row).unpaid]).toEqual([200, true, 0, 1, 1])
    expect(state.reports).toEqual([['course lessons cost not added', expect.any(Error), { area: 'admin', code: 'add-failed' }]])
    const after = (await state_()).json
    expect([after.costMissing, after.used]).toEqual([true, 1])
    // The next answer's cost IS added: the making still says one was missed.
    state.aiAnswers = ['{}']
    await post({ action: 'step', job })
    expect([row.cost_micros, makingOf(row).unpaid, state.reports.length]).toEqual([costMicros(1000, 500), 1, 1])
    expect(W.costMissing).toBe('What at least one AI request for these lessons cost could not be added to the course’s costs, so the cost shown for this course is too low. It was reported; the figures needed to work it out are kept in its record.')
    expect(readLessonMaking([{ ...makingOf(row), unpaid: -1 }])).toBe(null)
  })

  it('a record that is gone when the cost is added is reported with its own word', async () => {
    await approve()
    const job = await start('l1')
    state.reports = []
    state.aiAnswers = ['{}']
    // The record is deleted while the AI answers (the course was deleted meanwhile).
    state.onAi = () => { db.tables.production_jobs = db.tables.production_jobs.filter(j => j.id !== job) }
    await post({ action: 'step', job })
    state.onAi = null
    expect(state.reports).toEqual([['course lessons cost not added', expect.any(Error), { area: 'admin', code: 'no-record' }]])
  })

  it('the requests of a course are counted over EVERY making, however many there are', async () => {
    await approve()
    const most = TOTAL * LESSON_MAKING_LIMITS.requestsEachLesson
    // 1,200 cancelled makings, the OLDEST of them holding the whole ceiling: a count over the newest 500 rows would miss it.
    for (let i = 0; i < 1200; i++) (db.tables.production_jobs ??= []).push({ id: `old-${i}`, kind: 'course-lesson', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [{ ...newLessonMaking('l1', 1, 'x', null, []), requests: i === 0 ? most : 0 }], error_code: 'cancelled', created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() })
    const s = (await state_()).json
    expect([s.spent, s.used]).toEqual([true, most])
    const job = await start('l1')
    const stopped = await post({ action: 'step', job })
    expect([stopped.status, stopped.json.error, state.aiCalls.length]).toEqual([422, W.waitsCourse(most), 0])
  })

  it('a start the database refuses names the making that runs, as the first press\'s refusal does', async () => {
    await approve()
    const first = await start('l1')
    // The other press's making appears between this press's reading and its insert: the index refuses the insert.
    const hidden = jobs().find(j => j.id === first) as Row
    hidden.state = 'paused-for-the-test'
    db.onWrite = (mode, table) => { if (mode === 'insert' && table === 'production_jobs') hidden.state = 'running' }
    const second = await post({ action: 'start', key: 'l1' })
    db.onWrite = undefined
    expect([second.status, second.json.error, second.json.job, second.json.key]).toEqual([409, W.makingExists, first, 'l1'])
    expect(jobs().filter(j => j.state === 'running').length).toBe(1)
  })

  it('a record closed between the reading and the claim is said as OVER, not as busy; a claim another press holds is still busy', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    const jobsUpdate = (then: () => void) => { db.onWrite = (mode, table) => { if (mode === 'update' && table === 'production_jobs') { db.onWrite = undefined; then() } } }
    // Closed just before the claim's write.
    jobsUpdate(() => { row.state = 'cancelled'; row.error_code = 'cancelled' })
    const over = await post({ action: 'step', job })
    expect([over.status, over.json.error, state.aiCalls.length]).toEqual([409, W.makingOver, 0])
    // Taken by another press just before the claim's write: busy.
    row.state = 'running'; row.error_code = 'turn.0'
    jobsUpdate(() => { row.error_code = `busy.0.${Math.floor(Date.now() / 1000)}` })
    const busy = await post({ action: 'step', job })
    expect([busy.status, busy.json.error, state.aiCalls.length]).toEqual([409, W.stepBusy, 0])
  })

  it('a PASTED answer that comes back to a closed record is told so in its own words: nothing was asked of the platform\'s AI', async () => {
    await approve()
    const job = await start('l1')
    const row = jobs().find(j => j.id === job) as Row
    let n = 0
    // The claim's write goes through; the record is closed before the keep.
    db.onWrite = (mode, table) => { if (mode === 'update' && table === 'production_jobs') { n += 1; if (n === 2) { db.onWrite = undefined; row.state = 'cancelled'; row.error_code = 'cancelled' } } }
    const r = await post({ action: 'answer', job, text: '{}' })
    db.onWrite = undefined
    expect([r.status, r.json.error, state.aiCalls.length, row.cost_micros ?? 0]).toEqual([409, W.pasteLost, 0, 0])
    expect(W.pasteLost).toBe('This pasted answer was not kept: while it was being checked, the lesson was cancelled, replaced or taken on by another press. The platform’s AI was not asked and nothing was spent. Reload the page to see where the lesson stands.')
  })
})

describe('MM1 part 3: a source dated after today is no source of a lesson', () => {
  it('such a source is left out before the marks are given, so it is neither dated by nor handed to the model', () => {
    const src = (readOn: string, title: string) => ({ readOn, title })
    expect(notAfter([src('2026-04-06', 'a'), src('2031-01-01', 'b'), src('2026-12-27', 'c'), src('not a date', 'd')], '2026-12-27').map(s => s.title)).toEqual(['a', 'c', 'd'])
    const route = readFileSync(join(process.cwd(), 'lib/course-lessons/http.ts'), 'utf8')
    expect(route).toContain("const marked = (sources: readonly SourceView[]): SourceView[] => notAfter(sources, londonDay()).filter(s => typeof s.note === 'string' && s.note.trim() !== '').slice(0, PLAN_LIMITS.sources)")
  })
  it('the sentences for a tax course with no date say the true case, and the date line says whose date it is', () => {
    expect(W.noDatedSource).toContain('The course has no source with a note whose “read on” date is today or earlier to take that date from.')
    expect(W.noDatedSourceNote).toContain('The course has no source with a note whose “read on” date is today or earlier to take that date from, so no lesson can be written yet.')
    expect(W.taxDate('30 November 2026', false)).toBe('Tax course: the next lesson will say that its rates and rules are as at 30 November 2026 — the newest “read on” date of the course’s sources (stage 2).')
    expect(W.taxDate('30 November 2026', true)).toBe('Tax course: the lesson being written says that its rates and rules are as at 30 November 2026 — the date fixed when it was started.')
  })
})

describe('CS4: lessons of a plan that can no longer be used', () => {
  it('can still be read and taken away; none is written', async () => {
    await approve(); await write('l1'); await start('l2')
    for (const plan of table('course_plans')) (plan.brief as Row).level = 'a-level-that-was-removed'
    const s = await state_()
    expect([s.status, s.json.written, s.json.making, s.json.undated, s.json.stale]).toEqual([200, 1, null, false, true])
    expect((await send(handleLessons, 'GET', undefined, `?course=${courseId}&key=l1`)).status).toBe(200)
    expect((await post({ action: 'start', key: 'l2' })).json.error).toBe(PW.planBroken)
    expect((await post({ action: 'clear', written: 1 })).json).toEqual({ removed: 1 })
  })
})

describe('CS6: lessons can always be taken away', () => {
  const unreadable = () => { for (const d of table('course_designs')) d.design = { of: 'an earlier form' } }
  it('also when the approved design can no longer be read: the refused read says how many stand, and the clear needs no design', async () => {
    await approve(); await write('l1'); await write('l2'); const going = await start('l3'); unreadable()
    expect([(await state_()).status, (await state_()).json]).toEqual([409, { error: W.designUnreadHeld, stands: true, held: 2 }])
    expect((await post({ action: 'clear', written: 1 })).json).toEqual({ error: W.clearCount }); expect(table('articles')).toHaveLength(2)
    expect((await post({ action: 'clear', written: 2 })).json).toEqual({ removed: 2 })
    expect([table('articles'), table('course_chapters'), table('course_lessons'), (jobs().find(j => j.id === going) as Row).state]).toEqual([[], [], [], 'cancelled'])
    // Nothing stands any more: the sentence names the next step, and there is nothing to clear.
    expect((await state_()).json).toEqual({ error: W.designUnread }); expect((await post({ action: 'clear', written: 0 })).json).toEqual({ error: W.clearCount })
  })
  it('also when a text is missing: the number of texts that stand is told beside the number that can be shown', async () => {
    await approve(); await write('l1'); await write('l2')
    const first = table('course_lessons').find(l => l.lesson_key === 'l1')?.id
    table('course_lesson_articles').splice(0, 9, ...table('course_lesson_articles').filter(k => k.lesson_id !== first))
    expect((await state_()).json).toMatchObject({ written: 0, stands: true, held: 1 })
    expect((await post({ action: 'clear', written: 0 })).json).toEqual({ error: W.clearCount })
    table('course_lesson_articles').length = 0
    expect((await state_()).json).toMatchObject({ written: 0, stands: true, held: 0 })
    expect((await post({ action: 'clear', written: 0 })).json).toEqual({ removed: 0 }); expect(table('course_chapters')).toEqual([])
  })
  it('CS8: while a text in the middle is missing nothing is started, asked for or checked, so that nothing is paid; the one in hand can be cancelled', async () => {
    await approve(); await write('l1'); await write('l2'); const going = await start('l3'), asked = state.aiCalls.length
    const first = table('course_lessons').find(l => l.lesson_key === 'l1')?.id
    table('course_lesson_articles').splice(0, 9, ...table('course_lesson_articles').filter(k => k.lesson_id !== first))
    for (const body of [{ action: 'start', key: 'l1' }, { action: 'step', job: going }, { action: 'prompt', job: going }, { action: 'answer', job: going, text: '{}' }]) expect([(await post(body)).status, (await post(body)).json]).toEqual([409, { error: W.notShown }])
    expect([state.aiCalls.length, (jobs().find(j => j.id === going) as Row).state]).toEqual([asked, 'running'])
    expect((await post({ action: 'cancel', job: going })).status).toBe(200); expect((await post({ action: 'clear', written: 1 })).json).toEqual({ removed: 1 })
  })
  it('CS8: a change the database never answered is not said to be undone', async () => {
    await approve(); await write('l1'); db.rpcErrors.course_lessons_clear = ''
    expect(await post({ action: 'clear', written: 1 })).toMatchObject({ status: 504, json: { error: PW.unsure } })
  })
  it('a course without lessons says that nothing stands; one whose lessons cannot be counted says nothing of them', async () => {
    await approve(); const s = await state_(); expect([s.status, 'stands' in s.json, 'held' in s.json]).toEqual([200, false, false])
    expect([W.clearHelp(0).startsWith('The lessons of this course have no text any more.'), W.clearConfirm(0), W.lessonsCleared(0), W.lessonsCleared(2)]).toEqual([true, 'Yes, clear them', 'The empty entries were removed. The plan and the design can be changed again.', '2 written lessons were taken away. The plan and the design can be changed again.'])
  })
})

describe('a published course', () => {
  it('stands still for every press but "Cancel": refused before anything is asked, spent, closed or saved', async () => {
    await approve()
    db.tables.courses.forEach(c => { if (c.kind === 'planned') c.status = 'published' })
    const kept = () => JSON.stringify([db.tables.courses, db.tables.course_designs, jobs(), db.rpcs]), writes = kept()
    for (const body of [{ action: 'start', key: 'l1' }, { action: 'remove', key: 'l1' }, { action: 'clear', drafts: 0 }, { action: 'step', job: courseId }, { action: 'answer', job: courseId, text: 'x' }, { action: 'prompt', job: courseId }]) {
      const r = await post(body)
      expect([body.action, r.status, r.json.error]).toEqual([body.action, 409, PW.standsStill])
    }
    expect([kept(), state.aiCalls.length]).toEqual([writes, 0])
    expect((await post({ action: 'cancel', job: courseId })).json.error).not.toBe(PW.standsStill)
  })
})

describe('a lesson adapted from a note of our own', () => {
  const NOTE = '<p>Cash is tied up in stock &amp; debtors.</p><h2>Why it matters</h2><p>A trader pays before he is paid.</p>'
  const note = (over: Row = {}) => { (db.tables.articles ??= []).push({ id: 'n1', content_id: 'AB-ART-00042', title: 'Working capital basics', slug: 'working-capital-basics', category: 'accounting', status: 'published', content: NOTE, ...over }) }
  it('its text goes into the prompt as material, the making remembers its ID, and the lesson is saved as any other', async () => {
    await approve(); note()
    const r = await post({ action: 'start', key: 'l1', note: ' ab-art-00042 ' })
    expect(r.status).toBe(201)
    expect(makingOf(jobs()[0]).note).toBe('AB-ART-00042')
    expect(((await state_()).json.making as { note: string }).note).toBe('AB-ART-00042')
    const prompt = (await post({ action: 'prompt', job: r.json.job })).json.prompt as string
    expect(prompt).toContain('published on the subject: "Working capital basics")')
    expect(prompt).toContain('| Cash is tied up in stock & debtors.\n| Why it matters\n| A trader pays before he is paid.')
    expect((await post({ action: 'answer', job: r.json.job, text: goodAnswer(prompt, 'l1') })).json.state).toBe('saved')
    // The next lesson is written without it.
    expect((await post({ action: 'prompt', job: await start('l2') })).json.prompt).not.toContain('OUR OWN NOTE')
  })
  it('an ID that is none, a note that is not published, has no text or is too long: said, and nothing is started', async () => {
    await approve(); note({ status: 'draft' }); note({ content_id: 'AB-ART-00043', content: '<p> </p>' }); note({ content_id: 'AB-ART-00044', content: `<p>${'word '.repeat(5000)}</p>` })
    const rows = []
    for (const id of ['42', 7, 'AB-ART-00042', 'AB-ART-00043', 'AB-ART-00044']) { const r = await post({ action: 'start', key: 'l1', note: id }); rows.push([r.status, r.json.error]) }
    expect(rows).toEqual([[400, W.noteId], [400, W.noteId], [409, W.noteNotFound], [409, W.noteNotFound], [409, W.noteTooLong]])
    expect(jobs()).toEqual([])
  })
  it('a note that changes or goes while the lesson is made ends the making before anything is asked', async () => {
    await approve(); note()
    for (const change of [{ content: NOTE + '<p>More.</p>' }, { status: 'draft' }]) {
      db.tables.articles = []; note()
      const job = (await post({ action: 'start', key: 'l1', note: 'AB-ART-00042' })).json.job
      Object.assign(table('articles')[0], change)
      expect((await state_()).json.stale).toBe(true)
      expect(await post({ action: 'step', job })).toMatchObject({ status: 409, json: { error: W.lessonChanged } })
      expect(state.aiCalls.length).toBe(0)
    }
  })
  it('what a note can add to a request is said before the press', async () => {
    await approve()
    expect((await state_()).json.estimates).toMatchObject({ note: expect.stringMatching(/^\$0\.0[0-9]$/) })
  })
})

// ── CS5: a person puts a sentence of a written lesson right ──────────────────
describe('a correction', () => {
  type Shown = { sections: { id: string; blocks: { type: string; text?: string; points?: string[] }[] }[]; summary: string }
  const shown = async (key = 'l1') => (await send(handleLessons, 'GET', undefined, `?course=${courseId}&key=${key}`)).json as unknown as Shown
  const teaching = async (key = 'l1') => ((await shown(key)).sections.find(s => s.id === 'teaching') as Shown['sections'][number]).blocks[1].text as string
  const say = (now: string, was: string, more: Record<string, unknown> = {}) => post({ action: 'correct', key: 'l1', section: 'teaching', block: 1, was: { text: was }, now: { text: now }, ...more })
  const item = () => table('articles').find(a => String(a.slug).endsWith('-l1')) as Row

  it('puts other words in the place of a sentence, in the blocks and on the page, and nothing else changes; the AI is not asked', async () => {
    await approve(); await write('l1'); await write('l2')
    const was = await teaching(), before = clone(item()), other = clone(table('articles').find(a => String(a.slug).endsWith('-l2')) as Row)
    const now = was.replace('Goods wait before they are sold', 'Goods wait on the shelf before they are sold')
    expect(now).not.toBe(was)
    expect(await say(now, was)).toEqual({ status: 200, json: { state: 'corrected', key: 'l1', items: [], later: true, warnings: [] } })
    expect(await teaching()).toBe(now)
    expect([String(item().content).includes('Goods wait on the shelf before'), String(before.content).includes('on the shelf')]).toEqual([true, false])
    const same = (r: Row) => { const { content: _c, content_blocks: _b, updated_at: _u, ...rest } = r; void _c; void _b; void _u; return rest }
    expect(same(item())).toEqual(same(before))
    expect(table('articles').find(a => String(a.slug).endsWith('-l2'))).toEqual(other)
    expect([state.aiCalls.length, table('content_source_uses').filter(u => u.article_id === item().id).length]).toEqual([0, 1])
  })
  it('puts the short summary right too: what a search shows of the lesson', async () => {
    await approve(); await write('l1')
    const was = (await shown()).summary, now = was.replace('How to work out', 'How a trader works out')
    expect((await say(now, was, { section: 'short-summary' })).status).toBe(200)
    expect([item().ai_summary, item().excerpt]).toEqual([now, now])
    expect(await say('Too short.', now, { section: 'short-summary' })).toMatchObject({ status: 200, json: { warnings: [expect.stringContaining('120')] } })
  })
  it('refuses, in words and with nothing saved: a source the lesson does not cite, the last mark of one it cites, HTML, an empty text, no change, a copied passage, a changed term', async () => {
    await approve(); await write('l1')
    const was = await teaching(), before = clone(item())
    const answers = []
    for (const now of [`${was} And more [s2].`, was.replace(' [s1]', ''), `${was} <b>Now</b>`, '  ', was]) { const r = await say(now, was); answers.push([r.status, r.json.error]) }
    expect(answers).toEqual([[422, W.correctAdds('[s2]')], [422, W.correctDrops('[s1]')], [422, W.correctMarkup], [422, W.correctEmpty], [422, W.correctSame]])
    const next = (await shown()).sections.find(s => s.id === 'whats-next')?.blocks[0].text as string
    const copied = await say(`${next} ${PASSAGE}`, next, { section: 'whats-next', block: 0 })
    expect(copied).toMatchObject({ status: 422, json: { error: expect.stringMatching(/^The corrected lesson would repeat a passage of “.+” word for word\. Nothing was saved\./) } })
    const d = (await shown()).sections.find(s => s.id === 'teaching')?.blocks[2] as { term?: string; text?: string }
    const term = await post({ action: 'correct', key: 'l1', section: 'teaching', block: 2, was: { term: d.term, text: d.text }, now: { term: 'Another term', text: d.text } })
    expect([term.status, term.json.error, (term.json.problems as string[]).length > 0]).toEqual([422, W.correctRefused, true])
    expect(item()).toEqual(before)
  })
  it('refuses when the text changed after the box was opened, names a place that is not there, or is no lesson', async () => {
    await approve(); await write('l1')
    const was = await teaching()
    const rows = []
    for (const more of [{ was: { text: 'Something else.' } }, { block: 9 }, { section: 'nowhere' }, { was: { text: was, more: 'x' } }, { key: 'l2' }, { block: '0' }]) { const r = await say(`${was} More.`, was, more); rows.push([r.status, r.json.error]) }
    expect(rows).toEqual([[409, W.correctChanged], [409, W.correctChanged], [409, W.correctChanged], [409, W.correctChanged], [404, W.lessonNotFound], [400, expect.any(String)]])
    // The text changes in the moment between the reading and the saving: the database refuses.
    const rpc = db.rpcs.length
    db.beforeRpc = (fn: string) => { if (fn === 'course_lesson_correct') item().ai_summary = 'Changed.' }
    expect(await say(`${was} More.`, was)).toMatchObject({ status: 409, json: { error: W.correctLost } })
    expect(db.rpcs.length).toBeGreaterThan(rpc)
  })
  it('CS7: copies from no kept source, cited here or not, and from no note it was adapted from; the short summary holds no mark and no copy either', async () => {
    await approve(); await write('l1')
    const long = (name: string) => Array.from({ length: 26 }, (_, i) => `${name}${i}`).join(' '), was = await teaching(), before = clone(item()), sum = (await shown()).summary
    const source = table('content_sources')[0], id = 'c0000000-0000-4000-8000-0000000000c7'
    table('content_sources').push({ ...source, id, title: 'Never cited here', passage: long('o') }); table('course_sources').push({ ...table('course_sources')[0], source_id: id, added_at: '2027-01-01T00:00:00Z' })
    expect((await say(`${was} ${long('o')}.`, was)).json).toEqual({ error: W.correctCopied('Never cited here') })
    expect((await say(long('o'), sum, { section: 'short-summary' })).json).toEqual({ error: W.correctCopied('Never cited here') })
    expect((await say(`${sum} [s1]`, sum, { section: 'short-summary' })).json).toEqual({ error: W.correctSummaryMark })
    ;(db.tables.articles ??= []).push({ id: 'n1', content_id: 'AB-ART-00042', title: 'Our own note', slug: 'our-own-note', category: 'accounting', status: 'published', content: `<p>${long('u')}</p>` })
    expect((await say(`${was} ${long('u')}.`, was)).status).toBe(200); expect((await say(was, `${was} ${long('u')}.`)).status).toBe(200)
    makingOf(jobs().find(j => j.state === 'done') as Row).note = 'AB-ART-00042'
    expect((await say(`${was} ${long('u')}.`, was)).json).toEqual({ error: W.correctCopied('Our own note') })
    expect(item().content_blocks).toEqual(before.content_blocks)
    // P1Z: a note that can no longer be read is said, and so is a long run of a source the lesson does not cite.
    makingOf(jobs().find(j => j.state === 'done') as Row).note = 'AB-ART-00999'
    const near = await say(`${was} ${long('o').split(' ').slice(0, 24).join(' ')}.`, was); expect(near.status).toBe(200); expect(near.json.warnings).toEqual(expect.arrayContaining([W.correctNear('Never cited here'), W.correctNoteLost]))
  })
  it('P1Z: assessments that could not be looked up are said, never told as none', async () => {
    await approve(); await write('l1'); const was = await teaching(); db.failing.add('question_sets')
    const s = await say(`${was} Indeed.`, was); expect([s.status, s.json.items]).toEqual([200, null])
  })
  it('CS7: names the assessments made from the lesson, and says which other makings a correction would end', async () => {
    await approve(); await write('l1')
    const design = (table('course_designs')[0].design as { courseDesign: { assessment: { id: string; outcomes: string[] }[]; lessons: { id: string; outcomes: string[] }[] } }).courseDesign
    const mine = design.assessment.filter(a => a.outcomes.some(o => design.lessons[0].outcomes.includes(o))).map(a => a.id)
    expect(mine.length).toBeGreaterThan(0)
    ;(db.tables.question_sets ??= []).push(...design.assessment.map(a => ({ id: `q-${a.id}`, course_id: courseId, design_version: 1, item_key: a.id, title: `Set ${a.id}`, status: 'draft' })), { id: 'old', course_id: courseId, design_version: 0, item_key: mine[0], title: 'An older design', status: 'draft' })
    const was = await teaching(); expect((await say(`${was} More.`, was)).json).toMatchObject({ items: mine.map(m => `Set ${m}`), later: false })
    for (const [kind, state] of [['course-check', 'running'], ['course-assessment', 'cancelled'], ['course-assessment', 'running']]) table('production_jobs').push({ id: `j-${kind}-${state}`, kind, state, subject_kind: 'course', subject_id: courseId, steps: [], created_at: '2026-12-29T00:00:00Z' })
    expect(((await shown()) as unknown as { started: string[] }).started).toEqual(['course-check', 'course-assessment'])
  })
  it('waits while a lesson is in hand, and does not wait for one that can no longer be continued', async () => {
    await approve(); await write('l1')
    const was = await teaching()
    await start('l2')
    expect(await say(`${was} More.`, was)).toMatchObject({ status: 409, json: { error: W.correctWaits } })
    makingOf(jobs().find(j => j.state === 'running') as Row).brief = 'another'
    expect((await say(`${was} More.`, was)).status).toBe(200)
  })
  it('a published course stands still', async () => {
    await approve(); await write('l1')
    const was = await teaching()
    Object.assign(table('courses').find(x => x.id === courseId) as Row, { status: 'published', published_signoff: 'x' })
    expect(await say(`${was} More.`, was)).toMatchObject({ status: 409, json: { error: PW.standsStill } })
  })
  it('a lesson that cites the second source only is read with its own mark', async () => {
    await approve(); await write('l1')
    const use = table('content_source_uses').find(u => u.article_id === item().id) as Row
    use.used_for = 's2'
    item().content_blocks = JSON.parse(JSON.stringify(item().content_blocks).split('[s1]').join('[s2]'))
    const was = await teaching()
    expect(was).toContain('[s2]')
    expect((await say(`${was} More.`, was)).status).toBe(200)
    expect(await say(`${was} More [s1].`, `${was} More.`)).toMatchObject({ status: 422, json: { error: W.correctAdds('[s1]') } })
  })
})
