// Fixtures of the course system (release A2): one course design and one
// course lesson, each a brief, its compiled prompt and a valid answer. Every
// text is invented.
import { compilePrompt, isCompiled } from '../compiler'
import type { Block, Brief, CompiledPrompt, CourseDesignOutput, LessonOutput } from '../types'

function mustCompile(brief: unknown): CompiledPrompt {
  const result = compilePrompt(brief)
  if (!isCompiled(result)) throw new Error('fixture brief did not compile')
  return result
}

export const COURSE_DESIGN_BRIEF: Brief = {
  contentType: 'course-design',
  topic: 'Working capital management for a small trading business',
  level: 'acca',
  subject: 'financial-management',
  jurisdiction: 'uk-ifrs',
  difficulty: 'intermediate',
  courseSize: 'short',
}

export const DESIGN = mustCompile(COURSE_DESIGN_BRIEF)

const TITLES = [
  'What working capital is', 'The operating cycle', 'Measuring inventory days', 'Measuring receivable days',
  'Measuring payable days', 'The cash conversion cycle', 'Ordering inventory', 'Giving credit to customers',
]
const TERMS = ['working capital', 'operating cycle', 'inventory days', 'receivable days', 'payable days', 'cash conversion cycle', 'reorder level', 'credit terms']

/** A valid design: 8 lessons in 2 chapters, 4 outcomes, 3 assessment items, one running case. */
export function designOutput(compiled: CompiledPrompt = DESIGN): CourseDesignOutput {
  return {
    engine: 'ab-content-engine',
    promptId: compiled.promptId,
    promptVersion: compiled.promptVersion,
    blueprint: compiled.blueprintId,
    contentType: compiled.brief.contentType,
    title: 'Working capital management for a small trader',
    summary: 'A course that takes a learner from what working capital is to managing inventory, customers and suppliers at one small trading business, step by step.',
    keyTerms: ['working capital', 'operating cycle', 'cash conversion cycle'],
    validAsAt: null,
    sourceSectionsCovered: [],
    courseDesign: {
      audience: 'Students and junior finance staff who can read a statement of financial position and want to manage the cash tied up in trading.',
      prerequisites: ['Reading a statement of financial position'],
      outcomes: [
        { id: 'o1', text: 'Explain what working capital is and why it matters to a trader' },
        { id: 'o2', text: 'Calculate inventory, receivable and payable days' },
        { id: 'o3', text: 'Calculate and interpret the cash conversion cycle' },
        { id: 'o4', text: 'Decide how to change an ordering or credit policy' },
      ],
      assessment: [
        { id: 'a1', kind: 'quiz', title: 'Terms and the operating cycle', outcomes: ['o1'] },
        { id: 'a2', kind: 'exercise', title: 'Work out the three ratios and the cycle', outcomes: ['o2', 'o3'] },
        { id: 'a3', kind: 'case', title: 'Advise the owner on a new credit policy', outcomes: ['o4'] },
      ],
      runningCase: {
        name: 'Harbour Tiles',
        about: 'A small business that buys floor tiles from two makers and sells them to builders on credit.',
        figures: [
          { label: 'Revenue for the year', value: '£1,200,000' },
          { label: 'Cost of sales', value: '£840,000' },
          { label: 'Inventory', value: '£140,000' },
          { label: 'Trade receivables', value: '£150,000' },
        ],
      },
      chapters: [
        { id: 'c1', title: 'Seeing the cash in trading', aim: 'See where cash is tied up and measure it.' },
        { id: 'c2', title: 'Managing each part', aim: 'Decide how to manage inventory and customers.' },
      ],
      lessons: TITLES.map((title, i) => ({
        id: `l${i + 1}`,
        chapter: i < 6 ? 'c1' : 'c2',
        title,
        aim: `Teach ${title.toLowerCase()} on the running case.`,
        outcomes: [i === 0 || i === 1 ? 'o1' : i < 5 ? 'o2' : i === 5 ? 'o3' : 'o4'],
        introduces: [TERMS[i]],
        buildsOn: i === 0 ? [] : [`l${i}`],
        searchPhrase: `${title.toLowerCase()} explained`,
        example: `Harbour Tiles: ${title.toLowerCase()} from its year-end figures.`,
      })),
      completion: 'The learner has finished every lesson, passed the quiz and handed in the exercise and the case.',
      media: 'Lessons 2 and 6 most need a video: each is a cycle that is easier to follow as a moving diagram.',
    },
  }
}

export const PASSAGE = 'Inventory days show how long goods wait before they are sold. A trader divides the inventory it holds by its cost of sales for the year and multiplies by the days in the year. A long wait ties up cash that the trader could use elsewhere, so the figure is watched month by month and compared with the same months of earlier years.'

export const COURSE_LESSON_BRIEF: Brief = {
  contentType: 'course-lesson',
  topic: 'Measuring inventory days',
  level: 'acca',
  subject: 'financial-management',
  jurisdiction: 'uk-ifrs',
  difficulty: 'intermediate',
  course: {
    title: 'Working capital management for a small trader',
    audience: 'Owners and bookkeepers of small trading businesses who want to manage cash tied up in trading.',
    prerequisites: ['Reading a simple income statement and balance sheet'],
    lessonId: 'l3',
    lessonTitle: 'Measuring inventory days',
    aim: 'Work out and read inventory days for a trader.',
    outcomes: [{ id: 'o2', text: 'Calculate inventory, receivable and payable days' }],
    introduces: ['inventory days'],
    example: 'Harbour Tiles: inventory days from its year-end figures.',
    runningCase: {
      name: 'Harbour Tiles',
      about: 'A small business that buys floor tiles from two makers and sells them to builders on credit.',
      figures: [{ label: 'Cost of sales', value: '£840,000' }, { label: 'Inventory', value: '£140,000' }],
    },
    previous: { title: 'The operating cycle', aim: 'Follow cash through buying, holding and selling.' },
    next: { title: 'Measuring receivable days', aim: 'Work out how long customers take to pay.' },
  },
  taught: [{ term: 'working capital', lesson: 'l1' }, { term: 'operating cycle', lesson: 'l2' }],
  earlier: [
    { lesson: 'l1', title: 'What working capital is', summary: 'Working capital is the cash tied up in day-to-day trading.' },
    { lesson: 'l2', title: 'The operating cycle', summary: 'Cash goes out to suppliers, waits in inventory and customers, and comes back.' },
  ],
  sources: [{ id: 's1', title: 'A guide to working capital ratios', publisher: 'An example publisher', readOn: '2026-12-01', passage: PASSAGE }],
}

export const LESSON = mustCompile(COURSE_LESSON_BRIEF)

/** n plain words that read as sentences and trip no rule. */
export function words(n: number): string {
  const stock = ['the', 'trader', 'counts', 'its', 'tiles', 'each', 'month', 'and', 'writes', 'the', 'figure', 'down', 'so', 'that', 'a', 'slow', 'line', 'shows', 'early']
  const out: string[] = []
  for (let i = 0; i < n; i++) out.push(stock[i % stock.length])
  return `${out.join(' ').replace(/^t/, 'T')}.`
}

export function section(o: LessonOutput, id: string): Block[] {
  return o.lesson.sections.find(s => s.id === id)!.blocks
}

/** A valid lesson for LESSON: seven sections inside their ranges, one new term defined, two practice questions, one source cited. */
export function lessonOutput(compiled: CompiledPrompt = LESSON): LessonOutput {
  const withSources = (compiled.brief.sources ?? []).length > 0
  const sections = [
    { id: 'where-we-are', blocks: [{ type: 'paragraph', text: `In the operating cycle lesson we followed cash out and back. ${words(50)}` }] },
    { id: 'teaching', blocks: [
      { type: 'heading', level: 2, text: 'Goods that wait' },
      { type: 'paragraph', text: `Goods wait before they are sold${withSources ? ' [s1]' : ''}. ${words(200)}` },
      { type: 'definition', term: 'Inventory days', text: 'The average number of days goods are held before they are sold.' },
      { type: 'heading', level: 2, text: 'What a long wait costs' },
      { type: 'paragraph', text: words(190) },
    ] },
    { id: 'worked-example', blocks: [{ type: 'worked_example', title: 'Inventory days at Harbour Tiles', scenario: `Harbour Tiles holds inventory of £140,000 and its cost of sales is £840,000. ${words(120)}`, steps: ['Divide inventory by cost of sales.', 'Multiply by 365.'], answer: 'About 61 days.' }] },
    { id: 'practice', blocks: [
      { type: 'check_understanding', question: `A shop holds £30,000 of goods and its cost of sales is £180,000. ${words(20)} How many days?`, answer: `About 61 days. ${words(15)}` },
      { type: 'check_understanding', question: `A stall holds £4,000 of goods and its cost of sales is £73,000. ${words(20)} How many days?`, answer: `About 20 days. ${words(15)}` },
    ] },
    { id: 'summary', blocks: [{ type: 'takeaway', points: [words(20), words(20)] }] },
    { id: 'whats-next', blocks: [{ type: 'paragraph', text: `Next comes measuring receivable days. ${words(20)}` }] },
    ...(withSources ? [{ id: 'sources-used', blocks: [{ type: 'paragraph', text: '[s1] The meaning of inventory days and how the figure is worked out.' }] }] : []),
  ]
  return {
    engine: 'ab-content-engine',
    promptId: compiled.promptId,
    promptVersion: compiled.promptVersion,
    blueprint: compiled.blueprintId,
    contentType: compiled.brief.contentType,
    title: 'Measuring inventory days',
    summary: 'How to work out inventory days for a small trader, read the figure and see what a long wait costs, worked through on one business from its year-end numbers.',
    keyTerms: ['inventory days', 'cost of sales', 'cash tied up'],
    validAsAt: null,
    sourceSectionsCovered: [],
    lesson: { outcomesCovered: ['o2'], termsDefined: ['inventory days'], sourcesCited: withSources ? ['s1'] : [], sections: sections as LessonOutput['lesson']['sections'] },
  }
}
