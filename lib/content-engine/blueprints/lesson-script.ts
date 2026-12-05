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

export const VIDEO_LENGTH_IDS = ['short', 'standard', 'deep'] as const
export type VideoLength = (typeof VIDEO_LENGTH_IDS)[number]

export interface VideoLengthSpec {
  /** Spoken words of narration (the gate counts the narration only). */
  words: { min: number; max: number }
  scenes: { min: number; max: number }
  /** Spoken minutes, for the prompt and the screen. */
  minutes: { min: number; max: number }
}

/** About 150 spoken words a minute, plus the pauses between lines and scenes. */
export const VIDEO_LENGTHS: Readonly<Record<VideoLength, VideoLengthSpec>> = {
  short: { words: { min: 150, max: 400 }, scenes: { min: 5, max: 8 }, minutes: { min: 1, max: 3 } },
  standard: { words: { min: 550, max: 1000 }, scenes: { min: 7, max: 12 }, minutes: { min: 4, max: 7 } },
  deep: { words: { min: 1100, max: 1700 }, scenes: { min: 10, max: 16 }, minutes: { min: 8, max: 12 } },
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
  lineWords: 45,
  descriptionWords: { min: 120, max: 300 },
  tags: { min: 10, max: 15 },
  tagChars: 30,
  /** YouTube refuses more than 500 characters of tags; this keeps a margin. */
  tagsTotalChars: 450,
} as const

/** The length of a lesson script's brief (standard when not given). */
export function videoLengthOf(brief: Pick<Brief, 'videoLength'>): VideoLengthSpec {
  return VIDEO_LENGTHS[brief.videoLength ?? 'standard']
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
    'Teach the source note as a spoken lesson. Use only the facts, figures and examples of the source note; add no new facts.',
    'Write for the ear first: the same narration is a podcast episode with no picture, so every line must make complete sense without the screen. Never say "as you can see", "on screen", "on the screen", "shown here", "this slide" or "in this video"; say "in this lesson".',
    'Scene 1 is the title card (purpose "title", layout "title_card"): it welcomes the listener and says what the lesson covers and why it matters. The last scene is the recap (purpose "recap", layout "checklist"): the one place where the key points are said again, briefly. Do not write an end card: the site adds it.',
    'Between the first and the last scene, teach the note in its own order. Choose each layout to suit its content and vary them; include at least one worked example from the note with its figures (purpose "example", layout "worked_example").',
    'Just before the recap, one quick check (purpose "check", layout "quick_check") asks the listener to recall the most important idea: exactly two elements, a callout with the question (cue 1) and a card with the answer (cue 2). Line 0 says it is time for a quick check; line 1 asks the question and invites the listener to answer it in their head before going on; line 2 gives the answer and the reason. The question and the answer come from the note.',
    'Each element appears on screen at the moment its narration line starts: narration[0] is spoken as the heading appears and narration[k] as the element with cue k appears. Cues run 1, 2, 3 … in order, and every scene has exactly one more narration line than it has elements.',
    'On-screen text is short and exact: kicker up to 4 words, heading up to 8 words, subheading up to 14 words (or an empty text), element title up to 5 words and element text up to 14 words, at most 8 elements in a scene. The narration carries the detail. On-screen text may show figures such as £2,317 or 20%.',
    'Narration is spoken English in short sentences, each line at most 45 words. Write every number, sum, date and symbol as it is spoken ("two thousand three hundred and seventeen pounds", "twenty per cent", "the thirty-first of March"): no digits and no symbols such as £, $, %, & or /. Write abbreviations the way they are said ("V.A.T.", "I.F.R.S."), and the site as "accounting body dot com".',
    'The title is the video and podcast episode title: up to 70 characters, naming what the learner will be able to do. The description is 120 to 300 words of plain sentences saying what the lesson covers and who it is for, with no links (the site adds them). thumbnailText is 1 to 4 words. tags are 10 to 15 search phrases a learner would type, each up to 30 characters.',
    'Never use asterisks, < or >, or any other marks in any text.',
  ],
}
