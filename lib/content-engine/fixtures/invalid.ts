// One invalid fixture per check: each starts from a valid answer and breaks
// exactly one rule. Every text is invented.
import { compilePrompt, isCompiled } from '../compiler'
import type { Block, CheckId, CompiledPrompt, CourseDesignOutput, DocumentOutput, LessonOutput, NewsOutput, QuestionSetOutput, ScriptOutput } from '../types'
import { ARTICLE_BRIEF, EXPLAINER_BRIEF, LESSON_SCRIPT_BRIEF, QUESTION_SET_BRIEF, TAX_GUIDE_BRIEF } from './briefs'
import { COURSE_DESIGN_BRIEF, DESIGN, LESSON, PASSAGE, designOutput, lessonOutput, section, words } from './course'
import { NEWS_BRIEF_FIXTURE, quietNews } from './news'
import { documentOutput, explainerOutput, prose, questionSetOutput, scriptOutput } from './outputs'

export function mustCompile(brief: unknown): CompiledPrompt {
  const result = compilePrompt(brief)
  if (!isCompiled(result)) throw new Error('fixture brief did not compile')
  return result
}

export const ARTICLE = mustCompile(ARTICLE_BRIEF)
export const TAX = mustCompile(TAX_GUIDE_BRIEF)
export const QUESTIONS = mustCompile(QUESTION_SET_BRIEF)
export const EXPLAINER = mustCompile(EXPLAINER_BRIEF)
export const SCRIPT = mustCompile(LESSON_SCRIPT_BRIEF)

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function article(change: (o: DocumentOutput) => void): DocumentOutput {
  const o = clone(documentOutput(ARTICLE))
  change(o)
  return o
}

function questions(change: (o: QuestionSetOutput) => void): QuestionSetOutput {
  const o = clone(questionSetOutput(QUESTIONS))
  change(o)
  return o
}

function script(change: (o: ScriptOutput) => void): ScriptOutput {
  const o = clone(scriptOutput(SCRIPT))
  change(o)
  return o
}

function firstParagraph(o: DocumentOutput, sectionId: string): { text: string } {
  const section = o.document.sections.find(s => s.id === sectionId)
  const block = section?.blocks.find(b => b.type === 'paragraph')
  if (!block || block.type !== 'paragraph') throw new Error('fixture has no paragraph')
  return block
}

// The course system (A2): a design and a lesson, each broken in exactly one way.
const DESIGN_STANDARD = mustCompile({ ...COURSE_DESIGN_BRIEF, courseSize: 'standard' })
function design(change: (o: CourseDesignOutput) => void): CourseDesignOutput {
  const o = JSON.parse(JSON.stringify(designOutput())) as CourseDesignOutput
  change(o)
  return o
}
function lesson(change: (o: LessonOutput) => void): LessonOutput {
  const o = JSON.parse(JSON.stringify(lessonOutput())) as LessonOutput
  change(o)
  return o
}
const NEWS = mustCompile(NEWS_BRIEF_FIXTURE)
/** A news item (D1a) broken in exactly one way; `add` puts a sentence at the end of "our-reading". */
function news(change: (o: NewsOutput) => void): NewsOutput { const o = quietNews(NEWS); change(o); return o }
const add = (text: string) => news(o => { (o.news.sections[1].blocks[0] as Paragraph).text += ` ${text}` })
type Paragraph = Extract<Block, { type: 'paragraph' }>

export interface InvalidFixture {
  check: CheckId
  compiled: CompiledPrompt
  raw: unknown
  severity: 'error' | 'warning' | 'info'
}

export const INVALID_FIXTURES: InvalidFixture[] = [
  { check: 'parse.json', compiled: ARTICLE, severity: 'error', raw: 'Sorry, I cannot help with that.' },
  { check: 'parse.cleaned', compiled: ARTICLE, severity: 'info', raw: '```json\n' + JSON.stringify(documentOutput(ARTICLE)) + '\n```' },
  { check: 'envelope.engine', compiled: ARTICLE, severity: 'error', raw: article(o => { (o as { engine: string }).engine = 'another-engine' }) },
  { check: 'envelope.prompt', compiled: ARTICLE, severity: 'error', raw: article(o => { o.promptId = '0000000000000000' }) },
  { check: 'envelope.blueprint', compiled: ARTICLE, severity: 'error', raw: article(o => { o.contentType = 'study-note' }) },
  { check: 'envelope.fields', compiled: ARTICLE, severity: 'error', raw: article(o => { delete (o as Partial<DocumentOutput>).title }) },
  { check: 'structure.sections', compiled: ARTICLE, severity: 'error', raw: article(o => { o.document.sections = o.document.sections.filter(s => s.id !== 'conclusion') }) },
  { check: 'blocks.shape', compiled: ARTICLE, severity: 'error', raw: article(o => { (o.document.sections[0].blocks as unknown[]).push({ type: 'video', url: 'x' }) }) },
  { check: 'blocks.markup', compiled: ARTICLE, severity: 'error', raw: article(o => { o.document.sections[0].blocks.push({ type: 'key_point', text: 'Use a <b> tag.' }) }) },
  {
    check: 'blocks.journal', compiled: ARTICLE, severity: 'error', raw: article(o => {
      o.document.sections[0].blocks.push({ type: 'journal_entry', title: 'Unbalanced', lines: [{ account: 'Expense', debit: 100, credit: null }, { account: 'Accruals', debit: null, credit: 90 }] })
    }),
  },
  {
    check: 'blocks.required', compiled: ARTICLE, severity: 'error', raw: article(o => {
      const section = o.document.sections.find(s => s.id === 'common-misconceptions')
      if (!section) return
      section.blocks = section.blocks.map(b => (b.type === 'common_mistake' ? { type: 'key_point', text: `${b.mistake} ${b.correction}` } : b))
    }),
  },
  {
    check: 'words.section', compiled: ARTICLE, severity: 'warning', raw: article(o => {
      const conclusion = o.document.sections.find(s => s.id === 'conclusion')
      conclusion?.blocks.push({ type: 'paragraph', text: prose(100, 3) })
    }),
  },
  { check: 'words.total', compiled: EXPLAINER, severity: 'error', raw: explainerOutput(EXPLAINER, 250) },
  { check: 'links.internal', compiled: ARTICLE, severity: 'error', raw: article(o => { const p = firstParagraph(o, 'introduction'); p.text += ' See /study/made-up-page for more.' }) },
  { check: 'body.names', compiled: ARTICLE, severity: 'error', raw: article(o => { const p = firstParagraph(o, 'introduction'); p.text += ' Useful for ACCA students.' }) },
  { check: 'tax.validAsAt', compiled: TAX, severity: 'error', raw: (() => { const o = clone(documentOutput(TAX)); o.validAsAt = null; return o })() },
  { check: 'dup.title', compiled: ARTICLE, severity: 'error', raw: article(o => { o.title = '  Accruals  Explained simply ' }) },
  { check: 'coverage.source', compiled: ARTICLE, severity: 'error', raw: article(o => { o.sourceSectionsCovered = ['s0', 's1', 's2'] }) },
  { check: 'style.forbidden', compiled: ARTICLE, severity: 'warning', raw: article(o => { const p = firstParagraph(o, 'introduction'); p.text += ' It is worth noting that costs vary.' }) },
  { check: 'q.count', compiled: QUESTIONS, severity: 'error', raw: questions(o => { o.questionSet.questions.pop() }) },
  { check: 'q.shape', compiled: QUESTIONS, severity: 'error', raw: questions(o => { (o.questionSet.questions[0] as { caseId: string | null }).caseId = 'case-1' }) },
  { check: 'q.options', compiled: QUESTIONS, severity: 'error', raw: questions(o => { const q = o.questionSet.questions[0]; q.options[3] = q.options[1] }) },
  { check: 'q.banned', compiled: QUESTIONS, severity: 'error', raw: questions(o => { const q = o.questionSet.questions[0]; q.options[3] = 'None of the above.' }) },
  { check: 'q.answer', compiled: QUESTIONS, severity: 'error', raw: questions(o => { o.questionSet.questions[1].correctIndex = 4 }) },
  { check: 'q.balance', compiled: QUESTIONS, severity: 'warning', raw: questions(o => { for (let i = 0; i < 5; i++) o.questionSet.questions[i].correctIndex = 0 }) },
  { check: 'q.letterRefs', compiled: QUESTIONS, severity: 'error', raw: questions(o => { const q = o.questionSet.questions[0]; q.explanation = q.explanation.replace('Remember:', 'Option B is wrong. Remember:') }) },
  { check: 'q.explanation', compiled: QUESTIONS, severity: 'error', raw: questions(o => { const q = o.questionSet.questions[0]; q.explanation = q.explanation.split(' Remember:')[0] + ' That is the rule.' }) },
  { check: 'q.dupStem', compiled: QUESTIONS, severity: 'error', raw: questions(o => { o.questionSet.questions[1].questionText = o.questionSet.questions[0].questionText }) },
  { check: 'q.source', compiled: QUESTIONS, severity: 'error', raw: questions(o => { o.questionSet.questions[0].sourceSection = 's9' }) },
  // MV-1: the lesson script's own checks
  { check: 'script.scenes', compiled: SCRIPT, severity: 'error', raw: script(o => { o.script.scenes[1].id = 9 }) },
  { check: 'script.cues', compiled: SCRIPT, severity: 'error', raw: script(o => { o.script.scenes[1].elements[1].cue = 5 }) },
  { check: 'script.screen', compiled: SCRIPT, severity: 'error', raw: script(o => { o.script.scenes[1].heading = 'What an accrual is and why every business needs one' }) },
  { check: 'script.narration', compiled: SCRIPT, severity: 'error', raw: script(o => { o.script.scenes[4].narration[1] = 'First, the amount is estimated from the meter reading: 2317 pounds.' }) },
  { check: 'script.audio', compiled: SCRIPT, severity: 'warning', raw: script(o => { o.script.scenes[2].narration[0] = 'As you can see, without the accrual the accounts tell the wrong story.' }) },
  { check: 'script.upload', compiled: SCRIPT, severity: 'error', raw: script(o => { o.script.thumbnailText = 'How to record and reverse accruals' }) },
  // The course system (A2): the course design's own checks
  { check: 'design.shape', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.audience = 'For **everyone** who trades.' }) },
  { check: 'design.outcomes', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.lessons[5].outcomes = ['o2'] }) },
  { check: 'design.assessment', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.assessment[2].outcomes = ['o1'] }) },
  { check: 'design.lessons', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.chapters.push({ id: 'c3', title: 'Paying suppliers', aim: 'Decide when to pay.' }) }) },
  { check: 'design.order', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.lessons[2].buildsOn = ['l5'] }) },
  { check: 'design.terms', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.lessons[6].introduces = ['operating cycle'] }) },
  { check: 'design.unique', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.lessons[4].title = o.courseDesign.lessons[1].title }) },
  { check: 'design.size', compiled: DESIGN_STANDARD, severity: 'error', raw: designOutput(DESIGN_STANDARD) },
  { check: 'design.case', compiled: DESIGN, severity: 'error', raw: design(o => { o.courseDesign.runningCase.figures = o.courseDesign.runningCase.figures.slice(0, 2) }) },
  // … and the course lesson's own checks
  { check: 'lesson.shape', compiled: LESSON, severity: 'error', raw: lesson(o => { (o.lesson as unknown as Record<string, unknown>).video = 'yes' }) },
  { check: 'lesson.title', compiled: LESSON, severity: 'error', raw: lesson(o => { o.title = 'Counting how long stock waits' }) },
  { check: 'lesson.outcomes', compiled: LESSON, severity: 'error', raw: lesson(o => { o.lesson.outcomesCovered = ['o1'] }) },
  { check: 'lesson.terms', compiled: LESSON, severity: 'error', raw: lesson(o => { section(o, 'teaching').push({ type: 'definition', term: 'working capital', text: 'Cash tied up in trading.' }) }) },
  { check: 'lesson.case', compiled: LESSON, severity: 'error', raw: lesson(o => { const b = section(o, 'worked-example')[0] as Extract<Block, { type: 'worked_example' }>; b.title = 'Inventory days at a shop'; b.scenario = b.scenario.replace('Harbour Tiles', 'A shop') }) },
  { check: 'lesson.neighbours', compiled: LESSON, severity: 'warning', raw: lesson(o => { section(o, 'where-we-are')[0] = { type: 'paragraph', text: words(60) } }) },
  { check: 'lesson.sources', compiled: LESSON, severity: 'error', raw: lesson(o => { (section(o, 'sources-used')[0] as Paragraph).text = 'The guide to ratios, for the meaning of the figure.' }) },
  { check: 'lesson.own-words', compiled: LESSON, severity: 'error', raw: lesson(o => { (section(o, 'teaching')[2] as Paragraph).text += ` ${PASSAGE.split(' ').slice(0, 26).join(' ')}` }) },
  // … and the news item's own checks
  { check: 'news.shape', compiled: NEWS, severity: 'error', raw: news(o => { (o.news as unknown as Record<string, unknown>).video = 'yes' }) },
  { check: 'news.sources', compiled: NEWS, severity: 'error', raw: news(o => { const p = o.news.sections[0].blocks[0] as Paragraph; p.text = p.text.replace(/ \[s1\]/g, '') }) },
  { check: 'news.figures', compiled: NEWS, severity: 'warning', raw: add('That is a quarter of 77 stores [s1].') },
  { check: 'news.dates', compiled: NEWS, severity: 'error', raw: add('The board met last week [s1].') },
  { check: 'news.reading', compiled: NEWS, severity: 'error', raw: news(o => { const p = o.news.sections[1].blocks[0] as Paragraph; p.text = p.text.replace('Our reading is that this', 'This') }) },
  { check: 'news.advice', compiled: NEWS, severity: 'error', raw: add('The shares look cheap [s1].') },
  { check: 'news.fairness', compiled: NEWS, severity: 'error', raw: add('The figures misled the market.') },
  { check: 'news.persons', compiled: NEWS, severity: 'error', raw: news(o => { o.news.personsNamed = [{ name: 'Jon Reed', role: 'chair' }] }) },
  { check: 'news.quotes', compiled: NEWS, severity: 'error', raw: add('The group spoke of “a small slip in one depot” [s1].') },
  { check: 'news.own-words', compiled: NEWS, severity: 'error', raw: add(`${NEWS_BRIEF_FIXTURE.sources![1].passage.split(' ').slice(0, 26).join(' ')} [s2].`) },
]
