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
// cl8: Chrome's reader (PDFium, its table kPDFCharTypes) takes two more bytes for white space, 0x80 and 0xFF. They are spaces
// here too, in the word reader and in the search for an object's head alike: a sign that parts two words for one reader parts them.
const NUL = String.fromCharCode(0), SPACE = `${NUL}\t\n\f\r ${String.fromCharCode(0x80, 0xff)}`, ENDS = `${SPACE}()<>[]{}/%`
/** Whether the head of an object stands in these signs: a number, then `obj`, parted as a PDF parts words (spaces, a zero byte, a
 *  comment of any length). ONE pass forward and no pattern: a limit on how far back to read was itself a way past it (cl5). */
function holdsObject(text: string): boolean {
  const n = text.length
  // A sign `%` may begin a comment, or stand in signs that a reader never reads from their start: the file's table can lead it
  // straight to a head that stands behind the `%` (cl7). So BOTH readings go on, as a set of at most sixteen states and still in
  // one pass. The marks of a state: 1 `number` (the last sign that was neither a space nor a comment belonged to a number: a digit,
  // or `.`, `+`, `-`, which a reader takes into a number); 2 `parted` (a space or a comment came after it); 4 `second` (another
  // number stood before this one: a reader also takes `8 0obj`); 8 inside a comment, to the end of its line.
  let now = 1
  for (let i = 0; i < n; i++) {
    const c = text[i], digit = (c >= '0' && c <= '9') || c === '.' || c === '+' || c === '-', space = SPACE.includes(c)
    // cl8: the letter of a power of ten inside a number (`0e0`) belongs to the number for a reader that reads it so.
    const power = c === 'e' || c === 'E'
    // cl9: one reader ends a number at a `+`, a `-` or a second `.` and begins the next one there (`8+0obj`): such a sign straight
    // behind a sign of a number marks a second number, as a space between them does.
    // (cl10: only with a digit behind it. `model1.obj` in a link or a title is a file's name, and no reader takes `1.obj` for a head.)
    const behind = text[i + 1] ?? '', sign = (c === '.' || c === '+' || c === '-') && behind >= '0' && behind <= '9'
    const word = c === 'o' && text.startsWith('obj', i) && !/[A-Za-z0-9]/.test(text[i + 3] ?? '')
    let next = 0
    for (let s = 0, left = now; left !== 0; s++, left >>= 1) {
      if ((left & 1) === 0) continue
      if (s & 8) next |= 1 << (c === '\n' || c === '\r' ? s & 7 : s)
      else if (digit || (power && s === (s | 1) && (s & 2) === 0)) next |= 1 << (1 | (s & 4) | (s & 2 || (sign && s & 1) ? 4 : 0))
      else if (space) next |= 1 << (s & 1 ? s | 2 : 0)
      else if (c === '%' && s & 1) next |= (1 << (s | 2 | 8)) | 1
      else if (word && s & 6) return true
      else next |= 1
    }
    now = next
  }
  return false
}

/** cl9: a file's closing dictionary written inside a stream: one reader takes a catalogue written directly in it, with no head. */
function holdsTrailer(text: string): boolean {
  // cl10: a comment behind the word is stepped over like the spaces, and the dictionary is asked for behind it: `trailer %` in
  // a page's own text is a sentence. cl11: one pass with two readings, as in holdsObject. `armed`: the word stood, and only
  // spaces since. `comment`: a comment began behind it and runs to its line's end. The word inside that comment arms afresh:
  // a reader that the file leads straight to it never sees the comment sign before it.
  let armed = false, comment = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === 't' && text.startsWith('trailer', i)) { i += 6; armed = true; continue }
    if (comment && (c === '\n' || c === '\r')) { comment = false; armed = true; continue }
    if (!armed) continue
    if (c === '<' && text[i + 1] === '<') return true
    if (c === '%') { comment = true; armed = false } else if (!SPACE.includes(c)) armed = false
  }
  return false
}
// cl10: where the first of the objects packed together stands (`/First` with a number, not a reference; an outline's /First is a
// reference). Every way that the last readings found hides this word from the look and shows it to a reader: behind a word that
// makes the look forget the dictionary, or inside what the look takes for a text. So they are counted in the file as it stands,
// texts and comments with them, and each must belong to a stream that the look unpacked.
// (cl11: only with a number behind it: `/First%20Aid.pdf` in a link and a style named `/First line indent` are no such word.
// And a reference ends where a word ends: `R_` is another word, and the number before it is the number.)
const BAD_SIGN = /#(?![0-9a-fA-F]{2})/, BAD_NAME = /\/[^\0\t\n\f\r ()<>[\]{}/%]*#(?![0-9a-fA-F]{2})/
const FIRST = /\/First(?![A-Za-z0-9_.-])(?=(?:[\0\t\n\f\r ]*%[^\r\n]{0,200}[\r\n]){0,2}[\0\t\n\f\r ]*[0-9+.-])(?![\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?=[\0\t\n\f\r ()<>[\]{}/%]|$))/g
const firstsIn = (text: string): number => (plainNames(text).match(FIRST) ?? []).length
/** true: something in it can act by itself; false: nothing does; null: a part of it cannot be read. */
export function pdfActs(bytes: Uint8Array): boolean | null {
  const all = latin(bytes), n = all.length
  // The file is read word by word, as its reader does: a text in brackets and a comment are stepped over, so that a word inside
  // one of them is never taken for the PDF's own (cl2).
  let outside = '', at = 0, i = 0, unpacked = 0, last = '', words: string[] = [], firsts = 0, known = 0
  // cl9: what is open, `<` for a dictionary and `[` for an array, as one stack: a reader that keeps a dictionary open where the
  // look had closed it reads other words into it than the look does.
  const open: string[] = []
  // cl11: `=` is a dictionary whose last word was a key: a value is awaited. One reader takes whatever comes next for that value,
  // a `>>` too, and keeps the dictionary open where the look had closed it. `given` says that a value came.
  let unsure = false
  const given = () => { if (open[open.length - 1] === '=') open[open.length - 1] = '<' }
  while (i < n) {
    const c = all[i]
    if (SPACE.includes(c)) { i++; continue }
    // A comment and a text in angle brackets are stepped over like a text in brackets: an object's head in one of them is not (cl5).
    if (c === '%') { const from = i; while (i < n && all[i] !== '\n' && all[i] !== '\r') i++; if (holdsObject(all.slice(from, i))) return null; continue }
    if (c === '(') {
      let open = 1
      const from = i
      for (i++; i < n && open > 0; i++) { const d = all[i]; if (d === '\\') i++; else if (d === '(') open++; else if (d === ')') open-- }
      // An object written inside a text: a reader finds it through the file's table, and here the text is stepped over (cl4).
      if (open > 0 || holdsObject(all.slice(from, i))) return null
      given(); last = '()'; words.push(last); continue
    }
    if ((c === '<' || c === '>') && all[i + 1] === c) {
      // (cl11: a `>>` while a value is awaited: the file is not read through, unless what the look does read acts.)
      if (c === '<') open.push('<'); else { const was = open.pop(); if (was === '=') unsure = true; else if (was !== '<') return null; given() }
      last = c + c; words.push(last); i += 2; continue
    }
    if (c === '<') { const close = all.indexOf('>', i); if (close < 0 || holdsObject(all.slice(i, close))) return null; i = close + 1; given(); last = '<>'; words.push(last); continue }
    if (c === '[') open.push('['); else if (c === ']') { if (open.pop() !== '[') return null; given() } else if ('>{})'.includes(c)) given()
    if ('>[]{})'.includes(c)) { i++; last = c; words.push(c); continue }
    let stop = i + 1
    while (stop < n && !ENDS.includes(all[stop])) stop++
    const word = all.slice(i, stop)
    // cl9: `obj` while a dictionary or an array is open, and the word that begins a picture written in the page's own text
    // (`BI`), which has no place outside a stream: a reader goes on otherwise than the look.
    // (cl10: also glued to a number, `0BI`: one reader ends a number at the first letter.)
    if ((word === 'obj' && open.length > 0) || /^[0-9.+-]*BI$/.test(word)) return null
    // cl11: a name is a key where a key stands and a value where one is awaited; any other word is a value. And a `#` in a name
    // without two hex digits behind it: readers do not agree on what it stands for.
    if (c === '/') { if (BAD_SIGN.test(word)) return null; const top = open.length - 1; if (open[top] === '<') open[top] = '='; else given() } else given()
    if (word !== 'stream') { if (word === 'obj') words = []; else words.push(word); last = word; i = stop; continue }
    // The word stands where a stream begins: behind the object's own dictionary, with a line end after it. Anywhere else nobody
    // can say what a reader makes of what follows.
    const after = all[stop] === '\r' && all[stop + 1] === '\n' ? stop + 2 : all[stop] === '\n' || all[stop] === '\r' ? stop + 1 : -1
    if (after < 0 || last !== '>>' || open.length > 0) return null
    // The object's dictionary as its words, one space between them: a comment or a zero byte between two words parts them for a
    // reader, and so it does here (cl3).
    const names = plainNames(words.join(' '))
    // Its length stands before it; a picture may hold the closing word by chance, so the stated length is believed where it fits.
    const said = /\/Length (\d+)(?! \d+ R)/.exec(names), by = said ? after + Number(said[1]) : -1
    const end = by >= after && /^\s*endstream/.test(all.slice(by, by + 12)) ? all.indexOf('endstream', by) : all.indexOf('endstream', after)
    if (end < 0) return null
    // An object written inside another's stream: a reader finds it through the file's table, and here it would go unread.
    if (holdsObject(all.slice(after, end)) || holdsTrailer(all.slice(after, end))) return null
    outside += all.slice(at, i)
    firsts += firstsIn(all.slice(at, i))
    // (cl6: one reader takes the short words /F and /DP before /Filter and /DecodeParms, so packed objects that bear one are not read.)
    // Objects packed together: the only streams that hold names. They are unpacked and read like the rest. Packed in one step
    // only: after a second step what comes out would not be the objects' text. A reader knows them by the file's table, not by
    // their /Type: a stream that says where its first object stands (/First) is one, and a kind given by reference is not read.
    if (/\/Type \d/.test(names)) return null
    if (/\/Type \/ObjStm(?![A-Za-z0-9_.-])/.test(names) || /\/First(?![A-Za-z0-9_.-])/.test(names)) {
      if ((names.match(/\/Filter(?![A-Za-z0-9_.-])/g) ?? []).length !== 1 || !/\/Filter (?:\/FlateDecode(?![A-Za-z0-9_.#-])|\[ \/FlateDecode \])/.test(names) || /\/DecodeParms/.test(names) || /\/(?:F|DP)(?![A-Za-z0-9_.-])/.test(names)) return null
      let body: Buffer
      try { body = inflateSync(Buffer.from(bytes.subarray(after, end)), { maxOutputLength: MOST_UNPACKED }) } catch { return null }
      unpacked += body.length
      known += firstsIn(names)
      if (unpacked > MOST_UNPACKED) return null
      const text = body.toString('latin1')
      if (BAD_NAME.test(text)) return null
      outside += ' ' + text + ' '
    }
    at = i = end + 9; last = ''; words = []
  }
  if (firsts + firstsIn(all.slice(at)) > known) return null
  const names = plainNames(outside + all.slice(at))
  // A locked PDF keeps its texts as numbers that only its reader can turn back.
  if (/\/Encrypt(?![A-Za-z0-9_.-])/.test(names)) return null
  return ACTS.test(names) ? true : unsure ? null : false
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
  if (p.at + 30 > b.length || b.readUInt32LE(p.at) !== 0x04034b50 || p.whole > most || p.packed > most) return null
  const from = p.at + 30 + b.readUInt16LE(p.at + 26) + b.readUInt16LE(p.at + 28), data = b.subarray(from, from + p.packed)
  if (p.way === 0) return data.length > most ? null : data
  if (p.way !== 8) return null
  try { return inflateRawSync(data, { maxOutputLength: most }) } catch { return null }
}
const PART_ACTS = /(?:^|\/)(?:vbaProject[^/]*\.bin|activeX\/|embeddings\/|externalLinks\/|connections\.xml$)/i
/** The numbers of a chart made in Word: a workbook inside the Word file. It is looked into like any other workbook (cl2). */
const CHART_BOOK = /^word\/embeddings\/[^/]+\.xlsx$/i

// The parts are XML and are read as XML, sign by sign and once only (no pattern that reads a long tag again and again, cl3):
// either quotation mark, any prefix, a sign written as a number.
const SIGNS: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plainXml = (text: string): string => text.replace(/&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos));/g, (all, d: string, h: string, name: string) => {
  const code = d ? Number(d) : h ? parseInt(h, 16) : -1
  return name ? SIGNS[name] : code <= 0x10ffff ? String.fromCodePoint(code) : all
})
const NAME_SIGN = /[\w.:-]/, BLANK = ' \t\r\n', TAG_MOST = 10_000
interface Tag { name: string; values: Map<string, string>; after: number }
/** The tags of these names (without their prefix), in order; null when one of them is not written as XML or is longer than a tag is. */
function tagsOf(text: string, wanted: ReadonlySet<string>): Tag[] | null {
  const out: Tag[] = []
  for (let i = text.indexOf('<'); i >= 0; i = text.indexOf('<', i + 1)) {
    let k = i + 1
    while (k < text.length && NAME_SIGN.test(text[k])) k++
    const full = text.slice(i + 1, k), name = full.slice(full.lastIndexOf(':') + 1)
    if (!wanted.has(name)) continue
    const values = new Map<string, string>(), stop = Math.min(text.length, k + TAG_MOST)
    for (;;) {
      while (k < stop && BLANK.includes(text[k])) k++
      if (k >= stop) return null
      if (text[k] === '>' || (text[k] === '/' && text[k + 1] === '>')) break
      const from = k
      while (k < stop && NAME_SIGN.test(text[k])) k++
      const key = text.slice(from, k)
      while (k < stop && BLANK.includes(text[k])) k++
      if (key === '' || text[k] !== '=') return null
      k++
      while (k < stop && BLANK.includes(text[k])) k++
      const quote = text[k], close = quote === '"' || quote === "'" ? text.indexOf(quote, k + 1) : -1
      if (close < 0 || values.has(key)) return null
      values.set(key, plainXml(text.slice(k + 1, close))); k = close + 1
    }
    out.push({ name, values, after: text.indexOf('>', k) + 1 }); i = k
  }
  return out
}
/** A value by its name without a prefix; null when two values bear that name. */
function local(values: Map<string, string>, name: string): string | null {
  const found = Array.from(values).filter(([key]) => key.slice(key.lastIndexOf(':') + 1) === name)
  return found.length > 1 ? null : found[0]?.[1] ?? ''
}
/** A part written in a way its own program does not write it (a comment, a declaration, another alphabet's coding) is not read through. */
const strange = (text: string): boolean => text.includes('<!') || text.includes(NUL)
/** Kinds of link that lead to something that acts, wherever its part stands and whatever its name is: Office finds a part by the kind of its link. */
const ACTING_KIND = /\/(?:oleObject|externalLink(?:Path)?|connections|vbaProject|wordVbaData|control|activeXControlBinary|aFChunk|attachedToolbars|subDocument|webextension(?:taskpanes)?)$/i
const lastOf = (kind: string): string => kind.trim()
/** The part a link names, from the folder of the part that holds the link. */
function partNamed(folder: readonly string[], target: string): string {
  const out = target.startsWith('/') ? [] : [...folder]
  for (const step of target.split('/')) { if (step === '..') out.pop(); else if (step !== '.' && step !== '') out.push(step) }
  return out.join('/')
}
/** What the links of one links part say. `acts`: a link to something outside the file that the program fetches or runs by itself (a link a reader
 *  presses is none), or a link of a kind that acts; `main`: the parts named as the file's main text. null: it cannot be read through. */
function linksOf(text: string, rels: string, chart: (name: string) => boolean): { acts: boolean; main: string[] } | null {
  if (strange(text)) return null
  const tags = tagsOf(text, new Set(['Relationship']))
  if (tags === null) return null
  let acts = false
  // The folder of the part that holds the links: worked out once, not for every link (cl5).
  const main: string[] = [], folder = rels.replace(/(^|\/)_rels\/[^/]*$/, '$1').split('/').filter(Boolean)
  for (const { values } of tags) {
    const kind = lastOf(values.get('Type') ?? ''), outside = (values.get('TargetMode') ?? '').trim().toLowerCase() === 'external', named = partNamed(folder, (values.get('Target') ?? '').trim())
    if (outside ? !/\/hyperlink$/.test(kind) : ACTING_KIND.test(kind) || (/\/package$/i.test(kind) && !chart(named))) acts = true
    if (!outside && /\/officeDocument$/.test(kind)) main.push(named)
  }
  return { acts, main }
}
/** A field of a Word text that asks another program for its content (DDE, DDEAUTO). A field's name may be written in pieces; when it comes out of another field, nobody can say. */
function fieldsAct(text: string): boolean | null {
  if (strange(text)) return null
  const tags = tagsOf(text, new Set(['fldChar', 'instrText', 'fldSimple']))
  if (tags === null) return null
  const dde = (instruction: string): boolean => /^\s*DDE(?:AUTO)?(?![A-Za-z])/i.test(instruction), open: string[] = [], named: boolean[] = []
  let loose = ''
  for (const tag of tags) {
    if (tag.name === 'fldChar') {
      const kind = local(tag.values, 'fldCharType')
      if (kind === null) return null
      if (kind === 'begin') { if (open.length > 0 && !named[named.length - 1]) return null; open.push(''); named.push(false) }
      else if (kind === 'end') { named.pop(); if (dde(open.pop() ?? '')) return true }
    } else if (tag.name === 'instrText') {
      const next = text.indexOf('<', tag.after), words = plainXml(text.slice(tag.after, next < 0 ? text.length : next))
      if (open.length > 0) { open[open.length - 1] += words; if (!named[named.length - 1] && words.trim() !== '') named[named.length - 1] = true } else loose += words
    } else { const said = local(tag.values, 'instr'); if (said === null) return null; if (dde(said)) return true }
  }
  return open.some(dde) || dde(loose)
}

const LINKS_MOST = 5_000_000, CHARTS_MOST = 16, NAME_MOST = 300
/** `kind`: null when it is no such file; then true, false or null as for a PDF. */
export function officeActs(bytes: Uint8Array, main: 'xl/workbook.xml' | 'word/document.xml', room: { left: number } = { left: MOST_UNPACKED }): { is: boolean; acts: boolean | null } {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 3 || bytes[3] !== 4) return { is: false, acts: null }
  const parts = partsOf(bytes)
  // A name longer than any program gives a part is not read through (cl5).
  if (parts === null || parts.some(p => p.name.length > NAME_MOST)) return { is: true, acts: null }
  // A file of Office names its main text in its first links part; without that part, or with another kind of text named there, it
  // is none. Word for the web names its text word/document2.xml: the part that is named counts, not one name alone (cl4).
  const mains = main === 'word/document.xml' ? /^word\/document\d*\.xml$/ : /^xl\/workbook\d*\.xml$/
  if (!parts.some(p => mains.test(p.name)) || !parts.some(p => p.name === '_rels/.rels')) return { is: false, acts: null }
  const word = main === 'word/document.xml', chart = (name: string): boolean => word && CHART_BOOK.test(name)
  if (parts.some(p => PART_ACTS.test(p.name) && !chart(p.name))) return { is: true, acts: true }
  if (parts.filter(p => chart(p.name)).length > CHARTS_MOST) return { is: true, acts: null }
  let unread = false, named: string[] | null = null
  for (const p of parts) {
    const links = /\.rels$/i.test(p.name), story = word && /\.xml$/i.test(p.name)
    if (!links && !story && !chart(p.name)) continue
    const data = wholeOf(bytes, p, links ? Math.min(room.left, LINKS_MOST) : room.left)
    // The first part that cannot be unpacked, or does not fit the room that is left for the whole file, ends the look.
    if (data === null) return { is: true, acts: null }
    // The room is charged by what was read as well as by what came out: a part that unpacks to nothing still costs its reading (cl5).
    room.left -= Math.max(data.length, p.packed)
    let acts: boolean | null = false
    if (chart(p.name)) { const book = officeActs(new Uint8Array(data), 'xl/workbook.xml', room); acts = book.is ? book.acts : true }
    else if (links) { const said = linksOf(data.toString('utf8'), p.name, chart); acts = said ? said.acts : null; if (said && p.name === '_rels/.rels') named = said.main }
    else { const text = data.toString('utf8'); acts = text.includes(NUL) ? null : text.includes('instr') || text.includes('fldSimple') ? fieldsAct(text) : false }
    if (acts) return { is: true, acts: true }
    if (acts === null) unread = true
  }
  // The file's main text is the part its first links part names: a file whose links name another part only looks like one of ours.
  if (named !== null && !(named.length > 0 && named.every(n => n === named?.[0]) && mains.test(named[0]) && parts.some(p => p.name === named?.[0]))) return { is: false, acts: null }
  return { is: true, acts: unread ? null : false }
}
