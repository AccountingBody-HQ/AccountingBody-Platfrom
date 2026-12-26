// Course design (the course system, release A2): the plan of a whole course,
// made BEFORE any lesson is written — who it is for, what a learner can do at
// the end, how that is proven, the running case, and the map of every lesson.
// The answer is structured data, not prose: the gate checks the alignment
// table by rule (design-gate.ts). The site never shows a design to a visitor.
// A design has its OWN role, rules and self-check: the note's packs speak of
// paragraphs, sections and articles, which a design does not have.
import type { Blueprint, Brief } from '../types'
import { FAR_OVER, FAR_UNDER } from '../word-limits'

export const COURSE_SIZE_IDS = ['short', 'standard', 'long'] as const
export type CourseSize = (typeof COURSE_SIZE_IDS)[number]

export interface CourseSizeSpec {
  lessons: { min: number; max: number }
  chapters: { min: number; max: number }
  caseFigures: { min: number; max: number }
}

export const COURSE_SIZES: Readonly<Record<CourseSize, CourseSizeSpec>> = {
  short: { lessons: { min: 6, max: 12 }, chapters: { min: 2, max: 4 }, caseFigures: { min: 3, max: 12 } },
  standard: { lessons: { min: 12, max: 24 }, chapters: { min: 3, max: 8 }, caseFigures: { min: 3, max: 16 } },
  long: { lessons: { min: 24, max: 48 }, chapters: { min: 5, max: 12 }, caseFigures: { min: 3, max: 20 } },
}

/** The kinds of assessment item a design may plan. */
export const ASSESSMENT_KINDS = ['quiz', 'exercise', 'case'] as const
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number]

/** First words an outcome may not start with: they cannot be observed. */
export const OUTCOME_WEAK_VERBS = ['understand', 'know', 'learn', 'appreciate'] as const

/** Openings that say nothing about what the learner does: skipped before the first word is read. */
const OUTCOME_SUBJECTS = [['the', 'learner'], ['the', 'learners'], ['learners'], ['the', 'student'], ['the', 'students'], ['students'], ['you']] as const
const OUTCOME_OPENINGS: readonly (readonly string[])[] = [
  ...OUTCOME_SUBJECTS.flatMap(sub => ['can', 'will', 'should'].map(aux => [...sub, aux])),
  ...OUTCOME_SUBJECTS,
  ['be', 'able', 'to'],
  ['to'],
]

/**
 * The weak verb an outcome starts with, or '' when it starts with something else. Takes the outcome's words
 * (lower case, no punctuation). "To understand …", "Be able to know …", "The learner will be able to learn …",
 * "Learners understand …", "You will know …", "Understands …", "Understanding …" and "Appreciating …" all start
 * with a weak verb.
 */
export function weakOutcomeVerb(words: readonly string[]): string {
  let at = 0
  for (let pass = 0; pass < 3; pass++) {
    const opening = OUTCOME_OPENINGS.find(o => o.every((w, i) => words[at + i] === w))
    if (!opening) break
    at += opening.length
  }
  const first = words[at] ?? ''
  for (const verb of OUTCOME_WEAK_VERBS) {
    if (first === verb || first === `${verb}s` || first === `${verb}ing` || (verb.charAt(verb.length - 1) === 'e' && first === `${verb.slice(0, -1)}ing`)) return verb
  }
  return ''
}

/** Hard limits of a course design (the gate refuses more). Every one is stated in the prompt. */
export const DESIGN_LIMITS = {
  /** The course's title (the answer's "title"): the lesson brief takes at most this many characters. */
  titleChars: 120,
  audienceChars: 600,
  prerequisites: 8,
  prerequisiteChars: 200,
  outcomes: { min: 4, max: 12 },
  outcomeChars: 200,
  assessment: { min: 3, max: 12 },
  assessmentTitleChars: 120,
  assessmentOutcomes: { min: 1, max: 6 },
  /** The assessment plan uses at least this many of the kinds. */
  assessmentKinds: 2,
  caseNameChars: 80,
  caseAboutChars: 600,
  /** The widest range of figures; a course size narrows it. */
  caseFigures: { min: 3, max: 20 },
  figureLabelChars: 60,
  figureValueChars: 80,
  /** The widest ranges the lists may have; a course size narrows them. */
  chapters: { min: 1, max: 20 },
  lessons: { min: 1, max: 60 },
  chapterTitleChars: 80,
  chapterAimChars: 200,
  lessonTitleChars: 80,
  lessonAimChars: 200,
  lessonOutcomes: { min: 1, max: 4 },
  introduces: 6,
  /** More new terms than this in one lesson is flagged: little room is left to teach. */
  introducesAdvised: 4,
  termChars: 60,
  buildsOn: 4,
  searchPhraseChars: 80,
  exampleChars: 300,
  completionChars: 300,
  mediaChars: 600,
} as const

/** The advised range of a whole design, in words (the blueprint's totalWords). */
export const DESIGN_WORDS = { min: 300, max: 6000 } as const

/** The size of a course design's brief (standard when not given). */
export function courseSizeOf(brief: Pick<Brief, 'courseSize'>): CourseSizeSpec {
  return COURSE_SIZES[brief.courseSize ?? 'standard']
}

/** The writer of a course design: an instructional designer, not an article writer. */
export const DESIGN_ROLE = `AUDIENCE: You are planning for the learner named in the topic and level: an accounting and finance student or a working professional.
VOICE: A senior instructional designer who is also an expert in the subject. You plan one learning journey: every lesson builds on the ones before it, nothing is taught twice, and nothing is used before it is taught.
WHAT THE DESIGN NEVER DOES: names a professional body; promises a qualification, a pass or a job; plans a lesson that is only a list of facts; leaves an outcome without a lesson that teaches it and an assessment that proves it.`

/** The rules of a design's texts (in place of the note's insight and accuracy packs). */
export const DESIGN_RULES = `DESIGN RULES:
1. A design is a plan made of short plain texts. Every text says one specific thing: no filler, no promise, no sales language.
2. The running case is yours to invent: a small, believable business with a name of its own (never a real company or a real person) and realistic business figures that fit together — for example a cost of sales below its revenue.
3. Never invent a tax rate, a legal threshold, a statutory deadline or a paragraph reference in a design. Name the idea ("the main rate of corporation tax") and leave the figure to the lesson and its sources. The running case may hold an amount of its own ("Tax charge for the year: 12,000"), never the rate or the rule behind it.
4. Plan your own sequence from what a learner needs. Never mirror the chapter order, the examples or the teaching sequence of a known textbook, syllabus or course.
5. Where a lesson is about a standard, name the standard by its name and number; never quote its text.`

export const DESIGN_SELF_CHECK = `THE AUTOMATIC CHECKS YOUR ANSWER WILL FACE:
- The answer is one JSON object with exactly the fields of the OUTPUT template; engine, promptId, promptVersion, blueprint and contentType are copied exactly.
- The title is the course's title: at most ${DESIGN_LIMITS.titleChars} characters, and not one of the titles to avoid. The summary is 120 to 200 characters; keyTerms has 3 to 12 terms; validAsAt is exactly as the RULES say; sourceSectionsCovered is an empty list.
- "courseDesign" has exactly the fields of the template, with ids in order: outcomes o1, o2 …; assessment a1, a2 …; chapters c1, c2 …; lessons l1, l2 … in teaching order. No list names an id twice.
- Every text is inside its limit in STRUCTURE. The whole design should have ${DESIGN_WORDS.min} to ${DESIGN_WORDS.max.toLocaleString('en-GB')} words: outside that range it is flagged, and under ${Math.ceil(FAR_UNDER * DESIGN_WORDS.min)} or over ${Math.floor(FAR_OVER * DESIGN_WORDS.max).toLocaleString('en-GB')} it is refused.
- Every outcome starts with a verb that can be observed — never ${OUTCOME_WEAK_VERBS.map(v => `"${v}"`).join(', ')}, in any form ("understands", "understanding") or after an opening such as "to", "be able to" or "the learner will" — and is served by at least one lesson and proven by at least one assessment item; every lesson serves at least one outcome and sits in one chapter; no chapter is empty; a chapter's lessons stand together.
- The assessment plan uses at least ${DESIGN_LIMITS.assessmentKinds} of the three kinds.
- "buildsOn" names only EARLIER lessons. A lesson after l1 that names none is flagged, and so is a course where most lessons build on none of the three lessons before them.
- A term is in "introduces" of exactly one lesson. An earlier lesson's title or aim that uses it is flagged; so are two terms that differ only by a final "s", and a lesson that introduces more than ${DESIGN_LIMITS.introducesAdvised} new terms.
- No two lessons share a title, and no two share a search phrase (a lesson's search phrase may be the same as its own title); no two chapters share a title.
- The numbers of lessons, chapters and case figures are inside the ranges given in STRUCTURE.
- The running case has a name and its figures, and the lessons' examples name it: a design where no example names it is refused, and one where fewer than half do is flagged.
- Plain text only: no asterisks, no < or >, no web link, no internal path, no professional body name. No forbidden phrase appears.`

export const COURSE_DESIGN: Blueprint = {
  id: 'course-design',
  version: '1.0.0',
  contentTypes: ['course-design'],
  purpose: 'The design of one course as a single learning journey: the audience, the outcomes, the assessment plan, one running case used throughout, the chapters, and the map of every lesson with what it teaches and what it builds on.',
  output: 'courseDesign',
  sections: [],
  totalWords: { min: DESIGN_WORDS.min, max: DESIGN_WORDS.max },
  rules: [
    'Plan ONE journey, not a list of topics: order the lessons so that each one needs only what earlier lessons taught. In "buildsOn" give the ids of the earlier lessons this one DIRECTLY needs (not everything before it). The first lesson builds on nothing; every later lesson builds on at least one.',
    'Write each outcome as what the learner can DO at the end, starting with a verb that can be observed (calculate, prepare, explain, compare, decide), never "understand", "know", "learn" or "appreciate".',
    'Every outcome is taught by at least one lesson and proven by at least one assessment item. Every lesson serves at least one outcome. An assessment item names the outcomes it proves.',
    'Invent ONE running case — a small, believable business with a name of its own (never a real company) — and give it the figures the lessons will need. The same case is used for the worked examples throughout, so the learner follows one story: write each lesson\'s example on it, by name.',
    'For each lesson give: its chapter; a title a learner would search for; its aim in one sentence; the outcomes it serves; the new terms it introduces (an empty list if none); the earlier lessons it builds on; one search phrase a learner would type; and its "example": ONE sentence that names the running case and says what the lesson\'s worked example will work out on it.',
    'A term is introduced once, in the lesson that first needs it: no earlier lesson\'s title or aim may use it. Write a term the same way everywhere (never "inventory day" in one lesson and "inventory days" in another).',
    'Group the lessons into chapters that each have one aim and a title of its own. Lessons of a chapter stand together, in teaching order; lesson ids run l1, l2, l3 … through the whole course.',
    'The assessment plan uses at least two of the three kinds: quiz (recall and application), exercise (a calculation or a document to prepare) and case (a decision on the running case).',
    '"completion" says in one or two sentences what a learner has done to finish the course. "media" says which lessons most need a video or an audio version, and why.',
    'The answer\'s "title" is the course\'s title. Every text is plain text with no marks at all. Never write a web link or an internal path.',
  ],
}
