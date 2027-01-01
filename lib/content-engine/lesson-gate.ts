// The gate's extra checks of a course lesson (the course system, release A2):
// continuity with the course (the title, outcomes, terms, the running case,
// the neighbours), practice, and citations (only kept sources, written one
// way, no copied passage). The seven sections, their blocks and word ranges
// are checked like a note's by the gate itself. Never facts (D335). Called by
// runGate; never throws.
import { COURSE_LESSON, LESSON_BLOCK_HOMES, LESSON_LIMITS, LESSON_TEACHING_FLOOR } from './blueprints/course-lesson'
import { blocksToText, countWords, isRecord, validateBlocks } from './blocks'
import { designKey, nameKey, namesCase, twinKey } from './design-gate'
import type { Block, CheckId, CompiledPrompt, Severity } from './types'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void

const LESSON_FIELDS = ['outcomesCovered', 'termsDefined', 'sourcesCited', 'sections']
const CITATION = /\[(s[0-9]+)\]/g
/** A number counts as beside a figure's label when it starts within this many characters after it. */
const FIGURE_REACH = 30
/** Anything in round or square brackets: where a citation written another way is looked for. */
const BRACKETED = /[[(]([^[\]()]{1,60})[\])]/g
/** A source id inside such a bracket, in either case, with or without a space after the letter ("S1", "s 1"). */
const SOURCE_ID = /(?:^|[^A-Za-z0-9])[sS] ?([0-9]{1,2})(?![A-Za-z0-9])/g
/** Brackets, round or square, count only when they hold ids and separators and nothing else: "(s1)", "[s1, s2]", "(s1 and s2)". "(s2 of the Act)" and "[IFRS S1]" are not citations. */
const IDS_ONLY = /^\s*[sS] ?[0-9]{1,2}(?:\s*(?:[,;&\u2013\u2014-]|and)\s*[sS] ?[0-9]{1,2})*\s*$/
/** A range of citations: "[s1]-[s3]", with a hyphen or a dash. Each source is cited by its own id. */
const CITATION_RANGE = /\[s[0-9]+\]\s*[\u2013\u2014-]\s*\[s[0-9]+\]/g

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && a.every(x => b.indexOf(x) >= 0)
}

function words(text: string): string[] {
  return designKey(text).split(' ').filter(Boolean)
}

function grams(list: readonly string[], n: number): string[] {
  const out: string[] = []
  for (let i = 0; i + n <= list.length; i++) out.push(list.slice(i, i + n).join(' '))
  return out
}

/** True when `text` holds a run of `run` words that also stands in `passage` (compared without case and punctuation). */
export function copiesRun(text: string, passage: string, run: number): boolean {
  const p = grams(words(passage), run)
  if (p.length === 0) return false
  const t = new Set(grams(words(text), run))
  return p.some(g => t.has(g))
}

/** The share (0 to 1) of the passage's runs of `run` words that also stand in `text`: copying in pieces. */
export function copiedShare(text: string, passage: string, run: number): number {
  const p = grams(words(passage), run)
  if (p.length === 0) return 0
  const t = new Set(grams(words(text), run))
  return p.filter(g => t.has(g)).length / p.length
}

/** How many separate places of the passage have a run of `run` words that also stands in `text` (runs that follow one another are one place). */
export function copiedPlaces(text: string, passage: string, run: number): number {
  const p = grams(words(passage), run)
  const t = new Set(grams(words(text), run))
  let places = 0
  let inside = false
  for (const g of p) {
    const hit = t.has(g)
    if (hit && !inside) places++
    inside = hit
  }
  return places
}

/**
 * Citations written another way than [sN] that point at one of the `kept` sources: "[S1]", "[S 1]", "[s1, s2]",
 * "(s1)", "(s1, s2)" and a range "[s1]-[s3]". Brackets that hold anything but ids ("[IFRS S1]") are not citations.
 */
export function lookAlikeCitations(text: string, kept: number): string[] {
  const found: string[] = []
  if (kept < 1) return found
  CITATION_RANGE.lastIndex = 0
  let range: RegExpExecArray | null
  while ((range = CITATION_RANGE.exec(text)) !== null) {
    if (found.indexOf(range[0]) < 0) found.push(range[0])
  }
  BRACKETED.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = BRACKETED.exec(text)) !== null) {
    const whole = match[0]
    if (/^\[s[0-9]+\]$/.test(whole)) continue
    if (!IDS_ONLY.test(match[1])) continue
    SOURCE_ID.lastIndex = 0
    let id: RegExpExecArray | null
    let points = false
    while ((id = SOURCE_ID.exec(match[1])) !== null) {
      const n = Number(id[1])
      if (n >= 1 && n <= kept) points = true
    }
    if (points && found.indexOf(whole) < 0) found.push(whole)
  }
  return found
}

const AMOUNT = /([0-9][0-9,]*(?:\.[0-9]+)?)\s?(k|m|bn|thousand|million|billion)?(?![A-Za-z0-9])/gi
const AMOUNT_TIMES: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 }
const PERCENTAGE = /[0-9][0-9.,]*\s?(?:%|per cent|percent)/gi

/** Every number in `text` as an amount: "£840,000", "840000", "£840k" and "0.84 million" are all 840000. */
export function amountsOf(text: string): number[] {
  const out: number[] = []
  AMOUNT.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = AMOUNT.exec(text)) !== null) {
    const n = Number(m[1].replace(/,/g, '')) * (m[2] ? AMOUNT_TIMES[m[2].toLowerCase()] : 1)
    if (isFinite(n)) out.push(Math.round(n * 100) / 100)
  }
  return out
}

/**
 * The figures of the running case that `text` names with a number close after the label, but never with the value
 * the case gives: "Inventory of £150,000" when the case says £140,000. A label named with no number beside it, a
 * figure given as it stands anywhere in the text, the same amount written another way ("£140k", "140000") and a
 * percentage beside the label are not returned. Compared without case and punctuation.
 */
export function changedFigures(text: string, figures: readonly { label: string; value: string }[]): { label: string; value: string }[] {
  const key = ` ${designKey(text.replace(PERCENTAGE, ' '))} `
  const said = amountsOf(text)
  const out: { label: string; value: string }[] = []
  for (const f of figures) {
    const label = designKey(f.label)
    const value = designKey(f.value)
    if (label === '' || value === '' || !/[0-9]/.test(value)) continue
    if (key.indexOf(` ${value} `) >= 0) continue
    const own = amountsOf(f.value)
    if (own.length > 0 && own.every(n => said.indexOf(n) >= 0)) continue
    let from = 0
    let named = false
    while (!named) {
      const at = key.indexOf(` ${label} `, from)
      if (at < 0) break
      const after = key.slice(at + label.length + 2, at + label.length + 2 + FIGURE_REACH)
      if (/(?:^| )[0-9]/.test(after)) named = true
      from = at + 1
    }
    if (named) out.push({ label: f.label, value: f.value })
  }
  return out
}

/**
 * OW3 (the reading of OW2): three kinds of word before a mark.
 * NEEDS: the mark is their object wherever the sentence goes ("as per [s1].", "According to [s1], …", "set out in [s1].", "the guidance at [s1] says"). A false alarm here costs one rewording; a miss leaves a reader a broken sentence.
 * SEES: "see" when it opens a sentence, a bracket or a part after a comma, and "see also" ("See [s2].", "(see [s4])", "For more, see [s2]."); "as you can see [s2]." reads whole.
 * LEANS: words that can also end a statement ("what it amounts to [s5].", "by its source [s1]."): the mark is their object only when a word follows it directly.
 */
const NEEDS = /(?:^|[^A-Za-z])(?:per|according to|in|by|from|under|at)[ \u00a0]*$/i
const SEES = /(?:(?:^|[.!?(,;]["\u201d]?[ \u00a0]*)see|(?:^|[^A-Za-z])see also)[ \u00a0]*$/i
const LEANS = /(?:^|[^A-Za-z])(?:to|of|on|with|as|and|or|that|source|sources|says|say|states|state|shows|show|explains|explain|gives|give)[ \u00a0]*$/i
const GOES_ON = /^[A-Za-z]/
/**
 * OW2: the places where a citation is used as a word of its sentence, so that the sentence would read broken with the mark
 * taken out (a reader never sees a mark). A mark that opens a sentence is its subject when a small letter follows
 * ("[s1] says …"); a capital there begins the next sentence, and the mark belongs to the one before ("… in winter. [s1] Stock is …").
 * Each place is given with a few words round it.
 */
export function marksAsWords(text: string): string[] {
  const found: string[] = [], RUN = /(?:\[s[0-9]+\][ \u00a0]*)+/g
  for (const line of text.split('\n')) {
    RUN.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = RUN.exec(line)) !== null) {
      const before = line.slice(0, m.index), after = line.slice(m.index + m[0].length)
      const opens = /(?:^|[.!?]["\u201d)]*)[ \u00a0]*$/.test(before) && /^[a-z]/.test(after)
      const alone = /\([ \u00a0]*$/.test(before) && /^[ \u00a0]*\)/.test(after)
      if (opens || alone || NEEDS.test(before) || SEES.test(before) || (LEANS.test(before) && GOES_ON.test(after))) found.push(`${before.slice(-30).replace(/^.*[.!?]["\u201d)]*\s+/, '')}${m[0]}${after.slice(0, 20)}`.trim())
    }
  }
  return found
}
const AS_WORD = (place: string): string => `A citation is used as a word of its sentence ("${place.slice(0, 70)}"). A reader never sees a citation, so the sentence must read whole without it: say the statement in words and put the citation after it.`
export const markAsWordMessage = AS_WORD

/** The source ids a lesson cites, in the order of their first citation, read from the text of every section before "sources-used". Never throws. */
export function citedSources(sections: unknown): string[] {
  const found: string[] = []
  if (!Array.isArray(sections)) return found
  for (const raw of sections) {
    if (!isRecord(raw) || raw.id === 'sources-used') continue
    const text = blocksToText(validateBlocks(raw.blocks, 'lesson').blocks)
    CITATION.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = CITATION.exec(text)) !== null) if (found.indexOf(match[1]) < 0) found.push(match[1])
  }
  return found
}

/** Checks the "lesson" part of an answer (and the answer's title) against the course its brief gives. */
export function checkLesson(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt, title?: unknown): void {
  const error = (check: CheckId, message: string, path?: string) => add(check, 'error', message, path)
  const warn = (check: CheckId, message: string, path?: string) => add(check, 'warning', message, path)
  const L = LESSON_LIMITS
  const brief = compiled.brief
  const course = brief.course
  if (!course) return

  for (const key of Object.keys(part)) {
    if (LESSON_FIELDS.indexOf(key) < 0) error('lesson.shape', `The lesson has an unexpected field "${key.slice(0, 40)}".`, 'lesson')
  }
  for (const key of LESSON_FIELDS) {
    if (!(key in part)) error('lesson.shape', `The lesson is missing its "${key}" field.`, 'lesson')
  }
  const idList = (key: string): string[] | null => {
    const value = part[key]
    if (!Array.isArray(value) || !value.every(v => typeof v === 'string' && v.trim() !== '')) {
      if (key in part) error('lesson.shape', `"${key}" must be a list of texts.`, `lesson.${key}`)
      return null
    }
    return value as string[]
  }
  const outcomesCovered = idList('outcomesCovered')
  const termsDefined = idList('termsDefined')
  const sourcesCited = idList('sourcesCited')

  // The title: the design's title of this lesson (the next lesson's "where we are" names it).
  if (typeof title === 'string' && nameKey(title) !== nameKey(course.lessonTitle)) {
    error('lesson.title', `The title must be this lesson's title: "${course.lessonTitle.slice(0, 80)}".`, 'title')
  }

  // The blocks of each section (well-formed ones only; their shape is reported by the gate itself).
  const sections = new Map<string, Block[]>()
  if (Array.isArray(part.sections)) {
    for (const raw of part.sections) {
      if (!isRecord(raw) || typeof raw.id !== 'string') continue
      sections.set(raw.id, validateBlocks(raw.blocks, 'lesson').blocks)
    }
  }
  // Where blocks stand (N5): no exam tip; practice questions only in "practice"; a takeaway and a worked example in their own sections (flagged elsewhere).
  sections.forEach((blocks, id) => {
    const kinds = new Set(blocks.map(b => b.type as string))
    if (kinds.has('exam_tip')) error('lesson.shape', `Section "${id.slice(0, 40)}" holds an exam_tip block; a lesson has none: say it in a paragraph or a key_point.`, 'lesson.sections')
    if (kinds.has('check_understanding') && id !== LESSON_BLOCK_HOMES.check_understanding) error('lesson.shape', `Section "${id.slice(0, 40)}" holds a check_understanding block; the questions stand only in "practice".`, 'lesson.sections')
    if (kinds.has('takeaway') && id !== LESSON_BLOCK_HOMES.takeaway) warn('lesson.shape', `Section "${id.slice(0, 40)}" holds a takeaway block; the points to carry forward stand in "summary".`, 'lesson.sections')
    if (kinds.has('worked_example') && id !== LESSON_BLOCK_HOMES.worked_example) warn('lesson.shape', `Section "${id.slice(0, 40)}" holds a worked_example block; the full example stands in "worked-example" (show a small illustration in a paragraph or a calculation).`, 'lesson.sections')
  })
  const textOf = (id: string) => blocksToText(sections.get(id) ?? [])
  const blocksOf = (skip: string | null) => Array.from(sections.entries()).reduce<Block[]>((list, [id, blocks]) => (id === skip ? list : list.concat(blocks)), [])
  const all = blocksOf(null)
  const allText = blocksToText(all)
  // The teaching text: every section but the list of sources (a source named only in that list is not cited).
  const bodyText = blocksToText(blocksOf('sources-used'))

  // Outcomes: exactly the ones the design gives this lesson.
  const wantOutcomes = course.outcomes.map(o => o.id)
  if (outcomesCovered && !sameSet(outcomesCovered, wantOutcomes)) {
    error('lesson.outcomes', `"outcomesCovered" must list exactly this lesson's outcomes: ${wantOutcomes.join(', ')}.`, 'lesson.outcomesCovered')
  }

  // Terms: defines exactly its new terms, each in ONE definition block, none already taught, and no other.
  const definitions = all.filter((b): b is Extract<Block, { type: 'definition' }> => b.type === 'definition')
  const wantTerms = course.introduces
  const wantKeys = wantTerms.map(nameKey)
  const taughtKeys = (brief.taught ?? []).map(t => nameKey(t.term))
  // A term is read as a person writes it: the words of a new or a taught term first, then the same term with or
  // without its plural "s" ("inventory day" for "inventory days") — a new term before a taught one.
  const termKey = (term: string): string => {
    const key = nameKey(term)
    if (wantKeys.indexOf(key) >= 0 || taughtKeys.indexOf(key) >= 0) return key
    const near = (list: readonly string[]) => list.find(k => twinKey(k) === twinKey(key))
    return near(wantKeys) ?? near(taughtKeys) ?? key
  }
  const count = new Map<string, number>()
  const written = new Map<string, string>()
  for (const d of definitions) {
    const key = termKey(d.term)
    count.set(key, (count.get(key) ?? 0) + 1)
    if (!written.has(key)) written.set(key, d.term)
  }
  if (termsDefined && !sameSet(termsDefined.map(termKey), wantKeys)) {
    error('lesson.terms', wantTerms.length ? `"termsDefined" must list exactly this lesson's new terms: ${wantTerms.join(', ')}.` : '"termsDefined" must be empty: this lesson introduces no new term.', 'lesson.termsDefined')
  }
  for (const term of wantTerms) {
    const n = count.get(nameKey(term)) ?? 0
    if (n === 0) error('lesson.terms', `The new term "${term.slice(0, 60)}" has no definition block.`, 'lesson.sections')
    else if (n > 1) error('lesson.terms', `The new term "${term.slice(0, 60)}" has ${n} definition blocks; define it once.`, 'lesson.sections')
  }
  for (const t of brief.taught ?? []) {
    if (count.has(nameKey(t.term))) error('lesson.terms', `"${t.term.slice(0, 60)}" was taught in ${t.lesson}; use it, do not define it again.`, 'lesson.sections')
  }
  written.forEach((term, key) => {
    if (wantKeys.indexOf(key) < 0 && taughtKeys.indexOf(key) < 0) {
      warn('lesson.terms', `The lesson defines "${term.slice(0, 60)}", which is not one of its new terms; a definition block is for a new term: decide whether it stays, or is explained in a paragraph.`, 'lesson.sections')
    }
  })

  // The running case in the worked example.
  if (sections.has('worked-example') && !namesCase(textOf('worked-example'), course.runningCase.name)) {
    error('lesson.case', `The worked example does not name the running case ("${course.runningCase.name.slice(0, 60)}").`, 'lesson.sections')
  }
  if (sections.has('worked-example')) {
    for (const f of changedFigures(textOf('worked-example'), course.runningCase.figures).slice(0, 3)) {
      warn('lesson.case', `The worked example gives a number for "${f.label.slice(0, 60)}" but never the running case's figure (${f.value.slice(0, 80)}); the case's figures stand as given.`, 'lesson.sections')
    }
  }

  // The neighbours, in words: a warning, not a refusal. A teacher names the lesson before in his own words, and a right lesson is not refused for it.
  if (course.previous && sections.has('where-we-are') && nameKey(textOf('where-we-are')).indexOf(nameKey(course.previous.title)) < 0) {
    warn('lesson.neighbours', `The introduction does not name the previous lesson ("${course.previous.title.slice(0, 80)}").`, 'lesson.sections')
  }
  if (course.next && sections.has('whats-next') && nameKey(textOf('whats-next')).indexOf(nameKey(course.next.title)) < 0) {
    warn('lesson.neighbours', `"Looking ahead" does not name the next lesson ("${course.next.title.slice(0, 80)}").`, 'lesson.sections')
  }

  // Practice: two to four questions (none at all is reported by the gate itself).
  const questions = (sections.get('practice') ?? []).filter(b => b.type === 'check_understanding').length
  if (questions > 0 && (questions < L.practice.min || questions > L.practice.max)) {
    error('blocks.required', `Section "practice" has ${questions} check_understanding ${questions === 1 ? 'block' : 'blocks'}; it must have ${L.practice.min} to ${L.practice.max}.`, 'lesson.sections')
  }

  // The teaching: its range is advised by the gate itself; far too little is refused.
  if (sections.has('teaching')) {
    const n = countWords(textOf('teaching'))
    const spec = COURSE_LESSON.sections[1], blocks = sections.get('teaching') ?? [], topics = blocks.filter(b => b.type === 'heading' && b.level === 2).length
    // ED1: the main part reads as a textbook's: under headings that name its topics.
    if (blocks[0]?.type !== 'heading' || topics < 2 || topics > 5) warn('blocks.required', 'The main part ("teaching") should open with a heading of level 2 and have two to five of them, each naming its topic.', 'lesson.sections')
    if (n < LESSON_TEACHING_FLOOR) error('words.section', `Section "teaching" has ${n} words; fewer than ${LESSON_TEACHING_FLOOR} is refused (it should have ${spec.minWords} to ${spec.maxWords}).`, 'lesson.sections')
  }

  // Sources: only kept ones, cited in the teaching text one way, listed at the end.
  const kept = (brief.sources ?? []).map(s => s.id)
  const inText: string[] = []
  CITATION.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = CITATION.exec(bodyText)) !== null) if (inText.indexOf(match[1]) < 0) inText.push(match[1])
  for (const id of inText) {
    if (kept.indexOf(id) < 0) error('lesson.sources', `The lesson cites [${id}], which is not one of the sources given.`, 'lesson.sections')
  }
  for (const odd of lookAlikeCitations(bodyText, kept.length).slice(0, 3)) {
    error('lesson.sources', `A citation is written "${odd.slice(0, 40)}"; write each source as its own id in square brackets, like [s1][s2].`, 'lesson.sections')
  }
  for (const place of marksAsWords(bodyText).slice(0, 3)) error('lesson.sources', AS_WORD(place), 'lesson.sections')
  if (sourcesCited) {
    for (const id of sourcesCited) {
      if (kept.indexOf(id) < 0) error('lesson.sources', `"sourcesCited" names "${id.slice(0, 20)}", which is not one of the sources given.`, 'lesson.sourcesCited')
    }
    // The citations are read from the text itself (citedSources); the list the answer gives is only compared with them.
    if (!sameSet(sourcesCited, inText)) warn('lesson.sources', `"sourcesCited" does not list exactly the sources cited in the text (${inText.length ? inText.join(', ') : 'none'}); the text's citations are the ones kept.`, 'lesson.sourcesCited')
  }
  if (inText.length > L.cited) error('lesson.sources', `The lesson cites ${inText.length} sources; one lesson cites at most ${L.cited}.`, 'lesson.sections')
  if (kept.length > 0) {
    CITATION.lastIndex = 0
    if (sections.has('teaching') && !CITATION.test(textOf('teaching'))) {
      if (inText.length > 0) warn('lesson.sources', 'The teaching itself cites no source, though another section does; check that what the teaching says of a rule, a rate or a requirement is supported.', 'lesson.sections')
      else error('lesson.sources', 'The lesson cites no source; cite each source you rely on as its id in square brackets, like [s1].', 'lesson.sections')
    }
    const used = sections.get('sources-used')
    if (!used) error('lesson.sources', 'The lesson needs its "sources-used" section: sources were given.', 'lesson.sections')
    else {
      // One paragraph for each source (a single source cannot make a list: a list block needs two items).
      const items = used.filter((b): b is Extract<Block, { type: 'paragraph' }> => b.type === 'paragraph').map(b => b.text)
      const listed = items.map(item => (/^\[(s[0-9]+)\]/.exec(item.trim()) ?? [])[1] ?? '')
      if (listed.length === 0 || listed.some(id => id === '')) error('lesson.sources', 'Every paragraph of "sources-used" must start with a source id in square brackets, like [s1].', 'lesson.sections')
      else if (!sameSet(listed, inText)) error('lesson.sources', `"sources-used" must list exactly the sources cited in the text (${inText.length ? inText.join(', ') : 'none'}), each once.`, 'lesson.sections')
    }
  } else if (sections.has('sources-used')) {
    error('lesson.sources', 'The lesson has a "sources-used" section, but no source was given.', 'lesson.sections')
  }

  // Adapted, not copied: the note stands on the site already.
  if (brief.ownNote) {
    const note = brief.ownNote.text
    if (copiesRun(allText, note, L.copiedRunWords)) error('lesson.own-words', `The lesson repeats ${L.copiedRunWords} words or more of our own note word for word; write it anew for this course.`, 'lesson.sections')
    else if (words(note).length >= L.sharePassageWords && copiedShare(allText, note, L.shareRunWords) > L.shareLimit) error('lesson.own-words', 'The lesson repeats more than a quarter of our own note in pieces; write it anew for this course.', 'lesson.sections')
    // MW9: counted on the lesson too; a quarter of a very long note could be most of a lesson.
    else if (copiedShare(note, allText, L.shareRunWords) > L.shareLimit) error('lesson.own-words', 'More than a quarter of the lesson stands word for word in our own note; write it anew for this course.', 'lesson.sections')
    else if (copiesRun(allText, note, L.flaggedRunWords)) warn('lesson.own-words', `The lesson repeats ${L.flaggedRunWords} words or more of our own note word for word; check that it is written anew.`, 'lesson.sections')
  }

  // Own words: no long run copied from a source, no short passage copied whole, no passage copied in pieces.
  for (const source of brief.sources ?? []) {
    const n = words(source.passage).length
    if (n < L.copiedRunFloor) continue
    const run = Math.min(L.copiedRunWords, n)
    if (copiesRun(allText, source.passage, run)) {
      error('lesson.own-words', run === L.copiedRunWords
        ? `The lesson repeats ${L.copiedRunWords} words or more of source ${source.id} word for word; teach it in your own words.`
        : `The lesson repeats the whole passage of source ${source.id} word for word; teach it in your own words.`, 'lesson.sections')
    } else if (n >= L.sharePassageFloor && copiedShare(allText, source.passage, L.shareRunWords) > L.shareLimit &&
      (n >= L.sharePassageWords || copiedPlaces(allText, source.passage, L.shareRunWords) >= 2)) {
      error('lesson.own-words', `The lesson repeats more than a quarter of the passage of source ${source.id} in pieces; teach it in your own words.`, 'lesson.sections')
    } else if (copiesRun(allText, source.passage, L.flaggedRunWords)) {
      warn('lesson.own-words', `The lesson repeats ${L.flaggedRunWords} words or more of source ${source.id} word for word; check that it is taught in your own words.`, 'lesson.sections')
    } else if (copiedShare(allText, source.passage, L.shareRunWords) > L.shareFlag) {
      warn('lesson.own-words', `The lesson repeats more than an eighth of the passage of source ${source.id} in short pieces; check that it is taught in your own words.`, 'lesson.sections')
    }
  }
}
