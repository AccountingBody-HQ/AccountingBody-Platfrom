// A written lesson put right by a person (release CS5): which words of a block can be written over, a block with other
// words in the same places, where a sentence of a check stands, and the lesson as an answer the ONE gate can read again.
// The FORM of a lesson never changes here: no block, line or cell is added or taken away. Pure: reads and returns values.
import type { Block, CompiledPrompt, Finding } from '@/lib/content-engine'
import { blocksForReader, blocksToText, isRecord, validateBlocks } from '@/lib/content-engine/blocks'
import { LESSON_LIMITS as L } from '@/lib/content-engine/blueprints/course-lesson'
import { citedSources, copiedPlaces, copiedShare, copiesRun } from '@/lib/content-engine/lesson-gate'
import { ENGINE_NAME } from '@/lib/content-engine/version'

/** The place of the short summary of a lesson (what a search engine and the site's search show of it), beside its sections. */
export const SHORT_SUMMARY = 'short-summary'

export type FieldKind = 'text' | 'term' | 'title' | 'scenario' | 'step' | 'answer' | 'label' | 'working' | 'result' | 'account' | 'debit' | 'credit' | 'narrative' | 'caption' | 'column' | 'cell' | 'mistake' | 'correction' | 'question' | 'point' | 'item'
/** One text of a block. `n`: which of several (a step, a line, a row), from 1; `m`: which column of a table's row, from 1. */
export interface Field { path: string; kind: FieldKind; value: string; n?: number; m?: number }

const AMOUNTS: readonly FieldKind[] = ['debit', 'credit']
export const isAmount = (kind: FieldKind): boolean => AMOUNTS.includes(kind)
const amountWords = (value: unknown): string => (typeof value === 'number' ? String(value) : '')

/** Every text of a block, in the order a reader meets them. An empty side of a journal line is an empty text. */
export function fieldsOf(block: Block): Field[] {
  const one = (kind: FieldKind, path: string, value: string): Field => ({ path, kind, value })
  const many = (kind: FieldKind, path: string, values: readonly string[]): Field[] => values.map((value, i) => ({ path: `${path}.${i}`, kind, value, n: i + 1 }))
  switch (block.type) {
    case 'heading': case 'paragraph': case 'key_point': case 'exam_tip': return [one('text', 'text', block.text)]
    case 'definition': return [one('term', 'term', block.term), one('text', 'text', block.text)]
    case 'worked_example': return [one('title', 'title', block.title), one('scenario', 'scenario', block.scenario), ...many('step', 'steps', block.steps), one('answer', 'answer', block.answer)]
    case 'calculation': return [one('title', 'title', block.title), ...block.steps.flatMap((s, i) => (['label', 'working', 'result'] as const).map(k => ({ path: `steps.${i}.${k}`, kind: k, value: s[k], n: i + 1 })))]
    case 'journal_entry': return [one('title', 'title', block.title), ...block.lines.flatMap((l, i): Field[] => [
      { path: `lines.${i}.account`, kind: 'account', value: l.account, n: i + 1 }, { path: `lines.${i}.debit`, kind: 'debit', value: amountWords(l.debit), n: i + 1 }, { path: `lines.${i}.credit`, kind: 'credit', value: amountWords(l.credit), n: i + 1 },
    ]), ...(block.narrative ? [one('narrative', 'narrative', block.narrative)] : [])]
    case 'table': return [one('caption', 'caption', block.caption), ...many('column', 'columns', block.columns), ...block.rows.flatMap((r, i) => r.map((value, j) => ({ path: `rows.${i}.${j}`, kind: 'cell' as const, value, n: i + 1, m: j + 1 })))]
    case 'common_mistake': return [one('mistake', 'mistake', block.mistake), one('correction', 'correction', block.correction)]
    case 'check_understanding': return [one('question', 'question', block.question), one('answer', 'answer', block.answer)]
    case 'takeaway': return many('point', 'points', block.points)
    case 'list': return many('item', 'items', block.items)
  }
}

/** The texts of a block by their places. */
export const valuesOf = (block: Block): Record<string, string> => Object.fromEntries(fieldsOf(block).map(f => [f.path, f.value]))

/** An amount as a person writes it: "1200", "1,200", "1,200.50", or nothing. undefined when it is none. */
export function amountOf(text: string): number | null | undefined {
  const t = text.trim()
  if (t === '') return null
  return /^(?:[0-9]{1,12}|[0-9]{1,3}(?:,[0-9]{3}){1,3})(?:\.[0-9]{1,2})?$/.test(t) ? Number(t.replace(/,/g, '')) : undefined
}

/** True when `value` names exactly these places, each with a text. */
export function samePlaces(value: unknown, fields: readonly Field[]): value is Record<string, string> {
  return isRecord(value) && Object.keys(value).length === fields.length && fields.every(f => typeof value[f.path] === 'string')
}

/** The block with other words in the same places. A text that was not touched stays letter for letter; one that was is one line. */
export function withWords(block: Block, now: Record<string, string>): { ok: true; block: Block } | { ok: false; why: 'amount' | 'empty' } {
  const out = JSON.parse(JSON.stringify(block)) as Record<string, unknown>
  for (const f of fieldsOf(block)) {
    if (now[f.path] === f.value) continue
    const words = now[f.path].replace(/\s+/g, ' ').trim()
    const amount = isAmount(f.kind) ? amountOf(words) : words
    if (amount === undefined) return { ok: false, why: 'amount' }
    if (amount === '') return { ok: false, why: 'empty' }
    const steps = f.path.split('.')
    let at = out as Record<string, unknown>
    for (const step of steps.slice(0, -1)) at = at[step] as Record<string, unknown>
    at[steps[steps.length - 1]] = amount
  }
  return { ok: true, block: out as unknown as Block }
}

/** Why a block with other words is no block any more: said by itself, before the lesson is read. null when it is one. */
export function faultOf(block: Block): 'markup' | 'balance' | 'long' | null {
  const found = validateBlocks([block], 'block').findings.map(f => f.check)
  return found.length === 0 ? null : found.includes('blocks.markup') ? 'markup' : found.includes('blocks.journal') ? 'balance' : 'long'
}

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** True when the sentence stands in the line by itself, not as a piece of a longer one. */
function standsWhole(line: string, sentence: string): boolean {
  for (let at = line.indexOf(sentence); at >= 0; at = line.indexOf(sentence, at + 1)) {
    const before = line.slice(0, at).trimEnd(), after = line.slice(at + sentence.length)
    if ((before === '' || /[.!?:;)\]"”’]$/.test(before)) && (after === '' || /^[\s\])"”’]/.test(after))) return true
  }
  return false
}

/** Where a sentence named by a check stands now: every block of its section that holds it by itself; without one, those that hold it as a piece. Empty when the lesson no longer says it so. */
export function placesOf(sections: readonly { id: string; blocks: Block[] }[], section: string, sentence: string): number[] {
  const wanted = flat(sentence)
  if (wanted === '') return []
  const lines = (sections.find(s => s.id === section)?.blocks ?? []).map(b => blocksForReader([b]).split('\n').map(flat))
  const at = (holds: (line: string) => boolean) => lines.flatMap((l, i) => (l.some(holds) ? [i] : []))
  const whole = at(line => standsWhole(line, wanted))
  return whole.length ? whole : at(line => line.includes(wanted))
}

/** The lesson's sections with ONE block in place of another. null when there is no such block. */
export function withBlock(sections: unknown, id: string, n: number, block: Block): Record<string, unknown>[] | null {
  if (!Array.isArray(sections) || !sections.every(isRecord)) return null
  const at = sections.findIndex(s => s.id === id)
  const blocks = at < 0 ? null : (sections[at] as Record<string, unknown>).blocks
  if (!Array.isArray(blocks) || n < 0 || n >= blocks.length) return null
  return sections.map((s, i) => (i === at ? { ...s, blocks: blocks.map((b, j) => (j === n ? block : b)) } : s))
}

/** The block a place names, as it is kept. null when there is none, or when it cannot be read. */
export function blockAt(sections: unknown, id: string, n: number): Block | null {
  const s = Array.isArray(sections) ? sections.filter(isRecord).find(x => x.id === id) : undefined
  const raw = s && Array.isArray(s.blocks) ? s.blocks[n] : undefined
  return raw === undefined ? null : validateBlocks([raw], id).blocks[0] ?? null
}

/** The marks that one text cites and the other does not: [no longer cited, not cited before]. A correction changes neither. */
export function marksMoved(before: unknown, after: unknown): { gone: string[]; added: string[] } {
  const was = citedSources(before), now = citedSources(after)
  return { gone: was.filter(m => !now.includes(m)), added: now.filter(m => !was.includes(m)) }
}

export const marksInWords = (marks: readonly string[]): string => marks.map(m => `[${m}]`).join(', ')

/** The kept lesson as the answer it once was, for the gate: its own text, and the lists the design gives it. */
export function answerOf(compiled: CompiledPrompt, sections: unknown, summary: string, keyTerms: readonly string[]): Record<string, unknown> {
  const course = compiled.brief.course
  return {
    engine: ENGINE_NAME, promptId: compiled.promptId, promptVersion: compiled.promptVersion, blueprint: compiled.blueprintId, contentType: compiled.brief.contentType,
    title: course?.lessonTitle ?? '', summary, keyTerms: [...keyTerms], validAsAt: compiled.brief.validAsAt ?? null, sourceSectionsCovered: [],
    lesson: { outcomesCovered: (course?.outcomes ?? []).map(o => o.id), termsDefined: [...(course?.introduces ?? [])], sourcesCited: citedSources(sections), sections },
  }
}

/** Every text of a lesson as one: what is compared with the texts it was written from. */
export const wholeText = (sections: unknown, summary: string): string => [summary, ...(Array.isArray(sections) ? sections.filter(isRecord).map(s => blocksToText(validateBlocks(s.blocks, 'lesson').blocks)) : [])].join('\n')

const wordsIn = (text: string): number => (text.match(/[A-Za-z0-9]+/g) ?? []).length
/** How many words of a text stand in a passage in runs of at least `run` words. */
export function copiedWords(text: string, passage: string, run: number): number {
  const w = (text.toLowerCase().match(/[a-z0-9]+/g) ?? []), p = ` ${(passage.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ')} `, held = new Set<number>()
  for (let i = 0; i + run <= w.length; i++) if (p.includes(` ${w.slice(i, i + run).join(' ')} `)) for (let k = 0; k < run; k++) held.add(i + k)
  return held.size
}
/** CS7: the text the correction copies from: a long run of its words, or its pieces. Every source the course keeps with a passage is asked, cited here or not, and the note of ours the lesson was adapted from. The bars are those of the gate for a source (P1Z: also between 40 and 80 words, where the pieces come from two places). A text the lesson copied before may stay as it is, and may not grow. null when it copies none. */
export function copiedAnew(before: string, after: string, from: readonly { title: string; passage: string }[]): string | null {
  for (const { title, passage } of from) {
    const n = wordsIn(passage)
    if (n < L.copiedRunFloor) continue
    const pieces = (text: string) => n >= L.sharePassageFloor && copiedShare(text, passage, L.shareRunWords) > L.shareLimit && (n >= L.sharePassageWords || copiedPlaces(text, passage, L.shareRunWords) >= 2)
    const copies = (text: string) => copiesRun(text, passage, Math.min(L.copiedRunWords, n)) || pieces(text)
    if (copies(after) && (!copies(before) || copiedWords(after, passage, L.shareRunWords) > copiedWords(before, passage, L.shareRunWords))) return title
  }
  return null
}
/** P1Z: the kept source of which the corrected lesson repeats a long run (short of copying) that it did not repeat before: pointed out, as the gate does for a cited one. */
export const nearlyCopied = (before: string, after: string, from: readonly { title: string; passage: string }[]): string | null =>
  from.find(({ passage }) => copiesRun(after, passage, L.flaggedRunWords) && !copiesRun(before, passage, L.flaggedRunWords))?.title ?? null

/** CS7: the short summary stands in search results: a mark of a source means nothing there. "(s 19 TMA 1970)" is a section of an Act, and no mark (P1Z). */
export const holdsMark = (text: string): boolean => /\[\s*s\s?[0-9]{1,2}\b|\(\s*s\s?[0-9]{1,2}\s*(?:[),;]|and\b)/i.test(text)

/** What the gate says of the corrected lesson and did not say of it before: a fault it had already (the same words, whatever their numbers) is not laid at the correction's door; another fault of the same kind is. */
export function newFindings(before: readonly Finding[], after: readonly Finding[], severity: Finding['severity']): string[] {
  const key = (f: Finding) => (severity === 'error' ? `${f.check} ${f.path ?? ''} ${f.message.replace(/\b[0-9][0-9,.]*/g, '#').replace(/s\b/g, '')}` : f.message)
  const had = before.filter(f => f.severity === severity).map(key)
  return after.filter(f => f.severity === severity && !had.includes(key(f))).map(f => f.message)
}
