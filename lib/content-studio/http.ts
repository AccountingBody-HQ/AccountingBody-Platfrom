// The Content Studio's admin API handlers. Each checks the session first,
// reads its body field by field, rebuilds the brief from the database and
// recompiles the prompt; nothing the browser sends is trusted as a prompt.
// Only the note publish handler (E3) writes: one new articles row, made on
// the server from the checked answer. Practice sets are published through
// the existing questions publish route.
import { createHash } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { nextArticleContentId } from '@/lib/article-content-id'
import { refreshArticleCaches } from '@/lib/article-cache'
import { explainerPath } from '@/lib/explainer'
import { resolveArticlePath } from '@/lib/article-path'
import { checkRead } from '@/lib/db-check'
import {
  compilePrompt,
  compileReviewerPrompt,
  earlierQuestionsOf,
  extractJson,
  isCompiled,
  mergeStepAnswers,
  parseReviewerNotes,
  planSteps,
  runGate,
  shortenPromptText,
  stepPromptText,
  tooLongOnly,
} from '@/lib/content-engine'
import type { Brief, CompiledPrompt, Finding, Scorecard, VideoLength } from '@/lib/content-engine'
import { alreadyHasSetMessage } from '@/lib/question-publish-checks'
import { refreshExplainerCaches } from '@/lib/question-cache'
import { parseRegistry } from '@/lib/question-registry'
import { reportServerError } from '@/lib/report-error'
import { contentWaiting } from '@/lib/content-waiting'
import { getAdminPath } from '@/lib/middleware-logic'
import { readSubjects } from '@/lib/subjects'
import { readTopicChoices } from '@/lib/topics'
import type { Subject } from '@/lib/subjects-rules'
import { getServerSupabase } from '@/lib/supabase-server'
import { because } from '@/lib/ai-why'
import { askAi, type AiAnswer } from './ai'
import { briefFor, defaultLevelOf, needsValidAsAt, parseChoices } from './brief'
import {
  MAX_ANSWER_CHARS,
  MAX_OUTPUT_TOKENS_DOCUMENT,
  MAX_OUTPUT_TOKENS_EXPLAINER,
  MAX_OUTPUT_TOKENS_QUESTIONS,
  MAX_OUTPUT_TOKENS_REVIEW,
  MAX_OUTPUT_TOKENS_SCRIPT,
  MAX_STEPS,
  CHARS_PER_TOKEN_ESTIMATE,
  OUTSIDE_AI_MODEL,
  PLAN_PAGE_SIZE,
  STUDIO_MODEL,
} from './config'
import { estimateUsd, formatUsd, stepInputSizes } from './cost'
import { documentBrief, documentPreview, noteOwnerOf, noteRowOf, parseDocumentChoices } from './document'
import { findExplainSet, setLookupOf } from './explain-set'
import { contentLookupOf, findContent } from './find-content'
import { explainerBrief, explainerRowOf, readExplainerTarget, type ExplainerTarget } from './explainer'
import { findLessons, lessonAddressOf, lessonIdOf, readLessonSource } from './lesson-source'
import { normaliseNoteId, readStudyNote, type StudyNote } from './note'
import { STUDIO_LEVEL_IDS, isStudioLevel } from './qualification-levels'
import { UPGRADE_COLUMNS, upgradeBrief, upgradeUpdateOf } from './upgrade'
import { buildPlan, moduleTitleOf, searchPlan, searchWords } from './plan'
import { publishPayloadOf, type Door } from './publish'
import { filmFile, filmPreview, parseFilmChoices, prepareFilm, recentNews, type FilmMade } from './film'
import { orderVideo } from './video-line'
import { parseVideoChoices, parseFilmVoice, parseVoice, episodeFile, episodePreview, makerFile, type VideoKind, productionPrompt, videoBrief, videoPreview } from './video'
import { NO_MODULE_LABEL, WORDING } from './wording'

export const MAX_BODY_CHARS = 2000000

type Body = Record<string, unknown>

const CHOICE_FIELDS = ['noteId', 'level', 'questionCount', 'validAsAt']
// canonicalOwner is read by its own rule (D395), so a missing owner gets its own message.
const OPTIONAL_FIELDS = ['validAsAt', 'basis', 'answer', 'parts', 'eticpaModule', 'sourceNoteId', 'canonicalOwner']
const DOCUMENT_FIELDS = ['contentType', 'topic', 'subject', 'level', 'eticpaModule', 'sourceNoteId', 'validAsAt']

/** The allowed fields of each request kind (the mode or kind field included). */
export const FIELDS = {
  promptFind: ['mode', 'noteId'],
  promptQuestions: ['mode', ...CHOICE_FIELDS],
  promptReview: ['mode', ...CHOICE_FIELDS, 'answer', 'parts'],
  checkQuestions: ['mode', ...CHOICE_FIELDS, 'door', 'answer', 'parts', 'basis'],
  checkReview: ['mode', 'reviewAnswer'],
  generateQuestions: ['kind', ...CHOICE_FIELDS, 'step', 'earlier', 'basis'],
  generateReview: ['kind', ...CHOICE_FIELDS, 'answer', 'parts'],
  publishNote: [...DOCUMENT_FIELDS, 'canonicalOwner', 'door', 'answer'],
  promptDocument: ['mode', ...DOCUMENT_FIELDS],
  checkDocument: ['mode', ...DOCUMENT_FIELDS, 'door', 'answer'],
  generateDocument: ['kind', ...DOCUMENT_FIELDS],
  // D417: the one shortening step for a note or guide whose only problem is its length.
  shortenDocument: ['kind', ...DOCUMENT_FIELDS, 'previous'],
  publishExplainer: ['questionId', 'level', 'validAsAt', 'door', 'answer'],
  promptFindSet: ['mode', 'set'],
  promptSearch: ['mode', 'what', 'kinds'],
  promptExplainer: ['mode', 'questionId', 'level', 'validAsAt'],
  checkExplainer: ['mode', 'questionId', 'level', 'validAsAt', 'door', 'answer'],
  generateExplainer: ['kind', 'questionId', 'level', 'validAsAt'],
  promptUpgrade: ['mode', 'noteId', 'level', 'validAsAt'],
  checkUpgrade: ['mode', 'noteId', 'level', 'validAsAt', 'version', 'door', 'answer'],
  generateUpgrade: ['kind', 'noteId', 'level', 'validAsAt', 'version'],
  shortenUpgrade: ['kind', 'noteId', 'level', 'validAsAt', 'version', 'previous'],
  publishUpgrade: ['noteId', 'level', 'validAsAt', 'version', 'door', 'answer'],
  // MV-1: the lesson script and its production prompt (nothing is stored)
  promptVideo: ['mode', 'noteId', 'level', 'videoLength', 'validAsAt'],
  checkVideo: ['mode', 'noteId', 'level', 'videoLength', 'validAsAt', 'door', 'answer'],
  generateVideo: ['kind', 'noteId', 'level', 'videoLength', 'validAsAt'],
  productionVideo: ['mode', 'noteId', 'level', 'videoLength', 'validAsAt', 'voice', 'answer'],
  makerVideo: ['mode', 'noteId', 'level', 'videoLength', 'validAsAt', 'voice', 'answer'],
  // C6, D2: a film from published texts (nothing is stored)
  newsFilm: ['mode'],
  promptFilm: ['mode', 'film', 'topic', 'texts', 'validAsAt'],
  checkFilm: ['mode', 'film', 'topic', 'texts', 'validAsAt', 'door', 'answer'],
  generateFilm: ['kind', 'film', 'topic', 'texts', 'validAsAt'],
  makerFilm: ['mode', 'film', 'topic', 'texts', 'validAsAt', 'voice', 'answer'],
} as const

// ── Answers ──────────────────────────────────────────────────────────────────

function reply(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

/** An expected refusal with its own answer; never reported. */
class Refusal extends Error {
  constructor(readonly status: number, readonly error: string) {
    super('content studio: refused')
    this.name = 'Refusal'
  }
}

const bad = () => new Refusal(400, WORDING.somethingWrong)
/** After a write that brought an error (CS9): with a code the database refused it and nothing stands; without one it gave no answer, and it may stand. Then the caches are read anew, too. */
function writeFailed(error: { code?: string } | null, what: string, renew: () => void): Error {
  if (error?.code) return new Error(`content studio: ${what} failed`)
  reportServerError('admin content studio write not answered', new Error(`content studio: ${what} not answered`), { area: 'admin' })
  renew()
  return new Refusal(504, WORDING.publishUnsure)
}

function refusal(r: Refusal): NextResponse {
  return reply({ error: r.error }, r.status)
}

async function guarded(run: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof Refusal) return refusal(error)
    reportServerError('admin content studio request failed', error, { area: 'admin' })
    return reply({ error: WORDING.somethingWrong }, 500)
  }
}

// ── Reading the body ─────────────────────────────────────────────────────────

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

/** Only the listed fields, and every listed field that is not optional. */
function onlyFields(body: Body, fields: readonly string[]): void {
  for (const key of Object.keys(body)) if (!fields.includes(key)) throw bad()
  for (const key of fields) if (!OPTIONAL_FIELDS.includes(key) && !(key in body)) throw bad()
}

function answerText(value: unknown): string {
  if (typeof value !== 'string' || value.length > MAX_ANSWER_CHARS) throw bad()
  if (value.trim() === '') throw new Refusal(400, WORDING.pasteFirst)
  return value
}

function partTexts(value: unknown, count: number): string[] {
  if (!Array.isArray(value) || value.length !== count || value.length > MAX_STEPS) throw bad()
  return value.map(answerText)
}

// ── The note, the brief and the prompt ───────────────────────────────────────

async function noteFor(rawId: unknown): Promise<StudyNote> {
  const id = normaliseNoteId(rawId)
  if (!id) throw new Refusal(404, WORDING.notFound)
  const read = await readStudyNote(id)
  if (read.kind === 'error') throw new Refusal(500, WORDING.somethingWrong)
  if (read.kind === 'not-found') throw new Refusal(404, WORDING.notFound)
  return read.note
}

/** A study note, or a lesson of a published course (YL1): what a video, a short or an episode is written from. */
async function sourceFor(rawId: unknown): Promise<StudyNote> {
  const lesson = lessonIdOf(rawId)
  if (!lesson) return noteFor(rawId)
  const read = await readLessonSource(lesson)
  if (read.kind === 'error') throw new Refusal(500, WORDING.somethingWrong)
  if (read.kind === 'not-found') throw new Refusal(404, WORDING.lessonNotFound)
  return read.note
}

interface Prepared { note: StudyNote; brief: Brief; compiled: CompiledPrompt; questionCount: number }

/**
 * QF-4c: the Subjects list a level needs to be checked: none for today's six
 * levels (no read, as before); the list for anything else (an added
 * qualification's address is a level too).
 */
async function levelSubjects(level: unknown): Promise<Subject[]> {
  return typeof level === 'string' && (STUDIO_LEVEL_IDS as readonly string[]).includes(level) ? [] : readSubjects()
}

async function prepare(body: Body): Promise<Prepared> {
  const choices = parseChoices(body, await levelSubjects(body.level))
  if (!choices) throw bad()
  const note = await noteFor(body.noteId)
  const made = briefFor(note, choices, await readSubjects())
  if (!made.ok) throw new Refusal(400, made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Refusal(500, WORDING.somethingWrong)
  return { note, brief: made.brief, compiled, questionCount: choices.questionCount }
}

// ── Checking an answer ───────────────────────────────────────────────────────

interface Checked { card: Scorecard; extraProblems: string[] }

/** The answer of one door: pasted (copy) or the steps' answers joined (generate). */
function checkAnswer(compiled: CompiledPrompt, questionCount: number, answer: string | null, parts: string[] | null): Checked {
  if (answer !== null) return { card: runGate(answer, compiled), extraProblems: [] }
  const steps = planSteps(questionCount).length
  const texts = parts ?? []
  if (texts.length !== steps) throw bad()
  const problems: string[] = []
  const values = texts.map((text, i) => {
    const parsed = extractJson(text)
    const failed = parsed.findings.find(f => f.check === 'parse.json')
    if (failed) problems.push(`Step ${i + 1}: ${failed.message}`)
    return parsed.value
  })
  if (problems.length === 0) {
    const merged = mergeStepAnswers(values)
    problems.push(...merged.problems)
    if (problems.length === 0) return { card: runGate(merged.value, compiled), extraProblems: [] }
  }
  // Not ready: the empty scorecard keeps the "not checked" lines.
  const empty = runGate('', compiled)
  return { card: { ...empty, findings: [], output: null }, extraProblems: problems }
}

/** Exactly one of answer / parts, for a review. */
function oneAnswer(body: Body, questionCount: number): { answer: string | null; parts: string[] | null } {
  const hasAnswer = body.answer !== undefined
  const hasParts = body.parts !== undefined
  if (hasAnswer === hasParts) throw bad()
  return hasAnswer
    ? { answer: answerText(body.answer), parts: null }
    : { answer: null, parts: partTexts(body.parts, planSteps(questionCount).length) }
}

function shown(findings: Finding[], severity: 'error' | 'warning') {
  return findings
    .filter(f => f.severity === severity)
    .map(f => (f.path !== undefined ? { message: f.message, path: f.path } : { message: f.message }))
}

/** The scorecard as the screen shows it. */
function cardView(card: Scorecard, ready: boolean, extraProblems: string[]) {
  return {
    ok: ready,
    score: extraProblems.length ? 0 : card.score,
    problems: [...extraProblems.map(message => ({ message })), ...shown(card.findings, 'error')],
    warnings: shown(card.findings, 'warning'),
    notChecked: card.notChecked,
    stats: card.stats,
  }
}

function previewOf(card: Scorecard) {
  const output = card.output
  if (!output || !('questionSet' in output)) return null
  return output.questionSet.questions.map(q => ({
    questionText: q.questionText,
    options: q.options,
    correctIndex: q.correctIndex,
    explanation: q.explanation,
  }))
}

/** The reviewer's prompt for an answer that has the right shape. */
function reviewerText(p: Prepared, body: Body): string {
  const { answer, parts } = oneAnswer(body, p.questionCount)
  const { card, extraProblems } = checkAnswer(p.compiled, p.questionCount, answer, parts)
  if (extraProblems.length > 0 || !card.output) throw new Refusal(400, WORDING.notReady)
  const reviewer = compileReviewerPrompt(p.brief, JSON.stringify(card.output))
  if (!isCompiled(reviewer)) throw new Refusal(500, WORDING.somethingWrong)
  return reviewer.text
}

// ── The handlers ─────────────────────────────────────────────────────────────

export async function handlePlan(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return planned(req)
}
async function planned(req: NextRequest): Promise<NextResponse> {
  return guarded(async () => {
    const params = req.nextUrl.searchParams
    const group = params.get('group')
    const q = params.get('q')
    const offsetText = params.get('offset')
    const keys: string[] = []
    params.forEach((_value, key) => {
      if (key !== 'group' && key !== 'offset' && key !== 'q') throw bad()
      keys.push(key)
    })
    if (new Set(keys).size !== keys.length) throw bad()
    // Either nothing (the first view), group + offset (one list), or q + offset (a search of the whole plan).
    if (group !== null && q !== null) throw bad()
    if ((group === null && q === null) !== (offsetText === null)) throw bad()
    let offset = 0
    if (offsetText !== null) {
      if (!/^[0-9]{1,9}$/.test(offsetText)) throw bad()
      offset = Number(offsetText)
    }
    if (group !== null && group !== '1' && group !== '2') throw bad()
    const words = q === null ? null : searchWords(q)
    if (q !== null && words === null) throw bad()
    const built = await buildPlan()
    if (!built.ok) return reply({ error: WORDING.planFailed }, 500)
    const { plan } = built
    if (words !== null) {
      const found = searchPlan(plan, words)
      return reply({ q: (q ?? '').trim(), offset, rows: found.slice(offset, offset + PLAN_PAGE_SIZE), total: found.length })
    }
    if (group === null) {
      return reply({
        subjects: plan.subjects,
        queue1: plan.queue1.slice(0, PLAN_PAGE_SIZE),
        queue1Total: plan.queue1.length,
        queue2: plan.queue2.slice(0, PLAN_PAGE_SIZE),
        queue2Total: plan.queue2.length,
        eticpaMissing: plan.eticpaMissing,
        waiting: await contentWaiting(`/${getAdminPath()}`),
      })
    }
    const rows = group === '1' ? plan.queue1 : plan.queue2
    return reply({ group, offset, rows: rows.slice(offset, offset + PLAN_PAGE_SIZE), total: rows.length })
  })
}

export async function handlePrompt(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return prompted(req)
}
async function prompted(req: NextRequest): Promise<NextResponse> {
  return guarded(async () => {
    const body = await readBody(req)
    if (body.mode === 'find') {
      onlyFields(body, FIELDS.promptFind)
      const note = await sourceFor(body.noteId)
      return reply({
        note: {
          contentId: note.contentId,
          title: note.title,
          subjectTitle: note.lesson ? note.lesson.course : note.categoryTitle || note.category,
          moduleLabel: moduleTitleOf(note.eticpaLevel, note.eticpaModule) ?? NO_MODULE_LABEL,
          defaultLevel: note.lesson && isStudioLevel(note.lesson.level, await levelSubjects(note.lesson.level)) ? note.lesson.level : defaultLevelOf(note),
          needsValidAsAt: needsValidAsAt(note),
          setTitle: note.setTitle,
          setMessage: note.setTitle ? alreadyHasSetMessage(note.setTitle) : null,
          home: note.home,
        },
      })
    }
    if (body.mode === 'questions') {
      onlyFields(body, FIELDS.promptQuestions)
      const p = await prepare(body)
      const steps = planSteps(p.questionCount).length
      return reply({
        text: p.compiled.text,
        promptId: p.compiled.promptId,
        promptVersion: p.compiled.promptVersion,
        steps,
        estimate: formatUsd(estimateUsd(stepInputSizes(p.compiled.text.length, steps), MAX_OUTPUT_TOKENS_QUESTIONS)),
        basis: basisOf(p.compiled.text),
      })
    }
    if (body.mode === 'document') {
      onlyFields(body, FIELDS.promptDocument)
      const p = await prepareDocument(body)
      return reply({
        text: p.compiled.text,
        promptId: p.compiled.promptId,
        promptVersion: p.compiled.promptVersion,
        estimate: formatUsd(estimateUsd([p.compiled.text.length], MAX_OUTPUT_TOKENS_DOCUMENT)),
        shortenEstimate: formatUsd(shortenEstimateUsd(p.compiled.text.length)),
      })
    }
    if (body.mode === 'search') {
      // P-2 (D434): one search for every box that asks for an ID; reads only.
      onlyFields(body, FIELDS.promptSearch)
      if ((body.kinds !== 'notes' && body.kinds !== 'notes-and-sets' && body.kinds !== 'notes-and-lessons') || typeof body.what !== 'string') throw bad()
      const lessons = body.kinds === 'notes-and-lessons', address = lessons ? lessonAddressOf(body.what) : null, kinds = body.kinds === 'notes-and-sets' ? body.kinds : 'notes'
      const lookup = address ? null : contentLookupOf(body.what, kinds)
      if (!lookup && !address) return reply({ matches: [], more: false })
      const found = lookup ? await findContent(lookup, kinds) : { kind: 'matches' as const, matches: [], more: false }
      // Lessons of published courses stand behind the notes (YL1).
      const also = address ? await findLessons({ address }) : lessons && lookup?.kind === 'words' ? await findLessons({ words: lookup.words }) : { kind: 'matches' as const, matches: [], more: false }
      if (found.kind === 'error' || also.kind === 'error') throw new Refusal(500, WORDING.somethingWrong)
      return reply({ matches: [...found.matches, ...also.matches], more: found.more || also.more })
    }
    if (body.mode === 'find-set') {
      onlyFields(body, FIELDS.promptFindSet)
      const lookup = setLookupOf(body.set)
      if (!lookup) throw new Refusal(404, WORDING.setNotFound)
      const found = await findExplainSet(lookup)
      if (found.kind === 'error') throw new Refusal(500, WORDING.somethingWrong)
      if (found.kind === 'none') throw new Refusal(404, WORDING.setNotFound)
      return reply(found.kind === 'set' ? { set: found.set } : { matches: found.matches, more: found.more })
    }
    if (body.mode === 'upgrade') {
      onlyFields(body, FIELDS.promptUpgrade)
      const p = await prepareUpgrade(body, false)
      return reply({
        text: p.compiled.text,
        promptId: p.compiled.promptId,
        promptVersion: p.compiled.promptVersion,
        version: noteVersion(p.note),
        estimate: formatUsd(estimateUsd([p.compiled.text.length], MAX_OUTPUT_TOKENS_DOCUMENT)),
        shortenEstimate: formatUsd(shortenEstimateUsd(p.compiled.text.length)),
      })
    }
    if (body.mode === 'explainer') {
      onlyFields(body, FIELDS.promptExplainer)
      const p = await prepareExplainer(body)
      return reply({
        text: p.compiled.text,
        promptId: p.compiled.promptId,
        promptVersion: p.compiled.promptVersion,
        estimate: formatUsd(estimateUsd([p.compiled.text.length], MAX_OUTPUT_TOKENS_EXPLAINER)),
      })
    }
    if (body.mode === 'video') {
      onlyFields(body, FIELDS.promptVideo)
      const p = await prepareVideo(body)
      return reply({
        text: p.compiled.text,
        promptId: p.compiled.promptId,
        promptVersion: p.compiled.promptVersion,
        estimate: formatUsd(estimateUsd([p.compiled.text.length], MAX_OUTPUT_TOKENS_SCRIPT)),
      })
    }
    if (body.mode === 'film-news') {
      onlyFields(body, FIELDS.newsFilm)
      const news = await recentNews()
      if (!news) throw new Refusal(503, WORDING.filmNotRead)
      return reply({ news })
    }
    if (body.mode === 'film') {
      onlyFields(body, FIELDS.promptFilm)
      const { compiled, texts } = await filmFrom(body)
      return reply({
        text: compiled.text,
        promptId: compiled.promptId,
        promptVersion: compiled.promptVersion,
        estimate: formatUsd(estimateUsd([compiled.text.length], MAX_OUTPUT_TOKENS_SCRIPT)),
        texts: texts.map(x => ({ id: x.id, title: x.title, sources: x.sources.length })),
      })
    }
    if (body.mode === 'film-maker' || body.mode === 'film-order') return produceFilm(body, body.mode)
    if (body.mode === 'production' || body.mode === 'maker' || body.mode === 'order') return production(body, body.mode)
    if (body.mode === 'review') {
      onlyFields(body, FIELDS.promptReview)
      const p = await prepare(body)
      const text = reviewerText(p, body)
      return reply({ text, estimate: formatUsd(estimateUsd([text.length], MAX_OUTPUT_TOKENS_REVIEW)) })
    }
    throw bad()
  })
}

export async function handleCheck(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return checked(req)
}
async function checked(req: NextRequest): Promise<NextResponse> {
  return guarded(async () => {
    const body = await readBody(req)
    if (body.mode === 'review') {
      onlyFields(body, FIELDS.checkReview)
      if (typeof body.reviewAnswer !== 'string' || body.reviewAnswer.length > MAX_ANSWER_CHARS) throw bad()
      if (body.reviewAnswer.trim() === '') throw new Refusal(400, WORDING.pasteFirst)
      const notes = parseReviewerNotes(body.reviewAnswer)
      return reply(notes.ok ? { ok: true, notes: notes.notes } : { ok: false, error: notes.message })
    }
    if (body.mode === 'document') return checkDocument(body)
    if (body.mode === 'explainer') return checkExplainer(body)
    if (body.mode === 'upgrade') return checkUpgrade(body)
    if (body.mode === 'video') return checkVideo(body)
    if (body.mode === 'film') return checkFilmScript(body)
    if (body.mode !== 'questions') throw bad()
    onlyFields(body, FIELDS.checkQuestions)
    const door = body.door
    if (door !== 'copy' && door !== 'generate') throw bad()
    if (door === 'copy' && (body.answer === undefined || body.parts !== undefined)) throw bad()
    if (door === 'generate' && (body.parts === undefined || body.answer !== undefined)) throw bad()
    if (body.basis !== undefined && (typeof body.basis !== 'string' || door !== 'generate')) throw bad()
    const choices = parseChoices(body, await levelSubjects(body.level))
    if (!choices) throw bad()
    const answer = door === 'copy' ? answerText(body.answer) : null
    const parts = door === 'generate' ? partTexts(body.parts, planSteps(choices.questionCount).length) : null
    const p = await prepare(body)
    const { card, extraProblems } = checkAnswer(p.compiled, p.questionCount, answer, parts)
    const ready = card.ok && extraProblems.length === 0
    const made = ready ? publishPayloadOf(p.note, p.compiled, card, door as Door) : null
    return reply({
      card: cardView(card, ready, extraProblems),
      preview: previewOf(card),
      publish: made && made.ok ? made.payload : null,
      publishProblem: made && !made.ok ? made.message : null,
      // Said, never refused: the set was paid for, and it was checked against the text as it stands now.
      ...(body.basis !== undefined && body.basis !== basisOf(p.compiled.text) ? { textMoved: true } : {}),
    })
  })
}

/** TD4: what the adviser's door may ask of the Studio, and it alone: to READ. The plan; a search; a note's own facts; the prompt of one piece of work; the check of an answer, which keeps nothing. Never the paid AI (handleGenerate), an order of a film, or a publication; those have no way past the sign-in. */
const DOOR_KINDS = ['questions', 'document', 'explainer', 'upgrade', 'video', 'film'], DOOR_READS = ['search', 'find', 'film-news']
export async function studioForTheDoor(req: NextRequest): Promise<NextResponse> {
  if (req.method === 'GET') {
    const res = await planned(req), plan = await res.json() as Body
    // What waits for the owner names the addresses of his own pages: it is for his screen.
    return reply(Object.fromEntries(Object.entries(plan).filter(([k]) => k !== 'waiting')), res.status)
  }
  const asked = await req.clone().json() as Body, mode = String(asked.mode)
  if ('door' in asked) return DOOR_KINDS.includes(mode) ? checked(req) : refusal(bad())
  return DOOR_KINDS.includes(mode) || DOOR_READS.includes(mode) ? prompted(req) : refusal(bad())
}

/** A short mark of the text a set is written from; the screen sends it back with every step. */
const basisOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16)

/** The AI's answer as the screen gets it, or the one sentence that says why there is none. A cut-off answer is never handed on as if it were whole. */
function given(answer: AiAnswer, more: Record<string, unknown> = {}): NextResponse {
  if (!answer.ok) return reply({ error: answer.noKey ? WORDING.aiNoKey : because(WORDING.aiFailed, answer.why) }, 502)
  if (answer.stopReason === 'max_tokens') return reply({ error: WORDING.aiCutOff }, 502)
  return reply({ raw: answer.text, ...more })
}

export async function handleGenerate(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return guarded(async () => {
    const body = await readBody(req)
    if (body.kind === 'questions') {
      onlyFields(body, FIELDS.generateQuestions)
      const choices = parseChoices(body, await levelSubjects(body.level))
      if (!choices) throw bad()
      const plan = planSteps(choices.questionCount)
      const step = body.step
      if (typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step >= plan.length) throw bad()
      const earlier = body.earlier
      if (!Array.isArray(earlier) || earlier.length !== step) throw bad()
      const earlierTexts = earlier.map(answerText)
      if (body.basis !== undefined && typeof body.basis !== 'string') throw bad()
      const p = await prepare(body)
      // Before anything is paid: all the steps of a set are written from ONE text of the note and its rules.
      if (body.basis !== undefined && body.basis !== basisOf(p.compiled.text)) throw new Refusal(409, WORDING.basisChanged)
      const earlierQs = earlierTexts.flatMap(text => earlierQuestionsOf(extractJson(text).value))
      const text = stepPromptText(p.compiled, plan[step], earlierQs)
      return given(await askAi(text, MAX_OUTPUT_TOKENS_QUESTIONS), { step, steps: plan.length })
    }
    if (body.kind === 'document') {
      onlyFields(body, FIELDS.generateDocument)
      const p = await prepareDocument(body)
      return given(await askAi(p.compiled.text, MAX_OUTPUT_TOKENS_DOCUMENT))
    }
    if (body.kind === 'document-shorten') {
      onlyFields(body, FIELDS.shortenDocument)
      const p = await prepareDocument(body)
      return shorten(p.compiled, body.previous)
    }
    if (body.kind === 'upgrade-shorten') {
      onlyFields(body, FIELDS.shortenUpgrade)
      const p = await prepareUpgrade(body, true)
      return shorten(p.compiled, body.previous)
    }
    if (body.kind === 'upgrade') {
      onlyFields(body, FIELDS.generateUpgrade)
      const p = await prepareUpgrade(body, true)
      return given(await askAi(p.compiled.text, MAX_OUTPUT_TOKENS_DOCUMENT))
    }
    if (body.kind === 'explainer') {
      onlyFields(body, FIELDS.generateExplainer)
      const p = await prepareExplainer(body)
      return given(await askAi(p.compiled.text, MAX_OUTPUT_TOKENS_EXPLAINER))
    }
    if (body.kind === 'video') {
      onlyFields(body, FIELDS.generateVideo)
      const p = await prepareVideo(body)
      return given(await askAi(p.compiled.text, MAX_OUTPUT_TOKENS_SCRIPT))
    }
    if (body.kind === 'film') {
      onlyFields(body, FIELDS.generateFilm)
      const { compiled } = await filmFrom(body)
      return given(await askAi(compiled.text, MAX_OUTPUT_TOKENS_SCRIPT))
    }
    if (body.kind === 'review') {
      onlyFields(body, FIELDS.generateReview)
      const p = await prepare(body)
      const text = reviewerText(p, body)
      return given(await askAi(text, MAX_OUTPUT_TOKENS_REVIEW))
    }
    throw bad()
  })
}

/**
 * The one shortening step (D417): only for an answer whose ONLY problem is
 * that it is too long (checked again here); the AI gets the same
 * instructions and its own answer, and is asked to cut it to size.
 */
async function shorten(compiled: CompiledPrompt, previous: unknown): Promise<NextResponse> {
  const text = answerText(previous)
  const card = runGate(text, compiled)
  if (!tooLongOnly(card, compiled)) throw new Refusal(400, WORDING.nothingToShorten)
  return given(await askAi(shortenPromptText(compiled, text, card.stats.words), MAX_OUTPUT_TOKENS_DOCUMENT))
}

/** The most the shortening step can cost: the instructions plus a full-length answer in, a full answer out. */
function shortenEstimateUsd(promptChars: number): number {
  return estimateUsd([promptChars + MAX_OUTPUT_TOKENS_DOCUMENT * CHARS_PER_TOKEN_ESTIMATE], MAX_OUTPUT_TOKENS_DOCUMENT)
}

// ── Notes and guides (E3) ────────────────────────────────────────────────────

interface PreparedDocument { brief: Brief; compiled: CompiledPrompt }

async function prepareDocument(body: Body): Promise<PreparedDocument> {
  const subjects = await readSubjects()
  const parsed = parseDocumentChoices(body, subjects)
  if (!parsed.ok) throw new Refusal(400, parsed.message)
  const source = parsed.choices.sourceNoteId ? await noteFor(parsed.choices.sourceNoteId) : null
  const made = documentBrief(parsed.choices, source, subjects, await readTopicChoices())
  if (!made.ok) throw new Refusal(400, made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Refusal(500, WORDING.somethingWrong)
  return { brief: made.brief, compiled }
}

/**
 * Checks a note's answer: the scorecard, the preview (the blocks as data, in
 * the page's order) and, when it is ready, whether it can be published (its
 * address must still be free).
 */
async function checkDocument(body: Body): Promise<NextResponse> {
  onlyFields(body, FIELDS.checkDocument)
  const door = body.door
  if (door !== 'copy' && door !== 'generate') throw bad()
  const answer = answerText(body.answer)
  const p = await prepareDocument(body)
  const card = runGate(answer, p.compiled)
  const output = card.output && 'document' in card.output ? card.output : null
  let publishProblem: string | null = null
  if (card.ok && output) {
    // The check stores nothing, so the owner here only lets the row be made (the address check); Publish uses the chosen one.
    const made = noteRowOf(output, p.compiled, { prompt_id: p.compiled.promptId, prompt_version: p.compiled.promptVersion, model: OUTSIDE_AI_MODEL, quality_score: card.score }, new Date(), 'accountingbody')
    if (!made.ok) publishProblem = made.message
    else {
      const taken = checkRead(
        await getServerSupabase('admin').from('articles').select('content_id').eq('slug', made.row.slug).limit(1).maybeSingle(),
        'content studio: note address check',
      )
      if (taken.ok && taken.data) publishProblem = WORDING.titleTaken
    }
  }
  const ready = card.ok && output !== null && publishProblem === null
  return reply({
    card: cardView(card, card.ok && output !== null, []),
    preview: output ? documentPreview(output, p.compiled) : null,
    ready,
    publishProblem,
    canShorten: door === 'generate' && tooLongOnly(card, p.compiled),
  })
}

/**
 * Publishes a study note or guide: checks the answer again on the server,
 * makes the page HTML and the row here, and inserts one row. The address
 * must be new: a title already used is refused, never given a suffix.
 */
export async function handlePublishNote(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return guarded(async () => {
    const body = await readBody(req)
    onlyFields(body, FIELDS.publishNote)
    const door = body.door
    if (door !== 'copy' && door !== 'generate') throw bad()
    const owner = noteOwnerOf(body.canonicalOwner)
    if (!owner) throw new Refusal(400, WORDING.ownerNeeded)
    const answer = answerText(body.answer)
    const p = await prepareDocument(body)
    const card = runGate(answer, p.compiled)
    const output = card.output
    if (!card.ok || !output || !('document' in output)) throw new Refusal(400, WORDING.notReady)
    const registry = parseRegistry({
      promptId: p.compiled.promptId,
      promptVersion: p.compiled.promptVersion,
      model: door === 'generate' ? STUDIO_MODEL : OUTSIDE_AI_MODEL,
      qualityScore: card.score,
    })
    if (!registry.ok || !registry.columns) throw new Refusal(500, WORDING.somethingWrong)
    const made = noteRowOf(output, p.compiled, registry.columns, new Date(), owner)
    if (!made.ok) throw new Refusal(400, made.message)
    const { row } = made

    const supabase = getServerSupabase('admin')
    const taken = checkRead(
      await supabase.from('articles').select('content_id').eq('slug', row.slug).limit(1).maybeSingle(),
      'content studio: note address check',
    )
    if (!taken.ok) throw new Refusal(500, WORDING.somethingWrong)
    if (taken.data) throw new Refusal(409, WORDING.titleTaken)
    const next = await nextArticleContentId(supabase, 'content studio: last content_id')
    if (!next.ok) throw new Refusal(500, WORDING.somethingWrong)

    const { data, error } = await supabase
      .from('articles')
      .insert({ ...row, content_id: next.contentId })
      .select('content_id, slug')
      .single()
    if (error && error.code === '23505') {
      throw new Refusal(error.message.includes('slug') ? 409 : 500, error.message.includes('slug') ? WORDING.titleTaken : WORDING.somethingWrong)
    }
    if (error || !data) throw writeFailed(error, 'note insert', () => refreshArticleCaches({ slugs: [row.slug] }))
    const slug = typeof data.slug === 'string' ? data.slug : row.slug
    refreshArticleCaches({ slugs: [slug] })
    return reply({
      contentId: typeof data.content_id === 'string' ? data.content_id : next.contentId,
      slug,
      path: resolveArticlePath({ slug, category: row.category }),
      canonicalOwner: owner,
    })
  })
}

// ── Question explainers (E4b-1, D401) ────────────────────────────────────────

/**
 * Publishes a question explainer: reads the question, its published set and
 * the set's study note from the database, rebuilds the brief, checks the
 * answer again on the server, makes the page HTML here and inserts one row.
 * One explainer per question, and one address per set: a second explainer or
 * a title already used in the set is refused, never given a suffix. Its home
 * site is its set's (its study note's, D396), so nothing about it is chosen here.
 */
export async function handlePublishExplainer(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return guarded(async () => {
    const body = await readBody(req)
    onlyFields(body, FIELDS.publishExplainer)
    const door = body.door
    if (door !== 'copy' && door !== 'generate') throw bad()
    const answer = answerText(body.answer)
    const { target, compiled } = await prepareExplainer(body)
    const card = runGate(answer, compiled)
    const output = card.output
    if (!card.ok || !output || !('explainer' in output)) throw new Refusal(400, WORDING.notReady)
    const registry = parseRegistry({
      promptId: compiled.promptId,
      promptVersion: compiled.promptVersion,
      model: door === 'generate' ? STUDIO_MODEL : OUTSIDE_AI_MODEL,
      qualityScore: card.score,
    })
    if (!registry.ok || !registry.columns) throw new Refusal(500, WORDING.somethingWrong)
    const rowMade = explainerRowOf(output, compiled, registry.columns, new Date(), { questionId: target.questionId, setId: target.setId })
    if (!rowMade.ok) throw new Refusal(400, rowMade.message)
    const { row } = rowMade

    const supabase = getServerSupabase('admin')
    const existing = checkRead(
      await supabase.from('question_explainers').select('question_id, slug').eq('set_id', target.setId),
      'content studio: explainers of the set',
    )
    if (!existing.ok) throw new Refusal(500, WORDING.somethingWrong)
    const rows = (existing.data ?? []) as Record<string, unknown>[]
    if (rows.some(r => r.question_id === target.questionId)) throw new Refusal(409, WORDING.explainerExists)
    if (rows.some(r => r.slug === row.slug)) throw new Refusal(409, WORDING.explainerTitleTaken)

    const { data, error } = await supabase.from('question_explainers').insert(row).select('slug').single()
    if (error && error.code === '23505') {
      const byQuestion = error.message.includes('one_per_question')
      throw new Refusal(409, byQuestion ? WORDING.explainerExists : WORDING.explainerTitleTaken)
    }
    if (error || !data) throw writeFailed(error, 'explainer insert', () => refreshExplainerCaches([target.setId]))
    const slug = typeof data.slug === 'string' ? data.slug : row.slug
    refreshExplainerCaches([target.setId])
    return reply({
      slug,
      path: explainerPath(target.setSlug, slug),
      home: target.note.home,
    })
  })
}

/** The explainer's choices (level, date) from the body, the target read from the database, and its compiled prompt. */
async function prepareExplainer(body: Body): Promise<{ target: ExplainerTarget; compiled: CompiledPrompt }> {
  const level = body.level
  if (!isStudioLevel(level, await levelSubjects(level))) throw bad()
  if (body.validAsAt !== undefined && typeof body.validAsAt !== 'string') throw bad()
  const read = await readExplainerTarget(body.questionId)
  if (read.kind === 'error') throw new Refusal(500, WORDING.somethingWrong)
  if (read.kind === 'refused') throw new Refusal(read.status, read.message)
  const { target } = read
  const made = explainerBrief(target.note, target.question, target.difficulty, {
    level,
    ...(typeof body.validAsAt === 'string' ? { validAsAt: body.validAsAt } : {}),
  }, await readSubjects())
  if (!made.ok) throw new Refusal(400, made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Refusal(500, WORDING.somethingWrong)
  return { target, compiled }
}

/**
 * Checks an explainer's answer (E4b-2): the scorecard, the preview (the title,
 * the summary and the blocks as data, never HTML) and, when it is ready,
 * whether it can still be published (one explainer per question; its address
 * must be free in the set). Stores nothing.
 */
async function checkExplainer(body: Body): Promise<NextResponse> {
  onlyFields(body, FIELDS.checkExplainer)
  const door = body.door
  if (door !== 'copy' && door !== 'generate') throw bad()
  const answer = answerText(body.answer)
  const { target, compiled } = await prepareExplainer(body)
  const card = runGate(answer, compiled)
  const output = card.output && 'explainer' in card.output ? card.output : null
  let publishProblem: string | null = null
  if (card.ok && output) {
    const made = explainerRowOf(output, compiled, { prompt_id: compiled.promptId, prompt_version: compiled.promptVersion, model: OUTSIDE_AI_MODEL, quality_score: card.score }, new Date(), { questionId: target.questionId, setId: target.setId })
    if (!made.ok) publishProblem = made.message
    else {
      const existing = checkRead(
        await getServerSupabase('admin').from('question_explainers').select('question_id, slug').eq('set_id', target.setId),
        'content studio: explainer address check',
      )
      if (!existing.ok) throw new Refusal(500, WORDING.somethingWrong)
      const rows = (existing.data ?? []) as Record<string, unknown>[]
      if (rows.some(r => r.question_id === target.questionId)) publishProblem = WORDING.explainerExists
      else if (rows.some(r => r.slug === made.row.slug)) publishProblem = WORDING.explainerTitleTaken
    }
  }
  const ready = card.ok && output !== null && publishProblem === null
  return reply({
    card: cardView(card, card.ok && output !== null, []),
    preview: output ? { title: output.title, summary: output.summary, blocks: output.explainer.blocks } : null,
    ready,
    publishProblem,
  })
}

// ── Upgrading an existing study note (D410) ──────────────────────────────────

/** The note's version: a fingerprint of the title and text the prompt is written from. */
function noteVersion(note: StudyNote): string {
  return createHash('sha256').update(`${note.title}\n${note.html}`).digest('hex').slice(0, 16)
}

/**
 * The note (read again from the database), the level and date checked, and the prompt written from the note itself.
 * After the prompt, every step sends the version the prompt was written from: a note changed since then is refused.
 */
async function prepareUpgrade(body: Body, needsVersion: boolean): Promise<{ note: StudyNote; compiled: CompiledPrompt }> {
  const level = body.level
  if (!isStudioLevel(level, await levelSubjects(level))) throw bad()
  if (body.validAsAt !== undefined && typeof body.validAsAt !== 'string') throw bad()
  if (needsVersion && (typeof body.version !== 'string' || !/^[0-9a-f]{16}$/.test(body.version))) throw bad()
  const note = await noteFor(body.noteId)
  if (needsVersion && body.version !== noteVersion(note)) throw new Refusal(409, WORDING.upgradeChanged)
  const made = upgradeBrief(note, {
    level,
    ...(typeof body.validAsAt === 'string' ? { validAsAt: body.validAsAt } : {}),
  }, await readSubjects())
  if (!made.ok) throw new Refusal(400, made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Refusal(500, WORDING.somethingWrong)
  return { note, compiled }
}

/** Checks an upgrade's output: the scorecard and the page preview (blocks as data); stores nothing. */
async function checkUpgrade(body: Body): Promise<NextResponse> {
  onlyFields(body, FIELDS.checkUpgrade)
  const door = body.door
  if (door !== 'copy' && door !== 'generate') throw bad()
  const answer = answerText(body.answer)
  const { note, compiled } = await prepareUpgrade(body, true)
  const card = runGate(answer, compiled)
  const output = card.output && 'document' in card.output ? card.output : null
  let publishProblem: string | null = null
  if (card.ok && output) {
    const made = upgradeUpdateOf(note, output, compiled, { prompt_id: compiled.promptId, prompt_version: compiled.promptVersion, model: OUTSIDE_AI_MODEL, quality_score: card.score }, new Date())
    if (!made.ok) publishProblem = made.message
  }
  return reply({
    card: cardView(card, card.ok && output !== null, []),
    preview: output ? { ...documentPreview(output, compiled), title: note.title } : null,
    ready: card.ok && output !== null && publishProblem === null,
    publishProblem,
    canShorten: door === 'generate' && tooLongOnly(card, compiled),
  })
}

/**
 * Publishes an upgrade: checks the output again on the server, saves the
 * note's old values in article_revisions FIRST, then updates the same row
 * (only if it is still exactly as read). The address, ID, title, subject,
 * owner, sites and publish date never change.
 */
export async function handlePublishUpgrade(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return guarded(async () => {
    const body = await readBody(req)
    onlyFields(body, FIELDS.publishUpgrade)
    const door = body.door
    if (door !== 'copy' && door !== 'generate') throw bad()
    const answer = answerText(body.answer)
    const { note, compiled } = await prepareUpgrade(body, true)
    const card = runGate(answer, compiled)
    const output = card.output
    if (!card.ok || !output || !('document' in output)) throw new Refusal(400, WORDING.notReady)
    const registry = parseRegistry({
      promptId: compiled.promptId,
      promptVersion: compiled.promptVersion,
      model: door === 'generate' ? STUDIO_MODEL : OUTSIDE_AI_MODEL,
      qualityScore: card.score,
    })
    if (!registry.ok || !registry.columns) throw new Refusal(500, WORDING.somethingWrong)
    const made = upgradeUpdateOf(note, output, compiled, registry.columns, new Date())
    if (!made.ok) throw new Refusal(400, made.message)

    const supabase = getServerSupabase('admin')
    const oldRead = checkRead(
      await supabase.from('articles').select(['slug', 'category', ...UPGRADE_COLUMNS].join(', ')).eq('content_id', note.contentId).eq('status', 'published').limit(1).maybeSingle(),
      'content studio: note before upgrade',
    )
    if (!oldRead.ok) throw new Refusal(500, WORDING.somethingWrong)
    const old = oldRead.data as Record<string, unknown> | null
    if (!old || old.slug !== note.slug) throw new Refusal(409, WORDING.upgradeChanged)
    const previous: Record<string, unknown> = {}
    for (const column of UPGRADE_COLUMNS) previous[column] = old[column] ?? null

    const saved = await supabase.from('article_revisions').insert({ content_id: note.contentId, article_slug: note.slug, reason: 'upgrade', previous }).select('id').single()
    if (saved.error || !saved.data) throw new Error('content studio: revision insert failed')

    let update = supabase.from('articles').update(made.update).eq('content_id', note.contentId).eq('status', 'published').eq('slug', note.slug)
    update = old.updated_at === null || old.updated_at === undefined ? update.is('updated_at', null) : update.eq('updated_at', old.updated_at as string)
    const { data, error } = await update.select('content_id')
    if (error) throw writeFailed(error, 'note upgrade', () => refreshArticleCaches({ slugs: [note.slug] }))
    if (!Array.isArray(data) || data.length !== 1) throw new Refusal(409, WORDING.upgradeChanged)
    refreshArticleCaches({ slugs: [note.slug] })
    return reply({
      contentId: note.contentId,
      path: resolveArticlePath({ slug: note.slug, category: typeof old.category === 'string' ? old.category : note.category }),
    })
  })
}

// ── Video and podcast (MV-1, D419) ───────────────────────────────────────────

/** The note (read again from the database), the choices checked, and the lesson-script prompt written from the note. */
async function prepareVideo(body: Body): Promise<{ note: StudyNote; compiled: CompiledPrompt; videoLength: VideoKind; subjects: Subject[] }> {
  const choices = parseVideoChoices(body, await levelSubjects(body.level))
  if (!choices) throw bad()
  const note = await sourceFor(body.noteId)
  const subjects = await readSubjects()
  const made = videoBrief(note, choices, subjects)
  if (!made.ok) throw new Refusal(400, made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Refusal(500, WORDING.somethingWrong)
  return { note, compiled, videoLength: choices.videoLength, subjects }
}

/** Checks a lesson script: the scorecard and the script as data (never HTML). Stores nothing. */
async function checkVideo(body: Body): Promise<NextResponse> {
  onlyFields(body, FIELDS.checkVideo)
  const door = body.door
  if (door !== 'copy' && door !== 'generate') throw bad()
  const answer = answerText(body.answer)
  const { compiled } = await prepareVideo(body)
  const card = runGate(answer, compiled)
  const output = card.output && ('script' in card.output || 'episode' in card.output) ? card.output : null
  return reply({
    card: cardView(card, card.ok && output !== null, []),
    preview: output ? ('episode' in output ? episodePreview(output) : videoPreview(output)) : null,
    ready: card.ok && output !== null,
  })
}

/**
 * The production prompt for a checked script: the script is checked again
 * here, and the fixed standard is filled from it with the chosen voice. Only
 * a script with no problem gets one. The mode "maker" gives the video maker's one file in its place, "order" sends that file to the maker. Stores nothing here.
 */
async function production(body: Body, mode: 'production' | 'maker' | 'order'): Promise<NextResponse> {
  onlyFields(body, mode === 'production' ? FIELDS.productionVideo : FIELDS.makerVideo)
  // The prompt's hand-drawn method knows the wide picture only.
  if (mode === 'production' && body.videoLength === 'upright') throw bad()
  const voice = parseVoice(body.voice)
  if (!voice) throw bad()
  const answer = answerText(body.answer)
  const { note, compiled, videoLength, subjects } = await prepareVideo(body)
  const card = runGate(answer, compiled)
  const output = card.output
  if (!card.ok || !output || !('script' in output || 'episode' in output)) throw new Refusal(400, WORDING.notReady)
  if (mode !== 'production') {
    const file = 'episode' in output ? episodeFile(output, note, voice) : makerFile(output, note, voice, videoLength as VideoLength, subjects)
    return mode === 'maker' ? reply(file) : await orderVideo(file) as NextResponse
  }
  if (!('script' in output)) throw bad()
  return reply({ text: productionPrompt(output, note, voice, videoLength as VideoLength, subjects) })
}

// ── Films (C6, D2) ───────────────────────────────────────────────────────────

/** The chosen texts, read again from the database, and the prompt written from them; or a refusal in words. */
async function filmFrom(body: Body): Promise<Extract<FilmMade, { ok: true }>> {
  const choices = parseFilmChoices(body)
  if (!choices) throw bad()
  const made = await prepareFilm(choices)
  if (!made.ok) throw new Refusal(made.status, made.message)
  return made
}

/** Checks a film's script: the scorecard, and the script as data (never HTML). Stores nothing. */
async function checkFilmScript(body: Body): Promise<NextResponse> {
  onlyFields(body, FIELDS.checkFilm)
  if (body.door !== 'copy' && body.door !== 'generate') throw bad()
  const answer = answerText(body.answer)
  const { compiled } = await filmFrom(body)
  const card = runGate(answer, compiled)
  const output = card.output && 'film' in card.output ? card.output : null
  return reply({ card: cardView(card, card.ok && output !== null, []), preview: output ? filmPreview(output, compiled) : null, ready: card.ok && output !== null })
}

/** The video maker's one file for a film with no problem (it is checked again here): given to the browser, or sent to the maker. */
async function produceFilm(body: Body, mode: 'film-maker' | 'film-order'): Promise<NextResponse> {
  onlyFields(body, FIELDS.makerFilm)
  const voice = parseFilmVoice(body.voice)
  if (!voice) throw bad()
  const answer = answerText(body.answer)
  const made = await filmFrom(body)
  const card = runGate(answer, made.compiled)
  if (!card.ok || !card.output || !('film' in card.output)) throw new Refusal(400, WORDING.notReady)
  const file = filmFile(card.output, made, voice)
  return mode === 'film-maker' ? reply(file) : await orderVideo(file) as NextResponse
}
