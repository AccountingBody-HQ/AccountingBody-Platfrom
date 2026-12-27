// Fixtures of a course's assessment item (release B3b): one item of each kind
// — a quiz, a case, an exercise — each a brief, its compiled prompt and a
// valid answer. Every text is invented.
import { compilePrompt, isCompiled } from '../compiler'
import type { AssessmentBrief, AssessmentOutput, AssessmentQuestion, Brief, CompiledPrompt } from '../types'

function mustCompile(brief: unknown): CompiledPrompt {
  const result = compilePrompt(brief)
  if (!isCompiled(result)) throw new Error('fixture brief did not compile')
  return result
}

/** n plain words that read as sentences and trip no rule. */
export function plain(n: number, word = 'ledger'): string {
  return Array.from({ length: n }, (_, i) => (i % 9 === 8 ? `${word}.` : word)).join(' ')
}

const COURSE = {
  courseTitle: 'Working capital management for a small trader',
  audience: 'Owners and bookkeepers of small trading businesses who want to manage cash tied up in trading.',
  runningCase: {
    name: 'Harbour Tiles',
    about: 'A small business that buys floor tiles from two makers and sells them to builders on credit.',
    figures: [{ label: 'Cost of sales', value: '£840,000' }, { label: 'Inventory', value: '£140,000' }],
  },
}

const LESSONS: AssessmentBrief['lessons'] = [
  { id: 'l3', title: 'Measuring inventory days', outcomes: ['o2'], text: 'Inventory days show how long goods wait before they are sold. Divide the inventory held by the cost of sales for the year and multiply by the days in the year.' },
  { id: 'l4', title: 'Measuring receivable days', outcomes: ['o2'], text: 'Receivable days show how long customers take to pay. Divide trade receivables by credit sales for the year and multiply by the days in the year.' },
  { id: 'l6', title: 'The cash conversion cycle', outcomes: ['o3'], text: 'The cash conversion cycle is inventory days plus receivable days less payable days. A shorter cycle frees cash for the trader.' },
]

const OUTCOMES = [{ id: 'o2', text: 'Calculate inventory, receivable and payable days' }, { id: 'o3', text: 'Calculate and interpret the cash conversion cycle' }]

function briefOf(id: string, kind: 'quiz' | 'exercise' | 'case', title: string): Brief {
  return {
    contentType: 'course-assessment',
    topic: title,
    level: 'acca',
    subject: 'financial-management',
    jurisdiction: 'uk-ifrs',
    difficulty: 'intermediate',
    assessment: { ...COURSE, item: { id, kind, title, outcomes: OUTCOMES }, lessons: LESSONS },
  }
}

export const QUIZ_BRIEF = briefOf('a1', 'quiz', 'The three ratios and the cycle')
export const EXERCISE_BRIEF = briefOf('a2', 'exercise', 'Work out the three ratios and the cycle')
export const CASE_BRIEF = briefOf('a3', 'case', 'Advise the owner on a slow month')

export const QUIZ = mustCompile(QUIZ_BRIEF)
export const EXERCISE = mustCompile(EXERCISE_BRIEF)
export const CASE = mustCompile(CASE_BRIEF)

const SUMMARY = 'A check of the three working capital ratios and the cash conversion cycle, set on new figures for small trading businesses like the one in the course.'

function head(compiled: CompiledPrompt) {
  return {
    engine: 'ab-content-engine' as const,
    promptId: compiled.promptId,
    promptVersion: compiled.promptVersion,
    blueprint: compiled.blueprintId,
    contentType: compiled.brief.contentType,
    title: compiled.brief.assessment?.item.title ?? '',
    summary: SUMMARY,
    keyTerms: ['inventory days', 'receivable days', 'cash conversion cycle'],
    validAsAt: compiled.brief.validAsAt ?? null,
    sourceSectionsCovered: [],
  }
}

/** A question with options: every third one tests the cycle (l6, o3), the others the ratios (l3 or l4, o2). */
export function choiceQuestion(i: number, type: 'multiple-choice' | 'scenario'): AssessmentQuestion {
  const cycle = i % 3 === 2
  return {
    id: `q${i + 1}`,
    type,
    lesson: cycle ? 'l6' : i % 2 === 0 ? 'l3' : 'l4',
    outcome: cycle ? 'o3' : 'o2',
    questionText: `A trader holds stock worth ${40 + i} thousand pounds against yearly cost of ${300 + 7 * i} thousand pounds. What does measure ${i + 1} show?`,
    options: [`About ${40 + i} days`, `About ${50 + i} days`, `About ${60 + i} days`, `About ${70 + i} days`],
    correctIndex: i % 4,
    explanation: `${plain(140)} done. Remember: divide by the cost of sales, never by revenue.`,
    writingModelAnswer: null,
    writingExplanation: null,
    caseId: type === 'scenario' ? 'c1' : null,
    primaryTopic: cycle ? 'The cash conversion cycle' : 'The working capital ratios',
    difficulty: 'intermediate',
    timeTargetMinutes: type === 'scenario' ? 3 : 2,
    points: 1,
  }
}

export function writtenQuestion(i: number): AssessmentQuestion {
  return {
    id: `q${i + 1}`,
    type: 'writing',
    lesson: i === 0 ? 'l3' : 'l6',
    outcome: i === 0 ? 'o2' : 'o3',
    questionText: `Set out working number ${i + 1} for the trader described and hand in the figure with each step shown.`,
    options: [],
    correctIndex: null,
    explanation: null,
    writingModelAnswer: plain(200),
    writingExplanation: ['- Takes the inventory at the year end.', '- Divides by the cost of sales.', '- Multiplies by the days in the year.', '- States the answer in days.'].join('\n'),
    caseId: null,
    primaryTopic: i === 0 ? 'Inventory days' : 'The cash conversion cycle',
    difficulty: 'intermediate',
    timeTargetMinutes: 20,
    points: 4,
  }
}

/** A valid quiz: 9 multiple-choice questions over both outcomes. */
export function quizOutput(compiled: CompiledPrompt = QUIZ): AssessmentOutput {
  return { ...head(compiled), assessment: { item: 'a1', kind: 'quiz', case: null, questions: Array.from({ length: 9 }, (_, i) => choiceQuestion(i, 'multiple-choice')) } }
}

/** A valid exercise: 2 written questions, each with a model answer and four marking points. */
export function exerciseOutput(compiled: CompiledPrompt = EXERCISE): AssessmentOutput {
  return { ...head(compiled), assessment: { item: 'a2', kind: 'exercise', case: null, questions: [writtenQuestion(0), writtenQuestion(1)] } }
}

/** A valid case: one exhibit on the running case and 5 scenario questions. */
export function caseOutput(compiled: CompiledPrompt = CASE): AssessmentOutput {
  return {
    ...head(compiled),
    assessment: {
      item: 'a3',
      kind: 'case',
      case: { caseId: 'c1', title: 'A slow month at Harbour Tiles', exhibit: `Harbour Tiles had a slow month. ${plain(190)}` },
      questions: Array.from({ length: 5 }, (_, i) => choiceQuestion(i, 'scenario')),
    },
  }
}
