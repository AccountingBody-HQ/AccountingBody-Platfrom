// The gate's extra checks of a course lesson (the course system, release A2):
// continuity with the course (outcomes, terms, the running case, the
// neighbours) and citations (only kept sources, no copied passage). The
// seven sections, their blocks and word ranges are checked like a note's by
// the gate itself. Never facts (D335). Called by runGate; never throws.
import { LESSON_LIMITS } from './blueprints/course-lesson'
import { blocksToText, isRecord, validateBlocks } from './blocks'
import { designKey } from './design-gate'
import type { Block, CheckId, CompiledPrompt, Severity } from './types'

type Add = (check: CheckId, severity: Severity, message: string, path?: string) => void

const LESSON_FIELDS = ['outcomesCovered', 'termsDefined', 'sourcesCited', 'sections']
const CITATION = /\[(s[0-9]+)\]/g

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && a.every(x => b.indexOf(x) >= 0)
}

function words(text: string): string[] {
  return designKey(text).split(' ').filter(Boolean)
}

/** True when `text` holds a run of `run` words that also stands in `passage` (compared without case and punctuation). */
export function copiesRun(text: string, passage: string, run: number): boolean {
  const p = words(passage)
  if (p.length < run) return false
  const t = ` ${words(text).join(' ')} `
  for (let i = 0; i + run <= p.length; i++) {
    if (t.indexOf(` ${p.slice(i, i + run).join(' ')} `) >= 0) return true
  }
  return false
}

/** Checks the "lesson" part of an answer against the course its brief gives. */
export function checkLesson(add: Add, part: Record<string, unknown>, compiled: CompiledPrompt): void {
  const error = (check: CheckId, message: string, path?: string) => add(check, 'error', message, path)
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

  // The blocks of each section (well-formed ones only; their shape is reported by the gate itself).
  const sections = new Map<string, Block[]>()
  if (Array.isArray(part.sections)) {
    for (const raw of part.sections) {
      if (!isRecord(raw) || typeof raw.id !== 'string') continue
      sections.set(raw.id, validateBlocks(raw.blocks, 'lesson').blocks)
    }
  }
  const textOf = (id: string) => blocksToText(sections.get(id) ?? [])
  const all = Array.from(sections.values()).reduce<Block[]>((list, blocks) => list.concat(blocks), [])
  const allText = blocksToText(all)

  // Outcomes: exactly the ones the design gives this lesson.
  const wantOutcomes = course.outcomes.map(o => o.id)
  if (outcomesCovered && !sameSet(outcomesCovered, wantOutcomes)) {
    error('lesson.outcomes', `"outcomesCovered" must list exactly this lesson's outcomes: ${wantOutcomes.join(', ')}.`, 'lesson.outcomesCovered')
  }

  // Terms: defines exactly its new terms, each in a definition block, and none already taught.
  const defined = all.filter((b): b is Extract<Block, { type: 'definition' }> => b.type === 'definition').map(b => designKey(b.term))
  const wantTerms = course.introduces
  if (termsDefined && !sameSet(termsDefined.map(designKey), wantTerms.map(designKey))) {
    error('lesson.terms', wantTerms.length ? `"termsDefined" must list exactly this lesson's new terms: ${wantTerms.join(', ')}.` : '"termsDefined" must be empty: this lesson introduces no new term.', 'lesson.termsDefined')
  }
  for (const term of wantTerms) {
    if (defined.indexOf(designKey(term)) < 0) error('lesson.terms', `The new term "${term.slice(0, 60)}" has no definition block.`, 'lesson.sections')
  }
  for (const t of brief.taught ?? []) {
    if (defined.indexOf(designKey(t.term)) >= 0) {
      error('lesson.terms', `"${t.term.slice(0, 60)}" was taught in ${t.lesson}; use it, do not define it again.`, 'lesson.sections')
    }
  }

  // The running case in the worked example.
  if (sections.has('worked-example') && designKey(textOf('worked-example')).indexOf(designKey(course.runningCase.name)) < 0) {
    error('lesson.case', `The worked example does not name the running case ("${course.runningCase.name.slice(0, 60)}").`, 'lesson.sections')
  }

  // The neighbours, in words.
  if (course.previous && sections.has('where-we-are') && designKey(textOf('where-we-are')).indexOf(designKey(course.previous.title)) < 0) {
    error('lesson.neighbours', `"Where we are" does not name the previous lesson ("${course.previous.title.slice(0, 80)}").`, 'lesson.sections')
  }
  if (course.next && sections.has('whats-next') && designKey(textOf('whats-next')).indexOf(designKey(course.next.title)) < 0) {
    error('lesson.neighbours', `"What's next" does not name the next lesson ("${course.next.title.slice(0, 80)}").`, 'lesson.sections')
  }

  // Sources: only kept ones, cited in the text, listed at the end.
  const kept = (brief.sources ?? []).map(s => s.id)
  const inText: string[] = []
  CITATION.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = CITATION.exec(allText)) !== null) if (inText.indexOf(match[1]) < 0) inText.push(match[1])
  for (const id of inText) {
    if (kept.indexOf(id) < 0) error('lesson.sources', `The lesson cites [${id}], which is not one of the sources given.`, 'lesson.sections')
  }
  if (sourcesCited) {
    for (const id of sourcesCited) {
      if (kept.indexOf(id) < 0) error('lesson.sources', `"sourcesCited" names "${id.slice(0, 20)}", which is not one of the sources given.`, 'lesson.sourcesCited')
    }
    if (!sameSet(sourcesCited, inText)) error('lesson.sources', '"sourcesCited" must list exactly the source ids cited in the text, each once.', 'lesson.sourcesCited')
  }
  if (kept.length > 0) {
    CITATION.lastIndex = 0
    if (sections.has('teaching') && !CITATION.test(textOf('teaching'))) error('lesson.sources', 'The teaching cites no source; cite each source you rely on as its id in square brackets.', 'lesson.sections')
    const used = sections.get('sources-used')
    if (!used) error('lesson.sources', 'The lesson needs its "sources-used" section: sources were given.', 'lesson.sections')
    else {
      // One paragraph for each source (a single source cannot make a list: a list block needs two items).
      const items = used.filter((b): b is Extract<Block, { type: 'paragraph' }> => b.type === 'paragraph').map(b => b.text)
      const listed = items.map(item => (/^\[(s[0-9]+)\]/.exec(item.trim()) ?? [])[1] ?? '')
      if (listed.length === 0 || listed.some(id => id === '')) error('lesson.sources', 'Every paragraph of "sources-used" must start with a source id in square brackets, like [s1].', 'lesson.sections')
      else if (sourcesCited && !sameSet(listed, sourcesCited)) error('lesson.sources', '"sources-used" must list exactly the cited sources, each once.', 'lesson.sections')
    }
  } else if (sections.has('sources-used')) {
    error('lesson.sources', 'The lesson has a "sources-used" section, but no source was given.', 'lesson.sections')
  }

  // Own words: no long run copied from a source.
  for (const source of brief.sources ?? []) {
    if (copiesRun(allText, source.passage, LESSON_LIMITS.copiedRunWords)) {
      error('lesson.own-words', `The lesson repeats ${LESSON_LIMITS.copiedRunWords} words or more of source ${source.id} word for word; teach it in your own words.`, 'lesson.sections')
    }
  }
}
