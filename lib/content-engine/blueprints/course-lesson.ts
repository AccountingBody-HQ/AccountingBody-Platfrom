// Course lesson (the course system, release A2): ONE lesson of a designed
// course, written for its place in the journey — it knows the running case,
// the terms already taught, what the earlier lessons said and the sources it
// may rely on. Seven fixed sections of the engine's ordinary blocks. The gate
// checks continuity and citations by rule (lesson-gate.ts).
// A lesson has its OWN role, rules and self-check: the note's packs ask for an
// article written for peers, which collides with one step of a learner's journey.
import { FORBIDDEN_PHRASES } from '../packs/house-style'
import type { Blueprint } from '../types'
import { FAR_UNDER } from '../word-limits'

/** Hard limits of a course lesson's brief and answer (the brief check and the gate refuse more). */
export const LESSON_LIMITS = {
  courseTitleChars: 120,
  /** The design's audience and prerequisites, as the design's own limits allow them. */
  audienceChars: 600,
  prerequisites: 8,
  prerequisiteChars: 200,
  titleChars: 80,
  aimChars: 200,
  outcomes: { min: 1, max: 4 },
  outcomeChars: 200,
  introduces: 6,
  termChars: 60,
  caseNameChars: 80,
  caseAboutChars: 600,
  caseFigures: 20,
  figureLabelChars: 60,
  figureValueChars: 80,
  exampleChars: 300,
  taught: 400,
  /** Every lesson before the last one of the longest course (course sizes: 48). */
  earlier: 47,
  earlierSummaryChars: 400,
  /** The sources chosen for THIS lesson (not every source of the course). */
  sources: 12,
  /** The most sources one lesson may cite. */
  cited: 8,
  sourceTitleChars: 500,
  sourcePublisherChars: 300,
  sourcePassageChars: 4000,
  /** The text of a note of our own that a lesson is adapted from; a longer note is refused, never cut. */
  ownNoteChars: 24000,
  /** A run of this many words equal to a source's passage is copying, not teaching. */
  copiedRunWords: 25,
  /** A passage shorter than the run is copied when the whole of it is repeated; passages under this many words are not checked. */
  copiedRunFloor: 12,
  /** A run of this many words equal to a passage is flagged (a warning). */
  flaggedRunWords: 12,
  /** The share rule: more than this share of a passage's runs of `shareRunWords` words found in the lesson is copying in pieces. */
  shareRunWords: 8,
  shareLimit: 0.25,
  /** More than this share, with no longer run, is flagged: copying in thin pieces. */
  shareFlag: 0.125,
  /** The share rule is applied to passages of at least this many words whatever the pieces are (the planner keeps passages of 100 words or more). */
  sharePassageWords: 80,
  /** A shorter passage, from this many words, is copied in pieces only when the pieces come from at least two separate places of it. */
  sharePassageFloor: 40,
  /** The check_understanding blocks of "practice". */
  practice: { min: 2, max: 4 },
} as const

export const LESSON_SECTION_IDS = ['where-we-are', 'teaching', 'worked-example', 'practice', 'summary', 'whats-next', 'sources-used'] as const

/** The advised range of a whole lesson, in words (the blueprint's totalWords). */
export const LESSON_WORDS = { min: 700, max: 2200 } as const

/** Where a kind of block stands in a lesson: only in the named section. */
export const LESSON_BLOCK_HOMES = { check_understanding: 'practice', takeaway: 'summary', worked_example: 'worked-example' } as const

/** The block guide as a lesson sees it: without the exam tip, and with the homes of three kinds of block. */
export function lessonBlockGuide(guide: string): string {
  const lines = guide.split('\n').filter(line => line.indexOf('- exam_tip:') !== 0)
  return `${lines.join('\n')}
IN A LESSON: there is no exam_tip block (a course is taught, it is not preparation for a paper). A check_understanding block stands only in "practice", a takeaway only in "summary", and a worked_example only in "worked-example"; in the other sections show a small illustration in a paragraph or a calculation.`
}

export const LESSON_ROLE = `AUDIENCE: One learner who is taking this course in order. They have taken every earlier lesson, and beyond those lessons they know only what the course starts from: COURSE says who the course is for and what they need before it. Write for the level and the difficulty given in TASK.
VOICE: An expert in the subject who is also a patient, exact teacher. Plain sentences, "you" for the learner, one idea at a time, each step with its reason. Never superficial, never condescending, never padded.
WHAT A LESSON NEVER DOES:
- Never names a professional accounting body — see the body-name rule
- Never reproduces or closely paraphrases the wording of a standard-setter, a law, an examiner, a textbook or a source
- Never teaches again what an earlier lesson taught, and never runs ahead into a later lesson
- Never states a rate, a threshold, a deadline or a requirement that is not supported as the LESSON ACCURACY RULES say
- Never presents a contested treatment as settled, or tax or legal advice as definitive fact`

const NOTE_ONLY_PATTERNS = [
  '- Any sentence whose sole purpose is to announce what the next paragraph will say\n',
  '- Any conclusion that merely lists what was already covered\n',
]

/** The forbidden phrases as a lesson sees them: the two structural lines that forbid a recap and a summary are left out, and the lesson's three framing sections are named. */
export const LESSON_STYLE = `${NOTE_ONLY_PATTERNS.reduce((text, line) => text.replace(line, ''), FORBIDDEN_PHRASES)}

IN A LESSON: "where-we-are" recalls what the earlier lessons established, "summary" gives the points to carry forward and "whats-next" names the next lesson. That is their job, and the master rule does not forbid it. Do it in plain sentences, with no banned phrase. In the "summary" SECTION's takeaway (not the answer's short "summary" field), put first, in at most ${LESSON_LIMITS.earlierSummaryChars} characters in all, what this lesson TAUGHT — the rule, the formula or the method by name: the later lessons are told only those first points.`

/** The accuracy rules of a lesson (in place of the note's insight and accuracy packs). */
export function lessonAccuracy(hasSources: boolean): string {
  return `LESSON ACCURACY RULES:
1. COURSE comes first. Where the level or difficulty text in TASK differs from COURSE — for example "define every term" or "assume no prior knowledge" — follow COURSE: define only this lesson's NEW TERMS, use the terms already taught freely, and assume exactly what the earlier lessons said. Three cases, by name: (a) the figures of an example are the lesson's own (the running case's, or assumed and said to be), while every rate, threshold and date of law is a source's; (b) where the difficulty text asks for several worked examples or scenarios, this lesson has ONE worked example, in "worked-example", and small illustrations elsewhere; (c) where the subject rules ask for a caveat about a rate, a threshold or the tax year, in ANY wording — "the tax year stated in your study materials", "state the assumed tax year", "subject to annual change", "rates change", or that a figure is "illustrative" and must be verified — write NO such caveat in a lesson and name no assumed tax year, even where the subject rules call it non-negotiable: when DATE gives a date, say once in the teaching that the tax figures are as at that date; when DATE gives none, state no tax figure that a source does not support.
2. ${hasSources
    ? 'Every statement of what a standard, a law, a regulator or a tax authority requires, and every rate, threshold or deadline, must be supported by a passage under SOURCES and cited: each source by its own id in square brackets, never a range such as [s1]-[s3] and never round brackets. For a section of an Act write "section 2" in words, never "(s2)". Ordinary explanation, arithmetic and the working of an example are your own and need no citation. What the sources do not support, leave out. In "sources-used" write each source\'s id and what the lesson took from it, never its title, its publisher or the name of any organisation: the id is enough.'
    : 'No sources are given, so teach from established general knowledge of the subject. Never invent a paragraph reference, a rate, a threshold or a deadline: where a figure is not reliably known, teach the idea without it.'}
3. Name a standard by its name and number only where ${hasSources ? 'a source names it' : 'you are sure of it'}; never quote its text.
4. Keep apart what is required, what is common practice, and what varies by business, jurisdiction or agreement. Where more than one framework is in play, label each.
5. The worked example uses the running case exactly as COURSE gives it: its name and its figures, unchanged, whether they are round or not. Where the example needs a figure the case does not give, invent a realistic one for the same business and say that it is assumed. Never bring another business into the worked example. The running case is this course's own invented business, so using it meets the originality rules.
6. The practice questions use figures different from the worked example's: a small invented business of your own (never a real company or person), so that the learner works the same idea on new numbers.
7. State a formula in your own words or in symbols.`
}

export function lessonQualityCheck(hasSources: boolean): string {
  return `QUALITY SELF-CHECK — RUN BEFORE FINALISING OUTPUT:
1. Could a learner who has taken only the earlier lessons follow every sentence, with no idea used before it is taught?
2. Does the lesson teach its aim and its outcomes fully, and nothing a later lesson will teach?
3. Is each new term defined once, in its own definition block, at the point where it is first needed?
4. Does the worked example use the running case's name and figures exactly as given, with every step shown and the arithmetic right?
5. Can each practice question be answered from this lesson and the earlier ones alone, and is each answer correct and complete?
6. ${hasSources ? 'Is every statement that needs support supported by a cited source, and said in your own words?' : 'Is every factual claim reliably known, with no invented reference, rate, threshold or deadline?'}
7. Has every sentence been checked against the forbidden phrases list — zero banned phrases?
8. Would an experienced teacher of the subject call this a clear, accurate and well-paced lesson?
If any answer is no — rewrite that section.`
}

/** The gate's checks of a course lesson in plain words, and only checks that run. The check of an own note is told beside the note itself (compiler.ts). */
export function lessonSelfCheck(hasSources: boolean, teachingFloor: number): string {
  const L = LESSON_LIMITS
  return `THE AUTOMATIC CHECKS YOUR ANSWER WILL FACE:
- The answer is one JSON object with exactly the fields of the OUTPUT template; engine, promptId, promptVersion, blueprint and contentType are copied exactly.
- The title is this lesson's title, as the OUTPUT template gives it. The summary is 120 to 200 characters; keyTerms has 3 to 12 terms.
- "lesson" has exactly outcomesCovered, termsDefined, sourcesCited and sections.
- Every section listed in STRUCTURE is present once, in the given order, with its required block types and a word count inside its range; the total word count is inside the total range. A "teaching" section of fewer than ${teachingFloor} words is refused, and so is a lesson of fewer than ${Math.ceil(FAR_UNDER * LESSON_WORDS.min)} words in all.
- No block is an exam_tip. A check_understanding block stands only in "practice". A takeaway outside "summary", or a worked_example outside "worked-example", is flagged.
- "practice" has ${L.practice.min} to ${L.practice.max} check_understanding blocks.
- Every block has exactly its fields, within its limits; no text contains < or >; every journal entry balances. No text of a block is longer than 1,200 characters (about 180 words): a longer explanation is written as several paragraph blocks.
- "outcomesCovered" lists exactly the outcome ids given for this lesson in COURSE.
- "termsDefined" lists exactly the NEW TERMS given for this lesson, and each has exactly one definition block, with the term written as given. A term from TERMS ALREADY TAUGHT is used, never defined again. A definition block for any other term is flagged: explain such a term in a paragraph.
- The worked example names the running case. A figure of the running case that the example gives with another number, and never with the case's own, is flagged.
- "where-we-are" names the previous lesson's title (when there is one) and "whats-next" names the next lesson's title (when there is one), in words only; a section that does not is flagged.
${hasSources
    ? `- Every source you rely on is cited, in the sections before "sources-used", as its id in square brackets, like [s1]. Two sources at one place are written [s1][s2] — never [s1, s2], (s1), [S1], [S 1] or a range [s1]-[s3]. At least one source is cited; a teaching section that cites none is flagged when another section cites one, and refused when none does.
- At most ${L.cited} sources are cited. "sourcesCited" lists the ids cited in those sections (the site reads the citations from the text itself; a list that differs is flagged); "sources-used" has one paragraph for each cited source, each starting with its id in square brackets and naming no title, publisher or organisation. No id is cited that is not in SOURCES.
- Never copy a source: no run of ${L.copiedRunWords} words (or the whole of a shorter passage) may be the same as a source's passage, and no more than a quarter of a passage may be repeated in pieces. A run of ${L.flaggedRunWords} words is flagged, and so is more than an eighth of a passage repeated in short pieces.`
    : '- SOURCES gives none: "sourcesCited" is an empty list, nothing is cited, and there is no "sources-used" section.'}
- No internal path and no web link appears anywhere.
- No professional body name appears anywhere.
- validAsAt is exactly as the RULES say.
- sourceSectionsCovered is an empty list: a lesson has no source note.
- No forbidden phrase appears.`
}

export const COURSE_LESSON: Blueprint = {
  id: 'course-lesson',
  version: '1.0.0',
  contentTypes: ['course-lesson'],
  purpose: 'One lesson of a designed course: it starts from where the learner is, teaches what the design gives it, works one example on the running case, lets the learner practise, sums up, and points to the next lesson.',
  output: 'lesson',
  sections: [
    { id: 'where-we-are', title: 'Introduction', purpose: 'In a few sentences: what the earlier lessons established that this one needs, and what this lesson adds. The first lesson says what the course is about instead.', minWords: 40, maxWords: 130, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'teaching', title: 'Key concepts', purpose: 'Teach the lesson\'s aim step by step, in the order a learner needs. Open with a heading block of level 2 and put one before each new topic, two to five in all: a few words that NAME the topic, as a textbook\'s headings do ("Debits and credits", "Posting to the ledger"), never a question to the learner and never a word about the lesson itself. Define each new term in its own definition block when it is first needed. Where SOURCES gives sources, cite the ones you rely on.', minWords: 350, maxWords: 900, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'worked-example', title: 'Worked example', purpose: 'One complete worked example on the running case, with its figures, every step shown.', minWords: 150, maxWords: 500, requiredBlockTypes: ['worked_example'], optional: false },
    { id: 'practice', title: 'Check your understanding', purpose: 'Two to four check_understanding blocks: questions the learner answers alone, each with its answer, on the same ideas with figures different from the worked example\'s.', minWords: 80, maxWords: 300, requiredBlockTypes: ['check_understanding'], optional: false },
    { id: 'summary', title: 'Summary', purpose: 'The points to carry forward, as a takeaway block.', minWords: 30, maxWords: 150, requiredBlockTypes: ['takeaway'], optional: false },
    { id: 'whats-next', title: 'Looking ahead', purpose: 'One or two sentences naming the next lesson and why it follows. The last lesson says what the learner can now do.', minWords: 15, maxWords: 80, requiredBlockTypes: ['paragraph'], optional: false },
    { id: 'sources-used', title: 'Sources used', purpose: 'One short paragraph for each cited source: it starts with the source id in square brackets, then says in a few words what the lesson took from it.', minWords: 5, maxWords: 250, requiredBlockTypes: ['paragraph'], optional: true },
  ],
  totalWords: { min: LESSON_WORDS.min, max: LESSON_WORDS.max },
  rules: [
    'This is ONE lesson of ONE journey. Use what the earlier lessons taught without teaching it again; never use an idea that no earlier lesson and not this lesson has taught.',
    'Teach only this lesson\'s aim and outcomes. Do not run ahead into what a later lesson will teach.',
    'A definition block is used only for this lesson\'s NEW TERMS: exactly one block for each, with the term written as COURSE gives it.',
    'Use the running case, with its name and its figures as given, for the worked example. Do not bring another business into the worked example.',
    'When SOURCES gives sources, rely on them: say only what they support, in your own words, and cite each one you rely on as its id in square brackets, like [s1] (two at one place: [s1][s2]). A reader never sees a citation: put it after the statement it supports, and never use it as a word of the sentence (not "According to [s1], …", not "[s1] says …"), so that every sentence reads whole with the citations taken out. Never write a source\'s address, and never cite a source that is not given.',
    'Name the neighbours in words only: the previous lesson in "where-we-are" and the next lesson in "whats-next" by their titles, each introduced before it is named: In the previous lesson, "…", you saw …; The next lesson, "…", shows … . Never write an address: the site adds the links.',
    'The answer\'s "title" is this lesson\'s title, exactly as given.',
  ],
}

/** A "teaching" section under this many words is refused (the range itself is only advised). */
export const LESSON_TEACHING_FLOOR = Math.floor(COURSE_LESSON.sections[1].minWords / 2)
