// The two quality checks of a planned course (release B4; ab-control D1148 to D1164).
//   The CLAIMS CHECK reads ONE lesson and the passages it was written from.
//   The ACADEMIC REVIEW reads the whole course once.
// This file builds each check's prompt and reads its answer back by rule. It asks no one, stores nothing and
// knows no model: lib/course-quality does that. Findings only — nothing here can change a lesson.
import { canonicalJson, sha16 } from './canonical'
import { CHECK_LIMITS } from './check-limits'
import { extractJson } from './parse'
import { ACADEMIC_AREAS, ACADEMIC_OUTPUT, ACADEMIC_RULES, type AcademicArea } from './packs/academic'
import { CLAIMS_OUTPUT, CLAIMS_RULES } from './packs/claims'
import type { KeptSource } from './types'

export { CHECK_LIMITS } from './check-limits'
/** 2.4.0 (FINDINGS NZZZZZZZS): a lesson whose cited sentences are mostly of the invented case can pass a checker that obeys; what it set aside is then to be looked at. */
export const CLAIMS_CHECK_VERSION = '2.4.0'
/** 1.4.0 (FINDINGS NZZZZZZZO): how the course runs (its hours, the rule for completing it) is not shown, and not reported as missing. */
export const ACADEMIC_REVIEW_VERSION = '1.4.0'

export const CLAIMS_VERDICTS = ['supported', 'not-supported', 'no-source', 'calculation-right', 'calculation-wrong'] as const
export type ClaimsVerdict = (typeof CLAIMS_VERDICTS)[number]

export interface ClaimsSection { id: string; title: string; text: string }
/** One lesson as the claims check reads it: its sections' plain text with the [sN] marks left in, and the sources it was written from. */
export interface ClaimsInput { lessonKey: string; title: string; sections: ClaimsSection[]; sources: KeptSource[] }
export interface CheckPrompt { promptId: string; promptVersion: string; text: string }
export interface CheckFailure { problems: string[] }

/** One sentence of a lesson as the check is given it: its number, its section, its words with their marks, and the sources those marks cite. */
export interface NumberedSentence { at: string; section: string; text: string; cites: string[] }
/** What the check says of one sentence. The words are the lesson's own, looked up by the number: the answer holds none. */
/** `said`: the word the check used, when the platform put the verdict right by rule. */
export interface ClaimsStatement extends NumberedSentence { verdict: ClaimsVerdict; sources: string[]; note: string; said?: ClaimsVerdict }
/** A cited sentence that was not judged against its source: the check says that it holds no fact, or judged its calculation only. */
export interface AsideSentence extends NumberedSentence { why: 'no-fact' | 'calculation' }
/** `missed`: the sentences that carry a mark and that the answer does not speak of; `aside`: those it names without judging them against a source; `unlisted`: how many sentences without a mark it does not speak of (all are for the person who reads the check). */
export interface ClaimsResult { statements: ClaimsStatement[]; counts: Record<ClaimsVerdict, number>; missed: NumberedSentence[]; aside: AsideSentence[]; unlisted: number }

export interface AcademicInput {
  courseTitle: string
  audience: string
  /** The level it is taught at, in words. */
  level: string
  /** What a learner needs first; an empty list says that nothing is needed. */
  prerequisites: string[]
  /** The running case of its worked examples: its name and what it is. */
  runningCase: string
  outcomes: { id: string; text: string }[]
  /** Each written lesson with its own text (its sections' plain text, as the claims check reads them). */
  lessons: { key: string; title: string; text: string }[]
  /** Each made assessment item with its questions, each as one text: the question with its options, its answer and its explanation. */
  items: { key: string; kind: string; title: string; outcomes: string[]; questions: string[] }[]
}
export interface AcademicFinding { where: string[]; problem: string; suggestion: string }
/** `more`: findings over the limit that were left out. */
export interface AcademicAreaResult { area: AcademicArea; score: number; findings: AcademicFinding[]; more: number }
export interface AcademicResult { areas: AcademicAreaResult[]; overall: string; lowest: number }

const MARK = /\[(s[0-9]+)\]/g
const SOURCE_ID = /^s[1-9][0-9]?$/
/** Where a sentence may end: a stop, what closes it (quotes, brackets, marks), white space, and something that can start a sentence. */
const SENTENCE_END = /[.!?]["'\u2019\u201d)]*(?:[ \t\u00a0]*\[s[0-9]+\])*[ \t\u00a0]+(?=["'\u2018\u201c(]*[A-Z0-9\u00a3$\u20ac])/g
/** Words whose full stop is not the end of a sentence ("e.g." and "U.S." are found by their shape). A word in this list joins two sentences at worst; a short form MISSING from it cuts one. */
const SHORT_FORMS = new Set(['etc', 'no', 'nos', 'approx', 'vs', 'cf', 'dr', 'cr', 'mr', 'mrs', 'ms', 'prof', 'inc', 'ltd', 'co', 'corp', 'p', 'pp', 'para', 'paras', 'art', 'arts', 'sec', 'secs', 'reg', 'regs', 'sch', 'schs', 'app', 'ex', 'fig', 'figs', 'ch', 'vol', 'ed', 'st', 'est', 'dept', 'max', 'min', 'incl', 'excl', 'ref', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec'])
const LESSON_KEY = /^l[1-9][0-9]?$/
const ITEM_KEY = /^a[1-9][0-9]?$/
const OUTCOME_ID = /^o[1-9][0-9]?$/
const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const filled = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const assemble = (parts: [string, string][]): string => parts.map(([heading, body]) => `${heading}\n${body}`).join('\n\n')
const unique = (values: readonly string[]): boolean => new Set(values).size === values.length

/** True when the full stop after `before` (the text since the last sentence end) belongs to a short form, to an initial ("U.S.") or to a step's own number ("2. Cash", "Steps: 1. Take"). */
function stopOfAWord(before: string): boolean {
  if (/(?:^|[:;][ \t\u00a0]+)(?:[-*\u2022][ \t]+)?\(?[0-9]{1,2}$/.test(before)) return true
  const word = (/[^\s(["'\u2018\u201c]*$/.exec(before) as RegExpExecArray)[0]
  return /^(?:[A-Za-z]\.)*[A-Za-z]$/.test(word) || SHORT_FORMS.has(word.toLowerCase())
}

/** The lesson's sentences, numbered t1, t2, … through its sections in order. A sentence never runs across a line end. */
export function sentencesOf(sections: readonly ClaimsSection[]): NumberedSentence[] {
  const out: NumberedSentence[] = []
  for (const s of sections) {
    for (const line of s.text.split(/\r\n?|\n/).map(l => l.trim()).filter(l => l !== '')) {
      let from = 0
      const add = (to: number) => {
        const text = line.slice(from, to).trim()
        from = to
        out.push({ at: `t${out.length + 1}`, section: s.id, text, cites: marksOf([{ ...s, text }]) })
      }
      for (const m of Array.from(line.matchAll(SENTENCE_END))) {
        const at = m.index as number
        if (line[at] !== '.' || !stopOfAWord(line.slice(from, at))) add(at + m[0].length)
      }
      add(line.length)
    }
  }
  return out
}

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
    else if (sentencesOf(sections).length > CHECK_LIMITS.sentences) problems.push(`The lesson has more than ${CHECK_LIMITS.sentences} sentences.`)
  }
  const sources = Array.isArray(input.sources) ? input.sources : []
  if (sources.length > CHECK_LIMITS.sources) problems.push(`A lesson is checked against at most ${CHECK_LIMITS.sources} sources.`)
  if (sources.some(s => !isRecord(s) || !filled(s.id) || !SOURCE_ID.test(s.id) || !filled(s.title) || !DAY.test(String(s.readOn)) || !filled(s.passage) || s.passage.length > CHECK_LIMITS.passageChars)) {
    problems.push(`Every source needs an id of the form s1, s2, …, a title, the day it was read and a kept passage of at most ${CHECK_LIMITS.passageChars} characters.`)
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
  const sentences = sentencesOf(input.sections)
  const lesson = input.sections.map(s => `SECTION — ${s.title.trim()}\n${sentences.filter(t => t.section === s.id).map(t => `${t.at}: ${t.text}`).join('\n')}`).join('\n\n')
  const kept = sources.map(s => `[${s.id}] ${s.title.trim()} — ${filled(s.publisher) ? s.publisher.trim() : 'Publisher not recorded'}, read on ${s.readOn}\nPASSAGE:\n${s.passage.trim()}`).join('\n\n')
  const text = assemble([
    ['ROLE', CLAIMS_RULES],
    ['THE LESSON', `Lesson ${input.lessonKey}: ${input.title.trim()}\n\n${lesson}`],
    ['SOURCES', kept],
    ['LIMITS', `At most ${CHECK_LIMITS.statements} entries; a note at most ${CHECK_LIMITS.noteChars} characters. The sentences of this lesson: t1 to t${sentences.length}. Those that carry a source mark: ${sentences.filter(t => t.cites.length > 0).map(t => t.at).join(', ')}. The sources of this lesson: ${cited.join(', ')}.`],
    ['OUTPUT', CLAIMS_OUTPUT],
  ])
  return { promptId: sha16(canonicalJson({ promptVersion, lessonKey: input.lessonKey, title: input.title, sections: input.sections, sources })), promptVersion, text }
}

export function isCheckPrompt(value: CheckPrompt | CheckFailure): value is CheckPrompt {
  return 'text' in value
}

const NEEDS_SOURCE: readonly ClaimsVerdict[] = ['supported', 'not-supported']
const NEEDS_NOTE: readonly ClaimsVerdict[] = ['not-supported', 'calculation-wrong']

/** A sentence's number as a model may write it: "t3", "T3", " t3 ", 3. */
const numberOf = (value: unknown): string => {
  const at = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().toLowerCase() : ''
  return /^[0-9]+$/.test(at) ? `t${at}` : at
}
/** A fixed word as a model may write it: "Supported", " not_supported ". */
const wordOf = (value: unknown): string => (typeof value === 'string' ? value.trim().toLowerCase().replace(/[ _]+/g, '-') : '')
/** The letter each kind of name begins with, for a name written out: "lesson 3" is l3. */
const LETTER: Readonly<Record<string, string>> = { lesson: 'l', item: 'a', assessment: 'a', outcome: 'o', source: 's', sentence: 't' }
/** Names as a model may write them: a list, or text; "l3 and l4", "lesson 3; item a2", "[s1], [s2]", "l3/l4.", "t2 to t5"; null when it is neither. */
const namesOf = (value: unknown): string[] | null => {
  const parts = typeof value === 'string' ? [value] : Array.isArray(value) && value.every(v => typeof v === 'string') ? (value as string[]) : null
  return parts && parts.flatMap(p => p.toLowerCase()
    .replace(/\b(lesson|item|assessment|outcome|source|sentence)s? ([0-9]+)\b/g, (_, kind: string, n: string) => `${LETTER[kind]}${n}`)
    .replace(/\b([a-z])([0-9]+) ?(?:-|–|to) ?\1?([0-9]+)\b/g, (all: string, letter: string, a: string, b: string) => { const n = Number(b) - Number(a); return n >= 0 && n < 100 ? Array.from({ length: n + 1 }, (_, i) => `${letter}${Number(a) + i}`).join(' ') : all })
    .replace(/\b(?:and|the|whole|lessons?|items?|assessments?|outcomes?|sources?|sentences?)\b/g, ' ').split(/[\s,;:/&[\]()]+/)).map(w => w.replace(/\.+$/, '')).filter(Boolean)
}
const clipped = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text)
/** A model's own words, at most `max` characters (a longer text ends in "…", so the cut is seen), without what the database cannot keep: a zero character, or half of a character of two parts. */
const words = (value: unknown, max: number): string => (typeof value === 'string' ? clipped(value.replace(/\u0000/g, '').trim(), max).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '').trim() : '')

/**
 * Reads the claims check's answer for `input` by rule. `ok` only when nothing is wrong with the ANSWER (its shape,
 * its numbers, its sources); what it says of the LESSON is in `result`, in the lesson's own order and words.
 * An answer is paid for, so these small faults of form are put right and do not refuse it: a note over its limit is cut, a
 * field nobody asked for is left out, a capital letter or one name in the place of a list is read, a source named where
 * none belongs is dropped, an entry said twice with the same verdict counts once, a reason that is missing is said to be
 * missing. A fault of SENSE is refused: a sentence or a source that is not there, no verdict, two verdicts for one thing —
 * and an answer that leaves out the sentences it was asked about, or judges too few of them (fewer than half when it leaves any out, fewer than a quarter when it names all the others as no fact; of three or fewer it may then judge none): it would make an unread lesson "checked".
 * "no-source" on a sentence that carries a mark is the case the rules call "not-supported" (the citation leads
 * nowhere): it is read as that, never as the milder word, and `said` keeps the check's own.
 * `input` must be exactly what the prompt was made of (its promptId): the numbers mean nothing for another text.
 */
export function checkClaimsAnswer(raw: string, input: ClaimsInput): { ok: boolean; problems: string[]; result: ClaimsResult | null } {
  const parsed = extractJson(raw)
  const problems: string[] = []
  if (!isRecord(parsed.value)) return { ok: false, problems: ['The answer is not a JSON object.'], result: null }
  if (!Array.isArray(parsed.value.statements)) return { ok: false, problems: ['The answer has no list "statements".'], result: null }
  const list = parsed.value.statements
  if (list.length === 0) problems.push('The list of statements is empty: a lesson states facts.')
  if (list.length > CHECK_LIMITS.statements) problems.push(`The answer lists ${list.length} sentences; the most is ${CHECK_LIMITS.statements}.`)
  const sentences = sentencesOf(input.sections)
  const place = new Map(sentences.map((t, n) => [t.at, n] as const))
  const cited = new Set(marksOf(input.sections))
  const statements: ClaimsStatement[] = []
  const seen = new Map<string, ClaimsVerdict>()
  list.slice(0, CHECK_LIMITS.statements).forEach((item, i) => {
    const label = `Entry ${i + 1}`
    if (!isRecord(item)) { problems.push(`${label}: must be an object.`); return }
    const at = numberOf(item.at)
    const sentence = place.has(at) ? sentences[place.get(at) as number] : null
    const verdict = CLAIMS_VERDICTS.find(v => v === wordOf(item.verdict))
    const listed = item.sources === undefined || item.sources === null ? [] : namesOf(item.sources)
    const named = listed && Array.from(new Set(listed))
    let note = words(item.note, CHECK_LIMITS.noteChars)
    const wrong: string[] = []
    if (sentence === null) wrong.push(`names a sentence the lesson does not have ("${String(item.at).slice(0, 20)}").`)
    if (!verdict) wrong.push(`its verdict must be one of ${CLAIMS_VERDICTS.join(', ')}.`)
    if (named === null) wrong.push('"sources" must be a list of source ids.')
    const sources = verdict && NEEDS_SOURCE.includes(verdict) ? named ?? [] : []
    for (const s of sources) if (!cited.has(s)) wrong.push(`names a source the lesson does not cite ("${s.slice(0, 20)}").`)
    if (verdict && named !== null && NEEDS_SOURCE.includes(verdict) && sources.length === 0) wrong.push(`a "${verdict}" sentence names the source it was judged against.`)
    // One reason left out does not undo an answer of 250 entries: the person who reads it sees that none was given.
    if (verdict && NEEDS_NOTE.includes(verdict) && note === '') note = 'The check gave no reason.'
    // A sentence is judged once for its fact and may be judged once more for its calculation.
    const key = `${at} ${verdict?.startsWith('calculation') ? 'calculation' : 'fact'}`
    if (wrong.length === 0 && verdict && seen.has(key)) {
      if (seen.get(key) !== verdict) problems.push(`${label}: gives that sentence a second verdict.`)
      return
    }
    if (wrong.length > 0 || !sentence || !verdict) { problems.push(...wrong.map(w => `${label}: ${w}`)); return }
    seen.set(key, verdict)
    if (verdict === 'no-source' && sentence.cites.length > 0) {
      statements.push({ ...sentence, verdict: 'not-supported', sources: sentence.cites, note: note || 'The sentence cites a source, and the check found no passage that states it.', said: verdict })
      return
    }
    // The rules ask for a note when another source than the cited one bears the sentence out; without one the platform says it.
    if (verdict === 'supported' && note === '' && !sources.some(s => sentence.cites.includes(s))) note = sentence.cites.length ? 'The citation points elsewhere: the source named here states it.' : 'The sentence cites nothing; the source named here states it.'
    statements.push({ ...sentence, verdict, sources, note })
  })
  // Only an answer that is right in itself is asked what it left out: a refused one is made again whole.
  const facts = new Set(statements.filter(s => !s.verdict.startsWith('calculation')).map(s => s.at)), spoken = new Set(statements.map(s => s.at))
  const notFacts: unknown = parsed.value.not_facts
  const noFact = new Set((Array.isArray(notFacts) ? notFacts : [notFacts]).flatMap(v => (isRecord(v) ? [v.at] : [v])).flatMap(v => namesOf(typeof v === 'number' ? String(v) : v) ?? []).map(numberOf))
  const marked = sentences.filter(t => t.cites.length > 0), judged = marked.filter(t => spoken.has(t.at)), left = marked.filter(t => !spoken.has(t.at) && !noFact.has(t.at))
  const aside: AsideSentence[] = marked.filter(t => !facts.has(t.at) && (spoken.has(t.at) || noFact.has(t.at))).map(t => ({ ...t, why: spoken.has(t.at) ? 'calculation' : 'no-fact' }))
  // Every marked sentence accounted for: a lesson told through its invented case may hold few facts. The person who signs sees what was set aside.
  if (problems.length === 0 && left.length === 0 && marked.length > 3 && judged.length * 4 < marked.length) problems.push(`The answer judges ${judged.length} of the ${marked.length} sentences that carry a source mark and names the others as holding no fact: at least a quarter must be judged. Look at each again, and judge every one that states a fact.`)
  if (problems.length === 0 && left.length > 0 && (left.length > Math.max(CHECK_LIMITS.leftOut, Math.floor(marked.length / 5)) || judged.length * 2 < marked.length)) {
    const open = marked.filter(t => !spoken.has(t.at)).map(t => t.at)
    problems.push(`The answer judges ${judged.length} of the ${marked.length} sentences that carry a source mark. Judge each of the others too, or name it in "not_facts" when it truly holds no fact: at least half must be judged.`)
    // Each line stands inside what a kept problem may hold, so that the next prompt names every one of them.
    for (let n = 0; n < open.length && n < 400; n += 40) problems.push(`Not judged: ${open.slice(n, n + 40).join(', ')}.`)
  }
  if (problems.length > 0) return { ok: false, problems: problems.slice(0, 40), result: null }
  statements.sort((a, b) => (place.get(a.at) as number) - (place.get(b.at) as number))
  const counts = Object.fromEntries(CLAIMS_VERDICTS.map(v => [v, statements.filter(s => s.verdict === v).length])) as Record<ClaimsVerdict, number>
  return { ok: true, problems: [], result: { statements, counts, missed: left, aside, unlisted: sentences.filter(t => t.cites.length === 0 && !spoken.has(t.at)).length } }
}

function academicProblems(input: AcademicInput): string[] {
  const problems: string[] = []
  if (!isRecord(input)) return ['The course cannot be read.']
  if (!filled(input.courseTitle) || input.courseTitle.length > CHECK_LIMITS.titleChars) problems.push(`The course needs a title of at most ${CHECK_LIMITS.titleChars} characters.`)
  if (!filled(input.audience) || input.audience.length > CHECK_LIMITS.lineChars) problems.push(`The course needs a line of at most ${CHECK_LIMITS.lineChars} characters that says who it is for.`)
  if (!filled(input.level) || input.level.length > CHECK_LIMITS.titleChars) problems.push(`The course needs its level, in at most ${CHECK_LIMITS.titleChars} characters.`)
  if (!Array.isArray(input.prerequisites) || input.prerequisites.length > CHECK_LIMITS.outcomes || input.prerequisites.some(p => !filled(p) || p.length > CHECK_LIMITS.lineChars)) problems.push(`What a learner needs first is a list of at most ${CHECK_LIMITS.outcomes} lines of at most ${CHECK_LIMITS.lineChars} characters.`)
  if (!filled(input.runningCase) || input.runningCase.length > CHECK_LIMITS.lineChars) problems.push(`The running case needs a line of at most ${CHECK_LIMITS.lineChars} characters.`)
  const outcomes = Array.isArray(input.outcomes) ? input.outcomes : []
  const lessons = Array.isArray(input.lessons) ? input.lessons : []
  const items = Array.isArray(input.items) ? input.items : []
  if (outcomes.length < 1 || outcomes.length > CHECK_LIMITS.outcomes || outcomes.some(o => !isRecord(o) || !filled(o.id) || !OUTCOME_ID.test(o.id) || !filled(o.text) || o.text.length > CHECK_LIMITS.lineChars) || !unique(outcomes.map(o => o.id))) problems.push(`A course is reviewed with 1 to ${CHECK_LIMITS.outcomes} outcomes, each with its own id (o1, o2, …) and its text.`)
  if (lessons.length < 1 || lessons.length > CHECK_LIMITS.lessons || lessons.some(l => !isRecord(l) || !filled(l.key) || !LESSON_KEY.test(l.key) || !filled(l.title) || l.title.length > CHECK_LIMITS.titleChars || !filled(l.text) || l.text.length > CHECK_LIMITS.lessonChars) || !unique(lessons.map(l => l.key))) problems.push(`A course is reviewed with 1 to ${CHECK_LIMITS.lessons} written lessons, each with its own key (l1, l2, …), its title and its text of at most ${CHECK_LIMITS.lessonChars} characters.`)
  else if (lessons.reduce((n, l) => n + l.text.length, 0) > CHECK_LIMITS.courseChars) problems.push(`The lessons' text together is longer than ${CHECK_LIMITS.courseChars} characters.`)
  if (items.length > CHECK_LIMITS.items || items.some(a => !isRecord(a) || !filled(a.key) || !ITEM_KEY.test(a.key) || !filled(a.kind) || !filled(a.title) || a.title.length > CHECK_LIMITS.titleChars || !Array.isArray(a.outcomes) || a.outcomes.some(o => typeof o !== 'string') || !Array.isArray(a.questions) || a.questions.length > CHECK_LIMITS.itemQuestions || a.questions.some(q => !filled(q) || q.length > CHECK_LIMITS.questionChars)) || !unique(items.map(a => a.key))) problems.push(`A course is reviewed with at most ${CHECK_LIMITS.items} assessment items, each with its own key (a1, a2, …), its kind, its title, the outcomes it proves and at most ${CHECK_LIMITS.itemQuestions} questions of at most ${CHECK_LIMITS.questionChars} characters.`)
  else if (items.reduce((n, a) => n + a.questions.reduce((k, q) => k + q.length, 0), 0) > CHECK_LIMITS.itemsChars) problems.push(`The questions together are longer than ${CHECK_LIMITS.itemsChars} characters.`)
  else {
    const known = new Set(outcomes.map(o => (isRecord(o) ? o.id : '')))
    for (const a of items) for (const o of a.outcomes) if (!known.has(o)) problems.push(`Item ${a.key} proves an outcome this course does not have ("${o.slice(0, 20)}").`)
  }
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
    `Level: ${input.level.trim()}`,
    `Needed first: ${input.prerequisites.map(p => p.trim()).join('; ') || 'nothing'}`,
    `The running case: ${input.runningCase.trim()}`,
    `OUTCOMES\n${input.outcomes.map(o => `${o.id}: ${o.text.trim()}`).join('\n')}`,
    `LESSONS, IN ORDER (each with its own text)\n${input.lessons.map(l => `LESSON ${l.key} — ${l.title.trim()}\n${l.text.trim()}`).join('\n\n')}`,
    `ASSESSMENT ITEMS\n${input.items.length ? input.items.map(a => `ITEM ${a.key} (${a.kind}) — ${a.title.trim()} — proves ${a.outcomes.join(', ') || 'no outcome'}\n${a.questions.length ? a.questions.map((q, i) => `Q${i + 1}. ${q.trim()}`).join('\n') : 'Its questions are not made yet.'}`).join('\n\n') : 'None is made yet.'}`,
  ].join('\n\n')
  const text = assemble([
    ['ROLE', ACADEMIC_RULES],
    ['THE COURSE', course],
    ['LIMITS', `At most ${CHECK_LIMITS.areaFindings} findings for an area; "where" names one to ${CHECK_LIMITS.findingPlaces} places; each of "problem" and "suggestion" at most ${CHECK_LIMITS.findingChars} characters; "overall" at most ${CHECK_LIMITS.overallChars} characters. The places of this course: ${['course', ...input.outcomes.map(o => o.id), ...input.lessons.map(l => l.key), ...input.items.map(a => a.key)].join(', ')}.`],
    ['OUTPUT', ACADEMIC_OUTPUT],
  ])
  return { promptId: sha16(canonicalJson({ promptVersion, input })), promptVersion, text }
}

/** A score as a model may write it: 4, "4", "4/5"; null when it is no whole number from 1 to 5. */
const scoreOf = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(/^\s*([1-5])(?:\s*(?:\/|of)\s*5)?\s*$/.exec(value)?.[1] ?? NaN) : NaN
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null
}

/**
 * Reads the academic review's answer for `input` by rule: every area once, a whole score, findings that name a place of
 * this course. It is the dearest answer the platform asks for, so small faults of FORM do not refuse it (as the claims check): a field
 * nobody asked for, a capital letter, a long sentence, a sixth finding, a place named twice or beside one that is not there,
 * a missing suggestion, a remark beside a 5. What was cut or left out is marked, so the person who signs sees it.
 */
export function checkAcademicAnswer(raw: string, input: AcademicInput): { ok: boolean; problems: string[]; result: AcademicResult | null } {
  const parsed = extractJson(raw)
  const problems: string[] = []
  if (!isRecord(parsed.value)) return { ok: false, problems: ['The answer is not a JSON object.'], result: null }
  const value = parsed.value
  if (!Array.isArray(value.areas)) return { ok: false, problems: ['The answer has no list "areas".'], result: null }
  const overall = words(value.overall, CHECK_LIMITS.overallChars)
  if (overall === '') problems.push('The answer has no "overall" sentences.')
  const places = new Set<string>(['course', ...input.outcomes.map(o => o.id), ...input.lessons.map(l => l.key), ...input.items.map(a => a.key)])
  const areas: AcademicAreaResult[] = []
  const seen = new Set<string>()
  value.areas.slice(0, ACADEMIC_AREAS.length + 5).forEach((item, i) => {
    const label = `Area ${i + 1}`
    if (!isRecord(item)) { problems.push(`${label}: must be an object.`); return }
    const area = ACADEMIC_AREAS.find(a => a === wordOf(item.area))
    if (!area) { problems.push(`${label}: its area must be one of ${ACADEMIC_AREAS.join(', ')}.`); return }
    if (seen.has(area)) { problems.push(`${label}: the area "${area}" is reported twice.`); return }
    seen.add(area)
    const score = scoreOf(item.score)
    if (score === null) problems.push(`${label} (${area}): its score must be a whole number from 1 to 5.`)
    const list = Array.isArray(item.findings) ? item.findings : item.findings === undefined || item.findings === null ? [] : null
    if (list === null) { problems.push(`${label} (${area}): "findings" must be a list.`); return }
    if (score !== null && score <= 4 && list.length === 0) problems.push(`${label} (${area}): a score of ${score} needs a finding that says why.`)
    if (area === 'assessment' && score === 5 && (input.items.length === 0 || input.items.some(a => a.questions.length === 0))) problems.push(`${label} (${area}): a course whose assessment items or questions are not all made cannot score 5 here.`)
    const findings: AcademicFinding[] = []
    list.slice(0, CHECK_LIMITS.areaFindings).forEach((f, n) => {
      const at = `${label} (${area}), finding ${n + 1}`
      if (!isRecord(f)) { problems.push(`${at}: must be an object.`); return }
      const [problem, suggestion] = ['problem', 'suggestion'].map(key => words(f[key], CHECK_LIMITS.findingChars))
      const named = Array.from(new Set(namesOf(f.where) ?? [])), known = named.filter(w => places.has(w))
      // A place that is not of this course is left out while the finding still names one that is.
      const where = (known.length > 0 ? known : named).slice(0, CHECK_LIMITS.findingPlaces)
      if (where.length === 0) { problems.push(`${at}: "where" must name one to ${CHECK_LIMITS.findingPlaces} places.`); return }
      if (problem === '') { problems.push(`${at}: needs a "problem".`); return }
      for (const w of where) if (!places.has(w)) problems.push(`${at}: "where" names a place this course does not have ("${w.slice(0, 40)}").`)
      findings.push({ where, problem, suggestion: suggestion || 'The review gave no suggestion.' })
    })
    if (score !== null) areas.push({ area, score, findings, more: Math.max(0, list.length - CHECK_LIMITS.areaFindings) })
  })
  for (const area of ACADEMIC_AREAS) if (!seen.has(area)) problems.push(`The area "${area}" is not reported.`)
  if (problems.length > 0) return { ok: false, problems: problems.slice(0, 40), result: null }
  // In the rubric's own order, whatever order the answer used.
  const ordered = ACADEMIC_AREAS.map(a => areas.find(x => x.area === a) as AcademicAreaResult)
  return { ok: true, problems: [], result: { areas: ordered, overall, lowest: Math.min(...ordered.map(a => a.score)) } }
}
