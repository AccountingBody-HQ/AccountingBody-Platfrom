// What a planned course says about itself to its visitors (release B5). Each sentence was read against the legal
// rules: it promises no qualification, names no professional body, says how the course was made, and that it is
// education and not advice.
export const PLANNED_WORDING = {
  outcomesTitle: 'What you will be able to do',
  audienceTitle: 'Who it is for',
  neededTitle: 'What you need first',
  neededNothing: 'Nothing: it starts at the beginning.',
  time: (words: string) => `About ${words}`,
  testsTitle: 'Test yourself',
  testKind: { quiz: 'Quiz', case: 'Case with questions', exercise: 'Written exercise' } as Record<string, string>,
  testQuestions: (n: number) => `${n} question${n === 1 ? '' : 's'}`,
  testsHelp: 'Your answers stay on this page: they are not sent or saved.',
  certificate: 'Mark every lesson complete and pass the final test (70% or more), and you can make a certificate of completion on your own device. It is a record of a free course completed, not a qualification.',
  testOffer: 'Test yourself on what you have read',
  startTest: 'Start',
  backToLesson: 'Back to the lesson',
  toCourse: 'To the course',
  sourcesTitle: 'Sources used',
  sourcesHelp: 'What this lesson states as fact was written from these sources and checked against them.',
  source: (publisher: string, day: string) => `${publisher}${day ? `${publisher ? ', read' : 'Read'} on ${day}` : ''}`,
  asAt: (day: string) => `Rates, limits and dates in this lesson are as they stood on ${day}. Check the current ones before you rely on them.`,
  made: 'Written with AI from the sources listed in each lesson, checked against them, and signed off by a person before publishing. It is education, not professional advice. Always free.',
} as const
