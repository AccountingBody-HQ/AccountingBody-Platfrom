// Films (C6, D2): a documentary, a news film and an analysis film, written scene by scene from texts this site has published:
// study notes and news items with their kept sources. A film shows evidence — dated events, charts, figures, short quotations — and
// each piece of it names the source it stands on. The script is checked by the gate (film-gate.ts); the maker in our private
// repository draws it. The site never renders video.
import type { Blueprint, Brief, FilmFormat, FilmMaterial } from '../types'

/** What a scene can look like. The page of sources and the end card are not among them: the site adds both. */
export const FILM_LAYOUTS = [
  'title_card', 'act_card', 'key_figure', 'timeline', 'bar_chart', 'line_chart', 'quotation',
  'card_grid', 'two_column_compare', 'numbered_process', 'definition_diagram', 'worked_example', 'checklist',
] as const
export type FilmLayout = (typeof FILM_LAYOUTS)[number]
/** The scenes that show evidence: their source stands on the screen, and what they show is held to it. */
export const EVIDENCE: readonly string[] = ['key_figure', 'timeline', 'bar_chart', 'line_chart', 'quotation']
/** How many elements a layout holds. */
export const FILM_ELEMENTS: Readonly<Record<FilmLayout, { min: number; max: number }>> = {
  title_card: { min: 0, max: 0 }, act_card: { min: 0, max: 0 }, key_figure: { min: 1, max: 3 }, timeline: { min: 3, max: 6 }, bar_chart: { min: 2, max: 6 },
  line_chart: { min: 3, max: 8 }, quotation: { min: 1, max: 1 }, card_grid: { min: 2, max: 6 }, two_column_compare: { min: 2, max: 8 },
  numbered_process: { min: 2, max: 6 }, definition_diagram: { min: 2, max: 6 }, worked_example: { min: 2, max: 7 }, checklist: { min: 2, max: 6 },
}

export interface FilmSpec {
  words: { min: number; max: number }
  scenes: { min: number; max: number }
  minutes: { min: number; max: number }
  acts: { min: number; max: number }
  /** Scenes of evidence, at the least. */
  evidence: number
  descriptionWords: { min: number; max: number }
  /** Words the published texts must hold together, so that nothing has to be spun out. */
  materialWords: number
  /** Published texts, at the least (one when it is not said) and at the most. */
  fewest?: number
  materials: number
}
export const FILMS: Readonly<Record<FilmFormat, FilmSpec>> = {
  documentary: { words: { min: 1600, max: 2900 }, scenes: { min: 20, max: 38 }, minutes: { min: 12, max: 25 }, acts: { min: 3, max: 6 }, evidence: 6, descriptionWords: { min: 120, max: 320 }, materialWords: 1300, materials: 8 },
  'news-analysis': { words: { min: 780, max: 1450 }, scenes: { min: 10, max: 18 }, minutes: { min: 6, max: 12 }, acts: { min: 0, max: 0 }, evidence: 3, descriptionWords: { min: 90, max: 260 }, materialWords: 450, materials: 1 },
  'news-brief': { words: { min: 270, max: 520 }, scenes: { min: 5, max: 9 }, minutes: { min: 2, max: 4 }, acts: { min: 0, max: 0 }, evidence: 1, descriptionWords: { min: 60, max: 200 }, materialWords: 130, materials: 1 },
  'news-round-up': { words: { min: 620, max: 1700 }, scenes: { min: 8, max: 22 }, minutes: { min: 5, max: 13 }, acts: { min: 0, max: 0 }, evidence: 3, descriptionWords: { min: 80, max: 300 }, materialWords: 300, fewest: 2, materials: 8 },
}
export const FILM_FORMATS = ['documentary', 'news-brief', 'news-analysis', 'news-round-up'] as const

export const FILM_LIMITS = {
  titleChars: 70, thumbnailWords: 4, questionWords: 18, kickerWords: 4, headingWords: 9, subheadingWords: 16, elementTitleWords: 6, elementTextWords: 14,
  quoteWords: 24, quotesFromOne: 2, lineWords: 25, lineAverage: { min: 6, max: 15 }, tags: { min: 8, max: 15 }, tagChars: 30, tagsTotalChars: 450,
  materialChars: 60_000, materialTitleChars: 300, sourceLineChars: 400, sources: 60,
} as const

export const filmSpec = (brief: Pick<Brief, 'film'>): FilmSpec => FILMS[brief.film?.format ?? 'documentary']

/** Every id a scene may name, in order, each with the line the screen shows and the published text it stands in. */
export interface FilmSource { id: string; line: string; text: string; published: boolean }
export function filmSources(materials: readonly FilmMaterial[]): FilmSource[] {
  return materials.flatMap((m): FilmSource[] => m.kind === 'note'
    ? [{ id: m.id, line: `Accounting Body study note: ${m.title}`, text: m.text, published: false }]
    : m.sources.map(s => ({ id: s.id, line: s.line, text: m.text, published: true })))
}

export const FILM_ROLE: Readonly<Record<'documentary' | 'news', string>> = {
  documentary: `AUDIENCE: Curious adults who work with money or would like to understand it: accounting and finance students, accountants, managers, business owners.
VOICE: The narrator of a fine factual documentary: calm, exact, humane, a little dry. Short spoken sentences. The narrator trusts the facts to be interesting and never raises the voice.
WHAT THE FILM NEVER DOES: adds a fact, figure, date, name, motive or scene that its material does not hold; invents a person, a conversation or a feeling; names a professional body; tells anyone to buy, sell or hold an investment; foretells a price; accuses anyone of anything; reads the screen aloud.`,
  news: `AUDIENCE: Accountants, people who run a business and students of accounting and finance. They are busy, exact and allergic to noise.
VOICE: A calm, precise financial broadcaster speaking to one intelligent viewer. The most important fact first. No drama, no praise, no blame.
WHAT THE FILM NEVER DOES: adds a fact, figure, date, name or motive that its material does not hold; names a professional body; tells anyone to buy, sell or hold an investment, or says what one is worth or will be worth; accuses anyone of anything; lets an opinion pass for a fact; reads the screen aloud.`,
}

const EVIDENCE_RULES: readonly string[] = [
  'EVIDENCE. Every scene has a "sources" list: the ids of the texts it stands on, exactly as MATERIAL names them ("s1" is a published source, "m1" one of our own study notes). A scene that shows a figure, a date or a quotation names at least one. The site prints the source under the picture; never write a source, an id or a citation in any text.',
  'Every figure and every date on the screen stands in the material of a source that its scene names, unchanged, in digits and with its unit; behind a published item, that is a sentence which cites the source. The title, the question, the thumbnail text, the description, the tags and the summary give no figure and no date that the material does not hold, in digits or in words, no comparison that it does not make ("tripled", "the largest ever"), and no word for wrongdoing or ruin. Never compute, round or compare to a new figure on the screen; where the material works a figure out itself, you may use it.',
  'key_figure: one to three figures worth remembering. "text" is the figure exactly as the material gives it ("£4.2 million", "17%"); "title" says in up to six words what it counts and when.',
  'bar_chart: two to six figures of ONE kind and ONE unit, side by side; line_chart: three to eight figures of one kind over time, the earliest first. "title" is the label or the period ("2024"), "text" is the figure and nothing else ("£1.8 billion", "12.5%", "640"), written with the same currency sign and the same unit in every element, never below zero. The heading says what is measured, the subheading in what unit and for whom. The site draws the shape from the figures: draw a chart only where the shape says something.',
  'timeline: three to six dated events in their order. "title" is the date or the year as the material gives it, "text" says in a few words what happened.',
  `quotation: one element. "text" is a quotation that stands in the material inside double quotation marks, word for word, at most ${FILM_LIMITS.quoteWords} words, without the quotation marks (the site sets them); "title" says whose words they are, by office or institution. It names the one source it comes from. Give it to the end of its thought: never leave out a "not", an "unless" or a "but" of the same sentence. Use a quotation only where the exact words matter; where the material quotes nobody, use none. It is the one exception to the rules against verbatim text below, and it never quotes a law or a standard.`,
  'EXAMPLES. A worked example is the material\'s own, with its names and figures. Never invent another one: the rule below that examples must be original means that none is ever taken from somebody else\'s book.',
]
const CRAFT_RULES: readonly string[] = [
  'Write for the ear first: the sound of this film is heard without the picture too. Say what the picture shows in a natural sentence ("In two years the bill had doubled"). Never say "as you can see", "on screen", "on the screen", "shown here", "this slide" or "in this video"; say "in this film".',
  `Speak in short beats: each narration line is ONE thought, usually 6 to 15 words and never more than ${FILM_LIMITS.lineWords}. Vary the rhythm: after a run of facts, one very short line.`,
  'Elements and beats: an element appears as the narration line with the index of its cue starts (narration[0] is spoken as the heading appears). Cues are whole numbers, from 1, in increasing order, each below the number of narration lines. A line may have no element.',
  `On-screen text is short and exact: kicker up to ${FILM_LIMITS.kickerWords} words, heading up to ${FILM_LIMITS.headingWords} words, subheading up to ${FILM_LIMITS.subheadingWords} words (or an empty text), element title up to ${FILM_LIMITS.elementTitleWords} words and element text up to ${FILM_LIMITS.elementTextWords} words. The spoken line is a full natural sentence around it, never the label word for word.`,
  'Vary the pictures: never the same layout three times in a row, and choose each layout for what its scene says. title_card and act_card have no elements.',
  'Say figures the way a person would. Every number, sum, date and symbol in the narration is written in words, with no digits and no symbols such as £, $, %, & or /. Where the exact figure stands on the screen at that moment, say it naturally ("just over four million pounds"); otherwise say it in full.',
  'Write abbreviations in capitals with no dots (IFRS, VAT, EU). Write the site as "accounting body dot com". Dates are absolute ("in March twenty twenty-seven"), never "yesterday", "this week", "last month", "last year" or "ten years ago": the film is watched for years. Inside a worked example "next month" may stand, where it is a time of the story.',
  'OUR OWN READING. A scene in which we say what we make of the facts has "reading": true, and the site writes OUR READING on it; its first line says that it is our reading. Every other scene has "reading": false and holds facts only. What a news item gives under "Our reading" is opinion and goes only into such a scene. Give the strongest point against our reading too.',
  'Keep every caveat of the material that matters, said naturally. What the material says is not known is said not to be known.',
  'Never use asterisks, < or >, quotation marks around a whole line, stage directions, or any other marks in any text.',
]
export const FILM_RULES: Readonly<Record<FilmFormat, readonly string[]>> = {
  documentary: [
    'ONE QUESTION carries the film. "question" states it in plain words that a stranger would want answered ("Why do healthy companies run out of cash?"). Every act brings the answer closer, by facts of the material, and the last scene gives the answer in a sentence or two.',
    'Scene 1 is the title card: a concrete moment, a figure or a puzzle from the material that makes a viewer stay, then the question, spoken in its last line: the site shows it at that moment, so its subheading stays empty. No welcome, no name of the site, no "in this film we will".',
    'The film has three to six ACTS. Each act opens with an act_card: its kicker is "Part one", "Part two" and so on; its heading is the act\'s name, up to nine words, which is also a chapter of the video; its one to three lines say what changes now. Every act has at least two scenes after its card and ends on a line that pulls into the next one. Tell causes and consequences, not a list of topics: "and so" and "but", never "and then".',
    'Explain each special term once, in passing, the moment the story needs it, with an ordinary example.',
    'The last scene (layout "checklist") returns to the opening, answers the question, and leaves two to four things worth keeping. No farewell and no request to subscribe: the site adds the sources and an end card.',
  ],
  'news-analysis': [
    '"question" is the one question an accountant would ask about this event ("What does the change do to next year\'s accounts?"); the film answers it.',
    'Scene 1 is the title card and says what happened in its first two lines: who, what, when, how much; its last line asks the question, which the site shows at that moment, so its subheading stays empty. No welcome.',
    'Then: the facts and their evidence; the background a viewer needs; what most reports leave out, the technical point, explained slowly with a figure from the material; our reading, at least one scene marked as such; what it means for the viewer\'s own work.',
    'The last scene (layout "checklist") says what to watch next, with the dates that the material names, and what is not known yet. No farewell: the site adds the sources, the line that this is education and not advice, and an end card.',
  ],
  'news-brief': [
    '"question" is the one question this news raises for the viewer; the film answers it.',
    'Scene 1 is the title card and says what happened in its first two lines: who, what, when, how much; its last line asks the question, which the site shows at that moment, so its subheading stays empty. No welcome.',
    'Then the facts with their evidence, then why it matters: one scene of our reading, marked as such.',
    'The last scene (layout "checklist") leaves two or three things to check or to watch. No farewell: the site adds the sources, the line that this is education and not advice, and an end card.',
  ],
  // D2, section 8 of the blueprint: several news items in one film, which is the podcast's round-up too.
  'news-round-up': [
    'EVERY item of MATERIAL is told, each once and each in its own scenes, the weightiest for an accountant first. None is left out, and two items are never mixed in one scene of evidence.',
    '"question" is the one question these items raise together for somebody who keeps or checks accounts; the film answers it. Where they have nothing in common, it asks what the listener has to do about them; never make up a common cause.',
    'Scene 1 is the title card: its first lines name the two or three weightiest items with one fact each; its last line asks the question, which the site shows at that moment, so its subheading stays empty. No welcome, and no word such as "this week" or "today": the film is found for years, so each item is told with its own date.',
    'Each item has two to four scenes: what happened (who, what, when, how much) with its evidence, then what it means for the listener\'s work, in plain words. The first line of each item turns to it in one short sentence, so that a listener hears that a new item begins.',
    'At least one scene is our reading, marked as such: what these items say when they are laid side by side, or why the weightiest matters, with the strongest point against it.',
    'The last scene (layout "checklist") leaves one thing to check or to watch for each item, up to six. No farewell: the site adds the sources, the line that this is education and not advice, and an end card.',
  ],
}
export const filmRules = (format: FilmFormat): readonly string[] => [...FILM_RULES[format], ...EVIDENCE_RULES, ...CRAFT_RULES,
  `The title is the video's title: up to ${FILM_LIMITS.titleChars} characters, plain and exact, a promise the film keeps; never a riddle and never in capitals. thumbnailText is 1 to ${FILM_LIMITS.thumbnailWords} words. The description is ${FILMS[format].descriptionWords.min} to ${FILMS[format].descriptionWords.max} words of plain sentences: what the film tells, and for whom, with no links and no list of sources (the site adds both). tags are ${FILM_LIMITS.tags.min} to ${FILM_LIMITS.tags.max} search phrases, each up to ${FILM_LIMITS.tagChars} characters.`]

export const FILM_PURPOSE: Readonly<Record<FilmFormat, string>> = {
  documentary: 'A factual film of twelve to twenty-five minutes that follows one question through acts, told only from texts this site has published, with its evidence and its sources on the screen.',
  'news-analysis': 'A film of six to twelve minutes on one published news analysis: what happened, what stands behind it, the technical point most reports leave out, our reading said to be ours, and what to watch.',
  'news-brief': 'A film of two to four minutes on one published news item: what happened, with its sources, and why it matters.',
  'news-round-up': 'A film of five to thirteen minutes on several published news items, one after the other: what happened, with its sources, what each means for the listener\'s work, and what they say together. Its sound is the round-up of the podcast.',
}
export const DOCUMENTARY: Blueprint = { id: 'documentary-script', version: '1.0.0', contentTypes: ['documentary-script'], purpose: FILM_PURPOSE.documentary, output: 'film', sections: [], totalWords: FILMS.documentary.words, rules: [...filmRules('documentary')] }
export const NEWS_FILM: Blueprint = { id: 'news-film-script', version: '1.0.0', contentTypes: ['news-film-script'], purpose: FILM_PURPOSE['news-analysis'], output: 'film', sections: [], totalWords: FILMS['news-analysis'].words, rules: [...filmRules('news-analysis')] }

export function filmQualityCheck(format: FilmFormat): string {
  const documentary = format === 'documentary'
  return `QUALITY SELF-CHECK — RUN BEFORE FINALISING OUTPUT:
1. Take each scene in turn: does every fact, figure, date and name stand in the material of a source the scene names, and is nothing added?
2. ${documentary ? 'Does the first half minute make a stranger want the answer, and does the last scene give it?' : format === 'news-round-up' ? 'Is every item of MATERIAL told, each in its own scenes, and does a listener hear where the next one begins?' : 'Could somebody who hears only the first scene say correctly what happened, to whom, when and how much?'}
3. ${documentary ? 'Could two acts change places without harm? Then it is a list and not a story: rebuild it.' : 'Does the film say something an accountant did not know from the announcement alone, and is it said to be our reading?'}
4. Read every line aloud in your head: is it speech, one thought at a time, with a short line now and then?
5. Would somebody who only listens follow every figure and every step?
6. Does each chart show ONE kind of figure in ONE unit, and does its shape say something that the words alone would not?
7. Is there a line that could be heard as an accusation or as advice on an investment? Take it out.
If any answer is no — rewrite that part.`
}

export function filmSelfCheck(format: FilmFormat): string {
  const S = FILMS[format], L = FILM_LIMITS
  return `THE AUTOMATIC CHECKS YOUR ANSWER WILL FACE:
- The answer is one JSON object with exactly the fields of the OUTPUT template; engine, promptId, promptVersion, blueprint and contentType are copied exactly.
- The title is at most ${L.titleChars} characters; the summary is 120 to 200 characters; keyTerms has 3 to 12 terms; "question" has at most ${L.questionWords} words and ends with a question mark.
- The number of scenes and the words of narration are inside the ranges in STRUCTURE; scene ids run 1, 2, 3 … in order.
- Scene 1 is the only title_card; the last scene is a checklist${format === 'documentary' ? `; there are ${S.acts.min} to ${S.acts.max} act cards, the first of them scene 2 or 3, each followed by at least two scenes of its act` : '; there is no act_card; at least one scene has "reading": true'}.
- At least ${S.evidence} ${S.evidence === 1 ? 'scene is' : 'scenes are'} evidence (${EVIDENCE.join(', ')}); no layout stands three times in a row; each layout holds its number of elements.
${format === 'news-round-up' ? '- Every item of MATERIAL is named by a scene: at least one of its sources stands in a "sources" list.\n' : ''}- Every scene has exactly its fields; "sources" lists only ids that MATERIAL gives; every scene of evidence names at least one.
- Every figure and date on the screen stands in the material of a source that its scene names, counts the same thing there (pounds, per cent, days) and is written in digits. The title, the question, the thumbnail text, the description, the tags and the summary are held to the material too. The figures of a chart are of one unit and not below zero.
- A figure in words is held to the material like one in digits; so are "up" and "down", days and weeks, and a comparison in words.
- A quotation stands in the material inside quotation marks, word for word, with no "not", "unless" or "but" of its sentence left out; at most ${L.quotesFromOne} scenes quote one source, and the narrator reads out no longer passage.
- Every element has exactly cue, title and text; cues rise from 1 and each is below the scene's number of narration lines.
- Every on-screen text is inside its word limit; every narration line has 1 to ${L.lineWords} words (lines average ${L.lineAverage.min} to ${L.lineAverage.max}), with no digits, no symbols and no dotted abbreviations.
- No line says "as you can see", "on screen", "this slide" or "in this video"; none says "yesterday", "this week", "last month" or "last year".
- An opinion outside a scene of our reading, advice on an investment, a price foretold, and a word for wrongdoing that the material does not use of that very company are refused; so is a word on a person\'s health or family.
- The description is ${S.descriptionWords.min} to ${S.descriptionWords.max} words with no links; tags are ${L.tags.min} to ${L.tags.max} phrases of at most ${L.tagChars} characters.
- No text contains asterisks, < or >, a web link or an internal path. No professional body name appears anywhere. No forbidden phrase appears.
- validAsAt is exactly as the RULES say. sourceSectionsCovered is an empty list.`
}
