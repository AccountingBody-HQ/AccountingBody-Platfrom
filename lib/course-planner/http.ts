// The Course Planner's admin API handlers (the planner release, B2). Each
// checks the session first, reads its body field by field and rebuilds the
// brief from the database; nothing the browser sends is trusted as a prompt.
// EVERY write of a planned course, its plan, its designs and its sources goes
// through one of the database functions of migrations/0062_course_planner.sql
// (each is one transaction), and each database code is answered with one of
// the planner's own sentences — never with the database's words.
// A design is made in steps (lib/content-engine/design-steps.ts) and the
// making is KEPT ON THE SERVER (lib/course-planner/making.ts): the browser
// only says "start" and "next step"; each call asks the AI at most once,
// checks the answer before it is kept, and the last call joins the steps,
// runs the ONE design gate and saves only a design that passes.
import { NextResponse, type NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { compilePrompt, courseSizeOf, extractJson, isCompiled } from '@/lib/content-engine'
import type { CompiledPrompt, Finding } from '@/lib/content-engine'
import { askAi } from '@/lib/content-studio/ai'
import { PRICE_INPUT_USD_PER_MTOK, PRICE_OUTPUT_USD_PER_MTOK } from '@/lib/content-studio/config'
import { estimateUsd, formatUsd } from '@/lib/content-studio/cost'
import { COURSE_KIND_PLANNED, COURSE_SYSTEM_REFUSED, COURSE_SYSTEM_STOP } from '@/lib/course-kinds'
import { checkRead } from '@/lib/db-check'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { readSubjects } from '@/lib/subjects'
import { getServerSupabase } from '@/lib/supabase-server'
import {
  accepted, asked, dueOf, frameFaults, isCurrent, joinOf, newMaking, progressOf, promptOf, readMaking, redoOf, redone, rejected, spent, stepFaults,
  type Making,
} from './making'
import { PLAN_LIMITS, choicesOfPlan, designBriefOf, isCourseSlug, parsePlanChoices, planBriefOf, slugOfTitle, type PlanChoices, type PlanSource } from './plan'
import { RESEARCH_MAX_NAMED, RESEARCH_NAMED_CHARS, askAiWithSearch, proposalsOf, researchEstimateUsd, researchPromptText } from './research'
import { PLANNER_WORDING as W } from './wording'

export const MAX_BODY_CHARS = 20000
/** The answer room of one step of a design: a frame, or about ten lessons. */
export const DESIGN_STEP_MAX_TOKENS = 8000
const JOB_KIND = 'course-design'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const UNIQUE_REFUSED = '23505'

type Body = Record<string, unknown>
type Row = Record<string, unknown>

function reply(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

/** An expected refusal with its own answer; never reported. */
class Refusal extends Error {
  constructor(readonly status: number, readonly error: string, readonly extra: Body = {}) {
    super('course planner: refused')
    this.name = 'Refusal'
  }
}
const bad = () => new Refusal(400, W.somethingWrong)

async function guarded(req: NextRequest, run: () => Promise<NextResponse>): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  try {
    return await run()
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.error, ...error.extra }, error.status)
    reportServerError('admin course planner request failed', error, { area: 'admin' })
    return reply({ error: W.somethingWrong }, 500)
  }
}

function isRecord(value: unknown): value is Body {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readBody(req: NextRequest): Promise<Body> {
  const raw = await req.text()
  if (raw.length > MAX_BODY_CHARS) throw bad()
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw bad()
  }
  if (!isRecord(value)) throw bad()
  return value
}

function onlyFields(body: Body, fields: readonly string[], optional: readonly string[] = []): void {
  for (const key of Object.keys(body)) if (!fields.includes(key) && !optional.includes(key)) throw bad()
  for (const key of fields) if (!(key in body)) throw bad()
}

function courseIdOf(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw bad()
  return value
}

const db = () => getServerSupabase('admin')

/** The answer to a database code of one of the course system's functions. */
function refusedBy(code: string, onRefused: string = W.refused): Refusal {
  if (code === UNIQUE_REFUSED) return new Refusal(409, W.addressTaken)
  if (code === COURSE_SYSTEM_REFUSED || code === COURSE_SYSTEM_STOP) return new Refusal(409, onRefused)
  return new Refusal(500, W.somethingWrong)
}

async function call(fn: string, args: Body, label: string, onRefused?: string): Promise<unknown> {
  const { data, error } = await db().rpc(fn, args)
  if (error) {
    const code = errorCode(error)
    console.error(`course planner: ${label} failed`, code)
    throw refusedBy(code, onRefused)
  }
  return data
}

// ── Reading a planned course ───────────────────────────────────────────────

interface SourceView { id: string; title: string; publisher: string | null; address: string | null; readOn: string; note: string | null }
interface Planned { course: Row; choices: PlanChoices; sources: SourceView[] }

async function readPlanned(courseId: string): Promise<Planned> {
  const supabase = db()
  const course = checkRead(await supabase.from('courses').select('id, title, slug, description, level, status, kind, updated_at').eq('id', courseId).eq('kind', COURSE_KIND_PLANNED).maybeSingle(), 'course planner: course')
  if (!course.ok) throw new Refusal(500, W.somethingWrong)
  if (!course.data) throw new Refusal(404, W.notFound)
  const plan = checkRead(await supabase.from('course_plans').select('brief').eq('course_id', courseId).maybeSingle(), 'course planner: plan')
  if (!plan.ok) throw new Refusal(500, W.somethingWrong)
  const choices = plan.data ? choicesOfPlan(course.data as Row, (plan.data as Row).brief, await readSubjects()) : null
  if (!choices) throw new Refusal(500, W.somethingWrong)
  const uses = checkRead(await supabase.from('course_sources').select('source_id, added_at').eq('course_id', courseId).order('added_at', { ascending: true }).limit(50), 'course planner: source uses')
  if (!uses.ok) throw new Refusal(500, W.somethingWrong)
  const ids = ((uses.data ?? []) as Row[]).map(u => String(u.source_id))
  let sources: SourceView[] = []
  if (ids.length) {
    const rows = checkRead(await supabase.from('content_sources').select('id, title, publisher, address, read_on, passage').in('id', ids), 'course planner: sources')
    if (!rows.ok) throw new Refusal(500, W.somethingWrong)
    const byId = new Map(((rows.data ?? []) as Row[]).map(r => [String(r.id), r]))
    sources = ids.flatMap(id => {
      const r = byId.get(id)
      return r ? [{ id, title: String(r.title), publisher: typeof r.publisher === 'string' ? r.publisher : null, address: typeof r.address === 'string' ? r.address : null, readOn: String(r.read_on), note: typeof r.passage === 'string' ? r.passage : null }] : []
    })
  }
  return { course: course.data as Row, choices, sources }
}

const planSources = (sources: readonly SourceView[]): PlanSource[] => sources.map(s => ({ title: s.title, publisher: s.publisher, readOn: s.readOn, passage: s.note }))

async function compiledFor(p: Planned): Promise<CompiledPrompt> {
  const made = designBriefOf(p.choices, planSources(p.sources), await readSubjects())
  if (!made.ok) throw new Refusal(500, W.somethingWrong)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Refusal(500, W.somethingWrong)
  return compiled
}

/** The most a whole design can cost: the frame and every lesson step the largest plan of this size needs, each with its full answer room. */
export function designEstimateUsd(promptChars: number, maxLessons: number): number {
  const lessonSteps = Math.ceil(maxLessons / 10) + 1
  const inputs = [promptChars + 1500, ...Array.from({ length: lessonSteps }, () => promptChars + 30000)]
  return estimateUsd(inputs, DESIGN_STEP_MAX_TOKENS)
}

async function designsOf(courseId: string): Promise<{ versions: Row[]; newest: Row | null }> {
  const supabase = db()
  const list = checkRead(await supabase.from('course_designs').select('version, state, approved_at, created_at').eq('course_id', courseId).order('version', { ascending: false }).limit(20), 'course planner: designs')
  if (!list.ok) throw new Refusal(500, W.somethingWrong)
  const versions = (list.data ?? []) as Row[]
  if (versions.length === 0) return { versions, newest: null }
  const newest = checkRead(await supabase.from('course_designs').select('version, state, design').eq('course_id', courseId).eq('version', versions[0].version as number).maybeSingle(), 'course planner: newest design')
  if (!newest.ok) throw new Refusal(500, W.somethingWrong)
  return { versions, newest: (newest.data as Row | null) ?? null }
}

// ── Courses: list, one, make, change, delete ───────────────────────────────

export async function handleCourses(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    if (req.method === 'GET') {
      const id = req.nextUrl.searchParams.get('id')
      if (id === null) {
        const rows = checkRead(await db().from('courses').select('id, title, slug, updated_at').eq('kind', COURSE_KIND_PLANNED).order('updated_at', { ascending: false }).limit(200), 'course planner: courses')
        if (!rows.ok) throw new Refusal(500, W.somethingWrong)
        return reply({ courses: rows.data ?? [] })
      }
      const p = await readPlanned(courseIdOf(id))
      const compiled = await compiledFor(p)
      const designs = await designsOf(String(p.course.id))
      const running = await runningJob(String(p.course.id))
      return reply({
        course: { id: p.course.id, title: p.course.title, slug: p.course.slug, updatedAt: p.course.updated_at },
        choices: p.choices,
        sources: p.sources,
        designs: designs.versions,
        design: designs.newest,
        // A design that is being made and can be continued (null when none is, or when the plan changed since).
        making: running && isCurrent(running.making, compiled) ? { job: running.id, ...progressOf(running.making, compiled) } : null,
        estimates: {
          design: formatUsd(designEstimateUsd(compiled.text.length, courseSizeOf(compiled.brief).lessons.max)),
          research: formatUsd(researchEstimateUsd(researchPromptText(p.choices, []).length + RESEARCH_MAX_NAMED * RESEARCH_NAMED_CHARS)),
        },
      })
    }
    const body = await readBody(req)
    const subjects = await readSubjects()
    if (req.method === 'POST') {
      const parsed = parsePlanChoices(body, subjects)
      if (!parsed.ok) throw new Refusal(400, parsed.message)
      const slug = body.slug === undefined || body.slug === '' ? slugOfTitle(parsed.choices.title) : body.slug
      if (!isCourseSlug(slug)) throw new Refusal(400, W.addressNeeded)
      const id = await call('course_plan_create', { p_title: parsed.choices.title, p_slug: slug, p_description: parsed.choices.description || null, p_level: parsed.choices.difficulty, p_brief: planBriefOf(parsed.choices) }, 'make a planned course')
      return reply({ id, slug }, 201)
    }
    if (req.method === 'PATCH') {
      const courseId = courseIdOf(body.courseId)
      const parsed = parsePlanChoices(body, subjects)
      if (!parsed.ok) throw new Refusal(400, parsed.message)
      await readPlanned(courseId)
      await call('course_plan_update', { p_course: courseId, p_title: parsed.choices.title, p_description: parsed.choices.description || null, p_level: parsed.choices.difficulty, p_brief: planBriefOf(parsed.choices) }, 'change a planned course')
      return reply({ success: true })
    }
    if (req.method === 'DELETE') {
      onlyFields(body, ['courseId'])
      const courseId = courseIdOf(body.courseId)
      await readPlanned(courseId)
      await call('course_plan_delete', { p_course: courseId }, 'delete a planned course', W.holdsLessons)
      return reply({ success: true })
    }
    throw bad()
  })
}

// ── Sources: add, remove ───────────────────────────────────────────────────

function sourceText(value: unknown, max: number): string {
  if (typeof value !== 'string') throw new Refusal(400, W.sourceNeeded)
  const text = value.trim().replace(/\s+/g, ' ')
  if (text === '' || text.length > max) throw new Refusal(400, W.sourceNeeded)
  return text
}

export async function handleSources(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    const body = await readBody(req)
    const courseId = courseIdOf(body.courseId)
    if (req.method === 'POST') {
      onlyFields(body, ['courseId', 'title', 'publisher', 'note'], ['address'])
      const title = sourceText(body.title, 500)
      const publisher = sourceText(body.publisher, 300)
      const note = sourceText(body.note, 4000)
      const address = body.address === undefined || body.address === null || body.address === '' ? null : body.address
      if (address !== null && (typeof address !== 'string' || !/^https:\/\/[^\s<>"']{4,1990}$/.test(address))) throw new Refusal(400, W.sourceAddress)
      const p = await readPlanned(courseId)
      if (p.sources.length >= PLAN_LIMITS.sources && !p.sources.some(s => address !== null && s.address === address)) throw new Refusal(409, W.tooManySources)
      const id = await call('course_source_add', { p_course: courseId, p_title: title, p_publisher: publisher, p_address: address, p_read_on: new Date().toISOString().slice(0, 10), p_passage: note, p_used_for: null }, 'add a source')
      return reply({ id }, 201)
    }
    if (req.method === 'DELETE') {
      onlyFields(body, ['courseId', 'sourceId'])
      const sourceId = courseIdOf(body.sourceId)
      await readPlanned(courseId)
      await call('course_source_remove', { p_course: courseId, p_source: sourceId }, 'remove a source')
      return reply({ success: true })
    }
    throw bad()
  })
}

// ── Research: the machine finds sources; nothing is saved here ──────────────

export async function handleResearch(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    const body = await readBody(req)
    onlyFields(body, ['courseId'], ['named'])
    const named = body.named === undefined ? [] : body.named
    if (!Array.isArray(named) || named.length > RESEARCH_MAX_NAMED || !named.every(n => typeof n === 'string' && n.trim() !== '' && n.length <= RESEARCH_NAMED_CHARS)) throw bad()
    const p = await readPlanned(courseIdOf(body.courseId))
    const answer = await askAiWithSearch(researchPromptText(p.choices, named as string[]))
    if (!answer.ok) return reply({ error: W.aiFailed }, 502)
    const kept = new Set(p.sources.map(s => s.address).filter(Boolean))
    return reply({ proposals: proposalsOf(answer.text).filter(s => !kept.has(s.address)), searches: answer.searches })
  })
}

// ── A design: start, one step a call (kept on the server), cancel; approve ──

interface Job { id: string; state: string; making: Making }

/** The cost in millionths of a dollar, from the tokens the AI reported. */
export function costMicros(inputTokens: number, outputTokens: number): number {
  return Math.round(inputTokens * PRICE_INPUT_USD_PER_MTOK + outputTokens * PRICE_OUTPUT_USD_PER_MTOK)
}

function jobOf(row: Row | null): Job | null {
  const making = row ? readMaking(row.steps) : null
  return row && making ? { id: String(row.id), state: String(row.state), making } : null
}

async function readJob(courseId: string, jobId: string): Promise<Job> {
  const row = checkRead(await db().from('production_jobs').select('id, state, steps').eq('id', jobId).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).maybeSingle(), 'course planner: making')
  if (!row.ok) throw new Refusal(500, W.somethingWrong)
  const job = jobOf(row.data as Row | null)
  if (!job) throw new Refusal(409, W.makingOver)
  return job
}

async function runningJob(courseId: string): Promise<Job | null> {
  const rows = checkRead(await db().from('production_jobs').select('id, state, steps').eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).eq('state', 'running').order('created_at', { ascending: false }).limit(1), 'course planner: running making')
  if (!rows.ok) throw new Refusal(500, W.somethingWrong)
  return jobOf((((rows.data ?? []) as Row[])[0]) ?? null)
}

/** Keeps the making in its job record; with `end`, closes the record. The record must still be running. */
async function keep(job: Job, m: Making, end?: 'done' | 'failed' | 'cancelled'): Promise<void> {
  const change: Row = { steps: [m], cost_micros: costMicros(m.inputTokens, m.outputTokens) }
  if (end) { change.state = end; change.finished_at = new Date().toISOString() }
  const { error } = await db().from('production_jobs').update(change).eq('id', job.id).eq('state', 'running')
  if (error) {
    console.error('course planner: the making was not kept', errorCode(error))
    throw new Refusal(500, W.somethingWrong)
  }
}

const shown = (findings: readonly Finding[]) => findings.map(f => ({ message: f.message, path: f.path ?? '' }))

export async function handleDesign(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    const body = await readBody(req)
    const courseId = courseIdOf(body.courseId)
    const action = body.action
    if (action === 'approve') {
      onlyFields(body, ['courseId', 'action', 'version'])
      if (typeof body.version !== 'number' || !Number.isInteger(body.version) || body.version < 1 || body.version > 500) throw bad()
      await readPlanned(courseId)
      await call('course_design_approve', { p_course: courseId, p_version: body.version }, 'approve a design', W.notDraft)
      return reply({ success: true })
    }
    const p = await readPlanned(courseId)
    const compiled = await compiledFor(p)

    if (action === 'start') {
      onlyFields(body, ['courseId', 'action'])
      // One making at a time: an unfinished one is cleared (its finished ones stay: they hold what each design cost).
      const cleared = await db().from('production_jobs').delete().eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).neq('state', 'done')
      if (cleared.error) {
        console.error('course planner: the earlier making was not cleared', errorCode(cleared.error))
        throw new Refusal(500, W.somethingWrong)
      }
      const made = await db().from('production_jobs').insert({ kind: JOB_KIND, state: 'running', subject_kind: 'course', subject_id: courseId, steps: [newMaking(compiled)], started_at: new Date().toISOString() }).select('id').single()
      if (made.error || !made.data) {
        console.error('course planner: the making was not started', made.error ? errorCode(made.error) : 'no row')
        throw new Refusal(500, W.somethingWrong)
      }
      return reply({ job: (made.data as Row).id, state: 'running', done: 0, total: null }, 201)
    }

    onlyFields(body, ['courseId', 'action', 'job'])
    const job = await readJob(courseId, courseIdOf(body.job))
    if (job.state !== 'running') throw new Refusal(409, W.makingOver)

    if (action === 'cancel') {
      await keep(job, job.making, 'cancelled')
      return reply({ success: true })
    }
    if (action !== 'step') throw bad()

    let m = job.making
    if (!isCurrent(m, compiled)) {
      await keep(job, m, 'cancelled')
      throw new Refusal(409, W.planChanged)
    }
    const due = dueOf(m, compiled)
    if (due.kind === 'broken' || spent(m)) {
      await keep(job, m, 'failed')
      return reply({ state: 'failed', error: W.gaveUp, problems: m.problems }, 422)
    }

    if (due.kind === 'join') {
      const joined = joinOf(m, compiled)
      if (joined.errors.length) {
        const redo = redoOf(joined.errors, due.plan)
        if (!redo) {
          await keep(job, m, 'failed')
          return reply({ state: 'failed', error: W.designRefused, errors: shown(joined.errors), warnings: shown(joined.warnings) }, 422)
        }
        m = redone(m, redo)
        await keep(job, m)
        return reply({ state: 'running', ...progressOf(m, compiled), retry: true, problems: m.problems })
      }
      const version = await call('course_design_save', { p_course: courseId, p_design: joined.value }, 'save a design')
      // The design is saved. Closing the making's record (what it cost, and which prompt text made which version) is best effort.
      const closed = await db().from('production_jobs').update({ steps: [{ ...m, version }], state: 'done', finished_at: new Date().toISOString() }).eq('id', job.id).eq('state', 'running')
      if (closed.error) console.error('course planner: the making was not closed', errorCode(closed.error))
      return reply({ state: 'saved', version, warnings: shown(joined.warnings), words: joined.words }, 201)
    }

    // The frame, or one lesson step: ONE request to the AI; its answer is kept only when it stands its checks.
    const answer = await askAi(promptOf(m, compiled, due), DESIGN_STEP_MAX_TOKENS)
    if (!answer.ok) {
      m = asked(m, null, null)
      await keep(job, m)
      return reply({ state: 'running', ...progressOf(m, compiled), error: W.aiFailedStep }, 502)
    }
    m = asked(m, answer.inputTokens, answer.outputTokens)
    const value = extractJson(answer.text).value
    const faults = due.kind === 'frame' ? frameFaults(value, compiled) : stepFaults(value, due.plan.steps[due.index], due.plan, m.lessons)
    if (faults.length) {
      m = rejected(m, faults)
      if (spent(m)) {
        await keep(job, m, 'failed')
        return reply({ state: 'failed', error: W.gaveUp, problems: m.problems }, 422)
      }
      await keep(job, m)
      return reply({ state: 'running', ...progressOf(m, compiled), retry: true, problems: m.problems })
    }
    m = accepted(m, due, value)
    await keep(job, m)
    return reply({ state: 'running', ...progressOf(m, compiled), retry: false })
  })
}
