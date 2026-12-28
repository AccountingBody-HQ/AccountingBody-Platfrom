// Whole invented inputs and answers of the two quality checks (release B4, part a), for tests. No real course,
// source or person: the company and its figures are made up.
import { ACADEMIC_AREAS } from '../packs/academic'
import type { AcademicInput, ClaimsInput } from '../quality-checks'

export function claimsInput(): ClaimsInput {
  return {
    lessonKey: 'l3',
    title: 'Inventory days',
    sections: [
      { id: 'teaching', title: 'The teaching', text: 'Inventory days measure how long stock is held before it is sold [s1]. The measure divides inventory by the cost of sales and multiplies by the days in the period [s1]. A trader with slow stock ties up cash [s2]. Work through the steps in order.' },
      { id: 'worked-example', title: 'Worked example', text: 'Harbour Tiles holds inventory of 41,370 and its cost of sales is 251,650. Its inventory days are 41,370 ÷ 251,650 × 365 = 60 days.' },
      { id: 'summary', title: 'Summary', text: 'Most traders review their stock every month.' },
    ],
    sources: [
      { id: 's1', title: 'Working capital measures', publisher: 'An invented publisher', readOn: '2026-11-30', passage: 'Inventory days show the average time stock is held before sale. They are found by dividing inventory by cost of sales and multiplying by the number of days in the period.' },
      { id: 's2', title: 'Cash and stock', publisher: '', readOn: '2026-11-30', passage: 'Stock that sells slowly keeps cash tied up in the business.' },
      { id: 's3', title: 'A source this lesson does not cite', publisher: 'An invented publisher', readOn: '2026-11-30', passage: 'NEVER GIVEN TO THE CHECK.' },
    ],
  }
}

/**
 * A good answer to `claimsInput()`, whose sentences are numbered t1 to t4 (the teaching), t5 and t6 (the worked example)
 * and t7 (the summary, which cites nothing and which no passage speaks of).
 */
export function claimsAnswer(): { statements: { at: string; verdict: string; sources: string[]; note: string }[] } {
  return {
    statements: [
      { at: 't1', verdict: 'supported', sources: ['s1'], note: '' },
      { at: 't2', verdict: 'supported', sources: ['s1'], note: '' },
      { at: 't3', verdict: 'supported', sources: ['s2'], note: '' },
      { at: 't6', verdict: 'calculation-right', sources: [], note: '' },
      { at: 't7', verdict: 'no-source', sources: [], note: '' },
    ],
  }
}

export function academicInput(): AcademicInput {
  return {
    courseTitle: 'Working capital for a small trader',
    audience: 'Owners of small trading businesses who keep their own books.',
    level: 'Introductory',
    prerequisites: ['Read a simple balance sheet.'],
    runningCase: 'Harbour Tiles: a shop that sells tiles to builders on credit.',
    outcomes: [{ id: 'o1', text: 'Work out the three working capital ratios from a set of accounts.' }, { id: 'o2', text: 'Explain what a change in each ratio means for cash.' }],
    lessons: [
      { key: 'l1', title: 'Cash and profit are not the same', text: 'Profit is earned when a sale is made; cash arrives when the customer pays. Harbour Tiles sold 4,870 of tiles on credit in March and was paid in May.' },
      { key: 'l2', title: 'Inventory days', text: 'Inventory days measure how long stock is held. Practice: work out the inventory days of a trader with inventory of 12,460 and cost of sales of 98,300.' },
    ],
    items: [{ key: 'a1', kind: 'quiz', title: 'The three ratios', outcomes: ['o1'], questions: ['Which figure is divided by the cost of sales to find inventory days?\nA. Inventory\nB. Revenue\nC. Receivables\nD. Payables\nAnswer: A. Inventory days divide inventory by the cost of sales.'] }, { key: 'a2', kind: 'exercise', title: 'Work out the ratios for Harbour Tiles', outcomes: ['o1', 'o2'], questions: ['Work out the three ratios of Harbour Tiles.\nModel answer: inventory days 60, receivable days 45, payable days 30.\nMarks: one for each ratio.'] }],
  }
}

/** A good answer to `academicInput()`: every area once; a low score with its finding. */
export function academicAnswer(): { areas: { area: string; score: number; findings: { where: string[]; problem: string; suggestion: string }[] }[]; overall: string } {
  return {
    areas: ACADEMIC_AREAS.map(area => (area === 'assessment'
      ? { area, score: 3, findings: [{ where: ['o2'], problem: 'Only one item tests this outcome, and it is the longest.', suggestion: 'Add two quiz questions on what a change in a ratio means.' }] }
      : area === 'depth'
        ? { area, score: 4, findings: [{ where: ['l2'], problem: 'The lesson stops before seasonal stock.', suggestion: 'Add one paragraph on stock that is held for a season.' }] }
        : { area, score: 5, findings: [] })),
    overall: 'The course teaches its two outcomes in a sound order. The second outcome needs more testing before sign-off.',
  }
}
