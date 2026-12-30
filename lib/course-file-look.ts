// What stands INSIDE a PDF, a workbook or a Word file (CL1): read the way the program that opens it reads it. A PDF's own objects
// are looked at, never the bytes of its pictures (three letters in a packed picture refused one good PDF in six), and the objects
// that a newer PDF keeps packed are unpacked first. A workbook's and a Word file's parts are named in its list of contents, and
// the links between its parts are read. Server only (it unpacks). `null`: it cannot be read through, so nobody can say.
import { inflateRawSync, inflateSync } from 'node:zlib'

const latin = (b: Uint8Array): string => Buffer.from(b).toString('latin1')
/** A name in a PDF may be written with any of its letters as a number (`/J#53`). */
const plainNames = (text: string): string => text.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
const ACTS = /\/(?:JavaScript|JS|Launch|EmbeddedFiles?|RichMedia)(?![A-Za-z0-9_.-])/
const MOST_UNPACKED = 30_000_000

/** true: something in it can act by itself; false: nothing does; null: a part of it cannot be read. */
export function pdfActs(bytes: Uint8Array): boolean | null {
  const all = latin(bytes)
  let outside = '', at = 0, unpacked = 0
  for (;;) {
    const start = all.indexOf('stream', at)
    if (start < 0) { outside += all.slice(at); break }
    // The word must stand as a PDF writes it: after the object's own dictionary, with a line end behind it.
    const after = all[start + 6] === '\r' && all[start + 7] === '\n' ? start + 8 : all[start + 6] === '\n' ? start + 7 : -1
    if (after < 0 || all.slice(Math.max(0, start - 3), start) === 'end') { outside += all.slice(at, start + 6); at = start + 6; continue }
    const head = all.slice(Math.max(at, all.lastIndexOf('obj', start)), start)
    // Its length stands before it; a picture may hold the closing word by chance, so the stated length is believed where it fits.
    const said = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(head), by = said ? after + Number(said[1]) : -1
    const end = by >= after && /^\s*endstream/.test(all.slice(by, by + 12)) ? all.indexOf('endstream', by) : all.indexOf('endstream', after)
    if (end < 0) return null
    outside += all.slice(at, start)
    // Objects packed together: the only streams that hold names. They are unpacked and read like the rest.
    if (/\/Type\s*\/ObjStm/.test(plainNames(head))) {
      if (!/\/Filter\s*(?:\[\s*)?\/FlateDecode\s*\]?/.test(plainNames(head)) || /\/DecodeParms/.test(plainNames(head))) return null
      let body: Buffer
      try { body = inflateSync(Buffer.from(bytes.subarray(after, end)), { maxOutputLength: MOST_UNPACKED }) } catch { return null }
      unpacked += body.length
      if (unpacked > MOST_UNPACKED) return null
      outside += ' ' + body.toString('latin1') + ' '
    }
    at = end + 9
  }
  const names = plainNames(outside)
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
function textOf(bytes: Uint8Array, p: Part): string | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (p.at + 30 > b.length || b.readUInt32LE(p.at) !== 0x04034b50 || p.whole > 5_000_000) return null
  const from = p.at + 30 + b.readUInt16LE(p.at + 26) + b.readUInt16LE(p.at + 28), data = b.subarray(from, from + p.packed)
  if (p.way === 0) return data.toString('utf8')
  if (p.way !== 8) return null
  try { return inflateRawSync(data, { maxOutputLength: 5_000_000 }).toString('utf8') } catch { return null }
}
const PART_ACTS = /(?:^|\/)(?:vbaProject[^/]*\.bin|activeX\/|embeddings\/|externalLinks\/)/i
/** A link from a part to something outside the file that the program fetches or runs by itself; a link a reader presses is none. */
const FETCHES = /<Relationship\b[^>]*\bType="[^"]*\/(?:attachedTemplate|oleObject|externalLink(?:Path)?|subDocument|frame|package|control)"[^>]*\bTargetMode="External"|<Relationship\b[^>]*\bTargetMode="External"[^>]*\bType="[^"]*\/(?:attachedTemplate|oleObject|externalLink(?:Path)?|subDocument|frame|package|control)"/i

/** `kind`: null when it is no such file; then true, false or null as for a PDF. */
export function officeActs(bytes: Uint8Array, main: 'xl/workbook.xml' | 'word/document.xml'): { is: boolean; acts: boolean | null } {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 3 || bytes[3] !== 4) return { is: false, acts: null }
  const parts = partsOf(bytes)
  if (parts === null) return { is: true, acts: null }
  if (!parts.some(p => p.name === main)) return { is: false, acts: null }
  if (parts.some(p => PART_ACTS.test(p.name))) return { is: true, acts: true }
  for (const p of parts.filter(x => /\.rels$/i.test(x.name))) {
    const text = textOf(bytes, p)
    if (text === null) return { is: true, acts: null }
    if (FETCHES.test(text)) return { is: true, acts: true }
  }
  return { is: true, acts: false }
}
