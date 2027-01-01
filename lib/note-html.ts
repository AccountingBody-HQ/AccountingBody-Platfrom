// lib/note-html.ts — small repairs of a stored text's HTML when it is shown (VW1). The stored text is never changed.
// A wide table or a long line of code scrolls inside its own box: with a mouse and a finger that works by itself, with
// a keyboard only when the box can take the focus. A table that stands in no box gets one, so that on a phone it
// scrolls there and does not push the whole page sideways. A text has no main heading of its own (CW7). Amounts in a table of the content engine are lined up on the
// right (CW1). Pure.

/** The boxes that scroll: our own, the Content Studio's three and the older notes' one (app/globals.css). */
const BOX = /(?:note-table-box|ce-table-wrap|ce-calculation|ce-journal_entry|wp-block-table)/
/** A comment (skipped whole), or a tag that matters here; a `>` inside a quoted attribute does not end the tag. */
const TAG = /<!--[\s\S]*?-->|<(\/?)(div|figure|table|pre)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi
const classOf = (attributes: string): string => attributes.match(/\sclass=(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean) ?? ''
const FOCUS = ' tabindex="0"', NAMED = ' role="group" aria-label="Table"'

/** A cell that is nothing but an amount (a sign or a currency before it, a percent sign or brackets round it), or an empty one. */
const AMOUNT = /^[(+\-−–]?\s?[£$€]?\s?[+\-−–]?\d[\d,.]*\s?%?\)?$/, EMPTY = /^[-–—]?$/
/** CW2: a column of years is no column of amounts: it stays on the left. */
const YEAR = /^(?:19|20)\d\d$/
/** The columns of a table that hold amounts and nothing else. The first column names the lines and is never one. */
export function amountColumns(columns: number, rows: readonly (readonly string[])[]): boolean[] {
  return Array.from({ length: columns }, (_, i) => {
    const cells = rows.map(r => (r[i] ?? '').replace(/\*/g, '').trim())
    return i > 0 && cells.some(c => AMOUNT.test(c) && !YEAR.test(c)) && cells.every(c => AMOUNT.test(c) || EMPTY.test(c))
  })
}
/** A table exactly as lib/content-engine/render.ts writes it: its plain cells show which columns hold amounts. */
const OURS = /<table class="ce-table">[\s\S]*?<\/table>/g, CELL = /<t([hd])((?: scope="col")?)>([\s\S]*?)<\/t\1>/g
function amountsRight(html: string): string {
  return html.replace(OURS, table => {
    const rows = table.split('<tr>').slice(1).map(r => Array.from(r.matchAll(CELL), m => m[3].replace(/<[^>]*>/g, ''))), right = amountColumns(rows[0]?.length ?? 0, rows.slice(1))
    if (!right.includes(true)) return table
    return table.split('<tr>').map(r => { let i = 0; return r.replace(CELL, (cell, t: string, scope: string, text: string) => (right[i++] ? `<t${t}${scope} class="ce-num">${text}</t${t}>` : cell)) }).join('<tr>')
  })
}

/** CW7: the page's own title is its one main heading. Some older texts hold a second one of their own (seen on the live site, lk9): it is shown as a heading of the next level, with its attributes, so a link to it still works. */
const oneTitle = (html: string): string => html.replace(/<(\/?)h1(?=[\s>])/gi, '<$1h2')

export function readableNoteHtml(stored: string): string {
  const html = oneTitle(amountsRight(stored))
  let out = '', at = 0, depth = 0, own = false
  const boxes: boolean[] = [] // the open div and figure tags outside our own box: true for one that scrolls
  for (const m of Array.from(html.matchAll(TAG))) {
    if (!m[2]) continue
    const end = m[1] === '/', tag = m[2].toLowerCase(), i = m.index ?? 0, after = i + m[0].length
    const focus = /\stabindex=/i.test(m[3]) ? '' : FOCUS
    if (tag === 'pre') {
      if (!end) { out += html.slice(at, after - 1) + focus + '>'; at = after }
    } else if (tag === 'table') {
      if (!end) {
        depth += 1
        if (depth === 1 && !boxes.includes(true)) { out += html.slice(at, i) + `<div class="note-table-box"${FOCUS}${NAMED}>`; at = i; own = true }
      } else if (depth > 0) {
        depth -= 1
        if (depth === 0 && own) { out += html.slice(at, after) + '</div>'; at = after; own = false }
      }
    } else if (!own) {
      // Inside a table of our own box a div or figure tag cannot close the box (a browser keeps it in its cell), so none is counted there.
      if (end) boxes.pop()
      else {
        const box = BOX.test(classOf(m[3])); boxes.push(box)
        if (box && focus) { out += html.slice(at, after - 1) + focus + (/\s(?:role|aria-label)=/i.test(m[3]) ? '' : NAMED) + '>'; at = after }
      }
    }
  }
  // A table that never closes: the text is given back as it was, with no box left open.
  return own ? html : out + html.slice(at)
}
