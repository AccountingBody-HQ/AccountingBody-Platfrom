// The hard limits of the two quality checks (release B4). They stand in a file of their own so that the rule texts
// and the checks read ONE number each: a limit changed here changes the prompt and the rule together.

export const CHECK_LIMITS = {
  /** A lesson's whole text given to a check, in characters. */
  lessonChars: 60000,
  sections: 12,
  /** The numbered sentences of one lesson. */
  sentences: 900,
  sources: 50,
  passageChars: 4000,
  /** The sentences one answer lists. */
  statements: 250,
  /** The sentences with a source mark that an answer may leave out in silence: this many, or a fifth of them when that is more. At least half of them must be judged. */
  leftOut: 2,
  noteChars: 400,
  /** The academic review: what it is given, and what it may say. */
  lessons: 60,
  /** Every lesson's text together. */
  courseChars: 900000,
  items: 12,
  itemQuestions: 20,
  questionChars: 6000,
  /** Every item's questions together. */
  itemsChars: 600000,
  outcomes: 12,
  /** The course's title and any other title. */
  titleChars: 300,
  /** Who the course is for, and one outcome. */
  lineChars: 2000,
  areaFindings: 5,
  /** The places one finding may name (a repeat is between two lessons). */
  findingPlaces: 3,
  findingChars: 400,
  overallChars: 1200,
} as const
