// cl10: from the reading of CL9. Two neighbours of its rules passed (a key with no value before `>>`; `BI` glued to a number), and
// both hid the same word from the look: /First, where the first of the objects packed together stands. That word is now counted
// in the file as it stands. And two good files that CL9 refused are read again (`model1.obj`; `trailer %` in a sentence).
import { describe, expect, it } from 'vitest'
import { pdfActs } from './course-file-look'
import { packedObjects, pdfOf } from './course-file-fixtures'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R /OpenAction 8 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>'
const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }
const packed = packedObjects(SCRIPT), body = Buffer.from(packed.stream), harmless = packedObjects('<< /A 1 >>')
const fileOf = (third: string) => new Uint8Array(Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n${CATALOG}\nendobj\n2 0 obj\n${PAGES}\nendobj\n3 0 obj\n${third}\nstream\n`, 'latin1'), body, Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')]))

describe('where the first packed object stands is counted in the file as it stands', () => {
  it('the two files of the reading of CL9', () => {
    expect(pdfActs(fileOf(`<< /N 1 /First 4 /Filter /FlateDecode /A >> obj << /Length ${body.length} >>`))).toBeNull()
    expect(pdfActs(fileOf(`<< /N 1 /First 4 /Filter /FlateDecode /A >>\nendobj\n9 0 obj\n<< /Length ${body.length} >>`))).toBeNull()
    expect(pdfActs(fileOf(`<< /Filter /FlateDecode /Length ${body.length} /X [ 0 /F /AHx /W 1 /H 1 ID (> EI ] /N 1 /First 4 %)\n] >>`))).toBeNull()
  })
  it('hidden in a text, in a comment, with a sign written as a number, and behind the last stream', () => {
    for (const hide of ['/X (/N 1 /First 4)', '/X (a) %/First 4\n', '/X (/Fir#73t 4)', '/X (/First%c\n4)', '/X (/First 4 0 Robin)', `/X (/First 4${String.fromCharCode(0xa0)}0 R)`]) expect([hide, pdfActs(fileOf(`<< /Filter /FlateDecode /Length ${body.length} ${hide} >>`))]).toEqual([hide, null])
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: 'q Q' }, '<< /Note (/First 4) >>']))).toBeNull()
    // An object with no stream that names a first object by a number: no common program writes one; the safe side (one entry of
    // lib/cl3.test.ts changes for it).
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /First 3 >>', { dict: '/Type /XObject', stream: 'picture' }]))).toBeNull()
  })
  it('a second one hidden beside the one that the look knows, and one hidden where the kind alone is named', () => {
    const quiet = Buffer.from(harmless.stream), of = (dict: string) => new Uint8Array(Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n${CATALOG}\nendobj\n3 0 obj\n${dict}\nstream\n`, 'latin1'), quiet, Buffer.from('\nendstream\nendobj\n', 'latin1')]))
    expect(pdfActs(of(`<< ${harmless.dict} /Length ${quiet.length} >>`))).toBe(false)
    expect(pdfActs(of(`<< ${harmless.dict} /X (/First 9) /Length ${quiet.length} >>`))).toBeNull()
    expect(pdfActs(of(`<< /Type /ObjStm /N 1 /Filter /FlateDecode /Length ${quiet.length} >>`))).toBe(false)
    expect(pdfActs(of(`<< /Type /ObjStm /N 1 /Filter /FlateDecode /X (/First 4) /Length ${quiet.length} >>`))).toBeNull()
  })
  it('packed objects that the look unpacks are read as before, one stream or two', () => {
    expect(pdfActs(fileOf(`<< ${packed.dict} /Length ${body.length} >>`))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, harmless, harmless]))).toBe(false)
    expect(pdfActs(pdfOf([CATALOG, PAGES, harmless, packed]))).toBe(true)
  })
  it("an outline's first entry (a reference) and a font's first sign are not counted", () => {
    for (const dict of ['<< /Type /Outlines /First 5 0 R /Last 6 0 R >>', '<< /Type /Font /FirstChar 32 /LastChar 255 >>', '<< /First\n5 0 R >>', '<< /Note (the First 4 pages) >>', '<< /Firsts 4 >>']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict, { dict: '/Type /XObject', stream: 'q Q' }]))]).toEqual([dict, false])
  })
  it('one pass on the worst files for the count', () => {
    expect(timed(4_000, () => pdfActs(pdfOf([CATALOG, PAGES, `<< ${'/First 1 2 '.repeat(300_000)} >>`])))).toBeNull()
    expect(timed(4_000, () => pdfActs(pdfOf([CATALOG, PAGES, `<< /First ${'1'.repeat(3_000_000)} 0 R >>`])))).toBe(false)
    expect(timed(4_000, () => pdfActs(pdfOf([CATALOG, PAGES, `<< ${'/First'.repeat(500_000)} 1 0 R >>`])))).toBe(false)
  })
})

describe('the word BI glued to a number', () => {
  it('ends the look', () => {
    for (const dict of ['[ 0BI ]', '<< /A 1.BI >>', '<< /A -BI >>', '<< /A 12+BI >>', '<< /A BI >>']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict]))]).toEqual([dict, null])
  })
  it('behind a letter it is another word', () => {
    for (const dict of ['<< /A aBI >>', '<< /A a0BI >>', '<< /A 0BIx >>', '<< /A /0BI >>', '<< /A (0BI) >>']) expect([dict, pdfActs(pdfOf([CATALOG, PAGES, dict]))]).toEqual([dict, false])
  })
})

describe('two good files that CL9 refused are read again', () => {
  it("a file's name that ends in .obj, in a link, a title or a page that is not packed", () => {
    for (const text of ['model1.obj', 'lesson-3-obj', 'v2+obj', '1.obj ', '1.+obj', '2-.obj', '3./obj']) expect([text, inStream(text)]).toEqual([text, false])
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /URI (https://example.org/files/model1.obj) /Title (part-2.obj) >>']))).toBe(false)
  })
  it('a sign of a number with a digit behind it still marks a second number', () => {
    for (const text of ['8+0obj', '8.0.0obj', '8-0obj', '1.5obj']) expect([text, inStream(`${text} ${SCRIPT}`)]).toEqual([text, null])
  })
  it('the word trailer with a percent sign behind it, in a sentence', () => {
    for (const text of ['cost per trailer % of the total', 'trailer %', 'trailer % << >>', 'trailer %a\n%b\rx << >>']) expect([text, inStream(text)]).toEqual([text, false])
  })
  it('a comment between the word and its dictionary is stepped over, one or many', () => {
    for (const text of ['trailer %c\n<< >>', 'trailer%\r<< >>', 'trailer %a\n %b\r\n\t<< >>', 'trailer %trailer %trailer\n<< >>', 'trailer x trailer %c\n<<']) expect([text, inStream(text)]).toEqual([text, null])
  })
  it('one pass on the worst files for the comments', () => {
    expect(timed(4_000, () => inStream('trailer %'.repeat(450_000)))).toBe(false)
    expect(timed(4_000, () => inStream('trailer %\n'.repeat(400_000)))).toBe(false)
    expect(timed(4_000, () => inStream(`trailer ${'%\n'.repeat(1_300_000)}`))).toBe(false)
  })
})
