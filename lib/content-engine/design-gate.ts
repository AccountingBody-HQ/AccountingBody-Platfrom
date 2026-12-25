// The gate's checks of a course design (the course system, release A2): the
// shape, the limits and the ALIGNMENT TABLE — outcomes, lessons, assessment,
// order, terms, the running case. Never facts (D335). Called by runGate; it
// only adds findings and never throws.
import { ASSESSMENT_KINDS, DESIGN_LIMITS, courseSizeOf } from './blueprints/course-design'
import { countWords, isRecord } from './blocks'
import type { CheckId, CompiledPrompt, Severity } from './types'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void

export interface DesignResult { texts: { path: string; text: string }[]; words: number; chapters: number; lessons: number }

const DESIGN_FIELDS = ['audience', 'prerequisites', 'outcomes', 'assessment', 'runningCase', 'chapters', 'lessons', 'completion', 'media']
const OUTCOME_FIELDS = ['id', 'text']
const ASSESSMENT_FIELDS = ['id', 'kind', 'title', 'outcomes']
const CASE_FIELDS = ['name', 'about', 'figures']
const FIGURE_FIELDS = ['label', 'value']
const CHAPTER_FIELDS = ['id', 'title', 'aim']
const LESSON_FIELDS = ['id', 'chapter', 'title', 'aim', 'outcomes', 'introduces', 'buildsOn', 'searchPhrase', 'example']
const MARKS = /[*<>]/

/** A text compared without case, punctuation or extra spaces (titles, search phrases, terms). */
export function designKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function exactFields(value: Record<string, unknown>, fields: readonly string[]): boolean {
  const keys = Object.keys(value)
  return keys.length === fields.length && fields.every(f => f in value)
}

/** Checks the "courseDesign" part of an answer and returns its texts and counts. */
export function checkDesign(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt): DesignResult {
  const result: DesignResult = { texts: [], words: 0, chapters: 0, lessons: 0 }
  const L = DESIGN_LIMITS
  const size = courseSizeOf(compiled.brief)
  const error = (check: CheckId, message: string, path?: string) => add(check, 'error', message, path)

  // One text: present, not empty, within its limit, no marks. Returns it (or null) and keeps it for the shared text checks.
  const text = (value: unknown, path: string, label: string, max: number): string | null => {
    if (typeof value !== 'string' || value.trim() === '') {
      error('design.shape', `${label} must be text and not empty.`, path)
      return null
    }
    if (value.length > max) error('design.shape', `${label} has ${value.length} characters; at most ${max}.`, path)
    if (MARKS.test(value)) error('design.shape', `${label} contains an asterisk, < or >; a design is plain text.`, path)
    result.texts.push({ path, text: value })
    return value
  }
  // A list of objects with exact fields and ids p1, p2, … in order. Returns the well-formed items.
  const items = (value: unknown, path: string, label: string, prefix: string, fields: readonly string[], range: { min: number; max: number }): Record<string, unknown>[] => {
    if (!Array.isArray(value)) {
      error('design.shape', `The design needs a list of ${label}.`, path)
      return []
    }
    if (value.length < range.min || value.length > range.max) {
      error('design.shape', `There are ${value.length} ${label}; there must be ${range.min} to ${range.max}.`, path)
    }
    const good: Record<string, unknown>[] = []
    value.forEach((raw, i) => {
      const at = `${path}[${i}]`
      if (!isRecord(raw) || !exactFields(raw, fields)) {
        error('design.shape', `Item ${i + 1} of the ${label} needs exactly these fields: ${fields.join(', ')}.`, at)
        return
      }
      if (raw.id !== `${prefix}${i + 1}`) {
        error('design.shape', `Item ${i + 1} of the ${label} must have the id "${prefix}${i + 1}".`, at)
        return
      }
      good.push(raw)
    })
    return good
  }
  // A list of ids, each a known one, each once, within its range.
  const idList = (value: unknown, known: ReadonlySet<string>, path: string, label: string, range: { min: number; max: number }): string[] => {
    if (!Array.isArray(value) || !value.every(v => typeof v === 'string')) {
      error('design.shape', `${label} must be a list of ids.`, path)
      return []
    }
    const ids = value as string[]
    if (ids.length < range.min || ids.length > range.max) error('design.shape', `${label} has ${ids.length} ids; it must have ${range.min} to ${range.max}.`, path)
    if (new Set(ids).size !== ids.length) error('design.shape', `${label} names an id twice.`, path)
    return ids.filter(id => known.has(id))
  }

  for (const key of Object.keys(part)) {
    if (DESIGN_FIELDS.indexOf(key) < 0) error('design.shape', `The design has an unexpected field "${key.slice(0, 40)}".`, 'courseDesign')
  }
  for (const key of DESIGN_FIELDS) {
    if (!(key in part)) error('design.shape', `The design is missing its "${key}" field.`, 'courseDesign')
  }

  if ('audience' in part) text(part.audience, 'courseDesign.audience', 'The audience', L.audienceChars)
  if ('completion' in part) text(part.completion, 'courseDesign.completion', 'The completion rule', L.completionChars)
  if ('media' in part) text(part.media, 'courseDesign.media', 'The media plan', L.mediaChars)
  if ('prerequisites' in part) {
    const p = part.prerequisites
    if (!Array.isArray(p) || p.length > L.prerequisites) error('design.shape', `The prerequisites must be a list of at most ${L.prerequisites} texts.`, 'courseDesign.prerequisites')
    else p.forEach((v, i) => text(v, `courseDesign.prerequisites[${i}]`, `Prerequisite ${i + 1}`, L.prerequisiteChars))
  }

  // Outcomes
  const outcomes = 'outcomes' in part ? items(part.outcomes, 'courseDesign.outcomes', 'outcomes', 'o', OUTCOME_FIELDS, L.outcomes) : []
  outcomes.forEach(o => text(o.text, `courseDesign.outcomes[${Number(String(o.id).slice(1)) - 1}].text`, `Outcome ${o.id}`, L.outcomeChars))
  const outcomeIds = new Set(outcomes.map(o => String(o.id)))

  // Chapters
  const chapters = 'chapters' in part ? items(part.chapters, 'courseDesign.chapters', 'chapters', 'c', CHAPTER_FIELDS, { min: 1, max: 20 }) : []
  chapters.forEach((c, i) => {
    text(c.title, `courseDesign.chapters[${i}].title`, `The title of chapter ${c.id}`, L.chapterTitleChars)
    text(c.aim, `courseDesign.chapters[${i}].aim`, `The aim of chapter ${c.id}`, L.chapterAimChars)
  })
  const chapterIds = chapters.map(c => String(c.id))
  result.chapters = Array.isArray(part.chapters) ? part.chapters.length : 0

  // The running case
  let caseName: string | null = null
  if ('runningCase' in part) {
    const rc = part.runningCase
    if (!isRecord(rc) || !exactFields(rc, CASE_FIELDS)) {
      error('design.case', `The running case needs exactly these fields: ${CASE_FIELDS.join(', ')}.`, 'courseDesign.runningCase')
    } else {
      caseName = text(rc.name, 'courseDesign.runningCase.name', "The running case's name", L.caseNameChars)
      text(rc.about, 'courseDesign.runningCase.about', "The running case's description", L.caseAboutChars)
      const figures = rc.figures
      if (!Array.isArray(figures) || figures.length < L.caseFigures.min || figures.length > L.caseFigures.max) {
        error('design.case', `The running case needs ${L.caseFigures.min} to ${L.caseFigures.max} figures.`, 'courseDesign.runningCase.figures')
      } else {
        figures.forEach((f, i) => {
          const at = `courseDesign.runningCase.figures[${i}]`
          if (!isRecord(f) || !exactFields(f, FIGURE_FIELDS)) {
            error('design.case', `Figure ${i + 1} of the running case needs exactly a label and a value.`, at)
            return
          }
          text(f.label, `${at}.label`, `The label of figure ${i + 1}`, L.figureLabelChars)
          text(f.value, `${at}.value`, `The value of figure ${i + 1}`, L.figureValueChars)
        })
      }
    }
  }

  // Lessons
  const lessons = 'lessons' in part ? items(part.lessons, 'courseDesign.lessons', 'lessons', 'l', LESSON_FIELDS, { min: 1, max: 60 }) : []
  result.lessons = Array.isArray(part.lessons) ? part.lessons.length : 0
  const lessonIndex = new Map(lessons.map(l => [String(l.id), Number(String(l.id).slice(1))]))
  const lessonIdSet = new Set(lessonIndex.keys())
  const served = new Set<string>()
  const usedChapters: string[] = []
  const titles = new Map<string, string>()
  const phrases = new Map<string, string>()
  const terms = new Map<string, string>()
  let caseUsed = false
  for (const l of lessons) {
    const id = String(l.id)
    const at = `courseDesign.lessons[${lessonIndex.get(id)! - 1}]`
    const title = text(l.title, `${at}.title`, `The title of lesson ${id}`, L.lessonTitleChars)
    text(l.aim, `${at}.aim`, `The aim of lesson ${id}`, L.lessonAimChars)
    const phrase = text(l.searchPhrase, `${at}.searchPhrase`, `The search phrase of lesson ${id}`, L.searchPhraseChars)
    const example = text(l.example, `${at}.example`, `The example of lesson ${id}`, L.exampleChars)
    if (example && caseName && designKey(example).indexOf(designKey(caseName)) >= 0) caseUsed = true

    // Its chapter: a known one, and chapters never go backwards.
    const chapter = typeof l.chapter === 'string' ? l.chapter : ''
    const chapterAt = chapterIds.indexOf(chapter)
    if (chapterAt < 0) error('design.lessons', `Lesson ${id} is in "${chapter.slice(0, 20)}", which is not a chapter of the design.`, `${at}.chapter`)
    else {
      const last = usedChapters.length ? chapterIds.indexOf(usedChapters[usedChapters.length - 1]) : -1
      if (chapterAt < last) error('design.lessons', `Lesson ${id} goes back to chapter ${chapter}; a chapter's lessons stand together, in order.`, `${at}.chapter`)
      if (usedChapters.indexOf(chapter) < 0) usedChapters.push(chapter)
    }

    // The outcomes it serves
    const its = idList(l.outcomes, outcomeIds, `${at}.outcomes`, `The outcomes of lesson ${id}`, L.lessonOutcomes)
    if (Array.isArray(l.outcomes) && l.outcomes.some(o => typeof o === 'string' && !outcomeIds.has(o))) {
      error('design.lessons', `Lesson ${id} names an outcome that is not in the design.`, `${at}.outcomes`)
    }
    if (its.length === 0) error('design.lessons', `Lesson ${id} serves no outcome of the design.`, `${at}.outcomes`)
    its.forEach(o => served.add(o))

    // What it builds on: earlier lessons only.
    const builds = idList(l.buildsOn, lessonIdSet, `${at}.buildsOn`, `"buildsOn" of lesson ${id}`, { min: 0, max: L.buildsOn })
    if (Array.isArray(l.buildsOn)) {
      for (const b of l.buildsOn) {
        if (typeof b !== 'string') continue
        if (!lessonIdSet.has(b)) error('design.order', `Lesson ${id} builds on "${b.slice(0, 20)}", which is not a lesson of the design.`, `${at}.buildsOn`)
      }
    }
    for (const b of builds) {
      if (lessonIndex.get(b)! >= lessonIndex.get(id)!) error('design.order', `Lesson ${id} builds on ${b}, which is not an earlier lesson.`, `${at}.buildsOn`)
    }

    // The terms it introduces: each once in the whole course.
    if (!Array.isArray(l.introduces) || l.introduces.length > L.introduces) {
      error('design.shape', `"introduces" of lesson ${id} must be a list of at most ${L.introduces} terms.`, `${at}.introduces`)
    } else {
      l.introduces.forEach((t, j) => {
        const term = text(t, `${at}.introduces[${j}]`, `Term ${j + 1} of lesson ${id}`, L.termChars)
        if (!term) return
        const key = designKey(term)
        const first = terms.get(key)
        if (first) error('design.terms', `The term "${term.slice(0, 60)}" is introduced in ${first} and again in ${id}; a term is introduced once.`, `${at}.introduces[${j}]`)
        else terms.set(key, id)
      })
    }

    if (title) {
      const key = designKey(title)
      const first = titles.get(key)
      if (first) error('design.unique', `Lessons ${first} and ${id} have the same title.`, `${at}.title`)
      else titles.set(key, id)
    }
    if (phrase) {
      const key = designKey(phrase)
      const first = phrases.get(key)
      if (first) error('design.unique', `Lessons ${first} and ${id} have the same search phrase.`, `${at}.searchPhrase`)
      else phrases.set(key, id)
    }
  }
  for (const c of chapterIds) {
    if (lessons.length > 0 && usedChapters.indexOf(c) < 0) error('design.lessons', `Chapter ${c} has no lesson.`, 'courseDesign.chapters')
  }

  // The assessment plan
  const assessment = 'assessment' in part ? items(part.assessment, 'courseDesign.assessment', 'assessment items', 'a', ASSESSMENT_FIELDS, L.assessment) : []
  const proven = new Set<string>()
  assessment.forEach((a, i) => {
    const at = `courseDesign.assessment[${i}]`
    text(a.title, `${at}.title`, `The title of assessment item ${a.id}`, L.assessmentTitleChars)
    if (typeof a.kind !== 'string' || (ASSESSMENT_KINDS as readonly string[]).indexOf(a.kind) < 0) {
      error('design.assessment', `Assessment item ${a.id} needs a kind: ${ASSESSMENT_KINDS.join(', ')}.`, `${at}.kind`)
    }
    const its = idList(a.outcomes, outcomeIds, `${at}.outcomes`, `The outcomes of assessment item ${a.id}`, L.assessmentOutcomes)
    if (Array.isArray(a.outcomes) && a.outcomes.some(o => typeof o === 'string' && !outcomeIds.has(o))) {
      error('design.assessment', `Assessment item ${a.id} names an outcome that is not in the design.`, `${at}.outcomes`)
    }
    its.forEach(o => proven.add(o))
  })

  // The alignment table: every outcome is taught and proven.
  outcomes.forEach((o, i) => {
    const id = String(o.id)
    if (lessons.length > 0 && !served.has(id)) error('design.outcomes', `No lesson teaches outcome ${id}.`, `courseDesign.outcomes[${i}]`)
    if (assessment.length > 0 && !proven.has(id)) error('design.assessment', `No assessment item proves outcome ${id}.`, `courseDesign.outcomes[${i}]`)
  })

  // The size the brief asked for (the lists' own ranges are checked above; this names the course size).
  if (Array.isArray(part.lessons) && (part.lessons.length < size.lessons.min || part.lessons.length > size.lessons.max)) {
    error('design.size', `The course has ${part.lessons.length} lessons; this size of course has ${size.lessons.min} to ${size.lessons.max}.`, 'courseDesign.lessons')
  }
  if (Array.isArray(part.chapters) && (part.chapters.length < size.chapters.min || part.chapters.length > size.chapters.max)) {
    error('design.size', `The course has ${part.chapters.length} chapters; this size of course has ${size.chapters.min} to ${size.chapters.max}.`, 'courseDesign.chapters')
  }

  // The running case is used.
  if (caseName && lessons.length > 0 && !caseUsed) {
    error('design.case', `No lesson's example names the running case ("${caseName.slice(0, 60)}").`, 'courseDesign.lessons')
  }

  result.words = result.texts.reduce((n, t) => n + countWords(t.text), 0)
  return result
}
