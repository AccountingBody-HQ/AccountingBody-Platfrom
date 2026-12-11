import { describe, expect, it } from 'vitest'

// RJ-3 (D478, owner defect report with screenshots; approved D479): title-style
// heading lines without a colon become headings when body text (or another such
// heading) follows; a lead label must be written like a title, so a sentence
// that holds a colon is not shown in bold.

import { describeDescription } from '@/lib/job-display'

const kinds = (text: string) =>
  describeDescription(text).map(b => (b.kind === 'heading' ? `H:${b.text}` : b.kind === 'para' ? (b.lead ? `L:${b.lead}` : 'P') : 'list'))
const body = 'This line is ordinary body text that is clearly longer than sixty characters in total.'

describe('title-style headings (the live Zone & Co ending)', () => {
  it('each title line followed by body text, or by another title heading, is a heading', () => {
    const text = ['Benefits', body, 'Join Our Global Mission', body, 'Employment Terms', 'United States', body, 'Non-US Jurisdictions', body].join('\n')
    expect(kinds(text)).toEqual(['H:Benefits', 'P', 'H:Join Our Global Mission', 'P', 'H:Employment Terms', 'H:United States', 'P', 'H:Non-US Jurisdictions', 'P'])
  })
  it('small words may stay lower case', () => {
    expect(kinds(['Terms of Employment', body].join('\n'))).toEqual(['H:Terms of Employment', 'P'])
    expect(kinds(['Life at Zone and Our Values', body].join('\n'))).toEqual(['H:Life at Zone and Our Values', 'P'])
  })
})

describe('lines that must stay plain', () => {
  it('a short line followed by a short line, or the last line', () => {
    expect(kinds(['Cape Town', 'Short line.', 'Last Title'].join('\n'))).toEqual(['P', 'P', 'P'])
  })
  it('sentence case, punctuation, too long, too many words, lower-case start, a bullet', () => {
    for (const line of [
      'Join our global mission',
      'Hello There!',
      'Salary, Benefits',
      'A Title That Is Far Longer Than Forty Characters',
      'One Two Three Four Five Six Seven',
      'iOS Developer Team',
      '• Bullet Item',
      'United States (Remote)',
    ]) {
      expect(kinds([line, body].join('\n'))[0]).not.toMatch(/^H:/)
    }
  })
  it('a chain of title lines ending without body text stays plain', () => {
    expect(kinds(['Employment Terms', 'United States', 'Short.'].join('\n'))).toEqual(['P', 'P', 'P'])
  })
})

describe('lead labels must be written like a title', () => {
  it('title-style labels stay bold', () => {
    expect(describeDescription('Month-End Close: Own the close.')[0]).toEqual({ kind: 'para', lead: 'Month-End Close', text: 'Own the close.' })
    expect(describeDescription('Human-in-the-Loop & Approval Systems: Shipped approval flows.')[0]).toMatchObject({ lead: 'Human-in-the-Loop & Approval Systems' })
    expect(describeDescription('Terms of Use: Read them.')[0]).toMatchObject({ lead: 'Terms of Use' })
  })
  it('a sentence holding a colon is plain', () => {
    expect(describeDescription('Employment with Zone is at will: either party may end it.')[0]).toEqual({
      kind: 'para', lead: null, text: 'Employment with Zone is at will: either party may end it.',
    })
    expect(describeDescription('Key skills: Excel and SQL.')[0]).toMatchObject({ lead: null })
  })
})
