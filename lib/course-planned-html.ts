// A planned lesson's kept HTML made ready for its page (release B5). Pure: text in, text out. The HTML is the
// platform's own (rendered from checked blocks, every word escaped); nothing here lets a new tag in.

export interface PlannedSource { mark: string; title: string; publisher: string; address: string; readOn: string }

const LAST = /<h2>Sources used<\/h2>[\s\S]*$/
/** The number a source has on the page: s3 → 3. */
export const sourceNumber = (mark: string): string => mark.slice(1)

/**
 * The lesson without its written "Sources used" section (the page lists the kept sources itself, with their addresses),
 * and with each mark "[s1]" as a small link to that list. A mark that names no kept source is taken out: a visitor is
 * never sent to a source that is not there. Text inside a tag is never touched.
 */
export function plannedLessonHtml(html: string, sources: readonly PlannedSource[]): string {
  const known = new Set(sources.map(s => s.mark))
  return html.replace(LAST, '').split(/(<[^>]*>)/).map(part => (part.startsWith('<') ? part : part.replace(/ ?\[(s[1-9][0-9]?)\]/g, (_, mark: string) => (known.has(mark) ? `<sup class="lesson-mark"><a href="#source-${sourceNumber(mark)}" aria-label="Source ${sourceNumber(mark)}">${sourceNumber(mark)}</a></sup>` : '')))).join('').trim()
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
