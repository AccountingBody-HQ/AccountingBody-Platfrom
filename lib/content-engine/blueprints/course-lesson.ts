// Course lesson (the course system, release A2): ONE lesson of a designed
// course, written for its place in the journey — it knows the running case,
// the terms already taught, what the earlier lessons said and the sources it
// may rely on. Seven fixed sections of the engine's ordinary blocks. The gate
// checks continuity and citations by rule (lesson-gate.ts).
import type { Blueprint } from '../types'

/** Hard limits of a course lesson's brief (the brief check refuses more). */
export const LESSON_LIMITS = {
  courseTitleChars: 120,
  titleChars: 80,
  aimChars: 200,
  outcomes: { min: 1, max: 4 },
  outcomeChars: 200,
  introduces: 6,
  termChars: 60,
  caseNameChars: 80,
  caseAboutChars: 600,
  caseFigures: 12,
  figureLabelChars: 60,
  figureValueChars: 80,
  exampleChars: 200,
  taught: 400,
  earlier: 40,
  earlierSummaryChars: 400,
  sources: 30,
  sourceTitleChars: 500,
  sourcePublisherChars: 300,
  sourcePassageChars: 4000,
  /** A run of this many words equal to a source's passage is copying, not teaching. */
  copiedRunWords: 25,
} as const

export const LESSON_SECTION_IDS = ['where-we-are', 'teaching', 'worked-example', 'practice', 'summary', 'whats-next', 'sources-used'] as const

export const LESSON_SELF_CHECK = `THE EXTRA CHECKS A COURSE LESSON WILL FACE:
- "outcomesCovered" lists exactly the outcome ids given for this lesson in COURSE.
- "termsDefined" lists exactly the NEW TERMS given for this lesson, and each has its own definition block. No term from TERMS ALREADY TAUGHT is defined again: use it, do not re-define it.
- The worked example names the running case.
- "where-we-are" names the previous lesson's title (when there is one) and "whats-next" names the next lesson's title (when there is one), in words only: never an address.
- Every source you rely on is cited in the text as its id in square brackets, like [s1]; "sourcesCited" lists exactly the ids you cited; the "sources-used" section has one paragraph for each cited source, each starting with its id in square brackets. When SOURCES gives sources, the teaching cites at least one. Never cite an id that is not in SOURCES.
- Never copy a source: no run of 25 words or more may be the same as a source's passage.`

export const COURSE_LESSON: Blueprint = {
  id: 'course-lesson',
  version: '1.0.0',
  contentTypes: ['course-lesson'],
  purpose: 'One lesson of a designed course: it starts from where the learner is, teaches what the design gives it, works one example on the running case, lets the learner practise, sums up, and points to the next lesson.',
  output: 'lesson',
  sections: [
    { id: 'where-we-are', title: 'Where we are', purpose: 'In a few sentences: what the earlier lessons established that this one needs, and what this lesson adds. The first lesson says what the course is about instead.', minWords: 40, maxWords: 130, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'teaching', title: 'The teaching', purpose: 'Teach the lesson\'s aim step by step, in the order a learner needs. Define each new term in its own definition block when it is first needed. Cite the sources you rely on.', minWords: 350, maxWords: 900, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'worked-example', title: 'Worked example', purpose: 'One complete worked example on the running case, with its figures, every step shown.', minWords: 150, maxWords: 500, requiredBlockTypes: ['worked_example'], optional: false },
    { id: 'practice', title: 'Practice', purpose: 'Two to four questions the learner answers alone, each with its answer, on the same ideas with different figures.', minWords: 60, maxWords: 300, requiredBlockTypes: ['check_understanding'], optional: false },
    { id: 'summary', title: 'Summary', purpose: 'The points to carry forward, as a takeaway block.', minWords: 30, maxWords: 150, requiredBlockTypes: ['takeaway'], optional: false },
    { id: 'whats-next', title: 'What\'s next', purpose: 'One or two sentences naming the next lesson and why it follows. The last lesson says what the learner can now do.', minWords: 15, maxWords: 80, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'sources-used', title: 'Sources used', purpose: 'One short paragraph for each cited source: it starts with the source id in square brackets, then says in a few words what the lesson took from it. Left out when SOURCES gives none.', minWords: 5, maxWords: 250, requiredBlockTypes: ['paragraph'], optional: true },
  ],
  totalWords: { min: 700, max: 2200 },
  rules: [
    'This is ONE lesson of ONE journey. Use what the earlier lessons taught without teaching it again; never use an idea that no earlier lesson and not this lesson has taught.',
    'Teach only this lesson\'s aim and outcomes. Do not run ahead into what a later lesson will teach.',
    'Use the running case, with its name and its figures as given, for the worked example. Do not invent another business.',
    'Rely on the sources given: say only what they support, in your own words, and cite each one you rely on as its id in square brackets, like [s1]. Never write a source\'s address, and never cite a source that is not given.',
    'Name the neighbours in words only: the previous lesson in "where-we-are" and the next lesson in "whats-next" by their titles. Never write an address: the site adds the links.',
  ],
}
