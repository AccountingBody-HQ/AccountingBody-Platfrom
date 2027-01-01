// The quality stage's admin API handler (release B4; stage 6 of the Course Planner). It checks the session first,
// reads its body field by field and rebuilds every prompt from the database: a written lesson with the passages of
// the sources it cites, or the whole course. Nothing the browser sends is used as a prompt.
// A check is ONE answer — the checking model's (never the platform's own writer: the owner's decision D1150), asked
// only on a press (D1149), or one pasted from an outside AI. It is read by the engine's rules and kept at once by the
// database function course_check_store (migrations/0066_course_quality.sql), which refuses it when the text changed
// meanwhile and closes the check's record in the same step. What a check says changes nothing: the lesson stays as it is.
// The sign-off is made by the database too (course_sign): only when every check is of the text as it stands.
import type { NextRequest, NextResponse } from 'next/server'
import { checkAcademicAnswer, checkClaimsAnswer, compileAcademicPrompt, compileClaimsPrompt, isCheckPrompt } from '@/lib/content-engine'
import type { AcademicInput, ClaimsInput, KeptSource } from '@/lib/content-engine'
import { CUT_BEFORE_A_WORD, because, cutProblem } from '@/lib/ai-why'
import { askAi } from '@/lib/content-studio/ai'
import { CHECK_MODEL, MAX_ANSWER_CHARS, MAX_OUTPUT_TOKENS_CHECK, OUTSIDE_AI_MODEL } from '@/lib/content-studio/config'
import { CHECK_PRICES, estimateUsd, formatUsd } from '@/lib/content-studio/cost'
import { addedLevelName } from '@/lib/content-studio/qualification-levels'
import { LEVEL_OPTIONS } from '@/lib/content-studio/wording'
import { readItems, type DesignItem } from '@/lib/course-assessments/brief'
import { exhibitText } from '@/lib/course-assessments/http'
import { readDesign, type ApprovedDesign } from '@/lib/course-lessons/brief'
import { refreshCourseCaches } from '@/lib/course-cache'
import { answered, counted, cutOff, refusedPaste, rejected, unanswered, uncounted, unpaid } from '@/lib/course-lessons/making'
import { makingStore } from '@/lib/course-making'
import { MAX_ANSWER_BODY_CHARS, Refusal, bad, call, costMicros, countedFor, courseIdOf, courseRequests, db, guarded, idleMarker, isLive as liveWhole, notLive, onlyFields, readBody, readPlanned, release, reply, served, usable } from '@/lib/course-planner/http'
import { chapterOf, chaptersLive, chaptersNext, itemChapter } from '@/lib/course-parts'
import { chaptersWords } from '@/lib/lesson-numbers'
import { checkRead } from '@/lib/db-check'
import { errorCode } from '@/lib/recycle-bin'
import { readSubjects } from '@/lib/subjects'
import { checkedSections, claimsInputOf, reviewInputOf, type KeptItem, type WrittenLesson } from './brief'
import { CHECK_CUT_OFF_PROBLEM, CHECK_MAKING_LIMITS, COURSE_KEY, checkPromptOf, checkSpent, checksCounted, checksMost, isCurrentCheck, isSubject, newCheckMaking, readCheckMaking, type CheckKind, type CheckMaking, type CheckSpent } from './making'
import { QUALITY_WORDING as W } from './wording'

const JOB_KIND = 'course-check'
const JOB_COLUMNS = 'id, state, steps, error_code, cost_micros'
/** Room in the estimate for the problems of a refused answer, which the next prompt names. */
const PROBLEMS_ROOM = 4000
type Row = Record<string, unknown>
type SubjectState = 'missing' | 'uncited' | 'unchecked' | 'old' | 'fresh' | 'made'
interface StateRow { kind: string; key: string; state: SubjectState; stamp: string; check: string }
interface KeptCheck { id: string; kind: CheckKind; key: string; model: string; at: string; result: Row }
interface Job { id: string; state: string; making: CheckMaking; marker: string; cost: number }
interface Course { planned: Awaited<ReturnType<typeof readPlanned>>; design: ApprovedDesign; plan: DesignItem[]; state: StateRow[]; whole: string; written: WrittenLesson[]; /** P1Z: what search results show of each written lesson. */ short: { key: string; title: string; summary: string }[]; checks: KeptCheck[] }

const store = makingStore('course checks', { lost: W.makingLost, pasteLost: W.pasteLost, gone: W.makingGone, busy: W.stepBusy, over: W.makingOver })

async function rows(read: PromiseLike<{ data: unknown; error: unknown }>, label: string): Promise<Row[]> {
  const got = checkRead(await read as never, `course checks: ${label}`)
  if (!got.ok) throw new Refusal(500, W.somethingWrong)
  return ((got.data ?? []) as unknown as Row[])
}
/** A change that visitors meet: when no answer came it may stand, so their copy is read anew (CS8). */
async function visible(change: Promise<unknown>): Promise<void> {
  try {
    await change
  } catch (error) {
    if (error instanceof Refusal && error.status === 504) refreshCourseCaches()
    throw error
  }
}
/** A read-only function of the database: its answer, or the tool's own general sentence. */
async function asked(fn: string, args: Row, label: string): Promise<unknown> {
  try {
    return await call(fn, args, label)
  } catch {
    throw new Refusal(500, W.somethingWrong)
  }
}
const isRecord = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value)
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
const STATES: readonly SubjectState[] = ['missing', 'uncited', 'unchecked', 'old', 'fresh', 'made']

/** The course as the checks need it. The database's own account of it (every text's fingerprint) is read FIRST: a text that changes while the rest is read then no longer fits its fingerprint, and the save refuses. */
async function readCourse(courseId: string): Promise<Course> {
  const planned = await readPlanned(courseId)
  const supabase = db()
  const approved = await rows(supabase.from('course_designs').select('version, state, design').eq('course_id', courseId).eq('state', 'approved').limit(1), 'approved design')
  if (approved.length === 0) throw new Refusal(409, W.noDesign)
  const design = readDesign(approved[0].version, approved[0].design)
  const plan = readItems(approved[0].design)
  if (!design || !plan) throw new Refusal(409, W.designUnread)
  const answer = await asked('course_quality_state', { p_course: courseId }, 'read the state of the checks')
  const state = (Array.isArray(answer) ? answer : []).filter(isRecord).map(s => ({ kind: str(s.kind), key: str(s.key), state: STATES.includes(s.state as SubjectState) ? s.state as SubjectState : 'missing', stamp: str(s.stamp), check: str(s.check_id) }))
  const whole = str(await asked('course_state_stamp', { p_course: courseId }, 'read the fingerprint of the course'))
  const lessonRows = (await rows(supabase.from('course_lessons').select('id, lesson_key').eq('course_id', courseId).limit(200), 'lesson rows')).filter(l => typeof l.lesson_key === 'string')
  const links = lessonRows.length ? await rows(supabase.from('course_lesson_articles').select('lesson_id, article_id').in('lesson_id', lessonRows.map(l => l.id)), 'links') : []
  const items = links.map(l => l.article_id)
  const texts = items.length ? await rows(supabase.from('articles').select('id, title, content_blocks, ai_summary').in('id', items), 'lesson items') : []
  const uses = items.length ? await rows(supabase.from('content_source_uses').select('source_id, article_id, used_for').in('article_id', items).limit(1000), 'cited sources') : []
  const sourceIds = Array.from(new Set(uses.map(u => u.source_id)))
  const sources = sourceIds.length ? await rows(supabase.from('content_sources').select('id, title, publisher, read_on, passage').in('id', sourceIds), 'sources') : []
  const written: WrittenLesson[] = [], short: Course['short'] = []
  for (const l of design.lessons) {
    const row = lessonRows.find(r => r.lesson_key === l.key)
    const item = row ? texts.find(t => t.id === links.find(x => x.lesson_id === row.id)?.article_id) : undefined
    if (!item) continue
    const cited: KeptSource[] = uses.filter(u => u.article_id === item.id).flatMap(u => {
      const s = sources.find(x => x.id === u.source_id)
      return s ? [{ id: str(u.used_for), title: str(s.title), publisher: str(s.publisher), readOn: str(s.read_on), passage: str(s.passage) }] : []
    }).sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))
    // PG2: only the lessons of the chapters that go out next are read, checked and signed.
    if (!state.some(s => s.kind === 'claims' && s.key === l.key)) continue
    written.push({ key: l.key, title: str(item.title).trim() || l.title, sections: checkedSections(isRecord(item.content_blocks) ? item.content_blocks.sections : null), sources: cited })
    short.push({ key: l.key, title: l.title, summary: str(item.ai_summary) })
  }
  const kept = await rows(supabase.from('course_checks').select('id, kind, subject_key, model, checked_at, result').eq('course_id', courseId).limit(200), 'kept checks')
  const checks: KeptCheck[] = kept.filter(k => isSubject(k.kind, k.subject_key)).map(k => ({ id: str(k.id), kind: k.kind as CheckKind, key: str(k.subject_key), model: str(k.model), at: str(k.checked_at), result: isRecord(k.result) ? k.result : {} }))
  return { planned, design, plan: plan.filter(i => state.some(s => s.kind === 'item' && s.key === i.key)), state, whole, written, short, checks }
}

/** The kept assessment items of the approved design with their questions, for the review. */
async function readKeptItems(courseId: string, version: number): Promise<KeptItem[]> {
  const supabase = db()
  const sets = await rows(supabase.from('question_sets').select('id, item_key').eq('course_id', courseId).eq('design_version', version).limit(100), 'sets')
  if (sets.length === 0) return []
  const ids = sets.map(s => s.id)
  const questions = await rows(supabase.from('questions').select('set_id, question_order, question_text, option_a, option_b, option_c, option_d, correct_index, explanation, writing_model_answer, writing_explanation').in('set_id', ids).order('question_order', { ascending: true }).limit(1000), 'questions')
  const cases = await rows(supabase.from('question_cases').select('set_id, title, exhibit_html').in('set_id', ids).limit(100), 'exhibits')
  return sets.map(s => {
    const exhibit = cases.find(c => c.set_id === s.id)
    return {
      key: str(s.item_key),
      exhibit: exhibit ? { title: str(exhibit.title), text: exhibitText(str(exhibit.exhibit_html)) } : null,
      questions: questions.filter(q => q.set_id === s.id).sort((a, b) => num(a.question_order) - num(b.question_order)).map(q => ({
        text: str(q.question_text), options: [q.option_a, q.option_b, q.option_c, q.option_d].filter((o): o is string => typeof o === 'string'),
        correct: typeof q.correct_index === 'number' ? q.correct_index : null, explanation: str(q.explanation), modelAnswer: str(q.writing_model_answer), markingPoints: str(q.writing_explanation),
      })),
    }
  })
}

/** The design as a review of the first chapters reads it (PG2): what these lessons teach, and a title that says that more follow. */
function partDesign(c: Course): ApprovedDesign {
  const next = chaptersNext(c.planned.course)
  if (next === null) return c.design
  const lessons = lessonsOf(c), taught = new Set(lessons.flatMap(l => l.outcomes)), title = c.design.title || String(c.planned.course.title)
  return { ...c.design, title: `${title.slice(0, 200)} (${chaptersWords(next).toLowerCase()} of ${c.design.chapters.length}; the later chapters follow)`, lessons, outcomes: c.design.outcomes.filter(o => taught.has(o.id)) }
}
/** The lessons of the chapters that go out next, all of them for a whole course. */
const lessonsOf = (c: Course) => c.design.lessons.filter(l => c.state.some(s => s.kind === 'claims' && s.key === l.key))

type Compiled =
  | { ok: true; prompt: string; id: string; version: string; stamp: string; read: (raw: string) => { problems: string[]; result: unknown } }
  | { ok: false; error: string }

const stateOf = (c: Course, check: CheckKind, key: string): StateRow | undefined => c.state.find(s => s.kind === check && s.key === key)

/** The prompt of a check as it would be made now, tied to the database's fingerprint of what it reads. */
async function compiledCheck(courseId: string, c: Course, check: CheckKind, key: string): Promise<Compiled> {
  const row = stateOf(c, check, key)
  if (!row) return { ok: false, error: W.noSubject }
  if (row.state === 'missing') return { ok: false, error: check === 'claims' ? W.notWritten : W.reviewWaits }
  if (row.state === 'uncited') return { ok: false, error: W.uncited }
  if (check === 'claims') {
    const lesson = c.written.find(w => w.key === key)
    if (!lesson) return { ok: false, error: W.notWritten }
    const input: ClaimsInput = claimsInputOf(lesson)
    const made = compileClaimsPrompt(input)
    if (!isCheckPrompt(made)) return { ok: false, error: W.cannotCheck(made.problems[0]) }
    return { ok: true, prompt: made.text, id: made.promptId, version: made.promptVersion, stamp: row.stamp, read: raw => checkClaimsAnswer(raw, input) }
  }
  const choices = usable(c.planned).choices
  const level = LEVEL_OPTIONS.find(o => o.id === choices.level)?.label ?? addedLevelName(choices.level, await readSubjects())
  const input: AcademicInput = reviewInputOf([level, choices.difficulty].filter(Boolean).join(', '), partDesign(c), choices.title, c.written, c.plan, await readKeptItems(courseId, c.design.version))
  const made = compileAcademicPrompt(input)
  if (!isCheckPrompt(made)) return { ok: false, error: W.cannotCheck(made.problems[0]) }
  return { ok: true, prompt: made.text, id: made.promptId, version: made.promptVersion, stamp: row.stamp, read: raw => checkAcademicAnswer(raw, input) }
}

function jobOf(row: Row | null | undefined): Job | null {
  const making = row ? readCheckMaking(row.steps) : null
  return row && making ? { id: String(row.id), state: String(row.state), making, marker: str(row.error_code), cost: num(row.cost_micros) } : null
}
async function recentJobs(courseId: string): Promise<Row[]> {
  return rows(db().from('production_jobs').select(`${JOB_COLUMNS}, created_at`).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).order('created_at', { ascending: false }).order('id', { ascending: true }).limit(200), 'makings')
}
async function readJob(courseId: string, jobId: string): Promise<Job> {
  const found = await rows(db().from('production_jobs').select(JOB_COLUMNS).eq('id', jobId).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).limit(1), 'making')
  const job = jobOf(found[0])
  if (!job) throw new Refusal(409, W.makingOver)
  return job
}
async function usedOf(courseId: string, version: number): Promise<{ used: number; unread: number }> {
  const n = countedFor(await courseRequests(courseId, W.somethingWrong), JOB_KIND, version)
  return { used: checksCounted(n.requests, n.failed), unread: n.unread }
}
const whyOf = (cause: CheckSpent, most: number): string | null => (cause === null ? null : cause === 'design' ? W.waitsDesign(most) : cause === 'cut' ? W.waitsCut : W.waitsTries)
const checkCost = (answer: { inputTokens?: number | null; outputTokens?: number | null }): number => costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0, CHECK_PRICES)

/** One answer for a check: the checking model is asked once (`outside` null) or the pasted answer is taken; read by the engine's rules; kept at once when it stands. */
async function advance(courseId: string, c: Course, job: Job, outside: string | null): Promise<NextResponse> {
  if (job.state !== 'running') throw new Refusal(409, W.makingOver)
  const made = await compiledCheck(courseId, c, job.making.check, job.making.key)
  if (!made.ok || !isCurrentCheck(job.making, c.design.version, made.id, made.stamp)) {
    await store.cancel(job.id)
    throw new Refusal(409, W.textChanged)
  }
  const mine = await store.claim(job)
  try {
    let m = job.making
    let text: string
    if (outside !== null) text = outside
    else {
      const lessons = c.design.lessons.length
      const cause = checkSpent(m, (await usedOf(courseId, c.design.version)).used, lessons)
      if (cause) {
        await store.keep(job, mine, m)
        return reply({ state: 'waiting', error: whyOf(cause, checksMost(lessons)), problems: m.problems }, 422)
      }
      // The request is counted and written BEFORE it is made; the tokens and the cost follow the answer.
      m = counted(m)
      await store.hold(job, mine, m)
      const answer = await askAi(checkPromptOf(m, made.prompt, true), MAX_OUTPUT_TOKENS_CHECK, CHECK_MODEL)
      if (!answer.ok && answer.noKey) {
        await store.keep(job, mine, uncounted(m))
        return reply({ state: 'running', error: W.aiNoKey }, 502)
      }
      const added = await store.paidFor(job, checkCost(answer))
      m = answered(m, answer.inputTokens ?? null, answer.outputTokens ?? null)
      if (!added) m = unpaid(m)
      if (!answer.ok) {
        // Nothing came back at all: the request stays counted in the record, and is forgiven in the design's count (up to the limit).
        if (answer.inputTokens == null && answer.outputTokens == null) m = unanswered(m)
        await store.keep(job, mine, m)
        return reply({ state: 'running', error: because(W.aiFailed, answer.why) }, 502)
      }
      if (answer.stopReason === 'max_tokens') {
        m = cutOff(m, cutProblem(answer.text, CHECK_CUT_OFF_PROBLEM))
        await store.keep(job, mine, m)
        if (m.cut >= CHECK_MAKING_LIMITS.cuts) return reply({ state: 'waiting', error: W.waitsCut, problems: m.problems }, 422)
        if (answer.text.trim() === '') return reply({ state: 'running', error: CUT_BEFORE_A_WORD }, 502)
        return reply({ state: 'running', retry: true, problems: m.problems })
      }
      text = answer.text
    }
    const { problems, result } = made.read(text)
    if (!result) {
      m = outside === null ? rejected(m, problems) : refusedPaste(m, problems)
      await store.keep(job, mine, m, outside !== null)
      if (outside === null && m.tries >= CHECK_MAKING_LIMITS.tries) return reply({ state: 'waiting', error: W.waitsTries, problems: m.problems }, 422)
      return reply({ state: 'running', retry: true, problems: m.problems })
    }
    if (outside !== null) m = { ...m, outside: m.outside + 1 }
    try {
      await call('course_check_store', {
        p_course: courseId, p_version: c.design.version, p_kind: m.check, p_key: m.key, p_stamp: m.stamp,
        p_check: { prompt_id: made.id, prompt_version: made.version, model: outside === null ? CHECK_MODEL : OUTSIDE_AI_MODEL, result }, p_job: job.id, p_claim: mine, p_steps: [{ ...m, tries: 0, problems: [] }],
      }, 'keep a check', W.saveRefused)
    } catch (error) {
      // The answer could be read but was not kept: what it cost already stands in the record, and the claim is given back below.
      await store.keep(job, mine, m, outside !== null)
      throw error
    }
    return reply({ state: 'saved', check: m.check, key: m.key, ...factsOf(m.check, result as Row) }, 201)
  } catch (error) {
    await release(job, mine)
    throw error
  }
}

/** What the list says of a kept check: how many sentences of each kind, how many cited ones it left out (`missed`) or set aside as no fact or a calculation only (`aside`), and how many sentences there are to look at (each once; those set aside too, when they are more than those judged); or the lowest score. */
export function factsOf(check: CheckKind, result: Row): Row {
  if (check === 'academic') return { lowest: num(result.lowest) }
  const n = isRecord(result.counts) ? result.counts : {}
  const missed = Array.isArray(result.missed) ? result.missed.length : 0
  const aside = Array.isArray(result.aside) ? result.aside.length : 0
  const said = (Array.isArray(result.statements) ? result.statements : []).filter(isRecord), places = (list: unknown): string[] => (Array.isArray(list) ? list.filter(isRecord).map(t => str(t.at)) : [])
  // Set aside more often than judged, among the sentences that carry a mark: whether that is right is for a person to see.
  const judged = new Set(said.filter(s => Array.isArray(s.cites) && s.cites.length > 0 && ['supported', 'not-supported'].includes(str(s.verdict))).map(s => str(s.at)))
  const look = new Set([...said.filter(s => ['not-supported', 'no-source', 'calculation-wrong'].includes(str(s.verdict))).map(s => str(s.at)), ...places(result.missed), ...(aside > judged.size ? places(result.aside) : [])])
  return { counts: { supported: num(n.supported), notSupported: num(n['not-supported']), noSource: num(n['no-source']), calculationWrong: num(n['calculation-wrong']), missed, aside, look: look.size } }
}

/** The sign-off in force for what goes out next. PG2: `standing` names the one that the published chapters rest on; it is shown while nothing newer is signed, and never taken back alone. */
async function signoffOf(courseId: string, whole: string): Promise<Row | null> {
  const found = (await rows(db().from('course_signoffs').select('id, signer, state_stamp, signed_at, withdrawn_at, went_live_at').eq('course_id', courseId).order('signed_at', { ascending: false }).limit(50), 'sign-offs')).find(s => s.withdrawn_at === null)
  return found ? { id: found.id, signer: str(found.signer), at: str(found.signed_at), current: str(found.state_stamp) === whole, standing: found.went_live_at != null } : null
}

/** The summary the person who signs is shown. The database counts the same facts itself and keeps them with the sign-off, beside what the checks found (migrations/0067_course_publish.sql). */
function summaryOf(c: Course): Row {
  const kept = c.state.filter(s => s.state === 'fresh').map(s => c.checks.find(k => k.id === s.check)).filter((k): k is KeptCheck => k !== undefined)
  const sum = (field: string) => kept.filter(k => k.kind === 'claims').reduce((n, k) => n + num((factsOf('claims', k.result).counts as Row)[field]), 0)
  return { notSupported: sum('notSupported'), noSource: sum('noSource'), calculationWrong: sum('calculationWrong'), missed: sum('missed'), aside: sum('aside'), lowestScore: num(kept.find(k => k.kind === 'academic')?.result.lowest), uncited: c.state.filter(s => s.state === 'uncited').length }
}
const isReady = (c: Course): boolean => c.state.length > 0 && c.state.every(s => s.state === 'fresh' || s.state === 'uncited' || s.state === 'made')

/** Published whole: visitors read it, and nothing of it changes until it is taken back (migration 0067). */
const isLive = (c: Course): boolean => liveWhole(c.planned)
/** PG2: what is chosen to go out is what visitors read already. */
const nothingNew = (c: Course): boolean => isLive(c) || (chaptersLive(c.planned.course) > 0 && chaptersNext(c.planned.course) === chaptersLive(c.planned.course))

export async function handleQuality(req: NextRequest): Promise<NextResponse> {
  return guarded(req, () => quality(req))
}
/** TD2: the same quality tool for the adviser's door (lib/adviser-door/door.ts), which builds `req` itself from fixed fields. Nothing else may call it. */
export async function qualityForTheDoor(req: NextRequest): Promise<NextResponse> {
  return served(() => quality(req))
}
async function quality(req: NextRequest): Promise<NextResponse> {
  {
    if (req.method === 'GET') {
      const q = req.nextUrl.searchParams
      const courseId = courseIdOf(q.get('course'))
      const c = await readCourse(courseId)
      const [kind, key] = [q.get('check'), q.get('key')]
      if (kind !== null || key !== null) {
        const kept = c.checks.find(k => k.kind === kind && k.key === key)
        if (!kept) throw new Refusal(404, W.notKept)
        const old = stateOf(c, kept.kind, kept.key)?.state !== 'fresh'
        // The names of the sources its numbers stand for: only while the text is the one that was checked (the numbers may stand for others since).
        const sources = old ? [] : (c.written.find(w => kept.kind === 'claims' && w.key === kept.key)?.sources ?? []).map(s => ({ id: s.id, title: s.title, publisher: s.publisher }))
        return reply({ check: kept.kind, key: kept.key, title: c.design.lessons.find(l => l.key === kept.key)?.title ?? '', model: kept.model, at: kept.at, old, sources, result: kept.result })
      }
      const jobs = await recentJobs(courseId)
      const running = jobOf(jobs.find(j => j.state === 'running'))
      // A check whose prompt cannot be built says why beside its own button; it never takes the whole stage away. A failed read still does.
      const tried = async (check: CheckKind, k: string): Promise<Compiled> => {
        try {
          return await compiledCheck(courseId, c, check, k)
        } catch (error) {
          if (error instanceof Refusal && error.status < 500) return { ok: false, error: error.error }
          throw error
        }
      }
      const now = running ? await tried(running.making.check, running.making.key) : null
      const current = running !== null && now !== null && now.ok && isCurrentCheck(running.making, c.design.version, now.id, now.stamp)
      const { used, unread } = await usedOf(courseId, c.design.version)
      const lessons = c.design.lessons.length
      const most = checksMost(lessons)
      const view = (check: CheckKind, k: string) => {
        const row = stateOf(c, check, k)
        const kept = c.checks.find(x => x.kind === check && x.key === k)
        return { key: k, state: row?.state ?? 'missing', at: kept?.at ?? '', ...(kept ? factsOf(check, kept.result) : {}) }
      }
      // The most ONE press of that very check can cost, or what stops it; neither where there is nothing to check yet.
      const price = async (check: CheckKind, k: string) => {
        if (!['unchecked', 'old', 'fresh'].includes(stateOf(c, check, k)?.state ?? '')) return { cost: '', why: '' }
        const made = await tried(check, k)
        return made.ok ? { cost: formatUsd(estimateUsd([made.prompt.length + PROBLEMS_ROOM], MAX_OUTPUT_TOKENS_CHECK, CHECK_PRICES)), why: '' } : { cost: '', why: made.error }
      }
      const lessonRows: Row[] = []
      for (const l of lessonsOf(c)) {
        // PG2: a published lesson keeps the check it went live with; it is read, not made again.
        const out = chapterOf(c.design, l.key) <= chaptersLive(c.planned.course)
        lessonRows.push({ title: l.title, ...view('claims', l.key), ...(out ? { cost: '', why: '' } : await price('claims', l.key)), live: out })
      }
      const reviewRow = { ...view('academic', COURSE_KEY), ...(await price('academic', COURSE_KEY)) }
      const cause = running && current ? checkSpent(running.making, used, lessons) : null
      return reply({
        version: c.design.version,
        lessons: lessonRows,
        items: c.plan.map(i => ({ key: i.key, title: i.title, made: c.state.some(s => s.kind === 'item' && s.key === i.key && s.state === 'made'), live: itemChapter(c.design, i) <= chaptersLive(c.planned.course) })),
        review: reviewRow,
        making: running && current ? { job: running.id, check: running.making.check, key: running.making.key, problems: running.making.problems, waits: cause !== null, why: whyOf(cause, most) } : null,
        spent: used >= most, limit: most, used, unread,
        costMissing: jobs.map(j => readCheckMaking(j.steps)).some(m => m !== null && m.version === c.design.version && (m.unpaid ?? 0) > 0),
        stale: running !== null && !current,
        staleCost: running !== null && !current ? formatUsd(running.cost / 1000000) : '',
        ready: isReady(c), state: c.whole, summary: summaryOf(c),
        // P1Z: the sign-off stands on the short summaries too (migration 0076): the person who signs reads them first.
        short: c.short, signoff: await signoffOf(courseId, c.whole),
        part: { chapters: c.design.chapters.map(x => x.title), next: chaptersNext(c.planned.course), live: isLive(c) ? c.design.chapters.length : chaptersLive(c.planned.course) },
        live: { on: nothingNew(c), address: `/free-courses/${str(c.planned.course.slug)}` },
      })
    }
    if (req.method !== 'POST') throw bad()
    const body = await readBody(req, MAX_ANSWER_BODY_CHARS)
    const courseId = courseIdOf(body.courseId)
    const action = body.action

    if (action === 'withdraw') {
      onlyFields(body, ['courseId', 'action', 'signoff'])
      await call('course_sign_withdraw', { p_course: courseId, p_signoff: courseIdOf(body.signoff) }, 'take a sign-off back', W.withdrawRefused)
      return reply({ success: true })
    }
    // Taking a course back needs nothing of it but that it is live, so it works whatever else cannot be read.
    if (action === 'unpublish') {
      onlyFields(body, ['courseId', 'action'])
      await visible(call('course_unpublish', { p_course: courseId }, 'take a course back', W.unpublishRefused))
      refreshCourseCaches()
      return reply({ success: true })
    }
    const c = await readCourse(courseId)
    if (action === 'publish') {
      onlyFields(body, ['courseId', 'action', 'state'])
      const signed = await signoffOf(courseId, c.whole)
      if (typeof body.state !== 'string' || body.state !== c.whole || nothingNew(c) || !isReady(c) || !signed?.current) throw new Refusal(409, W.publishRefused)
      await visible(call('course_publish', { p_course: courseId, p_version: c.design.version, p_state: body.state }, 'publish a course', W.publishRefused))
      refreshCourseCaches()
      return reply({ success: true }, 201)
    }
    if (action === 'part') {
      onlyFields(body, ['courseId', 'action', 'chapters'])
      // CW7: the number of ALL its chapters is the whole course, said in a number: so the last chapter too is made ready without a person's choice. Nothing goes out by it.
      const all = c.design.chapters.length, wanted = body.chapters === all ? null : body.chapters
      if (wanted !== null && !(typeof wanted === 'number' && Number.isInteger(wanted) && wanted >= 1 && wanted < all)) throw bad()
      if (isLive(c)) throw new Refusal(409, W.liveStands)
      if (wanted !== null && wanted <= chaptersLive(c.planned.course)) throw new Refusal(409, W.partRefused)
      await call('course_release_set', { p_course: courseId, p_chapters: wanted }, 'choose what goes out', W.partRefused)
      return reply({ success: true })
    }
    // A live course stands still: a check of it could not lead to a change, and would be paid for.
    if (nothingNew(c) && (action === 'sign' || action === 'start' || action === 'answer' || action === 'step')) throw new Refusal(409, isLive(c) ? W.liveStands : W.partFirst)
    // PG2: a published lesson keeps the check it went live with.
    const untouched = (m: { check: CheckKind; key: string }) => { if (m.check === 'claims') notLive(c.planned, chapterOf(c.design, m.key) || Infinity) }
    if (action === 'sign') {
      onlyFields(body, ['courseId', 'action', 'state', 'name'])
      const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : ''
      if (name.length < 2 || name.length > 120) throw new Refusal(400, W.signNeedsName)
      if (typeof body.state !== 'string' || body.state !== c.whole || !isReady(c)) throw new Refusal(409, W.signRefused)
      await call('course_sign', { p_course: courseId, p_version: c.design.version, p_state: body.state, p_signer: name }, 'sign a course', W.signRefused)
      return reply({ success: true }, 201)
    }

    if (action === 'start') {
      onlyFields(body, ['courseId', 'action', 'check', 'key'], ['again'])
      if (body.again !== undefined && typeof body.again !== 'boolean') throw bad()
      if (!isSubject(body.check, body.key)) throw new Refusal(409, W.noSubject)
      const [check, key] = [body.check, String(body.key)]
      untouched({ check, key })
      // A check of the text as it stands is made again only with the clear word: it would be paid for twice.
      if (stateOf(c, check, key)?.state === 'fresh' && body.again !== true) throw new Refusal(409, W.alreadyChecked)
      const made = await compiledCheck(courseId, c, check, key)
      if (!made.ok) throw new Refusal(409, made.error)
      for (const row of (await recentJobs(courseId)).filter(j => j.state === 'running')) {
        const job = jobOf(row)
        const same = job ? await compiledCheck(courseId, c, job.making.check, job.making.key) : null
        // One check at a time. One that can still be continued is never closed without the user's word.
        if (job && same && same.ok && isCurrentCheck(job.making, c.design.version, same.id, same.stamp)) throw new Refusal(409, W.makingExists, { job: job.id, check: job.making.check, key: job.making.key })
        await store.cancel(String(row.id))
      }
      const inserted = await db().from('production_jobs').insert({ kind: JOB_KIND, state: 'running', subject_kind: 'course', subject_id: courseId, steps: [newCheckMaking(check, key, c.design.version, made.id, made.stamp)], error_code: idleMarker(0), started_at: new Date().toISOString() }).select('id').single()
      // Two presses in the same moment: the database takes one running check a course (the index of migration 0066).
      if (inserted.error && errorCode(inserted.error) === '23505') {
        const other = (await recentJobs(courseId)).map(jobOf).find(j => j !== null && j.state === 'running')
        throw new Refusal(409, W.makingExists, other ? { job: other.id, check: other.making.check, key: other.making.key } : undefined)
      }
      if (inserted.error || !inserted.data) {
        console.error('course checks: the check was not started', inserted.error ? errorCode(inserted.error) : 'no row')
        throw new Refusal(500, W.somethingWrong)
      }
      return reply({ job: (inserted.data as Row).id, check, key }, 201)
    }

    if (action === 'answer') {
      onlyFields(body, ['courseId', 'action', 'job', 'text'])
      if (typeof body.text !== 'string' || body.text.trim() === '' || body.text.length > MAX_ANSWER_CHARS) throw new Refusal(400, W.answerNeeded)
      const pasted = await readJob(courseId, courseIdOf(body.job))
      untouched(pasted.making)
      return advance(courseId, c, pasted, body.text)
    }
    onlyFields(body, ['courseId', 'action', 'job'])
    const job = await readJob(courseId, courseIdOf(body.job))
    if (job.state !== 'running') throw new Refusal(409, W.makingOver)
    if (action === 'cancel') {
      await store.cancel(job.id)
      return reply({ success: true })
    }
    untouched(job.making)
    if (action === 'prompt') {
      const made = await compiledCheck(courseId, c, job.making.check, job.making.key)
      if (!made.ok || !isCurrentCheck(job.making, c.design.version, made.id, made.stamp)) {
        await store.cancel(job.id)
        throw new Refusal(409, W.textChanged)
      }
      return reply({ check: job.making.check, key: job.making.key, prompt: checkPromptOf(job.making, made.prompt) })
    }
    if (action !== 'step') throw bad()
    return advance(courseId, c, job, null)
  }
}
