// Podcast episode (C4): a published study note retold as a conversation of two voices, written for the ear. The script is
// checked by the gate like every other answer. The maker in our private repository checks again what a voice can say and that both
// voices speak (a line of at most 32 words, a run of at most 110); the site never makes the sound.
import type { Blueprint } from '../types'

/** Who speaks: the host asks for the listener, the guest knows the subject. The voices are chosen in the Studio. */
export const EPISODE_SPEAKERS = ['host', 'guest'] as const
export type EpisodeSpeaker = (typeof EPISODE_SPEAKERS)[number]

export const EPISODE_LIMITS = {
  titleChars: 70,
  parts: { min: 3, max: 8 },
  partTitleChars: 60,
  /** Words of one line: one breath. */
  lineWords: 32,
  lineAverage: { min: 6, max: 18 },
  /** Words one voice may say before the other is heard. */
  runWords: 90,
  words: { min: 700, max: 1300 },
  descriptionWords: { min: 60, max: 250 },
  tags: { min: 5, max: 15 },
  tagChars: 30,
} as const

export const EPISODE_ROLE = `AUDIENCE: Accounting and finance students, practising accountants, finance managers and business owners who listen while they travel, walk or work.
VOICE: Two people in a real conversation. The HOST is curious and stands for the listener: asks the plain question, says what is unclear, sums up. The GUEST knows the subject and explains it warmly and exactly, never like a book read out. Both are calm, friendly and precise.
WHAT THE EPISODE NEVER DOES: names a professional body; adds a fact, figure, rule or claim that is not in the source note; gives the voices a name, a job, a life or an experience of their own; pretends that a listener called or wrote.`

export const PODCAST_EPISODE: Blueprint = {
  id: 'podcast-episode',
  version: '1.0.0',
  contentTypes: ['podcast-episode'],
  purpose: 'A podcast episode made from one published study note: a conversation of two voices that teaches the note to somebody who only listens.',
  output: 'episode',
  sections: [],
  totalWords: EPISODE_LIMITS.words,
  rules: [
    'Teach the source note as a conversation. Use only its facts, figures and examples: you may re-phrase for speech, re-order for listening and add plain-English framing, but never add a fact, figure, rule or claim.',
    'The first part opens with a scene, a question or a surprise from the note that makes somebody want to stay, and says in a line what the listener will take away. "Welcome to Accounting Body." may stand in it, once.',
    'It is a real conversation: the host asks what a listener would ask, objects, guesses wrong once, and the very next line, in the same part, says that the guess is wrong and gives the right answer; the guest answers the question that was asked. Never two people reading one text in turns, and never "Great question".',
    `The voices change often: nobody speaks more than about ${EPISODE_LIMITS.runWords} words before the other is heard. A short reaction ("Lost. That is the word that matters.") is a line of its own. Such reactions, signposts, a figure said again and the reminder in the last part are wanted here: the rules below against sentences with nothing new, against announcing and against a closing list do not touch them.`,
    `One line is one breath: usually 6 to 18 words, never more than ${EPISODE_LIMITS.lineWords}. The same speaker may have two or three lines in a row.`,
    'There is no picture. Describe what a reader would see in a table, say the key figure twice in different words, and signpost: "Two things follow. First …". Never say "as you can see", "on screen", "on the screen", "shown here", "this slide" or "in this video"; say "in this episode".',
    'Walk through one example from the note with its figures, slowly: the host repeats each figure or asks what it means before the next one comes.',
    'Say figures the way a person would. In the lines, every number, sum, date and symbol is written in words, with no digits and no symbols such as £, $, %, & or /. Write abbreviations in capitals with no dots (IFRS, IAS, VAT, EU), and the site as "accounting body dot com".',
    'Keep the meaning of a caveat in the note, but say it naturally: "(as of 2026 — verify with official sources)" becomes "as of twenty twenty-six; rates can change, so check the current figure". Say every date and caveat that other rules ask for in this spoken form, never in brackets.',
    'The last part gives the two or three things to remember, in the host\'s words, and ends there: the site adds the closing words about the voices and the note. No farewell, no "see you next time", no request to subscribe.',
    `Each part has a title of at most ${EPISODE_LIMITS.partTitleChars} characters: it is a chapter in the podcast app, so it says what the part is about ("What counts as a breach"), not "Part 2".`,
    `The title is the episode's title: up to ${EPISODE_LIMITS.titleChars} characters. The description is ${EPISODE_LIMITS.descriptionWords.min} to ${EPISODE_LIMITS.descriptionWords.max} words of plain sentences saying what the episode answers and for whom, with no links (the site adds them). tags are ${EPISODE_LIMITS.tags.min} to ${EPISODE_LIMITS.tags.max} search phrases, each up to ${EPISODE_LIMITS.tagChars} characters.`,
    'Never use asterisks, < or >, or any other marks in any text; no stage directions such as (laughs).',
  ],
}
