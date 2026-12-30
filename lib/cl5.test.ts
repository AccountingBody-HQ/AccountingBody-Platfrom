// cl5: the four points of CL4B's reading. An object's head is found by ONE pass forward, however far its number stands from the
// word, and in a comment and a text in angle brackets too; the room of an Office file is charged by what is read as well as by
// what comes out; a links part's folder is worked out once. Each is timed on the worst file for it.
import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { officeActs, pdfActs } from './course-file-look'
import { emptyBlocks, mainLink, namedManyTimes, pdfOf, relsOf, wordFile, zipOf, zipOfRaw } from './course-file-fixtures'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R /OpenAction 8 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>', NUL = String.fromCharCode(0)
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }
const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))

describe('the head of an object, however it is parted', () => {
  it.each([['250 spaces', ' '.repeat(250)], ['a comment of 300 signs', ` %${'c'.repeat(300)}\n`], ['20,000 line ends', '\r\n'.repeat(20_000)], ['zero bytes and comments in turn', `${NUL}%a\n${NUL}%b\r`.repeat(200)]])('a number, then %s, then the word, in a stream', (_n, between) => {
    expect(inStream(`8 0${between}obj ${SCRIPT}`)).toBeNull()
  })
  it('in a comment and in a text in angle brackets too', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /A 1 % 8 0 obj << /Type /ObjStm /N 1 /First 4\n/B 2 >>`]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /A <8 0 obj ${SCRIPT.replace(/[<>]/g, '')} 00> >>`]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Id <0a1b2c> /Note (x) >>\n% made by a program, 3 objects in 2 jobs, obj 5'])) ).toBe(false)
  })
  it('a number that only touches the word, or stands far before other words, is no head', () => {
    for (const text of ['a0obj b', '7 0 objects', '7 0 x obj', 'obj 7 0', '7 0 R obj', '10% of 3 objects']) expect([text, inStream(text)]).toEqual([text, false])
    expect(inStream('10%\nobj')).toBeNull()
  })
  it('is found in one pass on the worst files for it', () => {
    expect(timed(3_000, () => inStream('1%obj '.repeat(680_000)))).toBe(false)
    expect(timed(3_000, () => inStream('1 '.repeat(2_000_000)))).toBe(false)
    expect(timed(3_000, () => inStream(('1%' + 'c'.repeat(198) + '\n').repeat(20_000) + 'x'))).toBe(false)
    expect(timed(3_000, () => inStream('1' + ' '.repeat(4_000_000) + 'obj '))).toBeNull()
    expect(timed(3_000, () => pdfActs(pdfOf([CATALOG, PAGES, `<< /Note (x) >>\n%${'1 '.repeat(1_900_000)}`])))).toBe(false)
  })
})

describe('the room of an Office file is charged by what is read', () => {
  const base = (more: { name: string; data: Uint8Array; way: 0 | 8; whole: number }[]) => zipOfRaw([{ name: '_rels/.rels', data: deflateRawSync(Buffer.from(mainLink('word/document.xml'))), way: 8, whole: 400 }, { name: 'word/document.xml', data: deflateRawSync(Buffer.from('<w:document/>')), way: 8, whole: 13 }, ...more])
  it('a part that unpacks to nothing, named many times, ends the look', () => {
    const empty = { name: 'word/a.xml', data: emptyBlocks(2_000_000), way: 8 as const, whole: 0 }
    expect(officeActs(base([empty]), 'word/document.xml')).toEqual({ is: true, acts: false })
    expect(timed(4_000, () => officeActs(namedManyTimes(base([empty]), 'word/a.xml', 30_000), 'word/document.xml'))).toEqual({ is: true, acts: null })
  })
  it('a part whose packed signs alone are more than the room is not unpacked', () => {
    expect(officeActs(base([{ name: 'word/a.xml', data: emptyBlocks(31_000_000), way: 8, whole: 0 }]), 'word/document.xml').acts).toBeNull()
  })
})

describe('the names of parts', () => {
  it('a name longer than a part has cannot be read; a long one of the usual kind can', () => {
    expect(officeActs(wordFile({ [`word/${'a/'.repeat(150)}x.xml`]: '<x/>' }), 'word/document.xml')).toEqual({ is: true, acts: null })
    expect(officeActs(wordFile({ [`word/${'a'.repeat(280)}.xml`]: '<x/>' }), 'word/document.xml').acts).toBe(false)
  })
  it('the folder of a links part is worked out once for all its links', () => {
    const deep = `word/${'a/'.repeat(120)}_rels/x.xml.rels`, links = relsOf('<Relationship Id="r" Type="x/image" Target="../media/p.png"/>'.repeat(60_000))
    expect(timed(3_000, () => officeActs(wordFile({ [deep]: links }), 'word/document.xml').acts)).toBe(false)
    // The part a link names is still worked out from its own folder.
    expect(officeActs(wordFile({ 'word/charts/_rels/chart1.xml.rels': relsOf('<Relationship Id="r" Type="x/package" Target="../things/b.xlsx"/>') }), 'word/document.xml').acts).toBe(true)
    expect(officeActs(zipOf({ '_rels/.rels': mainLink('./word/../word/document.xml'), 'word/document.xml': '<w:document/>' }), 'word/document.xml')).toEqual({ is: true, acts: false })
  })
})
