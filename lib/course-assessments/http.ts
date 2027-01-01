// The assessments tool's admin API handler (release B3b; stage 5 of the
// Course Planner). It checks the session first, reads its body field by field
// and rebuilds every brief from the database: the approved design and the
// course's WRITTEN lessons. Nothing the browser sends is used as a prompt.
// An item is ONE answer (the platform's AI's, or one pasted from an outside
// AI): it is checked by the ONE gate and saved at once by the database
// function course_assessment_store (migrations/0065_course_assessments.sql),
// which closes the making's record in the same transaction. Each call asks
// the AI at most once. A saved item is a DRAFT question set tied to its
// course: no public reader shows it.
import type { NextRequest, NextResponse } from 'next/server'
import { compilePrompt, isCompiled, runGate } from '@/lib/content-engine'
import type { AssessmentOutput, CompiledPrompt } from '@/lib/content-engine'
import { CUT_BEFORE_A_WORD, because, cutProblem } from '@/lib/ai-why'
import { askAi } from '@/lib/content-studio/ai'
import { MAX_ANSWER_CHARS, OUTSIDE_AI_MODEL, STUDIO_MODEL } from '@/lib/content-studio/config'
import { estimateUsd, formatUsd } from '@/lib/content-studio/cost'
import { needsDate, readDesign, type ApprovedDesign } from '@/lib/course-lessons/brief'
import { answered, counted, cutOff, refusedPaste, rejected, unanswered, unpaid, uncounted } from '@/lib/course-lessons/making'
import { makingStore } from '@/lib/course-making'
import { MAX_ANSWER_BODY_CHARS, Refusal, bad, call, changeable, isLive, notLive, costMicros, countedFor, courseIdOf, courseRequests, db, guarded, idleMarker, onlyFields, readBody, readPlanned, release, reply, served, usable } from '@/lib/course-planner/http'
import { chaptersLive, itemChapter } from '@/lib/course-parts'
import { checkRead } from '@/lib/db-check'
import { errorCode } from '@/lib/recycle-bin'
import { COURSE_STANDS_STILL } from '@/lib/course-kinds'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { readSubjects } from '@/lib/subjects'
import { assessmentBriefOf, assessmentSha, itemDateOf, lessonTextOf, readItems, servingKeys, storedOf, type DesignItem } from './brief'
import {
  ASSESSMENT_CUT_OFF_PROBLEM, ASSESSMENT_MAKING_LIMITS, assessmentPromptOf, assessmentSpent, assessmentsCounted, isCurrentAssessment, newAssessmentMaking, readAssessmentMaking,
  type AssessmentMaking, type AssessmentSpent,
} from './making'
import { ASSESSMENTS_WORDING as W } from './wording'

/** The answer room of one item (a quiz of twelve questions, or an exercise's model answers, as JSON). */
export const ASSESSMENT_MAX_TOKENS = 16000
const JOB_KIND = 'course-assessment'
const JOB_COLUMNS = 'id, state, steps, error_code, cost_micros'
type Row = Record<string, unknown>

interface Written { key: string; title: string; text: string; date: string | null; updatedAt: string }
interface Kept { id: string; key: string; version: number; title: string; status: string; score: number; updatedAt: string; questions: number }
interface Job { id: string; state: string; making: AssessmentMaking; marker: string; cost: number }
interface Course { planned: Awaited<ReturnType<typeof readPlanned>>; design: ApprovedDesign; items: DesignItem[]; written: Written[]; sets: Kept[] }

const store = makingStore('course assessments', { lost: W.makingLost, pasteLost: W.pasteLost, gone: W.makingGone, busy: W.stepBusy, over: W.makingOver })

async function rows(read: PromiseLike<{ data: unknown; error: unknown }>, label: string): Promise<Row[]> {
  const got = checkRead(await read as never, `course assessments: ${label}`)
  if (!got.ok) throw new Refusal(500, W.somethingWrong)
  return ((got.data ?? []) as unknown as Row[])
}
const str = (value: unknown): string => (typeof value === 'string' ? value : '')

/** How many draft sets stand, read without the design. */
const draftsHeld = async (courseId: string): Promise<number> => (await rows(db().from('question_sets').select('id').eq('course_id', courseId).eq('status', 'draft').limit(500), 'draft sets')).length
const stands = (held: number) => (held ? { stands: true, held } : {})

/** The course, its ONE approved design with its assessment plan, its written lessons in order and every question set tied to it. 409 when there is nothing to make items from. */
async function readCourse(courseId: string): Promise<Course> {
  const planned = await readPlanned(courseId)
  const supabase = db()
  const approved = await rows(supabase.from('course_designs').select('version, state, design').eq('course_id', courseId).eq('state', 'approved').limit(1), 'approved design')
  if (approved.length === 0) throw new Refusal(409, W.noDesign)
  const design = readDesign(approved[0].version, approved[0].design)
  // CS6: said with the number of drafts that stand: they can be taken away without the design.
  if (!design) {
    const held = await draftsHeld(courseId)
    throw new Refusal(409, held ? W.designUnreadHeld : W.designUnread, stands(held))
  }
  const items = readItems(approved[0].design)
  if (!items) throw new Refusal(409, W.itemsUnread, stands(await draftsHeld(courseId)))
  const lessonRows = (await rows(supabase.from('course_lessons').select('id, lesson_key').eq('course_id', courseId).limit(200), 'lesson rows')).filter(l => typeof l.lesson_key === 'string')
  const written: Written[] = []
  if (lessonRows.length) {
    const links = await rows(supabase.from('course_lesson_articles').select('lesson_id, article_id').in('lesson_id', lessonRows.map(l => l.id)), 'links')
    const texts = links.length ? await rows(supabase.from('articles').select('id, content_blocks, valid_as_at, updated_at').in('id', links.map(l => l.article_id)), 'lesson items') : []
    for (const l of design.lessons) {
      const row = lessonRows.find(r => r.lesson_key === l.key)
      const link = row ? links.find(x => x.lesson_id === row.id) : undefined
      const item = link ? texts.find(a => a.id === link.article_id) : undefined
      if (!row || !item) break
      const sections = typeof item.content_blocks === 'object' && item.content_blocks !== null ? (item.content_blocks as Row).sections : null
      written.push({ key: l.key, title: l.title, text: lessonTextOf(sections), date: typeof item.valid_as_at === 'string' ? item.valid_as_at : null, updatedAt: str(item.updated_at) })
    }
  }
  const setRows = await rows(supabase.from('question_sets').select('id, design_version, item_key, title, status, quality_score, updated_at').eq('course_id', courseId).limit(500), 'sets')
  // Only the sets the screen shows (this design's, one an item): a design holds at most 12 items of at most 20 questions: 240 rows, within what one request returns.
  const shown = setRows.filter(s => s.design_version === design.version)
  const questions = shown.length ? await rows(supabase.from('questions').select('set_id').in('set_id', shown.map(s => s.id)).limit(1000), 'questions') : []
  const sets: Kept[] = setRows.map(s => ({
    id: String(s.id), key: str(s.item_key), version: typeof s.design_version === 'number' ? s.design_version : 0, title: str(s.title), status: str(s.status),
    score: typeof s.quality_score === 'number' ? s.quality_score : 0, updatedAt: str(s.updated_at), questions: questions.filter(q => q.set_id === s.id).length,
  }))
  return { planned, design, items, written, sets }
}

/** The set kept for an item of the approved design's version, if any. */
const setOf = (c: Course, key: string): Kept | undefined => c.sets.find(s => s.version === c.design.version && s.key === key)
/** The lessons an item waits for, named as the screen says them. */
function missingOf(c: Course, item: DesignItem): string[] {
  return servingKeys(c.design, item).filter(k => !c.written.some(w => w.key === k)).map(k => `Lesson ${k.slice(1)}: ${c.design.lessons.find(l => l.key === k)?.title ?? ''}`)
}
/** True for a kept set that one of its lessons has outlived: a lesson written again after it, or one no longer written. */
function oldSet(c: Course, item: DesignItem, set: Kept): boolean {
  if (missingOf(c, item).length) return true
  const made = Date.parse(set.updatedAt)
  return servingKeys(c.design, item).some(k => { const at = Date.parse(c.written.find(w => w.key === k)?.updatedAt ?? ''); return !Number.isNaN(at) && !Number.isNaN(made) && at > made })
}

type Subjects = Awaited<ReturnType<typeof readSubjects>>
type Compiled = { ok: true; compiled: CompiledPrompt; sha: string; date: string | null; lessonsAt: string } | { ok: false; why: 'item' | 'lessons' | 'date' | 'unread' | 'plan'; missing: string[] }

/** The prompt of item `key` as it would be made now (or with the date a making fixed). Not made while a lesson it is set on is not written. */
async function compiledItem(c: Course, key: unknown, fixed: { date: string | null } | null, known?: Subjects): Promise<Compiled> {
  const item = c.items.find(i => i.key === key)
  if (!item) return { ok: false, why: 'item', missing: [] }
  const missing = missingOf(c, item)
  if (missing.length) return { ok: false, why: 'lessons', missing }
  const kept = servingKeys(c.design, item).map(k => c.written.find(w => w.key === k) as Written)
  const subjects = known ?? await readSubjects()
  const choices = usable(c.planned).choices
  const tax = needsDate(choices, subjects)
  // A tax item states the newest date its own lessons state; a making keeps the date it started with.
  const date = fixed ? fixed.date : tax ? itemDateOf(kept.map(k => k.date)) : null
  if (!fixed && tax && date === null) return { ok: false, why: 'date', missing: [] }
  const made = assessmentBriefOf(choices, subjects, c.design, item, kept.map(k => ({ key: k.key, text: k.text })), date)
  if (!made.ok) return { ok: false, why: 'unread', missing: [] }
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) return { ok: false, why: 'unread', missing: [] }
  // The date is no part of the making's tie (it is fixed in the record); everything else of the brief is — the lessons' text too.
  const { validAsAt: _date, ...tie } = made.brief
  void _date
  // The newest of its lessons, as they were read: the save refuses an item whose lesson was written again meanwhile (migration 0066).
  return { ok: true, compiled, sha: assessmentSha(tie as typeof made.brief), date, lessonsAt: kept.reduce((newest, k) => (k.updatedAt > newest ? k.updatedAt : newest), '') }
}
/** What stops an item, as the list says it before a press. */
const blockedOf = (made: Extract<Compiled, { ok: false }>): string => (made.why === 'plan' ? W.blockedPlan : made.why === 'lessons' ? W.blockedLessons(made.missing) : made.why === 'date' ? W.blockedDate : W.blockedUnread)
const whyNot = (made: Extract<Compiled, { ok: false }>): string => (made.why === 'item' ? W.noItem : made.why === 'lessons' ? W.lessonsMissing(made.missing) : made.why === 'date' ? W.noDate : W.designUnread)

function jobOf(row: Row | null | undefined): Job | null {
  const making = row ? readAssessmentMaking(row.steps) : null
  return row && making ? { id: String(row.id), state: String(row.state), making, marker: typeof row.error_code === 'string' ? row.error_code : '', cost: Number(row.cost_micros) || 0 } : null
}

/** The course's newest makings of assessments (the running one is among them: one a course, migration 0065). The COUNT of requests is not read from these: the database makes it. */
async function recentJobs(courseId: string): Promise<Row[]> {
  return rows(db().from('production_jobs').select(`${JOB_COLUMNS}, created_at`).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).order('created_at', { ascending: false }).order('id', { ascending: true }).limit(200), 'makings')
}

/** What the items of this design version have used of their requests, and how many records could not be read. */
async function usedOf(courseId: string, version: number): Promise<{ used: number; unread: number }> {
  const n = countedFor(await courseRequests(courseId, W.somethingWrong), JOB_KIND, version)
  return { used: assessmentsCounted(n.requests, n.failed), unread: n.unread }
}
const mostOf = (c: Course): number => c.items.length * ASSESSMENT_MAKING_LIMITS.requestsEachItem

async function readJob(courseId: string, jobId: string): Promise<Job> {
  const found = await rows(db().from('production_jobs').select(JOB_COLUMNS).eq('id', jobId).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).limit(1), 'making')
  const job = jobOf(found[0])
  if (!job) throw new Refusal(409, W.makingOver)
  return job
}

const WAITS = { tries: W.waitsTries, cut: W.waitsCut } as const
/** The sentence for the ONE cause the platform's AI is not asked again (the same on a press and in the state after a reload). */
const whyOf = (cause: AssessmentSpent, most: number): string | null => (cause === null ? null : cause === 'design' ? W.waitsDesign(most) : WAITS[cause])

/** One answer for an item: the platform's AI is asked once (`outside` null) or the pasted answer is taken; checked by the ONE gate; saved at once when it stands. */
async function advance(courseId: string, c: Course, job: Job, outside: string | null): Promise<NextResponse> {
  if (job.state !== 'running') throw new Refusal(409, W.makingOver)
  const made = await compiledItem(c, job.making.key, job.making)
  if (!made.ok || !isCurrentAssessment(job.making, c.design.version, made.sha)) {
    await store.cancel(job.id)
    throw new Refusal(409, W.itemChanged)
  }
  const mine = await store.claim(job)
  try {
    let m = job.making
    let text: string
    if (outside !== null) text = outside
    else {
      const most = mostOf(c)
      const cause = assessmentSpent(m, (await usedOf(courseId, c.design.version)).used, c.items.length)
      if (cause) {
        await store.keep(job, mine, m)
        return reply({ state: 'waiting', key: m.key, error: whyOf(cause, most), problems: m.problems }, 422)
      }
      const prompt = assessmentPromptOf(m, made.compiled.text, true)
      // The request is counted and written BEFORE it is made; the tokens and the cost follow the answer.
      m = counted(m)
      await store.hold(job, mine, m)
      const answer = await askAi(prompt, ASSESSMENT_MAX_TOKENS)
      if (!answer.ok) {
        // No key: no request was made, so none is counted. Any other failure may have been paid for: an empty answer brings its tokens.
        if (answer.noKey) {
          await store.keep(job, mine, uncounted(m))
          return reply({ state: 'running', key: m.key, error: W.aiNoKey }, 502)
        }
        const added = await store.paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))
        m = answered(m, answer.inputTokens ?? null, answer.outputTokens ?? null)
        if (!added) m = unpaid(m)
        // Nothing came back at all: the request stays counted in the making, and is forgiven in the design's count (up to the limit).
        if (answer.inputTokens == null && answer.outputTokens == null) m = unanswered(m)
        await store.keep(job, mine, m)
        return reply({ state: 'running', key: m.key, error: because(W.aiFailed, answer.why) }, 502)
      }
      const added = await store.paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))
      m = answered(m, answer.inputTokens, answer.outputTokens)
      if (!added) m = unpaid(m)
      if (answer.stopReason === 'max_tokens') {
        m = cutOff(m, cutProblem(answer.text, ASSESSMENT_CUT_OFF_PROBLEM))
        await store.keep(job, mine, m)
        if (m.cut >= ASSESSMENT_MAKING_LIMITS.cuts) return reply({ state: 'waiting', key: m.key, error: W.waitsCut, problems: m.problems }, 422)
        if (answer.text.trim() === '') return reply({ state: 'running', key: m.key, error: CUT_BEFORE_A_WORD }, 502)
        return reply({ state: 'running', key: m.key, retry: true, problems: m.problems })
      }
      text = answer.text
    }
    const card = runGate(text, made.compiled)
    const errors = card.findings.filter(f => f.severity === 'error').map(f => f.message)
    if (errors.length || !card.output) {
      m = outside === null ? rejected(m, errors) : refusedPaste(m, errors)
      await store.keep(job, mine, m, outside !== null)
      if (outside === null && m.tries >= ASSESSMENT_MAKING_LIMITS.tries) return reply({ state: 'waiting', key: m.key, error: W.waitsTries, problems: m.problems }, 422)
      return reply({ state: 'running', key: m.key, retry: true, problems: m.problems })
    }
    const output = card.output as AssessmentOutput
    if (outside !== null) m = { ...m, outside: m.outside + 1 }
    const kept = storedOf(output, made.compiled, outside === null ? STUDIO_MODEL : OUTSIDE_AI_MODEL, card.score)
    let id: unknown
    try {
      id = await call('course_assessment_store', { p_course: courseId, p_version: c.design.version, p_key: m.key, p_set: made.lessonsAt === '' ? kept.set : { ...kept.set, lessons_at: made.lessonsAt }, p_case: kept.case, p_questions: kept.questions, p_job: job.id, p_claim: mine, p_steps: [{ ...m, tries: 0, problems: [] }] }, 'save an assessment', W.saveRefused)
    } catch (error) {
      // The answer passed but was not saved: what it cost already stands in the record, and the claim is given back below.
      await store.keep(job, mine, m, outside !== null)
      throw error
    }
    return reply({ state: 'saved', key: m.key, set: id, questions: kept.questions.length, score: Math.round(card.score), warnings: card.findings.filter(f => f.severity === 'warning').map(f => f.message).slice(0, 20) }, 201)
  } catch (error) {
    await release(job, mine)
    throw error
  }
}

/** An exhibit as the admin screen reads it: the stored HTML back to plain lines (the screen never shows stored HTML as HTML). */
export function exhibitText(html: string): string {
  return html.replace(/<\/p>\s*<p>/g, '\n\n').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').trim()
}

/** A kept item as the screen reads it: its exhibit and its questions in order. */
async function preview(c: Course, key: string): Promise<NextResponse> {
  const item = c.items.find(i => i.key === key)
  const set = item ? setOf(c, item.key) : undefined
  if (!item || !set) throw new Refusal(404, W.itemNotFound)
  const supabase = db()
  const qs = await rows(supabase.from('questions').select('question_order, type, question_text, option_a, option_b, option_c, option_d, correct_index, explanation, writing_model_answer, writing_explanation, lesson_key, outcome_key, points').eq('set_id', set.id).order('question_order', { ascending: true }).limit(50), 'questions of a set')
  const cases = await rows(supabase.from('question_cases').select('case_id, title, exhibit_html').eq('set_id', set.id).limit(1), 'case of a set')
  const ordered = [...qs].sort((a, b) => Number(a.question_order) - Number(b.question_order))
  return reply({
    key: item.key, kind: item.kind, title: set.title,
    exhibit: cases.length ? { title: str(cases[0].title), text: exhibitText(str(cases[0].exhibit_html)) } : null,
    questions: ordered.map(q => ({
      text: str(q.question_text), options: [q.option_a, q.option_b, q.option_c, q.option_d].filter((o): o is string => typeof o === 'string'), correct: typeof q.correct_index === 'number' ? q.correct_index : null,
      explanation: str(q.explanation), modelAnswer: str(q.writing_model_answer), markingPoints: str(q.writing_explanation), lesson: str(q.lesson_key), outcome: str(q.outcome_key), points: typeof q.points === 'number' ? q.points : 0,
    })),
  })
}

/** Deletes draft sets of the course and says how many went. A published set is never deleted here. */
async function deleteDrafts(courseId: string, only: { version: number; key: string } | null): Promise<number> {
  let q = db().from('question_sets').delete().eq('course_id', courseId).eq('status', 'draft')
  if (only) q = q.eq('design_version', only.version).eq('item_key', only.key)
  const { data, error } = await q.select('id')
  if (error) {
    console.error('course assessments: the sets were not deleted', errorCode(error))
    if (errorCode(error) === COURSE_STANDS_STILL) throw new Refusal(409, PW.standsStill)
    throw new Refusal(500, W.somethingWrong)
  }
  return Array.isArray(data) ? data.length : 0
}

export async function handleAssessments(req: NextRequest): Promise<NextResponse> {
  return guarded(req, () => assessments(req))
}
/** TD2: the same assessments tool for the adviser's door (lib/adviser-door/door.ts), which builds `req` itself from fixed fields. Nothing else may call it. */
export async function assessmentsForTheDoor(req: NextRequest): Promise<NextResponse> {
  return served(() => assessments(req))
}
async function assessments(req: NextRequest): Promise<NextResponse> {
  {
    if (req.method === 'GET') {
      const courseId = courseIdOf(req.nextUrl.searchParams.get('course'))
      const c = await readCourse(courseId)
      const key = req.nextUrl.searchParams.get('key')
      if (key !== null) return preview(c, key)
      const jobs = await recentJobs(courseId)
      const running = jobOf(jobs.find(j => j.state === 'running'))
      // CS4: a plan that can no longer be used makes nothing, and what was made from it can still be read and taken away.
      const works = c.planned.choices !== null
      const madeNow = running && works ? await compiledItem(c, running.making.key, running.making) : null
      const current = running !== null && madeNow !== null && madeNow.ok && isCurrentAssessment(running.making, c.design.version, madeNow.sha)
      const { used, unread } = await usedOf(courseId, c.design.version)
      const most = mostOf(c)
      const compiledNow = new Map<string, Compiled>()
      const items: { key: string; kind: string; title: string; outcomes: number; state: string; missing: string[]; questions: number; score: number; old: boolean; blocked: string }[] = []
      // Read once for the whole list (a prompt is built for every ready or kept item).
      const subjects = await readSubjects()
      for (const item of c.items) {
        const set = setOf(c, item.key)
        const missing = missingOf(c, item)
        const state = set ? (set.status === 'published' || (!isLive(c.planned) && itemChapter(c.design, item) <= chaptersLive(c.planned.course)) ? 'published' : 'made') : missing.length ? 'waiting' : 'ready'
        // Whether a press would start it, known BEFORE the press: a tax item none of whose lessons states a date, a kept item whose lesson was taken away.
        const now = state === 'ready' || state === 'made' ? works ? await compiledItem(c, item.key, null, subjects) : { ok: false as const, why: 'plan' as const, missing: [] } : null
        if (now) compiledNow.set(item.key, now)
        items.push({
          key: item.key, kind: item.kind, title: item.title, outcomes: item.outcomes.length,
          state,
          missing, questions: set?.questions ?? 0, score: set?.score ?? 0, old: set !== undefined && oldSet(c, item, set), blocked: now && !now.ok ? blockedOf(now) : '',
        })
      }
      const nextItem = items.find(i => i.state === 'ready' && i.blocked === '')
      const next = nextItem ? compiledNow.get(nextItem.key) ?? null : null
      const chars = next && next.ok ? next.compiled.text.length : 0
      const cause = running && current ? assessmentSpent(running.making, used, c.items.length) : null
      // PG2: beside a published chapter nothing is taken away in one press.
      const drafts = chaptersLive(c.planned.course) > 0 && !isLive(c.planned) ? [] : c.sets.filter(s => s.status === 'draft')
      return reply({
        version: c.design.version,
        items,
        made: items.filter(i => i.state === 'made' || i.state === 'published').length,
        // How many draft sets "Take all the assessments away" would delete, and how many of them are of an earlier design.
        drafts: drafts.length,
        earlier: drafts.filter(s => s.version !== c.design.version).length,
        making: running && current ? { job: running.id, key: running.making.key, problems: running.making.problems, waits: cause !== null, why: whyOf(cause, most) } : null,
        spent: used >= most,
        limit: most,
        used,
        unread,
        costMissing: jobs.map(j => readAssessmentMaking(j.steps)).some(m => m !== null && m.version === c.design.version && (m.unpaid ?? 0) > 0),
        stale: running !== null && !current,
        staleCost: running !== null && !current ? formatUsd(running.cost / 1000000) : '',
        date: running && current ? running.making.date : next && next.ok ? next.date : null,
        estimates: chars ? {
          one: formatUsd(estimateUsd([chars], ASSESSMENT_MAX_TOKENS)),
          most: formatUsd(estimateUsd(Array.from({ length: Math.max(0, most - used) }, () => chars + 4000), ASSESSMENT_MAX_TOKENS)),
        } : { one: '', most: '' },
      })
    }
    if (req.method !== 'POST') throw bad()
    const body = await readBody(req, MAX_ANSWER_BODY_CHARS)
    const courseId = courseIdOf(body.courseId)
    const action = body.action
    if (action === 'clear') {
      const p = await readPlanned(courseId)
      changeable(p); notLive(p, 1)
      onlyFields(body, ['courseId', 'action', 'drafts'])
      // The screen asked first, with this number: when it no longer holds, nothing is taken away. CS6: the design is not read: the items go also when it can no longer be.
      const held = await draftsHeld(courseId)
      if (body.drafts !== held || held === 0) throw new Refusal(409, W.clearCount)
      for (const row of (await recentJobs(courseId)).filter(j => j.state === 'running')) await store.cancel(String(row.id))
      return reply({ removed: await deleteDrafts(courseId, null) })
    }
    const c = await readCourse(courseId)
    // Only an answer that still waits can be ended on a published course.
    if (action !== 'cancel') changeable(c.planned)
    // PG2: a test of a published chapter stands still while the later ones are made.
    const untouched = (item: DesignItem | undefined) => { if (item) notLive(c.planned, itemChapter(c.design, item)) }

    if (action === 'start') {
      onlyFields(body, ['courseId', 'action', 'key'], ['again'])
      if (body.again !== undefined && typeof body.again !== 'boolean') throw bad()
      const item = c.items.find(i => i.key === body.key)
      if (!item) throw new Refusal(409, W.noItem)
      untouched(item)
      const set = setOf(c, item.key)
      // A kept item is made again only with the clear word, and never once it is published.
      if (set && set.status !== 'draft') throw new Refusal(409, W.published)
      if (set && body.again !== true) throw new Refusal(409, W.alreadyMade)
      const made = await compiledItem(c, item.key, null)
      if (!made.ok) throw new Refusal(409, whyNot(made))
      for (const row of (await recentJobs(courseId)).filter(j => j.state === 'running')) {
        const job = jobOf(row)
        const same = job ? await compiledItem(c, job.making.key, job.making) : null
        // One item at a time. A making that can still be continued is never closed without the user's word.
        if (job && same && same.ok && isCurrentAssessment(job.making, c.design.version, same.sha)) throw new Refusal(409, W.makingExists, { job: job.id, key: job.making.key })
        await store.cancel(String(row.id))
      }
      const inserted = await db().from('production_jobs').insert({ kind: JOB_KIND, state: 'running', subject_kind: 'course', subject_id: courseId, steps: [newAssessmentMaking(item.key, c.design.version, made.sha, made.date)], error_code: idleMarker(0), started_at: new Date().toISOString() }).select('id').single()
      // Two presses in the same moment: the database takes one running making a course (the index of migration 0065).
      if (inserted.error && errorCode(inserted.error) === '23505') {
        const other = (await recentJobs(courseId)).map(jobOf).find(j => j !== null && j.state === 'running')
        throw new Refusal(409, W.makingExists, other ? { job: other.id, key: other.making.key } : undefined)
      }
      if (inserted.error || !inserted.data) {
        console.error('course assessments: the making was not started', inserted.error ? errorCode(inserted.error) : 'no row')
        throw new Refusal(500, W.somethingWrong)
      }
      // At the design's ceiling the making is still opened — an outside AI's answer can be pasted into it — and the reply says so.
      return reply({ job: (inserted.data as Row).id, key: item.key, spent: (await usedOf(courseId, c.design.version)).used >= mostOf(c) }, 201)
    }

    if (action === 'remove') {
      onlyFields(body, ['courseId', 'action', 'key'])
      const set = typeof body.key === 'string' ? setOf(c, body.key) : undefined
      if (!set || set.status !== 'draft') throw new Refusal(409, W.notMade)
      untouched(c.items.find(i => i.key === set.key))
      // The item's own part-made answer is closed first: it would save into a set that is going.
      for (const row of (await recentJobs(courseId)).filter(j => j.state === 'running')) if (jobOf(row)?.making.key === set.key) await store.cancel(String(row.id))
      if ((await deleteDrafts(courseId, { version: c.design.version, key: set.key })) !== 1) throw new Refusal(409, W.notMade)
      return reply({ removed: 1 })
    }

    if (action === 'answer') {
      onlyFields(body, ['courseId', 'action', 'job', 'text'])
      if (typeof body.text !== 'string' || body.text.trim() === '' || body.text.length > MAX_ANSWER_CHARS) throw new Refusal(400, W.answerNeeded)
      const pasted = await readJob(courseId, courseIdOf(body.job))
      untouched(c.items.find(i => i.key === pasted.making.key))
      return advance(courseId, c, pasted, body.text)
    }
    onlyFields(body, ['courseId', 'action', 'job'])
    const job = await readJob(courseId, courseIdOf(body.job))
    if (job.state !== 'running') throw new Refusal(409, W.makingOver)
    if (action === 'cancel') {
      await store.cancel(job.id)
      return reply({ success: true })
    }
    untouched(c.items.find(i => i.key === job.making.key))
    if (action === 'prompt') {
      const made = await compiledItem(c, job.making.key, job.making)
      if (!made.ok || !isCurrentAssessment(job.making, c.design.version, made.sha)) {
        await store.cancel(job.id)
        throw new Refusal(409, W.itemChanged)
      }
      return reply({ key: job.making.key, prompt: assessmentPromptOf(job.making, made.compiled.text) })
    }
    if (action !== 'step') throw bad()
    return advance(courseId, c, job, null)
  }
}
