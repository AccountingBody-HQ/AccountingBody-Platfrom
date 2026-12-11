import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// RJ-2 (D475 plan, D476 approval): the job description gets its shape back —
// short heading lines become small headings, bullet lines one list, and a
// "Label: text" line shows its label in bold. Narrow on purpose: a line that
// matches no rule stays a plain paragraph, exactly as before.

import { describeDescription } from '@/lib/job-display'
import { normalise } from '@/lib/ingestion/normalise'
import { makeProvider } from '@/lib/test-helpers/provider-fixture'

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const para = (text: string, lead: string | null = null) => ({ kind: 'para', lead, text })

describe('describeDescription', () => {
  it('plain prose is unchanged: one paragraph per line, blank lines skipped', () => {
    expect(describeDescription('First line.\n\n  Second line.  \n')).toEqual([para('First line.'), para('Second line.')])
    expect(describeDescription('')).toEqual([])
  })
  it('short lines ending in ":" become headings without the colon', () => {
    expect(describeDescription("About the Job:\nWhat You'll Do:\nPreferred Qualifications (Bonus Points):")).toEqual([
      { kind: 'heading', text: 'About the Job' },
      { kind: 'heading', text: "What You'll Do" },
      { kind: 'heading', text: 'Preferred Qualifications (Bonus Points)' },
    ])
  })
  it('common heading words on their own line are headings, with or without a colon, any case', () => {
    expect(describeDescription('Responsibilities\nREQUIREMENTS:\nWhat you’ll do\nBenefits')).toEqual([
      { kind: 'heading', text: 'Responsibilities' },
      { kind: 'heading', text: 'REQUIREMENTS' },
      { kind: 'heading', text: 'What you’ll do' },
      { kind: 'heading', text: 'Benefits' },
    ])
  })
  it('is not fooled: sentences, long lines, a colon inside, numbers only, other short lines', () => {
    const lines = [
      'We offer the following. Apply now:',
      'A very long line that ends with a colon but is far longer than any real heading would be:',
      'Note: hours are 9:00 to 17:00:',
      '2026:',
      'Cape Town',
      'Experience',
    ]
    const out = describeDescription(lines.join('\n'))
    expect(out.map(b => b.kind)).toEqual(['para', 'para', 'para', 'para', 'para', 'heading'])
    expect(out[2]).toEqual(para('hours are 9:00 to 17:00:', 'Note'))
  })
  it('bullet lines in a row form one list; a gap line ends it', () => {
    expect(describeDescription('• Close\n- Report\n* Present\nThen prose.\n– Again')).toEqual([
      { kind: 'list', items: [{ lead: null, text: 'Close' }, { lead: null, text: 'Report' }, { lead: null, text: 'Present' }] },
      para('Then prose.'),
      { kind: 'list', items: [{ lead: null, text: 'Again' }] },
    ])
  })
  it('a bullet needs a space after it, so "-5%" or "*Note" stay prose', () => {
    expect(describeDescription('-5% on last year\n*Note this')).toEqual([para('-5% on last year'), para('*Note this')])
  })
  it('lead labels: short capitalised label before ": " is bold; others stay plain', () => {
    expect(describeDescription('Month-End Close: Own the close calendar.')).toEqual([para('Own the close calendar.', 'Month-End Close')])
    expect(describeDescription('• Experience: 4+ years in accounting.')).toEqual([
      { kind: 'list', items: [{ lead: 'Experience', text: '4+ years in accounting.' }] },
    ])
    expect(describeDescription('https://example.com/jobs')).toEqual([para('https://example.com/jobs')])
    expect(describeDescription('lower case: not a label')).toEqual([para('lower case: not a label')])
    expect(describeDescription('Mr. Smith: not a label')).toEqual([para('Mr. Smith: not a label')])
    expect(describeDescription('One two three four five six seven eight: too many words')).toEqual([para('One two three four five six seven eight: too many words')])
    expect(describeDescription('Label:no space after colon')).toEqual([para('Label:no space after colon')])
  })
  it('every character of the text is kept (only a heading colon and the bullet mark go)', () => {
    const text = "About the Job:\nMonth-End Close: Own the close.\n• Reconcile: balance sheets\nPlain line."
    const back = describeDescription(text).flatMap(b =>
      b.kind === 'heading' ? [b.text + ':'] : b.kind === 'list' ? b.items.map(i => '• ' + (i.lead ? i.lead + ': ' : '') + i.text) : [(b.lead ? b.lead + ': ' : '') + b.text])
    expect(back.join('\n')).toBe(text)
  })
})

describe('the importer keeps list bullets for new jobs', () => {
  const provider = makeProvider({ field_mapping: { title: 'title', company_name: 'company_name', location_text: 'location_text', description: 'description', application_url: 'application_url' } })
  const run = (description: string) =>
    normalise({ title: 'Management Accountant', company_name: 'Acme Corp', location_text: 'London, UK', description, application_url: 'https://example.com/a' }, provider)
  it('an HTML list becomes bullet lines that the page shows as a list', () => {
    const job = run('<p>Responsibilities:</p><ul><li class="x">Prepare <strong>management</strong> accounts</li><li>Reconcile balance sheets</li></ul>')
    expect(describeDescription(job.description)).toEqual([
      { kind: 'heading', text: 'Responsibilities' },
      { kind: 'list', items: [{ lead: null, text: 'Prepare management accounts' }, { lead: null, text: 'Reconcile balance sheets' }] },
    ])
  })
  it('a description without a list is stored exactly as before', () => {
    expect(run('<p>Own the ledgers.</p><p>Report monthly.</p>').description).toBe('Own the ledgers.\n Report monthly.')
  })
})

describe('the job page source', () => {
  const src = read('app/jobs/[slug]/page.tsx')
  it('renders the description blocks: heading, list, paragraph with an optional bold label', () => {
    expect(src).toContain('const blocks = describeDescription(bodyText)')
    expect(src).toContain('<h3 key={i} className="pt-3 font-semibold text-[17px] leading-snug text-navy-950">{block.text}</h3>')
    expect(src).toContain('<ul key={i} className="list-disc pl-5 space-y-2 marker:text-slate-500">')
    expect(src).toContain('<strong className="font-semibold text-navy-950">{item.lead}:</strong> {item.text}')
    expect(src).not.toContain('paragraphs.map(')
  })
  it('the job data for Google is built as before (structured-data.tsx unchanged)', () => {
    expect(read('app/jobs/[slug]/structured-data.tsx')).not.toContain('describeDescription')
  })
})
