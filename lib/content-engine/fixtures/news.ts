// A news item that passes, for the tests of release D1a. The company, the authority and every figure are invented.
import type { Brief, NewsOutput } from '../types'
import type { CompiledPrompt } from '../types'

export const NEWS_BRIEF_FIXTURE: Brief = {
  contentType: 'news-brief',
  topic: 'A retailer corrects its half-year figures',
  level: 'acca',
  subject: 'financial-accounting',
  jurisdiction: 'uk-ifrs',
  news: { event: 'Harrow Lane Stores plc corrected the stock figure of its half-year report.', happenedOn: '2026-12-03', audience: 'Accountants who close the books of a trading company.', kinds: ['official', 'press'] },
  sources: [
    { id: 's1', title: 'Correction to the half-year report', publisher: 'Harrow Lane Stores plc', readOn: '2026-12-04', passage: 'On 3 December 2026 Harrow Lane Stores plc announced a correction to its half-year report for the 26 weeks to 26 September 2026. Inventory was overstated by £4.2 million because goods in transit were counted twice. Profit before tax for the period falls from £18.6 million to £14.4 million. The finance director, Mara Holt, said the group had "changed the way it closes its warehouses" at the period end. The full-year report will be published on 14 April 2027.' },
    { id: 's2', title: 'Stores group cuts profit', publisher: 'The Daily Ledger', readOn: '2026-12-04', passage: 'Shares in the group fell after the announcement, and several commentators asked why the count had not been checked against the carrier\'s records before the half-year report was approved by the board.' },
  ],
}

export function newsOutput(c: CompiledPrompt): NewsOutput {
  return {
    engine: 'ab-content-engine', promptId: c.promptId, promptVersion: c.promptVersion, blueprint: 'news-brief', contentType: 'news-brief',
    title: 'Harrow Lane Stores corrects its half-year stock figure by £4.2 million',
    summary: 'Harrow Lane Stores has corrected its half-year report: goods on the road were counted twice, and the profit falls. The cut-off test matters.',
    keyTerms: ['inventory', 'cut-off', 'goods in transit'], validAsAt: null, sourceSectionsCovered: [],
    news: {
      personsNamed: [{ name: 'Mara Holt', role: 'finance director' }],
      sourcesCited: ['s1', 's2'],
      sections: [
        { id: 'what-happened', blocks: [
          { type: 'paragraph', text: 'Harrow Lane Stores plc told the market on 3 December 2026 that the inventory in its half-year report was too high by £4.2 million [s1]. Stock that was still with the carrier had been included twice: once in the warehouse count and once as goods in transit [s1].' },
          { type: 'paragraph', text: 'The correction takes profit before tax for the 26 weeks from £18.6 million down to £14.4 million [s1]. The finance director, Mara Holt, said the group had "changed the way it closes its warehouses" [s1]. The accounts for the whole year are due on 14 April 2027 [s1].' },
        ] },
        { id: 'our-reading', blocks: [
          { type: 'paragraph', text: 'Our reading is that this is a cut-off error and not a question of value: the goods existed, and they were counted at two places on one day [s1]. The press asks why nobody compared the count with the carrier\'s papers [s2]. That is the test which finds it: take the last deliveries before the period end and follow each one to a single line of the stock list. What would change our reading is a second correction for an earlier period.' },
        ] },
        { id: 'sources-used', blocks: [
          { type: 'paragraph', text: '[s1] The correction, its cause, the figures and the dates.' },
          { type: 'paragraph', text: '[s2] The question about the carrier\'s papers.' },
        ] },
      ],
    },
  }
}

/** The same item with nobody named: it passes without a word from the gate. */
export function quietNews(c: CompiledPrompt): NewsOutput {
  const o = newsOutput(c), p = o.news.sections[0].blocks[1] as { text: string }
  p.text = p.text.replace('The finance director, Mara Holt, said', 'The finance director said'); o.news.personsNamed = []
  return o
}
