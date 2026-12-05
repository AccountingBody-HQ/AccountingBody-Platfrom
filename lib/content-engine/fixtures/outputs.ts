// Builders for valid fixture answers, made from a compiled prompt. All text is
// invented and generated from a fixed list of neutral sentences, so the
// fixtures are deterministic and meet every word range.
import { blocksToText, countWords } from '../blocks'
import { blueprintFor, sectionsFor } from '../blueprints/index'
import type {
  Block,
  BlockType,
  CompiledPrompt,
  DocumentOutput,
  EngineOutputBase,
  ExplainerOutput,
  Question,
  QuestionSetOutput,
  ScriptOutput,
  ScriptScene,
} from '../types'

const SENTENCES = [
  'Hollin Brook Pottery records each cost in the month in which the workshop used the service.',
  'The finance team compares the meter reading with the supplier contract before the books close.',
  'A reviewer can follow the estimate because every figure is tied to a dated document.',
  'When the invoice arrives the difference is treated as a change in estimate for the new period.',
  'The opening reversal stops the same cost from being counted twice in the next period.',
  'Profit for the year would be overstated if the unbilled electricity were left out.',
  'The statement of financial position shows the amount owed as a current liability.',
  'Small differences are common because usage near the year end is estimated from patterns.',
  'Clear working papers let the owner explain each balance to the bank without delay.',
  'The matching idea links the cost to the revenue earned with the same kilns and glaze.',
  'Seasonal orders make the winter quarter busier, so the kilns draw more power in those weeks.',
  'The bookkeeper keeps a short schedule of every estimate with its source and its date.',
]

const WORDS = SENTENCES.join(' ').split(/\s+/)

/** Exactly n words of invented prose, starting at a given word, ending with a full stop. */
export function prose(n: number, start = 0): string {
  const out: string[] = []
  for (let i = 0; i < n; i++) out.push(WORDS[(start + i) % WORDS.length])
  const text = out.join(' ')
  return /[.!?]$/.test(text) ? text : text.replace(/[,;:]$/, '') + '.'
}

/** Paragraph blocks holding exactly n words, at most 140 words each. */
export function paragraphs(n: number, start = 0): Block[] {
  const blocks: Block[] = []
  let left = n
  let at = start
  while (left > 0) {
    const size = Math.min(140, left)
    blocks.push({ type: 'paragraph', text: prose(size, at) })
    left -= size
    at += size
  }
  return blocks
}

/** One small valid block of a type. */
export function sampleBlock(type: BlockType): Block {
  switch (type) {
    case 'heading': return { type: 'heading', level: 3, text: 'Matching the cost to the period' }
    case 'paragraph': return { type: 'paragraph', text: prose(20, 5) }
    case 'definition': return { type: 'definition', term: 'Accrued expense', text: 'A cost the business has used but not yet been invoiced for.' }
    case 'worked_example': return {
      type: 'worked_example',
      title: 'Hollin Brook Pottery, final month',
      scenario: 'The workshop used electricity costing £2,317.48 in its final month; the invoice arrives after the year end.',
      steps: ['Find the period in which the electricity was used.', 'Record the cost and the amount owed in that period.'],
      answer: 'An accrual of £2,317.48 at the year end.',
    }
    case 'calculation': return {
      type: 'calculation',
      title: 'Estimating the unbilled charge',
      steps: [
        { label: 'Units used', working: '18,437 - 16,902', result: '1,535 units' },
        { label: 'Charge', working: '1,535 x £1.5098', result: '£2,317.54' },
      ],
    }
    case 'journal_entry': return {
      type: 'journal_entry',
      title: 'Year-end accrual',
      narrative: 'Being electricity used in the final month and not yet invoiced.',
      lines: [
        { account: 'Electricity expense', debit: 2317.48, credit: null },
        { account: 'Accruals', debit: null, credit: 2317.48 },
      ],
    }
    case 'table': return {
      type: 'table',
      caption: 'Two ways of recording the cost',
      columns: ['Approach', 'Effect on profit'],
      rows: [['With the accrual', 'Cost in the right year'], ['Without the accrual', 'Profit overstated']],
    }
    case 'key_point': return { type: 'key_point', text: 'A cost belongs to the period in which it was used.' }
    case 'common_mistake': return { type: 'common_mistake', mistake: 'Waiting for the invoice before recording the cost.', correction: 'Record the cost when the service is used and estimate it if needed.' }
    case 'exam_tip': return { type: 'exam_tip', text: 'Read the dates in the scenario before choosing the period.' }
    case 'check_understanding': return { type: 'check_understanding', question: 'In which period does the final month electricity belong?', answer: 'In the year in which it was used.' }
    case 'takeaway': return { type: 'takeaway', points: ['Record costs when used.', 'Estimate with evidence.', 'Reverse at the start.', 'Explain every balance.'] }
    case 'list': return { type: 'list', style: 'bullet', items: ['Meter readings', 'Contract rates', 'Earlier invoices'] }
  }
}

function blockWords(blocks: Block[]): number {
  return countWords(blocksToText(blocks))
}

function envelope(compiled: CompiledPrompt, title: string): EngineOutputBase {
  return {
    engine: 'ab-content-engine',
    promptId: compiled.promptId,
    promptVersion: compiled.promptVersion,
    blueprint: compiled.blueprintId,
    contentType: compiled.brief.contentType,
    title,
    summary: 'A practical guide to recording accrued costs at a small tile maker, showing how to estimate, record and reverse an accrual at the year end.',
    keyTerms: ['accrued expense', 'matching', 'year-end estimate', 'reversal'],
    validAsAt: compiled.brief.validAsAt ?? null,
    sourceSectionsCovered: compiled.source ? compiled.source.sections.map(s => s.id) : [],
  }
}

/** A valid document answer: every section with its required blocks, at the middle of its word range. */
export function documentOutput(compiled: CompiledPrompt, title = 'Accrued costs at a small tile maker'): DocumentOutput {
  const choice = blueprintFor(compiled.brief.contentType)
  const related = compiled.brief.relatedNotes ?? []
  const sections = sectionsFor(choice)
    .filter(s => s.id !== 'related-notes' || related.length > 0)
    .map((s, i) => {
      const blocks: Block[] = s.id === 'related-notes'
        ? [{ type: 'list', style: 'bullet', items: related.map(n => `${n.title}: ${n.path}`) }]
        : s.requiredBlockTypes.map(sampleBlock)
      const target = Math.round((s.minWords + s.maxWords) / 2)
      const fill = Math.max(0, target - blockWords(blocks))
      return { id: s.id, blocks: [...blocks, ...paragraphs(fill, i * 37)] }
    })
  return { ...envelope(compiled, title), document: { sections } }
}

/** A valid explainer answer of about the given number of words. */
export function explainerOutput(compiled: CompiledPrompt, words = 650): ExplainerOutput {
  const fixed: Block[] = [
    { type: 'heading', level: 2, text: 'What this question tests' },
    sampleBlock('journal_entry'),
    sampleBlock('common_mistake'),
    sampleBlock('key_point'),
  ]
  const fill = Math.max(0, words - blockWords(fixed))
  return { ...envelope(compiled, 'Explaining an accrual for unbilled electricity'), explainer: { blocks: [...fixed, ...paragraphs(fill, 11)] } }
}

const NOUNS = ['electricity', 'gas', 'water', 'rent', 'cleaning', 'insurance', 'security', 'maintenance', 'postage', 'telephone', 'waste', 'haulage', 'glaze', 'clay', 'packaging', 'software', 'training', 'laundry', 'courier', 'audit', 'legal', 'advertising', 'parking', 'catering', 'storage']

/** A valid question-set answer with balanced answer positions. */
export function questionSetOutput(compiled: CompiledPrompt): QuestionSetOutput {
  const count = compiled.expected.questionCount ?? 10
  const big = (compiled.source?.sections ?? []).filter(s => s.words >= 40).map(s => s.id)
  const sources = big.length ? big : ['s1']
  const questions: Question[] = []
  for (let i = 0; i < count; i++) {
    const noun = NOUNS[i % NOUNS.length]
    const amount = `£${(1000 + i * 137).toLocaleString('en-GB')}.${String(10 + i).slice(-2)}`
    const correct = `Debit ${noun} expense ${amount} and credit accruals ${amount}`
    const wrong = [
      `Debit accruals ${amount} and credit ${noun} expense ${amount}`,
      `Debit prepayments ${amount} and credit ${noun} expense ${amount}`,
      `Record nothing until the ${noun} invoice arrives`,
    ]
    const position = i % 4
    const options = [...wrong]
    options.splice(position, 0, correct)
    questions.push({
      id: `q${i + 1}`,
      type: 'multiple-choice',
      questionText: `Hollin Brook Pottery used ${noun} services costing ${amount} in month ${i + 1} of its year, and the invoice arrives ${i + 3} weeks after the year end. Which entry records the ${noun} cost at the year end?`,
      options,
      correctIndex: position,
      explanation: `${prose(130, i * 13)} Remember: a ${noun} cost belongs to the period in which the business used it.`,
      writingModelAnswer: null,
      writingExplanation: null,
      caseId: null,
      primaryTopic: 'Accrued expenses',
      difficulty: 'intermediate',
      timeTargetMinutes: 2,
      points: 2,
      sourceSection: sources[i % sources.length],
    })
  }
  return { ...envelope(compiled, 'Practice questions on accrued costs'), questionSet: { questions } }
}

// ── D417: a note that is too long ────────────────────────────────────────────

const LONG_WORDS = ['ledger', 'accrual', 'invoice', 'supplier', 'period', 'expense', 'balance', 'journal', 'creditor', 'matching',
  'estimate', 'payment', 'year', 'end', 'cost', 'record', 'account', 'charge', 'month', 'statement']

/** A plain paragraph of n words, different for each seed (no two paragraphs alike). */
function longParagraph(n: number, seed: number): Block {
  const words: string[] = []
  for (let i = 0; i < n; i++) words.push(LONG_WORDS[(i * 7 + seed * 3 + Math.floor(i / 20) * seed) % LONG_WORDS.length])
  return { type: 'paragraph', text: `${words.join(' ')}.` }
}

/** A valid document answer with `extra` more words spread over its sections (D417: an answer that is too long). */
export function longDocumentOutput(compiled: CompiledPrompt, extra: number): DocumentOutput {
  const out = documentOutput(compiled)
  const per = Math.ceil(extra / out.document.sections.length)
  return {
    ...out,
    document: {
      sections: out.document.sections.map((s, i) => {
        const blocks = [...s.blocks]
        for (let left = per, k = 0; left > 0; left -= 120, k++) blocks.push(longParagraph(Math.min(120, left), i * 11 + k))
        return { ...s, blocks }
      }),
    },
  }
}

/** The scenes of a valid lesson script (MV-1, short spoken beats since MV-1b): an invented lesson on the accruals note, about 640 spoken words. */
export const SCRIPT_SCENES: ScriptScene[] = [
  {
    id: 1, purpose: 'title', layout: 'title_card', kicker: 'Financial accounting', heading: 'Recording and reversing accruals', subheading: 'How to record a cost you have used but not yet been billed for',
    elements: [],
    narration: [
      'Welcome to this lesson from Accounting Body.',
      'A business often uses a service before the supplier sends the bill.',
      'In this lesson you will learn how to record that cost in the right year,',
      'how to estimate it, and why you reverse it.',
    ],
  },
  {
    id: 2, purpose: 'concept', layout: 'definition_diagram', kicker: 'The idea', heading: 'What an accrual is', subheading: '',
    elements: [
      { cue: 1, type: 'node', title: 'Cost used', text: 'Electricity used in the final month of the year' },
      { cue: 3, type: 'arrow', title: 'No invoice yet', text: 'The supplier bills after the year end' },
      { cue: 5, type: 'node', title: 'Accrual', text: 'Record the cost and a liability now' },
    ],
    narration: [
      'An accrual records a cost in the period in which the business used the goods or the service.',
      'Picture a small pottery that runs its kilns right up to the last day of its financial year.',
      'The electricity is used in that year.',
      'But the supplier only sends the invoice a few weeks after the year end,',
      'so nothing has been posted yet.',
      'The accrual closes that gap.',
      'The business records the cost now,',
      'together with a liability for the amount it owes.',
    ],
  },
  {
    id: 3, purpose: 'comparison', layout: 'two_column_compare', kicker: 'Why it matters', heading: 'Without and with the accrual', subheading: '',
    elements: [
      { cue: 2, type: 'card', title: 'Without the accrual', text: 'Profit overstated and liabilities understated' },
      { cue: 4, type: 'card', title: 'With the accrual', text: 'The cost sits in the right year and the debt is shown' },
    ],
    narration: [
      'Why does this matter?',
      'Because without the accrual the accounts tell the wrong story.',
      'Leave it out and the profit for the year is too high,',
      'while the statement of financial position hides money the business already owes.',
      'Put it in and the cost sits in the year that used it,',
      'and the liability is there for any reader to see.',
    ],
  },
  {
    id: 4, purpose: 'list', layout: 'card_grid', kicker: 'Estimating', heading: 'Where the amount comes from', subheading: '',
    elements: [
      { cue: 2, type: 'card', title: 'Meter readings', text: 'A reading taken at the year end' },
      { cue: 4, type: 'card', title: 'Contract rates', text: 'The agreed rate for the service' },
      { cue: 6, type: 'card', title: 'Earlier invoices', text: 'The pattern of past bills' },
      { cue: 8, type: 'callout', title: 'Keep the evidence', text: 'A reviewer must be able to follow it' },
    ],
    narration: [
      'Because the invoice has not arrived, the amount is usually an estimate.',
      'There are three common places it comes from.',
      'The first is a meter reading taken at the year end,',
      'which shows exactly how much was used.',
      'The second is a contract rate,',
      'where the price of the service was agreed in advance.',
      'The third is the pattern of earlier invoices,',
      'which shows what a normal month costs.',
      'Whichever you use,',
      'the estimate should be reasonable and backed by evidence that a reviewer could follow.',
    ],
  },
  {
    id: 5, purpose: 'example', layout: 'worked_example', kicker: 'Worked example', heading: 'Hollin Brook Pottery at the year end', subheading: 'Electricity used in the final month: £2,317',
    elements: [
      { cue: 2, type: 'example_box', title: 'Step 1', text: 'Estimate from the meter reading: £2,317' },
      { cue: 3, type: 'example_box', title: 'Step 2', text: 'Debit electricity expense £2,317' },
      { cue: 5, type: 'example_box', title: 'Step 3', text: 'Credit accruals £2,317' },
      { cue: 7, type: 'callout', title: 'The result', text: 'The cost is in this year and the liability is shown' },
    ],
    narration: [
      'Let us work through an example.',
      'Hollin Brook Pottery used electricity costing two thousand three hundred and seventeen pounds in its final month.',
      'First, the amount is estimated from the meter reading at the year end: two thousand three hundred and seventeen pounds.',
      'Second, the pottery debits its electricity expense with that amount,',
      'so the cost lands in the year it was used.',
      'Third, it credits accruals with the same amount.',
      'Accruals is a liability: it shows what the pottery owes its supplier.',
      'The result is that this year carries the full cost of its electricity,',
      'and the year end balance sheet shows the debt.',
    ],
  },
  {
    id: 6, purpose: 'process', layout: 'numbered_process', kicker: 'Next period', heading: 'Reversing the accrual', subheading: '',
    elements: [
      { cue: 2, type: 'bullet', title: 'Start of next period', text: 'Reverse the accrual' },
      { cue: 4, type: 'bullet', title: 'Invoice arrives', text: 'Post it in the normal way' },
      { cue: 6, type: 'bullet', title: 'Any difference', text: 'A change in estimate for the new period' },
    ],
    narration: [
      'The accrual has done its job once the year end accounts are drawn up.',
      'Now it has to be undone.',
      'At the start of the next period,',
      'the accrual is reversed with the opposite entry.',
      'When the invoice arrives, it is posted in the normal way,',
      'and the reversal cancels out the cost already counted.',
      'If the invoice differs from the estimate,',
      'that difference is simply a change in estimate for the new period.',
    ],
  },
  {
    id: 7, purpose: 'comparison', layout: 'pros_cons', kicker: 'A common error', heading: 'What happens if you forget', subheading: '',
    elements: [
      { cue: 1, type: 'card', title: 'Reversed', text: 'Counted once' },
      { cue: 3, type: 'card', title: 'Not reversed', text: 'The cost is counted twice and next year looks worse' },
    ],
    narration: [
      'Forgetting the reversal is one of the most common errors with accruals.',
      'When the accrual is reversed, the cost is counted once,',
      'in the year that used it.',
      'When it is not, the invoice adds the same cost again,',
      'so the second year carries it twice and its profit is too low by the full amount.',
    ],
  },
  {
    id: 8, purpose: 'check', layout: 'quick_check', kicker: 'Quick check', heading: 'Test yourself', subheading: '',
    elements: [
      { cue: 1, type: 'callout', title: 'Question', text: 'The invoice arrives next year. Why reverse the accrual first?' },
      { cue: 4, type: 'card', title: 'Answer', text: 'So the cost is not counted twice' },
    ],
    narration: [
      'Time for a quick check.',
      'The electricity invoice arrives early in the new year.',
      'Why does the pottery reverse its accrual first?',
      'Take a moment to answer in your head before we go on.',
      'Because the reversal cancels the cost already counted,',
      'so when the invoice is posted the cost is counted once,',
      'in the year that used it.',
    ],
  },
  {
    id: 9, purpose: 'recap', layout: 'checklist', kicker: 'Recap', heading: 'Key points', subheading: '',
    elements: [
      { cue: 1, type: 'bullet', title: 'Record when used', text: 'The cost belongs to the period of use' },
      { cue: 3, type: 'bullet', title: 'Estimate with evidence', text: 'Meter, contract or earlier invoices' },
      { cue: 5, type: 'bullet', title: 'Reverse next period', text: 'So the invoice is not counted twice' },
      { cue: 7, type: 'bullet', title: 'Differences', text: 'Treat them as a change in estimate' },
    ],
    narration: [
      'Let us bring it together.',
      'An accrual records a cost in the period that used it,',
      'even before the invoice arrives.',
      'The amount is an estimate, from a meter reading,',
      'a contract rate or earlier invoices, and the evidence is kept.',
      'At the start of the next period the accrual is reversed,',
      'so the invoice is not counted twice.',
      'And any difference between the estimate and the invoice belongs to the new period.',
    ],
  },
]

/** A valid lesson-script answer (MV-1). */
export function scriptOutput(compiled: CompiledPrompt): ScriptOutput {
  return {
    ...envelope(compiled, 'How to record and reverse an accrual'),
    script: {
      thumbnailText: 'Accruals made simple',
      description: [
        'An accrual records a cost in the year the business used it, even when the supplier has not yet sent the invoice.',
        'In this lesson you will learn what an accrual is and why leaving one out overstates profit and hides money the business owes.',
        'You will see the three usual ways to estimate the amount, follow a worked example at a small pottery step by step, and learn why the accrual is reversed at the start of the next period.',
        'The lesson ends with the most common error, forgetting the reversal, and a short recap of the key points.',
        'It is for accounting students working towards professional exams and for anyone who prepares year end accounts for a small business.',
      ].join(' '),
      tags: ['accruals', 'accrued expenses', 'year end accounts', 'accrual journal entry', 'reversing an accrual', 'matching concept', 'financial accounting', 'bookkeeping basics', 'accounting for beginners', 'accrual estimate', 'liabilities', 'accounting lesson'],
      scenes: JSON.parse(JSON.stringify(SCRIPT_SCENES)) as ScriptScene[],
    },
  }
}
