// What a planned course says about itself to its visitors (release B5). Each sentence was read against the legal
// rules, and against what is done for EVERY planned course (MW6): it promises no qualification, names no professional body, never says how the
// course was written (the owner, 28 December 2026), and says what was checked and that it is education and not advice.
export const PLANNED_WORDING = {
  outcomesTitle: 'What you will be able to do',
  audienceTitle: 'Who it is for',
  neededTitle: 'What you need first',
  neededNothing: 'No earlier course or knowledge is asked for.',
  time: (words: string) => `About ${words}`,
  growing: (g: { now: number; of: number }) => `This course is published chapter by chapter: ${g.now} of its ${g.of} chapters ${g.now === 1 ? 'is' : 'are'} here now, and the others follow.`,
  growingNext: 'Still to come', growingLast: 'You have reached the end of what is published so far. The next chapter follows.', growingCertificate: 'The certificate of completion comes with the last chapter.',
  testsTitle: 'Test yourself',
  testKind: { quiz: 'Quiz', case: 'Case with questions', exercise: 'Written exercise' } as Record<string, string>,
  testQuestions: (n: number) => `${n} question${n === 1 ? '' : 's'}`,
  testsHelp: 'Your answers stay on this page: they are not sent or saved.',
  certificate: (test: string) => `Mark every lesson complete and pass the final test, “${test}” (70% or more), and you can make a certificate of completion on your own device. It is a record of a free course completed, not a qualification.`,
  testOffer: 'Test yourself on what you have read',
  startTest: 'Start',
  backToLesson: 'Back to the lesson',
  toCourse: 'To the course',
  sourcesTitle: 'Sources used',
  sourcesHelp: 'This lesson cites these sources. What it says with one of them was checked against it before the course was signed off.',
  noSources: 'This lesson cites no source: it teaches general knowledge of the subject.',
  source: (publisher: string, day: string) => `${publisher}${day ? `${publisher ? ', read' : 'Read'} on ${day}` : ''}`,
  asAt: (day: string) => `Rates, limits and dates in this lesson are as they stood on ${day}. Check the current ones before you rely on them.`,
  made: 'What a lesson says with a source was checked against that source, and a person read the course and signed it off before it was published. It is education, not professional advice. Always free.',
} as const
