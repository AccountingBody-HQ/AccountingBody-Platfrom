// Course design (the course system, release A2): the plan of a whole course,
// made BEFORE any lesson is written — who it is for, what a learner can do at
// the end, how that is proven, the running case, and the map of every lesson.
// The answer is structured data, not prose: the gate checks the alignment
// table by rule (design-gate.ts). The site never shows a design to a visitor.
import type { Blueprint, Brief } from '../types'

export const COURSE_SIZE_IDS = ['short', 'standard', 'long'] as const
export type CourseSize = (typeof COURSE_SIZE_IDS)[number]

export interface CourseSizeSpec {
  lessons: { min: number; max: number }
  chapters: { min: number; max: number }
}

export const COURSE_SIZES: Readonly<Record<CourseSize, CourseSizeSpec>> = {
  short: { lessons: { min: 6, max: 12 }, chapters: { min: 2, max: 4 } },
  standard: { lessons: { min: 12, max: 24 }, chapters: { min: 3, max: 8 } },
  long: { lessons: { min: 24, max: 40 }, chapters: { min: 5, max: 12 } },
}

/** The kinds of assessment item a design may plan. */
export const ASSESSMENT_KINDS = ['quiz', 'exercise', 'case'] as const
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number]

/** Hard limits of a course design (the gate refuses more). */
export const DESIGN_LIMITS = {
  audienceChars: 600,
  prerequisites: 8,
  prerequisiteChars: 200,
  outcomes: { min: 4, max: 12 },
  outcomeChars: 200,
  assessment: { min: 3, max: 12 },
  assessmentTitleChars: 120,
  assessmentOutcomes: { min: 1, max: 6 },
  caseNameChars: 80,
  caseAboutChars: 600,
  caseFigures: { min: 3, max: 12 },
  figureLabelChars: 60,
  figureValueChars: 80,
  chapterTitleChars: 80,
  chapterAimChars: 200,
  lessonTitleChars: 80,
  lessonAimChars: 200,
  lessonOutcomes: { min: 1, max: 4 },
  introduces: 6,
  termChars: 60,
  buildsOn: 4,
  searchPhraseChars: 80,
  exampleChars: 200,
  completionChars: 300,
  mediaChars: 600,
} as const

/** The size of a course design's brief (standard when not given). */
export function courseSizeOf(brief: Pick<Brief, 'courseSize'>): CourseSizeSpec {
  return COURSE_SIZES[brief.courseSize ?? 'standard']
}

/** The writer of a course design: an instructional designer, not an article writer. */
export const DESIGN_ROLE = `AUDIENCE: You are planning for the learner named in the topic and level: an accounting and finance student or a working professional.
VOICE: A senior instructional designer who is also an expert in the subject. You plan one learning journey: every lesson builds on the ones before it, nothing is taught twice, and nothing is used before it is taught.
WHAT THE DESIGN NEVER DOES: names a professional body; promises a qualification, a pass or a job; plans a lesson that is only a list of facts; leaves an outcome without a lesson that teaches it and an assessment that proves it.`

export const DESIGN_SELF_CHECK = `THE AUTOMATIC CHECKS YOUR ANSWER WILL FACE:
- Exactly the fields of the OUTPUT template, with ids in order: outcomes o1, o2 …; assessment a1, a2 …; chapters c1, c2 …; lessons l1, l2 … in teaching order.
- Every outcome is served by at least one lesson and proven by at least one assessment item; every lesson serves at least one outcome and sits in one chapter; no chapter is empty; a chapter's lessons stand together.
- "buildsOn" names only EARLIER lessons. A term is in "introduces" of exactly one lesson.
- No two lessons share a title or a search phrase.
- The numbers of lessons and chapters are inside the ranges given in STRUCTURE.
- The running case has a name and its figures, and at least one lesson's example names it.
- Plain text only: no asterisks, no < or >, no web link, no internal path, no professional body name.`

export const COURSE_DESIGN: Blueprint = {
  id: 'course-design',
  version: '1.0.0',
  contentTypes: ['course-design'],
  purpose: 'The design of one course as a single learning journey: the audience, the outcomes, the assessment plan, one running case used throughout, the chapters, and the map of every lesson with what it teaches and what it builds on.',
  output: 'courseDesign',
  sections: [],
  totalWords: { min: 300, max: 6000 },
  rules: [
    'Plan ONE journey, not a list of topics: order the lessons so that each one needs only what earlier lessons taught, and say so in "buildsOn" with the ids of those earlier lessons.',
    'Write each outcome as what the learner can DO at the end, starting with a verb that can be observed (calculate, prepare, explain, compare, decide), never "understand" or "know".',
    'Every outcome is taught by at least one lesson and proven by at least one assessment item. Every lesson serves at least one outcome. An assessment item names the outcomes it proves.',
    'Invent ONE running case — a small, believable business with a name of its own (never a real company) — and give it the figures the lessons will need. The same case is used for the worked examples throughout, so the learner follows one story.',
    'For each lesson give: its chapter; a title a learner would search for; its aim in one sentence; the outcomes it serves; the new terms it introduces (each term is introduced once, in the lesson that first needs it); the earlier lessons it builds on; one search phrase a learner would type; and the worked example it will use, on the running case.',
    'Group the lessons into chapters that each have one aim. Lessons of a chapter stand together, in teaching order; lesson ids run l1, l2, l3 … through the whole course.',
    'The assessment plan mixes kinds: quiz (recall and application), exercise (a calculation or a document to prepare) and case (a decision on the running case).',
    '"completion" says in one or two sentences what a learner has done to finish the course. "media" says which lessons most need a video or an audio version, and why.',
    'Every text is plain text with no marks at all. Never write a web link or an internal path.',
  ],
}
