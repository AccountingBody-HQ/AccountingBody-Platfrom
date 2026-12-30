// The one quality gate. It reads an answer (pasted text or an object), checks
// its shape and the house rules, and returns a scorecard. It never changes a
// word of the answer, never checks facts (owner decision D335) and never
// throws.
import { assessmentContextOf, checkAssessment } from './assessment-gate'
import { DESIGN_LIMITS } from './blueprints/course-design'
import { LESSON_TEACHING_FLOOR } from './blueprints/course-lesson'
import { isUpright } from './blueprints/lesson-script'
import { blueprintFor, sectionsFor } from './blueprints/index'
import { EXPLAINER_TITLE_MAX } from './blueprints/question-explainer'
import { blocksToText, countWords, describePath, isRecord, validateBlocks } from './blocks'
import { NOTE_TOPICS_MAX, isIsoDate } from './brief'
import { SUMMARY_COUNT_PATTERN } from './packs/assessment'
import { findBodyNames } from './packs/body-names'
import { checkDesign, designKey, namesCase } from './design-gate'
import { checkLesson } from './lesson-gate'
import { checkEpisode } from './episode-gate'
import { checkFilm } from './film-gate'
import { checkScript } from './script-gate'
import { FORBIDDEN_PHRASE_LIST, saysMadeWithAi } from './packs/house-style'
import { extractJson } from './parse'
import { checkAnswerBalance, checkDuplicateStems, checkExplanation, checkOptionList, checkQuestionTexts, normaliseTitle } from './question-checks'
import {
  CHECK_ORDER,
  DIFFICULTIES,
  type Block,
  type CheckId,
  type CompiledPrompt,
  type EngineOutput,
  type Finding,
  type Scorecard,
  type Severity,
} from './types'
import { checkNews } from './news-gate'
import { ENGINE_NAME } from './version'
import { FAR_OVER, FAR_UNDER } from './word-limits'

export const NOT_CHECKED_FACTS = 'Facts and figures are not checked; please review them.'
/** A film's screen and the texts beside it are held to the chosen texts; the narrator's numbers, dates and names are pointed out when the texts do not give them (VF2, VF3). */
export const NOT_CHECKED_FILM = 'The figures, units and dates on the screen, in the title and in the other texts beside the film are compared with the chosen texts; the numbers and dates the narrator speaks only roughly. What a figure is said to mean, and everything else the narrator says, is not checked: read every scene against its source before you order the film.'
export const NOT_CHECKED_ANSWERS = 'Whether each correct answer is right is not checked; please review it.'
/** Shown (as a warning) when a question set's summary states how many questions it has (D381). */
export const SUMMARY_COUNT_WARNING = 'The summary says how many questions the set has; leave the number out (the site shows a few questions at a time).'
/** B3b: what the gate does not check of a course's assessment item. */
export const NOT_CHECKED_TAUGHT = 'Whether each question asks only what its lesson taught is not checked; please review it.'
export const NOT_CHECKED_MODEL_ANSWERS = 'Whether each model answer is right, and whether its marking points fit it, is not checked; please review them.'
export const NOT_CHECKED_EXPLANATION_PARTS = 'The five parts of each explanation (why the correct answer is right, why each other option is wrong, the underlying idea, the standard reference and the takeaway) are not checked one by one; please review them.'

/** TP-1: warnings for the note's topics (shown in the Studio; the note can still be published). */
export const TOPICS_MISSING = 'The answer chose no topics; add them in the note editor after publishing.'
export const TOPICS_ODD = `The topics should be 1 to ${NOTE_TOPICS_MAX} addresses from the TOPICS list, each once; only listed ones are saved.`

/** TP-1: the topics a note is saved with: the answer's listed addresses, each once, at most NOTE_TOPICS_MAX. */
export function topicsOfOutput(output: { topics?: unknown }, brief: { topicChoices?: readonly { slug: string }[] }): string[] {
  const listed = new Set((brief.topicChoices ?? []).map(t => t.slug))
  if (!Array.isArray(output.topics)) return []
  const out: string[] = []
  for (const t of output.topics) if (typeof t === 'string' && listed.has(t) && !out.includes(t)) out.push(t)
  return out.slice(0, NOTE_TOPICS_MAX)
}

const ENVELOPE_FIELDS = ['engine', 'promptId', 'promptVersion', 'blueprint', 'contentType', 'title', 'summary', 'keyTerms', 'validAsAt', 'sourceSectionsCovered']
const PAYLOADS = ['document', 'questionSet', 'explainer', 'script', 'courseDesign', 'lesson', 'assessment', 'news', 'episode', 'film'] as const
const QUESTION_FIELDS = [
  'id', 'type', 'questionText', 'options', 'correctIndex', 'explanation', 'writingModelAnswer',
  'writingExplanation', 'caseId', 'primaryTopic', 'difficulty', 'timeTargetMinutes', 'points', 'sourceSection',
]
/** Findings that mean the answer does not have the contract's shape. */
const SHAPE_CHECKS: CheckId[] = ['parse.json', 'envelope.fields', 'structure.sections', 'blocks.shape', 'q.shape', 'q.options', 'q.answer', 'script.scenes', 'design.shape', 'lesson.shape', 'news.shape']
const INTERNAL_PATH = /(^|[\s("'[])(\/(?:study|articles|practice-questions|free-courses)(?:\/[^\s)"'\],;<>]*)?)/g
const WEB_LINK = /https?:\/\/[^\s)"'<>]+/i
const COVERAGE_MIN_WORDS = 40

interface TextItem { path: string; text: string }

class Report {
  findings: Finding[] = []
  add(check: CheckId, severity: Severity, message: string, path?: string): void {
    this.findings.push(path === undefined ? { check, severity, message } : { check, severity, message, path })
  }
  error(check: CheckId, message: string, path?: string): void { this.add(check, 'error', message, path) }
  warn(check: CheckId, message: string, path?: string): void { this.add(check, 'warning', message, path) }
}

function where(path: string): string {
  return describePath(path)
}

function normaliseForPhrases(text: string): string {
  return text.replace(/[‘’]/g, "'").toLowerCase().replace(/\s+/g, ' ')
}

function naturalCompare(a: string, b: string): number {
  const split = (s: string) => s.match(/\d+|\D+/g) ?? []
  const x = split(a)
  const y = split(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue
    const nx = /^\d/.test(x[i]) && /^\d/.test(y[i])
    if (nx) return Number(x[i]) - Number(y[i])
    return x[i] < y[i] ? -1 : 1
  }
  return x.length - y.length
}

function sortFindings(findings: Finding[]): Finding[] {
  const order = (c: CheckId) => (CHECK_ORDER as readonly string[]).indexOf(c)
  return findings
    .map((f, i) => ({ f, i }))
    .sort((p, q) => order(p.f.check) - order(q.f.check) || naturalCompare(p.f.path ?? '', q.f.path ?? '') || p.i - q.i)
    .map(p => p.f)
}

function emptyScorecard(findings: Finding[], notChecked: string[]): Scorecard {
  return { ...score(findings), findings: sortFindings(findings), output: null, stats: { words: 0, sections: 0, questions: 0, blocks: 0 }, notChecked }
}

function score(findings: Finding[]): { ok: boolean; score: number } {
  const errors = findings.filter(f => f.severity === 'error').length
  const warnings = findings.filter(f => f.severity === 'warning').length
  return { ok: errors === 0, score: Math.max(0, Math.floor(100 - 20 * errors - 5 * warnings)) }
}

function checkEnvelope(r: Report, value: Record<string, unknown>, compiled: CompiledPrompt, payload: (typeof PAYLOADS)[number]): void {
  if (value.engine !== ENGINE_NAME) r.error('envelope.engine', `The answer does not say it was made by ${ENGINE_NAME}.`, 'engine')
  if (value.promptId !== compiled.promptId || value.promptVersion !== compiled.promptVersion) {
    r.error('envelope.prompt', 'This answer was made from a different prompt.', 'promptId')
  }
  if (value.blueprint !== compiled.blueprintId || value.contentType !== compiled.brief.contentType) {
    r.error('envelope.blueprint', `This answer is for a different content type; it should be ${compiled.brief.contentType} (blueprint ${compiled.blueprintId}).`, 'blueprint')
  }
  for (const key of ENVELOPE_FIELDS) {
    if (!(key in value)) r.error('envelope.fields', `The answer is missing its "${key}" field.`, key)
  }
  // TP-1: "topics" is asked for only when the brief gives the topic list (a note). Never a reason to refuse:
  // a missing or odd list is a warning, and only listed addresses are saved (topicsOfOutput).
  const topicChoices = compiled.brief.topicChoices
  if (topicChoices) {
    if (!('topics' in value)) {
      r.warn('envelope.fields', TOPICS_MISSING, 'topics')
    } else {
      const picked = value.topics
      const listed = new Set(topicChoices.map(t => t.slug))
      if (!Array.isArray(picked) || !picked.every(t => typeof t === 'string')) r.warn('envelope.fields', TOPICS_ODD, 'topics')
      else if (picked.length < 1 || picked.length > NOTE_TOPICS_MAX || picked.some(t => !listed.has(t)) || new Set(picked).size !== picked.length) {
        r.warn('envelope.fields', TOPICS_ODD, 'topics')
      }
    }
  }
  for (const key of Object.keys(value)) {
    if (key === 'topics' && topicChoices) continue
    if (ENVELOPE_FIELDS.indexOf(key) < 0 && (PAYLOADS as readonly string[]).indexOf(key) < 0) {
      r.error('envelope.fields', `The answer has an unexpected field "${key.slice(0, 40)}".`, key.slice(0, 40))
    }
  }
  if ('title' in value && (typeof value.title !== 'string' || value.title.trim() === '' || value.title.length > 200)) {
    r.error('envelope.fields', 'The title must be text of 1 to 200 characters.', 'title')
  }
  if ('summary' in value) {
    if (typeof value.summary !== 'string') r.error('envelope.fields', 'The summary must be text.', 'summary')
    else if (value.summary.trim().length < 120 || value.summary.trim().length > 200) {
      r.warn('envelope.fields', `The summary is ${value.summary.trim().length} characters; it should be 120 to 200.`, 'summary')
    }
    if ((payload === 'questionSet' || payload === 'assessment') && typeof value.summary === 'string' && SUMMARY_COUNT_PATTERN.test(value.summary)) {
      r.warn('envelope.fields', SUMMARY_COUNT_WARNING, 'summary')
    }
  }
  if ('keyTerms' in value) {
    const terms = value.keyTerms
    if (!Array.isArray(terms) || !terms.every(t => typeof t === 'string' && t.trim() !== '')) {
      r.error('envelope.fields', 'keyTerms must be a list of texts.', 'keyTerms')
    } else if (terms.length < 3 || terms.length > 12) {
      r.warn('envelope.fields', `There are ${terms.length} key terms; there should be 3 to 12.`, 'keyTerms')
    }
  }
  if ('validAsAt' in value && value.validAsAt !== null && typeof value.validAsAt !== 'string') {
    r.error('envelope.fields', 'validAsAt must be a date text or null.', 'validAsAt')
  }
  if ('sourceSectionsCovered' in value) {
    const covered = value.sourceSectionsCovered
    if (!Array.isArray(covered) || !covered.every(c => typeof c === 'string')) {
      r.error('envelope.fields', 'sourceSectionsCovered must be a list of section ids.', 'sourceSectionsCovered')
    }
  }
  for (const key of PAYLOADS) {
    if (key === payload) {
      if (!isRecord(value[key])) r.error('envelope.fields', `The answer needs its "${key}" object.`, key)
    } else if (key in value) {
      r.error('envelope.fields', `The answer has a "${key}" part, but this content type uses "${payload}".`, key)
    }
  }
}

interface DocumentResult { texts: TextItem[]; words: number; sections: number; blocks: number }

/** `root` names the part in the findings' paths: "document", or "lesson" for a course lesson's sections. */
function checkDocument(r: Report, doc: Record<string, unknown>, compiled: CompiledPrompt, root: 'document' | 'lesson' | 'news' = 'document'): DocumentResult {
  const result: DocumentResult = { texts: [], words: 0, sections: 0, blocks: 0 }
  const choice = blueprintFor(compiled.brief.contentType)
  const expected = sectionsFor(choice)
  const related = compiled.brief.relatedNotes ?? []
  const what = root === 'lesson' ? 'The lesson' : root === 'news' ? 'The item' : 'The document'
  for (const key of Object.keys(doc)) {
    if (key !== 'sections') r.error('structure.sections', `${what} has an unexpected field "${key.slice(0, 40)}".`, root)
  }
  const sections = doc.sections
  if (!Array.isArray(sections)) {
    r.error('structure.sections', `${what} needs a list of sections.`, `${root}.sections`)
    return result
  }
  result.sections = sections.length
  const seen: string[] = []
  const order: number[] = []
  sections.forEach((raw, i) => {
    const path = `${root}.sections[${i}]`
    if (!isRecord(raw)) {
      r.error('structure.sections', `${where(path)}: must be an object with an id and blocks.`, path)
      return
    }
    for (const key of Object.keys(raw)) {
      if (key !== 'id' && key !== 'blocks') r.error('structure.sections', `${where(path)}: has an unexpected field "${key.slice(0, 40)}".`, path)
    }
    const id = typeof raw.id === 'string' ? raw.id : ''
    const index = expected.findIndex(s => s.id === id)
    if (index < 0) r.error('structure.sections', `${where(path)}: "${id.slice(0, 60)}" is not a section of this content type.`, path)
    else if (seen.indexOf(id) >= 0) r.error('structure.sections', `${where(path)}: the section "${id}" appears twice.`, path)
    else { seen.push(id); order.push(index) }

    const { blocks, findings } = validateBlocks(raw.blocks, `${path}.blocks`)
    r.findings.push(...findings)
    result.blocks += blocks.length
    const text = blocksToText(blocks)
    const words = countWords(text)
    result.words += words
    blocks.forEach((block, j) => result.texts.push({ path: `${path}.blocks[${j}]`, text: blocksToText([block]) }))
    if (index < 0) return
    const spec = expected[index]
    const types = blocks.map(b => b.type)
    for (const type of spec.requiredBlockTypes) {
      if (types.indexOf(type) < 0) r.error('blocks.required', `Section "${spec.id}" needs at least one ${type} block.`, path)
    }
    // A lesson's teaching under its floor is refused by the lesson's own check: one finding, not two.
    const refusedBelow = root === 'lesson' && spec.id === 'teaching' && words < LESSON_TEACHING_FLOOR
    if (!refusedBelow && (words < spec.minWords || words > spec.maxWords)) {
      r.warn('words.section', `Section "${spec.id}" has ${words} words; it should have ${spec.minWords} to ${spec.maxWords}.`, path)
    }
    if (spec.id === 'related-notes') {
      for (const note of related) {
        if (text.indexOf(note.path) < 0) r.error('structure.sections', `The related notes section does not list ${note.path}.`, path)
      }
    }
  })
  for (const spec of expected) {
    const required = spec.id === 'related-notes' ? related.length > 0 : !spec.optional
    if (required && seen.indexOf(spec.id) < 0) r.error('structure.sections', `The required section "${spec.id}" is missing.`, `${root}.sections`)
  }
  for (let i = 1; i < order.length; i++) {
    if (order[i] < order[i - 1]) {
      r.error('structure.sections', 'The sections are not in the required order.', `${root}.sections`)
      break
    }
  }
  checkTotalWords(r, result.words, choice.blueprint.totalWords, root)
  return result
}

function checkTotalWords(r: Report, words: number, range: { min: number; max: number }, path: string): void {
  const what = path === 'lesson' ? 'The lesson' : 'The content'
  if (words < FAR_UNDER * range.min || words > FAR_OVER * range.max) {
    r.error('words.total', `${what} has ${words} words, far outside the ${range.min} to ${range.max} words asked for.`, path)
  } else if (words < range.min || words > range.max) {
    r.warn('words.total', `${what} has ${words} words; it should have ${range.min} to ${range.max}.`, path)
  }
}

interface QuestionResult { texts: TextItem[]; words: number; questions: number; sourceSections: string[] }

function checkQuestions(r: Report, set: Record<string, unknown>, compiled: CompiledPrompt): QuestionResult {
  const result: QuestionResult = { texts: [], words: 0, questions: 0, sourceSections: [] }
  for (const key of Object.keys(set)) {
    if (key !== 'questions') r.error('q.shape', `The question set has an unexpected field "${key.slice(0, 40)}".`, 'questionSet')
  }
  const questions = set.questions
  if (!Array.isArray(questions)) {
    r.error('q.shape', 'The question set needs a list of questions.', 'questionSet.questions')
    return result
  }
  result.questions = questions.length
  const expectedCount = compiled.expected.questionCount ?? 0
  if (questions.length !== expectedCount) {
    r.error('q.count', `There are ${questions.length} questions; the prompt asked for ${expectedCount}.`, 'questionSet.questions')
  }
  const sourceIds = compiled.source ? compiled.source.sections.map(s => s.id) : []
  const positions: (number | null)[] = []
  const stems: { index: number; text: string }[] = []

  questions.forEach((raw, i) => {
    const path = `questionSet.questions[${i}]`
    const label = `Question ${i + 1}`
    if (!isRecord(raw)) {
      r.error('q.shape', `${label}: must be a question object.`, path)
      positions.push(null)
      return
    }
    for (const key of QUESTION_FIELDS) {
      if (!(key in raw)) r.error('q.shape', `${label}: is missing its "${key}" field.`, path)
    }
    for (const key of Object.keys(raw)) {
      if (QUESTION_FIELDS.indexOf(key) < 0) r.error('q.shape', `${label}: has an unexpected field "${key.slice(0, 40)}".`, path)
    }
    if ('id' in raw && raw.id !== `q${i + 1}`) r.error('q.shape', `${label}: its id should be "q${i + 1}".`, `${path}.id`)
    if ('type' in raw && raw.type !== 'multiple-choice') r.error('q.shape', `${label}: its type must be "multiple-choice".`, `${path}.type`)
    for (const key of ['writingModelAnswer', 'writingExplanation', 'caseId']) {
      if (key in raw && raw[key] !== null) r.error('q.shape', `${label}: ${key} must be null.`, `${path}.${key}`)
    }
    if ('questionText' in raw && (typeof raw.questionText !== 'string' || raw.questionText.trim() === '')) {
      r.error('q.shape', `${label}: the question text must be non-empty text.`, `${path}.questionText`)
    }
    if ('explanation' in raw && typeof raw.explanation !== 'string') r.error('q.shape', `${label}: the explanation must be text.`, `${path}.explanation`)
    if ('primaryTopic' in raw && (typeof raw.primaryTopic !== 'string' || raw.primaryTopic.trim() === '')) {
      r.error('q.shape', `${label}: primaryTopic must be non-empty text.`, `${path}.primaryTopic`)
    }
    if ('difficulty' in raw && !(typeof raw.difficulty === 'string' && (DIFFICULTIES as readonly string[]).indexOf(raw.difficulty) >= 0)) {
      r.error('q.shape', `${label}: difficulty must be beginner, intermediate or advanced.`, `${path}.difficulty`)
    }
    for (const key of ['timeTargetMinutes', 'points']) {
      if (key in raw && !(typeof raw[key] === 'number' && isFinite(raw[key] as number) && (raw[key] as number) > 0)) {
        r.error('q.shape', `${label}: ${key} must be a number above zero.`, `${path}.${key}`)
      }
    }
    if ('sourceSection' in raw && typeof raw.sourceSection !== 'string') r.error('q.shape', `${label}: sourceSection must be a section id.`, `${path}.sourceSection`)

    // Options
    checkOptionList(r, label, path, raw.options, result)

    // Answer
    const answer = raw.correctIndex
    const validAnswer = typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 && answer <= 3
    if (!validAnswer) r.error('q.answer', `${label}: correctIndex must be a whole number from 0 to 3.`, `${path}.correctIndex`)
    positions.push(validAnswer ? (answer as number) : null)

    // Texts, letter references, explanation
    checkQuestionTexts(r, label, path, raw, ['questionText', 'explanation'], result)
    if (typeof raw.primaryTopic === 'string') result.texts.push({ path: `${path}.primaryTopic`, text: raw.primaryTopic })
    checkExplanation(r, label, path, raw.explanation)
    if (typeof raw.questionText === 'string' && raw.questionText.trim() !== '') stems.push({ index: i, text: raw.questionText })

    // Source section
    if (typeof raw.sourceSection === 'string') {
      result.sourceSections.push(raw.sourceSection)
      if (compiled.source && sourceIds.indexOf(raw.sourceSection) < 0) {
        r.error('q.source', `${label}: its source section "${raw.sourceSection.slice(0, 20)}" is not a section of the source note.`, `${path}.sourceSection`)
      }
    }
  })

  // Answer balance
  checkAnswerBalance(r, positions, 'questionSet.questions')

  // Duplicate stems
  checkDuplicateStems(r, stems, 'questionSet.questions')
  return result
}

/** `strictLinks`: a course design, a course lesson and a course assessment are refused a web link (their texts go on into other prompts and pages); elsewhere it is flagged. */
function checkTexts(r: Report, texts: TextItem[], compiled: CompiledPrompt, strictLinks: boolean): void {
  const allowed = (compiled.brief.relatedNotes ?? []).map(n => n.path.replace(/\/+$/, ''))
  for (const item of texts) {
    INTERNAL_PATH.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = INTERNAL_PATH.exec(item.text)) !== null) {
      const found = match[2].replace(/[.:!?]+$/, '').replace(/\/+$/, '')
      if (allowed.indexOf(found) < 0) {
        r.error('links.internal', `${where(item.path)}: links to ${found.slice(0, 80)}, which is not one of the related notes given.`, item.path)
      }
    }
    if (WEB_LINK.test(item.text)) r.add('links.internal', strictLinks ? 'error' : 'warning', `${where(item.path)}: contains a web link; links are not allowed in the content.`, item.path)
  }
  for (const item of texts) {
    for (const name of findBodyNames(item.text)) {
      r.error('body.names', `${where(item.path)}: names "${name}"; write for the level instead of naming a body.`, item.path)
    }
  }
}

function checkPhrases(r: Report, texts: TextItem[]): void {
  const own = texts.find(t => saysMadeWithAi(t.text))
  if (own) r.error('style.forbidden', `${where(own.path)}: says how or with what this content was made; take that sentence out.`, own.path)
  const normalised = texts.map(t => ({ path: t.path, text: normaliseForPhrases(t.text) }))
  for (const phrase of FORBIDDEN_PHRASE_LIST) {
    const needle = normaliseForPhrases(phrase)
    const hit = normalised.find(t => t.text.indexOf(needle) >= 0)
    if (hit) r.warn('style.forbidden', `${where(hit.path)}: uses the forbidden phrase "${phrase}".`, hit.path)
  }
}

/** Runs every check on an answer and returns the scorecard. Never throws, never rewrites. */
export function runGate(raw: unknown, compiled: CompiledPrompt): Scorecard {
  const choice = (() => { try { return blueprintFor(compiled.brief.contentType) } catch { return null } })()
  const isQuestions = choice?.blueprint.output === 'questionSet'
  const isAssessment = choice?.blueprint.output === 'assessment'
  const notChecked = isQuestions ? [NOT_CHECKED_FACTS, NOT_CHECKED_ANSWERS, NOT_CHECKED_EXPLANATION_PARTS]
    : isAssessment ? [NOT_CHECKED_FACTS, compiled.brief.assessment?.item.kind === 'exercise' ? NOT_CHECKED_MODEL_ANSWERS : NOT_CHECKED_ANSWERS, NOT_CHECKED_TAUGHT]
      : choice?.blueprint.output === 'film' ? [NOT_CHECKED_FILM] : [NOT_CHECKED_FACTS]
  try {
    if (!choice) return emptyScorecard([{ check: 'parse.json', severity: 'error', message: 'The prompt for this answer could not be read.' }], notChecked)
    const r = new Report()
    let value: unknown = raw
    if (typeof raw === 'string') {
      const parsed = extractJson(raw)
      r.findings.push(...parsed.findings)
      if (parsed.findings.some(f => f.check === 'parse.json')) return emptyScorecard(r.findings, notChecked)
      value = parsed.value
    }
    if (!isRecord(value)) {
      r.error('envelope.fields', 'The answer is not a JSON object.')
      return emptyScorecard(r.findings, notChecked)
    }
    const payload = choice.blueprint.output
    checkEnvelope(r, value, compiled, payload)

    const texts: TextItem[] = []
    if (typeof value.title === 'string') texts.push({ path: 'title', text: value.title })
    if (typeof value.summary === 'string') texts.push({ path: 'summary', text: value.summary })
    if (Array.isArray(value.keyTerms)) value.keyTerms.forEach((t, i) => { if (typeof t === 'string') texts.push({ path: `keyTerms[${i}]`, text: t }) })

    const stats = { words: 0, sections: 0, questions: 0, blocks: 0 }
    let questionSources: string[] | null = null
    const part = value[payload]
    if (payload === 'document' && isRecord(part)) {
      const d = checkDocument(r, part, compiled)
      texts.push(...d.texts)
      stats.words = d.words
      stats.sections = d.sections
      stats.blocks = d.blocks
    } else if (payload === 'explainer' && isRecord(part)) {
      for (const key of Object.keys(part)) {
        if (key !== 'blocks') r.error('blocks.shape', `The explainer has an unexpected field "${key.slice(0, 40)}".`, 'explainer')
      }
      const { blocks, findings } = validateBlocks(part.blocks, 'explainer.blocks')
      r.findings.push(...findings)
      blocks.forEach((block: Block, j: number) => texts.push({ path: `explainer.blocks[${j}]`, text: blocksToText([block]) }))
      stats.blocks = blocks.length
      stats.words = countWords(blocksToText(blocks))
      checkTotalWords(r, stats.words, choice.blueprint.totalWords, 'explainer')
      if (typeof value.title === 'string' && value.title.trim().length > EXPLAINER_TITLE_MAX) {
        r.error('envelope.fields', `The explainer's title is ${value.title.trim().length} characters; it must be at most ${EXPLAINER_TITLE_MAX}.`, 'title')
      }
    } else if (payload === 'script' && isRecord(part)) {
      const sc = checkScript((check, severity, message, path) => r.add(check, severity, message, path), part, compiled, value.title)
      texts.push(...sc.texts)
      stats.words = sc.words
      stats.sections = sc.scenes
      stats.blocks = sc.elements
    } else if (payload === 'episode' && isRecord(part)) {
      const ep = checkEpisode((check, severity, message, path) => r.add(check, severity, message, path), part, value.title)
      texts.push(...ep.texts)
      stats.words = ep.words
      stats.sections = ep.parts
      stats.blocks = ep.lines
    } else if (payload === 'film' && isRecord(part)) {
      const f = checkFilm((check, severity, message, path) => r.add(check, severity, message, path), part, compiled, value.title, value.summary)
      texts.push(...f.texts)
      stats.words = f.words
      stats.sections = f.scenes
      stats.blocks = f.elements
    } else if (payload === 'lesson' && isRecord(part)) {
      // The seven sections are checked like a note's (ids, order, blocks, word ranges); the lesson's own checks follow.
      const d = checkDocument(r, { sections: part.sections }, compiled, 'lesson')
      texts.push(...d.texts)
      stats.words = d.words
      stats.sections = d.sections
      stats.blocks = d.blocks
      checkLesson((check, severity, message, path) => r.add(check, severity, message, path), part, compiled, value.title)
    } else if (payload === 'news' && isRecord(part)) {
      const d = checkDocument(r, { sections: part.sections }, compiled, 'news')
      texts.push(...d.texts)
      if (Array.isArray(part.personsNamed)) part.personsNamed.forEach((p, i) => { if (isRecord(p) && typeof p.role === 'string') texts.push({ path: `news.personsNamed[${i}]`, text: p.role }) })
      stats.words = d.words
      stats.sections = d.sections
      stats.blocks = d.blocks
      checkNews((check, severity, message, path) => r.add(check, severity, message, path), part, compiled, value.title, value.summary)
    } else if (payload === 'courseDesign' && isRecord(part)) {
      const d = checkDesign((check, severity, message, path) => r.add(check, severity, message, path), part, compiled)
      texts.push(...d.texts)
      stats.words = d.words
      stats.sections = d.chapters
      stats.blocks = d.lessons
      checkTotalWords(r, d.words, choice.blueprint.totalWords, 'courseDesign')
      // The course's title goes on into every lesson's brief, which takes at most this many characters.
      if (typeof value.title === 'string' && value.title.trim().length > DESIGN_LIMITS.titleChars) {
        r.error('envelope.fields', `The course's title is ${value.title.trim().length} characters; it must be at most ${DESIGN_LIMITS.titleChars}.`, 'title')
      }
    } else if (payload === 'assessment' && isRecord(part)) {
      // The item and the kept lessons are read from the prompt's own brief, never passed beside it.
      const context = assessmentContextOf(compiled.brief)
      if (!context) {
        r.error('q.shape', 'The prompt for this answer names no assessment item.', 'assessment')
      } else {
        const a = checkAssessment((check, severity, message, path) => r.add(check, severity, message, path), part, context)
        texts.push(...a.texts)
        stats.words = a.words
        stats.questions = a.questions
        // Every text of the answer: the title, the summary and the key terms too.
        for (const t of texts) {
          if (/[<>]/.test(t.text)) r.error('q.shape', `${where(t.path)}: contains < or >; an assessment is plain text.`, t.path)
        }
        // A case is set on the course's own business: its exhibit names it (the lesson's worked example is held to the same).
        const business = compiled.brief.assessment?.runningCase.name ?? ''
        if (context.item.kind === 'case' && isRecord(part.case) && typeof part.case.exhibit === 'string' && !namesCase(part.case.exhibit, business)) {
          r.error('q.source', `The exhibit does not name the running case ("${business.slice(0, 60)}").`, 'assessment.case.exhibit')
        }
        const wanted = compiled.brief.assessment?.item.title ?? ''
        if (typeof value.title === 'string' && designKey(value.title) !== designKey(wanted)) {
          r.error('envelope.fields', `The title must be this item's title: "${wanted.slice(0, 120)}".`, 'title')
        }
      }
    } else if (payload === 'questionSet' && isRecord(part)) {
      const q = checkQuestions(r, part, compiled)
      texts.push(...q.texts)
      stats.words = q.words
      stats.questions = q.questions
      questionSources = q.sourceSections
    }

    checkTexts(r, texts, compiled, payload === 'courseDesign' || payload === 'lesson' || payload === 'assessment' || payload === 'news' || payload === 'film')

    // validAsAt
    const brief = compiled.brief
    // A course (its design and its lessons) has no such date: its brief gives none and its prompts say null (L871).
    // A tax lesson and a tax assessment carry the date their brief gives (the brief check wants one), so the last branch holds them to it.
    const required = (brief.subject === 'taxation' || brief.contentType === 'tax-guide') && payload !== 'courseDesign' && payload !== 'lesson' && payload !== 'assessment'
    const expectedDate = brief.validAsAt ?? null
    const date = value.validAsAt === undefined ? null : value.validAsAt
    if (required && date === null) r.error('tax.validAsAt', `This tax content needs validAsAt "${expectedDate}".`, 'validAsAt')
    else if (date !== null && !isIsoDate(date)) r.error('tax.validAsAt', 'validAsAt must be a real date written YYYY-MM-DD.', 'validAsAt')
    else if (date !== expectedDate) {
      r.error('tax.validAsAt', expectedDate === null ? 'validAsAt must be null: the brief gives no date.' : `validAsAt must be "${expectedDate}", the date in the brief.`, 'validAsAt')
    }

    // Duplicate title
    if (typeof value.title === 'string') {
      const title = normaliseTitle(value.title)
      if ((brief.avoidTitles ?? []).some(t => normaliseTitle(t) === title)) r.error('dup.title', 'The title is the same as an existing title.', 'title')
    }

    // Source coverage
    const covered = Array.isArray(value.sourceSectionsCovered) ? value.sourceSectionsCovered.filter((c): c is string => typeof c === 'string') : []
    const source = compiled.source
    const ids = source ? source.sections.map(s => s.id) : []
    for (const id of covered) {
      if (ids.indexOf(id) < 0) {
        r.error('coverage.source', source ? `sourceSectionsCovered lists "${id.slice(0, 20)}", which is not a section of the source note.` : 'There is no source note, so sourceSectionsCovered must be empty.', 'sourceSectionsCovered')
      }
    }
    if (source) {
      const big = source.sections.filter(s => s.words >= COVERAGE_MIN_WORDS)
      for (const s of big) {
        if (questionSources !== null) {
          if (stats.questions >= big.length && questionSources.indexOf(s.id) < 0) {
            r.error('coverage.source', `No question is tied to source section ${s.id} ("${s.heading.slice(0, 60)}").`, 'questionSet.questions')
          }
        } else if (payload === 'script' && isUpright(compiled.brief)) {
          break   // a short takes one point of its note, by rule (E1)
        } else if (covered.indexOf(s.id) < 0 && (payload === 'script' || payload === 'episode')) {
          // A spoken lesson or episode may leave a part of a long note out (MV-1): shown, not refused.
          r.warn('coverage.source', `Source section ${s.id} ("${s.heading.slice(0, 60)}") is not covered in the ${payload === 'episode' ? 'episode' : 'lesson'}.`, 'sourceSectionsCovered')
        } else if (covered.indexOf(s.id) < 0) {
          r.error('coverage.source', `Source section ${s.id} ("${s.heading.slice(0, 60)}") is not covered.`, 'sourceSectionsCovered')
        }
      }
    }

    checkPhrases(r, texts)

    const shapeOk = !r.findings.some(f => f.severity === 'error' && SHAPE_CHECKS.indexOf(f.check) >= 0)
    return {
      ...score(r.findings),
      findings: sortFindings(r.findings),
      output: shapeOk ? (value as unknown as EngineOutput) : null,
      stats,
      notChecked,
    }
  } catch {
    return emptyScorecard([{ check: 'parse.json', severity: 'error', message: 'The answer could not be checked.' }], notChecked)
  }
}
