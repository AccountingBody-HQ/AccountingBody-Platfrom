// Invented files for the tests of a course's files: a workbook or Word file with the parts named, and a PDF with the objects given.
import { deflateRawSync, deflateSync } from 'node:zlib'

/** A zip with these parts; `packed` parts are deflated as Office writes them. */
export function zipOf(parts: Record<string, string | Uint8Array>, packed = true): Uint8Array {
  const files: Buffer[] = [], list: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(parts)) {
    const raw = typeof text === 'string' ? Buffer.from(text, 'utf8') : Buffer.from(text), data = packed ? deflateRawSync(raw) : raw, n = Buffer.from(name, 'utf8')
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(packed ? 8 : 0, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26)
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(packed ? 8 : 0, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(raw.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42)
    files.push(head, n, data); list.push(entry, n); at += 30 + n.length + data.length
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(parts).length, 8); end.writeUInt16LE(Object.keys(parts).length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...files, dir, end]))
}
const RELS = (inner: string) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`
export const workbook = (more: Record<string, string | Uint8Array> = {}): Uint8Array => zipOf({ '[Content_Types].xml': '<Types/>', '_rels/.rels': RELS('<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'), 'xl/workbook.xml': '<workbook/>', ...more })
export const wordFile = (more: Record<string, string | Uint8Array> = {}): Uint8Array => zipOf({ '[Content_Types].xml': '<Types/>', '_rels/.rels': RELS('<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'), 'word/document.xml': '<w:document/>', ...more })
export const relsOf = RELS
/** The first links part of a file whose main text is this part. */
export const mainLink = (main: string): string => RELS(`<Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${main}"/>`)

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

// cl2: files made on purpose, each for one gap of the look.
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
/** A Word file with a chart, as Word writes it: the chart's numbers stand as a workbook under word/embeddings/. */
export const wordWithChart = (book: Uint8Array = workbook(), name = 'Microsoft_Excel_Sheet1.xlsx'): Uint8Array => wordFile({
  'word/charts/chart1.xml': '<c:chartSpace/>', 'word/charts/_rels/chart1.xml.rels': RELS(`<Relationship Id="rId1" Type="${OFFICE}/package" Target="../embeddings/${name}"/>`), [`word/embeddings/${name}`]: book,
})
/** A links part that names something outside the file, written each way XML allows. `type`: the last word of the link's kind. */
export const outsideLink = (type: string, form: 'plain' | 'single' | 'prefix' | 'numbers' | 'angle' = 'plain'): string => {
  const kind = `${OFFICE}/${type}`, to = 'https://elsewhere.example/x.png'
  if (form === 'single') return `<?xml version='1.0'?><Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'><Relationship Id='r9' Type='${kind}' Target='${to}' TargetMode='External'/></Relationships>`
  if (form === 'prefix') return `<?xml version="1.0"?><p:Relationships xmlns:p="http://schemas.openxmlformats.org/package/2006/relationships"><p:Relationship Id="r9" Type="${kind}" Target="${to}" TargetMode="External"/></p:Relationships>`
  if (form === 'numbers') return RELS(`<Relationship Id="r9" Type="${kind}" Target="${to}" TargetMode="&#69;xtern&#x61;l"/>`)
  if (form === 'angle') return RELS(`<Relationship Id="a>b" Type="${kind}" Target="${to}" TargetMode="External"/>`)
  return RELS(`<Relationship Id="r9" Type="${kind}" Target="${to}" TargetMode="External"/>`)
}
const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const fld = (kind: string): string => `<w:r><w:fldChar w:fldCharType="${kind}"/></w:r>`, instr = (text: string): string => `<w:r><w:instrText xml:space="preserve">${text}</w:instrText></w:r>`
/** The text of a Word file with one field whose instruction is written in these pieces (one run each). */
export const wordField = (...pieces: string[]): string => `<w:document ${W_NS}><w:body><w:p>${fld('begin')}${pieces.map(instr).join('')}${fld('separate')}<w:r><w:t>result</w:t></w:r>${fld('end')}</w:p></w:body></w:document>`
/** A field whose name comes out of another field (the letters as numbers through QUOTE). */
export const wordFieldInField = (): string => `<w:document ${W_NS}><w:body><w:p>${fld('begin')}${fld('begin')}${instr('QUOTE 68 68 69')}${fld('end')}${instr(' c:\\\\x y')}${fld('end')}</w:p></w:body></w:document>`
export const wordSimpleField = (instruction: string, quote = '"'): string => `<w:document ${W_NS}><w:body><w:p><w:fldSimple w:instr=${quote}${instruction}${quote}><w:r><w:t>x</w:t></w:r></w:fldSimple></w:p></w:body></w:document>`
/** Objects packed together and then coded a second time, the two steps named in a list. */
export const packedTwice = (text: string): { dict: string; stream: string } => ({ dict: '/Type /ObjStm /N 1 /First 4 /Filter [/FlateDecode /ASCIIHexDecode]', stream: Buffer.from(deflateSync(Buffer.from(`9 0 ${text}`, 'latin1'))).toString('hex') + '>' })
/** A PDF in which the word `stream` stands inside a text, so that what follows it up to the next `endstream` would be stepped over. */
export const hiddenBehindText = (hidden: string): Uint8Array => pdfOf(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [] /Count 0 >>', `<< /Title (a >>\nstream\n) /AA ${hidden} >>`, { dict: '/Type /XObject', stream: 'picture' }])
/** A PDF with an object written inside another object's stream, where only the file's table leads a reader to it. */
export const hiddenInStream = (hidden: string): Uint8Array => pdfOf(['<< /Type /Catalog /Pages 2 0 R /OpenAction 7 0 R >>', '<< /Type /Pages /Kids [] /Count 0 >>', { dict: '/Type /XObject', stream: `\n7 0 obj\n${hidden}\nendobj\n` }])

// cl3: a part found by the kind of its link, and a main text that is not the one its name promises.
/** A links part with one link INSIDE the file, of this kind (its last word), to this part. */
export const insideLink = (kind: string, target: string): string => RELS(`<Relationship Id="r7" Type="${OFFICE}/${kind}" Target="${target}"/>`)
/** A Word file whose first links part names another part as its text; word/document.xml is only there to be looked at. */
export const decoyWord = (real = 'word/real.bin'): Uint8Array => zipOf({ '[Content_Types].xml': '<Types/>', '_rels/.rels': mainLink(real), 'word/document.xml': '<w:document/>', [real]: wordField('DDEAUTO c:\\\\x y') })
/** Packed objects whose dictionary is written with these signs between its words. */
export const packedWith = (dict: string, text: string): { dict: string; stream: Uint8Array } => ({ dict, stream: new Uint8Array(deflateSync(Buffer.from(`9 0 ${text}`, 'latin1'))) })

// cl4: a list of contents that names one part many times, each time with a false small size.
export function namedManyTimes(file: Uint8Array, name: string, times: number): Uint8Array {
  const b = Buffer.from(file), end = b.length - 22, count = b.readUInt16LE(end + 10), size = b.readUInt32LE(end + 12), at = b.readUInt32LE(end + 16), dir = b.subarray(at, at + size)
  let k = 0, entry: Buffer | null = null
  for (let n = 0; n < count; n++) { const len = 46 + dir.readUInt16LE(k + 28) + dir.readUInt16LE(k + 30) + dir.readUInt16LE(k + 32); if (dir.toString('utf8', k + 46, k + 46 + dir.readUInt16LE(k + 28)) === name) entry = Buffer.from(dir.subarray(k, k + len)); k += len }
  if (!entry) throw new Error('no such part')
  entry.writeUInt32LE(10, 24)
  const more = Buffer.concat(Array.from({ length: times }, () => entry as Buffer)), tail = Buffer.from(b.subarray(end))
  tail.writeUInt16LE(count + times, 8); tail.writeUInt16LE(count + times, 10); tail.writeUInt32LE(size + more.length, 12)
  return new Uint8Array(Buffer.concat([b.subarray(0, at), dir, more, tail]))
}

// cl5: a zip whose parts are given as they stand packed, so that a part can be made that costs its reading and unpacks to nothing.
export function zipOfRaw(parts: { name: string; data: Uint8Array; way: 0 | 8; whole: number }[]): Uint8Array {
  const files: Buffer[] = [], list: Buffer[] = []
  let at = 0
  for (const p of parts) {
    const n = Buffer.from(p.name, 'utf8'), data = Buffer.from(p.data)
    const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(p.way, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(p.whole, 22); head.writeUInt16LE(n.length, 26)
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(p.way, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(p.whole, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42)
    files.push(head, n, data); list.push(entry, n); at += 30 + n.length + data.length
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...files, dir, end]))
}
/** Packed signs that unpack to nothing: empty blocks, one after the other. */
export const emptyBlocks = (bytes: number): Uint8Array => { const b = Buffer.alloc(bytes); for (let i = 0; i + 5 <= bytes; i += 5) { b[i] = i + 10 > bytes ? 1 : 0; b[i + 3] = 0xff; b[i + 4] = 0xff } return new Uint8Array(b.subarray(0, bytes - (bytes % 5))) }
