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

export interface HeadingBlock { type: 'heading'; level: 2 | 3; text: string }
export interface ParagraphBlock { type: 'paragraph'; text: string }
export interface DefinitionBlock { type: 'definition'; term: string; text: string }
export interface WorkedExampleBlock { type: 'worked_example'; title: string; scenario: string; steps: string[]; answer: string }
export interface CalculationStep { label: string; working: string; result: string }
export interface CalculationBlock { type: 'calculation'; title: string; steps: CalculationStep[] }
export interface JournalLine { account: string; debit: number | null; credit: number | null }
export interface JournalEntryBlock { type: 'journal_entry'; title: string; narrative?: string; lines: JournalLine[] }
export interface TableBlock { type: 'table'; caption: string; columns: string[]; rows: string[][] }
export interface KeyPointBlock { type: 'key_point'; text: string }
export interface CommonMistakeBlock { type: 'common_mistake'; mistake: string; correction: string }
export interface ExamTipBlock { type: 'exam_tip'; text: string }
export interface CheckUnderstandingBlock { type: 'check_understanding'; question: string; answer: string }
export interface TakeawayBlock { type: 'takeaway'; points: string[] }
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
  videoLength?: 'short' | 'standard' | 'deep'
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

/** One topic the writer may choose: its fixed address and its subject's address. */
export interface TopicChoice { slug: string; subject: string }

// ── Source note ──────────────────────────────────────────────────────────────

export interface SourceSection { id: string; heading: string; text: string; words: number }
export interface SourceNote { title: string; sections: SourceSection[]; words: number }

// ── Blueprints ───────────────────────────────────────────────────────────────

export type BlueprintOutput = 'document' | 'questionSet' | 'explainer' | 'script'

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

export type EngineOutput = DocumentOutput | QuestionSetOutput | ExplainerOutput | ScriptOutput

// ── Scorecard ────────────────────────────────────────────────────────────────

export interface Scorecard {
  ok: boolean
  score: number
  findings: Finding[]
  output: EngineOutput | null
  stats: { words: number; sections: number; questions: number; blocks: number }
  notChecked: string[]
}
