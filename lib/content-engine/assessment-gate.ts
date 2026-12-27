// The gate part of a course's assessment item (release B3b): the shape, the
// limits, the kind's own rules and the TIE TO THE COURSE — every question
// names a kept lesson and an outcome the item proves, and every outcome of
// the item is tested. A question with options passes the shared checks of the
// note maker's question set (question-checks.ts); the source-section tie of a
// note's question is the lesson-and-outcome tie here. It never changes a word,
// never checks facts or whether an answer is right (D335) and never throws.
import { countWords, isRecord } from './blocks'
import { ASSESSMENT_LIMITS as L, CASE_ID, questionRange, questionTypeOf, rangeWords } from './blueprints/course-assessment'
import { ASSESSMENT_KINDS, type AssessmentKind } from './blueprints/course-design'
import { checkAnswerBalance, checkDuplicateStems, checkExplanation, checkOptionList, checkQuestionTexts, type QuestionReport, type QuestionTexts } from './question-checks'
import { DIFFICULTIES, type Brief, type CheckId, type Severity } from './types'

export interface AssessmentContext {
  /** The item of the approved design this answer is for. */
  item: { id: string; kind: AssessmentKind; outcomes: readonly string[] }
  /** The KEPT lessons the item may test, each with the outcomes it serves. */
  lessons: readonly { id: string; outcomes: readonly string[] }[]
}
export interface AssessmentResult extends QuestionTexts { questions: number }

/** The gate's context of an assessment brief: the item and the kept lessons, by id. null when the brief names no item. */
export function assessmentContextOf(brief: Pick<Brief, 'assessment'>): AssessmentContext | null {
  const a = brief.assessment
  if (!a) return null
  return {
    item: { id: a.item.id, kind: a.item.kind, outcomes: a.item.outcomes.map(o => o.id) },
    lessons: a.lessons.map(l => ({ id: l.id, outcomes: l.outcomes })),
  }
}
type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void

const ASSESSMENT_FIELDS = ['item', 'kind', 'case', 'questions']
const CASE_FIELDS = ['caseId', 'title', 'exhibit']
const QUESTION_FIELDS = [
  'id', 'type', 'lesson', 'outcome', 'questionText', 'options', 'correctIndex', 'explanation', 'writingModelAnswer',
  'writingExplanation', 'caseId', 'primaryTopic', 'difficulty', 'timeTargetMinutes', 'points',
]
const A = 'assessment'
const short = (value: unknown) => String(typeof value === 'string' ? value : JSON.stringify(value) ?? value).slice(0, 40)

export function checkAssessment(add: Add, part: Record<string, unknown>, context: AssessmentContext): AssessmentResult {
  const r: QuestionReport = { error: (check, message, path) => add(check, 'error', message, path), warn: (check, message, path) => add(check, 'warning', message, path) }
  const result: AssessmentResult = { texts: [], words: 0, questions: 0 }
  if (!isRecord(part)) {
    r.error('q.shape', 'The assessment must be an object with its item, kind, case and questions.', A)
    return result
  }
  const { item } = context
  const kind = item.kind
  for (const key of Object.keys(part)) {
    if (ASSESSMENT_FIELDS.indexOf(key) < 0) r.error('q.shape', `The assessment has an unexpected field "${key.slice(0, 40)}".`, A)
  }
  if (part.item !== item.id) r.error('q.shape', `The assessment must be item ${item.id} of the design; the answer says "${short(part.item)}".`, `${A}.item`)
  if (part.kind !== kind) {
    r.error('q.shape', `Item ${item.id} is ${kind === 'exercise' ? 'an' : 'a'} ${kind} in the design; the answer says "${short(part.kind)}".`, `${A}.kind`)
  }

  // The case
  if (kind !== 'case') {
    if (part.case !== null) r.error('q.shape', `${kind === 'exercise' ? 'An' : 'A'} ${kind} has no case: "case" must be null.`, `${A}.case`)
  } else if (!isRecord(part.case)) {
    r.error('q.shape', `A case needs its exhibit: "case" with caseId "${CASE_ID}", a title and the exhibit text.`, `${A}.case`)
  } else {
    const c = part.case
    for (const key of Object.keys(c)) {
      if (CASE_FIELDS.indexOf(key) < 0) r.error('q.shape', `The case has an unexpected field "${key.slice(0, 40)}".`, `${A}.case`)
    }
    if (c.caseId !== CASE_ID) r.error('q.shape', `The case's caseId must be "${CASE_ID}".`, `${A}.case.caseId`)
    if (typeof c.title !== 'string' || c.title.trim() === '' || c.title.trim().length > L.caseTitleChars) {
      r.error('q.shape', `The case needs a title of at most ${L.caseTitleChars} characters.`, `${A}.case.title`)
    } else {
      result.texts.push({ path: `${A}.case.title`, text: c.title })
    }
    if (typeof c.exhibit !== 'string' || c.exhibit.trim() === '') {
      r.error('q.shape', 'The case needs its exhibit text.', `${A}.case.exhibit`)
    } else {
      const words = countWords(c.exhibit)
      if (words < L.exhibitWords.min || words > L.exhibitWords.max) {
        r.error('q.shape', `The exhibit has ${words} words; it should have ${L.exhibitWords.min} to ${L.exhibitWords.max}.`, `${A}.case.exhibit`)
      }
      result.texts.push({ path: `${A}.case.exhibit`, text: c.exhibit })
      result.words += words
    }
  }

  // The questions
  const questions = part.questions
  if (!Array.isArray(questions)) {
    r.error('q.shape', 'The assessment needs a list of questions.', `${A}.questions`)
    return result
  }
  result.questions = questions.length
  const limit = questionRange(kind, item.outcomes.length)
  if (questions.length < limit.min || questions.length > limit.max) {
    r.error('q.count', `There are ${questions.length} questions; ${kind === 'exercise' ? 'an' : 'a'} ${kind} that proves ${item.outcomes.length === 1 ? 'one outcome' : `${item.outcomes.length} outcomes`} has ${rangeWords(limit)}.`, `${A}.questions`)
  }
  const type = questionTypeOf(kind)
  const written = type === 'writing'
  const lessons = new Map(context.lessons.map(l => [l.id, l.outcomes] as const))
  const tested = new Set<string>()
  const stems: { index: number; text: string }[] = []
  const positions: (number | null)[] = []

  questions.forEach((raw, i) => {
    const path = `${A}.questions[${i}]`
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
    if ('type' in raw && raw.type !== type) r.error('q.shape', `${label}: its type must be "${type}".`, `${path}.type`)
    if ('caseId' in raw && raw.caseId !== (kind === 'case' ? CASE_ID : null)) {
      r.error('q.shape', `${label}: caseId must be ${kind === 'case' ? `"${CASE_ID}"` : 'null'}.`, `${path}.caseId`)
    }
    if ('questionText' in raw && (typeof raw.questionText !== 'string' || raw.questionText.trim() === '')) {
      r.error('q.shape', `${label}: the question text must be non-empty text.`, `${path}.questionText`)
    }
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

    // The tie to the course
    const lesson = raw.lesson
    const outcome = raw.outcome
    const serves = typeof lesson === 'string' ? lessons.get(lesson) : undefined
    if ('lesson' in raw && serves === undefined) {
      r.error('q.source', `${label}: its lesson "${short(lesson)}" is not a lesson this item may test.`, `${path}.lesson`)
    }
    if ('outcome' in raw) {
      if (typeof outcome !== 'string' || item.outcomes.indexOf(outcome) < 0) {
        r.error('q.source', `${label}: outcome "${short(outcome)}" is not one item ${item.id} proves.`, `${path}.outcome`)
      } else if (serves !== undefined && serves.indexOf(outcome) < 0) {
        r.error('q.source', `${label}: lesson ${String(lesson)} does not serve outcome ${outcome}.`, `${path}.outcome`)
      } else if (serves !== undefined) {
        tested.add(outcome)
      }
    }

    if (written) {
      if (!Array.isArray(raw.options) || raw.options.length !== 0) {
        r.error('q.options', `${label}: a written question has no options: "options" must be an empty list.`, `${path}.options`)
      }
      if ('correctIndex' in raw && raw.correctIndex !== null) r.error('q.answer', `${label}: a written question has no correctIndex: it must be null.`, `${path}.correctIndex`)
      if ('explanation' in raw && raw.explanation !== null) r.error('q.shape', `${label}: explanation must be null.`, `${path}.explanation`)
      // A written question has no options: its task and its model answer may be set out in parts "(a) … (b) …".
      checkQuestionTexts(r, label, path, raw, ['questionText', 'writingModelAnswer'], result, false)
      const model = raw.writingModelAnswer
      if (typeof model !== 'string' || model.trim() === '') {
        r.error('q.explanation', `${label}: a written question needs its model answer.`, `${path}.writingModelAnswer`)
      } else {
        const words = countWords(model)
        if (words < L.modelAnswerWords.min || words > L.modelAnswerWords.max) {
          r.error('q.explanation', `${label}: the model answer has ${words} words; it should have ${L.modelAnswerWords.min} to ${L.modelAnswerWords.max}.`, `${path}.writingModelAnswer`)
        }
      }
      const marking = raw.writingExplanation
      if (typeof marking !== 'string' || marking.trim() === '') {
        r.error('q.explanation', `${label}: a written question needs its marking points.`, `${path}.writingExplanation`)
      } else {
        const points = marking.split('\n').map(line => line.trim()).filter(line => line !== '')
        if (points.some(line => !/^- \S/.test(line) || line.length > L.markingPointChars)) {
          r.error('q.explanation', `${label}: every marking point is one line starting "- " of at most ${L.markingPointChars} characters.`, `${path}.writingExplanation`)
        } else if (points.length < L.markingPoints.min || points.length > L.markingPoints.max) {
          r.error('q.explanation', `${label}: there are ${points.length} marking points; a written question has ${L.markingPoints.min} to ${L.markingPoints.max}.`, `${path}.writingExplanation`)
        } else if ('points' in raw && raw.points !== points.length) {
          // The learner marks their own work: one mark for each point they can tick.
          r.error('q.shape', `${label}: points must be ${points.length}, one mark for each marking point.`, `${path}.points`)
        }
        result.texts.push({ path: `${path}.writingExplanation`, text: marking })
        result.words += countWords(marking)
      }
    } else {
      for (const key of ['writingModelAnswer', 'writingExplanation']) {
        if (key in raw && raw[key] !== null) r.error('q.shape', `${label}: ${key} must be null.`, `${path}.${key}`)
      }
      if ('explanation' in raw && typeof raw.explanation !== 'string') r.error('q.shape', `${label}: the explanation must be text.`, `${path}.explanation`)
      checkOptionList(r, label, path, raw.options, result)
      const answer = raw.correctIndex
      const valid = typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 && answer <= 3
      if (!valid) r.error('q.answer', `${label}: correctIndex must be a whole number from 0 to 3.`, `${path}.correctIndex`)
      positions.push(valid ? (answer as number) : null)
      checkQuestionTexts(r, label, path, raw, ['questionText', 'explanation'], result)
      checkExplanation(r, label, path, raw.explanation)
    }
    if (typeof raw.primaryTopic === 'string') result.texts.push({ path: `${path}.primaryTopic`, text: raw.primaryTopic })
    if (typeof raw.questionText === 'string' && raw.questionText.trim() !== '') stems.push({ index: i, text: raw.questionText })
  })

  // Where the correct answers stand, as for the note maker's set (a written question has none).
  if (!written) checkAnswerBalance(r, positions, `${A}.questions`)
  checkDuplicateStems(r, stems, `${A}.questions`)

  // Every outcome the item proves is tested
  if (questions.length > 0 && (ASSESSMENT_KINDS as readonly string[]).indexOf(kind) >= 0) {
    for (const id of item.outcomes) {
      if (!tested.has(id)) r.error('coverage.source', `No question tests outcome ${id}, which item ${item.id} proves.`, `${A}.questions`)
    }
  }
  return result
}
