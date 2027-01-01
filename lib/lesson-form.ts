// The one editorial form of a course lesson (ED1, the owner's direction of 1 January 2027): how a checked lesson reads on
// its page, in the planner's reading box and in a printed book. Pure: checked blocks in, blocks out. The teaching
// of a lesson is never changed: its parts are named as a textbook names them, its main part stands under headings that name their
// topic, no label repeats the heading above it, and quotation marks, apostrophes and the signs of arithmetic are the printed ones.
import { renderBlocks, escapeHtml } from '@/lib/content-engine/render'
import type { Block } from '@/lib/content-engine/types'

export interface LessonSection { id: string; title: string; blocks: Block[] }
/** A heading over a place of the main part. `opens`: the first words of the block it stands over. `lead`: those words are themselves the heading ("**Unsold stock.** What you …"), so they are not printed twice. */
export interface TopicHeading { opens: string; heading: string; lead: boolean }

/** What stands beside a lesson's text and not in it: its kept headings, and the names of the lessons just before and just after it ('' when there is none). */
export interface Beside { topics: readonly TopicHeading[]; before: string; after: string }
export const NOTHING_BESIDE: Beside = { topics: [], before: '', after: '' }

export const PART_TITLES: Readonly<Record<string, string>> = {
  'where-we-are': 'Introduction', teaching: 'Key concepts', 'worked-example': 'Worked example', practice: 'Check your understanding', summary: 'Summary', 'whats-next': 'Looking ahead',
}
/** The names these parts had in lessons written before ED1, for a lesson that can only be shown from its kept page. */
const EARLIER: readonly (readonly [string, string])[] = [['Where we are', PART_TITLES['where-we-are']], ['The teaching', PART_TITLES.teaching], ['Practice', PART_TITLES.practice], ['What&#39;s next', PART_TITLES['whats-next']]]

/** Printed signs for typed ones: “ ” ‘ ’, the true minus and the multiplication sign. Asterisks are the marks of bold and italic words and count as nothing. A hyphen between spaces is a minus only in a sum: in the working of a calculation's step (`sum`), in the part of a sentence that holds the equals sign, or between two sums of money of which the first is the larger, which no range is. "10 - 12 days" and "Bank - current account" keep theirs. A spreadsheet formula is a code to copy and is left as it is typed. */
const MONEY_LESS = /(?<![\d.,])([£$€])([\d,]+(?:\.\d+)?) - (?=\1([\d,]+(?:\.\d+)?))/g
const num = (v: string): number => Number(v.replaceAll(',', ''))
const minus = (text: string): string => text.split(/((?:[.?!;:]|(?<!\d),)\s+|,\s+(?=\D))/).map((part, i) => (part.includes(' = ') ? part.replace(i > 0 ? /(^| )- /g : /( )- /g, '$1\u2212 ') : part)).join('')
  .replace(MONEY_LESS, (whole, sign: string, a: string, b: string) => (num(a) > num(b) ? `${sign}${a} \u2212 ` : whole))
export function typeset(text: string, sum = false): string {
  if (/=[A-Z][A-Z.]+\(|=\$?[A-Z]{1,3}\$?\d+(?![\d%])/.test(text)) return text
  const last = (at: number) => { let i = at - 1; while (i >= 0 && text[i] === '*') i--; return i }
  const opens = (at: number): boolean => { const i = last(at); return i < 0 || /[\s([\u2018\u201c\u2013\u2014/]/.test(text[i]) || (/["']/.test(text[i]) && opens(i)) }
  return (sum ? text.replace(/ - /g, ' \u2212 ') : minus(text))
    .replace(/["']/g, (sign, at: number) => {
      if (sign === '"') return opens(at) || (text[at - 1] === '-' && /[A-Za-z0-9]/.test(text[at + 1] ?? '')) ? '\u201c' : '\u201d'
      if (/^\d0s\b/.test(text.slice(at + 1))) return '\u2019' // the '90s
      return opens(at) && /^\*{0,2}[A-Za-z0-9£$€]/.test(text.slice(at + 1)) && /[^\s*]\*{0,2}'(?![A-Za-z0-9])/.test(text.slice(at + 1)) ? '\u2018' : '\u2019'
    })
    .replace(/([\d%)]) x (?=[£$€]?[\d(])/g, '$1 \u00d7 ').replace(/(^\*{0,2}|[\s(\u00f7\u00d7=]\*{0,2})-(?=[£$€]?\d)/g, '$1\u2212')
}
/** `sums`: in a calculation the working of a step is a sum; its title, its label and its result are words like any other. */
const typesetAll = (v: unknown, sums?: boolean, name?: string): unknown => (typeof v === 'string' ? typeset(v, sums === true && name === 'working') : Array.isArray(v) ? v.map(x => typesetAll(x, sums)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'type' || k === 'style' ? x : typesetAll(x, sums, k)])) : v)
/** "debit" is shown "Debit"; "iXBRL" and "eBay" keep the letter they begin with. */
const capital = (term: string): string => term.replace(/^(\*{0,2})([a-z])(?![A-Z])/, (_, stars: string, first: string) => stars + first.toUpperCase())

/** The first words of a block, whatever its kind. */
export function openingOf(b: Block): string {
  switch (b.type) {
    case 'definition': return b.term
    case 'common_mistake': return b.mistake
    case 'takeaway': return b.points[0] ?? ''
    case 'list': return b.items[0] ?? ''
    case 'table': return b.caption
    case 'check_understanding': return b.question
    case 'worked_example': case 'calculation': case 'journal_entry': return b.title
    default: return b.text
  }
}
/** "**Unsold stock.** What you …" without its bold opening; the block as it is when it has none. */
function withoutLead(b: Block): Block {
  if (b.type !== 'paragraph') return b
  const rest = b.text.replace(/^\*\*[^*\n]+[.?!:]\*\*\s+(?=\S)/, '')
  return { ...b, text: rest }
}

/** The main part under its topics. A lesson that brings headings of its own stands under them; else the kept ones are put over the blocks they belong to; with neither, one plain name. A heading whose block has changed since is left out. */
function byTopic(blocks: readonly Block[], kept: readonly TopicHeading[]): LessonSection[] {
  const out: LessonSection[] = []
  const begin = (title: string) => { out.push({ id: out.length === 0 ? 'teaching' : `teaching-${out.length + 1}`, title, blocks: [] }) }
  const own = blocks[0]?.type === 'heading'
  let at = 0
  for (const b of blocks) {
    if (own && b.type === 'heading' && b.level === 2) {
      // Two headings in a row: the second stands under the first, so that neither is lost.
      if (out.length > 0 && out[out.length - 1].blocks.length === 0) out[out.length - 1].blocks.push({ ...b, level: 3 }); else begin(b.text)
      continue
    }
    const found = own ? -1 : kept.findIndex((h, i) => i >= at && (b.type === 'definition' ? b.term === h.opens : openingOf(b).startsWith(h.opens)))
    if (found >= 0) { begin(kept[found].heading); at = found + 1 }
    if (out.length === 0) begin(PART_TITLES.teaching)
    out[out.length - 1].blocks.push(found >= 0 && kept[found].lead ? withoutLead(b) : b)
  }
  // A last heading with nothing under it is no heading.
  return out.filter(s => s.blocks.length > 0)
}

/** A neighbour lesson is introduced before it is named (the owner, 1 January 2027): "In “Records …” you saw" reads "In the previous lesson, “Records …”, you saw"; a sentence that begins with the next lesson's name begins "The next lesson, “…”,". Only the lesson that really stands before or after is introduced so: any other quoted words are left as they are. Lessons written since are asked for it in so many words; a text that has it already stays. */
const sameName = (a: string, b: string): boolean => { const n = (t: string) => t.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/&/g, 'and').replace(/[^a-z0-9']+/g, ' ').trim(); return n(a) !== '' && n(a) === n(b) }
function neighbours(id: string, blocks: readonly Block[], { before, after }: Beside): Block[] {
  let done = false
  return blocks.map(b => {
    if (done || b.type !== 'paragraph') return b
    // The name written without quotation marks, as in one lesson of the first course.
    const bare = `The next lesson, ${after},`
    const text = id === 'whats-next' && after !== '' && b.text.startsWith(bare) ? `The next lesson, "${after}",${b.text.slice(bare.length)}`
      : id === 'where-we-are'
      ? b.text.replace(/^(In |With |)"([^"\n]{3,200})"(?= (?!means\b|refers\b)[a-z])/, (whole, lead: string, name: string) => (sameName(name, before) ? `${lead}${lead === '' ? 'The' : 'the'} previous lesson, "${name}",` : whole))
      : b.text.replace(/(^|[.?!] )"([^"\n]{3,200})"(?= (?!means\b|refers\b)[a-z])/, (whole, lead: string, name: string) => (sameName(name, after) ? `${lead}The next lesson, "${name}",` : whole))
    done = text !== b.text
    return done ? { ...b, text } : b
  })
}

/** A lesson as its reader sees it. Takes the sections after the working marks are out (cleanLessonSections). */
export function readerSections(sections: readonly LessonSection[], beside: Beside = NOTHING_BESIDE): LessonSection[] {
  let question = 0
  return sections.flatMap(s => {
    const parts = s.id === 'teaching' ? byTopic(s.blocks, beside.topics) : [{ ...s, title: PART_TITLES[s.id] ?? s.title, blocks: s.id === 'where-we-are' || s.id === 'whats-next' ? neighbours(s.id, s.blocks, beside) : s.blocks }]
    return parts.map(p => ({
      ...p, title: typeset(p.title),
      blocks: p.blocks.map(block => {
        const b = typesetAll(block, block.type === 'calculation') as Block
        if (b.type === 'definition') return { ...b, term: capital(b.term) }
        if (b.type === 'check_understanding') return { ...b, label: `Question ${++question}` }
        if ((b.type === 'worked_example' && s.id === 'worked-example') || (b.type === 'takeaway' && s.id === 'summary')) return { ...b, label: '' }
        return b
      }),
    }))
  })
}

/** The same as a page's HTML, by the one safe renderer. */
export const readerHtml = (sections: readonly LessonSection[]): string => sections.map(s => `<h2>${escapeHtml(s.title)}</h2>\n${renderBlocks(s.blocks)}`).join('\n')

/** A lesson that can only be shown from its kept page: its parts take their names all the same. */
export const renamedHtml = (html: string): string => EARLIER.reduce((t, [was, now]) => t.replaceAll(`<h2>${was}</h2>`, `<h2>${now}</h2>`), html)

/** The kept headings of one lesson from their rows, in order; a row of another form is none. */
export function topicsFrom(rows: readonly Record<string, unknown>[]): TopicHeading[] {
  return rows.filter(r => typeof r.opens === 'string' && r.opens !== '' && typeof r.heading === 'string' && r.heading.trim() !== '')
    .sort((a, b) => Number(a.place) - Number(b.place)).map(r => ({ opens: r.opens as string, heading: (r.heading as string).trim(), lead: r.lead === true }))
}

/** What the planner's screen was sent beside a lesson's text; anything of another form is nothing. */
export function besideFrom(v: unknown): Beside {
  const r = typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {}
  const rows = Array.isArray(r.topics) ? r.topics.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null).map((x, i) => ({ ...x, place: i })) : []
  return { topics: topicsFrom(rows), before: typeof r.before === 'string' ? r.before : '', after: typeof r.after === 'string' ? r.after : '' }
}
