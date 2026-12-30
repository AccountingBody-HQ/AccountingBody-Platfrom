// Strict check of a brief. The compiler refuses any brief with an error and
// returns the findings instead; nothing here throws.
import { blueprintFor } from './blueprints/index'
import { countWords, isRecord } from './blocks'
import { ASSESSMENT_BRIEF_LIMITS } from './blueprints/course-assessment'
import { ASSESSMENT_KINDS, COURSE_SIZE_IDS, DESIGN_LIMITS } from './blueprints/course-design'
import { LESSON_LIMITS } from './blueprints/course-lesson'
import { NEWS_LIMITS } from './blueprints/news'
import { designKey } from './design-gate'
import { FILM_FORMATS, FILM_LIMITS, filmSpec } from './blueprints/film-script'
import { VIDEO_LENGTH_IDS } from './blueprints/lesson-script'
import { ETICPA_LEVELS, ETICPA_MODULES } from './packs/jurisdictions'
import {
  CONTENT_TYPES,
  DIFFICULTIES,
  JURISDICTIONS,
  LEVEL_IDS,
  SUBJECT_KEYS,
  type Brief,
  type Finding,
} from './types'

const BRIEF_FIELDS = [
  'contentType', 'topic', 'level', 'subject', 'jurisdiction', 'difficulty', 'eticpa', 'source',
  'relatedNotes', 'avoidTitles', 'validAsAt', 'questionCount', 'question', 'videoLength', 'subjectRules', 'qualificationRules', 'topicChoices', 'courseSize', 'course', 'taught', 'earlier', 'sources', 'ownNote', 'courseBrief', 'assessment', 'news', 'film',
]

// S-1d: the admin Subjects list's limits (lib/subjects-rules.ts SUBJECT_LIMITS; a test keeps them the same).
export const SUBJECT_RULES_LIMITS = { slug: 60, name: 60, rules: 20000 } as const
const SUBJECT_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** TP-1: the most topics a brief's topic list may hold. */
export const TOPIC_CHOICES_MAX = 400
/** TP-1: the most topics a note carries (lib/topics-rules.ts TOPIC_LIMITS.noteTopics; a test keeps them the same). */
export const NOTE_TOPICS_MAX = 3

export const QUESTION_COUNT_DEFAULT = 20
export const QUESTION_COUNT_MIN = 10
export const QUESTION_COUNT_MAX = 25

/** A real calendar date written YYYY-MM-DD. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  if (m < 1 || m > 12 || d < 1) return false
  const days = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return d <= days[m - 1]
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).indexOf(value) >= 0
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

/** Strict check of a brief: the brief itself (unchanged) when there is no error, else null. */
export function validateBrief(value: unknown): { brief: Brief | null; findings: Finding[] } {
  const findings: Finding[] = []
  const fail = (field: string, message: string) =>
    findings.push({ check: 'brief.fields', severity: 'error', message, path: `brief.${field}` })

  if (!isRecord(value)) {
    fail('', 'The brief must be an object.')
    return { brief: null, findings }
  }
  for (const key of Object.keys(value)) {
    if (BRIEF_FIELDS.indexOf(key) < 0) fail(key, `The brief has an unexpected field "${key.slice(0, 40)}".`)
  }

  if (!oneOf(CONTENT_TYPES, value.contentType)) fail('contentType', `The brief needs one of the ${CONTENT_TYPES.length} content types.`)
  if (!isText(value.topic, 300)) fail('topic', 'The brief needs a topic (up to 300 characters).')
  if (!oneOf(LEVEL_IDS, value.level)) fail('level', 'The brief needs a known level.')
  if (!oneOf(SUBJECT_KEYS, value.subject)) fail('subject', 'The brief needs a known subject.')
  if (!oneOf(JURISDICTIONS, value.jurisdiction)) fail('jurisdiction', 'The brief needs a jurisdiction: uk-ifrs, ethiopia, us-gaap or local-gaap.')
  if ('difficulty' in value && !oneOf(DIFFICULTIES, value.difficulty)) fail('difficulty', 'The difficulty must be beginner, intermediate or advanced.')

  if ('eticpa' in value) {
    const e = value.eticpa
    if (!isRecord(e) || Object.keys(e).sort().join(',') !== 'level,module' || typeof e.level !== 'string' || typeof e.module !== 'string') {
      fail('eticpa', 'The ETICPA part needs exactly a level and a module.')
    } else if (ETICPA_LEVELS.indexOf(e.level) < 0) {
      fail('eticpa', 'The ETICPA level is not known.')
    } else if (!ETICPA_MODULES.some(m => m.level === e.level && m.module === e.module)) {
      fail('eticpa', 'The ETICPA module is not an open module of that level.')
    }
  }

  if ('source' in value) {
    const s = value.source
    const ok = isRecord(s) &&
      Object.keys(s).sort().join(',') === 'contentId,html,slug,title' &&
      typeof s.contentId === 'string' && isText(s.title, 300) && typeof s.slug === 'string' && isText(s.html, 2000000)
    if (!ok) fail('source', 'The source needs exactly contentId, title, slug and html, with a title and some html.')
  }

  if ('relatedNotes' in value) {
    const notes = value.relatedNotes
    const ok = Array.isArray(notes) && notes.length <= 50 && notes.every(n =>
      isRecord(n) && Object.keys(n).sort().join(',') === 'path,slug,title' &&
      isText(n.title, 300) && typeof n.slug === 'string' && typeof n.path === 'string' && /^\/[^\s]*$/.test(n.path))
    if (!ok) fail('relatedNotes', 'Each related note needs exactly a title, a slug and a path starting with "/".')
  }

  if ('avoidTitles' in value) {
    const titles = value.avoidTitles
    if (!Array.isArray(titles) || !titles.every(t => typeof t === 'string')) fail('avoidTitles', 'The titles to avoid must be a list of texts.')
  }

  if ('subjectRules' in value) {
    const r = value.subjectRules
    const ok = isRecord(r) && Object.keys(r).sort().join(',') === 'name,rules,slug' &&
      typeof r.slug === 'string' && r.slug.length <= SUBJECT_RULES_LIMITS.slug && SUBJECT_SLUG.test(r.slug) &&
      isText(r.name, SUBJECT_RULES_LIMITS.name) && typeof r.rules === 'string' && r.rules.length <= SUBJECT_RULES_LIMITS.rules
    if (!ok) fail('subjectRules', 'The subject rules need exactly an address, a name (up to 60 characters) and rules (up to 20,000 characters).')
  }

  // QF-4c: an added qualification's level always comes with its rules, and only then.
  if ('qualificationRules' in value) {
    const r = value.qualificationRules
    const ok = isRecord(r) && Object.keys(r).sort().join(',') === 'name,rules,slug' &&
      typeof r.slug === 'string' && r.slug.length <= SUBJECT_RULES_LIMITS.slug && SUBJECT_SLUG.test(r.slug) &&
      isText(r.name, SUBJECT_RULES_LIMITS.name) && typeof r.rules === 'string' && r.rules.length <= SUBJECT_RULES_LIMITS.rules
    if (!ok) fail('qualificationRules', 'The qualification rules need exactly an address, a name (up to 60 characters) and rules (up to 20,000 characters).')
  }
  if ((value.level === 'qualification') !== ('qualificationRules' in value)) {
    fail('qualificationRules', 'A qualification added in the Subjects list needs its rules, and only that level takes them.')
  }

  // TP-1: the topic list, only for a note (document output); each address once.
  if ('topicChoices' in value) {
    const list = value.topicChoices
    const ok = Array.isArray(list) && list.length >= 1 && list.length <= TOPIC_CHOICES_MAX &&
      list.every(t => isRecord(t) && Object.keys(t).sort().join(',') === 'slug,subject' &&
        typeof t.slug === 'string' && t.slug.length <= SUBJECT_RULES_LIMITS.slug && SUBJECT_SLUG.test(t.slug) &&
        typeof t.subject === 'string' && t.subject.length <= SUBJECT_RULES_LIMITS.slug && SUBJECT_SLUG.test(t.subject)) &&
      new Set(list.map(t => (t as { slug: string }).slug)).size === list.length
    if (!ok) fail('topicChoices', `The topic list needs 1 to ${TOPIC_CHOICES_MAX} topics, each an address and its subject's address, each address once.`)
    else if (oneOf(CONTENT_TYPES, value.contentType) && blueprintFor(value.contentType).blueprint.output !== 'document') {
      fail('topicChoices', 'Only a note takes the topic list.')
    }
  }

  if ('validAsAt' in value && !isIsoDate(value.validAsAt)) fail('validAsAt', 'The "valid as at" date must be a real date written YYYY-MM-DD.')
  const taxation = value.subject === 'taxation' || value.contentType === 'tax-guide'
  // A course DESIGN has no "valid as at" date: its prompt does not ask for one (L871). A tax LESSON states rates and
  // thresholds, so it has one (C16): the lessons tool fixes the date when the lesson's making starts.
  if (taxation && value.contentType !== 'course-design' && !('validAsAt' in value)) fail('validAsAt', 'A tax brief needs a "valid as at" date (YYYY-MM-DD).')

  const isQuestionSet = value.contentType === 'practice-question-set'
  if ('questionCount' in value) {
    const n = value.questionCount
    if (!isQuestionSet) fail('questionCount', 'Only a practice question set takes a question count.')
    else if (typeof n !== 'number' || !Number.isInteger(n) || n < QUESTION_COUNT_MIN || n > QUESTION_COUNT_MAX) {
      fail('questionCount', `The question count must be a whole number from ${QUESTION_COUNT_MIN} to ${QUESTION_COUNT_MAX}.`)
    }
  }
  if (isQuestionSet && !('source' in value)) fail('source', 'A practice question set needs a source note: every question is tied to one of its sections.')

  const isExplainer = value.contentType === 'question-explainer'
  if ('question' in value) {
    const q = value.question
    const ok = isRecord(q) &&
      Object.keys(q).sort().join(',') === 'correctIndex,explanation,options,questionText' &&
      isText(q.questionText, 5000) && typeof q.explanation === 'string' &&
      Array.isArray(q.options) && q.options.length === 4 && q.options.every(o => isText(o, 1000)) &&
      typeof q.correctIndex === 'number' && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex <= 3
    if (!isExplainer) fail('question', 'Only a question explainer takes a question.')
    else if (!ok) fail('question', 'The question needs exactly questionText, four options, a correctIndex from 0 to 3 and an explanation.')
  } else if (isExplainer) {
    fail('question', 'A question explainer needs the question to explain.')
  }

  // MV-1: a lesson script is always made from a published study note, at one of three lengths.
  const isScript = value.contentType === 'lesson-script'
  if ('videoLength' in value) {
    if (!isScript) fail('videoLength', 'Only a lesson script takes a video length.')
    else if (!oneOf(VIDEO_LENGTH_IDS, value.videoLength)) fail('videoLength', 'The video length must be short, standard, deep or upright.')
  } else if (isScript) {
    fail('videoLength', 'A lesson script needs a video length.')
  }
  if (value.contentType === 'podcast-episode' && !('source' in value)) fail('source', 'A podcast episode needs a source note: it retells that note.')
  if (isScript && !('source' in value)) fail('source', 'A lesson script needs a source note: it retells that note.')

  // The course system (A2): a course design is planned from the topic, at one of three sizes.
  const isDesign = value.contentType === 'course-design'
  if ('courseSize' in value) {
    if (!isDesign) fail('courseSize', 'Only a course design takes a course size.')
    else if (!oneOf(COURSE_SIZE_IDS, value.courseSize)) fail('courseSize', 'The course size must be short, standard or long.')
  } else if (isDesign) {
    fail('courseSize', 'A course design needs a course size.')
  }
  if (isDesign && 'source' in value) fail('source', 'A course design takes no source note: it is planned from the topic.')
  // MH4: a design states no rate and no threshold, its prompt asks for no date and its gate wants none; a brief that
  // carries one would compile and then be held to it. Refused here, so the three agree.
  if (isDesign && 'validAsAt' in value) fail('validAsAt', 'A course design takes no "valid as at" date: only its lessons state rates and thresholds.')
  if (isDesign && 'relatedNotes' in value) fail('relatedNotes', 'A course design takes no related notes: it holds no link.')

  // The course system (A2): a course lesson is written for its place in a designed course.
  const isLesson = value.contentType === 'course-lesson'
  const isNews = value.contentType === 'news-analysis' || value.contentType === 'news-brief'
  const K = LESSON_LIMITS
  const exact = (v: unknown, keys: string): v is Record<string, unknown> => isRecord(v) && Object.keys(v).sort().join(',') === keys
  const neighbour = (v: unknown) => v === null || (exact(v, 'aim,title') && isText(v.title, K.titleChars) && isText(v.aim, K.aimChars))
  if ('ownNote' in value) {
    if (!isLesson) fail('ownNote', 'Only a course lesson takes "ownNote".')
    else if (!exact(value.ownNote, 'text,title') || !isText(value.ownNote.title, K.sourceTitleChars) || !isText(value.ownNote.text, K.ownNoteChars)) fail('ownNote', `The note a lesson is adapted from must have its title and a text of up to ${K.ownNoteChars} characters.`)
  }
  for (const field of ['course', 'taught', 'earlier', 'sources'] as const) {
    if (field === 'sources' && (isDesign || isNews)) continue
    if (field in value && !isLesson) fail(field, field === 'sources' ? 'Only a course lesson, a course design and a news item take "sources".' : `Only a course lesson takes "${field}".`)
  }
  // The planner (B2): a design may be given its research pack (the lesson's shape and limits) and the words of the person who asked for the course.
  if (isDesign && 'sources' in value) {
    const s = value.sources
    const good = Array.isArray(s) && s.length >= 1 && s.length <= K.sources &&
      s.every((x, i) => exact(x, 'id,passage,publisher,readOn,title') && x.id === `s${i + 1}` && isText(x.title, K.sourceTitleChars) &&
        isText(x.publisher, K.sourcePublisherChars) && isIsoDate(x.readOn) && isText(x.passage, K.sourcePassageChars))
    if (!good) fail('sources', `The sources must be a list of 1 to ${K.sources}, ids s1, s2, … in order, each with a title, a publisher, the date it was read (YYYY-MM-DD) and a passage of up to ${K.sourcePassageChars} characters.`)
  }
  // News (D1a): written from kept sources only, each marked official or press; at least one is official.
  if ('news' in value && !isNews) fail('news', 'Only a news item takes "news".')
  if (isNews) {
    const N = NEWS_LIMITS
    const s = value.sources
    const good = Array.isArray(s) && s.length >= 1 && s.length <= N.sources &&
      s.every((x, i) => exact(x, 'id,passage,publisher,readOn,title') && x.id === `s${i + 1}` && isText(x.title, K.sourceTitleChars) &&
        isText(x.publisher, K.sourcePublisherChars) && isIsoDate(x.readOn) && isText(x.passage, K.sourcePassageChars))
    if (!good) fail('sources', `A news item needs 1 to ${N.sources} sources, ids s1, s2, … in order, each with a title, a publisher, the date it was read (YYYY-MM-DD) and a passage of up to ${K.sourcePassageChars} characters.`)
    const n = value.news
    const ok = exact(n, 'audience,event,happenedOn,kinds') && isText(n.event, N.eventChars) && isText(n.audience, N.eventChars) && isIsoDate(n.happenedOn) &&
      Array.isArray(n.kinds) && n.kinds.every(k => k === 'official' || k === 'press')
    if (!ok) fail('news', `The news part needs exactly the event and the audience (each up to ${N.eventChars} characters), the day it happened (YYYY-MM-DD) and the kind of each source, official or press.`)
    else if (good && (n.kinds as unknown[]).length !== s.length) fail('news', 'Every source needs its kind, official or press, in the order of the sources.')
    else if ((n.kinds as unknown[]).indexOf('official') < 0) fail('news', 'A news item needs at least one official source: the company itself, a regulator, a government, a court, a stock exchange or a standard-setter.')
    else if (good && s.some(x => String((x as { readOn: string }).readOn) < String(n.happenedOn))) fail('news', 'A source was read before the day of the event; check both dates.')
    if ('source' in value) fail('source', 'A news item takes no source note: it is written from its kept sources.')
    if ('relatedNotes' in value) fail('relatedNotes', 'A news item takes no related notes: the site adds its links.')
  }
  // Films (C6, D2): made from published texts only; a news film from one news item, a documentary from several texts.
  const isFilm = value.contentType === 'documentary-script' || value.contentType === 'news-film-script'
  if ('film' in value && !isFilm) fail('film', 'Only a film takes "film".')
  if (isFilm) {
    const f = value.film, W = FILM_LIMITS
    const shape = exact(f, 'format,materials') && oneOf(FILM_FORMATS, f.format) && (f.format === 'documentary') === (value.contentType === 'documentary-script') && Array.isArray(f.materials)
    if (!shape) fail('film', 'A film needs exactly its format and the published texts it is made from.')
    else {
      const spec = filmSpec({ film: f as unknown as Brief['film'] }), all = f.materials as unknown[]
      let next = 0
      const good = all.every((m, i) => exact(m, 'id,kind,sources,text,title') && m.id === `m${i + 1}` && (m.kind === 'news' || (m.kind === 'note' && f.format === 'documentary')) &&
        isText(m.title, W.materialTitleChars) && isText(m.text, W.materialChars) && Array.isArray(m.sources) && (m.kind === 'news' ? m.sources.length >= 1 : m.sources.length === 0) &&
        m.sources.every(s => { next += 1; return exact(s, 'id,line') && s.id === `s${next}` && isText(s.line, W.sourceLineChars) }))
      if (!good || next > W.sources) fail('film', 'Each text of a film needs exactly its id (m1, m2, … in order), its kind, a title, its text and its sources (s1, s2, … counted on through all texts; a study note has none, a news item at least one).')
      else if (all.length < (spec.fewest ?? 1) || all.length > spec.materials) fail('film', `This film is made from ${spec.materials === 1 ? 'one published text' : `${spec.fewest ?? 1} to ${spec.materials} published texts`}.`)
      else {
        const words = (all as { text: string }[]).reduce((n, m) => n + countWords(m.text), 0)
        if (words < spec.materialWords) fail('film', `The texts hold ${words} words together; this film needs at least ${spec.materialWords}, or it would have to be spun out.`)
      }
    }
    if ('source' in value) fail('source', 'A film takes no source note: it is written from its published texts.')
    if ('relatedNotes' in value) fail('relatedNotes', 'A film takes no related notes: the site adds its links.')
  }
  if ('courseBrief' in value) {
    const b = value.courseBrief
    if (!isDesign) fail('courseBrief', 'Only a course design takes "courseBrief".')
    else if (!(exact(b, 'aim,audience') && isText(b.audience, DESIGN_LIMITS.audienceChars) && isText(b.aim, DESIGN_LIMITS.audienceChars))) {
      fail('courseBrief', `The course brief needs exactly an audience and an aim, each of 1 to ${DESIGN_LIMITS.audienceChars} characters.`)
    }
  }
  if (isLesson) {
    const c = value.course
    const ok = exact(c, 'aim,audience,example,introduces,lessonId,lessonTitle,next,outcomes,prerequisites,previous,runningCase,title') &&
      isText(c.title, K.courseTitleChars) && isText(c.audience, K.audienceChars) &&
      Array.isArray(c.prerequisites) && c.prerequisites.length <= K.prerequisites && c.prerequisites.every(t => isText(t, K.prerequisiteChars)) && typeof c.lessonId === 'string' && /^l[1-9][0-9]?$/.test(c.lessonId) &&
      isText(c.lessonTitle, K.titleChars) && isText(c.aim, K.aimChars) && isText(c.example, K.exampleChars) &&
      Array.isArray(c.outcomes) && c.outcomes.length >= K.outcomes.min && c.outcomes.length <= K.outcomes.max &&
      c.outcomes.every(o => exact(o, 'id,text') && typeof o.id === 'string' && /^o[1-9][0-9]?$/.test(o.id) && isText(o.text, K.outcomeChars)) &&
      new Set(c.outcomes.map(o => (o as { id: string }).id)).size === c.outcomes.length &&
      Array.isArray(c.introduces) && c.introduces.length <= K.introduces && c.introduces.every(t => isText(t, K.termChars)) &&
      exact(c.runningCase, 'about,figures,name') && isText(c.runningCase.name, K.caseNameChars) && isText(c.runningCase.about, K.caseAboutChars) &&
      Array.isArray(c.runningCase.figures) && c.runningCase.figures.length <= K.caseFigures &&
      c.runningCase.figures.every(f => exact(f, 'label,value') && isText(f.label, K.figureLabelChars) && isText(f.value, K.figureValueChars)) &&
      neighbour(c.previous) && neighbour(c.next)
    if (!('course' in value)) fail('course', 'A course lesson needs its course: the lesson, its outcomes, the running case and its neighbours.')
    else if (!ok) fail('course', 'The course part needs exactly title, audience, prerequisites, lessonId, lessonTitle, aim, outcomes, introduces, example, runningCase, previous and next, each within its limit.')
    if ('taught' in value) {
      const t = value.taught
      const good = Array.isArray(t) && t.length <= K.taught && t.every(x => exact(x, 'lesson,term') && isText(x.term, K.termChars) && typeof x.lesson === 'string' && /^l[1-9][0-9]?$/.test(x.lesson))
      if (!good) fail('taught', `The terms already taught must be a list of at most ${K.taught}, each a term and the lesson that taught it.`)
    }
    if ('earlier' in value) {
      const e = value.earlier
      const good = Array.isArray(e) && e.length <= K.earlier && e.every(x => exact(x, 'lesson,summary,title') && typeof x.lesson === 'string' && /^l[1-9][0-9]?$/.test(x.lesson) && isText(x.title, K.titleChars) && isText(x.summary, K.earlierSummaryChars))
      if (!good) fail('earlier', `The earlier lessons must be a list of at most ${K.earlier}, each a lesson id, its title and a summary of up to ${K.earlierSummaryChars} characters.`)
    }
    if ('sources' in value) {
      const s = value.sources
      const good = Array.isArray(s) && s.length >= 1 && s.length <= K.sources &&
        s.every((x, i) => exact(x, 'id,passage,publisher,readOn,title') && x.id === `s${i + 1}` && isText(x.title, K.sourceTitleChars) &&
          isText(x.publisher, K.sourcePublisherChars) && isIsoDate(x.readOn) && isText(x.passage, K.sourcePassageChars))
      if (!good) fail('sources', `The sources must be a list of 1 to ${K.sources}, ids s1, s2, … in order, each with a title, a publisher, the date it was read (YYYY-MM-DD) and a passage of up to ${K.sourcePassageChars} characters.`)
    }
    // The lesson's place in the course is consistent with itself (a brief that can never give a passing lesson is refused here).
    const lessonNo = (id: unknown): number => (typeof id === 'string' && /^l[1-9][0-9]?$/.test(id) ? Number(id.slice(1)) : 0)
    if ('course' in value && ok) {
      const own = lessonNo(c.lessonId)
      const fresh = (c.introduces as string[]).map(designKey)
      if (new Set(fresh).size !== fresh.length) fail('course', 'The new terms of the lesson name a term twice.')
      if ((c.previous === null) !== (own === 1)) fail('course', own === 1 ? 'Lesson l1 is the first lesson: it has no previous lesson.' : 'Only lesson l1 has no previous lesson.')
      const taught = Array.isArray(value.taught) ? value.taught.filter(isRecord) : []
      if (taught.some(t => lessonNo(t.lesson) >= own)) fail('taught', `The terms already taught must come from lessons before ${c.lessonId}.`)
      const again = taught.find(t => typeof t.term === 'string' && fresh.indexOf(designKey(t.term)) >= 0)
      if (again) fail('course', `The new term "${String(again.term).slice(0, 60)}" is also in the terms already taught; a term is new once.`)
      // A new term that differs from a taught one only by a final "s" is NOT refused here: "premises" and "premise",
      // "damages" and "damage", "goods" and "good" are each two terms. The design gate flags the pair for a person to settle.
      const earlier = Array.isArray(value.earlier) ? value.earlier.filter(isRecord) : []
      if (earlier.some(e => lessonNo(e.lesson) >= own)) fail('earlier', `The earlier lessons must be lessons before ${c.lessonId}.`)
    }
    if ('avoidTitles' in value) fail('avoidTitles', 'A course lesson takes no titles to avoid: its title is the design\'s.')
    if ('source' in value) fail('source', 'A course lesson takes no source note: it is written from its course and its kept sources.')
    if ('relatedNotes' in value) fail('relatedNotes', 'A course lesson takes no related notes: the site adds its links.')
  }

  // The course system (B3b): an assessment item is set on the kept lessons that serve its outcomes.
  const isAssessment = value.contentType === 'course-assessment'
  if ('assessment' in value && !isAssessment) fail('assessment', 'Only a course assessment takes "assessment".')
  if (isAssessment) {
    const a = value.assessment
    const B = ASSESSMENT_BRIEF_LIMITS
    const D = DESIGN_LIMITS
    const outcomeId = (v: unknown): v is string => typeof v === 'string' && /^o[1-9][0-9]?$/.test(v)
    const item = exact(a, 'audience,courseTitle,item,lessons,runningCase') ? a.item : null
    const ok = exact(a, 'audience,courseTitle,item,lessons,runningCase') &&
      exact(item, 'id,kind,outcomes,title') && typeof item.id === 'string' && /^a[1-9][0-9]?$/.test(item.id) &&
      oneOf(ASSESSMENT_KINDS, item.kind) && isText(item.title, D.assessmentTitleChars) &&
      Array.isArray(item.outcomes) && item.outcomes.length >= D.assessmentOutcomes.min && item.outcomes.length <= D.assessmentOutcomes.max &&
      item.outcomes.every(o => exact(o, 'id,text') && outcomeId(o.id) && isText(o.text, K.outcomeChars)) &&
      new Set(item.outcomes.map(o => (o as { id: string }).id)).size === item.outcomes.length &&
      isText(a.courseTitle, K.courseTitleChars) && isText(a.audience, K.audienceChars) &&
      exact(a.runningCase, 'about,figures,name') && isText(a.runningCase.name, K.caseNameChars) && isText(a.runningCase.about, K.caseAboutChars) &&
      Array.isArray(a.runningCase.figures) && a.runningCase.figures.length <= K.caseFigures &&
      a.runningCase.figures.every(f => exact(f, 'label,value') && isText(f.label, K.figureLabelChars) && isText(f.value, K.figureValueChars)) &&
      Array.isArray(a.lessons) && a.lessons.length >= 1 && a.lessons.length <= B.lessons &&
      a.lessons.every(l => exact(l, 'id,outcomes,text,title') && typeof l.id === 'string' && /^l[1-9][0-9]?$/.test(l.id) && isText(l.title, K.titleChars) &&
        Array.isArray(l.outcomes) && l.outcomes.length >= D.lessonOutcomes.min && l.outcomes.length <= D.lessonOutcomes.max && l.outcomes.every(outcomeId) &&
        new Set(l.outcomes).size === l.outcomes.length && isText(l.text, B.lessonTextChars))
    if (!('assessment' in value)) fail('assessment', 'A course assessment needs its item: the item of the design, the running case and the kept lessons it is set on.')
    else if (!ok) fail('assessment', 'The assessment part needs exactly courseTitle, audience, item (id, kind, title, outcomes), runningCase and lessons (each an id, a title, the outcomes it serves and its text), each within its limit.')
    else {
      // The item is consistent with itself (a brief that can never give a passing item is refused here).
      const lessons = a.lessons as { id: string; outcomes: string[]; text: string }[]
      const proven = (item.outcomes as { id: string }[]).map(o => o.id)
      const numbers = lessons.map(l => Number(l.id.slice(1)))
      if (numbers.some((n, i) => i > 0 && n <= numbers[i - 1])) fail('assessment', 'The lessons must stand in the course\'s order, each once.')
      if (lessons.reduce((n, l) => n + l.text.length, 0) > B.lessonsTextChars) fail('assessment', `The lessons' texts together must be at most ${B.lessonsTextChars} characters.`)
      const idle = lessons.find(l => !l.outcomes.some(o => proven.indexOf(o) >= 0))
      if (idle) fail('assessment', `Lesson ${idle.id} serves no outcome this item proves.`)
      const bare = proven.find(o => !lessons.some(l => l.outcomes.indexOf(o) >= 0))
      if (bare) fail('assessment', `No lesson given serves outcome ${bare}, which the item proves.`)
    }
    if ('avoidTitles' in value) fail('avoidTitles', 'A course assessment takes no titles to avoid: its title is the design\'s.')
    if ('source' in value) fail('source', 'A course assessment takes no source note: it is set on its kept lessons.')
    if ('relatedNotes' in value) fail('relatedNotes', 'A course assessment takes no related notes: it holds no link.')
  }

  if (oneOf(CONTENT_TYPES, value.contentType) && oneOf(SUBJECT_KEYS, value.subject)) {
    const preset = blueprintFor(value.contentType).preset
    if (preset && preset.subject !== value.subject) {
      fail('subject', `The subject for this guide must be ${preset.subject}.`)
    }
  }

  return { brief: findings.length === 0 ? (value as unknown as Brief) : null, findings }
}
