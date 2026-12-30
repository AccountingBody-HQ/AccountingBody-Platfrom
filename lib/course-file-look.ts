// What stands INSIDE a PDF, a workbook or a Word file (CL1): read the way the program that opens it reads it. A PDF's own objects
// are looked at, never the bytes of its pictures (three letters in a packed picture refused one good PDF in six), and the objects
// that a newer PDF keeps packed are unpacked first. A workbook's and a Word file's parts are named in its list of contents, and
// the links between its parts are read as the XML they are; a Word file's fields are read too, and the workbook of a chart in it.
// Server only (it unpacks). `null`: it cannot be read through, so nobody can say.
import { inflateRawSync, inflateSync } from 'node:zlib'

const latin = (b: Uint8Array): string => Buffer.from(b).toString('latin1')
/** A name in a PDF may be written with any of its letters as a number (`/J#53`). */
const plainNames = (text: string): string => text.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
const ACTS = /\/(?:JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA)(?![A-Za-z0-9_.-])/
const MOST_UNPACKED = 30_000_000
const NUL = String.fromCharCode(0), SPACE = `${NUL}\t\n\f\r `, ENDS = `${SPACE}()<>[]{}/%`

/** true: something in it can act by itself; false: nothing does; null: a part of it cannot be read. */
export function pdfActs(bytes: Uint8Array): boolean | null {
  const all = latin(bytes), n = all.length
  // The file is read word by word, as its reader does: a text in brackets and a comment are stepped over, so that a word inside
  // one of them is never taken for the PDF's own (cl2).
  let outside = '', at = 0, i = 0, unpacked = 0, depth = 0, last = '', head = 0
  while (i < n) {
    const c = all[i]
    if (SPACE.includes(c)) { i++; continue }
    if (c === '%') { while (i < n && all[i] !== '\n' && all[i] !== '\r') i++; continue }
    if (c === '(') {
      let open = 1
      for (i++; i < n && open > 0; i++) { const d = all[i]; if (d === '\\') i++; else if (d === '(') open++; else if (d === ')') open-- }
      if (open > 0) return null
      last = '()'; continue
    }
    if ((c === '<' || c === '>') && all[i + 1] === c) { depth += c === '<' ? 1 : -1; last = c + c; i += 2; continue }
    if (c === '<') { const close = all.indexOf('>', i); if (close < 0) return null; i = close + 1; last = '<>'; continue }
    if ('>[]{})'.includes(c)) { i++; last = c; continue }
    let stop = i + 1
    while (stop < n && !ENDS.includes(all[stop])) stop++
    const word = all.slice(i, stop)
    if (word !== 'stream') { if (word === 'obj') { head = stop; depth = 0 } last = word; i = stop; continue }
    // The word stands where a stream begins: behind the object's own dictionary, with a line end after it. Anywhere else nobody
    // can say what a reader makes of what follows.
    const after = all[stop] === '\r' && all[stop + 1] === '\n' ? stop + 2 : all[stop] === '\n' || all[stop] === '\r' ? stop + 1 : -1
    if (after < 0 || last !== '>>' || depth !== 0) return null
    const names = plainNames(all.slice(head, i))
    // Its length stands before it; a picture may hold the closing word by chance, so the stated length is believed where it fits.
    const said = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(names), by = said ? after + Number(said[1]) : -1
    const end = by >= after && /^\s*endstream/.test(all.slice(by, by + 12)) ? all.indexOf('endstream', by) : all.indexOf('endstream', after)
    if (end < 0) return null
    // An object written inside another's stream: a reader finds it through the file's table, and here it would go unread.
    if (/\d\s+\d+\s+obj(?![A-Za-z0-9])/.test(all.slice(after, end))) return null
    outside += all.slice(at, i)
    // Objects packed together: the only streams that hold names. They are unpacked and read like the rest. Packed in one step
    // only: after a second step what comes out would not be the objects' text.
    if (/\/Type\s*\/ObjStm/.test(names)) {
      if ((names.match(/\/Filter(?![A-Za-z0-9_.-])/g) ?? []).length !== 1 || !/\/Filter\s*(?:\/FlateDecode(?![A-Za-z0-9_.#-])|\[\s*\/FlateDecode\s*\])/.test(names) || /\/DecodeParms/.test(names)) return null
      let body: Buffer
      try { body = inflateSync(Buffer.from(bytes.subarray(after, end)), { maxOutputLength: MOST_UNPACKED }) } catch { return null }
      unpacked += body.length
      if (unpacked > MOST_UNPACKED) return null
      outside += ' ' + body.toString('latin1') + ' '
    }
    at = i = end + 9; last = ''; depth = 0
  }
  const names = plainNames(outside + all.slice(at))
  // A locked PDF keeps its texts as numbers that only its reader can turn back.
  if (/\/Encrypt(?![A-Za-z0-9_.-])/.test(names)) return null
  return ACTS.test(names)
}

interface Part { name: string; way: number; packed: number; whole: number; at: number }
/** The parts of a workbook or a Word file, from its list of contents at the end; null when the list cannot be read. */
function partsOf(bytes: Uint8Array): Part[] | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66_000); i--) if (b.readUInt32LE(i) === 0x06054b50) { end = i; break }
  if (end < 0) return null
  const count = b.readUInt16LE(end + 10), parts: Part[] = []
  let at = b.readUInt32LE(end + 16)
  for (let n = 0; n < count; n++) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) return null
    const nameLength = b.readUInt16LE(at + 28), extra = b.readUInt16LE(at + 30), note = b.readUInt16LE(at + 32)
    parts.push({ name: b.toString('utf8', at + 46, at + 46 + nameLength), way: b.readUInt16LE(at + 10), packed: b.readUInt32LE(at + 20), whole: b.readUInt32LE(at + 24), at: b.readUInt32LE(at + 42) })
    at += 46 + nameLength + extra + note
  }
  return parts
}
/** A part as it stands unpacked; null when it cannot be unpacked or is larger than `most`. */
function wholeOf(bytes: Uint8Array, p: Part, most: number): Buffer | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (p.at + 30 > b.length || b.readUInt32LE(p.at) !== 0x04034b50 || p.whole > most) return null
  const from = p.at + 30 + b.readUInt16LE(p.at + 26) + b.readUInt16LE(p.at + 28), data = b.subarray(from, from + p.packed)
  if (p.way === 0) return data.length > most ? null : data
  if (p.way !== 8) return null
  try { return inflateRawSync(data, { maxOutputLength: most }) } catch { return null }
}
const PART_ACTS = /(?:^|\/)(?:vbaProject[^/]*\.bin|activeX\/|embeddings\/|externalLinks\/|connections\.xml$)/i
/** The numbers of a chart made in Word: a workbook inside the Word file. It is looked into like any other workbook (cl2). */
const CHART_BOOK = /^word\/embeddings\/[^/]+\.xlsx$/i

// The parts are XML and are read as XML: either quotation mark, any prefix, a sign written as a number.
const INNER = `((?:[^<>"']|"[^"]*"|'[^']*')*)`, NAMED = (name: string) => `<(?:[A-Za-z_][\\w.-]*:)?${name}(?![\\w.:-])${INNER}>`
const SIGNS: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plainXml = (text: string): string => text.replace(/&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos));/g, (all, d: string, h: string, name: string) => {
  const code = d ? Number(d) : h ? parseInt(h, 16) : -1
  return name ? SIGNS[name] : code <= 0x10ffff ? String.fromCodePoint(code) : all
})
function valuesOf(inner: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of Array.from(inner.matchAll(/([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))) out[m[1].slice(m[1].lastIndexOf(':') + 1)] = plainXml(m[2] ?? m[3] ?? '')
  return out
}
/** A part written in a way its own program does not write it (a comment, a declaration, another alphabet's coding) is not read through. */
const strange = (text: string): boolean => text.includes('<!') || text.includes(NUL)
/** A link from a part to something outside the file that the program fetches or runs by itself; a link a reader presses is none. */
function linksFetch(text: string): boolean | null {
  if (strange(text)) return null
  for (const m of Array.from(text.matchAll(new RegExp(NAMED('Relationship'), 'g')))) {
    const v = valuesOf(m[1])
    if ((v.TargetMode ?? '').trim().toLowerCase() === 'external' && !/\/hyperlink$/.test((v.Type ?? '').trim())) return true
  }
  return false
}
/** A field of a Word text that asks another program for its content (DDE, DDEAUTO). A field's name may be written in pieces; when it comes out of another field, nobody can say. */
function fieldsAct(text: string): boolean | null {
  if (strange(text)) return null
  const dde = (instruction: string): boolean => /^\s*DDE(?:AUTO)?(?![A-Za-z])/i.test(instruction), open: string[] = []
  let loose = ''
  for (const m of Array.from(text.matchAll(new RegExp(`${NAMED('fldChar')}|<(?:[A-Za-z_][\\w.-]*:)?instrText(?![\\w.:-])[^<>]*>([^<]*)|${NAMED('fldSimple')}`, 'g')))) {
    if (m[1] !== undefined) {
      const kind = valuesOf(m[1]).fldCharType
      if (kind === 'begin') { if (open.length > 0 && open[open.length - 1].trim() === '') return null; open.push('') }
      else if (kind === 'end' && dde(open.pop() ?? '')) return true
    } else if (m[2] !== undefined) { if (open.length > 0) open[open.length - 1] += plainXml(m[2]); else loose += plainXml(m[2]) }
    else if (dde(valuesOf(m[3] ?? '').instr ?? '')) return true
  }
  return open.some(dde) || dde(loose)
}

/** `kind`: null when it is no such file; then true, false or null as for a PDF. */
export function officeActs(bytes: Uint8Array, main: 'xl/workbook.xml' | 'word/document.xml'): { is: boolean; acts: boolean | null } {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 3 || bytes[3] !== 4) return { is: false, acts: null }
  const parts = partsOf(bytes)
  if (parts === null) return { is: true, acts: null }
  if (!parts.some(p => p.name === main)) return { is: false, acts: null }
  const word = main === 'word/document.xml', chart = (p: Part): boolean => word && CHART_BOOK.test(p.name)
  if (parts.some(p => PART_ACTS.test(p.name) && !chart(p))) return { is: true, acts: true }
  let unread = false, room = MOST_UNPACKED
  for (const p of parts) {
    const links = /\.rels$/i.test(p.name), story = word && /\.xml$/i.test(p.name)
    if (!links && !story && !chart(p)) continue
    const data = wholeOf(bytes, p, room)
    if (data === null) { unread = true; continue }
    room -= data.length
    let acts: boolean | null = false
    if (chart(p)) { const book = officeActs(new Uint8Array(data), 'xl/workbook.xml'); acts = book.is ? book.acts : true }
    else { const text = data.toString('utf8'); acts = links ? linksFetch(text) : text.includes(NUL) ? null : text.includes('instr') ? fieldsAct(text) : false }
    if (acts) return { is: true, acts: true }
    if (acts === null) unread = true
  }
  return { is: true, acts: unread ? null : false }
}
