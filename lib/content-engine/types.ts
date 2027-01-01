// Shared types for the content engine. Lists of allowed values are kept as
// constant arrays so the types and the run-time checks come from one place.

export const CONTENT_TYPES = [
  'article',
  'study-note',
  'exam-technique-guide',
  'practice-question-set',
  'question-explainer',
  'subject-overview',
  'accounting-guide',
  'management-accounting-guide',
  'tax-guide',
  'audit-assurance-guide',
  'financial-management-guide',
  'ethics-professional-standards-guide',
  'business-law-regulation-guide',
  'lesson-script',
  'course-design',
  'course-lesson',
  'course-assessment',
  'news-analysis',
  'news-brief',
  'podcast-episode',
  'documentary-script',
  'news-film-script',
] as const
export type ContentType = (typeof CONTENT_TYPES)[number]

export const BLUEPRINT_IDS = [
  'article',
  'study-note',
  'exam-technique-guide',
  'practice-question-set',
  'question-explainer',
  'subject-overview',
  'topic-guide',
  'lesson-script',
  'course-design',
  'course-lesson',
  'course-assessment',
  'news-analysis',
  'news-brief',
  'podcast-episode',
  'documentary-script',
  'news-film-script',
] as const
export type BlueprintId = (typeof BLUEPRINT_IDS)[number]

// QF-4c (D525): 'qualification' is a qualification added in the admin Subjects
// list; its brief carries qualificationRules (name, address, AI writing rules).
export const LEVEL_IDS = ['acca', 'cima', 'icaew', 'aat', 'eticpa-cpa', 'eticpa-atq', 'qualification'] as const
export type LevelId = (typeof LEVEL_IDS)[number]

export const SUBJECT_KEYS = [
  'financial-accounting',
  'financial-management',
  'management-accounting',
  'financial-market',
  'business-management',
  'audit-assurance',
  'taxation',
  'economics',
  'ethics-professional-standards',
  'business-law-regulation',
  'general',
] as const
export type SubjectKey = (typeof SUBJECT_KEYS)[number]

// QF-4c: 'us-gaap' (a US-market qualification) and 'local-gaap' (another market) — rules only (D335).
export const JURISDICTIONS = ['uk-ifrs', 'ethiopia', 'us-gaap', 'local-gaap'] as const
export type Jurisdiction = (typeof JURISDICTIONS)[number]

export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]

// ── Blocks ───────────────────────────────────────────────────────────────────

export const BLOCK_TYPES = [
  'heading',
  'paragraph',
  'definition',
  'worked_example',
  'calculation',
  'journal_entry',
  'table',
  'key_point',
  'common_mistake',
  'exam_tip',
  'check_understanding',
  'takeaway',
  'list',
] as const
export type BlockType = (typeof BLOCK_TYPES)[number]

// `label`: the small words over a box, set by lib/lesson-form.ts alone for a lesson's reader ('' = none). No answer may bring one: the gate refuses a field it does not know.
export interface HeadingBlock { type: 'heading'; level: 2 | 3; text: string }
export interface ParagraphBlock { type: 'paragraph'; text: string }
export interface DefinitionBlock { type: 'definition'; term: string; text: string }
export interface WorkedExampleBlock { type: 'worked_example'; title: string; scenario: string; steps: string[]; answer: string; label?: string }
export interface CalculationStep { label: string; working: string; result: string }
export interface CalculationBlock { type: 'calculation'; title: string; steps: CalculationStep[] }
export interface JournalLine { account: string; debit: number | null; credit: number | null }
export interface JournalEntryBlock { type: 'journal_entry'; title: string; narrative?: string; lines: JournalLine[] }
export interface TableBlock { type: 'table'; caption: string; columns: string[]; rows: string[][] }
export interface KeyPointBlock { type: 'key_point'; text: string }
export interface CommonMistakeBlock { type: 'common_mistake'; mistake: string; correction: string }
export interface ExamTipBlock { type: 'exam_tip'; text: string }
export interface CheckUnderstandingBlock { type: 'check_understanding'; question: string; answer: string; label?: string }
export interface TakeawayBlock { type: 'takeaway'; points: string[]; label?: string }
export interface ListBlock { type: 'list'; style: 'bullet' | 'number'; items: string[] }

export type Block =
  | HeadingBlock
  | ParagraphBlock
  | DefinitionBlock
  | WorkedExampleBlock
  | CalculationBlock
  | JournalEntryBlock
  | TableBlock
  | KeyPointBlock
  | CommonMistakeBlock
  | ExamTipBlock
  | CheckUnderstandingBlock
  | TakeawayBlock
  | ListBlock

// ── Findings ─────────────────────────────────────────────────────────────────

/** Every check, in the order the scorecard lists them. */
export const CHECK_ORDER = [
  'brief.fields',
  'parse.json',
  'parse.cleaned',
  'envelope.engine',
  'envelope.prompt',
  'envelope.blueprint',
  'envelope.fields',
  'structure.sections',
  'blocks.shape',
  'blocks.markup',
  'blocks.journal',
  'blocks.required',
  'words.section',
  'words.total',
  'links.internal',
  'body.names',
  'tax.validAsAt',
  'dup.title',
  'coverage.source',
  'style.forbidden',
  'q.count',
  'q.shape',
  'q.options',
  'q.banned',
  'q.answer',
  'q.balance',
  'q.letterRefs',
  'q.explanation',
  'q.dupStem',
  'q.source',
  'script.scenes',
  'script.cues',
  'script.screen',
  'script.narration',
  'script.audio',
  'script.upload',
  'design.shape',
  'design.outcomes',
  'design.assessment',
  'design.lessons',
  'design.order',
  'design.terms',
  'design.unique',
  'design.size',
  'design.case',
  'lesson.shape',
  'lesson.title',
  'lesson.outcomes',
  'lesson.terms',
  'lesson.case',
  'lesson.neighbours',
  'lesson.sources',
  'lesson.own-words',
  'news.shape',
  'news.sources',
  'news.figures',
  'news.dates',
  'news.reading',
  'news.advice',
  'news.fairness',
  'news.persons',
  'news.quotes',
  'news.own-words',
] as const
export type CheckId = (typeof CHECK_ORDER)[number]

export type Severity = 'error' | 'warning' | 'info'

export interface Finding {
  check: CheckId
  severity: Severity
  message: string
  path?: string
}

// ── Brief ────────────────────────────────────────────────────────────────────

export interface BriefSource { contentId: string; title: string; slug: string; html: string }
export interface RelatedNote { title: string; slug: string; path: string }
export interface BriefQuestion { questionText: string; options: string[]; correctIndex: number; explanation: string }

export interface Brief {
  contentType: ContentType
  topic: string
  level: LevelId
  subject: SubjectKey
  jurisdiction: Jurisdiction
  difficulty?: Difficulty
  eticpa?: { level: string; module: string }
  source?: BriefSource
  relatedNotes?: RelatedNote[]
  avoidTitles?: string[]
  /** YYYY-MM-DD; required when the subject is taxation or the content type is tax-guide. */
  validAsAt?: string
  /** practice-question-set only: 10-25, default 20. */
  questionCount?: number
  /** question-explainer only. */
  question?: BriefQuestion
  /** lesson-script only (MV-1): the length of the video and episode. */
  videoLength?: 'short' | 'standard' | 'deep' | 'upright'
  /** course-design only (the course system, A2): how many lessons and chapters the course has. */
  courseSize?: 'short' | 'standard' | 'long'
  /** course-lesson only (A2), and always with it: this lesson's place in its course. */
  course?: LessonCourse
  /** course-lesson only: the terms earlier lessons taught, each with the lesson that taught it. */
  taught?: TaughtTerm[]
  /** course-lesson only: one short summary of every earlier lesson, in order. */
  earlier?: EarlierLesson[]
  /** course-lesson: the kept sources the lesson may rely on and cite, ids s1, s2, …; course-design: the research pack the course is planned with (never cited). */
  sources?: KeptSource[]
  /** course-lesson only: a published note of our own that this lesson is adapted from. It is no source: it is never cited, and what it states of a rule needs a source of its own. */
  ownNote?: { title: string; text: string }
  /** course-design only: who the course is for and what it is for, in the words of the person who asked for it. */
  courseBrief?: { audience: string; aim: string }
  /** news-analysis and news-brief only (D1a), and always with them, beside `sources`. */
  news?: NewsBrief
  /** documentary-script and news-film-script only (C6, D2), and always with them: which film, and the published texts it is made from. */
  film?: FilmBrief
  /** course-assessment only (B3b), and always with it: the item of the approved design, and the kept lessons it is set on. */
  assessment?: AssessmentBrief
  /**
   * S-1d (D450): a subject from the admin Subjects list: a subject added there
   * (its address, name and AI writing rules; empty rules → the general rules),
   * or a built-in subject whose AI writing rules box is filled (those rules
   * replace its built-in ones). Absent → the subject key's built-in rules, as
   * before, so every earlier brief (and prompt id) is unchanged.
   */
  subjectRules?: SubjectRules
  /**
   * QF-4c (D525): a qualification added in the admin Subjects list (level
   * 'qualification' only, and always with it): its address, name and AI
   * writing rules (empty rules → the general professional calibration).
   */
  qualificationRules?: SubjectRules
  /**
   * TP-1 (D602, D607): the admin topic list (shown topics, each under its
   * subject). Given only to a note (document output): the writer then returns
   * "topics", 1 to 3 of these addresses, and the note is saved with them.
   * Absent → no topics are asked for, so every earlier brief (and prompt id) is unchanged.
   */
  topicChoices?: TopicChoice[]
}

export interface SubjectRules { slug: string; name: string; rules: string }

export interface LessonNeighbour { title: string; aim: string }
export interface LessonCourse {
  title: string
  /** Who the course is for, and what a learner needs before it: the design's own words. */
  audience: string
  prerequisites: string[]
  lessonId: string
  lessonTitle: string
  aim: string
  outcomes: { id: string; text: string }[]
  introduces: string[]
  example: string
  runningCase: { name: string; about: string; figures: { label: string; value: string }[] }
  previous: LessonNeighbour | null
  next: LessonNeighbour | null
}
export interface TaughtTerm { term: string; lesson: string }
export interface EarlierLesson { lesson: string; title: string; summary: string }
export interface KeptSource { id: string; title: string; publisher: string; readOn: string; passage: string }
/** What a source of a news item is: the authority or the company itself, or the press. Only the first carries a fact alone. */
export type FilmFormat = 'documentary' | 'news-brief' | 'news-analysis' | 'news-round-up'
/** A published text a film is made from: a study note (cited by its own id, m1) or a news item (its kept sources are cited, s1 …; their marks stand in its text). */
export interface FilmMaterial { id: string; kind: 'note' | 'news'; title: string; text: string; sources: { id: string; line: string }[] }
export interface FilmBrief { format: FilmFormat; materials: FilmMaterial[] }

export type NewsSourceKind = 'official' | 'press'
/** The event a news item reports: in the words of the person who chose it, its day, for whom it is written, and the kind of each source, in the order of `sources`. */
export interface NewsBrief { event: string; happenedOn: string; audience: string; kinds: NewsSourceKind[] }
/** A kept lesson an assessment item may test: the outcomes it serves and its own text, as written. */
export interface AssessmentLesson { id: string; title: string; outcomes: string[]; text: string }
export interface AssessmentBrief {
  courseTitle: string
  /** Who the course is for: the design's own words. */
  audience: string
  /** The item as the approved design planned it, with the text of every outcome it proves. */
  item: { id: string; kind: 'quiz' | 'exercise' | 'case'; title: string; outcomes: { id: string; text: string }[] }
  runningCase: { name: string; about: string; figures: { label: string; value: string }[] }
  /** Every kept lesson that serves an outcome of the item, in the course's order. */
  lessons: AssessmentLesson[]
}

/** One topic the writer may choose: its fixed address and its subject's address. */
export interface TopicChoice { slug: string; subject: string }

// ── Source note ──────────────────────────────────────────────────────────────

export interface SourceSection { id: string; heading: string; text: string; words: number }
export interface SourceNote { title: string; sections: SourceSection[]; words: number }

// ── Blueprints ───────────────────────────────────────────────────────────────

export type BlueprintOutput = 'document' | 'questionSet' | 'explainer' | 'script' | 'courseDesign' | 'lesson' | 'assessment' | 'news' | 'episode' | 'film'

export interface BlueprintSection {
  id: string
  title: string
  purpose: string
  minWords: number
  maxWords: number
  requiredBlockTypes: BlockType[]
  optional: boolean
}

export interface BlueprintPreset {
  subject: SubjectKey
  emphasis: string
  extraSections?: BlueprintSection[]
}

export interface Blueprint {
  id: BlueprintId
  version: '1.0.0'
  contentTypes: ContentType[]
  purpose: string
  output: BlueprintOutput
  sections: BlueprintSection[]
  totalWords: { min: number; max: number }
  presets?: Partial<Record<ContentType, BlueprintPreset>>
  rules: string[]
}

// ── Compiled prompt ──────────────────────────────────────────────────────────

export interface CompiledPrompt {
  promptId: string
  promptVersion: string
  blueprintId: BlueprintId
  preset?: ContentType
  brief: Brief
  source: SourceNote | null
  text: string
  expected: { sectionIds: string[]; questionCount?: number }
}

export interface CompileFailure { findings: Finding[] }

// ── Engine output (the one JSON contract) ────────────────────────────────────

export interface Question {
  id: string
  type: 'multiple-choice'
  questionText: string
  options: string[]
  correctIndex: number
  explanation: string
  writingModelAnswer: null
  writingExplanation: null
  caseId: null
  primaryTopic: string
  difficulty: Difficulty
  timeTargetMinutes: number
  points: number
  sourceSection: string
}

export interface DocumentSection { id: string; blocks: Block[] }

export interface EngineOutputBase {
  engine: 'ab-content-engine'
  promptId: string
  promptVersion: string
  blueprint: BlueprintId
  contentType: ContentType
  title: string
  summary: string
  keyTerms: string[]
  /** TP-1: only when the brief gave topicChoices: 1 to 3 of their addresses. */
  topics?: string[]
  validAsAt: string | null
  sourceSectionsCovered: string[]
}

export interface DocumentOutput extends EngineOutputBase { document: { sections: DocumentSection[] } }
export interface QuestionSetOutput extends EngineOutputBase { questionSet: { questions: Question[] } }
export interface ExplainerOutput extends EngineOutputBase { explainer: { blocks: Block[] } }

/** One item that appears on screen as its narration line starts (lesson script, MV-1). */
export interface ScriptElement { cue: number; type: string; title: string; text: string }
export interface ScriptScene {
  id: number
  purpose: string
  layout: string
  kicker: string
  heading: string
  subheading: string
  elements: ScriptElement[]
  narration: string[]
}
export interface ScriptOutput extends EngineOutputBase {
  script: { thumbnailText: string; description: string; tags: string[]; scenes: ScriptScene[] }
}

/** A conversation of two voices for the podcast (C4). */
export interface EpisodeLine { who: 'host' | 'guest'; text: string }
export interface EpisodePart { title: string; lines: EpisodeLine[] }
export interface EpisodeOutput extends EngineOutputBase { episode: { description: string; tags: string[]; parts: EpisodePart[] } }

/** A film (C6, D2): scenes of evidence, each beside its sources; `reading` marks what is our own reading. */
export interface FilmElement { cue: number; title: string; text: string }
export interface FilmScene { id: number; layout: string; reading: boolean; kicker: string; heading: string; subheading: string; sources: string[]; elements: FilmElement[]; narration: string[] }
export interface FilmOutput extends EngineOutputBase {
  film: { question: string; thumbnailText: string; description: string; tags: string[]; scenes: FilmScene[] }
}

/** The design of a course (the course system, A2): structured data, checked by rule. */
export interface DesignOutcome { id: string; text: string }
export interface DesignAssessmentItem { id: string; kind: string; title: string; outcomes: string[] }
export interface DesignFigure { label: string; value: string }
export interface DesignChapter { id: string; title: string; aim: string }
export interface DesignLesson {
  id: string
  chapter: string
  title: string
  aim: string
  outcomes: string[]
  introduces: string[]
  buildsOn: string[]
  searchPhrase: string
  example: string
}
export interface CourseDesign {
  audience: string
  prerequisites: string[]
  outcomes: DesignOutcome[]
  assessment: DesignAssessmentItem[]
  runningCase: { name: string; about: string; figures: DesignFigure[] }
  chapters: DesignChapter[]
  lessons: DesignLesson[]
  completion: string
  media: string
}
export interface CourseDesignOutput extends EngineOutputBase { courseDesign: CourseDesign }

/** One lesson of a designed course (A2): the seven sections and what the gate ties to the course. */
export interface LessonOutput extends EngineOutputBase {
  lesson: { outcomesCovered: string[]; termsDefined: string[]; sourcesCited: string[]; sections: DocumentSection[] }
}

/** One news item (D1a): its sections, the sources it cites and the persons it names, each with the public role. */
export interface NewsOutput extends EngineOutputBase {
  news: { personsNamed: { name: string; role: string }[]; sourcesCited: string[]; sections: DocumentSection[] }
}

/** One assessment item of a designed course (B3b): a question set of one kind, each question tied to a kept lesson and an outcome. */
export interface AssessmentQuestion {
  id: string
  type: 'multiple-choice' | 'scenario' | 'writing'
  lesson: string
  outcome: string
  questionText: string
  options: string[]
  correctIndex: number | null
  explanation: string | null
  writingModelAnswer: string | null
  writingExplanation: string | null
  caseId: string | null
  primaryTopic: string
  difficulty: Difficulty
  timeTargetMinutes: number
  points: number
}
export interface AssessmentCase { caseId: string; title: string; exhibit: string }
export interface AssessmentOutput extends EngineOutputBase {
  assessment: { item: string; kind: 'quiz' | 'exercise' | 'case'; case: AssessmentCase | null; questions: AssessmentQuestion[] }
}

export type EngineOutput = DocumentOutput | QuestionSetOutput | ExplainerOutput | ScriptOutput | CourseDesignOutput | LessonOutput | AssessmentOutput | NewsOutput | EpisodeOutput | FilmOutput

// ── Scorecard ────────────────────────────────────────────────────────────────

export interface Scorecard {
  ok: boolean
  score: number
  findings: Finding[]
  output: EngineOutput | null
  stats: { words: number; sections: number; questions: number; blocks: number }
  notChecked: string[]
}
