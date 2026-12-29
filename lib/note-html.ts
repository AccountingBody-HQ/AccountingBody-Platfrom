// lib/note-html.ts — small repairs of a stored text's HTML when it is shown (VW1). The stored text is never changed.
// A wide table or a long line of code scrolls inside its own box: with a mouse and a finger that works by itself, with
// a keyboard only when the box can take the focus. A table that stands in no box gets one, so that on a phone it
// scrolls there and does not push the whole page sideways. Pure.

/** The boxes that scroll: the Content Studio's own three and the older notes' one (app/globals.css). */
const BOX = /<(div|figure)((?:\s[^>]*)?\sclass="[^"]*(?:ce-table-wrap|ce-calculation|ce-journal_entry|wp-block-table)[^"]*"[^>]*)>/gi
const withFocus = (tag: string, attributes: string) => (/\stabindex=/i.test(attributes) ? `<${tag}${attributes}>` : `<${tag}${attributes} tabindex="0">`)

export function readableNoteHtml(html: string): string {
  const boxed = html
    .replace(/<pre((?:\s[^>]*)?)>/gi, (_, a: string) => withFocus('pre', a))
    .replace(BOX, (_, tag: string, a: string) => withFocus(tag, a))
  // Outermost tables that no box holds.
  let out = '', depth = 0, inBox = 0, at = 0
  const boxes: string[] = []
  for (const m of Array.from(boxed.matchAll(/<(\/?)(div|figure|table)\b([^>]*)>/gi))) {
    const end = m[1] === '/', tag = m[2].toLowerCase(), i = m.index ?? 0
    if (tag !== 'table') {
      if (end) { if (boxes.pop() === 'box') inBox -= 1 }
      else { const box = /note-table-box|ce-table-wrap|ce-calculation|ce-journal_entry|wp-block-table/.test(m[3]); boxes.push(box ? 'box' : ''); if (box) inBox += 1 }
      continue
    }
    if (!end) {
      depth += 1
      if (depth === 1 && inBox === 0) { out += boxed.slice(at, i) + '<div class="note-table-box" tabindex="0">'; at = i; boxes.push('own'); }
    } else {
      depth = Math.max(0, depth - 1)
      if (depth === 0 && boxes[boxes.length - 1] === 'own') { boxes.pop(); out += boxed.slice(at, i + m[0].length) + '</div>'; at = i + m[0].length }
    }
  }
  return boxes.includes('own') ? boxed : out + boxed.slice(at)
}
