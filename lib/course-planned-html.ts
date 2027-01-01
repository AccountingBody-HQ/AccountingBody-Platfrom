// A planned lesson's kept HTML made ready for its page (release B5). Pure: text in, text out. The HTML is the
// platform's own (rendered from checked blocks, every word escaped); nothing here lets a new tag in.

const LAST = /<h2>Sources used<\/h2>[\s\S]*$/
/** A source mark with the spaces before it, ordinary or non-breaking: " [s3]" (OW2). */
const MARKS = /[ \u00a0]*\[s[1-9][0-9]?\]/g
/** OW3: a mark that stands alone in bold or italics goes WITH them ("**[s3]**", "*[s1]*", the tags of the same): nothing is said there, so nothing is drawn, and no other asterisk or tag is touched. */
const WRAPPED = /(?:[ \u00a0]+|(?<![^\s(]))(\*\*|\*|__|_)(?:[ \u00a0]*\[s[1-9][0-9]?\])+[ \u00a0]*\1/g
/** SM2: the same glued to the word before it ("rises.**[s3]**"). Only where these asterisks OPEN a bold piece: an even number of pairs stands before them. */
const GLUED = /\*\*(?:\[s[1-9][0-9]?\])+\*\*/g
const opens = (found: string, at: number, whole: string): string => (whole.slice(0, at).split('**').length % 2 === 1 ? '' : found)
const EMPTIED = /[ \u00a0]*<(strong|em|b|i)>\s*<\/\1>/g
/**
 * A course lesson or a news item as its reader sees it (OW1, the owner's direction of 1 January 2027): our own finished text. The
 * written "Sources used" section and every source mark ("[s3]") are taken out: they are the working marks of the claims
 * check, kept in the stored draft and never shown to a reader. Text inside a tag is never touched.
 */
export function cleanLessonHtml(html: string): string {
  return html.replace(LAST, '').split(/(<[^>]*>)/).map(part => (part.startsWith('<') ? part : part.replace(MARKS, ''))).join('').replace(EMPTIED, '').trim()
}

/** The same for a lesson still held as checked blocks (the planner's reading panel): no "sources-used" section, no mark in any word. */
export function cleanLessonSections<T extends { id: string }>(sections: readonly T[]): T[] {
  const clean = (v: unknown): unknown => typeof v === 'string' ? v.replace(WRAPPED, '').replace(GLUED, opens).replace(MARKS, '') : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v
  return sections.filter(s => s.id !== 'sources-used').map(s => clean(s) as T)
}

/** "2 hours", "1 hour 30 minutes", "45 minutes": the time a course asks, rounded to half an hour from one hour on. */
export function timeWords(minutes: number): string {
  if (!(minutes > 0)) return ''
  if (minutes < 60) return `${Math.max(5, Math.ceil(minutes / 5) * 5)} minutes`
  const halves = Math.ceil(minutes / 30), hours = Math.floor(halves / 2)
  return `${hours} hour${hours === 1 ? '' : 's'}${halves % 2 ? ' 30 minutes' : ''}`
}

/** The same time as machines read it: PT45M, PT1H30M. */
export function timeCode(minutes: number): string {
  if (!(minutes > 0)) return ''
  const total = minutes < 60 ? Math.max(5, Math.ceil(minutes / 5) * 5) : Math.ceil(minutes / 30) * 30
  return `PT${Math.floor(total / 60) ? `${Math.floor(total / 60)}H` : ''}${total % 60 ? `${total % 60}M` : ''}`
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-11-30" → "30 November 2026"; anything else gives nothing. */
export function plannedDay(day: string | null): string {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(day ?? '')
  return m && MONTHS[Number(m[2]) - 1] ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : ''
}
