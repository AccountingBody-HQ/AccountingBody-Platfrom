// cl9: the whole list of the reading of CL8, four ways in one job. Two numbers with no space between them; the word `obj` or a
// closing sign that does not fit while a dictionary or an array is open; a file's closing dictionary inside a stream; the word `BI`.
import { describe, expect, it } from 'vitest'
import { pdfActs } from './course-file-look'
import { packedObjects, pdfOf } from './course-file-fixtures'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R /OpenAction 8 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>'
const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }
const fileOf = (third: string, body: Buffer) => new Uint8Array(Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n${CATALOG}\nendobj\n2 0 obj\n${PAGES}\nendobj\n3 0 obj\n${third}\nstream\n`, 'latin1'), body, Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')]))

describe('two numbers with no space between them', () => {
  it.each(['8+0obj', '8.0.0obj', '8-0obj', '8+0 obj', '8 0.0+0obj', '8+0%c\nobj', '8.+0obj', '1 8+0obj'])('%j is a head in a stream', text => {
    expect(inStream(`${text} ${SCRIPT}`)).toBeNull()
  })
  it('in a text in brackets, in angle brackets and in a comment too', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Note (8+0obj) >>']))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /A <8+0obj 00> >>']))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /A 1 >> %8.0.0obj']))).toBeNull()
  })
  it('a number with one point in it, straight before the word, is taken for a head too (one entry of lib/cl6.test.ts changes for it)', () => {
    for (const text of ['v1.0obj', '8.0obj', '1.5obj ']) expect([text, inStream(text)]).toEqual([text, null])
  })
  it('one number before the word is no head, with a sign in front of it or none', () => {
    for (const text of ['8obj', '80obj', 'v10obj', '+8obj', '-80obj', '.5obj', 'x+0obj', '8+0objects', '8+x obj', '8+0 R']) expect([text, inStream(text)]).toEqual([text, false])
  })
})

describe('what is open is one stack', () => {
  const packed = packedObjects(SCRIPT), body = Buffer.from(packed.stream)
  it('packed objects in a plain dictionary are unpacked and read, as before', () => {
    expect(pdfActs(fileOf(`<< ${packed.dict} /Length ${body.length} >>`, body))).toBe(true)
    expect(pdfActs(fileOf(`<< ${packed.dict} /A [ 1 [ 2 << /B [ ] >> ] ] /Length ${body.length} >>`, body))).toBe(true)
  })
  it('the word obj while a dictionary or an array is open ends the look', () => {
    expect(pdfActs(fileOf(`<< ${packed.dict} /X obj << /Length ${body.length} >>`, body))).toBeNull()
    expect(pdfActs(fileOf(`<< ${packed.dict} /X [ obj ] /Length ${body.length} >>`, body))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /A [ 1 2 obj ] >>']))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /A 1\nendobj\n4 0 obj\n<< /B 2 >> >>']))).toBeNull()
  })
  it('a closing sign that does not fit what is open ends the look', () => {
    expect(pdfActs(fileOf(`<< ${packed.dict} /A [ >> ] /Length ${body.length} >>`, body))).toBeNull()
    for (const dict of ['<< /A [ 1 >>', '<< /A ] >>', '<< /A 1 >> >>', '<< /A 1 >> ]', '<< /A [ << ] >> >>', '[ << /A 1 ] >>', '[ << ] ]', '<< /A << ] ] >>']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict]))]).toEqual([dict, null])
  })
  it('dictionaries and arrays inside each other that close in order are read as before', () => {
    for (const dict of ['<< /A [ ] >>', '<< /A [ [ ] [ << >> ] ] /B << /C [ 1 2 ] >> >>', '[ << /A [ 1 ] >> ]', '<< /A <</B<</C[[]]>>>> >>']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict]))]).toEqual([dict, false])
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /A [ ${SCRIPT} ] >>`]))).toBe(true)
  })
})

describe("a file's closing dictionary inside a stream", () => {
  const ROOT = `<< /Root << /Type /Catalog /Pages 2 0 R /OpenAction ${SCRIPT} >> >>`
  it.each(['trailer ', 'trailer', 'trailer\n', 'trailer\r\n \t', `trailer${String.fromCharCode(0x80)}`, 'xref\n0 1\n0000000000 65535 f \ntrailer\n', 'trailer %c\n', 'trailer%\r', 'xtrailer '])('%j with the dictionary behind it ends the look', head => {
    expect(inStream(`${head}${ROOT}`)).toBeNull()
  })
  it('every place of the word is looked at, not the first alone', () => {
    expect(inStream(`a trailer, then trailer ${ROOT}`)).toBeNull()
    expect(inStream(`trailertrailer${ROOT}`)).toBeNull()
  })
  it('the word in a sentence, and the word with no dictionary behind it, are none', () => {
    for (const text of ['the trailer of a film', 'trailer', 'trailer <', 'trailer < <', 'trailers << >>', 'trailer x << >>', 'trailer (a) << >>', 'Trailer << >>', 'trailer']) expect([text, inStream(text)]).toEqual([text, false])
  })
  it('one pass on the worst files for it', () => {
    expect(timed(4_000, () => inStream('trailer '.repeat(500_000)))).toBe(false)
    expect(timed(4_000, () => inStream(`trailer${' '.repeat(4_000_000)}`))).toBe(false)
    expect(timed(4_000, () => inStream('trailertrailer   '.repeat(230_000)))).toBe(false)
  })
})

describe('the word that begins a picture inside a page, outside a stream', () => {
  it('ends the look', () => {
    for (const dict of ['<< /A BI >>', '<< /A BI /W 1 ID (x) EI >>', '[ BI ]']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict]))]).toEqual([dict, null])
  })
  it('as a name, inside a longer word, in a text and inside a stream it is nothing', () => {
    for (const dict of ['<< /BI 1 >>', '<< /A /BI >>', '<< /A BIx >>', '<< /A xBI >>', '<< /A (BI) >>']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict]))]).toEqual([dict, false])
    expect(inStream('q BI /W 1 /H 1 ID x EI Q')).toBe(false)
  })
})
