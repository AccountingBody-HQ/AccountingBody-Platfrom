import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as api from './index'
import { ARTICLE_BRIEF } from './fixtures/briefs'
import { documentOutput } from './fixtures/outputs'

const PUBLIC_NAMES = [
  'ACADEMIC_AREAS', 'ACADEMIC_REVIEW_VERSION', 'CHECK_LIMITS', 'CLAIMS_CHECK_VERSION', 'CLAIMS_VERDICTS', 'checkAcademicAnswer', 'checkClaimsAnswer', 'compileAcademicPrompt', 'compileClaimsPrompt', 'isCheckPrompt', 'marksOf', 'sentencesOf',
  'NEWS_CLOSING', 'NEWS_LIMITS', 'NEWS_SECTION_IDS', 'newsDay', 'ASSESSMENT_KINDS', 'DESIGN_STEP_LESSONS', 'checkLessonStep', 'framePromptText', 'lessonStepPromptText', 'lessonsOfSteps', 'mergeDesignSteps', 'planDesignSteps', 'COURSE_SIZES', 'COURSE_SIZE_IDS', 'DESIGN_LIMITS', 'LESSON_LIMITS', 'LESSON_SECTION_IDS', 'LESSON_TEACHING_FLOOR', 'OUTCOME_WEAK_VERBS', 'changedFigures', 'copiedPlaces', 'copiedShare', 'copiesRun', 'courseSizeOf', 'designKey', 'lookAlikeCitations',
  'BLOCK_TYPES', 'BLUEPRINTS', 'BLUEPRINT_IDS', 'BODY_NAMES', 'BODY_NAME_RULE', 'CHECK_ORDER', 'CONTENT_TYPES',
  'DIFFICULTIES', 'ENGINE_NAME', 'ENGINE_VERSION', 'ETICPA_LEVELS', 'ETICPA_MODULES', 'FAR_OVER', 'FAR_UNDER', 'JURISDICTIONS', 'LEVEL_IDS',
  'PACKS', 'PACKS_FINGERPRINT', 'SCRIPT_ELEMENT_TYPES', 'SCRIPT_LAYOUTS', 'SCRIPT_LIMITS', 'SCRIPT_PURPOSES', 'STEP_SIZE', 'SUBJECT_KEYS',
  'VIDEO_LENGTHS', 'VIDEO_LENGTH_IDS', 'VISUAL_PHRASES', 'videoLengthOf', 'FILMS', 'FILM_FORMATS', 'filmSources', 'chartOf',
  'aimFor', 'blocksToText', 'blueprintFor', 'ceilingOf', 'compilePrompt', 'compileReviewerPrompt', 'countWords', 'earlierQuestionsOf', 'extractJson',
  'isCompiled', 'mergeStepAnswers', 'parseReviewerNotes', 'planSteps', 'renderBlocks', 'renderDocument', 'runGate', 'sectionBlocks',
  'sectionsFor', 'shortenPromptText', 'sourceFromHtml', 'stepPromptText', 'subjectContext', 'toSubjectKey', 'tooLongOnly', 'validateBlocks', 'twinKey', 'validateBrief', 'weakOutcomeVerb',
]

describe('public API', () => {
  it('exports exactly the agreed names, nothing more', () => {
    expect(Object.keys(api).sort()).toEqual([...PUBLIC_NAMES].sort())
  })

  it('index.ts holds re-exports only', () => {
    const source = readFileSync(path.join(__dirname, 'index.ts'), 'utf8')
    const code = source.split('\n').filter(line => line.trim() !== '' && !line.trim().startsWith('//'))
    const joined = code.join('\n')
    expect(joined).not.toMatch(/\b(function|const|let|var|class)\b/)
    expect(joined.replace(/export (type )?\{[^}]*\} from '[^']+'/g, '').trim()).toBe('')
  })

  it('runs end to end: compile, check the answer, render it', () => {
    const compiled = api.compilePrompt(ARTICLE_BRIEF)
    if (!api.isCompiled(compiled)) throw new Error('not compiled')
    const card = api.runGate(JSON.stringify(documentOutput(compiled)), compiled)
    expect(card.ok).toBe(true)
    expect(card.score).toBe(100)
    const output = card.output
    if (!output || !('document' in output)) throw new Error('no document')
    const html = api.renderBlocks(output.document.sections[0].blocks)
    expect(html.startsWith('<p class="ce-paragraph">')).toBe(true)
    const page = api.renderDocument(output, api.sectionsFor(api.blueprintFor(output.contentType)))
    expect(page.startsWith('<h2>')).toBe(true)
  })
})
