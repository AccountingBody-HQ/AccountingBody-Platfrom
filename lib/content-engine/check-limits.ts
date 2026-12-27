// The hard limits of the two quality checks (release B4). They stand in a file of their own so that the rule texts
// and the checks read ONE number each: a limit changed here changes the prompt and the rule together.

export const CHECK_LIMITS = {
  /** A lesson's whole text given to a check, in characters. */
  lessonChars: 60000,
  sections: 12,
  sources: 50,
  passageChars: 4000,
  statements: 200,
  statementChars: 400,
  /** A statement is a sentence, or the start of one: never a word or two lifted out of it. */
  statementWords: 3,
  noteChars: 400,
  /** The academic review: what it is given, and what it may say. */
  lessons: 60,
  /** Every lesson's text together. */
  courseChars: 900000,
  items: 12,
  itemQuestions: 20,
  questionChars: 2000,
  outcomes: 12,
  areaFindings: 5,
  /** The places one finding may name (a repeat is between two lessons). */
  findingPlaces: 3,
  findingChars: 400,
  overallChars: 1200,
} as const
