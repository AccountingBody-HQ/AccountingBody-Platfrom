// Invented files for the tests of a course's files: a workbook or Word file with the parts named, and a PDF with the objects given.
import { deflateRawSync, deflateSync } from 'node:zlib'

/** A zip with these parts; `packed` parts are deflated as Office writes them. */
export function zipOf(parts: Record<string, string>, packed = true): Uint8Array {
  const files: Buffer[] = [], list: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(parts)) {
    const raw = Buffer.from(text, 'utf8'), data = packed ? deflateRawSync(raw) : raw, n = Buffer.from(name, 'utf8')
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(packed ? 8 : 0, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26)
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(packed ? 8 : 0, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42)
    files.push(head, n, data); list.push(entry, n); at += 30 + n.length + data.length
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(parts).length, 8); end.writeUInt16LE(Object.keys(parts).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...files, dir, end]))
}
const RELS = (inner: string) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`
export const workbook = (more: Record<string, string> = {}): Uint8Array => zipOf({ '[Content_Types].xml': '<Types/>', '_rels/.rels': RELS('<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'), 'xl/workbook.xml': '<workbook/>', ...more })
export const wordFile = (more: Record<string, string> = {}): Uint8Array => zipOf({ '[Content_Types].xml': '<Types/>', '_rels/.rels': RELS('<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'), 'word/document.xml': '<w:document/>', ...more })
export const relsOf = RELS

/** A PDF of these objects: a string is an object's text; `{ dict, stream }` is one with a stream (given as it stands in the file). */
export function pdfOf(objects: (string | { dict: string; stream: Uint8Array | string })[], trailer = '<< /Root 1 0 R >>'): Uint8Array {
  const out: Buffer[] = [Buffer.from('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n', 'latin1')]
  objects.forEach((o, i) => {
    if (typeof o === 'string') { out.push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')); return }
    const body = typeof o.stream === 'string' ? Buffer.from(o.stream, 'latin1') : Buffer.from(o.stream)
    out.push(Buffer.from(`${i + 1} 0 obj\n<< ${o.dict} /Length ${body.length} >>\nstream\n`, 'latin1'), body, Buffer.from('\nendstream\nendobj\n', 'latin1'))
  })
  out.push(Buffer.from(`trailer\n${trailer}\n%%EOF\n`, 'latin1'))
  return new Uint8Array(Buffer.concat(out))
}
/** Objects packed together, as a newer PDF keeps them. */
export const packedObjects = (text: string): { dict: string; stream: Uint8Array } => ({ dict: '/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode', stream: new Uint8Array(deflateSync(Buffer.from(`9 0 ${text}`, 'latin1'))) })
