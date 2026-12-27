// A course's assessment item (release B3b). An item of the approved design
// (a1, a2 …) is made as ONE question set of its kind:
// quiz = multiple-choice questions; case = scenario questions on one exhibit
// taken from the course's running case; exercise = written questions, each
// with a model answer and the marking points a learner marks their own work
// by. It is made from the KEPT LESSONS that serve its outcomes, never from the
// plan alone, and every question names the lesson and the outcome it tests.
// An assessment has its OWN role, rules and self-check: the note maker's
// question packs speak of an article and of an examination, and a course's
// assessment is set on lessons a learner has taken.
import type { AssessmentKind } from './course-design'
import type { Blueprint } from '../types'

export const ASSESSMENT_LIMITS = {
  /** Questions an item holds, by kind. */
  questions: { quiz: { min: 8, max: 12 }, case: { min: 4, max: 6 }, exercise: { min: 1, max: 3 } },
  caseTitleChars: 120,
  exhibitWords: { min: 150, max: 400 },
  modelAnswerWords: { min: 150, max: 600 },
  /** The self-marking guide of a written question: this many points, one a line, each starting "- ". */
  markingPoints: { min: 3, max: 8 },
  markingPointChars: 240,
} as const

/** Hard limits of an assessment item's brief (the brief check refuses more). */
export const ASSESSMENT_BRIEF_LIMITS = {
  /** The kept lessons an item may test: at most every lesson of the longest course (course sizes: 48). */
  lessons: 48,
  /** One lesson's own text, as the tool gives it. */
  lessonTextChars: 16000,
  /** The texts of all the lessons of one brief together. */
  lessonsTextChars: 200000,
} as const

const QUESTION_TYPES = { quiz: 'multiple-choice', case: 'scenario', exercise: 'writing' } as const
/** The type every question of an item has: the three types the question tables and the practice page already hold. */
export function questionTypeOf(kind: AssessmentKind): (typeof QUESTION_TYPES)[AssessmentKind] {
  return QUESTION_TYPES[kind]
}

/**
 * How many questions an item holds: its kind's range, and never fewer than the outcomes it proves — each question
 * tests ONE outcome and every outcome is tested, so an exercise that proves five outcomes has five questions (the
 * design lets an item of any kind prove up to six). The ONE rule of the prompt and of the gate.
 */
export function questionRange(kind: AssessmentKind, outcomes: number): { min: number; max: number } {
  const base = ASSESSMENT_LIMITS.questions[kind]
  const proven = Math.max(1, Math.floor(outcomes))
  return { min: Math.max(base.min, proven), max: Math.max(base.max, proven) }
}
/** "8 to 12", or "4" when the range is one number. */
export function rangeWords(range: { min: number; max: number }): string {
  return range.min === range.max ? String(range.min) : `${range.min} to ${range.max}`
}

/** The one exhibit of a case is always named so. */
export const CASE_ID = 'c1'

/** "a quiz", "a case", "an exercise". */
export function aKind(kind: AssessmentKind): string {
  return `${kind === 'exercise' ? 'an' : 'a'} ${kind}`
}

export const ASSESSMENT_ROLE = `AUDIENCE: One learner who has taken the lessons under LESSONS, in order, and now shows what they can do. They know what those lessons taught and what the course starts from, and nothing else. Write for the level and the difficulty given in TASK.
VOICE: An expert in the subject who sets fair, exact questions: each one asks for something the lessons taught, gives everything the learner needs to answer it, and has one answer that can be defended.
WHAT AN ASSESSMENT NEVER DOES:
- Never names a professional accounting body — see the body-name rule
- Never asks for something the lessons under LESSONS did not teach
- Never repeats a lesson's worked example or one of its practice questions: the same idea is asked on new facts or new figures
- Never states a rate, a threshold, a deadline or a requirement of a law, a standard or a tax authority that a lesson under LESSONS does not state (a figure of an invented business — a price, a credit period, a rate it is offered — is the question's own)
- Never tricks the learner: no question turns on a misprint, a hidden assumption or a play on words`

const OPTION_RULES = `Every question has exactly four options and ONE correct answer; "correctIndex" is the position of the correct option counted from 0. Each wrong option is a specific mistake a learner who half-understood the lesson would really make (a wrong base, a missed step, a reversed relationship, a term confused with its neighbour): never an absurd option, never two options that say the same thing, never "all of the above", "none of the above" or the like. The four options are of the same kind and of about the same length, and the correct answer does not stand in the same position throughout the item. Run this test on every question: could a well-prepared learner defend a wrong option as correct? If so, rewrite it.`

const EXPLANATION_RULES = `Every explanation teaches, in 120 to 300 words of plain prose: why the correct answer is correct (with every step of the working where there is a calculation), which mistake each other option makes — each option named by what it says, never by a letter or its position, because the site shuffles the options — and the idea from the lesson that settles it. Its last sentence starts with "Remember:" and gives the one point to carry away.`

/** The rules of an assessment item, by kind (in place of the note maker's question packs). */
export function assessmentRules(kind: AssessmentKind, outcomes: number): string {
  const L = ASSESSMENT_LIMITS
  const n = rangeWords(questionRange(kind, outcomes))
  const own = kind === 'quiz'
    ? [
      `6. A QUIZ: ${n} multiple-choice questions. Spread them over the item's outcomes and over the lessons that serve them, and mix questions that ask the learner to apply an idea to a short situation with questions that ask for a calculation, where the lessons taught one.`,
      `7. ${OPTION_RULES}`,
      `8. ${EXPLANATION_RULES}`,
    ]
    : kind === 'case'
      ? [
        `6. A CASE: ONE exhibit and ${n} scenario questions on it. The exhibit is ${L.exhibitWords.min} to ${L.exhibitWords.max} words of plain sentences about the running case in a NEW situation: it uses the case's name and its figures exactly as COURSE gives them, adds the new facts and figures the questions need (in sentences: an exhibit has no table), and never states an answer. The lessons' worked examples already worked on the case's given figures: never ask one of them again — the new situation brings figures of its own (a new month, a new order, a new customer) beside the given ones, which stand unchanged. It may have several paragraphs, separated by a blank line.`,
        '7. Every question needs the exhibit to be answered and tests a point of its own; no question depends on the answer to another. The last question asks which decision is right for the business: its four options are four courses of action, each with its reason in a few words; it rests on the exhibit, never on the answer to an earlier question.',
        `8. ${OPTION_RULES}`,
        `9. ${EXPLANATION_RULES}`,
      ]
      : [
        `6. AN EXERCISE: ${n} written ${n === '1' ? 'question' : 'questions'}, at least one for each outcome the item proves. Each is a task with a product — a calculation set out in full, a statement or a short document prepared, or a recommendation with its reasons — and says exactly what the learner must hand in. A written question has no options; its task may be set out in parts.`,
        `7. The model answer ("writingModelAnswer") is the complete answer a strong learner would write, in ${L.modelAnswerWords.min} to ${L.modelAnswerWords.max} words of plain text with every working shown. It may have several paragraphs, separated by a blank line; a calculation is set out one step a line.`,
        `8. The marking points ("writingExplanation") are the learner's self-marking guide: ${L.markingPoints.min} to ${L.markingPoints.max} points, one a line, each line starting with "- " and at most ${L.markingPointChars} characters. Each point names ONE thing the learner can find in their own answer and tick without judgement — a figure, a step, an entry, a reason — in the order of the model answer. Each point is worth one mark, so "points" is the number of marking points.`,
      ]
  return [
    'ASSESSMENT RULES:',
    '1. LESSONS comes first. Where the level or difficulty text in TASK differs from LESSONS, follow LESSONS: ask only what those lessons taught, at the depth they taught it, in the terms they used. Where the subject rules ask for a caveat about a rate, a threshold or the tax year, write none: a question states the figure it needs, as the lesson gave it.',
    '2. Every question tests ONE outcome of this item and ONE lesson under LESSONS that serves that outcome and taught what the question asks: "outcome" is that outcome\'s id and "lesson" is that lesson\'s id. Every outcome of the item is tested by at least one question.',
    '3. Test what the learner can DO with an idea, on facts or figures that are not the lesson\'s own. A question that can be answered by finding a matching sentence in a lesson is rewritten.',
    `4. ${kind === 'case' ? 'Every question states what it asks in full; the facts and figures it needs are in the exhibit or in the question itself.' : 'Every question stands alone: it states every fact, figure, rate and date the learner needs to reach one answer.'} Check every calculation twice before you answer.`,
    `5. ${kind === 'case' ? 'The business is the running case, and no other business is brought in. The running case is this course\'s own invented business, so using it meets the originality rules.' : 'Set a question on a small invented business of your own (never a real company or person) or on the running case as COURSE gives it; a question on the running case states the figures of the case it uses. The running case is this course\'s own invented business, so using it meets the originality rules.'} Figures are realistic and fit together.`,
    ...own,
  ].join('\n')
}

export function assessmentQualityCheck(kind: AssessmentKind): string {
  const own = kind === 'exercise'
    ? [
      '4. Would a learner who wrote the model answer earn every marking point, and can each point be ticked against an answer without judgement?',
      '5. Does each question say exactly what the learner must hand in?',
    ]
    : [
      '4. Is each wrong option a mistake a learner really makes, and could no well-prepared learner defend it as correct?',
      kind === 'case'
        ? '5. Does each question need the exhibit, and does none depend on the answer to another or find its answer stated in the exhibit?'
        : '5. Does each explanation show why the correct answer is correct and what mistake each other option makes, naming every option by what it says?',
    ]
  return [
    'QUALITY SELF-CHECK — RUN BEFORE FINALISING OUTPUT:',
    '1. Could a learner who has taken only the lessons under LESSONS answer every question, with nothing needed that those lessons did not teach?',
    '2. Does every question give all the facts and figures needed for exactly one right answer, and is every calculation right?',
    '3. Is every question set on new facts or figures, never a lesson\'s worked example or practice question again?',
    ...own,
    '6. Has every sentence been checked against the forbidden phrases list — zero banned phrases?',
    '7. Would an experienced teacher of the subject call this a fair, exact and well-judged assessment of the outcomes it proves?',
    'If any answer is no — rewrite that question.',
  ].join('\n')
}

/** The gate's checks of an assessment item in plain words; it says "flagged" where the gate warns and does not refuse. */
export function assessmentSelfCheck(item: string, kind: AssessmentKind, outcomes: number): string {
  const L = ASSESSMENT_LIMITS
  const count = rangeWords(questionRange(kind, outcomes))
  const options = [
    '- Every question has exactly 4 options, none empty, no two the same, none of "all of the above", "none of the above" or similar; correctIndex is a whole number from 0 to 3.',
    '- No explanation or question text refers to an option by its letter or position.',
    '- Every explanation is 120 to 300 words and its last sentence starts with "Remember:".',
    '- writingModelAnswer and writingExplanation are null.',
    '- The correct answer in the same position four or more times in a row is flagged; in an item of ten or more questions, so is a position that holds under 20% or over 30% of the correct answers.',
  ]
  const own = kind === 'quiz'
    ? ['- "case" is null, every question\'s type is "multiple-choice" and its caseId is null.', ...options]
    : kind === 'case'
      ? [
        `- "case" has exactly caseId "${CASE_ID}", a title of at most ${L.caseTitleChars} characters and an exhibit of ${L.exhibitWords.min} to ${L.exhibitWords.max} words; every question's type is "scenario" and its caseId is "${CASE_ID}".`,
        '- The exhibit names the running case.',
        ...options,
      ]
      : [
        '- "case" is null, every question\'s type is "writing" and its caseId is null; options is an empty list, correctIndex is null and explanation is null.',
        `- Every model answer has ${L.modelAnswerWords.min} to ${L.modelAnswerWords.max} words.`,
        `- The marking points are ${L.markingPoints.min} to ${L.markingPoints.max} lines, each starting with "- " and at most ${L.markingPointChars} characters; "points" is the number of marking points.`,
      ]
  return [
    'THE AUTOMATIC CHECKS YOUR ANSWER WILL FACE:',
    '- The answer is one JSON object with exactly the fields of the OUTPUT template; engine, promptId, promptVersion, blueprint and contentType are copied exactly.',
    '- The title is this item\'s title, as the OUTPUT template gives it. The summary is 120 to 200 characters and does not say how many questions there are; keyTerms has 3 to 12 terms (each is flagged when it is not so).',
    `- "assessment" has exactly item, kind, case and questions; item is "${item}" and kind is "${kind}".`,
    `- There are ${count} questions, ids q1, q2, … in order, each with exactly the fields of the template.`,
    '- Every question\'s "lesson" is the id of a lesson under LESSONS; its "outcome" is an outcome this item proves and one that lesson serves. Every outcome of the item is tested by at least one question.',
    ...own,
    '- primaryTopic is non-empty text; difficulty is beginner, intermediate or advanced; timeTargetMinutes and points are numbers above zero.',
    '- No two question texts are the same; two that are nearly the same are flagged.',
    '- No text contains < or >, the title, the summary and the key terms included. No internal path and no web link appears anywhere.',
    '- No professional body name appears anywhere.',
    '- validAsAt is exactly as the RULES say.',
    '- sourceSectionsCovered is an empty list: an assessment has no source note.',
    '- A forbidden phrase is flagged.',
  ].join('\n')
}

export const COURSE_ASSESSMENT: Blueprint = {
  id: 'course-assessment',
  version: '1.0.0',
  contentTypes: ['course-assessment'],
  purpose: 'One assessment item of a designed course — a quiz, a case or an exercise, as the approved design planned it — set on the kept lessons that serve its outcomes, so that a learner can show each outcome the item proves.',
  output: 'assessment',
  sections: [],
  totalWords: { min: 0, max: 0 },
  rules: [
    'An assessment item is ONE question set of ONE kind, as the approved design planned it: write only that kind, with the number of questions STRUCTURE gives.',
    'Every question names the lesson it tests ("lesson": the id of a lesson under LESSONS) and the outcome it proves ("outcome": an outcome of this item which that lesson serves). Every outcome of the item is tested by at least one question.',
    'Set questions only on what the lessons under LESSONS taught, on new facts or figures: never repeat a lesson\'s worked example or its practice questions.',
    'The answer\'s "title" is this item\'s title, exactly as given.',
    'Never write an address: no internal path and no web link.',
  ],
}
