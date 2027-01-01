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
import { CUT_BEFORE_A_WORD, because, cutProblem } from '@/lib/ai-why'
import { askAi } from '@/lib/content-studio/ai'
import { MAX_ANSWER_CHARS } from '@/lib/content-studio/config'
import { type ModelPrices, WRITER_PRICES, estimateUsd, formatUsd } from '@/lib/content-studio/cost'
import { COURSE_KIND_PLANNED, COURSE_STANDS_STILL, COURSE_SYSTEM_REFUSED, COURSE_SYSTEM_STOP } from '@/lib/course-kinds'
import { chaptersLive } from '@/lib/course-parts'
import { checkRead } from '@/lib/db-check'
import { errorCode } from '@/lib/recycle-bin'
import { notAnswered } from '@/lib/course-build'
import { costAdded } from '@/lib/course-money'
import { deleteCourseFile } from '@/lib/podcast/store'
import { reportServerError } from '@/lib/report-error'
import { readSubjects } from '@/lib/subjects'
import { getServerSupabase } from '@/lib/supabase-server'
import {
  CUT_OFF_PROBLEM, accepted, answered, counted, uncounted, causeOf, cutOff, dueOf, emptied, frameFaults, isCurrent, joinOf, joinsSpent, newMaking, otherStepOf, pasted, progressOf, promptOf, readMaking, redoOf, redone, redoneOutside, refusedPaste, unpaid,
  rejected, spent, stepFaults, stepGateFaults, wordFaults, MAKING_LIMITS, type Making,
} from './making'
import { PLAN_LIMITS, choicesOfPlan, designBriefOf, isCourseSlug, parsePlanChoices, planBriefOf, slugOfTitle, type PlanChoices, type PlanSource } from './plan'
import { RESEARCH_MAX_NAMED, RESEARCH_NAMED_CHARS, SEARCH_PRICE_USD_PER_1000, askAiWithSearch, proposalsOf, readProposals, researchEstimateUsd, researchPromptText } from './research'
import { PLANNER_WORDING as W } from './wording'

export const MAX_BODY_CHARS = 20000
/** The answer room of one step of a design: a frame, or about ten lessons. */
export const DESIGN_STEP_MAX_TOKENS = 16000
const JOB_KIND = 'course-design'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const UNIQUE_REFUSED = '23505'

type Body = Record<string, unknown>
type Row = Record<string, unknown>

export function reply(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

/** An expected refusal with its own answer; never reported. */
export class Refusal extends Error {
  constructor(readonly status: number, readonly error: string, readonly extra: Body = {}) {
    super('course planner: refused')
    this.name = 'Refusal'
  }
}
export const bad = () => new Refusal(400, W.somethingWrong)

export async function guarded(req: NextRequest, run: () => Promise<NextResponse>): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return served(run)
}
/**
 * TD1A: the answering half of `guarded`, WITHOUT the sign-in check: a refusal gets its own sentence, anything else is
 * reported and answered with the fixed one. ONLY the adviser's door may use it (lib/adviser-door/door.ts), after it has
 * checked its own pass; every screen's route goes through `guarded`. A test holds that nothing else names it.
 */
export async function served(run: () => Promise<NextResponse>): Promise<NextResponse> {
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

export async function readBody(req: NextRequest, most: number = MAX_BODY_CHARS): Promise<Body> {
  const raw = await req.text()
  if (raw.length > most) throw bad()
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw bad()
  }
  if (!isRecord(value)) throw bad()
  return value
}

export function onlyFields(body: Body, fields: readonly string[], optional: readonly string[] = []): void {
  for (const key of Object.keys(body)) if (!fields.includes(key) && !optional.includes(key)) throw bad()
  for (const key of fields) if (!(key in body)) throw bad()
}

export function courseIdOf(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw bad()
  return value
}

export const db = () => getServerSupabase('admin')

/** The answer to a database code of one of the course system's functions. */
function refusedBy(code: string, onRefused: string = W.refused, onTaken: string | null = null): Refusal {
  // A unique-key refusal means "this address is taken" only where a course is made; elsewhere it is not said as that.
  if (code === UNIQUE_REFUSED) return onTaken ? new Refusal(409, onTaken) : new Refusal(500, W.somethingWrong)
  // Whatever was asked for: a live course is changed only after it is taken back.
  if (code === COURSE_STANDS_STILL) return new Refusal(409, W.standsStill)
  if (code === COURSE_SYSTEM_REFUSED || code === COURSE_SYSTEM_STOP) return new Refusal(409, onRefused)
  return new Refusal(500, W.somethingWrong)
}

export async function call(fn: string, args: Body, label: string, onRefused?: string, onTaken: string | null = null): Promise<unknown> {
  const { data, error } = await db().rpc(fn, args)
  if (error) {
    const code = errorCode(error)
    console.error(`course planner: ${label} failed`, code)
    // CS8: no answer is no refusal: what was asked for may stand.
    if (notAnswered(error)) throw new Refusal(504, W.unsure)
    throw refusedBy(code, onRefused, onTaken)
  }
  return data
}

// ── The ONE count of a course's AI requests (release B3b): the database makes it (course_requests, migrations/0065_course_assessments.sql) ──

const whole = (n: unknown): number => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : typeof n === 'string' && /^[0-9]{1,15}$/.test(n) ? Number(n) : 0)

/** One line of the database's count: a kind of making and its design version (a lesson's, an assessment's) or prompt (a design's). */
export interface RequestCount { kind: string; version: number | null; prompt: string | null; makings: number; requests: number; failed: number; unread: number }

/** The course's AI requests as the database counts them, in ONE call. A line that cannot be read is left out. */
export async function courseRequests(courseId: string, somethingWrong: string = W.somethingWrong): Promise<RequestCount[]> {
  let data: unknown
  try {
    data = await call('course_requests', { p_course: courseId }, 'count the requests')
  } catch {
    throw new Refusal(500, somethingWrong)
  }
  return (Array.isArray(data) ? data : []).filter(isRecord).filter(r => typeof r.kind === 'string').map(r => ({
    kind: String(r.kind),
    version: typeof r.version === 'number' ? r.version : null,
    prompt: typeof r.prompt === 'string' ? r.prompt : null,
    makings: whole(r.makings), requests: whole(r.requests), failed: whole(r.failed), unread: whole(r.unread),
  }))
}

/** Of those lines: every request of the course's DESIGN makings that were started with one prompt text (the plan's ceiling is held against them). */
export function requestsByPrompt(lines: readonly RequestCount[], promptSha: string): number {
  return lines.filter(l => l.kind === JOB_KIND && l.prompt === promptSha).reduce((n, l) => n + l.requests, 0)
}

/** Of those lines: the requests and the unanswered ones of ONE kind and design version, and how many records of the kind could not be read (they count nothing). */
export function countedFor(lines: readonly RequestCount[], kind: string, version: number): { requests: number; failed: number; unread: number } {
  const mine = lines.filter(l => l.kind === kind)
  const of = mine.filter(l => l.version === version)
  return { requests: of.reduce((n, l) => n + l.requests, 0), failed: of.reduce((n, l) => n + l.failed, 0), unread: mine.reduce((n, l) => n + l.unread, 0) }
}

// ── Reading a planned course ───────────────────────────────────────────────

export interface SourceView { id: string; title: string; publisher: string | null; address: string | null; readOn: string; note: string | null }
/** `choices` is null when the saved plan can no longer be read (a subject or level that is no longer offered). */
export interface Planned { course: Row; choices: PlanChoices | null; brief: Row; sources: SourceView[] }
type Usable = Planned & { choices: PlanChoices }

/** True while the course holds written lessons (its chapters stand exactly then: migration 0063): its plan and its approved design stand still. */
export async function holdsLessons(courseId: string): Promise<boolean> {
  const rows = checkRead(await db().from('course_chapters').select('id').eq('course_id', courseId).limit(1), 'course planner: chapters')
  if (!rows.ok) throw new Refusal(500, W.somethingWrong)
  return ((rows.data ?? []) as Row[]).length > 0
}

/** CS6: true while a question set is tied to the course: it stops the course's deletion in the database (migration 0065). */
async function holdsAssessments(courseId: string): Promise<boolean> {
  const sets = checkRead(await db().from('question_sets').select('id').eq('course_id', courseId).limit(1), 'course planner: assessment sets')
  if (!sets.ok) throw new Refusal(500, W.somethingWrong)
  return ((sets.data ?? []) as Row[]).length > 0
}

/** The course's plan as choices, or 409 with the planner's sentence: the course can still be opened, changed and deleted. */
export function usable(p: Planned): Usable {
  if (!p.choices) throw new Refusal(409, W.planBroken)
  return p as Usable
}

/** Published whole: nothing of it changes. A course of which some chapters are published is written on behind them (PG2). */
export const isLive = (p: { course: Body }): boolean => chaptersLive(p.course) === Infinity
/** What is asked belongs to a chapter that visitors read: refused before anything is spent. The database refuses it too. */
export function notLive(p: { course: Body }, chapter: number): void {
  if (chapter <= chaptersLive(p.course)) throw new Refusal(409, W.partStands)
}

/** A published course stands still. The database refuses its changes too; asked here first, nothing is spent on an answer that could not be kept. */
export function changeable(p: Planned): void {
  if (isLive(p)) throw new Refusal(409, W.standsStill)
}

export async function readPlanned(courseId: string): Promise<Planned> {
  const supabase = db()
  const course = checkRead(await supabase.from('courses').select('id, title, slug, description, level, status, kind, updated_at, release_chapters, live_chapters').eq('id', courseId).eq('kind', COURSE_KIND_PLANNED).maybeSingle(), 'course planner: course')
  if (!course.ok) throw new Refusal(500, W.somethingWrong)
  if (!course.data) throw new Refusal(404, W.notFound)
  const plan = checkRead(await supabase.from('course_plans').select('brief').eq('course_id', courseId).maybeSingle(), 'course planner: plan')
  if (!plan.ok) throw new Refusal(500, W.somethingWrong)
  const brief = plan.data && typeof (plan.data as Row).brief === 'object' && (plan.data as Row).brief !== null ? (plan.data as Row).brief as Row : {}
  const choices = plan.data ? choicesOfPlan(course.data as Row, brief, await readSubjects()) : null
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
  return { course: course.data as Row, choices, brief, sources }
}

const planSources = (sources: readonly SourceView[]): PlanSource[] => sources.map(s => ({ title: s.title, publisher: s.publisher, readOn: s.readOn, passage: s.note }))

/** The design prompt of these choices and sources, or null when the engine cannot make one from them. Never throws. */
async function compiledOf(choices: PlanChoices, sources: readonly SourceView[]): Promise<CompiledPrompt | null> {
  const made = designBriefOf(choices, planSources(sources), await readSubjects())
  if (!made.ok) return null
  const compiled = compilePrompt(made.brief)
  return isCompiled(compiled) ? compiled : null
}

async function compiledFor(p: Planned): Promise<CompiledPrompt> {
  const compiled = await compiledOf(usable(p).choices, p.sources)
  if (!compiled) throw new Refusal(409, W.planBroken)
  return compiled
}

/** What the screen's form shows for a plan that can no longer be used: the saved texts as they stand, nothing checked. */
function savedChoices(p: Planned): Row {
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  return { title: text(p.course.title), description: text(p.course.description), audience: text(p.brief.audience), aim: text(p.brief.aim), size: text(p.brief.size), level: text(p.brief.level), subject: text(p.brief.subject), difficulty: text(p.brief.difficulty) }
}

/** The very most a making can cost: every one of its requests at the largest prompt and the full answer room. */
export function designCeilingUsd(promptChars: number): number {
  return estimateUsd(Array.from({ length: MAKING_LIMITS.requests }, () => promptChars + 30000), DESIGN_STEP_MAX_TOKENS)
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
      const compiled = p.choices ? await compiledOf(p.choices, p.sources) : null
      const designs = await designsOf(String(p.course.id))
      if (!p.choices || !compiled) {
        // The plan can no longer be used: the course still opens, so that it can be changed or deleted (L871).
        return reply({
          course: { id: p.course.id, title: p.course.title, slug: p.course.slug, updatedAt: p.course.updated_at },
          choices: savedChoices(p), unusable: true, frozen: await holdsLessons(String(p.course.id)), assessments: await holdsAssessments(String(p.course.id)), live: isLive(p), sources: p.sources, designs: designs.versions, design: designs.newest, making: null, stale: false, estimates: { design: '', designMost: '', research: '' },
        })
      }
      const running = await runningJob(String(p.course.id))
      return reply({
        course: { id: p.course.id, title: p.course.title, slug: p.course.slug, updatedAt: p.course.updated_at },
        choices: p.choices,
        unusable: false,
        // True while the course is published: nothing of it can be changed until it is taken back (stage 7).
        live: isLive(p),
        sources: p.sources,
        designs: designs.versions,
        design: designs.newest,
        // A design that is being made and can be continued (null when none is, or when the plan changed since).
        making: running && isCurrent(running.making, compiled) ? { job: running.id, started: true, ...progressOf(running.making, compiled), costMissing: (running.making.unpaid ?? 0) > 0 } : null,
        // True when a making of an EARLIER plan or of other sources still stands: it cannot be continued, and a new start closes it.
        stale: running !== null && !isCurrent(running.making, compiled),
        // True while the course holds written lessons: the plan and the approved design stand still (migration 0063).
        frozen: await holdsLessons(String(p.course.id)),
        // A plan that works shows every stage: only one that does not has to ask what still stands.
        assessments: false,
        estimates: {
          design: formatUsd(designEstimateUsd(compiled.text.length, courseSizeOf(compiled.brief).lessons.max)),
          designMost: formatUsd(designCeilingUsd(compiled.text.length)),
          research: formatUsd(researchEstimateUsd(researchPromptText(p.choices, []).length + RESEARCH_MAX_NAMED * RESEARCH_NAMED_CHARS)),
        },
      })
    }
    const body = await readBody(req)
    const subjects = await readSubjects()
    const PLAN_FIELDS = ['title', 'audience', 'aim', 'size', 'level', 'subject', 'difficulty']
    if (req.method === 'POST') {
      onlyFields(body, PLAN_FIELDS, ['description', 'slug'])
      const parsed = parsePlanChoices(body, subjects)
      if (!parsed.ok) throw new Refusal(400, parsed.message)
      // A plan that the engine cannot design from is never saved (L871).
      if (!(await compiledOf(parsed.choices, []))) throw new Refusal(400, W.planUnusable)
      const slug = body.slug === undefined || body.slug === '' ? slugOfTitle(parsed.choices.title) : body.slug
      if (!isCourseSlug(slug)) throw new Refusal(400, W.addressNeeded)
      const id = await call('course_plan_create', { p_title: parsed.choices.title, p_slug: slug, p_description: parsed.choices.description || null, p_level: parsed.choices.difficulty, p_brief: planBriefOf(parsed.choices) }, 'make a planned course', undefined, W.addressTaken)
      return reply({ id, slug }, 201)
    }
    if (req.method === 'PATCH') {
      onlyFields(body, ['courseId', ...PLAN_FIELDS], ['description'])
      const courseId = courseIdOf(body.courseId)
      const parsed = parsePlanChoices(body, subjects)
      if (!parsed.ok) throw new Refusal(400, parsed.message)
      const p = await readPlanned(courseId)
      if (!(await compiledOf(parsed.choices, p.sources))) throw new Refusal(400, W.planUnusable)
      if (await holdsLessons(courseId)) throw new Refusal(409, W.planFrozen)
      await call('course_plan_update', { p_course: courseId, p_title: parsed.choices.title, p_description: parsed.choices.description || null, p_level: parsed.choices.difficulty, p_brief: planBriefOf(parsed.choices) }, 'change a planned course')
      return reply({ success: true })
    }
    if (req.method === 'DELETE') {
      onlyFields(body, ['courseId'])
      const courseId = courseIdOf(body.courseId)
      await readPlanned(courseId)
      // B3b: a question set tied to the course stops its delete in the database (migration 0065): said here, before it is tried.
      if (await holdsAssessments(courseId)) throw new Refusal(409, W.holdsAssessments)
      // CL1: its files leave our store with it; read before the course goes, because their records go with it.
      const files = checkRead(await db().from('course_files').select('file_key').eq('course_id', courseId).limit(50), 'planner: files of a course')
      if (!files.ok) throw new Refusal(500, W.somethingWrong)
      await call('course_plan_delete', { p_course: courseId }, 'delete a planned course', W.holdsLessons)
      const left = (await Promise.all(((files.data ?? []) as { file_key?: unknown }[]).map(f => deleteCourseFile(String(f.file_key ?? '')).catch(() => false)))).filter(ok => !ok).length
      if (left > 0) reportServerError('planner: files of a deleted course stay in the store', new Error(`${left} file(s)`), { area: 'admin' })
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
      changeable(p)
      if (p.sources.length >= PLAN_LIMITS.sources && !p.sources.some(s => address !== null && s.address === address)) throw new Refusal(409, W.tooManySources)
      // One address is one source for every course: when it is already kept, its own title and note stand, and the answer says so.
      let already: Row | null = null
      if (address !== null) {
        const found = checkRead(await db().from('content_sources').select('id, title').eq('address', address).limit(1).maybeSingle(), 'course planner: kept source')
        if (!found.ok) throw new Refusal(500, W.somethingWrong)
        already = (found.data as Row | null) ?? null
      } else {
        const same = (a: string | null, b: string) => (a ?? '').trim().toLowerCase() === b.toLowerCase()
        if (p.sources.some(s => s.address === null && same(s.title, title) && same(s.publisher, publisher))) throw new Refusal(409, W.sourceTwice)
      }
      const add = () => call('course_source_add', { p_course: courseId, p_title: title, p_publisher: publisher, p_address: address, p_read_on: new Date().toISOString().slice(0, 10), p_passage: note, p_used_for: null }, 'add a source')
      let id: unknown
      try {
        id = await add()
      } catch (error) {
        // Two courses keeping the same new address at the same moment: the second call finds the source the first one made.
        if (!(error instanceof Refusal) || error.status !== 500) throw error
        id = await add()
      }
      if (already) {
        const kept = String(already.title).slice(0, 120)
        return reply({ id, already: true, message: p.sources.some(x => x.address === address) ? W.sourceHere(kept) : W.sourceAlready(kept) }, 200)
      }
      return reply({ id }, 201)
    }
    if (req.method === 'DELETE') {
      onlyFields(body, ['courseId', 'sourceId'])
      const sourceId = courseIdOf(body.sourceId)
      await readPlanned(courseId)
      // ML1: while lessons stand NO source is removed — a written lesson's marks are places in this list. (Migration 0063 itself refuses a CITED one.)
      if (await holdsLessons(courseId)) throw new Refusal(409, W.sourcesFrozen)
      await call('course_source_remove', { p_course: courseId, p_source: sourceId }, 'remove a source', W.sourceCited)
      return reply({ success: true })
    }
    throw bad()
  })
}

// ── Research: the machine finds sources; nothing is saved here ──────────────

export async function handleResearch(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    const body = await readBody(req, MAX_ANSWER_BODY_CHARS)
    onlyFields(body, ['courseId'], ['named', 'action', 'text'])
    const named = body.named === undefined ? [] : body.named
    if (!Array.isArray(named) || named.length > RESEARCH_MAX_NAMED || !named.every(n => typeof n === 'string' && n.trim() !== '' && n.length <= RESEARCH_NAMED_CHARS)) throw bad()
    const action = body.action
    if (action !== undefined && action !== 'prompt' && action !== 'answer') throw bad()
    if ((action === 'answer') !== (body.text !== undefined)) throw bad()
    const courseId = courseIdOf(body.courseId)
    const p = await readPlanned(courseId)
    changeable(p)
    const prompt = researchPromptText(usable(p).choices, named as string[])
    const kept = new Set(p.sources.map(s => s.address).filter(Boolean))
    const proposed = (text: string) => { const r = readProposals(text); return { proposals: r.proposals.filter(s => !kept.has(s.address)), cut: r.cut } }
    // THE SECOND WAY (the owner's rule, D1047): the prompt to copy into an outside AI that can search the web,
    // and its answer pasted back through the same reading. Nothing is asked and nothing is saved.
    if (action === 'prompt') return reply({ prompt })
    if (action === 'answer') {
      if (typeof body.text !== 'string' || body.text.trim() === '' || body.text.length > MAX_ANSWER_CHARS) throw new Refusal(400, W.answerNeeded)
      if (proposalsOf(body.text).length === 0) throw new Refusal(400, W.findUnread)
      const read = proposed(body.text)
      if (read.cut && read.proposals.length === 0) throw new Refusal(400, W.cutAllKept)
      return reply({ proposals: read.proposals, searches: null, ...(read.cut ? { cut: true } : {}) })
    }
    const answer = await askAiWithSearch(prompt)
    if (!answer.ok && answer.inputTokens == null && answer.outputTokens == null) return reply({ error: answer.noKey ? W.findNoKey : because(W.aiFailed, answer.why) }, 502)
    // What the search cost is kept beside the course (best effort: the proposals are the answer either way); a refused or empty answer was paid for too.
    const cost = costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0) + (answer.searches ?? 0) * SEARCH_PRICE_USD_PER_1000 * 1000
    const now = new Date().toISOString()
    const noted = await db().from('production_jobs').insert({ kind: 'course-research', state: 'done', subject_kind: 'course', subject_id: courseId, steps: [{ requests: 1, searches: answer.searches ?? 0, inputTokens: answer.inputTokens ?? 0, outputTokens: answer.outputTokens ?? 0 }], cost_micros: Math.round(cost), started_at: now, finished_at: now })
    if (noted.error) console.error('course planner: the search was not noted', errorCode(noted.error))
    if (!answer.ok) return reply({ error: because(W.aiFailed, answer.why) }, 502)
    const read = proposed(answer.text)
    const cut = answer.cut || read.cut
    if (cut && read.proposals.length === 0) return reply({ error: W.aiCutOff }, 502)
    return reply({ proposals: read.proposals, searches: answer.searches, ...(cut ? { cut: true } : {}) })
  })
}

// ── A design: start, one step a call (kept on the server), cancel; approve ──
//
// TWO WAYS for every step (the owner's rule, D1047): `step` asks the platform's AI; `prompt` gives the step's
// prompt to copy and `answer` takes the answer of an outside AI. Both answers go through the SAME path: the
// claim, the checks, the keep.
//
// ONE step at a time: a step CLAIMS the making before anything is asked. The claim is a compare-and-set on the
// record's free code column: "turn.N" while nothing is being made, "busy.N.<seconds>" while a step is. A keep
// names the claim it holds and must change exactly one row.

/**
 * A pasted answer may be as long as the Content Studio's. The body that carries it is JSON, where each quote,
 * backslash and line break of the text is written as two characters: the body's limit allows for that, and the
 * text itself is measured against MAX_ANSWER_CHARS after it is read.
 */
export const MAX_ANSWER_BODY_CHARS = MAX_ANSWER_CHARS * 2 + 2000
/** A claim older than this (the route's time limit and a margin) may be taken over. */
export const CLAIM_SECONDS = 330

interface Job { id: string; state: string; making: Making; marker: string }

/** The cost in millionths of a dollar, from the tokens the AI reported: at the writer's prices, or at `prices` for another model. */
export function costMicros(inputTokens: number, outputTokens: number, prices: ModelPrices = WRITER_PRICES): number {
  return Math.round(inputTokens * prices.input + outputTokens * prices.output)
}

export const idleMarker = (turn: number) => `turn.${turn}`

/** The turn of a marker and, while a step is being made, since when (seconds). null when it is not a marker. */
export function markerOf(code: unknown): { turn: number; busySince: number | null } | null {
  const m = typeof code === 'string' ? /^(turn|busy)\.([0-9]{1,6})(?:\.([0-9]{9,11}))?$/.exec(code) : null
  if (!m || (m[1] === 'busy') !== (m[3] !== undefined)) return null
  return { turn: Number(m[2]), busySince: m[3] === undefined ? null : Number(m[3]) }
}

const JOB_COLUMNS = 'id, state, steps, error_code'

function jobOf(row: Row | null): Job | null {
  const making = row ? readMaking(row.steps) : null
  return row && making ? { id: String(row.id), state: String(row.state), making, marker: typeof row.error_code === 'string' ? row.error_code : '' } : null
}

async function readJob(courseId: string, jobId: string): Promise<Job> {
  const row = checkRead(await db().from('production_jobs').select(JOB_COLUMNS).eq('id', jobId).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).maybeSingle(), 'course planner: making')
  if (!row.ok) throw new Refusal(500, W.somethingWrong)
  const job = jobOf(row.data as Row | null)
  if (!job) throw new Refusal(409, W.makingOver)
  return job
}

async function runningJob(courseId: string): Promise<Job | null> {
  const rows = checkRead(await db().from('production_jobs').select(JOB_COLUMNS).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).eq('state', 'running').order('created_at', { ascending: false }).limit(1), 'course planner: running making')
  if (!rows.ok) throw new Refusal(500, W.somethingWrong)
  return jobOf((((rows.data ?? []) as Row[])[0]) ?? null)
}

/** MM1: every RUNNING design record of the course, as rows — one the code cannot read is among them. */
async function runningRows(courseId: string): Promise<Row[]> {
  const rows = checkRead(await db().from('production_jobs').select(JOB_COLUMNS).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).eq('state', 'running').order('created_at', { ascending: false }), 'course planner: running makings')
  if (!rows.ok) throw new Refusal(500, W.somethingWrong)
  return (rows.data ?? []) as Row[]
}

/** MM1: closes a running record by its id, whatever it holds (a making is emptied; a record that cannot be read is closed as it is — it holds what it cost). */
async function closeRow(row: Row): Promise<void> {
  const m = readMaking(row.steps)
  await changedOne(db().from('production_jobs').update({ ...(m ? { steps: [emptied(m)] } : {}), state: 'cancelled', finished_at: new Date().toISOString(), error_code: 'cancelled' }).eq('id', row.id).eq('state', 'running').select('id'), 'the making was not cancelled')
}

/** One row changed, or not: the answer of a write that names what it expects to find. */
export async function changedOne(write: PromiseLike<{ data: unknown; error: unknown }>, what: string): Promise<boolean> {
  const { data, error } = await write
  if (error) {
    console.error(`course planner: ${what}`, errorCode(error))
    throw new Refusal(500, W.somethingWrong)
  }
  return Array.isArray(data) && data.length === 1
}

/** Claims the making for one step. A second caller, while the first is at work, is told to wait and asks nothing. */
export async function claim(job: { id: string; marker: string }): Promise<string> {
  const marker = markerOf(job.marker)
  if (!marker) throw new Refusal(409, W.makingOver)
  const now = Math.floor(Date.now() / 1000)
  // A claim holds for CLAIM_SECONDS from its own time; one dated further ahead than that (a wrong clock) holds nothing.
  if (marker.busySince !== null && now - marker.busySince < CLAIM_SECONDS && marker.busySince - now <= CLAIM_SECONDS) throw new Refusal(409, W.stepBusy)
  const mine = `busy.${marker.turn}.${now}`
  const got = await changedOne(db().from('production_jobs').update({ error_code: mine }).eq('id', job.id).eq('state', 'running').eq('error_code', job.marker).select('id'), 'the making was not claimed')
  if (!got) {
    // MM1: not claimed — taken by another press (busy), or closed meanwhile (over): the record says which (a read that fails says busy, as before).
    const now_ = await db().from('production_jobs').select('state').eq('id', job.id).maybeSingle()
    throw new Refusal(409, !now_.error && (now_.data as Row | null)?.state !== 'running' ? W.makingOver : W.stepBusy)
  }
  return mine
}

/**
 * Keeps the making under the claim this call holds and gives the claim back; with `end`, closes the record.
 * A record that was cancelled or replaced meanwhile is NOT written: the caller is told so (MM1: a pasted answer in its own words — nothing was asked).
 * M64: the cost is no part of this write (see `paidFor`).
 */
async function keep(job: Job, mine: string, m: Making, end?: 'done' | 'failed', paste = false): Promise<void> {
  const turn = (markerOf(mine) as { turn: number }).turn
  const change: Row = { steps: [end === 'failed' ? emptied(m) : m], error_code: end === 'done' ? null : end === 'failed' ? 'stopped' : idleMarker(turn + 1) }
  if (end) { change.state = end; change.finished_at = new Date().toISOString() }
  const kept = await changedOne(db().from('production_jobs').update(change).eq('id', job.id).eq('state', 'running').eq('error_code', mine).select('id'), 'the making was not kept')
  if (!kept) throw new Refusal(409, paste ? W.pasteLost : W.makingLost)
}

/** What a paid request cost, ADDED to its record the moment the answer is back; false when it could not be added (the ONE piece: lib/course-money.ts). */
const paidFor = (job: Job, micros: number): Promise<boolean> => costAdded('course planner', micros, () => call('job_cost_add', { p_job: job.id, p_micros: micros }, 'add a cost'))

/** ML1: writes the making under the claim this call holds and KEEPS the claim: a request is counted before the AI is asked. A record closed or taken over meanwhile stops the call before anything is spent. */
async function hold(job: Job, mine: string, m: Making): Promise<void> {
  const held = await changedOne(db().from('production_jobs').update({ steps: [m] }).eq('id', job.id).eq('state', 'running').eq('error_code', mine).select('id'), 'the making was not held')
  if (!held) throw new Refusal(409, W.makingGone)
}

/**
 * Gives a claim back after its step ended in an error, so that the next press is not told to wait for a step
 * that is not being made. Best effort, and never throws: a record that was already kept, closed or taken over
 * no longer carries this claim and is not touched.
 */
export async function release(job: { id: string }, mine: string): Promise<void> {
  const turn = (markerOf(mine) as { turn: number }).turn
  try {
    const { error } = await db().from('production_jobs').update({ error_code: idleMarker(turn + 1) }).eq('id', job.id).eq('state', 'running').eq('error_code', mine).select('id')
    if (error) console.error('course planner: the claim was not given back', errorCode(error))
  } catch {
    console.error('course planner: the claim was not given back', 'no answer')
  }
}

/** Closes a running making as cancelled, whoever holds a claim: a step still at work then finds its record closed. Its texts are not kept; what it cost is. */
async function cancelMaking(job: Job): Promise<void> {
  await changedOne(db().from('production_jobs').update({ steps: [emptied(job.making)], state: 'cancelled', finished_at: new Date().toISOString(), error_code: 'cancelled' }).eq('id', job.id).eq('state', 'running').select('id'), 'the making was not cancelled')
}

const shown = (findings: readonly Finding[]) => findings.map(f => ({ message: f.message, path: f.path ?? '' }))

/**
 * One step of a making. `outside` is the answer of an outside AI (the second way) or null (the platform's AI is
 * asked). The join asks nothing and is never stopped by the request limit. With `joinOnly` (the last call of
 * the second way) the whole design is checked and saved, and a step that is still due is NOT asked of the AI.
 */
async function advance(courseId: string, job: Job, compiled: CompiledPrompt, outside: string | null, joinOnly = false): Promise<NextResponse> {
  if (job.state !== 'running') throw new Refusal(409, W.makingOver)
  if (!isCurrent(job.making, compiled)) {
    await cancelMaking(job)
    throw new Refusal(409, W.planChanged)
  }
  const mine = await claim(job)
  try {
    return await claimedStep(courseId, job, mine, compiled, outside, joinOnly)
  } catch (error) {
    // Whatever went wrong, the claim does not stay behind (a keep that succeeded has already given it back).
    await release(job, mine)
    throw error
  }
}

/**
 * The platform's AI is not asked again for the step now due. With no step kept yet the making ends
 * (there is nothing to lose); otherwise it WAITS with every kept step, paid for or pasted: the step can still be
 * made by an outside AI, which costs nothing, or the design cancelled.
 */
async function outOfTries(job: Job, mine: string, m: Making, compiled: CompiledPrompt): Promise<NextResponse> {
  const cause = causeOf(m)
  if (m.frame === null) {
    await keep(job, mine, m, 'failed')
    return reply({ state: 'failed', error: { tries: W.gaveUp, join: W.gaveUp, cut: W.cutOff, requests: W.gaveUpRequests }[cause], problems: cause === 'cut' ? [] : m.problems }, 422)
  }
  await keep(job, mine, m)
  return reply({ state: 'running', ...progressOf(m, compiled), error: { tries: W.stepWaits, join: W.joinRefused, cut: W.stepWaitsCut, requests: W.stepWaitsRequests }[cause], problems: m.problems }, 422)
}

/** The step itself, made under the claim `mine`. */
async function claimedStep(courseId: string, job: Job, mine: string, compiled: CompiledPrompt, outside: string | null, joinOnly: boolean): Promise<NextResponse> {
  let m = job.making
  const due = dueOf(m, compiled)
  if (due.kind === 'broken') {
    await keep(job, mine, m, 'failed')
    return reply({ state: 'failed', error: W.stepBroken, problems: [] }, 422)
  }
  if (joinOnly && due.kind !== 'join') {
    await keep(job, mine, m)
    throw new Refusal(409, W.stepLeft)
  }

  if (due.kind === 'join') {
    if (outside !== null) {
      await keep(job, mine, m)
      throw new Refusal(409, W.nothingToAsk)
    }
    const joined = joinOf(m, compiled)
    if (joined.errors.length) {
      // A whole design that is refused never empties what is kept: only the owner's own word discards it.
      const redo = redoOf(joined.errors, due.plan)
      if (!redo) {
        // A fault no lesson can mend: every step stays kept and the problems are said; checking again asks nothing.
        await keep(job, mine, m)
        return reply({ state: 'running', ...progressOf(m, compiled), error: W.designRefused, problems: joined.errors.map(e => e.message).slice(0, MAKING_LIMITS.problems) }, 422)
      }
      // The limit of refused whole designs bounds what is PAID: after it the step waits for an outside AI.
      if (joinsSpent(m) && m.requests > 0) return outOfTries(job, mine, redoneOutside(m, redo), compiled)
      m = redone(m, redo)
      await keep(job, mine, m)
      // A design made only by pasting: "Continue the design" checked it, and must not go straight on to a paid request.
      if (!joinOnly && m.requests === 0) return reply({ state: 'running', ...progressOf(m, compiled), error: W.joinRedoFree, problems: m.problems }, 422)
      return reply({ state: 'running', ...progressOf(m, compiled), retry: true, problems: m.problems })
    }
    const version = await call('course_design_save', { p_course: courseId, p_design: joined.value }, 'save a design')
    // The design is saved. Closing the making's record (which prompt text made which version; its cost was added answer by answer) is best effort.
    try {
      await keep(job, mine, { ...m, version: typeof version === 'number' ? version : null }, 'done')
    } catch {
      console.error('course planner: the making was not closed', 'after the save')
    }
    return reply({ state: 'saved', version, warnings: shown(joined.warnings), words: joined.words }, 201)
  }

  // The frame, or one lesson step: ONE answer, the platform's AI's or an outside one's; kept only when it stands its checks.
  let text: string
  if (outside !== null) {
    m = pasted(m)
    text = outside
  } else {
    if (spent(m)) return outOfTries(job, mine, m, compiled)
    // MM1: every making of this plan together (cancel-and-start-again is counted).
    // B3b: the plan's requests are the database's own count of the design makings with this prompt text, in one call.
    if (requestsByPrompt(await courseRequests(courseId), m.promptSha) >= MAKING_LIMITS.requestsEachPlan) {
      await keep(job, mine, m)
      return reply({ state: 'running', ...progressOf(m, compiled), error: W.planSpent(MAKING_LIMITS.requestsEachPlan), problems: m.problems }, 422)
    }
    // ML1: the request is counted and written BEFORE it is made; the tokens and the cost follow the answer.
    const prompt = promptOf(m, compiled, due)
    m = counted(m)
    await hold(job, mine, m)
    const answer = await askAi(prompt, DESIGN_STEP_MAX_TOKENS)
    // M64: with or without a usable text, what the request cost is added now (an answer with no usage adds nothing).
    const added = !answer.ok && answer.noKey ? true : await paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))
    if (!answer.ok) {
      // No key: no request was made, so none is counted. Any other failure may have been paid for: an empty answer brings its tokens.
      m = answer.noKey ? uncounted(m) : answered(m, answer.inputTokens ?? null, answer.outputTokens ?? null)
      if (!added) m = unpaid(m)
      await keep(job, mine, m)
      return reply({ state: 'running', ...progressOf(m, compiled), error: answer.noKey ? W.aiNoKey : because(W.aiFailedStep, answer.why) }, 502)
    }
    m = answered(m, answer.inputTokens, answer.outputTokens)
    if (!added) m = unpaid(m)
    if (answer.stopReason === 'max_tokens') {
      // Cut off by its room: not a bad answer. Asked again once, more briefly; no try is spent.
        m = cutOff(m, cutProblem(answer.text, CUT_OFF_PROBLEM))
      if (m.cut >= MAKING_LIMITS.cuts) return outOfTries(job, mine, m, compiled)
      await keep(job, mine, m)
      if (answer.text.trim() === '') return reply({ state: 'running', ...progressOf(m, compiled), error: CUT_BEFORE_A_WORD }, 502)
      return reply({ state: 'running', ...progressOf(m, compiled), retry: true, problems: m.problems })
    }
    text = answer.text
  }
  const value = extractJson(text).value
  // A paste of another step's answer is named as such; nothing else is said of it.
  const other = outside === null ? null : otherStepOf(value, due)
  if (other) {
    // It is said to the person and NOT kept as a problem: the next prompt would show the model a mistake it did not make.
    await keep(job, mine, m, undefined, true)
    return reply({ state: 'running', ...progressOf(m, compiled), retry: true, problems: [other] })
  }
  let faults = due.kind === 'frame' ? frameFaults(value, compiled) : stepFaults(value, due.plan.steps[due.index], due.plan, m.lessons)
  // The ONE gate reads the design as far as it exists, so a lesson that the whole design would be refused for is asked again now.
  if (!faults.length && due.kind === 'lessons') faults = stepGateFaults(m.frame, m.lessons, value, due.plan, due.index, compiled)
  if (!faults.length) faults = wordFaults(m, due, value, compiled)
  if (faults.length) {
    // A pasted answer costs the platform nothing: it spends no try and never ends the making; the same step can be pasted again.
    m = outside === null ? rejected(m, faults) : refusedPaste(m, faults)
    if (outside === null && spent(m)) return outOfTries(job, mine, m, compiled)
    await keep(job, mine, m, undefined, outside !== null)
    return reply({ state: 'running', ...progressOf(m, compiled), retry: true, problems: m.problems })
  }
  m = accepted(m, due, value)
  await keep(job, mine, m, undefined, outside !== null)
  return reply({ state: 'running', ...progressOf(m, compiled), retry: false })
}

export async function handleDesign(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    const body = await readBody(req, MAX_ANSWER_BODY_CHARS)
    const courseId = courseIdOf(body.courseId)
    const action = body.action
    if (action === 'approve') {
      onlyFields(body, ['courseId', 'action', 'version'])
      if (typeof body.version !== 'number' || !Number.isInteger(body.version) || body.version < 1 || body.version > 500) throw bad()
      await readPlanned(courseId)
      if (await holdsLessons(courseId)) throw new Refusal(409, W.designFrozen)
      await call('course_design_approve', { p_course: courseId, p_version: body.version }, 'approve a design', W.notDraft)
      return reply({ success: true })
    }
    const p = await readPlanned(courseId)
    if (action === 'cancel') {
      // Cancelling needs no usable plan: the making of a plan that can no longer be used can still be closed.
      onlyFields(body, ['courseId', 'action', 'job'])
      const id = courseIdOf(body.job)
      // MM1: by its row — a running record the code cannot read is closed too (it said "over" and stayed running).
      const row = (await runningRows(courseId)).find(r => r.id === id)
      if (!row) throw new Refusal(409, W.makingOver)
      await closeRow(row)
      return reply({ success: true })
    }
    changeable(p)
    const compiled = await compiledFor(p)

    if (action === 'start') {
      onlyFields(body, ['courseId', 'action'], ['replace', 'job'])
      if (body.replace !== undefined && typeof body.replace !== 'boolean') throw bad()
      // MM1: "Make a new design" over a part-made one names the making the question was asked about.
      if (body.job !== undefined && body.replace !== true) throw bad()
      const asked = body.job === undefined ? null : courseIdOf(body.job)
      // ML1: a design that could never be approved is not started (and not paid for) while the course holds written lessons.
      if (await holdsLessons(courseId)) throw new Refusal(409, W.newDesignFrozen)
      // One making at a time. A part-made one is discarded only when the caller says so (the screen asks first), and
      // MM1: only the one the caller was asked about; its record is closed as cancelled, never deleted: it holds what the making cost.
      // A making of an EARLIER plan or of other sources can never be continued (its next step would stop it), and
      // MM1: a running record the code cannot read can never be continued either: each is closed here without a word
      // from the caller — there is nothing left to discard by mistake, and the database keeps ONE running making.
      for (const row of await runningRows(courseId)) {
        const job = jobOf(row)
        if (job && isCurrent(job.making, compiled) && (body.replace !== true || (asked !== null && asked !== job.id))) throw new Refusal(409, W.makingExists, { job: job.id })
        await closeRow(row)
      }
      const made = await db().from('production_jobs').insert({ kind: JOB_KIND, state: 'running', subject_kind: 'course', subject_id: courseId, steps: [newMaking(compiled)], error_code: idleMarker(0), started_at: new Date().toISOString() }).select('id').single()
      // M64: two presses in the same moment — the database takes one running making of a design a course (the index of migration 0064).
      if (made.error && errorCode(made.error) === '23505') {
        // MM1: the other press's making is named, so the page can offer to continue it at once.
        const other = (await runningRows(courseId)).map(jobOf).find(j => j !== null)
        throw new Refusal(409, W.makingExists, other ? { job: other.id } : {})
      }
      if (made.error || !made.data) {
        console.error('course planner: the making was not started', made.error ? errorCode(made.error) : 'no row')
        throw new Refusal(500, W.somethingWrong)
      }
      return reply({ job: (made.data as Row).id, state: 'running', done: 0, total: null }, 201)
    }

    if (action === 'answer') {
      onlyFields(body, ['courseId', 'action', 'job', 'text'])
      if (typeof body.text !== 'string' || body.text.trim() === '' || body.text.length > MAX_ANSWER_CHARS) throw new Refusal(400, W.answerNeeded)
      return advance(courseId, await readJob(courseId, courseIdOf(body.job)), compiled, body.text)
    }
    onlyFields(body, ['courseId', 'action', 'job'])
    const job = await readJob(courseId, courseIdOf(body.job))
    if (job.state !== 'running') throw new Refusal(409, W.makingOver)

    if (action === 'prompt') {
      // The second way: the prompt of the step now due, to copy into an outside AI. Nothing is asked, claimed or kept.
      if (!isCurrent(job.making, compiled)) {
        await cancelMaking(job)
        throw new Refusal(409, W.planChanged)
      }
      const due = dueOf(job.making, compiled)
      const text = promptOf(job.making, compiled, due)
      return reply({ state: 'running', ...progressOf(job.making, compiled), prompt: text === '' ? null : text })
    }
    // The second way's last call: the whole design is checked and saved; the platform's AI is never asked by it.
    if (action === 'join') return advance(courseId, job, compiled, null, true)
    if (action !== 'step') throw bad()
    return advance(courseId, job, compiled, null)
  })
}
