// The assessments tool (release B3b): its handler, on the planner's in-memory database, which plays the functions of
// migrations/0062 to 0065 and refuses what they refuse.
import { CUT_BEFORE_A_WORD, CUT_BEFORE_A_WORD_PROBLEM, because } from '@/lib/ai-why'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type AssessmentOutput, type CompiledPrompt } from '@/lib/content-engine'
import { caseOutput, exerciseOutput, quizOutput } from '@/lib/content-engine/fixtures/assessment'
import { OUTSIDE_AI_MODEL, STUDIO_MODEL } from '@/lib/content-studio/config'
import { designOutput } from '@/lib/content-engine/fixtures/course'
import { readDesign, type ApprovedDesign } from '@/lib/course-lessons/brief'
import { plannerClient, plannerDb, type PlannerDb, type Row } from '@/lib/course-planner/fixtures/fake-db'
import { designBriefOf, parsePlanChoices, type PlanChoices } from '@/lib/course-planner/plan'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { makingStore } from '@/lib/course-making'
import { readItems, servingKeys, type DesignItem } from './brief'
import { ASSESSMENT_CUT_OFF_PROBLEM, type AssessmentMaking } from './making'
import { ASSESSMENTS_WORDING as W } from './wording'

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

import { costMicros, countedFor, handleCourses, handleDesign } from '@/lib/course-planner/http'
import { ASSESSMENT_MAX_TOKENS, exhibitText, handleAssessments } from './http'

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
// The fixture design: a1 a quiz on o1 (lessons 1 and 2), a2 an exercise on o2 and o3 (lessons 3 to 6), a3 a case on o4 (lessons 7 and 8).
const MOST = ITEMS.length * 3

type Handler = (req: NextRequest) => Promise<NextResponse>
async function send(handler: Handler, method: string, body?: unknown, query = ''): Promise<{ status: number; json: Record<string, unknown> }> {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) }
  const res = await handler(new NextRequest(`http://localhost/api/test${query}`, init))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}
let db: PlannerDb
let courseId: string
// The table itself, made when a test is the first to touch it: a row pushed here is a row of the database.
const table = (name: string): Row[] => (db.tables[name] ??= [])
const jobs = () => table('production_jobs').filter(j => j.kind === 'course-assessment')
const makingOf = (job: Row): AssessmentMaking => (job.steps as AssessmentMaking[])[0]
const post = (body: Record<string, unknown>) => send(handleAssessments, 'POST', { courseId, ...body })
const read = (query = '') => send(handleAssessments, 'GET', undefined, `?course=${courseId}${query}`)
type ItemView = { key: string; kind: string; title: string; state: string; missing: string[]; questions: number; score: number; old: boolean; outcomes: number; blocked: string }
const itemsOf = async () => (await read()).json.items as ItemView[]
const setsOf = () => table('question_sets').filter(s => s.course_id === courseId)

/** Writes lessons 1 to n straight into the database, as the lessons tool's function keeps them. */
async function writeLessons(n: number, from = 1): Promise<void> {
  for (let i = from; i <= n; i++) {
    const item = { title: DESIGN.lessons[i - 1].title, content: '<p>x</p>', excerpt: 'e', content_blocks: { sections: [{ id: 'teaching', blocks: [{ type: 'paragraph', text: `Lesson ${i} teaches ${DESIGN.lessons[i - 1].title} with one worked figure for Harbour Tiles.` }] }, { id: 'whats-next', blocks: [{ type: 'paragraph', text: 'NEVER IN A PROMPT' }] }] }, valid_as_at: null }
    const r = await plannerClient(db).rpc('course_lesson_store', { p_course: courseId, p_version: 1, p_key: `l${i}`, p_item: item, p_cited: [], p_job: null, p_claim: null, p_steps: [] })
    expect(r.error).toBeNull()
  }
  db.rpcs = []
}

/** A good answer for the item whose prompt is `prompt`: the engine's fixture answer of its kind, made this item's own (its ids, its title, its lessons and outcomes). */
function goodAnswer(prompt: string, key: string, change?: (o: AssessmentOutput) => void): string {
  const ids = /"promptId": "([^"]+)",\s+"promptVersion": "([^"]+)"/.exec(prompt) as RegExpExecArray
  const item = ITEMS.find(i => i.key === key) as DesignItem
  const o = clone((item.kind === 'quiz' ? quizOutput : item.kind === 'case' ? caseOutput : exerciseOutput)()) as AssessmentOutput
  o.promptId = ids[1]; o.promptVersion = ids[2]; o.title = item.title
  o.assessment.item = key
  o.assessment.questions.forEach((q, i) => {
    q.outcome = item.outcomes[i % item.outcomes.length]
    const serving = DESIGN.lessons.filter(l => l.outcomes.includes(q.outcome)).map(l => l.key)
    q.lesson = serving[i % serving.length]
  })
  change?.(o)
  return JSON.stringify(o)
}
async function start(key: string, again?: boolean): Promise<string> {
  const r = await post({ action: 'start', key, ...(again === undefined ? {} : { again }) })
  expect([r.status, r.json.key]).toEqual([201, key])
  return r.json.job as string
}
const promptOf = async (job: string) => (await post({ action: 'prompt', job })).json.prompt as string
/** Makes item `key` by a paste of a good answer; returns the answer of the save. */
async function make(key: string, again?: boolean) {
  const job = await start(key, again)
  return post({ action: 'answer', job, text: goodAnswer(await promptOf(job), key) })
}

beforeEach(async () => {
  state.signedIn = true; state.aiCalls = []; state.aiAnswers = []; state.aiFails = false; state.stops = []; state.onAi = null; state.reports = []
  db = plannerDb({ courses: [] })
  state.db = db
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key-not-real')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  courseId = (await send(handleCourses, 'POST', BODY)).json.id as string
  db.rpcs = []
})
const approve = async () => {
  table('course_designs').push({ course_id: courseId, version: 1, state: 'draft', design: clone(SAVED), approved_at: null, created_at: '2026-12-26T10:00:00Z' })
  expect((await send(handleDesign, 'POST', { courseId, action: 'approve', version: 1 })).json).toEqual({ success: true })
}

describe('the fixture is what these tests take it to be', () => {
  it('three items: a quiz on lessons 1 and 2, an exercise on lessons 3 to 6, a case on lessons 7 and 8', () => {
    expect(ITEMS.map(i => [i.key, i.kind, servingKeys(DESIGN, i).join(' ')])).toEqual([['a1', 'quiz', 'l1 l2'], ['a2', 'exercise', 'l3 l4 l5 l6'], ['a3', 'case', 'l7 l8']])
    expect([TOTAL, MOST]).toEqual([8, 9])
  })
})

describe('the handler: what stands before an item can be made', () => {
  it('asks for a session first, and for an approved design', async () => {
    state.signedIn = false
    expect([(await read()).status, (await post({ action: 'start', key: 'a1' })).status]).toEqual([401, 401])
    state.signedIn = true
    expect([(await read()).json, (await post({ action: 'start', key: 'a1' })).json]).toEqual([{ error: W.noDesign }, { error: W.noDesign }])
    expect(jobs()).toEqual([])
  })

  it('says when the approved design holds no assessment plan it can read', async () => {
    await approve()
    ;((table('course_designs')[0].design as Row).courseDesign as Row).assessment = [{ id: 'a7', kind: 'quiz', title: 'T', outcomes: ['o1'] }]
    expect([(await read()).status, (await read()).json]).toEqual([409, { error: W.itemsUnread }])
  })

  it('CS6: drafts can always be taken away: a design that cannot be read says how many stand, and the clear needs none', async () => {
    await approve()
    const set = (id: string, status: string) => ({ id, course_id: courseId, design_version: 1, item_key: id, title: id, slug: id, status, quality_score: 90, updated_at: '2026-12-26T11:00:00Z' })
    table('question_sets').push(set('a1', 'draft'), set('a2', 'draft'), set('a3', 'published'))
    ;((table('course_designs')[0].design as Row).courseDesign as Row).assessment = [{ id: 'a7', kind: 'quiz', title: 'T', outcomes: ['o1'] }]
    expect((await read()).json).toEqual({ error: W.itemsUnread, stands: true, held: 2 })
    table('course_designs')[0].design = { of: 'an earlier form' }
    expect((await read()).json).toEqual({ error: W.designUnreadHeld, stands: true, held: 2 })
    expect((await post({ action: 'clear', drafts: 3 })).json).toEqual({ error: W.clearCount })
    expect((await post({ action: 'clear', drafts: 2 })).json).toEqual({ removed: 2 }); expect(table('question_sets').map(s => s.id)).toEqual(['a3'])
    expect((await read()).json).toEqual({ error: W.designUnread })
  })

  it('shows every item of the plan with the lessons it still waits for, in words; nothing is ready before its lessons are written', async () => {
    await approve()
    const s = (await read()).json
    expect(s.items).toEqual([
      { key: 'a1', kind: 'quiz', title: ITEMS[0].title, outcomes: 1, state: 'waiting', missing: [`Lesson 1: ${DESIGN.lessons[0].title}`, `Lesson 2: ${DESIGN.lessons[1].title}`], questions: 0, score: 0, old: false, blocked: '' },
      { key: 'a2', kind: 'exercise', title: ITEMS[1].title, outcomes: 2, state: 'waiting', missing: [3, 4, 5, 6].map(n => `Lesson ${n}: ${DESIGN.lessons[n - 1].title}`), questions: 0, score: 0, old: false, blocked: '' },
      { key: 'a3', kind: 'case', title: ITEMS[2].title, outcomes: 1, state: 'waiting', missing: [7, 8].map(n => `Lesson ${n}: ${DESIGN.lessons[n - 1].title}`), questions: 0, score: 0, old: false, blocked: '' },
    ])
    expect([s.version, s.made, s.drafts, s.earlier, s.making, s.spent, s.limit, s.used, s.unread, s.costMissing, s.stale, s.date, s.estimates]).toEqual([1, 0, 0, 0, null, false, MOST, 0, 0, false, false, null, { one: '', most: '' }])
  })

  it('refuses to start an item while a lesson it is set on is not written: it names the lessons, starts nothing and spends nothing', async () => {
    await approve()
    await writeLessons(1)
    const r = await post({ action: 'start', key: 'a1' })
    expect([r.status, r.json]).toEqual([409, { error: W.lessonsMissing([`Lesson 2: ${DESIGN.lessons[1].title}`]) }])
    expect([jobs().length, state.aiCalls.length]).toEqual([0, 0])
    expect((await post({ action: 'start', key: 'a9' })).json).toEqual({ error: W.noItem })
  })

  it('an item is ready the moment its own lessons are written, with what it will cost', async () => {
    await approve()
    await writeLessons(2)
    const s = (await read()).json as { items: ItemView[]; estimates: Record<string, string> }
    expect(s.items.map(i => i.state)).toEqual(['ready', 'waiting', 'waiting'])
    expect(s.estimates.one).toMatch(/^\$[0-9]+\.[0-9]{2}$/)
    expect(s.estimates.most).toMatch(/^\$[0-9]+\.[0-9]{2}$/)
  })
})

describe('the handler: the two ways an item is made', () => {
  beforeEach(async () => { await approve(); await writeLessons(TOTAL) })

  it('the prompt is built on the server from the written lessons: their teaching text, never what comes next', async () => {
    const job = await start('a1')
    const prompt = await promptOf(job)
    expect(prompt).toContain(`[l1] ${DESIGN.lessons[0].title} — serves o1`)
    expect(prompt).toContain(`| Lesson 2 teaches ${DESIGN.lessons[1].title} with one worked figure for Harbour Tiles.`)
    expect(prompt).not.toContain('NEVER IN A PROMPT')
    expect(prompt).not.toContain('[l3]')
    expect([makingOf(jobs()[0]), state.aiCalls.length]).toEqual([{ kind: 'assessment', key: 'a1', version: 1, brief: makingOf(jobs()[0]).brief, date: null, requests: 0, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] }, 0])
  })

  it('a lesson written again between the reading and the save refuses the item: it would be kept on a text it was not set on', async () => {
    const job = await start('a1')
    const text = goodAnswer(await promptOf(job), 'a1')
    // The lesson is written again (its text the same, so nothing but its time tells) after the handler read it and before it saves.
    db.onWrite = () => { (table('articles').find(x => String(x.slug).endsWith('-l1')) as Row).updated_at = '2027-01-01T00:00:00Z' }
    const r = await post({ action: 'answer', job, text })
    db.onWrite = undefined
    expect([r.status, r.json.error, setsOf().length]).toEqual([409, W.saveRefused, 0])
  })

  it('a pasted answer that passes is saved at once as a DRAFT set tied to the course, and costs nothing', async () => {
    const r = await make('a1')
    expect([r.status, r.json.state, r.json.key, r.json.questions, typeof r.json.set, state.aiCalls.length]).toEqual([201, 'saved', 'a1', 9, 'string', 0])
    const set = setsOf()[0]
    expect([set.status, set.slug, set.content_id, set.article_slug, set.design_version, set.item_key, set.question_type, set.title, set.model]).toEqual(['draft', `assessment-${String(table('courses')[0].slug)}-v1-a1`, null, null, 1, 'a1', 'multiple-choice', ITEMS[0].title, OUTSIDE_AI_MODEL])
    const qs = table('questions').filter(q => q.set_id === set.id)
    expect(qs.map(q => [q.question_order, q.lesson_key, q.outcome_key])).toEqual(Array.from({ length: 9 }, (_, i) => [i + 1, i % 2 === 0 ? 'l1' : 'l2', 'o1']))
    const job = jobs()[0]
    expect([job.state, job.error_code, job.cost_micros, makingOf(job).outside, makingOf(job).requests]).toEqual(['done', null, 0, 1, 0])
    const call = db.rpcs.find(x => x.fn === 'course_assessment_store') as { args: Row }
    expect(Object.keys(call.args).sort()).toEqual(['p_case', 'p_claim', 'p_course', 'p_job', 'p_key', 'p_questions', 'p_set', 'p_steps', 'p_version'])
    expect([call.args.p_case, Object.keys(call.args.p_set as Row).sort()]).toEqual([null, ['difficulty', 'excerpt', 'lessons_at', 'model', 'prompt_id', 'prompt_version', 'quality_score', 'title', 'topic']])
    expect((await itemsOf())[0]).toMatchObject({ state: 'made', questions: 9, old: false })
  })

  it('the platform\'s AI makes an item in one request: counted before it is asked, paid for when it answers, saved when it passes', async () => {
    const job = await start('a2')
    state.aiAnswers.push(goodAnswer(await promptOf(job), 'a2'))
    let counted = -1
    state.onAi = () => { counted = makingOf(jobs()[0]).requests }
    const r = await post({ action: 'step', job })
    expect([r.status, r.json.state, r.json.questions, counted, state.aiCalls.length, state.aiCalls[0].max_tokens]).toEqual([201, 'saved', 2, 1, 1, ASSESSMENT_MAX_TOKENS])
    const row = jobs()[0]
    expect([row.state, row.cost_micros, makingOf(row).requests, makingOf(row).inputTokens, makingOf(row).outputTokens, db.rpcs.filter(x => x.fn === 'job_cost_add').length]).toEqual(['done', costMicros(1000, 500), 1, 1000, 500, 1])
    const qs = table('questions').filter(q => q.set_id === setsOf()[0].id)
    expect(qs.map(q => [q.type, q.option_a, q.correct_index, typeof q.writing_model_answer, q.outcome_key])).toEqual([['writing', null, null, 'string', 'o2'], ['writing', null, null, 'string', 'o3']])
    expect(setsOf()[0].model).toBe(STUDIO_MODEL)
    expect((await read()).json.used).toBe(1)
  })

  it('a case is saved with its one exhibit as escaped HTML, and read back on the screen as plain lines', async () => {
    const job = await start('a3')
    const text = goodAnswer(await promptOf(job), 'a3')
    const r = await post({ action: 'answer', job, text })
    expect([r.status, r.json.state]).toEqual([201, 'saved'])
    const kase = table('question_cases')[0]
    expect([kase.case_id, String(kase.exhibit_html).startsWith('<p>'), String(kase.exhibit_html).includes('<script')]).toEqual(['c1', true, false])
    const shown = (await read('&key=a3')).json as { key: string; kind: string; title: string; exhibit: { title: string; text: string }; questions: { text: string; options: string[]; correct: number; lesson: string; outcome: string }[] }
    const sent = JSON.parse(text) as AssessmentOutput
    expect([shown.key, shown.kind, shown.title, shown.exhibit.title, shown.questions.length]).toEqual(['a3', 'case', ITEMS[2].title, sent.assessment.case?.title, 5])
    expect(shown.exhibit.text.replace(/\s+/g, ' ')).toBe(String(sent.assessment.case?.exhibit).replace(/\*+/g, '').replace(/\s+/g, ' ').trim())
    expect(shown.questions.map(q => [q.lesson, q.outcome, q.options.length])).toEqual([['l7', 'o4', 4], ['l8', 'o4', 4], ['l7', 'o4', 4], ['l8', 'o4', 4], ['l7', 'o4', 4]])
    expect([(await read('&key=a1')).status, (await read('&key=a1')).json, (await read('&key=zz')).status]).toEqual([404, { error: W.itemNotFound }, 404])
  })

  it('an exhibit read back is the text that was written, whatever marks it held', () => {
    expect(exhibitText('<p>Sales <strong>rose</strong> in <em>May</em>.<br />Costs fell.</p><p>Second &lt;b&gt; &amp; &quot;more&quot; &#39;x&#39;</p>')).toBe('Sales rose in May.\nCosts fell.\n\nSecond <b> & "more" \'x\'')
  })

  it('an answer that fails a check is never kept: its problems are said and named in the next prompt; three of the platform\'s end the try', async () => {
    const job = await start('a1')
    const bad = goodAnswer(await promptOf(job), 'a1', o => { o.assessment.questions[0].outcome = 'o4' })
    state.aiAnswers.push(bad, bad, bad)
    const first = await post({ action: 'step', job })
    expect([first.status, first.json.state, first.json.retry, (first.json.problems as string[]).length > 0, setsOf().length]).toEqual([200, 'running', true, true, 0])
    expect(await promptOf(job)).toContain('AN EARLIER ANSWER TO THIS ITEM WAS NOT ACCEPTED')
    await post({ action: 'step', job })
    const third = await post({ action: 'step', job })
    expect([third.status, third.json.state, third.json.error]).toEqual([422, 'waiting', W.waitsTries])
    const fourth = await post({ action: 'step', job })
    expect([fourth.status, fourth.json.error, state.aiCalls.length, makingOf(jobs()[0]).requests, jobs()[0].cost_micros]).toEqual([422, W.waitsTries, 3, 3, 3 * costMicros(1000, 500)])
    const s = (await read()).json as { making: { waits: boolean; why: string }; used: number }
    expect([s.making.waits, s.making.why, s.used]).toEqual([true, W.waitsTries, 3])
    // The other way is still open: a pasted answer that passes is saved.
    const paste = await post({ action: 'answer', job, text: goodAnswer(await promptOf(job), 'a1') })
    expect([paste.status, paste.json.state, setsOf().length]).toEqual([201, 'saved', 1])
  })

  it('a pasted answer that fails spends no try, and its faults are not told to the platform\'s AI as its own', async () => {
    const job = await start('a1')
    const bad = goodAnswer(await promptOf(job), 'a1', o => { o.assessment.questions = o.assessment.questions.slice(0, 2) })
    const r = await post({ action: 'answer', job, text: bad })
    expect([r.status, r.json.retry, makingOf(jobs()[0]).tries, makingOf(jobs()[0]).outside, makingOf(jobs()[0]).pasted]).toEqual([200, true, 0, 1, true])
    state.aiAnswers.push(goodAnswer(await promptOf(job), 'a1'))
    await post({ action: 'step', job })
    expect(state.aiCalls[0].messages[0].content).not.toContain('AN EARLIER ANSWER')
    expect((await post({ action: 'answer', job, text: '  ' })).json).toEqual({ error: W.answerNeeded })
  })

  it('an answer cut off by its room is asked again once, with the item\'s own sentence; a second one ends the asking', async () => {
    const job = await start('a1')
    state.stops.push('max_tokens', 'max_tokens')
    const first = await post({ action: 'step', job })
    expect([first.status, first.json.retry, first.json.problems]).toEqual([200, true, [ASSESSMENT_CUT_OFF_PROBLEM]])
    const second = await post({ action: 'step', job })
    expect([second.status, second.json.error, makingOf(jobs()[0]).tries]).toEqual([422, W.waitsCut, 0])
  })

  // FINDINGS NZZZZZZZP (E), D1149: no paid request without a press.
  it('an answer cut off before its first word is not asked again by itself: the page stops and says so', async () => {
    const job = await start('a1')
    state.aiAnswers = ['']; state.stops = ['max_tokens']
    const r = await post({ action: 'step', job })
    expect([r.status, r.json, makingOf(jobs()[0]).cut, state.aiCalls.length]).toEqual([502, { state: 'running', key: 'a1', error: CUT_BEFORE_A_WORD }, 1, 1])
    expect(makingOf(jobs()[0]).problems).toEqual([CUT_BEFORE_A_WORD_PROBLEM])
  })

  it('when the AI does not answer nothing is saved; a request that never came back is forgiven in the design\'s count, up to three', async () => {
    const job = await start('a1')
    state.aiFails = true
    for (let i = 0; i < 4; i++) expect([(await post({ action: 'step', job })).status]).toEqual([502])
    expect([(await post({ action: 'step', job })).json.error, makingOf(jobs()[0]).requests, makingOf(jobs()[0]).failed]).toEqual([because(W.aiFailed, 'error'), 5, 5])
    expect([(await read()).json.used, setsOf().length]).toEqual([2, 0])
  })

  it('with no key set nothing is asked, counted or spent, and the sentence says that trying again will not help', async () => {
    const job = await start('a1')
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    const r = await post({ action: 'step', job })
    expect([r.status, r.json.error, makingOf(jobs()[0]).requests, state.aiCalls.length]).toEqual([502, W.aiNoKey, 0, 0])
  })

  it('the items of a design share its requests: at three times their number the platform\'s AI is not asked, and the paste stays open', async () => {
    table('production_jobs').push({ id: 'old-1', kind: 'course-assessment', state: 'cancelled', subject_kind: 'course', subject_id: courseId, steps: [{ kind: 'assessment', key: 'a2', version: 1, brief: 'x', date: null, requests: MOST, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] }], error_code: 'cancelled', created_at: '2026-12-01T00:00:00Z' })
    const started = await post({ action: 'start', key: 'a1' })
    expect([started.status, started.json.spent]).toEqual([201, true])
    const job = started.json.job as string
    const r = await post({ action: 'step', job })
    expect([r.status, r.json.error, state.aiCalls.length]).toEqual([422, W.waitsDesign(MOST), 0])
    expect([(await read()).json.spent, (await read()).json.used, (await read()).json.limit]).toEqual([true, MOST, MOST])
    expect((await post({ action: 'answer', job, text: goodAnswer(await promptOf(job), 'a1') })).status).toBe(201)
    // Another design version's requests are not this one's.
    makingOf(table('production_jobs').find(j => j.id === 'old-1') as Row).version = 2
    expect((await read()).json.used).toBe(0)
  })

  it('the count is the database\'s own, in one call; a record it cannot read is said, and a failed count stops the press before anything is asked', async () => {
    table('production_jobs').push({ id: 'odd', kind: 'course-assessment', state: 'failed', subject_kind: 'course', subject_id: courseId, steps: [], error_code: 'stopped', created_at: '2026-12-01T00:00:00Z' })
    db.rpcs = []
    expect((await read()).json.unread).toBe(1)
    expect(db.rpcs.filter(x => x.fn === 'course_requests').length).toBe(1)
    const job = await start('a1')
    db.rpcErrors.course_requests = 'XX000'
    const r = await post({ action: 'step', job })
    expect([r.status, r.json, state.aiCalls.length]).toEqual([500, { error: W.somethingWrong }, 0])
    delete db.rpcErrors.course_requests
    // The claim was given back: the item can be continued.
    state.aiAnswers.push(goodAnswer(await promptOf(job), 'a1'))
    expect((await post({ action: 'step', job })).status).toBe(201)
    expect(countedFor([{ kind: 'course-assessment', version: 1, prompt: null, makings: 2, requests: 5, failed: 1, unread: 0 }, { kind: 'course-assessment', version: null, prompt: null, makings: 1, requests: 0, failed: 0, unread: 1 }, { kind: 'course-lesson', version: 1, prompt: null, makings: 1, requests: 9, failed: 0, unread: 4 }], 'course-assessment', 1)).toEqual({ requests: 5, failed: 1, unread: 1 })
  })

  it('a cost that cannot be added is reported once and said on the page; the item is still saved', async () => {
    const job = await start('a1')
    state.aiAnswers.push(goodAnswer(await promptOf(job), 'a1'))
    db.rpcErrors.job_cost_add = 'XX000'
    expect((await post({ action: 'step', job })).status).toBe(201)
    expect([makingOf(jobs()[0]).unpaid, state.reports.length, (await read()).json.costMissing]).toEqual([1, 1, true])
  })
})

describe('the handler: one item at a time, and what is kept stays kept', () => {
  beforeEach(async () => { await approve(); await writeLessons(TOTAL) })

  it('a second item is not started while one is part made: the first is named so the page can offer to continue it', async () => {
    const job = await start('a1')
    const r = await post({ action: 'start', key: 'a2' })
    expect([r.status, r.json]).toEqual([409, { error: W.makingExists, job, key: 'a1' }])
    expect(jobs().length).toBe(1)
  })

  it('two presses in the same moment: the database takes one, and the other is told of it', async () => {
    let once = true
    db.onWrite = (mode, name) => {
      if (once && mode === 'insert' && name === 'production_jobs') { once = false; table('production_jobs').push({ id: '00000000-0000-4000-8000-00000000aaaa', kind: 'course-assessment', state: 'running', subject_kind: 'course', subject_id: courseId, steps: [{ kind: 'assessment', key: 'a3', version: 1, brief: 'other', date: null, requests: 0, inputTokens: 0, outputTokens: 0, tries: 0, cut: 0, outside: 0, problems: [] }], error_code: 'turn.0', created_at: '2026-12-27T00:00:00Z' }) }
    }
    const r = await post({ action: 'start', key: 'a1' })
    expect([r.status, r.json]).toEqual([409, { error: W.makingExists, job: '00000000-0000-4000-8000-00000000aaaa', key: 'a3' }])
    expect(jobs().filter(j => j.state === 'running').length).toBe(1)
  })

  it('a busy item says its own sentence and asks nothing; a closed one says it is over', async () => {
    const job = await start('a1')
    jobs()[0].error_code = `busy.0.${Math.floor(Date.now() / 1000)}`
    const busy = await post({ action: 'step', job })
    expect([busy.status, busy.json.error, busy.json.error === PW.stepBusy, state.aiCalls.length]).toEqual([409, W.stepBusy, false, 0])
    expect((await post({ action: 'cancel', job })).json).toEqual({ success: true })
    expect([jobs()[0].state, (await post({ action: 'step', job })).json, (await post({ action: 'prompt', job })).json]).toEqual(['cancelled', { error: W.makingOver }, { error: W.makingOver }])
  })

  it('an item already made is made again only with the clear word, in the SAME set; until the new answer passes the old questions stay', async () => {
    await make('a1')
    const id = setsOf()[0].id
    expect((await post({ action: 'start', key: 'a1' })).json).toEqual({ error: W.alreadyMade })
    const job = await start('a1', true)
    expect(table('questions').filter(q => q.set_id === id).length).toBe(9)
    const r = await post({ action: 'answer', job, text: goodAnswer(await promptOf(job), 'a1', o => { o.assessment.questions = o.assessment.questions.slice(0, 8) }) })
    expect([r.status, r.json.set, setsOf().length, table('questions').filter(q => q.set_id === id).length]).toEqual([201, id, 1, 8])
    expect((await post({ action: 'start', key: 'a1', again: 'yes' })).status).toBe(400)
  })

  it('an answer that comes back to an item cancelled meanwhile is not kept, and says where its cost went; a pasted one says nothing was spent', async () => {
    const job = await start('a1')
    state.aiAnswers.push(goodAnswer(await promptOf(job), 'a1'))
    state.onAi = () => { jobs()[0].state = 'cancelled' }
    const r = await post({ action: 'step', job })
    expect([r.status, r.json, jobs()[0].cost_micros, setsOf().length]).toEqual([409, { error: W.makingLost }, costMicros(1000, 500), 0])
    const second = await start('a1')
    const bad = goodAnswer(await promptOf(second), 'a1', o => { o.assessment.questions = o.assessment.questions.slice(0, 2) })
    let updates = 0
    db.onWrite = (mode, name) => { if (mode === 'update' && name === 'production_jobs' && ++updates === 2) (jobs().find(j => j.id === second) as Row).state = 'cancelled' }
    const paste = await post({ action: 'answer', job: second, text: bad })
    expect([paste.status, paste.json, state.aiCalls.length]).toEqual([409, { error: W.pasteLost }, 1])
  })

  it('a draft of an EARLIER design is not this design\'s item: the item is still to make, and is made beside it', async () => {
    table('question_sets').push({ id: 'earlier', course_id: courseId, design_version: 0, item_key: 'a1', status: 'draft', title: 'Old', quality_score: 80, updated_at: '2026-12-01T00:00:00Z' })
    expect((await itemsOf())[0]).toMatchObject({ state: 'ready', questions: 0 })
    expect((await make('a1')).status).toBe(201)
    expect(setsOf().map(x => [x.id === 'earlier', x.design_version])).toEqual([[true, 0], [false, 1]])
    expect((await read('&key=a1')).json.title).toBe(ITEMS[0].title)
  })

  it('a published item is never made again here', async () => {
    await make('a1')
    setsOf()[0].status = 'published'
    expect([(await post({ action: 'start', key: 'a1', again: true })).json, jobs().filter(j => j.state === 'running').length]).toEqual([{ error: W.published }, 0])
    expect((await itemsOf())[0].state).toBe('published')
    expect((await post({ action: 'remove', key: 'a1' })).json).toEqual({ error: W.notMade })
  })

  it('a lesson written again after an item was started ends that making: nothing is asked, and no kept item is changed', async () => {
    await make('a3')
    const job = await start('a1')
    const article = table('articles').find(x => String(x.slug).endsWith('-l2')) as Row
    ;(((article.content_blocks as Row).sections as Row[])[0].blocks as Row[])[0].text = 'Lesson 2 now teaches something else for Harbour Tiles.'
    ;(jobs().find(j => j.id === job) as Row).cost_micros = 120000
    const s = (await read()).json
    // What the record cost when it was paid, whatever the prices are today.
    expect([s.making, s.stale, s.staleCost]).toEqual([null, true, '$0.12'])
    const r = await post({ action: 'step', job })
    expect([r.status, r.json, jobs()[1].state, state.aiCalls.length, setsOf().length]).toEqual([409, { error: W.itemChanged }, 'cancelled', 0, 1])
    // A new start is of the lesson as it reads now.
    expect(await promptOf(await start('a1'))).toContain('| Lesson 2 now teaches something else for Harbour Tiles.')
  })

  it('a kept item that one of its lessons has outlived is said on the page: a lesson written again later, or taken away', async () => {
    await make('a3')
    setsOf()[0].updated_at = '2026-12-27T10:00:00Z'
    for (const a of table('articles')) a.updated_at = '2026-12-27T09:00:00Z'
    expect((await itemsOf())[2]).toMatchObject({ state: 'made', old: false })
    ;(table('articles').find(x => String(x.slug).endsWith('-l8')) as Row).updated_at = '2026-12-27T11:00:00Z'
    expect((await itemsOf())[2]).toMatchObject({ state: 'made', old: true })
    ;(table('articles').find(x => String(x.slug).endsWith('-l8')) as Row).updated_at = '2026-12-27T09:00:00Z'
    expect((await plannerClient(db).rpc('course_lesson_remove', { p_course: courseId, p_key: 'l8' })).error).toBeNull()
    expect((await itemsOf())[2]).toMatchObject({ state: 'made', old: true, missing: [`Lesson 8: ${DESIGN.lessons[7].title}`] })
  })

  // FINDINGS NZZZZZZZG (5): a button is never on when its press must fail — the list says what stops an item BEFORE the press.
  it('the list says before a press whether an item can be made, and names what stops it', async () => {
    expect((await itemsOf()).map(i => [i.state, i.blocked])).toEqual([['ready', ''], ['ready', ''], ['ready', '']])
    await make('a3')
    expect((await itemsOf())[2]).toMatchObject({ state: 'made', blocked: '' })
    expect((await plannerClient(db).rpc('course_lesson_remove', { p_course: courseId, p_key: 'l8' })).error).toBeNull()
    const stopped = W.blockedLessons([`Lesson 8: ${DESIGN.lessons[7].title}`])
    expect((await itemsOf())[2]).toMatchObject({ state: 'made', old: true, blocked: stopped })
    expect(stopped).toBe(`It cannot be made again until these lessons are written (stage 4): Lesson 8: ${DESIGN.lessons[7].title}.`)
    // The press says the same thing, in its own sentence.
    expect((await post({ action: 'start', key: 'a3', again: true })).status).toBe(409)
    // A published item is never made again: it has no button to explain.
    setsOf()[0].status = 'published'
    expect((await itemsOf())[2]).toMatchObject({ state: 'published', blocked: '' })
    const handler = readFileSync(join(process.cwd(), 'lib/course-assessments/http.ts'), 'utf8')
    expect(handler).toContain("const blockedOf = (made: Extract<Compiled, { ok: false }>): string => (made.why === 'plan' ? W.blockedPlan : made.why === 'lessons' ? W.blockedLessons(made.missing) : made.why === 'date' ? W.blockedDate : W.blockedUnread)")
    // The item the outside way starts by itself is the first one that CAN be made.
    expect(handler).toContain("const nextItem = items.find(i => i.state === 'ready' && i.blocked === '')")
  })

  // NZZZZZZZH (2): the subjects are read once for the whole list, not once an item.
  it('the list reads the subjects once, however many items it holds', () => {
    const handler = readFileSync(join(process.cwd(), 'lib/course-assessments/http.ts'), 'utf8')
    expect(handler).toContain('async function compiledItem(c: Course, key: unknown, fixed: { date: string | null } | null, known?: Subjects): Promise<Compiled> {')
    expect(handler).toContain('  const subjects = known ?? await readSubjects()\n')
    expect(handler).toContain('      const subjects = await readSubjects()\n      for (const item of c.items) {')
    expect(handler).toContain("works ? await compiledItem(c, item.key, null, subjects) : ")
    expect(handler).toContain('a design holds at most 12 items of at most 20 questions: 240 rows')
  })

  it('the number of questions of an item is read for this design\'s sets only, within what one request returns', async () => {
    await make('a1')
    const kept = table('questions').filter(q => q.set_id === setsOf()[0].id).length
    expect((await itemsOf())[0].questions).toBe(kept)
    // A draft of an earlier design holds questions of its own: they are not read (the screen never shows them).
    table('question_sets').push({ ...setsOf()[0], id: '0b0b0b0b-0000-4000-8000-000000000001', design_version: 0, slug: 'earlier' })
    for (let i = 0; i < 5; i++) table('questions').push({ id: `0c0c0c0c-0000-4000-8000-00000000000${i}`, set_id: '0b0b0b0b-0000-4000-8000-000000000001' })
    expect((await itemsOf())[0].questions).toBe(kept)
    const handler = readFileSync(join(process.cwd(), 'lib/course-assessments/http.ts'), 'utf8')
    expect(handler).toContain(".in('set_id', shown.map(s => s.id)).limit(1000), 'questions')")
    expect(handler).not.toContain('limit(10000)')
  })

  it('one item is taken away with its part-made answer closed first; a draft only, and only of this design', async () => {
    await make('a3')
    await make('a1')
    const again = await start('a1', true)
    const r = await post({ action: 'remove', key: 'a1' })
    expect([r.status, r.json, setsOf().map(x => x.item_key), jobs().find(j => j.id === again)?.state]).toEqual([200, { removed: 1 }, ['a3'], 'cancelled'])
    expect([(await post({ action: 'remove', key: 'a1' })).json, (await post({ action: 'remove', key: 'a9' })).json, (await post({ action: 'remove' })).status]).toEqual([{ error: W.notMade }, { error: W.notMade }, 400])
  })

  it('all the drafts are taken away only for the number the page showed, earlier designs\' drafts with them; a published set stays', async () => {
    await make('a1'); await make('a2'); await make('a3')
    table('question_sets').push({ id: 'earlier', course_id: courseId, design_version: 0, item_key: 'a1', status: 'draft', title: 'Old', updated_at: '2026-12-01T00:00:00Z' }, { id: 'other-course', course_id: 'another', design_version: 1, item_key: 'a1', status: 'draft', title: 'Other' })
    setsOf().find(s => s.item_key === 'a2' && s.design_version === 1)!.status = 'published'
    const s = (await read()).json
    expect([s.made, s.drafts, s.earlier]).toEqual([3, 3, 1])
    expect((await post({ action: 'clear', drafts: 2 })).json).toEqual({ error: W.clearCount })
    const running = await start('a1', true)
    const r = await post({ action: 'clear', drafts: 3 })
    expect([r.status, r.json, setsOf().map(x => [x.item_key, x.status]), table('question_sets').some(x => x.id === 'other-course'), jobs().find(j => j.id === running)?.state]).toEqual([200, { removed: 3 }, [['a2', 'published']], true, 'cancelled'])
    expect((await post({ action: 'clear', drafts: 0 })).json).toEqual({ error: W.clearCount })
  })

  it('CS4: made from a plan that can no longer be used, they can still be read and taken away, and none is made', async () => {
    await make('a1'); await start('a2'); for (const plan of table('course_plans')) (plan.brief as Row).level = 'a-level-that-was-removed'
    const s = await read()
    expect([s.status, s.json.drafts, s.json.making, (s.json.items as { state: string; blocked: string }[]).map(i => [i.state, i.blocked])]).toEqual([200, 1, null, [['made', W.blockedPlan], ['ready', W.blockedPlan], ['ready', W.blockedPlan]]])
    expect((await read('&key=a1')).status).toBe(200)
    expect((await post({ action: 'start', key: 'a3' })).json.error).toBe(PW.planBroken)
    expect((await post({ action: 'clear', drafts: 1 })).json).toEqual({ removed: 1 })
  })

  it('a course that still holds assessments is not deleted, and the planner says where to take them away', async () => {
    await make('a1')
    await plannerClient(db).rpc('course_lessons_clear', { p_course: courseId })
    const r = await send(handleCourses, 'DELETE', { courseId })
    expect([r.status, r.json, table('courses').length]).toEqual([409, { error: PW.holdsAssessments }, 1])
    expect(db.rpcs.some(x => x.fn === 'course_plan_delete')).toBe(false)
    expect(PW.holdsAssessments).toBe('This planned course holds assessments, so it cannot be deleted yet. Take them away first (stage 5, “Take all the assessments away”). Nothing was deleted.')
    await post({ action: 'clear', drafts: 1 })
    // (A course without an approved design's lessons can still be read by stage 5 to clear it: the design stands.)
    expect((await send(handleCourses, 'DELETE', { courseId })).json).toEqual({ success: true })
  })

  it('the shared store touches a RUNNING record only: a making that is done is not cancelled, kept or held', async () => {
    const store = makingStore('course assessments', { lost: 'lost', pasteLost: 'paste lost', gone: 'gone', busy: 'busy', over: 'over' })
    const job = await start('a1')
    const row = jobs()[0]
    const mine = `busy.0.${Math.floor(Date.now() / 1000)}`
    Object.assign(row, { state: 'done', error_code: mine })
    await store.cancel(job)
    expect(row.state).toBe('done')
    await expect(store.keep({ id: job, marker: mine }, mine, { x: 1 })).rejects.toMatchObject({ status: 409, error: 'lost' })
    await expect(store.keep({ id: job, marker: mine }, mine, { x: 1 }, true)).rejects.toMatchObject({ status: 409, error: 'paste lost' })
    await expect(store.hold({ id: job, marker: mine }, mine, { x: 1 })).rejects.toMatchObject({ status: 409, error: 'gone' })
    expect([row.state, row.error_code, makingOf(row).kind]).toEqual(['done', mine, 'assessment'])
  })

  it('reads only the fields it names, and refuses anything else', async () => {
    const job = await start('a1')
    for (const body of [{ action: 'start', key: 'a1', extra: 1 }, { action: 'step', job, text: 'x' }, { action: 'answer', job }, { action: 'clear' }, { action: 'dance', job }, { action: 'step', job: 'not-an-id' }]) {
      expect((await post(body)).status).toBeGreaterThanOrEqual(400)
    }
    expect((await send(handleAssessments, 'PUT', { courseId })).status).toBe(400)
    expect(state.aiCalls.length).toBe(0)
  })
})

describe('the tool is wired as the lessons tool is', () => {
  const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
  const handler = source('lib/course-assessments/http.ts')

  it('its route checks the session before the handler, on the server, with the lessons route\'s own time', () => {
    const api = join(process.cwd(), 'app/api')
    const admin = readdirSync(api).find(name => existsSync(join(api, name, 'course-planner/lessons/route.ts'))) as string
    const route = readFileSync(join(api, admin, 'course-planner/assessments/route.ts'), 'utf8')
    expect(route).toContain("import { handleAssessments } from '@/lib/course-assessments/http'")
    expect((route.match(/if \(!\(await isAuthenticated\(req\)\)\) return signedOutResponse\(\)\n  return handleAssessments\(req\)/g) ?? []).length).toBe(2)
    expect(route).toContain("export const runtime = 'nodejs'\nexport const maxDuration = 300\nexport const dynamic = 'force-dynamic'")
    expect(route.replace(/Assessments|assessments/g, 'Lessons').split('\n').filter(l => !l.startsWith('//'))).toEqual(readFileSync(join(api, admin, 'course-planner/lessons/route.ts'), 'utf8').replace(/lessons/g, 'Lessons').split('\n').filter(l => !l.startsWith('//')))
  })

  it('saves through the ONE database function, passes no cost, and keeps its records through the shared store', () => {
    expect(handler).toContain("id = await call('course_assessment_store', { p_course: courseId, p_version: c.design.version, p_key: m.key, p_set: made.lessonsAt === '' ? kept.set : { ...kept.set, lessons_at: made.lessonsAt }, p_case: kept.case, p_questions: kept.questions, p_job: job.id, p_claim: mine, p_steps: [{ ...m, tries: 0, problems: [] }] }, 'save an assessment', W.saveRefused)")
    expect(handler).toContain("const store = makingStore('course assessments', { lost: W.makingLost, pasteLost: W.pasteLost, gone: W.makingGone, busy: W.stepBusy, over: W.makingOver })")
    expect(handler).not.toMatch(/p_paid|p_cost|cost_micros:/)
    expect((handler.match(/\.from\('production_jobs'\)\.(update|delete)/g) ?? []).length).toBe(0)
    expect((handler.match(/\.from\('question_sets'\)\.(insert|update)/g) ?? []).length).toBe(0)
    expect(handler).toContain("let q = db().from('question_sets').delete().eq('course_id', courseId).eq('status', 'draft')")
  })

  it('a tax item takes the newest date of its own lessons, fixed when it starts, and is not started without one', () => {
    expect(handler).toContain('  const date = fixed ? fixed.date : tax ? itemDateOf(kept.map(k => k.date)) : null\n  if (!fixed && tax && date === null) return { ok: false, why: \'date\', missing: [] }\n')
    expect(W.noDate).toContain('Nothing was started and nothing was spent.')
  })

  it('every sentence says what happened and what was not done, in plain words', () => {
    // FINDINGS NZZZZZZZG (7c, 7d, 7e): a sentence never names a cause that may not be the cause.
    expect(W.saveRefused).toBe('The item passed its checks but could not be saved as it was made: the course, its design or its lessons may have changed meanwhile, or the answer is set out in a way that cannot be kept. Reload the page: if the item is not shown as made, nothing was saved — make it again.')
    expect(W.aiFailed).toBe('The AI gave no answer that could be used, or did not answer in time. The provider may still have charged for the request. Nothing was saved, and every item already made is kept. Try this item again if the button to continue is on; if it is off, the line beside it says why.')
    expect(W.stateOld(true)).toBe('One of its lessons was written again or taken away after this item was made. Make it again.')
    expect(W.stateOld(false)).toBe('One of its lessons was written again or taken away after this item was made.')
    expect(W.blockedDate).toBe('It cannot be made yet: this is a tax course, and none of this item’s lessons states the date its rates and rules are as at. Write those lessons again (stage 4).')
    for (const s of [W.makingGone, W.aiNoKey, W.lessonsMissing(['Lesson 1: T']), W.noDate]) expect(s).toMatch(/[Nn]othing was (asked|started)/)
    expect(W.makingLost).toContain('If the platform’s AI answered, what that answer cost is in the course’s costs')
    expect(W.pasteLost).toContain('The platform’s AI was not asked and nothing was spent')
    expect(W.waitsDesign(9)).toContain('their 9 requests (three times the number of its items)')
    for (const s of Object.values(W)) if (typeof s === 'string') expect(s).not.toMatch(/\b(job|record id|rpc|null|undefined|JSON)\b/)
  })
})

describe('a published course', () => {
  it('stands still for every press but "Cancel": refused before anything is asked, spent, closed or saved', async () => {
    await approve()
    db.tables.courses.forEach(c => { if (c.kind === 'planned') c.status = 'published' })
    const kept = () => JSON.stringify([db.tables.courses, db.tables.course_designs, jobs(), db.rpcs]), writes = kept()
    for (const body of [{ action: 'start', key: 'a1' }, { action: 'remove', key: 'a1' }, { action: 'clear', drafts: 0 }, { action: 'step', job: courseId }, { action: 'answer', job: courseId, text: 'x' }, { action: 'prompt', job: courseId }]) {
      const r = await post(body)
      expect([body.action, r.status, r.json.error]).toEqual([body.action, 409, PW.standsStill])
    }
    expect([kept(), state.aiCalls.length]).toEqual([writes, 0])
    expect((await post({ action: 'cancel', job: courseId })).json.error).not.toBe(PW.standsStill)
  })
})

it('a delete of drafts that the database refuses because the course was published in that moment says so', () => {
  expect(readFileSync(join(process.cwd(), 'lib/course-assessments/http.ts'), 'utf8')).toContain('    if (errorCode(error) === COURSE_STANDS_STILL) throw new Refusal(409, PW.standsStill)\n    throw new Refusal(500, W.somethingWrong)')
})
