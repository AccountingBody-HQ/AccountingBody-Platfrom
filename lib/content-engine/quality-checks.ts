// The two quality checks of a planned course (release B4, part a: the engine; ab-control D1148 to D1151).
//   The CLAIMS CHECK reads ONE lesson and the passages it was written from.
//   The ACADEMIC REVIEW reads the whole course once.
// This file builds each check's prompt and reads its answer back by rule. It asks no one, stores nothing and
// knows no model: the handler of part b does that. Findings only — nothing here can change a lesson.
import { canonicalJson, sha16 } from './canonical'
import { extractJson } from './parse'
import { ACADEMIC_AREAS, ACADEMIC_OUTPUT, ACADEMIC_RULES, type AcademicArea } from './packs/academic'
import { CLAIMS_OUTPUT, CLAIMS_RULES } from './packs/claims'
import type { KeptSource } from './types'

export const CLAIMS_CHECK_VERSION = '1.0.0'
export const ACADEMIC_REVIEW_VERSION = '1.0.0'

/** Hard limits of the two checks; each is stated in its prompt where the model must keep it. */
export const CHECK_LIMITS = {
  /** A lesson's whole text given to the claims check, in characters. */
  lessonChars: 60000,
  sections: 12,
  sources: 50,
  passageChars: 4000,
  statements: 200,
  statementChars: 400,
  noteChars: 400,
  /** The academic review: lessons, items and outcomes it is given, and what it may say. */
  lessons: 60,
  items: 12,
  outcomes: 12,
  summaryChars: 1500,
  areaFindings: 5,
  findingChars: 400,
  overallChars: 1200,
} as const

export const CLAIMS_VERDICTS = ['supported', 'not-supported', 'no-source', 'calculation-right', 'calculation-wrong'] as const
export type ClaimsVerdict = (typeof CLAIMS_VERDICTS)[number]

export interface ClaimsSection { id: string; title: string; text: string }
/** One lesson as the claims check reads it: its sections' plain text with the [sN] marks left in, and the sources it was written from. */
export interface ClaimsInput { lessonKey: string; title: string; sections: ClaimsSection[]; sources: KeptSource[] }
export interface CheckPrompt { promptId: string; promptVersion: string; text: string }
export interface CheckFailure { problems: string[] }

export interface ClaimsStatement { section: string; statement: string; verdict: ClaimsVerdict; sources: string[]; note: string }
export interface ClaimsResult { statements: ClaimsStatement[]; counts: Record<ClaimsVerdict, number> }

export interface AcademicInput {
  courseTitle: string
  audience: string
  outcomes: { id: string; text: string }[]
  lessons: { key: string; title: string; summary: string }[]
  items: { key: string; kind: string; title: string; outcomes: string[] }[]
}
export interface AcademicFinding { where: string; problem: string; suggestion: string }
export interface AcademicAreaResult { area: AcademicArea; score: number; findings: AcademicFinding[] }
export interface AcademicResult { areas: AcademicAreaResult[]; overall: string; lowest: number }

const MARK = /\[(s[0-9]+)\]/g
const SOURCE_ID = /^s[1-9][0-9]?$/
const LESSON_KEY = /^l[1-9][0-9]?$/
const ITEM_KEY = /^a[1-9][0-9]?$/
const OUTCOME_ID = /^o[1-9][0-9]?$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const filled = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const assemble = (parts: [string, string][]): string => parts.map(([heading, body]) => `${heading}\n${body}`).join('\n\n')
const unique = (values: readonly string[]): boolean => new Set(values).size === values.length

/** The source marks a lesson's text cites, in the order of their first use. */
export function marksOf(sections: readonly ClaimsSection[]): string[] {
  const found: string[] = []
  for (const s of sections) {
    MARK.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = MARK.exec(s.text)) !== null) if (!found.includes(m[1])) found.push(m[1])
  }
  return found
}

/** A lesson that cites no source has nothing to be checked against: the screen says so in one line and no request is made (D-B4-1). */
export function claimsCheckable(input: ClaimsInput): boolean {
  return marksOf(input.sections).length > 0
}

function claimsProblems(input: ClaimsInput): string[] {
  const problems: string[] = []
  if (!isRecord(input)) return ['The lesson cannot be read.']
  if (!filled(input.lessonKey) || !LESSON_KEY.test(input.lessonKey)) problems.push('The lesson has no key of the form l1, l2, ….')
  if (!filled(input.title)) problems.push('The lesson has no title.')
  const sections = Array.isArray(input.sections) ? input.sections : []
  if (sections.length < 1 || sections.length > CHECK_LIMITS.sections) problems.push(`A lesson is checked in 1 to ${CHECK_LIMITS.sections} sections.`)
  if (sections.some(s => !isRecord(s) || !filled(s.id) || !filled(s.title) || !filled(s.text))) problems.push('Every section needs an id, a title and its text.')
  else {
    if (!unique(sections.map(s => s.id))) problems.push('Two sections of the lesson have the same id.')
    if (sections.reduce((n, s) => n + s.text.length, 0) > CHECK_LIMITS.lessonChars) problems.push(`The lesson's text is longer than ${CHECK_LIMITS.lessonChars} characters.`)
  }
  const sources = Array.isArray(input.sources) ? input.sources : []
  if (sources.length > CHECK_LIMITS.sources) problems.push(`A lesson is checked against at most ${CHECK_LIMITS.sources} sources.`)
  if (sources.some(s => !isRecord(s) || !filled(s.id) || !SOURCE_ID.test(s.id) || !filled(s.title) || !filled(s.passage) || s.passage.length > CHECK_LIMITS.passageChars)) {
    problems.push(`Every source needs an id of the form s1, s2, …, a title and a kept passage of at most ${CHECK_LIMITS.passageChars} characters.`)
  } else if (!unique(sources.map(s => s.id))) problems.push('Two sources have the same id.')
  if (problems.length === 0) {
    const given = new Set(sources.map(s => s.id))
    for (const mark of marksOf(sections)) if (!given.has(mark)) problems.push(`The lesson cites [${mark}], and no such source was given.`)
    if (marksOf(sections).length === 0) problems.push('The lesson cites no source, so there is nothing to check it against.')
  }
  return problems
}

/** The claims check's prompt for one lesson; the problems of the lesson itself when it cannot be checked. */
export function compileClaimsPrompt(input: ClaimsInput): CheckPrompt | CheckFailure {
  const problems = claimsProblems(input)
  if (problems.length > 0) return { problems }
  const cited = marksOf(input.sections)
  // Only the sources the lesson cites are given: a passage it never used is no evidence for it.
  const sources = input.sources.filter(s => cited.includes(s.id))
  const promptVersion = `claims@${CLAIMS_CHECK_VERSION}/rules@${sha16(CLAIMS_RULES + CLAIMS_OUTPUT)}`
  const lesson = input.sections.map(s => `SECTION ${s.id} — ${s.title.trim()}\n${s.text.trim()}`).join('\n\n')
  const kept = sources.map(s => `[${s.id}] ${s.title.trim()} — ${filled(s.publisher) ? s.publisher.trim() : 'Publisher not recorded'}, read on ${s.readOn}\nPASSAGE:\n${s.passage.trim()}`).join('\n\n')
  const text = assemble([
    ['ROLE', CLAIMS_RULES],
    ['THE LESSON', `Lesson ${input.lessonKey}: ${input.title.trim()}\n\n${lesson}`],
    ['SOURCES', kept],
    ['LIMITS', `At most ${CHECK_LIMITS.statements} statements; a statement at most ${CHECK_LIMITS.statementChars} characters; a note at most ${CHECK_LIMITS.noteChars} characters. The section ids of this lesson: ${input.sections.map(s => s.id).join(', ')}. The sources of this lesson: ${cited.join(', ')}.`],
    ['OUTPUT', CLAIMS_OUTPUT],
  ])
  return { promptId: sha16(canonicalJson({ promptVersion, lessonKey: input.lessonKey, title: input.title, sections: input.sections, sources })), promptVersion, text }
}

export function isCheckPrompt(value: CheckPrompt | CheckFailure): value is CheckPrompt {
  return 'text' in value
}

/** Text as it is compared: the marks taken out, curly quotes made straight, every run of white space one space. */
function plain(text: string): string {
  return text.replace(MARK, '').replace(/[\u2018\u2019]/g, '\'').replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim()
}

const STATEMENT_FIELDS = ['section', 'statement', 'verdict', 'sources', 'note']
const NEEDS_SOURCE: readonly ClaimsVerdict[] = ['supported', 'not-supported']
const NEEDS_NOTE: readonly ClaimsVerdict[] = ['not-supported', 'calculation-wrong']

/**
 * Reads the claims check's answer for `input` by rule. `ok` only when nothing is wrong with the ANSWER (its shape,
 * its places, its sources); what it says of the LESSON is in `result`. A statement must stand in the lesson, word
 * for word: a check that reports a sentence the lesson does not hold is refused.
 */
export function checkClaimsAnswer(raw: string, input: ClaimsInput): { ok: boolean; problems: string[]; result: ClaimsResult | null } {
  const parsed = extractJson(raw)
  const problems: string[] = []
  if (!isRecord(parsed.value)) return { ok: false, problems: ['The answer is not a JSON object.'], result: null }
  const value = parsed.value
  for (const key of Object.keys(value)) if (key !== 'statements') problems.push(`The answer has an unexpected field "${key.slice(0, 40)}".`)
  if (!Array.isArray(value.statements)) return { ok: false, problems: [...problems, 'The answer has no list "statements".'], result: null }
  const list = value.statements
  if (list.length === 0) problems.push('The list of statements is empty: a lesson states facts.')
  if (list.length > CHECK_LIMITS.statements) problems.push(`The answer lists ${list.length} statements; the most is ${CHECK_LIMITS.statements}.`)
  const sections = new Map(input.sections.map(s => [s.id, plain(s.text)] as const))
  const cited = new Set(marksOf(input.sections))
  const statements: ClaimsStatement[] = []
  const seen = new Set<string>()
  list.slice(0, CHECK_LIMITS.statements).forEach((item, i) => {
    const label = `Statement ${i + 1}`
    if (!isRecord(item)) { problems.push(`${label}: must be an object.`); return }
    for (const key of STATEMENT_FIELDS) if (!(key in item)) problems.push(`${label}: is missing its "${key}" field.`)
    for (const key of Object.keys(item)) if (!STATEMENT_FIELDS.includes(key)) problems.push(`${label}: has an unexpected field "${key.slice(0, 40)}".`)
    const section = typeof item.section === 'string' ? item.section : ''
    const statement = typeof item.statement === 'string' ? item.statement.trim() : ''
    const verdict = CLAIMS_VERDICTS.find(v => v === item.verdict)
    const sources = Array.isArray(item.sources) && item.sources.every(s => typeof s === 'string') ? (item.sources as string[]) : null
    const note = typeof item.note === 'string' ? item.note.trim() : null
    let good = true
    const bad = (message: string) => { problems.push(`${label}: ${message}`); good = false }
    if (!sections.has(section)) bad(`names a section the lesson does not have ("${section.slice(0, 40)}").`)
    if (statement === '') bad('has no statement.')
    else if (statement.length > CHECK_LIMITS.statementChars) bad(`its statement is longer than ${CHECK_LIMITS.statementChars} characters.`)
    else if (sections.has(section) && !(sections.get(section) as string).includes(plain(statement))) bad('its statement does not stand in that section of the lesson, word for word.')
    if (!verdict) bad(`its verdict must be one of ${CLAIMS_VERDICTS.join(', ')}.`)
    if (sources === null) bad('"sources" must be a list of source ids.')
    else {
      if (!unique(sources)) bad('names a source twice.')
      for (const s of sources) if (!cited.has(s)) bad(`names a source the lesson does not cite ("${s.slice(0, 20)}").`)
      if (verdict && NEEDS_SOURCE.includes(verdict) && sources.length === 0) bad(`a "${verdict}" statement names the source it was judged against.`)
      if (verdict && !NEEDS_SOURCE.includes(verdict) && sources.length > 0) bad(`a "${verdict}" statement names no source.`)
    }
    if (note === null) bad('"note" must be text (it may be empty).')
    else {
      if (note.length > CHECK_LIMITS.noteChars) bad(`its note is longer than ${CHECK_LIMITS.noteChars} characters.`)
      if (verdict && NEEDS_NOTE.includes(verdict) && note === '') bad(`a "${verdict}" statement says in its note what was found instead.`)
    }
    const key = `${section}\n${plain(statement)}`
    if (good && seen.has(key)) bad('is listed twice.')
    seen.add(key)
    if (good && verdict && sources && note !== null) statements.push({ section, statement, verdict, sources, note })
  })
  if (problems.length > 0) return { ok: false, problems: problems.slice(0, 40), result: null }
  const counts = Object.fromEntries(CLAIMS_VERDICTS.map(v => [v, statements.filter(s => s.verdict === v).length])) as Record<ClaimsVerdict, number>
  return { ok: true, problems: [], result: { statements, counts } }
}

function academicProblems(input: AcademicInput): string[] {
  const problems: string[] = []
  if (!isRecord(input)) return ['The course cannot be read.']
  if (!filled(input.courseTitle)) problems.push('The course has no title.')
  if (!filled(input.audience)) problems.push('The course does not say who it is for.')
  const outcomes = Array.isArray(input.outcomes) ? input.outcomes : []
  const lessons = Array.isArray(input.lessons) ? input.lessons : []
  const items = Array.isArray(input.items) ? input.items : []
  if (outcomes.length < 1 || outcomes.length > CHECK_LIMITS.outcomes || outcomes.some(o => !isRecord(o) || !filled(o.id) || !OUTCOME_ID.test(o.id) || !filled(o.text)) || !unique(outcomes.map(o => o.id))) problems.push(`A course is reviewed with 1 to ${CHECK_LIMITS.outcomes} outcomes, each with its own id (o1, o2, …) and its text.`)
  if (lessons.length < 1 || lessons.length > CHECK_LIMITS.lessons || lessons.some(l => !isRecord(l) || !filled(l.key) || !LESSON_KEY.test(l.key) || !filled(l.title) || !filled(l.summary) || l.summary.length > CHECK_LIMITS.summaryChars) || !unique(lessons.map(l => l.key))) problems.push(`A course is reviewed with 1 to ${CHECK_LIMITS.lessons} written lessons, each with its own key (l1, l2, …), its title and its summary of at most ${CHECK_LIMITS.summaryChars} characters.`)
  if (items.length > CHECK_LIMITS.items || items.some(a => !isRecord(a) || !filled(a.key) || !ITEM_KEY.test(a.key) || !filled(a.kind) || !filled(a.title) || !Array.isArray(a.outcomes) || a.outcomes.some(o => typeof o !== 'string')) || !unique(items.map(a => a.key))) problems.push(`A course is reviewed with at most ${CHECK_LIMITS.items} assessment items, each with its own key (a1, a2, …), its kind, its title and the outcomes it proves.`)
  return problems
}

/** The academic review's prompt for a whole course; the problems of what was given when it cannot be reviewed. */
export function compileAcademicPrompt(input: AcademicInput): CheckPrompt | CheckFailure {
  const problems = academicProblems(input)
  if (problems.length > 0) return { problems }
  const promptVersion = `academic@${ACADEMIC_REVIEW_VERSION}/rules@${sha16(ACADEMIC_RULES + ACADEMIC_OUTPUT)}`
  const course = [
    `Title: ${input.courseTitle.trim()}`,
    `For: ${input.audience.trim()}`,
    `OUTCOMES\n${input.outcomes.map(o => `${o.id}: ${o.text.trim()}`).join('\n')}`,
    `LESSONS, IN ORDER (each with its own summary)\n${input.lessons.map(l => `${l.key}: ${l.title.trim()}\n${l.summary.trim()}`).join('\n\n')}`,
    `ASSESSMENT ITEMS\n${input.items.length ? input.items.map(a => `${a.key} (${a.kind}): ${a.title.trim()} — proves ${a.outcomes.join(', ') || 'no outcome'}`).join('\n') : 'None is made yet.'}`,
  ].join('\n\n')
  const text = assemble([
    ['ROLE', ACADEMIC_RULES],
    ['THE COURSE', course],
    ['LIMITS', `At most ${CHECK_LIMITS.areaFindings} findings for an area; each of "where", "problem" and "suggestion" at most ${CHECK_LIMITS.findingChars} characters; "overall" at most ${CHECK_LIMITS.overallChars} characters.`],
    ['OUTPUT', ACADEMIC_OUTPUT],
  ])
  return { promptId: sha16(canonicalJson({ promptVersion, input })), promptVersion, text }
}

const AREA_FIELDS = ['area', 'score', 'findings']
const FINDING_FIELDS = ['where', 'problem', 'suggestion']

/** Reads the academic review's answer for `input` by rule: every area once, a whole score, findings that name a place of this course. */
export function checkAcademicAnswer(raw: string, input: AcademicInput): { ok: boolean; problems: string[]; result: AcademicResult | null } {
  const parsed = extractJson(raw)
  const problems: string[] = []
  if (!isRecord(parsed.value)) return { ok: false, problems: ['The answer is not a JSON object.'], result: null }
  const value = parsed.value
  for (const key of Object.keys(value)) if (key !== 'areas' && key !== 'overall') problems.push(`The answer has an unexpected field "${key.slice(0, 40)}".`)
  if (!Array.isArray(value.areas)) return { ok: false, problems: [...problems, 'The answer has no list "areas".'], result: null }
  const overall = typeof value.overall === 'string' ? value.overall.trim() : ''
  if (overall === '') problems.push('The answer has no "overall" sentences.')
  if (overall.length > CHECK_LIMITS.overallChars) problems.push(`"overall" is longer than ${CHECK_LIMITS.overallChars} characters.`)
  const places = new Set<string>(['course', ...input.outcomes.map(o => o.id), ...input.lessons.map(l => l.key), ...input.items.map(a => a.key)])
  const areas: AcademicAreaResult[] = []
  const seen = new Set<string>()
  value.areas.slice(0, ACADEMIC_AREAS.length + 5).forEach((item, i) => {
    const label = `Area ${i + 1}`
    if (!isRecord(item)) { problems.push(`${label}: must be an object.`); return }
    for (const key of AREA_FIELDS) if (!(key in item)) problems.push(`${label}: is missing its "${key}" field.`)
    for (const key of Object.keys(item)) if (!AREA_FIELDS.includes(key)) problems.push(`${label}: has an unexpected field "${key.slice(0, 40)}".`)
    const area = ACADEMIC_AREAS.find(a => a === item.area)
    if (!area) { problems.push(`${label}: its area must be one of ${ACADEMIC_AREAS.join(', ')}.`); return }
    if (seen.has(area)) { problems.push(`${label}: the area "${area}" is reported twice.`); return }
    seen.add(area)
    const score = typeof item.score === 'number' && Number.isInteger(item.score) && item.score >= 1 && item.score <= 5 ? item.score : null
    if (score === null) problems.push(`${label} (${area}): its score must be a whole number from 1 to 5.`)
    const list = Array.isArray(item.findings) ? item.findings : null
    if (list === null) { problems.push(`${label} (${area}): "findings" must be a list.`); return }
    if (list.length > CHECK_LIMITS.areaFindings) problems.push(`${label} (${area}): has ${list.length} findings; the most is ${CHECK_LIMITS.areaFindings}.`)
    if (score !== null && score <= 3 && list.length === 0) problems.push(`${label} (${area}): a score of ${score} needs a finding that says why.`)
    const findings: AcademicFinding[] = []
    list.slice(0, CHECK_LIMITS.areaFindings).forEach((f, n) => {
      const at = `${label} (${area}), finding ${n + 1}`
      if (!isRecord(f)) { problems.push(`${at}: must be an object.`); return }
      for (const key of Object.keys(f)) if (!FINDING_FIELDS.includes(key)) problems.push(`${at}: has an unexpected field "${key.slice(0, 40)}".`)
      const [where, problem, suggestion] = FINDING_FIELDS.map(key => (typeof f[key] === 'string' ? (f[key] as string).trim() : ''))
      if (where === '' || problem === '' || suggestion === '') { problems.push(`${at}: needs "where", "problem" and "suggestion".`); return }
      if (!places.has(where)) problems.push(`${at}: "where" names a place this course does not have ("${where.slice(0, 40)}").`)
      if (problem.length > CHECK_LIMITS.findingChars || suggestion.length > CHECK_LIMITS.findingChars) problems.push(`${at}: a sentence is longer than ${CHECK_LIMITS.findingChars} characters.`)
      findings.push({ where, problem, suggestion })
    })
    if (score !== null) areas.push({ area, score, findings })
  })
  for (const area of ACADEMIC_AREAS) if (!seen.has(area)) problems.push(`The area "${area}" is not reported.`)
  if (problems.length > 0) return { ok: false, problems: problems.slice(0, 40), result: null }
  // In the rubric's own order, whatever order the answer used.
  const ordered = ACADEMIC_AREAS.map(a => areas.find(x => x.area === a) as AcademicAreaResult)
  return { ok: true, problems: [], result: { areas: ordered, overall, lowest: Math.min(...ordered.map(a => a.score)) } }
}
