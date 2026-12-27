// The lessons tool's admin API handler (the lessons release, B3). It checks
// the session first, reads its body field by field and rebuilds every brief
// from the database: the approved design, the lessons already written and
// the course's kept sources. Nothing the browser sends is used as a prompt.
// EVERY write of a lesson goes through a database function of
// migrations/0063_course_lessons.sql and 0064_course_money.sql (each is one transaction). A lesson is
// ONE answer (the platform's AI's, or one pasted from an outside AI): it is
// checked by the ONE gate and saved at once, and the same call closes the
// making's record. Each call asks the AI at most once.
import type { NextRequest, NextResponse } from 'next/server'
import { compilePrompt, isCompiled, runGate } from '@/lib/content-engine'
import type { CompiledPrompt, EarlierLesson, KeptSource, LessonOutput } from '@/lib/content-engine'
import { citedSources } from '@/lib/content-engine/lesson-gate'
import { askAi } from '@/lib/content-studio/ai'
import { MAX_ANSWER_CHARS, OUTSIDE_AI_MODEL, STUDIO_MODEL } from '@/lib/content-studio/config'
import { estimateUsd, formatUsd } from '@/lib/content-studio/cost'
import { checkRead } from '@/lib/db-check'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { readSubjects } from '@/lib/subjects'
import {
  MAX_ANSWER_BODY_CHARS, Refusal, bad, call, changedOne, claim, costMicros, courseIdOf, db, guarded, idleMarker, markerOf, onlyFields, readBody, readPlanned, release, reply, usable,
  type SourceView,
} from '@/lib/course-planner/http'
import { PLAN_LIMITS } from '@/lib/course-planner/plan'
import { PLANNER_WORDING as PW } from '@/lib/course-planner/wording'
import { briefSha, earlierSummaryOf, lessonBriefOf, lessonItemOf, lessonNumber, lessonPreview, lessonWords, londonDay, needsDate, notAfter, readDesign, taxDateOf, type ApprovedDesign } from './brief'
import { LESSON_MAKING_LIMITS, answered, counted, requestsCounted, cutOff, isCurrentLesson, lessonPromptOf, newLessonMaking, readLessonMaking, refusedPaste, rejected, spentCause, unanswered, unpaid, uncounted, type LessonMaking, type LessonSpent } from './making'
import { LESSONS_WORDING as W } from './wording'

/** The answer room of one lesson (700 to 2,200 words as blocks in JSON). */
export const LESSON_MAX_TOKENS = 8000
const JOB_KIND = 'course-lesson'
const JOB_COLUMNS = 'id, state, steps, error_code'
type Row = Record<string, unknown>

interface Written { key: string; rowId: string; item: string; title: string; words: number; score: number; summary: string; blocks: unknown; updatedAt: string }
interface Job { id: string; state: string; making: LessonMaking; marker: string }
interface Course { planned: Awaited<ReturnType<typeof readPlanned>>; design: ApprovedDesign; written: Written[] }

async function rows(read: PromiseLike<{ data: unknown; error: unknown }>, label: string): Promise<Row[]> {
  const got = checkRead(await read as never, `course lessons: ${label}`)
  if (!got.ok) throw new Refusal(500, W.somethingWrong)
  return ((got.data ?? []) as unknown as Row[])
}

/** The course, its ONE approved design and its written lessons in order. 409 when there is no approved design to write from. */
async function readCourse(courseId: string): Promise<Course> {
  const planned = await readPlanned(courseId)
  const supabase = db()
  const approved = await rows(supabase.from('course_designs').select('version, state, design').eq('course_id', courseId).eq('state', 'approved').limit(1), 'approved design')
  if (approved.length === 0) throw new Refusal(409, W.noDesign)
  const design = readDesign(approved[0].version, approved[0].design)
  if (!design) throw new Refusal(409, W.designUnread)
  const lessonRows = (await rows(supabase.from('course_lessons').select('id, lesson_key').eq('course_id', courseId).limit(200), 'lesson rows')).filter(l => typeof l.lesson_key === 'string')
  const written: Written[] = []
  if (lessonRows.length) {
    const links = await rows(supabase.from('course_lesson_articles').select('lesson_id, article_id').in('lesson_id', lessonRows.map(l => l.id)), 'links')
    const items = links.length ? await rows(supabase.from('articles').select('id, title, content_blocks, ai_summary, quality_score, updated_at').in('id', links.map(l => l.article_id)), 'lesson items') : []
    for (const l of design.lessons) {
      const row = lessonRows.find(r => r.lesson_key === l.key)
      const link = row ? links.find(x => x.lesson_id === row.id) : undefined
      const item = link ? items.find(a => a.id === link.article_id) : undefined
      if (!row || !item) break
      const sections = typeof item.content_blocks === 'object' && item.content_blocks !== null ? (item.content_blocks as Row).sections : null
      written.push({ key: l.key, rowId: String(row.id), item: String(item.id), title: l.title, words: lessonWords(sections), score: typeof item.quality_score === 'number' ? item.quality_score : 0, summary: typeof item.ai_summary === 'string' ? item.ai_summary : '', blocks: item.content_blocks, updatedAt: String(item.updated_at ?? '') })
    }
  }
  return { planned, design, written }
}

/** The kept sources that carry a note, in the order they were added: the place of each is its mark (s1, s2, …). MM1: a source dated after today is none of them. */
const marked = (sources: readonly SourceView[]): SourceView[] => notAfter(sources, londonDay()).filter(s => typeof s.note === 'string' && s.note.trim() !== '').slice(0, PLAN_LIMITS.sources)

const keptOf = (sources: readonly SourceView[]): KeptSource[] =>
  sources.map((s, i) => ({ id: `s${i + 1}`, title: s.title, publisher: s.publisher && s.publisher.trim() !== '' ? s.publisher : 'Publisher not recorded', readOn: s.readOn, passage: s.note as string }))

/** The prompt of lesson `key` as it would be made now (or as a making fixed it: its date and the order of its sources). null when it cannot be made. */
async function compiledLesson(c: Course, key: string, fixed: { date: string | null; sources: readonly string[] } | null): Promise<{ compiled: CompiledPrompt; sha: string; date: string | null; sources: string[] } | null> {
  const subjects = await readSubjects()
  const choices = usable(c.planned).choices
  const n = lessonNumber(c.design, key)
  if (n === 0 || c.written.length < n - 1) return null
  const now = marked(c.planned.sources)
  // A making keeps the order its sources had when it started; a source that is no longer kept ends it.
  const sources = fixed ? fixed.sources.map(id => now.find(s => s.id === id)) : now
  if (sources.some(s => s === undefined)) return null
  // ML1: a tax lesson states the newest "read on" date of the course's sources; with none to take it from, no lesson is made.
  const date = fixed ? fixed.date : needsDate(choices, subjects) ? taxDateOf(now, londonDay()) : null
  if (!fixed && date === null && needsDate(choices, subjects)) return null
  const earlier: EarlierLesson[] = c.written.slice(0, n - 1).map(w => ({ lesson: w.key, title: w.title, summary: earlierSummaryOf(w.blocks, w.summary) }))
  const made = lessonBriefOf(choices, subjects, c.design, key, earlier, keptOf(sources as SourceView[]), date)
  if (!made.ok) return null
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) return null
  // The date is no part of the making's tie (it is fixed in the record); everything else of the brief is.
  const { validAsAt: _date, ...tie } = made.brief
  void _date
  return { compiled, sha: briefSha(tie as typeof made.brief), date, sources: (sources as SourceView[]).map(s => s.id) }
}

/** ML1: true when this is a tax course with no source to take its lessons' date from. */
async function undated(c: Course): Promise<boolean> {
  return needsDate(usable(c.planned).choices, await readSubjects()) && taxDateOf(marked(c.planned.sources), londonDay()) === null
}

function jobOf(row: Row | null | undefined): Job | null {
  const making = row ? readLessonMaking(row.steps) : null
  return row && making ? { id: String(row.id), state: String(row.state), making, marker: typeof row.error_code === 'string' ? row.error_code : '' } : null
}

/** EVERY making of the course's lessons, newest first, read in pages (MM1: the count over them is not cut at a number of rows). */
async function jobsOf(courseId: string): Promise<Row[]> {
  const all: Row[] = []
  for (let from = 0; ; from += JOBS_PAGE) {
    const page = await rows(db().from('production_jobs').select(`${JOB_COLUMNS}, created_at`).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, from + JOBS_PAGE - 1), 'makings')
    all.push(...page)
    if (page.length < JOBS_PAGE) return all
  }
}
const JOBS_PAGE = 500

/** How often the platform's AI was asked for the lessons of this design version, over every making of the course. */
const makingsOf = (jobs: readonly Row[], version: number): LessonMaking[] => jobs.map(j => readLessonMaking(j.steps)).filter((m): m is LessonMaking => m !== null && m.version === version)
const requestsOf = (jobs: readonly Row[], version: number): number => requestsCounted(makingsOf(jobs, version))

async function readJob(courseId: string, jobId: string): Promise<Job> {
  const found = await rows(db().from('production_jobs').select(JOB_COLUMNS).eq('id', jobId).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).limit(1), 'making')
  const job = jobOf(found[0])
  if (!job) throw new Refusal(409, W.makingOver)
  return job
}

/** Closes a running making as cancelled, whoever holds a claim; what it cost stays in its record. */
async function cancelMaking(jobId: string): Promise<void> {
  await changedOne(db().from('production_jobs').update({ state: 'cancelled', finished_at: new Date().toISOString(), error_code: 'cancelled' }).eq('id', jobId).eq('state', 'running').select('id'), 'the lesson making was not cancelled')
}

/** M64: what a request cost is ADDED to its record in the database the moment the answer is back — never a total written later. MM1: false when it could NOT be added — reported, and the making then says so (`unpaid`). A lost claim, a refused save or a call that dies after this line cannot lose it, and no later write can overwrite it. */
async function paidFor(job: Job, micros: number): Promise<boolean> {
  if (micros <= 0) return true
  try {
    // The function answers false when the record itself is gone (the course was deleted meanwhile).
    if ((await call('job_cost_add', { p_job: job.id, p_micros: micros }, 'add a cost')) !== false) return true
    console.error('course lessons: a paid request was not added to its record', 'no record')
    reportServerError('course lessons cost not added', new Error('course lessons cost not added'), { area: 'admin', code: 'no-record' })
  } catch {
    console.error('course lessons: a paid request was not added to its record', 'the add failed')
    reportServerError('course lessons cost not added', new Error('course lessons cost not added'), { area: 'admin', code: 'add-failed' })
  }
  return false
}

/** Keeps the making under the claim this call holds and gives the claim back. A record closed or taken over meanwhile is not written. M64: the cost is no part of this write (see `paidFor`). */
async function keep(job: Job, mine: string, m: LessonMaking, pasted = false): Promise<void> {
  const turn = (markerOf(mine) as { turn: number }).turn
  const kept = await changedOne(db().from('production_jobs').update({ steps: [m], error_code: idleMarker(turn + 1) }).eq('id', job.id).eq('state', 'running').eq('error_code', mine).select('id'), 'the lesson making was not kept')
  // MM1: a pasted answer asked nothing of the platform's AI, and its sentence says so.
  if (!kept) throw new Refusal(409, pasted ? W.pasteLost : W.makingLost)
}

/** ML1: writes the making under the claim this call holds and KEEPS the claim: the request is counted before the AI is asked. A record closed or taken over meanwhile stops the call before anything is spent. */
async function hold(job: Job, mine: string, m: LessonMaking): Promise<void> {
  const held = await changedOne(db().from('production_jobs').update({ steps: [m] }).eq('id', job.id).eq('state', 'running').eq('error_code', mine).select('id'), 'the lesson making was not held')
  if (!held) throw new Refusal(409, W.makingGone)
}

const WAITS = { tries: W.waitsTries, cut: W.waitsCut } as const
/** The sentence for the ONE cause the platform's AI is not asked again (ML1: the same on a press and in the state after a reload). */
const whyOf = (cause: LessonSpent, most: number): string | null => (cause === null ? null : cause === 'course' ? W.waitsCourse(most) : WAITS[cause])

/** The claim is the planner's shared one; a busy LESSON says the lessons' own sentence (ML1). */
async function claimLesson(job: Job): Promise<string> {
  try {
    return await claim(job)
  } catch (error) {
    if (error instanceof Refusal && error.error === PW.stepBusy) throw new Refusal(409, W.stepBusy)
    if (error instanceof Refusal && error.error === PW.makingOver) throw new Refusal(409, W.makingOver)
    throw error
  }
}

/** One answer for a lesson: the platform's AI is asked once (`outside` null) or the pasted answer is taken; checked by the ONE gate; saved at once when it stands. */
async function advance(courseId: string, c: Course, job: Job, outside: string | null): Promise<NextResponse> {
  if (job.state !== 'running') throw new Refusal(409, W.makingOver)
  const made = await compiledLesson(c, job.making.key, job.making)
  if (!made || !isCurrentLesson(job.making, c.design.version, made.sha)) {
    await cancelMaking(job.id)
    throw new Refusal(409, W.lessonChanged)
  }
  const mine = await claimLesson(job)
  try {
    let m = job.making
    let text: string
    if (outside !== null) text = outside
    else {
      const most = c.design.lessons.length * LESSON_MAKING_LIMITS.requestsEachLesson
      const cause = spentCause(m, requestsOf(await jobsOf(courseId), c.design.version), c.design.lessons.length)
      if (cause) {
        await keep(job, mine, m)
        return reply({ state: 'waiting', key: m.key, error: whyOf(cause, most), problems: m.problems }, 422)
      }
      const prompt = lessonPromptOf(m, made.compiled.text, true)
      // ML1: the request is counted and written BEFORE it is made; the tokens and the cost follow the answer.
      m = counted(m)
      await hold(job, mine, m)
      const answer = await askAi(prompt, LESSON_MAX_TOKENS)
      if (!answer.ok) {
        // No key: no request was made, so none is counted. Any other failure may have been paid for: an empty answer brings its tokens.
        if (answer.noKey) {
          await keep(job, mine, uncounted(m))
          return reply({ state: 'running', key: m.key, error: W.aiNoKey }, 502)
        } else {
          const added = await paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))
          m = answered(m, answer.inputTokens ?? null, answer.outputTokens ?? null)
          if (!added) m = unpaid(m)
          // Nothing came back at all: the request stays counted in the making, and is forgiven in the course's count (up to the limit).
          if (answer.inputTokens == null && answer.outputTokens == null) m = unanswered(m)
        }
        await keep(job, mine, m)
        return reply({ state: 'running', key: m.key, error: W.aiFailed }, 502)
      }
      const added = await paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))
      m = answered(m, answer.inputTokens, answer.outputTokens)
      if (!added) m = unpaid(m)
      if (answer.stopReason === 'max_tokens') {
        m = cutOff(m)
        await keep(job, mine, m)
        if (m.cut >= LESSON_MAKING_LIMITS.cuts) return reply({ state: 'waiting', key: m.key, error: W.waitsCut, problems: m.problems }, 422)
        return reply({ state: 'running', key: m.key, retry: true, problems: m.problems })
      }
      text = answer.text
    }
    const card = runGate(text, made.compiled)
    const errors = card.findings.filter(f => f.severity === 'error').map(f => f.message)
    if (errors.length || !card.output) {
      m = outside === null ? rejected(m, errors) : refusedPaste(m, errors)
      await keep(job, mine, m, outside !== null)
      if (outside === null && m.tries >= LESSON_MAKING_LIMITS.tries) return reply({ state: 'waiting', key: m.key, error: W.waitsTries, problems: m.problems }, 422)
      return reply({ state: 'running', key: m.key, retry: true, problems: m.problems })
    }
    const output = card.output as LessonOutput
    // The citations are read from the text itself; each mark is the source that stood at that place when the making started.
    const cited = citedSources(output.lesson.sections).map(mark => ({ source: m.sources[Number(mark.slice(1)) - 1], mark })).filter(x => typeof x.source === 'string')
    if (outside !== null) m = { ...m, outside: m.outside + 1 }
    const item = lessonItemOf(output, made.compiled, outside === null ? STUDIO_MODEL : OUTSIDE_AI_MODEL, card.score)
    let id: unknown
    try {
      id = await call('course_lesson_store', { p_course: courseId, p_version: c.design.version, p_key: m.key, p_item: item, p_cited: cited, p_job: job.id, p_claim: mine, p_steps: [{ ...m, tries: 0, problems: [] }], p_paid: 0 }, 'save a lesson', W.saveRefused)
    } catch (error) {
      // The answer passed but was not saved: what it cost already stands in the record, and the claim is given back below.
      await keep(job, mine, m, outside !== null)
      throw error
    }
    return reply({ state: 'saved', key: m.key, item: id, number: lessonNumber(c.design, m.key), total: c.design.lessons.length, warnings: card.findings.filter(f => f.severity === 'warning').map(f => f.message).slice(0, 20), words: lessonWords(output.lesson.sections), score: card.score }, 201)
  } catch (error) {
    await release(job, mine)
    throw error
  }
}

export async function handleLessons(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    if (req.method === 'GET') {
      const courseId = courseIdOf(req.nextUrl.searchParams.get('course'))
      const c = await readCourse(courseId)
      const key = req.nextUrl.searchParams.get('key')
      if (key !== null) {
        const w = c.written.find(x => x.key === key)
        if (!w) throw new Refusal(404, W.lessonNotFound)
        const sections = typeof w.blocks === 'object' && w.blocks !== null ? (w.blocks as Row).sections : null
        return reply({ key: w.key, title: w.title, summary: w.summary, sections: lessonPreview(sections) })
      }
      const jobs = await jobsOf(courseId)
      const running = jobOf(jobs.find(j => j.state === 'running'))
      const nextKey = c.written.length < c.design.lessons.length ? c.design.lessons[c.written.length].key : null
      const madeNow = running ? await compiledLesson(c, running.making.key, running.making) : null
      const current = running !== null && madeNow !== null && isCurrentLesson(running.making, c.design.version, madeNow.sha)
      const next = nextKey ? await compiledLesson(c, nextKey, null) : null
      const left = c.design.lessons.length - c.written.length
      // Every later prompt is longer by the earlier lessons' summaries: the estimate allows each its full 400 characters.
      const chars = (next?.compiled.text.length ?? 0) + 2000
      const used = requestsOf(jobs, c.design.version)
      const most = c.design.lessons.length * LESSON_MAKING_LIMITS.requestsEachLesson
      return reply({
        version: c.design.version,
        chapters: c.design.chapters,
        lessons: c.design.lessons.map((l, i) => {
          const w = c.written[i]
          return { key: l.key, chapter: l.chapter, title: l.title, state: w ? 'written' : i === c.written.length ? 'next' : 'later', words: w?.words ?? 0, score: w?.score ?? 0 }
        }),
        written: c.written.length,
        // ML1: after a reload the page can say WHY "Continue" is off (`why`), and that the course has no request left (`spent`).
        making: running && current ? { job: running.id, key: running.making.key, problems: running.making.problems, waits: spentCause(running.making, used, c.design.lessons.length) !== null, why: whyOf(spentCause(running.making, used, c.design.lessons.length), most) } : null,
        spent: used >= most,
        limit: most,
        // MM1: the count the ceiling is held against, and whether a cost of these lessons could not be added.
        used,
        costMissing: makingsOf(jobs, c.design.version).some(m => (m.unpaid ?? 0) > 0),
        stale: running !== null && !current,
        // ML1: said on the page before the press that closes it, with what it has cost.
        staleCost: running !== null && !current ? formatUsd(costMicros(running.making.inputTokens, running.making.outputTokens) / 1000000) : '',
        undated: nextKey !== null && next === null && (await undated(c)),
        // M64: the date a tax lesson will state (the part-made lesson's own, fixed when it started; else the next lesson's), said on the page before the press.
        date: running && current ? running.making.date : next?.date ?? null,
        estimates: next ? {
          one: formatUsd(estimateUsd([chars], LESSON_MAX_TOKENS)),
          all: formatUsd(estimateUsd(Array.from({ length: left }, (_, i) => chars + i * 500), LESSON_MAX_TOKENS)),
          most: formatUsd(estimateUsd(Array.from({ length: Math.max(0, most - used) }, () => chars + 47 * 500 + 4000), LESSON_MAX_TOKENS)),
        } : { one: '', all: '', most: '' },
      })
    }
    if (req.method !== 'POST') throw bad()
    const body = await readBody(req, MAX_ANSWER_BODY_CHARS)
    const courseId = courseIdOf(body.courseId)
    const action = body.action
    const c = await readCourse(courseId)

    if (action === 'start') {
      onlyFields(body, ['courseId', 'action', 'key'], ['again'])
      if (body.again !== undefined && typeof body.again !== 'boolean') throw bad()
      const n = lessonNumber(c.design, body.key)
      // In order: the next lesson; or, with the clear word, the last written one again.
      if (n === 0 || !(n === c.written.length + 1 || (n === c.written.length && body.again === true))) throw new Refusal(409, W.notNext)
      const key = String(body.key)
      const made = await compiledLesson(c, key, null)
      if (!made) throw new Refusal(409, (await undated(c)) ? W.noDatedSource : W.designUnread)
      for (const row of (await jobsOf(courseId)).filter(j => j.state === 'running')) {
        const job = jobOf(row)
        const same = job ? await compiledLesson(c, job.making.key, job.making) : null
        // One lesson at a time. A making that can still be continued is never closed without the user's word.
        if (job && same && isCurrentLesson(job.making, c.design.version, same.sha)) throw new Refusal(409, W.makingExists, { job: job.id, key: job.making.key })
        await cancelMaking(String(row.id))
      }
      const inserted = await db().from('production_jobs').insert({ kind: JOB_KIND, state: 'running', subject_kind: 'course', subject_id: courseId, steps: [newLessonMaking(key, c.design.version, made.sha, made.date, made.sources)], error_code: idleMarker(0), started_at: new Date().toISOString() }).select('id').single()
      // M64: two presses in the same moment — the database takes one running making a course (the index of migration 0064).
      if (inserted.error && errorCode(inserted.error) === '23505') {
        // MM1: the other press's making is named, as in the refusal above, so the page can offer "Continue" at once.
        const other = (await jobsOf(courseId)).map(jobOf).find(j => j !== null && j.state === 'running')
        throw new Refusal(409, W.makingExists, other ? { job: other.id, key: other.making.key } : undefined)
      }
      if (inserted.error || !inserted.data) {
        console.error('course lessons: the making was not started', inserted.error ? errorCode(inserted.error) : 'no row')
        throw new Refusal(500, W.somethingWrong)
      }
      // M64: at the course's ceiling the making is still opened — an outside AI's answer can be pasted into it — and the reply says so.
      return reply({ job: (inserted.data as Row).id, key, number: n, total: c.design.lessons.length, spent: requestsOf(await jobsOf(courseId), c.design.version) >= c.design.lessons.length * LESSON_MAKING_LIMITS.requestsEachLesson }, 201)
    }

    if (action === 'remove') {
      onlyFields(body, ['courseId', 'action', 'key'])
      if (c.written.length === 0 || body.key !== c.written[c.written.length - 1].key) throw new Refusal(409, W.notLast)
      // ML1: the lesson that is being written is closed only AFTER the database has taken the lesson away; a refused take-away leaves it alone.
      const left = await call('course_lesson_remove', { p_course: courseId, p_key: body.key }, 'take a lesson away', W.notLast)
      for (const row of (await jobsOf(courseId)).filter(j => j.state === 'running')) await cancelMaking(String(row.id))
      return reply({ written: left })
    }

    if (action === 'clear') {
      onlyFields(body, ['courseId', 'action', 'written'])
      // The screen asked first, with this number: when it no longer holds, nothing is taken away.
      if (body.written !== c.written.length || c.written.length === 0) throw new Refusal(409, W.clearCount)
      const removed = await call('course_lessons_clear', { p_course: courseId }, 'take the lessons away', W.clearCount)
      for (const row of (await jobsOf(courseId)).filter(j => j.state === 'running')) await cancelMaking(String(row.id))
      return reply({ removed })
    }

    if (action === 'answer') {
      onlyFields(body, ['courseId', 'action', 'job', 'text'])
      if (typeof body.text !== 'string' || body.text.trim() === '' || body.text.length > MAX_ANSWER_CHARS) throw new Refusal(400, W.answerNeeded)
      return advance(courseId, c, await readJob(courseId, courseIdOf(body.job)), body.text)
    }
    onlyFields(body, ['courseId', 'action', 'job'])
    const job = await readJob(courseId, courseIdOf(body.job))
    if (job.state !== 'running') throw new Refusal(409, W.makingOver)
    if (action === 'cancel') {
      await cancelMaking(job.id)
      return reply({ success: true })
    }
    if (action === 'prompt') {
      const made = await compiledLesson(c, job.making.key, job.making)
      if (!made || !isCurrentLesson(job.making, c.design.version, made.sha)) {
        await cancelMaking(job.id)
        throw new Refusal(409, W.lessonChanged)
      }
      return reply({ key: job.making.key, prompt: lessonPromptOf(job.making, made.compiled.text) })
    }
    if (action !== 'step') throw bad()
    return advance(courseId, c, job, null)
  })
}
