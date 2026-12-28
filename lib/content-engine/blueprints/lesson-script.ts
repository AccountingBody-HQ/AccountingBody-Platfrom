// Lesson script (MV-1, D419): a published study note retold as a spoken
// lesson, scene by scene, for one video that is also a podcast episode. The
// script is checked by the gate like every other answer; the Content Studio
// then fills the fixed production prompt from it. The site never renders video.
import type { Blueprint, Brief } from '../types'

/** The layouts a scene can use. The end card is not one of them: the site adds it. */
export const SCRIPT_LAYOUTS = [
  'title_card',
  'definition_diagram',
  'card_grid',
  'two_column_compare',
  'pros_cons',
  'numbered_process',
  'checklist',
  'worked_example',
  'quick_check',
] as const
export type ScriptLayout = (typeof SCRIPT_LAYOUTS)[number]

export const SCRIPT_PURPOSES = ['title', 'concept', 'diagram', 'list', 'comparison', 'process', 'example', 'check', 'recap'] as const
export type ScriptPurpose = (typeof SCRIPT_PURPOSES)[number]

export const SCRIPT_ELEMENT_TYPES = ['card', 'node', 'arrow', 'bullet', 'callout', 'example_box'] as const
export type ScriptElementType = (typeof SCRIPT_ELEMENT_TYPES)[number]

export const VIDEO_LENGTH_IDS = ['short', 'standard', 'deep', 'upright'] as const
export type VideoLength = (typeof VIDEO_LENGTH_IDS)[number]

export interface VideoLengthSpec {
  /** Spoken words of narration (the gate counts the narration only). */
  words: { min: number; max: number }
  scenes: { min: number; max: number }
  /** Spoken minutes, for the prompt and the screen. */
  minutes: { min: number; max: number }
}

/** About 160 spoken words a minute at the kit's calm pace, about 128 with the pauses (MV-1b, D428). */
export const VIDEO_LENGTHS: Readonly<Record<VideoLength, VideoLengthSpec>> = {
  short: { words: { min: 130, max: 380 }, scenes: { min: 5, max: 8 }, minutes: { min: 1, max: 3 } },
  standard: { words: { min: 500, max: 880 }, scenes: { min: 8, max: 13 }, minutes: { min: 4, max: 7 } },
  deep: { words: { min: 1000, max: 1500 }, scenes: { min: 11, max: 18 }, minutes: { min: 8, max: 12 } },
  // C3: a short for phones, upright, at most sixty seconds with its end card.
  upright: { words: { min: 50, max: 100 }, scenes: { min: 3, max: 5 }, minutes: { min: 1, max: 1 } },
}

/** Hard limits of the on-screen text and the narration (the gate refuses more). */
export const SCRIPT_LIMITS = {
  titleChars: 70,
  thumbnailWords: 4,
  kickerWords: 4,
  headingWords: 8,
  subheadingWords: 14,
  elementTitleWords: 5,
  elementTextWords: 14,
  elementsPerScene: 8,
  lineWords: 25,
  /** The average spoken beat (MV-1b): short, like a teacher talking. */
  lineAverage: { min: 6, max: 14 },
  descriptionWords: { min: 120, max: 300 },
  tags: { min: 10, max: 15 },
  tagChars: 30,
  /** YouTube refuses more than 500 characters of tags; this keeps a margin. */
  tagsTotalChars: 450,
} as const

/** What fits a phone held upright (C3): fewer parts on a screen, a first line that is over in about five seconds, a shorter description. */
export const UPRIGHT_LIMITS = { elementsPerScene: 4, hookWords: 12, descriptionWords: { min: 30, max: 120 } } as const
export const isUpright = (brief: Pick<Brief, 'videoLength'>): boolean => brief.videoLength === 'upright'

/** The length of a lesson script's brief (standard when not given). */
export function videoLengthOf(brief: Pick<Brief, 'videoLength'>): VideoLengthSpec {
  return VIDEO_LENGTHS[brief.videoLength ?? 'standard']
}

/** The writer of a lesson script (MV-1b, D428): a teacher talking, not the written-guide voice of the notes. */
export const SCRIPT_ROLE = `AUDIENCE: Accounting and finance students at every level, and practising accountants, finance managers and business owners who want a clear explanation.
VOICE: A warm, expert accounting teacher talking to ONE learner, the way the best online instructors speak: calm, clear, friendly and precise. You are speaking, not writing. The listener hears every word once, at speaking pace, so every line must be easy to follow by ear.
WHAT THE LESSON NEVER DOES: names a professional body; adds a fact, figure, rule or claim that is not in the source note; reads the screen aloud; sounds like a document read out.`

/** The rules of a lesson that an upright short does not have: its welcome, its order, its check, its recap, its visual words. */
const LESSON_ONLY = [/^Teach the source note as a spoken lesson/, /^Give every scene a teacher's shape/, /^Scene 1 is the title card/, /^Between the first and the last scene/, /^Just before the recap/, /^Never read the screen/, /^The title is the video and podcast/, /^Write for the ear first/, /^On-screen text is short and exact/]
export const UPRIGHT_PURPOSE = 'A spoken short for phones made from one published study note, scene by scene, with the exact on-screen text and the narration line for every item, for one video held upright.'
const UPRIGHT_RULES: readonly string[] = [
  'Use only the facts, figures and examples of the source note: you may re-phrase for speech and add plain-English framing, but never add a fact, figure, rule or claim.',
  'This is a SHORT for phones: one idea, held upright, at most sixty seconds. Take the single sharpest point of the note, the one that surprises or that learners get wrong, and nothing else.',
  `Scene 1 is the hook (purpose "title", layout "title_card") with no elements: its heading is the question or the claim that makes a learner stop, and its first narration line says it in at most ${UPRIGHT_LIMITS.hookWords} words. No welcome, no name of the site, no "in this lesson".`,
  'The scenes after it answer the hook at once and show why, one step at a time: the answer first, then the reason or the example with its figures from the note. The last scene ends on the line worth remembering. No recap and no farewell: the site adds an end card.',
  'Write for the ear all the same: every line must make complete sense to somebody who only listens. Never say "as you can see", "on screen", "on the screen", "shown here", "this slide" or "in this video".',
  `On-screen text is short and exact: kicker up to ${SCRIPT_LIMITS.kickerWords} words, heading up to ${SCRIPT_LIMITS.headingWords} words, subheading an empty text, element title up to ${SCRIPT_LIMITS.elementTitleWords} words and element text up to ${SCRIPT_LIMITS.elementTextWords} words. It shows figures exactly as the note gives them (£2,317, 20%).`,
  `At most ${UPRIGHT_LIMITS.elementsPerScene} elements in a scene, each read on a phone in two seconds: two to six words are usual. The video shows every spoken line as a caption while it is said, so an element adds a label or a figure and never repeats its line.`,
  `The title is the video's title: up to 70 characters, plain and exact, never a promise the short does not keep. The description is ${UPRIGHT_LIMITS.descriptionWords.min} to ${UPRIGHT_LIMITS.descriptionWords.max} words of plain sentences, with no links (the site adds them). thumbnailText is 1 to 4 words. tags are 10 to 15 search phrases a learner would type, each up to 30 characters.`,
]
/** The rules a script of this length is written by. */
export function scriptRulesOf(brief: Pick<Brief, 'videoLength'>): readonly string[] {
  return isUpright(brief) ? [...UPRIGHT_RULES, ...LESSON_SCRIPT.rules.filter(r => !LESSON_ONLY.some(p => p.test(r))).map(r => r.replace(', "Let\'s recap."', ''))] : LESSON_SCRIPT.rules
}

export const LESSON_SCRIPT: Blueprint = {
  id: 'lesson-script',
  version: '1.0.0',
  contentTypes: ['lesson-script'],
  purpose: 'A spoken lesson made from one published study note, scene by scene, with the exact on-screen text and the narration line for every item, for one video that is also a podcast episode.',
  output: 'script',
  sections: [],
  totalWords: VIDEO_LENGTHS.standard.words,
  rules: [
    'Teach the source note as a spoken lesson. Use only its facts, figures and examples: you may re-phrase for speech, re-order for teaching and add plain-English framing, but never add a fact, figure, rule or claim.',
    'Write for the ear first: the same narration is a podcast episode with no picture, so every line must make complete sense without the screen. Never say "as you can see", "on screen", "on the screen", "shown here", "this slide" or "in this video"; say "in this lesson".',
    'Speak in short beats: each narration line is ONE thought, usually 6 to 14 words and never more than 25. Mix short and longer beats for rhythm, and use a very short beat now and then ("Here\'s the trap.", "Let\'s recap.").',
    'Talk like a teacher: contractions everywhere (it\'s, you\'ll, here\'s, isn\'t, let\'s), "you" and "your", signposts and connectors (So, First, Next, For example, That\'s why, But, And finally), and the last item of a list starts with "And".',
    'Give every scene a teacher\'s shape: open with a question or a hook, say the idea in plain words ("Put simply, it\'s …"), give one concrete example from the note, and end with a one-line takeaway.',
    'You may split one sentence over two beats, ending the first with a comma, so that a picture appears mid-sentence ("A business provides goods to a customer," then "and the customer pays for them.").',
    'Scene 1 is the title card (purpose "title", layout "title_card"): a brief welcome ("Welcome to Accounting Body.") and what the learner will get from the lesson. The last scene is the recap (purpose "recap", layout "checklist"): the one place where the key points are said again, briefly. Do not write an end card: the site adds it.',
    'Between the first and the last scene, teach the note in its own order, one idea per scene. Choose each layout to suit its content and vary them; include at least one worked example from the note with its figures (purpose "example", layout "worked_example").',
    'Just before the recap, one quick check (purpose "check", layout "quick_check") asks the listener to recall the most important idea: exactly two elements, a callout with the question and a card with the answer. One line asks the question and invites the listener to answer it in their head ("Take a moment."); the answer card appears with the line that gives the answer and the reason. The site leaves a three-second pause just before the answer. The question and the answer come from the note.',
    'Elements and beats: an element appears on screen as the narration line with the index of its cue starts (narration[0] is spoken as the heading appears). Cues are whole numbers, from 1, in increasing order, each below the number of narration lines. A line may have no element: it simply speaks over what is already there.',
    'Never read the screen: on-screen text is a short label; the spoken line is a full natural sentence around it, never the label word for word.',
    'On-screen text is short and exact: kicker up to 4 words, heading up to 8 words, subheading up to 14 words (or an empty text), element title up to 5 words and element text up to 14 words, at most 8 elements in a scene. On-screen text shows figures exactly as the note gives them (£2,317, 20%).',
    'Say figures the way a person would. Every number, sum, date and symbol in the narration is written in words, with no digits and no symbols such as £, $, %, & or /. Where the exact figure is on screen at that moment, say it naturally ("just over one and a half million euros", "about two hundred and sixteen thousand"); otherwise say it in full ("two thousand three hundred and seventeen pounds").',
    'Write abbreviations in capitals with no dots (IFRS, IAS, VAT, GDPR, EU): the site spells them out for the voice. Write the site as "accounting body dot com".',
    'Keep the meaning of a caveat in the note, but say it naturally: "(as of 2026 — verify with official sources)" becomes "as of twenty twenty-six; rates can change, so check the current figure".',
    'The title is the video and podcast episode title: up to 70 characters, naming what the learner will be able to do. The description is 120 to 300 words of plain sentences saying what the lesson covers and who it is for, with no links (the site adds them). thumbnailText is 1 to 4 words. tags are 10 to 15 search phrases a learner would type, each up to 30 characters.',
    'Never use asterisks, < or >, or any other marks in any text.',
  ],
}
