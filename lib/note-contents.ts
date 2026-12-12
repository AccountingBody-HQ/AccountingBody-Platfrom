// The "On this page" list for a study note (W3-2, PAGE STANDARD §8): the
// note's second-level headings, each given a stable id so the list can link to
// it. Pure: no React, no database. A heading that already has an id keeps it.
export type NoteHeading = { id: string; text: string }

/** Long notes only: the list shows when the note has at least this many headings. */
export const CONTENTS_MIN_HEADINGS = 3

const H2 = /<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/gi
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

/** The note's HTML with an id on every h2, and the headings in order. Never throws. */
export function noteContents(html: string): { html: string; headings: NoteHeading[] } {
  try {
    const used = new Set<string>()
    const headings: NoteHeading[] = []
    const out = html.replace(H2, (whole, attrs: string | undefined, inner: string) => {
      const text = plainText(inner)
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
      return `<h2 id="${id}"${attrs ?? ''}>${inner}</h2>`
    })
    return { html: out, headings }
  } catch {
    return { html, headings: [] }
  }
}
