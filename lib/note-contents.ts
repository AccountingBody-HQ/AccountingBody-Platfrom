// The "On this page" list for a study note (W3-2, PAGE STANDARD §8): the
// note's section headings, each given a stable id so the list can link to it.
// Pure: no React, no database. A heading that already has an id keeps it.
//
// Which headings are the sections (W3-2b): the first level of h2, h3, h4 that
// has at least CONTENTS_MIN_HEADINGS headings; older notes mark their sections
// with h3 or h4 instead of h2. A higher heading that comes after the first
// section heading (an h3 "Key takeaways" after h4 sections) is listed too.
// When no level has enough, h2 is used, exactly as before W3-2b.
export type NoteHeading = { id: string; text: string }

/** Long notes only: the list shows when the note has at least this many headings. */
export const CONTENTS_MIN_HEADINGS = 3

const HEADING = /<h([2-4])(\s[^>]*)?>([\s\S]*?)<\/h\1>/gi
const ID_ATTR = /\sid\s*=\s*("([^"]*)"|'([^']*)')/i

function plainText(inner: string): string {
  return inner
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function slugOf(text: string): string {
  const base = text
    .toLowerCase()
    .normalize('NFKD')
    // drop the accent marks NFKD splits off (code points 0x300-0x36f)
    .split('')
    .filter(c => c.charCodeAt(0) < 0x300 || c.charCodeAt(0) > 0x36f)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return `sec-${base || 'section'}`
}

/** The section level: the first of h2, h3, h4 with enough headings that have text; else h2. */
function sectionLevel(html: string): number {
  const count = [0, 0, 0, 0, 0]
  html.replace(HEADING, (whole, tag: string, attrs: string | undefined, inner: string) => {
    if (plainText(inner)) count[Number(tag)]++
    return whole
  })
  for (const level of [2, 3, 4]) {
    if (count[level] >= CONTENTS_MIN_HEADINGS) return level
  }
  return 2
}

/** The note's HTML with an id on every section heading, and the headings in order. Never throws. */
export function noteContents(html: string): { html: string; headings: NoteHeading[] } {
  try {
    const level = sectionLevel(html)
    const used = new Set<string>()
    const headings: NoteHeading[] = []
    let started = false
    const out = html.replace(HEADING, (whole, tag: string, attrs: string | undefined, inner: string) => {
      const depth = Number(tag)
      const text = plainText(inner)
      // Only a section heading with text starts the run (an empty one, e.g. <h4>&nbsp;</h4>, does not).
      if (depth === level) {
        if (text) started = true
      } else if (depth > level || !started) return whole
      const own = attrs ? ID_ATTR.exec(attrs) : null
      if (own) {
        const id = own[2] ?? own[3] ?? ''
        if (text && id) {
          used.add(id)
          headings.push({ id, text })
        }
        return whole
      }
      if (!text) return whole
      let id = slugOf(text)
      for (let n = 2; used.has(id); n++) id = `${slugOf(text)}-${n}`
      used.add(id)
      headings.push({ id, text })
      return `<h${tag} id="${id}"${attrs ?? ''}>${inner}</h${tag}>`
    })
    return { html: out, headings }
  } catch {
    return { html, headings: [] }
  }
}
