// The content engine's public API. Re-exports only: E2 (the Content Studio)
// calls compilePrompt, then runGate on the answer, then renderBlocks (or
// renderDocument for a note or guide).
export { ENGINE_NAME, ENGINE_VERSION } from './version'
export {
  BLOCK_TYPES,
  BLUEPRINT_IDS,
  CHECK_ORDER,
  CONTENT_TYPES,
  DIFFICULTIES,
  JURISDICTIONS,
  LEVEL_IDS,
  SUBJECT_KEYS,
} from './types'
export type {
  AssessmentBrief,
  AssessmentCase,
  AssessmentLesson,
  AssessmentOutput,
  AssessmentQuestion,
  Block,
  BlockType,
  Blueprint,
  BlueprintId,
  BlueprintSection,
  Brief,
  BriefQuestion,
  CheckId,
  CompileFailure,
  CompiledPrompt,
  ContentType,
  CourseDesign,
  CourseDesignOutput,
  Difficulty,
  DocumentOutput,
  EarlierLesson,
  EngineOutput,
  ExplainerOutput,
  KeptSource,
  LessonCourse,
  LessonOutput,
  NewsBrief,
  NewsOutput,
  NewsSourceKind,
  ScriptElement,
  ScriptOutput,
  EpisodeOutput,
  FilmBrief,
  FilmFormat,
  FilmMaterial,
  FilmOutput,
  FilmScene,
  ScriptScene,
  Finding,
  Jurisdiction,
  LevelId,
  Question,
  Scorecard,
  SourceNote,
  SubjectKey,
  SubjectRules,
  TaughtTerm,
} from './types'
export { PACKS, PACKS_FINGERPRINT } from './packs/index'
export { subjectContext, toSubjectKey } from './packs/subjects'
export { ETICPA_LEVELS, ETICPA_MODULES } from './packs/jurisdictions'
export { BODY_NAMES, BODY_NAME_RULE } from './packs/body-names'
export { blocksToText, countWords, validateBlocks } from './blocks'
export { renderBlocks, renderDocument, sectionBlocks } from './render'
export { sourceFromHtml } from './source'
export { BLUEPRINTS, blueprintFor, sectionsFor } from './blueprints/index'
export { SCRIPT_ELEMENT_TYPES, SCRIPT_LAYOUTS, SCRIPT_LIMITS, SCRIPT_PURPOSES, VIDEO_LENGTHS, VIDEO_LENGTH_IDS, videoLengthOf } from './blueprints/lesson-script'
export type { VideoLength, VideoLengthSpec } from './blueprints/lesson-script'
export { VISUAL_PHRASES } from './script-gate'
export { FILMS, FILM_FORMATS, filmSources } from './blueprints/film-script'
export { chartOf } from './film-figures'
export { ASSESSMENT_KINDS, COURSE_SIZES, COURSE_SIZE_IDS, DESIGN_LIMITS, OUTCOME_WEAK_VERBS, courseSizeOf, weakOutcomeVerb } from './blueprints/course-design'
export type { CourseSize, CourseSizeSpec } from './blueprints/course-design'
export { designKey, twinKey } from './design-gate'
export { LESSON_LIMITS, LESSON_SECTION_IDS, LESSON_TEACHING_FLOOR } from './blueprints/course-lesson'
export { changedFigures, copiedPlaces, copiedShare, copiesRun, lookAlikeCitations } from './lesson-gate'
export { validateBrief } from './brief'
export { compilePrompt, compileReviewerPrompt, isCompiled } from './compiler'
export { extractJson } from './parse'
export {
  ACADEMIC_REVIEW_VERSION, CHECK_LIMITS, CLAIMS_CHECK_VERSION, CLAIMS_VERDICTS, checkAcademicAnswer, checkClaimsAnswer, compileAcademicPrompt, compileClaimsPrompt, isCheckPrompt, marksOf, sentencesOf,
} from './quality-checks'
export type { AcademicAreaResult, AcademicFinding, AcademicInput, AcademicResult, CheckFailure, CheckPrompt, ClaimsInput, ClaimsResult, ClaimsSection, ClaimsStatement, ClaimsVerdict, NumberedSentence } from './quality-checks'
export { ACADEMIC_AREAS } from './packs/academic'
export type { AcademicArea } from './packs/academic'
export { runGate } from './gate'
export { shortenPromptText, tooLongOnly } from './shorten'
export { FAR_OVER, FAR_UNDER, aimFor, ceilingOf } from './word-limits'
export { STEP_SIZE, earlierQuestionsOf, mergeStepAnswers, planSteps, stepPromptText } from './steps'
export { DESIGN_STEP_LESSONS, checkLessonStep, framePromptText, lessonStepPromptText, lessonsOfSteps, mergeDesignSteps, planDesignSteps } from './design-steps'
export type { DesignLessonStep, DesignPlan } from './design-steps'
export type { EarlierQuestion, StepPlan } from './steps'
export { parseReviewerNotes } from './reviewer-notes'
export type { ReviewerNote } from './reviewer-notes'
export { NEWS_CLOSING, NEWS_LIMITS, NEWS_SECTION_IDS } from './blueprints/news'
export { newsDay } from './news-gate'
