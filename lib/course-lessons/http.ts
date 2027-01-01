// The lessons tool's admin API handler (the lessons release, B3). It checks
// the session first, reads its body field by field and rebuilds every brief
// from the database: the approved design, the lessons already written and
// the course's kept sources. Nothing the browser sends is used as a prompt.
// EVERY write of a lesson goes through a database function of
// migrations/0063_course_lessons.sql, 0064_course_money.sql and 0065_course_assessments.sql (each is one transaction). A lesson is
// ONE answer (the platform's AI's, or one pasted from an outside AI): it is
// checked by the ONE gate and saved at once, and the same call closes the
// making's record. Each call asks the AI at most once.
import type { NextRequest, NextResponse } from 'next/server'
import { compilePrompt, isCompiled, runGate } from '@/lib/content-engine'
import type { Block, CompiledPrompt, EarlierLesson, KeptSource, LessonOutput } from '@/lib/content-engine'
import { LESSON_LIMITS } from '@/lib/content-engine/blueprints/course-lesson'
import { isRecord } from '@/lib/content-engine/blocks'
import { citedSources } from '@/lib/content-engine/lesson-gate'
import { sourceFromHtml } from '@/lib/content-engine/source'
import { CUT_BEFORE_A_WORD, because, cutProblem } from '@/lib/ai-why'
import { askAi } from '@/lib/content-studio/ai'
import { makingStore } from '@/lib/course-making'
import { MAX_ANSWER_CHARS, OUTSIDE_AI_MODEL, STUDIO_MODEL } from '@/lib/content-studio/config'
import { estimateUsd, formatUsd } from '@/lib/content-studio/cost'
import { normaliseNoteId, readStudyNote } from '@/lib/content-studio/note'
import { chapterOf, chaptersLive } from '@/lib/course-parts'
import { checkRead } from '@/lib/db-check'
import { errorCode } from '@/lib/recycle-bin'
import { readSubjects } from '@/lib/subjects'
import {
  MAX_ANSWER_BODY_CHARS, Refusal, bad, call, changeable, notLive, costMicros, countedFor, courseIdOf, courseRequests, db, guarded, idleMarker, onlyFields, readBody, readPlanned, release, reply, served, usable,
  type SourceView,
} from '@/lib/course-planner/http'
import { PLAN_LIMITS } from '@/lib/course-planner/plan'
import { readItems, servingKeys } from '@/lib/course-assessments/brief'
import { SHORT_SUMMARY, answerOf, blockAt, copiedAnew, nearlyCopied, faultOf, fieldsOf, holdsMark, marksInWords, marksMoved, newFindings, samePlaces, wholeText, withBlock, withWords } from './correct'
import { briefSha, earlierSummaryOf, lessonBriefOf, lessonItemOf, lessonNumber, lessonTextFields, lessonPreview, lessonWords, londonDay, needsDate, notAfter, readDesign, taxDateOf, type ApprovedDesign } from './brief'
import { CUT_OFF_PROBLEM, LESSON_MAKING_LIMITS, answered, counted, requestsCounted, cutOff, isCurrentLesson, lessonPromptOf, newLessonMaking, readLessonMaking, refusedPaste, rejected, spentCause, unanswered, unpaid, uncounted, type LessonMaking, type LessonSpent } from './making'
import { readBeside } from '@/lib/lesson-topics'
import { LESSONS_WORDING as W } from './wording'

/** The answer room of one lesson (700 to 2,200 words as blocks in JSON). */
export const LESSON_MAX_TOKENS = 16000
const JOB_KIND = 'course-lesson'
const JOB_COLUMNS = 'id, state, steps, error_code, cost_micros'
type Row = Record<string, unknown>

interface Written { key: string; rowId: string; item: string; title: string; words: number; score: number; summary: string; blocks: unknown; updatedAt: string; terms: string[]; asAt: string | null }
interface Job { id: string; state: string; making: LessonMaking; marker: string; cost: number }
interface Course { planned: Awaited<ReturnType<typeof readPlanned>>; design: ApprovedDesign; written: Written[]; /** CS6: how many texts stand, whether the design's order reaches them or not. */ stands: Stands }

/** B3b: a making's record is cancelled, paid for, kept, held and claimed by the ONE shared store, with the lessons' own sentences. */
const store = makingStore('course lessons', { lost: W.makingLost, pasteLost: W.pasteLost, gone: W.makingGone, busy: W.stepBusy, over: W.makingOver })

async function rows(read: PromiseLike<{ data: unknown; error: unknown }>, label: string): Promise<Row[]> {
  const got = checkRead(await read as never, `course lessons: ${label}`)
  if (!got.ok) throw new Refusal(500, W.somethingWrong)
  return ((got.data ?? []) as unknown as Row[])
}

/** CS6: what "Take all the lessons away" would take: null when nothing stands (the lessons' places are made with the first text and go with the last). */
type Stands = { stands: true; held: number } | null
const lessonRowsOf = async (courseId: string): Promise<Row[]> => (await rows(db().from('course_lessons').select('id, lesson_key').eq('course_id', courseId).limit(200), 'lesson rows')).filter(l => typeof l.lesson_key === 'string')
const linksOf = async (lessonRows: readonly Row[]): Promise<Row[]> => (lessonRows.length ? rows(db().from('course_lesson_articles').select('lesson_id, article_id').in('lesson_id', lessonRows.map(l => l.id)), 'links') : [])
const standsOf = (lessonRows: readonly Row[], links: readonly Row[]): Stands => (lessonRows.length ? { stands: true, held: links.length } : null)

/** The course, its ONE approved design and its written lessons in order. 409 when there is no approved design to write from. */
async function readCourse(courseId: string): Promise<Course> {
  const planned = await readPlanned(courseId)
  const supabase = db()
  const approved = await rows(supabase.from('course_designs').select('version, state, design').eq('course_id', courseId).eq('state', 'approved').limit(1), 'approved design')
  if (approved.length === 0) throw new Refusal(409, W.noDesign)
  const design = readDesign(approved[0].version, approved[0].design)
  // CS6: said with the number of texts that stand: they can be taken away without the design, and nothing else leads on.
  if (!design) {
    const left = await lessonRowsOf(courseId), stands = standsOf(left, await linksOf(left))
    throw new Refusal(409, stands ? W.designUnreadHeld : W.designUnread, stands ?? {})
  }
  const lessonRows = await lessonRowsOf(courseId)
  const written: Written[] = []
  const links = await linksOf(lessonRows)
  if (lessonRows.length) {
    const items = links.length ? await rows(supabase.from('articles').select('id, title, content_blocks, ai_summary, ai_key_terms, valid_as_at, quality_score, updated_at').in('id', links.map(l => l.article_id)), 'lesson items') : []
    for (const l of design.lessons) {
      const row = lessonRows.find(r => r.lesson_key === l.key)
      const link = row ? links.find(x => x.lesson_id === row.id) : undefined
      const item = link ? items.find(a => a.id === link.article_id) : undefined
      if (!row || !item) break
      const sections = typeof item.content_blocks === 'object' && item.content_blocks !== null ? (item.content_blocks as Row).sections : null
      written.push({ key: l.key, rowId: String(row.id), item: String(item.id), title: l.title, words: lessonWords(sections), score: typeof item.quality_score === 'number' ? item.quality_score : 0, summary: typeof item.ai_summary === 'string' ? item.ai_summary : '', blocks: item.content_blocks, updatedAt: String(item.updated_at ?? ''), terms: Array.isArray(item.ai_key_terms) ? item.ai_key_terms.filter((t): t is string => typeof t === 'string') : [], asAt: typeof item.valid_as_at === 'string' ? item.valid_as_at : null })
    }
  }
  return { planned, design, written, stands: standsOf(lessonRows, links) }
}

/** CS8: the text of a lesson in the middle is missing: the database would refuse to keep another one, so none is asked for and nothing is paid. */
function noGap(c: Course): void {
  if (c.stands && c.stands.held !== c.written.length) throw new Refusal(409, W.notShown)
}

/** The kept sources that carry a note, in the order they were added: the place of each is its mark (s1, s2, …). MM1: a source dated after today is none of them. */
const marked = (sources: readonly SourceView[]): SourceView[] => notAfter(sources, londonDay()).filter(s => typeof s.note === 'string' && s.note.trim() !== '').slice(0, PLAN_LIMITS.sources)

const keptOf = (sources: readonly SourceView[]): KeptSource[] =>
  sources.map((s, i) => ({ id: `s${i + 1}`, title: s.title, publisher: s.publisher && s.publisher.trim() !== '' ? s.publisher : 'Publisher not recorded', readOn: s.readOn, passage: s.note as string }))

/** The note of a making in hand; one that was taken off the site or grew too long ends the making (its lesson's brief is another then). */
async function keptNoteOf(id: string): Promise<{ title: string; text: string } | null> {
  try {
    return await ownNoteOf(id)
  } catch (error) {
    if (error instanceof Refusal && error.status === 409) return null
    throw error
  }
}

/** The words of a published note of our own, as a lesson is adapted from them. */
async function ownNoteOf(id: string): Promise<{ title: string; text: string }> {
  const read = await readStudyNote(id)
  if (read.kind === 'error') throw new Refusal(500, W.somethingWrong)
  if (read.kind === 'not-found') throw new Refusal(409, W.noteNotFound)
  const text = sourceFromHtml(read.note.html, read.note.title).sections.map(s => [s.heading, s.text].filter(Boolean).join('\n')).join('\n').trim()
  if (text === '' || text.length > LESSON_LIMITS.ownNoteChars) throw new Refusal(409, text === '' ? W.noteNotFound : W.noteTooLong)
  return { title: read.note.title, text }
}

/** The prompt of lesson `key` as it would be made now (or as a making fixed it: its date and the order of its sources). null when it cannot be made. */
async function compiledLesson(c: Course, key: string, fixed: { date: string | null; sources: readonly string[]; note?: string } | null, ownNote: { title: string; text: string } | null = null): Promise<{ compiled: CompiledPrompt; sha: string; date: string | null; sources: string[] } | null> {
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
  const made = lessonBriefOf(choices, subjects, c.design, key, earlier, keptOf(sources as SourceView[]), date, ownNote ?? (fixed?.note ? await keptNoteOf(fixed.note) : null))
  if (!made.ok) return null
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) return null
  // The date is no part of the making's tie (it is fixed in the record); everything else of the brief is.
  const { validAsAt: _date, ...tie } = made.brief
  void _date
  return { compiled, sha: briefSha(tie as typeof made.brief), date, sources: (sources as SourceView[]).map(s => s.id) }
}

/** CS5: the prompt a written lesson answers to today: its own date, and the sources it cites at the marks it cites them by. A mark between them that it does not cite holds its place only; that a correction cites no other source is checked by itself (marksMoved). null when it cannot be made. */
async function compiledWritten(c: Course, w: Written): Promise<CompiledPrompt | null> {
  const subjects = await readSubjects()
  const uses = await rows(db().from('content_source_uses').select('source_id, article_id, used_for').eq('article_id', w.item).limit(100), 'cited sources')
  const places: KeptSource[] = []
  for (const u of uses) {
    const n = /^s([1-9][0-9]?)$/.exec(String(u.used_for))
    const source = c.planned.sources.find(s => s.id === u.source_id)
    if (n && source) places[Number(n[1]) - 1] = { ...keptOf([source])[0], id: String(u.used_for) }
  }
  const sources = Array.from(places, (s, i): KeptSource => s ?? { id: `s${i + 1}`, title: 'Not cited', publisher: 'Not cited', readOn: '2026-01-01', passage: 'Not cited.' })
  const earlier: EarlierLesson[] = c.written.slice(0, lessonNumber(c.design, w.key) - 1).map(e => ({ lesson: e.key, title: e.title, summary: earlierSummaryOf(e.blocks, e.summary) }))
  const made = lessonBriefOf(usable(c.planned).choices, subjects, c.design, w.key, earlier, sources, w.asAt)
  const compiled = made.ok ? compilePrompt(made.brief) : null
  return compiled && isCompiled(compiled) ? compiled : null
}

/** CS7: the note of ours a written lesson was adapted from, as its making remembers it. null when there is none; 'lost' when it can no longer be read (taken off the site, or grown too long), which is said (P1Z). */
async function adaptedFrom(jobs: readonly Row[], key: string): Promise<{ title: string; text: string } | null | 'lost'> {
  const made = jobs.filter(j => j.state === 'done').map(j => readLessonMaking(j.steps)).find(m => m !== null && m.key === key)
  return made?.note ? (await keptNoteOf(made.note)) ?? 'lost' : null
}

/** CS7: what else stands on the words of this lesson and does not follow them: the assessments made from it, and whether a lesson after it is written. */
async function standsOn(courseId: string, c: Course, key: string): Promise<{ items: string[]; later: boolean }> {
  const saved = await rows(db().from('course_designs').select('design').eq('course_id', courseId).eq('state', 'approved').limit(1), 'approved design')
  const serving = (readItems(saved[0]?.design) ?? []).filter(i => servingKeys(c.design, i).includes(key)).map(i => i.key)
  const sets = serving.length ? await rows(db().from('question_sets').select('title').eq('course_id', courseId).eq('design_version', c.design.version).in('item_key', serving).limit(50), 'assessments of the lesson') : []
  return { items: sets.map(s => String(s.title)), later: lessonNumber(c.design, key) < c.written.length }
}

/** CS7: an assessment or a check that is started and not finished: a correction ends it. */
async function startedFrom(courseId: string): Promise<string[]> {
  return (await rows(db().from('production_jobs').select('kind').in('kind', ['course-assessment', 'course-check']).eq('state', 'running').eq('subject_kind', 'course').eq('subject_id', courseId).limit(10), 'other makings')).map(j => String(j.kind))
}

/** CS5: other words in the places of ONE block of a written lesson (or in its short summary), by a person. The ONE gate reads the whole lesson again: what it finds that it did not find before refuses the correction. The platform's AI is not asked. */
async function correct(courseId: string, c: Course, body: Row): Promise<NextResponse> {
  const w = c.written.find(x => x.key === body.key)
  if (!w) throw new Refusal(404, W.lessonNotFound)
  if (typeof body.section !== 'string' || typeof body.block !== 'number' || !Number.isInteger(body.block)) throw bad()
  // A lesson in hand was told what this one says: it is finished or cancelled first, so that no paid answer is lost.
  const jobs = await jobsOf(courseId)
  const hand = jobOf(jobs.find(j => j.state === 'running'))
  const madeNow = hand ? await compiledLesson(c, hand.making.key, hand.making) : null
  if (hand && madeNow && isCurrentLesson(hand.making, c.design.version, madeNow.sha)) throw new Refusal(409, W.correctWaits)
  const sections = isRecord(w.blocks) ? w.blocks.sections : null
  const whole = body.section === SHORT_SUMMARY
  const block: Block | null = whole ? { type: 'paragraph', text: w.summary } : blockAt(sections, body.section, body.block)
  if (!block) throw new Refusal(409, W.correctChanged)
  const fields = fieldsOf(block)
  if (!samePlaces(body.was, fields) || !samePlaces(body.now, fields)) throw new Refusal(409, W.correctChanged)
  const was = body.was
  if (fields.some(f => was[f.path] !== f.value)) throw new Refusal(409, W.correctChanged)
  const made = withWords(block, body.now)
  if (!made.ok) throw new Refusal(422, made.why === 'amount' ? W.correctAmount : W.correctEmpty)
  if (JSON.stringify(made.block) === JSON.stringify(block)) throw new Refusal(422, W.correctSame)
  const fault = faultOf(made.block)
  if (fault !== null) throw new Refusal(422, { markup: W.correctMarkup, long: W.correctLong, balance: W.correctBalance }[fault])
  if (whole && made.block.type === 'paragraph' && holdsMark(made.block.text)) throw new Refusal(422, W.correctSummaryMark)
  const after = whole ? sections : withBlock(sections, body.section, body.block, made.block)
  const summary = whole && made.block.type === 'paragraph' ? made.block.text : w.summary
  const compiled = await compiledWritten(c, w)
  if (!after || !compiled) throw new Refusal(409, W.correctUnread)
  const moved = marksMoved(sections, after)
  if (moved.gone.length || moved.added.length) throw new Refusal(422, moved.added.length ? W.correctAdds(marksInWords(moved.added)) : W.correctDrops(marksInWords(moved.gone)))
  // CS7: the gate below reads the passages of the cited sources only. Every kept source is asked here, and the note the lesson was adapted from.
  const from = await adaptedFrom(jobs, w.key), note = from === 'lost' ? null : from
  const kept = [...marked(c.planned.sources).map(s => ({ title: s.title, passage: s.note as string })), ...(note ? [{ title: note.title, passage: note.text }] : [])], textBefore = wholeText(sections, w.summary), textAfter = wholeText(after, summary)
  const copied = copiedAnew(textBefore, textAfter, kept), near = nearlyCopied(textBefore, textAfter, kept)
  if (copied !== null) throw new Refusal(422, W.correctCopied(copied))
  const before = runGate(answerOf(compiled, sections, w.summary, w.terms), compiled)
  const output = answerOf(compiled, after, summary, w.terms)
  const card = runGate(output, compiled)
  const problems = newFindings(before.findings, card.findings, 'error')
  if (problems.length) return reply({ error: W.correctRefused, problems: problems.slice(0, 20) }, 422)
  await call('course_lesson_correct', { p_course: courseId, p_key: w.key, p_was: w.blocks, p_was_summary: w.summary, p_item: { ...lessonTextFields(output as unknown as LessonOutput), quality_score: Math.max(0, Math.min(100, Math.round(card.score))) } }, 'correct a lesson', W.correctLost)
  return reply({ state: 'corrected', key: w.key, ...(await standsOn(courseId, c, w.key).catch(() => ({ items: null, later: false }))), warnings: [...(near !== null && !card.findings.some(f => f.severity === 'warning' && f.check === 'lesson.own-words') ? [W.correctNear(near)] : []), ...(from === 'lost' ? [W.correctNoteLost] : []), ...newFindings(before.findings, card.findings, 'warning')].slice(0, 20) })
}

/** ML1: true when this is a tax course with no source to take its lessons' date from. */
async function undated(c: Course): Promise<boolean> {
  return needsDate(usable(c.planned).choices, await readSubjects()) && taxDateOf(marked(c.planned.sources), londonDay()) === null
}

function jobOf(row: Row | null | undefined): Job | null {
  const making = row ? readLessonMaking(row.steps) : null
  return row && making ? { id: String(row.id), state: String(row.state), making, marker: typeof row.error_code === 'string' ? row.error_code : '', cost: Number(row.cost_micros) || 0 } : null
}

/** The course's newest makings of lessons (the running one is among them: one a course, migration 0064). B3b: the COUNT of requests is not read from these — the database makes it. */
async function jobsOf(courseId: string): Promise<Row[]> {
  return rows(db().from('production_jobs').select(`${JOB_COLUMNS}, created_at`).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).order('created_at', { ascending: false }).order('id', { ascending: true }).limit(JOBS_SHOWN), 'makings')
}
const JOBS_SHOWN = 200

/** The makings among those of this design version (the page says when a cost of one could not be added). */
const makingsOf = (jobs: readonly Row[], version: number): LessonMaking[] => jobs.map(j => readLessonMaking(j.steps)).filter((m): m is LessonMaking => m !== null && m.version === version)
/** How often the platform's AI was asked for the lessons of this design version, over every making of the course: the database's own count (course_requests, migration 0065), in one call, with the unanswered forgiven up to the limit. */
async function requestsOf(courseId: string, version: number): Promise<number> {
  return requestsCounted([countedFor(await courseRequests(courseId, W.somethingWrong), JOB_KIND, version)])
}

async function readJob(courseId: string, jobId: string): Promise<Job> {
  const found = await rows(db().from('production_jobs').select(JOB_COLUMNS).eq('id', jobId).eq('kind', JOB_KIND).eq('subject_kind', 'course').eq('subject_id', courseId).limit(1), 'making')
  const job = jobOf(found[0])
  if (!job) throw new Refusal(409, W.makingOver)
  return job
}

const WAITS = { tries: W.waitsTries, cut: W.waitsCut } as const
/** The sentence for the ONE cause the platform's AI is not asked again (ML1: the same on a press and in the state after a reload). */
const whyOf = (cause: LessonSpent, most: number): string | null => (cause === null ? null : cause === 'course' ? W.waitsCourse(most) : WAITS[cause])

/** One answer for a lesson: the platform's AI is asked once (`outside` null) or the pasted answer is taken; checked by the ONE gate; saved at once when it stands. */
async function advance(courseId: string, c: Course, job: Job, outside: string | null): Promise<NextResponse> {
  if (job.state !== 'running') throw new Refusal(409, W.makingOver)
  const made = await compiledLesson(c, job.making.key, job.making)
  if (!made || !isCurrentLesson(job.making, c.design.version, made.sha)) {
    await store.cancel(job.id)
    throw new Refusal(409, W.lessonChanged)
  }
  const mine = await store.claim(job)
  try {
    let m = job.making
    let text: string
    if (outside !== null) text = outside
    else {
      const most = c.design.lessons.length * LESSON_MAKING_LIMITS.requestsEachLesson
      const cause = spentCause(m, await requestsOf(courseId, c.design.version), c.design.lessons.length)
      if (cause) {
        await store.keep(job, mine, m)
        return reply({ state: 'waiting', key: m.key, error: whyOf(cause, most), problems: m.problems }, 422)
      }
      const prompt = lessonPromptOf(m, made.compiled.text, true)
      // ML1: the request is counted and written BEFORE it is made; the tokens and the cost follow the answer.
      m = counted(m)
      await store.hold(job, mine, m)
      const answer = await askAi(prompt, LESSON_MAX_TOKENS)
      if (!answer.ok) {
        // No key: no request was made, so none is counted. Any other failure may have been paid for: an empty answer brings its tokens.
        if (answer.noKey) {
          await store.keep(job, mine, uncounted(m))
          return reply({ state: 'running', key: m.key, error: W.aiNoKey }, 502)
        } else {
          const added = await store.paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))
          m = answered(m, answer.inputTokens ?? null, answer.outputTokens ?? null)
          if (!added) m = unpaid(m)
          // Nothing came back at all: the request stays counted in the making, and is forgiven in the course's count (up to the limit).
          if (answer.inputTokens == null && answer.outputTokens == null) m = unanswered(m)
        }
        await store.keep(job, mine, m)
        return reply({ state: 'running', key: m.key, error: because(W.aiFailed, answer.why) }, 502)
      }
      const added = await store.paidFor(job, costMicros(answer.inputTokens ?? 0, answer.outputTokens ?? 0))
      m = answered(m, answer.inputTokens, answer.outputTokens)
      if (!added) m = unpaid(m)
      if (answer.stopReason === 'max_tokens') {
        m = cutOff(m, cutProblem(answer.text, CUT_OFF_PROBLEM))
        await store.keep(job, mine, m)
        if (m.cut >= LESSON_MAKING_LIMITS.cuts) return reply({ state: 'waiting', key: m.key, error: W.waitsCut, problems: m.problems }, 422)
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
      id = await call('course_lesson_store', { p_course: courseId, p_version: c.design.version, p_key: m.key, p_item: item, p_cited: cited, p_job: job.id, p_claim: mine, p_steps: [{ ...m, tries: 0, problems: [] }] }, 'save a lesson', W.saveRefused)
    } catch (error) {
      // The answer passed but was not saved: what it cost already stands in the record, and the claim is given back below.
      await store.keep(job, mine, m, outside !== null)
      throw error
    }
    return reply({ state: 'saved', key: m.key, item: id, number: lessonNumber(c.design, m.key), total: c.design.lessons.length, warnings: card.findings.filter(f => f.severity === 'warning').map(f => f.message).slice(0, 20), words: lessonWords(output.lesson.sections), score: card.score }, 201)
  } catch (error) {
    await release(job, mine)
    throw error
  }
}

export async function handleLessons(req: NextRequest): Promise<NextResponse> {
  return guarded(req, () => lessons(req))
}
/** TD1A: the same lessons tool for the adviser's door, which has checked its own pass and builds `req` itself from fixed fields. Nothing else may call it. */
export async function lessonsForTheDoor(req: NextRequest): Promise<NextResponse> {
  return served(() => lessons(req))
}
async function lessons(req: NextRequest): Promise<NextResponse> {
  {
    if (req.method === 'GET') {
      const courseId = courseIdOf(req.nextUrl.searchParams.get('course'))
      const c = await readCourse(courseId)
      const key = req.nextUrl.searchParams.get('key')
      if (key !== null) {
        const w = c.written.find(x => x.key === key)
        if (!w) throw new Refusal(404, W.lessonNotFound)
        const sections = typeof w.blocks === 'object' && w.blocks !== null ? (w.blocks as Row).sections : null
        return reply({ key: w.key, title: w.title, summary: w.summary, sections: lessonPreview(sections), beside: (await readBeside([w.item], 'admin')).get(w.item) ?? null, started: await startedFrom(courseId) })
      }
      const jobs = await jobsOf(courseId)
      const running = jobOf(jobs.find(j => j.state === 'running'))
      const nextKey = c.written.length < c.design.lessons.length ? c.design.lessons[c.written.length].key : null
      // CS4: a plan that can no longer be used writes nothing, and what was written from it can still be read and taken away.
      const works = c.planned.choices !== null
      const madeNow = running && works ? await compiledLesson(c, running.making.key, running.making) : null
      const current = running !== null && madeNow !== null && isCurrentLesson(running.making, c.design.version, madeNow.sha)
      const next = nextKey && works ? await compiledLesson(c, nextKey, null) : null
      const left = c.design.lessons.length - c.written.length
      // Every later prompt is longer by the earlier lessons' summaries: the estimate allows each its full 400 characters.
      const chars = (next?.compiled.text.length ?? 0) + 2000
      const counts = countedFor(await courseRequests(courseId, W.somethingWrong), JOB_KIND, c.design.version)
      const used = requestsCounted([counts])
      const most = c.design.lessons.length * LESSON_MAKING_LIMITS.requestsEachLesson
      return reply({
        version: c.design.version,
        chapters: c.design.chapters,
        lessons: c.design.lessons.map((l, i) => {
          const w = c.written[i]
          return { key: l.key, chapter: l.chapter, title: l.title, state: w ? 'written' : i === c.written.length ? 'next' : 'later', words: w?.words ?? 0, score: w?.score ?? 0, /** PG2: visitors read it. */ live: chapterOf(c.design, l.key) <= chaptersLive(c.planned.course) }
        }),
        written: c.written.length,
        ...(c.stands ?? {}),
        // ML1: after a reload the page can say WHY "Continue" is off (`why`), and that the course has no request left (`spent`).
        making: running && current ? { job: running.id, key: running.making.key, note: running.making.note ?? '', problems: running.making.problems, waits: spentCause(running.making, used, c.design.lessons.length) !== null, why: whyOf(spentCause(running.making, used, c.design.lessons.length), most) } : null,
        spent: used >= most,
        limit: most,
        // MM1: the count the ceiling is held against, and whether a cost of these lessons could not be added.
        used,
        // Records of a making the database could not read: their requests are not in `used`.
        unread: counts.unread,
        costMissing: makingsOf(jobs, c.design.version).some(m => (m.unpaid ?? 0) > 0),
        stale: running !== null && !current,
        // ML1: said on the page before the press that closes it, with what it has cost.
        staleCost: running !== null && !current ? formatUsd(running.cost / 1000000) : '',
        undated: works && nextKey !== null && next === null && (await undated(c)),
        // M64: the date a tax lesson will state (the part-made lesson's own, fixed when it started; else the next lesson's), said on the page before the press.
        date: running && current ? running.making.date : next?.date ?? null,
        estimates: next ? {
          one: formatUsd(estimateUsd([chars], LESSON_MAX_TOKENS)),
          all: formatUsd(estimateUsd(Array.from({ length: left }, (_, i) => chars + i * 500), LESSON_MAX_TOKENS)),
          most: formatUsd(estimateUsd(Array.from({ length: Math.max(0, most - used) }, () => chars + 47 * 500 + 4000), LESSON_MAX_TOKENS)),
          // What a note of the longest length adds to one request (its text, the bars and the words about it).
          note: formatUsd(estimateUsd([LESSON_LIMITS.ownNoteChars + 4000], 0)),
        } : { one: '', all: '', most: '', note: '' },
      })
    }
    if (req.method !== 'POST') throw bad()
    const body = await readBody(req, MAX_ANSWER_BODY_CHARS)
    const courseId = courseIdOf(body.courseId)
    const action = body.action
    if (action === 'clear') {
      const p = await readPlanned(courseId)
      changeable(p)
      onlyFields(body, ['courseId', 'action', 'written'])
      // The screen asked first, with this number: when it no longer holds, nothing is taken away. CS6: the design is not read: the lessons go also when it can no longer be.
      const there = await lessonRowsOf(courseId), stands = standsOf(there, await linksOf(there))
      notLive(p, 1)
      if (!stands || body.written !== stands.held) throw new Refusal(409, W.clearCount)
      const removed = await call('course_lessons_clear', { p_course: courseId }, 'take the lessons away', W.clearCount)
      for (const row of (await jobsOf(courseId)).filter(j => j.state === 'running')) await store.cancel(String(row.id))
      return reply({ removed })
    }
    const c = await readCourse(courseId)
    // Only an answer that still waits can be ended on a published course.
    if (action !== 'cancel') changeable(c.planned)
    // PG2: a lesson of a published chapter stands still while the later ones are written.
    const untouched = (key: unknown) => notLive(c.planned, chapterOf(c.design, String(key)) || Infinity)

    if (action === 'start') {
      onlyFields(body, ['courseId', 'action', 'key'], ['again', 'note'])
      if (body.again !== undefined && typeof body.again !== 'boolean') throw bad()
      noGap(c)
      const n = lessonNumber(c.design, body.key)
      // In order: the next lesson; or, with the clear word, the last written one again.
      if (n === 0 || !(n === c.written.length + 1 || (n === c.written.length && body.again === true))) throw new Refusal(409, W.notNext)
      const key = String(body.key)
      untouched(key)
      const note = body.note === undefined ? null : normaliseNoteId(body.note)
      if (body.note !== undefined && !note) throw new Refusal(400, W.noteId)
      const made = await compiledLesson(c, key, null, note ? await ownNoteOf(note) : null)
      if (!made) throw new Refusal(409, (await undated(c)) ? W.noDatedSource : W.designUnread)
      for (const row of (await jobsOf(courseId)).filter(j => j.state === 'running')) {
        const job = jobOf(row)
        const same = job ? await compiledLesson(c, job.making.key, job.making) : null
        // One lesson at a time. A making that can still be continued is never closed without the user's word.
        if (job && same && isCurrentLesson(job.making, c.design.version, same.sha)) throw new Refusal(409, W.makingExists, { job: job.id, key: job.making.key })
        await store.cancel(String(row.id))
      }
      const inserted = await db().from('production_jobs').insert({ kind: JOB_KIND, state: 'running', subject_kind: 'course', subject_id: courseId, steps: [newLessonMaking(key, c.design.version, made.sha, made.date, made.sources, note)], error_code: idleMarker(0), started_at: new Date().toISOString() }).select('id').single()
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
      return reply({ job: (inserted.data as Row).id, key, number: n, total: c.design.lessons.length, spent: (await requestsOf(courseId, c.design.version)) >= c.design.lessons.length * LESSON_MAKING_LIMITS.requestsEachLesson }, 201)
    }

    if (action === 'correct') {
      onlyFields(body, ['courseId', 'action', 'key', 'section', 'block', 'was', 'now'])
      untouched(body.key)
      return correct(courseId, c, body)
    }

    if (action === 'remove') {
      onlyFields(body, ['courseId', 'action', 'key'])
      if (c.written.length === 0 || body.key !== c.written[c.written.length - 1].key) throw new Refusal(409, W.notLast)
      untouched(body.key)
      // ML1: the lesson that is being written is closed only AFTER the database has taken the lesson away; a refused take-away leaves it alone.
      const left = await call('course_lesson_remove', { p_course: courseId, p_key: body.key }, 'take a lesson away', W.notLast)
      for (const row of (await jobsOf(courseId)).filter(j => j.state === 'running')) await store.cancel(String(row.id))
      return reply({ written: left })
    }

    if (action === 'answer') {
      onlyFields(body, ['courseId', 'action', 'job', 'text'])
      if (typeof body.text !== 'string' || body.text.trim() === '' || body.text.length > MAX_ANSWER_CHARS) throw new Refusal(400, W.answerNeeded)
      noGap(c)
      const pasted = await readJob(courseId, courseIdOf(body.job))
      untouched(pasted.making.key)
      return advance(courseId, c, pasted, body.text)
    }
    onlyFields(body, ['courseId', 'action', 'job'])
    const job = await readJob(courseId, courseIdOf(body.job))
    if (job.state !== 'running') throw new Refusal(409, W.makingOver)
    if (action === 'cancel') {
      await store.cancel(job.id)
      return reply({ success: true })
    }
    noGap(c)
    untouched(job.making.key)
    if (action === 'prompt') {
      const made = await compiledLesson(c, job.making.key, job.making)
      if (!made || !isCurrentLesson(job.making, c.design.version, made.sha)) {
        await store.cancel(job.id)
        throw new Refusal(409, W.lessonChanged)
      }
      return reply({ key: job.making.key, prompt: lessonPromptOf(job.making, made.compiled.text) })
    }
    if (action !== 'step') throw bad()
    return advance(courseId, c, job, null)
  }
}
