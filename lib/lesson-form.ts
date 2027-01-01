// The one editorial form of a course lesson (ED1, the owner's direction of 1 January 2027): how a checked lesson reads on
// its page, in the planner's reading box and in a printed book. Pure: checked blocks in, blocks out. The teaching
// of a lesson is never changed: its parts are named as a textbook names them, its main part stands under headings that name their
// topic, no label repeats the heading above it, and quotation marks, apostrophes and the signs of arithmetic are the printed ones.
import { renderBlocks, escapeHtml } from '@/lib/content-engine/render'
import type { Block } from '@/lib/content-engine/types'

export interface LessonSection { id: string; title: string; blocks: Block[] }
/** A heading over a place of the main part. `opens`: the first words of the block it stands over. `lead`: those words are themselves the heading ("**Unsold stock.** What you …"), so they are not printed twice. */
export interface TopicHeading { opens: string; heading: string; lead: boolean }

export const PART_TITLES: Readonly<Record<string, string>> = {
  'where-we-are': 'Introduction', teaching: 'Key concepts', 'worked-example': 'Worked example', practice: 'Check your understanding', summary: 'Summary', 'whats-next': 'Looking ahead',
}
/** The names these parts had in lessons written before ED1, for a lesson that can only be shown from its kept page. */
const EARLIER: readonly (readonly [string, string])[] = [['Where we are', PART_TITLES['where-we-are']], ['The teaching', PART_TITLES.teaching], ['Practice', PART_TITLES.practice], ['What&#39;s next', PART_TITLES['whats-next']]]

/** Printed signs for typed ones: “ ” ‘ ’ and the true minus. Asterisks are the marks of bold and italic words and count as nothing. */
export function typeset(text: string): string {
  const before = (at: number) => { let i = at - 1; while (i >= 0 && text[i] === '*') i--; return i < 0 ? '' : text[i] }
  const opens = (at: number) => /^$|[\s([\u2018\u201c\u2013\u2014/-]/.test(before(at))
  return text
    .replace(/["']/g, (sign, at: number) => {
      if (sign === '"') return opens(at) ? '\u201c' : '\u201d'
      return opens(at) && /^\*{0,2}[A-Za-z0-9]/.test(text.slice(at + 1)) && /[^\s*]\*{0,2}'(?![A-Za-z0-9])/.test(text.slice(at + 1)) ? '\u2018' : '\u2019'
    })
    .replace(/ - /g, ' \u2212 ').replace(/([\d%)]) x (?=[\d(])/g, '$1 \u00d7 ').replace(/(^|[\s(\u00f7\u00d7=])-(?=[£$€]?\d)/g, '$1\u2212')
}
const typesetAll = (v: unknown): unknown => (typeof v === 'string' ? typeset(v) : Array.isArray(v) ? v.map(typesetAll) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'type' || k === 'style' ? x : typesetAll(x)])) : v)
const capital = (term: string): string => term.replace(/^(\*{0,2})([a-z])/, (_, stars: string, first: string) => stars + first.toUpperCase())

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
    if (own && b.type === 'heading' && b.level === 2) { begin(b.text); continue }
    const found = own ? -1 : kept.findIndex((h, i) => i >= at && openingOf(b).startsWith(h.opens))
    if (found >= 0) { begin(kept[found].heading); at = found + 1 }
    if (out.length === 0) begin(PART_TITLES.teaching)
    out[out.length - 1].blocks.push(found >= 0 && kept[found].lead ? withoutLead(b) : b)
  }
  // A heading with nothing under it is no heading: a level-3 heading or a second heading may follow at once, an empty part may not.
  return out.filter(s => s.blocks.length > 0)
}

/** A neighbour lesson is introduced before it is named (the owner, 1 January 2027): "In “Records …” you saw" reads "In the previous lesson, “Records …”, you saw"; a sentence that begins with the next lesson's name begins "The next lesson, “…”,". Lessons written since are asked for it in so many words; a text that has it already stays. */
function neighbours(id: string, blocks: readonly Block[]): Block[] {
  let done = false
  return blocks.map(b => {
    if (done || b.type !== 'paragraph') return b
    const text = id === 'where-we-are'
      ? b.text.replace(/^(In |With |)"([^"\n]{3,200})"(?= [a-z])/, (_, lead: string, name: string) => `${lead}${lead === '' ? 'The' : 'the'} previous lesson, "${name}",`)
      : b.text.replace(/(^|[.?!] )"([^"\n]{3,200})"(?= [a-z])/, '$1The next lesson, "$2",').replace(/^The next lesson, ([A-Z][^",.]{2,200}),(?= [a-z])/, 'The next lesson, "$1",')
    done = text !== b.text
    return done ? { ...b, text } : b
  })
}

/** A lesson as its reader sees it. Takes the sections after the working marks are out (cleanLessonSections). */
export function readerSections(sections: readonly LessonSection[], kept: readonly TopicHeading[] = []): LessonSection[] {
  let question = 0
  return sections.flatMap(s => {
    const parts = s.id === 'teaching' ? byTopic(s.blocks, kept) : [{ ...s, title: PART_TITLES[s.id] ?? s.title, blocks: s.id === 'where-we-are' || s.id === 'whats-next' ? neighbours(s.id, s.blocks) : s.blocks }]
    return parts.map(p => ({
      ...p, title: typeset(p.title),
      blocks: p.blocks.map(block => {
        const b = typesetAll(block) as Block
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
