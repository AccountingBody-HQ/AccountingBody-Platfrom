// The gate's checks of a course design (the course system, release A2): the
// shape, the limits and the ALIGNMENT TABLE — outcomes, lessons, assessment,
// order, terms, the running case. Never facts (D335). Called by runGate; it
// only adds findings and never throws.
import { ASSESSMENT_KINDS, DESIGN_LIMITS, courseSizeOf, weakOutcomeVerb } from './blueprints/course-design'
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

// Everything that is not a letter or a digit, in any script: spaces, the ASCII
// and Latin-1 punctuation and symbols, the Arabic, Devanagari and Ethiopic
// marks, the general and CJK punctuation and symbol blocks, and the emoji
// (as their two code units). Written as ranges: this repository does
// not use the regular expression "u" flag.
const SEPARATORS = /(?:[\s\u0021-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u00d7\u00f7\u060c\u061b\u061f\u066a-\u066d\u06d4\u0964\u0965\u0970\u1361-\u1368\u2000-\u2bff\u2e00-\u2e7f\u3000-\u303f\ufe30-\ufe4f\uff01-\uff0f\uff1a-\uff20]|[\ud83c-\ud83e][\udc00-\udfff])+/g

/** A text compared without case, punctuation or extra spaces (titles, search phrases, terms). Letters and digits of every script are kept. */
export function designKey(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(SEPARATORS, ' ').trim()
}

const COMPANY_ENDING = / (ltd|limited|plc|llc|llp|inc|incorporated|co|company|corp|corporation|uk)$/

/**
 * The keys by which an example may name the running case: its whole name, and the name as a person would write it:
 * without a part in brackets, without its company endings ("Quillbrook Kitchens (UK) Ltd" is named by "Quillbrook
 * Kitchens" too) and without a leading "The". A name that begins with "The" is never shortened to one word beside
 * it: "the corner" is an ordinary phrase, not "The Corner Company".
 */
export function caseKeys(name: string): string[] {
  const whole = nameKey(name)
  const bare = nameKey(name.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' '))
  const keys = [whole, bare]
  const article = bare.indexOf('the ') === 0
  let short = article ? bare.slice(4) : bare
  if (article && short.indexOf(' ') > 0) keys.push(short)
  while (COMPANY_ENDING.test(short)) {
    short = short.replace(COMPANY_ENDING, '').replace(/ and$/, '').trim()
    if (short.length >= 3 && (!article || short.indexOf(' ') > 0)) keys.push(short)
  }
  return keys.filter((k, n) => k !== '' && keys.indexOf(k) === n)
}

/** The key of a name, a title or a term, or of a text that may hold one: "&" is read as "and", and "A.B." as "AB". */
export function nameKey(text: string): string {
  return designKey(text.replace(/&/g, ' and ').replace(/\b(?:[A-Za-z]\.){2,}/g, m => `${m.replace(/\./g, '')} `))
}

/** True when a text names the running case, as whole words: "Ash Ltd" is not named by "cash". The ONE rule of the design's gate and the lesson's. */
export function namesCase(text: string, name: string): boolean {
  const words = ` ${nameKey(text)} `
  return caseKeys(name).some(k => words.indexOf(` ${k} `) >= 0)
}

/** Words whose final "s" is no plural, or whose form without it is ANOTHER word in accounting: never folded (ML1; the MB3 report's table). */
const NEVER_FOLDED = new Set(['news', 'goods', 'premises', 'customs', 'securities', 'damages', 'proceeds', 'savings', 'earnings', 'futures', 'drawings', 'equities', 'means', 'series', 'species', 'arrears', 'lens', 'gas', 'bias', 'atlas', 'canvas', 'chaos', 'ethos', 'kudos'])
/** Plurals that no rule finds. */
const IRREGULAR: Readonly<Record<string, string>> = { analyses: 'analysis', axes: 'axis', crises: 'crisis', theses: 'thesis', hypotheses: 'hypothesis', emphases: 'emphasis', indices: 'index', appendices: 'appendix', matrices: 'matrix', criteria: 'criterion' }

/**
 * A key with the plural folded on every word: "inventory day" and "inventory days", "tax" and "taxes", "policy" and
 * "policies" are near-twins. ML1: only a TRUE plural is folded — a final "s" stays after "s", "u" or "i" (loss,
 * bonus, basis) and in a word ending "ics" (economics), and the words of NEVER_FOLDED stay whole, so "security" and
 * "securities", "saving" and "savings", "good" and "goods" are different terms.
 */
export function twinKey(key: string): string {
  return key.split(' ').map(w => {
    if (w.length <= 3 || NEVER_FOLDED.has(w)) return w
    if (IRREGULAR[w]) return IRREGULAR[w]
    // The plural first ("ies" to "y", else a final "s"), then a final "e" after a hissing sound, so that "tax" and
    // "taxes", "loss" and "losses", "expense" and "expenses" each end as one key.
    const one = /ies$/.test(w) ? `${w.slice(0, -3)}y` : /[^sui]s$/.test(w) && !/ics$/.test(w) ? w.slice(0, -1) : w
    return one.length > 3 && /(?:s|x|z|ch|sh)e$/.test(one) ? one.slice(0, -1) : one
  }).join(' ')
}

/** The everyday name of a running case: without a part in brackets, a leading "The" and its company endings. '' when nothing is left. */
export function caseCore(name: string): string {
  let core = nameKey(name.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' '))
  if (core.indexOf('the ') === 0) core = core.slice(4)
  while (COMPANY_ENDING.test(core)) core = core.replace(COMPANY_ENDING, '').replace(/ and$/, '').trim()
  return core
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
  const warn = (check: CheckId, message: string, path?: string) => add(check, 'warning', message, path)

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
  outcomes.forEach(o => {
    const at = `courseDesign.outcomes[${Number(String(o.id).slice(1)) - 1}].text`
    const said = text(o.text, at, `Outcome ${o.id}`, L.outcomeChars)
    const weak = said ? weakOutcomeVerb(designKey(said).split(' ')) : ''
    if (weak) {
      error('design.outcomes', `Outcome ${o.id} starts with "${weak}", which cannot be observed; start with what the learner can do (calculate, prepare, explain, compare, decide).`, at)
    }
  })
  const outcomeIds = new Set(outcomes.map(o => String(o.id)))

  // Chapters
  const chapters = 'chapters' in part ? items(part.chapters, 'courseDesign.chapters', 'chapters', 'c', CHAPTER_FIELDS, L.chapters) : []
  const chapterTitles = new Map<string, string>()
  chapters.forEach((c, i) => {
    const title = text(c.title, `courseDesign.chapters[${i}].title`, `The title of chapter ${c.id}`, L.chapterTitleChars)
    if (title) {
      const first = designKey(title) === '' ? undefined : chapterTitles.get(designKey(title))
      if (first) error('design.unique', `Chapters ${first} and ${c.id} have the same title.`, `courseDesign.chapters[${i}].title`)
      else chapterTitles.set(designKey(title), String(c.id))
    }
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
      if (!Array.isArray(figures) || figures.length < size.caseFigures.min || figures.length > size.caseFigures.max) {
        error('design.case', `The running case needs ${size.caseFigures.min} to ${size.caseFigures.max} figures.`, 'courseDesign.runningCase.figures')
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
  const lessons = 'lessons' in part ? items(part.lessons, 'courseDesign.lessons', 'lessons', 'l', LESSON_FIELDS, L.lessons) : []
  result.lessons = Array.isArray(part.lessons) ? part.lessons.length : 0
  const lessonIndex = new Map(lessons.map(l => [String(l.id), Number(String(l.id).slice(1))]))
  const lessonIdSet = new Set(lessonIndex.keys())
  const served = new Set<string>()
  const usedChapters: string[] = []
  const titles = new Map<string, string>()
  const phrases = new Map<string, string>()
  const terms = new Map<string, string>()
  const termText = new Map<string, string>()
  // What each lesson says in its title and aim, for the term-order check.
  const said: { id: string; key: string }[] = []
  // The lessons each one builds on (well-formed ids only), for the journey checks.
  const needs = new Map<string, string[]>()
  let caseUsed = 0
  for (const l of lessons) {
    const id = String(l.id)
    const at = `courseDesign.lessons[${lessonIndex.get(id)! - 1}]`
    const title = text(l.title, `${at}.title`, `The title of lesson ${id}`, L.lessonTitleChars)
    const aim = text(l.aim, `${at}.aim`, `The aim of lesson ${id}`, L.lessonAimChars)
    said.push({ id, key: ` ${designKey(`${title ?? ''} ${aim ?? ''}`)} ` })
    const phrase = text(l.searchPhrase, `${at}.searchPhrase`, `The search phrase of lesson ${id}`, L.searchPhraseChars)
    const example = text(l.example, `${at}.example`, `The example of lesson ${id}`, L.exampleChars)
    if (example && caseName && namesCase(example, caseName)) caseUsed++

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
    needs.set(id, builds)
    if (id !== 'l1' && Array.isArray(l.buildsOn) && l.buildsOn.length === 0) {
      warn('design.order', `Lesson ${id} builds on no earlier lesson; every lesson after the first names the lessons it needs.`, `${at}.buildsOn`)
    }

    // The terms it introduces: each once in the whole course.
    if (!Array.isArray(l.introduces) || l.introduces.length > L.introduces) {
      error('design.shape', `"introduces" of lesson ${id} must be a list of at most ${L.introduces} terms.`, `${at}.introduces`)
    } else {
      l.introduces.forEach((t, j) => {
        const term = text(t, `${at}.introduces[${j}]`, `Term ${j + 1} of lesson ${id}`, L.termChars)
        if (!term) return
        const key = designKey(term)
        const first = key === '' ? undefined : terms.get(key)
        if (first) error('design.terms', `The term "${term.slice(0, 60)}" is introduced in ${first} and again in ${id}; a term is introduced once.`, `${at}.introduces[${j}]`)
        else { terms.set(key, id); termText.set(key, term) }
      })
      if (l.introduces.length > L.introducesAdvised) {
        warn('design.terms', `Lesson ${id} introduces ${l.introduces.length} new terms; more than ${L.introducesAdvised} leaves little room to teach them.`, `${at}.introduces`)
      }
    }

    if (title) {
      const key = designKey(title)
      const first = key === '' ? undefined : titles.get(key)
      if (first) error('design.unique', `Lessons ${first} and ${id} have the same title.`, `${at}.title`)
      else titles.set(key, id)
    }
    if (phrase) {
      const key = designKey(phrase)
      const first = key === '' ? undefined : phrases.get(key)
      if (first) error('design.unique', `Lessons ${first} and ${id} have the same search phrase.`, `${at}.searchPhrase`)
      else phrases.set(key, id)
    }
  }
  for (const c of chapterIds) {
    if (lessons.length > 0 && usedChapters.indexOf(c) < 0) error('design.lessons', `Chapter ${c} has no lesson.`, 'courseDesign.chapters')
  }

  // The order of terms: no earlier lesson's title or aim uses a term before the lesson that introduces it;
  // and two terms that differ only by a final "s" are shown (flagged: a one-word term can be an ordinary word).
  const twins = new Map<string, string>()
  terms.forEach((lesson, key) => {
    if (key === '') return
    const at = lessonIndex.get(lesson)!
    const early = said.find(s => lessonIndex.get(s.id)! < at && s.key.indexOf(` ${key} `) >= 0)
    if (early) warn('design.terms', `Lesson ${early.id} uses "${(termText.get(key) ?? key).slice(0, 60)}" in its title or aim, but ${lesson} introduces it; a term is not used before it is taught.`, `courseDesign.lessons[${at - 1}].introduces`)
    const twin = twinKey(key)
    const other = twins.get(twin)
    if (other) warn('design.terms', `The terms "${(termText.get(other) ?? other).slice(0, 60)}" and "${(termText.get(key) ?? key).slice(0, 60)}" are nearly the same; write a term one way.`, `courseDesign.lessons[${at - 1}].introduces`)
    else twins.set(twin, key)
  })

  // One journey: most lessons build on a lesson close before them.
  const later = lessons.filter(l => lessonIndex.get(String(l.id))! > 2)
  const loose = later.filter(l => {
    const at = lessonIndex.get(String(l.id))!
    return !(needs.get(String(l.id)) ?? []).some(b => { const n = lessonIndex.get(b)!; return n < at && n >= at - 3 })
  })
  if (later.length >= 4 && loose.length * 2 > later.length) {
    warn('design.order', `${loose.length} of the ${later.length} lessons after l2 build on none of the three lessons before them; a course is one journey, each lesson needing the ones just before it.`, 'courseDesign.lessons')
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
  const kinds = new Set(assessment.map(a => a.kind).filter(k => typeof k === 'string' && (ASSESSMENT_KINDS as readonly string[]).indexOf(k) >= 0))
  if (assessment.length >= L.assessment.min && kinds.size < L.assessmentKinds) {
    error('design.assessment', `The assessment plan uses one kind only; it must use at least ${L.assessmentKinds} of ${ASSESSMENT_KINDS.join(', ')}.`, 'courseDesign.assessment')
  }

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

  // A case whose everyday name is one word (or nothing) is named by any sentence that uses that word: the owner renames it before approving.
  if (caseName && caseCore(caseName).indexOf(' ') < 0) {
    warn('design.case', `The running case's name ("${caseName.slice(0, 60)}") is a single word once "The" and its company ending are taken off, so any sentence that uses that word reads as naming the case; give the case a name of two words or more.`, 'courseDesign.runningCase.name')
  }

  // The running case is used.
  if (caseName && lessons.length > 0 && caseUsed === 0) {
    error('design.case', `No lesson's example names the running case ("${caseName.slice(0, 60)}").`, 'courseDesign.lessons')
  } else if (caseName && caseUsed * 2 < lessons.length) {
    warn('design.case', `Only ${caseUsed} of the ${lessons.length} lessons' examples name the running case ("${caseName.slice(0, 60)}"); the same case is used throughout.`, 'courseDesign.lessons')
  }

  // A design cites nothing: with a research pack in the brief, no text of the design holds a source id.
  if ((compiled.brief.sources ?? []).length > 0) {
    const cited = result.texts.find(t => /\[[sS] ?[0-9]{1,2}\]/.test(t.text))
    if (cited) error('design.shape', 'The design holds a source id in square brackets, like [s1]; a design cites nothing: take every source id out.', cited.path)
  }

  result.words = result.texts.reduce((n, t) => n + countWords(t.text), 0)
  return result
}
