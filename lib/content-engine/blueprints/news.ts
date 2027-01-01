// News (release D1a): the engine of the News desk. Two kinds of one form — an analysis and a brief — written from kept
// sources only. "What happened" is facts, each paragraph resting on an official source; "Our reading" is the one place for
// an opinion and says that it is ours. The gate holds an item to these rules by itself (news-gate.ts). Nothing here writes,
// reads or publishes anything: the desk that uses it comes later.
import { FORBIDDEN_PHRASES } from '../packs/house-style'
import type { Blueprint, BlueprintSection } from '../types'

export const NEWS_LIMITS = {
  eventChars: 400,
  titleChars: 110,
  /** The sources of one item. */
  sources: 12,
  cited: 10,
  /** One short quotation a source, of fewer than this many words. */
  quoteWords: 25,
  /** Words in quotation marks up to this many are a name or a term, not a quotation. */
  quotedTermWords: 4,
  persons: 8,
  personChars: 80,
  roleChars: 120,
} as const

export const NEWS_SECTION_IDS = ['what-happened', 'background', 'our-reading', 'what-it-means', 'what-to-watch', 'sources-used'] as const
/** The blocks a news item may use: it teaches no paper, sets no question and books no entry. */
export const NEWS_BLOCKS: readonly string[] = ['heading', 'paragraph', 'definition', 'table', 'key_point', 'list']
/** Set by the site under every item, never written by the AI. */
export const NEWS_CLOSING = 'Education and analysis, not investment, tax or legal advice.'

export const NEWS_ROLE = `AUDIENCE: Accountants, people who run a business and students of accounting and finance. TASK says for whom this item is above all. They are busy, exact and allergic to noise.
VOICE: A calm, precise financial editor. Plain sentences, the most important fact first, every figure with its unit and its period. No drama, no praise, no blame.
WHAT A NEWS ITEM NEVER DOES:
- Never states a fact that no source under SOURCES supports
- Never tells anyone to buy, sell, hold or avoid a share, a bond, a coin, a fund or any other investment, and never says what one is worth
- Never says or hints that a company or a person did wrong, unless an official source says so — and then it says who said it, when, and how far the matter has gone
- Never writes about a private person, and names a person only together with the public role that makes them part of the story
- Never copies the wording of a source`

export const NEWS_STYLE = `${FORBIDDEN_PHRASES}

IN A NEWS ITEM: dates are absolute ("on 3 March 2027"), never "yesterday", "this week" or "last month", and never a weekday without its date: the item is read for years. Give a company's or an authority's full name once, then its short name; the BODY-NAME RULE comes before this one.`

export const NEWS_RULES = `NEWS RULES:
1. FACTS AND SOURCES. Every fact comes from a passage under SOURCES and is cited by its own id in square brackets, like [s1]; two at one place are written [s1][s2]. A reader never sees a citation: put it after the statement it supports, and never use it as a word of the sentence (not "According to [s1], …"), so that every sentence reads whole with the citations taken out; name who said or published a thing in words. Each source is marked OFFICIAL (the company itself, a regulator, a government, a court, a stock exchange, a standard-setter) or PRESS. Every part of "what-happened" (a paragraph, a list, a table, a key point) cites at least one OFFICIAL source. A PRESS source never carries a fact alone: use it only beside an official one, or to say that a matter is being discussed there.
2. WHAT IS NOT KNOWN is said plainly ("the company has not said how …"). Never fill a gap with a guess.
3. OPINION stands in "our-reading" and nowhere else. That section opens with the words "Our reading", cites the facts it rests on, gives the strongest point against it, and says what would change it.
4. NO INVESTMENT ADVICE, in no section and in no form: no advice to buy, sell, hold or avoid, no price target, no word such as undervalued, overvalued or bargain. Say what an event means for the accounts, the cash, the risks and the people who read them.
5. FAIRNESS. A word for wrongdoing (fraud, misled, falsified, breached and the like) stands only in a sentence that cites the OFFICIAL source which used it, never in the title or the summary, and says whether it is an allegation, a finding or a judgment. When a company has answered, its answer is given beside it.
6. PERSONS. Name a person only where the story needs the name, with the role in the same sentence ("the finance director, …"). List every person named in "personsNamed", each with the role. Never write of a named person's health or family life, also when a source does.
7. QUOTATIONS. At most one short quotation from each source, of fewer than ${NEWS_LIMITS.quoteWords} words, word for word as its passage has it, in double quotation marks and cited; what is left out is shown by "…". The short quotation of rule 7 is the one exception to the rules against verbatim text below: it may repeat what a company or an authority announced, never the text of a law or a standard. Everything else is said in your own words.
8. THE DATE. "what-happened" gives the day of the event, written like 3 March 2027.
9. THE CLOSING LINE that says what this is and is not is set by the site. Do not write one.`

export function newsQualityCheck(): string {
  return `QUALITY SELF-CHECK — RUN BEFORE FINALISING OUTPUT:
1. Could a reader who sees only the title and the first paragraph say correctly what happened, to whom, when, and how much?
2. Is every figure, date and name in the text found in a cited passage, unchanged, with its unit and its period?
3. Would the company or the authority in the story call every sentence of "what-happened" accurate and fair?
4. Does "our-reading" say something an accountant did not know from the announcement alone, with its reason, and with the point against it?
5. Does "what-it-means" tell this audience what to do, check or read next in their own work, with no word of investment advice?
6. Is there a sentence that could be read as an accusation? Take it out, or tie it to the official source that says it.
If any answer is no — rewrite that part.`
}

export function newsSelfCheck(sections: readonly BlueprintSection[]): string {
  const L = NEWS_LIMITS
  return `THE AUTOMATIC CHECKS YOUR ANSWER WILL FACE:
- The answer is one JSON object with exactly the fields of the OUTPUT template; engine, promptId, promptVersion, blueprint and contentType are copied exactly.
- The title has at most ${L.titleChars} characters. The summary is 120 to 200 characters; keyTerms has 3 to 12 terms.
- "news" has exactly personsNamed, sourcesCited and sections; the sections are ${sections.map(s => s.id).join(', ')}, each once, in this order, inside its range of words.
- The only blocks are ${NEWS_BLOCKS.join(', ')}. Every block has exactly its fields, within its limits; no text contains < or >.
- Every part of "what-happened" (paragraph, list, table or key point) cites an OFFICIAL source; the section gives the day of the event.
- "our-reading" opens with "Our reading" and cites at least one source; opinion words elsewhere are flagged.
- Only sources that are given are cited, each as its own id in square brackets, never a range, a list in one bracket or round brackets; at most ${L.cited}. "sourcesCited" lists them. "sources-used" has one paragraph for each, starting with its id, saying what the item took from it and naming no title.
- A number that stands in no source is flagged.
- Words of investment advice, a word for wrongdoing beside no official source that uses such a word, a word for wrongdoing in the title or the summary, relative dates and a weekday without its date are refused.
- Every entry of "personsNamed" stands in the text, with its role in the same sentence.
- A quotation has fewer than ${L.quoteWords} words, stands in a source's passage word for word, and is the only one from that source. No longer run of a passage's words is repeated outside quotation marks.
- No internal path, no web link and no professional body name appears anywhere. No forbidden phrase appears.
- validAsAt is exactly as the RULES say. sourceSectionsCovered is an empty list.`
}

const RULES = [
  'The title says what happened, in plain words: who, and what. No question, no riddle, no exclamation mark.',
  '"summary" says in one or two sentences what happened and why it matters to this audience.',
  'Each section is a few short paragraphs; a small table is used where figures of two periods are compared.',
  'Never write an address: the site shows the sources with their links.',
]
const USED: BlueprintSection = { id: 'sources-used', title: 'Sources', purpose: 'One short paragraph for each cited source: it starts with the source id in square brackets, then says in a few words what the item took from it.', minWords: 5, maxWords: 250, requiredBlockTypes: ['paragraph'], optional: false }

export const NEWS_ANALYSIS: Blueprint = {
  id: 'news-analysis',
  version: '1.0.0',
  contentTypes: ['news-analysis'],
  purpose: 'An analysis of one event in business, accounting, tax or finance: the facts from official sources, what stands behind them, our reading said to be ours, and what it means for the reader\'s own work.',
  output: 'news',
  sections: [
    { id: 'what-happened', title: 'What happened', purpose: 'The facts, the most important first: who, what, when, how much. Every paragraph cites an official source.', minWords: 90, maxWords: 260, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'background', title: 'The background', purpose: 'What a reader must know to understand it: the rule, the earlier events, the terms. Facts only, cited.', minWords: 80, maxWords: 260, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'our-reading', title: 'Our reading', purpose: 'What we make of it, said to be ours: the reasoning step by step from the cited facts, the strongest point against it, and what would change it.', minWords: 150, maxWords: 400, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'what-it-means', title: 'What it means for you', purpose: 'What this audience can check, prepare or read in its own work. Never investment advice.', minWords: 80, maxWords: 240, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'what-to-watch', title: 'What to watch', purpose: 'The next dated steps that a source names, and what is not known yet.', minWords: 30, maxWords: 130, requiredBlockTypes: ['paragraph'], optional: false },
    USED,
  ],
  totalWords: { min: 600, max: 1200 },
  rules: RULES,
}

export const NEWS_BRIEF: Blueprint = {
  id: 'news-brief',
  version: '1.0.0',
  contentTypes: ['news-brief'],
  purpose: 'A short report of one event in business, accounting, tax or finance: what happened, from official sources, and in a few sentences why it matters, said to be our reading.',
  output: 'news',
  sections: [
    { id: 'what-happened', title: 'What happened', purpose: 'The facts, the most important first: who, what, when, how much. Every paragraph cites an official source.', minWords: 70, maxWords: 190, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'our-reading', title: 'Our reading', purpose: 'Why it matters to this audience, in a few sentences said to be ours, resting on the cited facts.', minWords: 50, maxWords: 140, requiredBlockTypes: ['paragraph'], optional: false },
    { ...USED, maxWords: 120 },
  ],
  totalWords: { min: 150, max: 400 },
  rules: RULES,
}
