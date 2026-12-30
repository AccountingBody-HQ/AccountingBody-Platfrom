// cl4: the look into a course's file is closed. An object written inside a text of a PDF is seen; no made file keeps the look busy
// (each new pattern is timed on the worst file for it); and a Word file saved by Word for the web, whose text is word/document2.xml,
// is let in.
import { describe, expect, it } from 'vitest'
import { officeActs, pdfActs } from './course-file-look'
import { mainLink, namedManyTimes, pdfOf, relsOf, wordField, wordFile, workbook, zipOf } from './course-file-fixtures'
import { problemOf } from './course-files'
import { FILES_WORDING as W } from './course-files-wording'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>', NUL = String.fromCharCode(0)
const timed = <T>(ms: number, work: () => T): T => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }

describe('an object written inside a text of a PDF', () => {
  it('is not stepped over with the text', () => {
    for (const head of ['8 0 obj', `8${NUL}0${NUL}obj`, '8 0%c\nobj', '8 0\nobj']) expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /Note (a\n${head}\n<< /Type /ObjStm /N 1 /First 4 >> b) >>`]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Note (one \\(8 0 obj\\) more) >>']))).toBeNull()
  })
  it('a text that only speaks of objects is a text', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Title (The 7 0 objects of a job, 3 objs, obj 5 and 7 0 % obj) /Subject (a (nested 2 jobs) text) >>']))).toBe(false)
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /Title (plain) /AA ${SCRIPT} >>`]))).toBe(true)
  })
})

describe('each pattern on the worst file for it', () => {
  it('a stream or a text of digits and comment signs without a line end is read once', () => {
    const worst = '1%'.repeat(2_000_000)
    expect(timed(3_000, () => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: worst }])))).toBe(false)
    expect(timed(3_000, () => pdfActs(pdfOf([CATALOG, PAGES, `<< /Note (${worst}) >>`])))).toBe(false)
    const near = ('1%'.repeat(100) + ' xobj ').repeat(15_000)
    expect(timed(3_000, () => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: near }])))).toBe(false)
    expect(timed(3_000, () => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: 'obj'.repeat(1_300_000) }])))).toBe(false)
  })
  it('a comment between the number and the word is still seen, up to the length a comment has', () => {
    const inStream = (text: string) => pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: text }]))
    expect([inStream(`7 0 %${'c'.repeat(150)}\nobj\n${SCRIPT}`), inStream(`7 0 %c\n%d\r\n \tobj\n${SCRIPT}`)]).toEqual([null, null])
    expect(inStream('1%'.repeat(100) + '\nobj ')).toBeNull()
    // The word may stand many times before the one that is a head.
    expect(inStream(`an obj, a job, objects\n7 0 obj\n${SCRIPT}`)).toBeNull()
  })
  it('a part named many times with a false size ends the look at the first that does not fit', () => {
    const big = wordFile({ 'word/header1.xml': ' '.repeat(31_000_000) })
    expect(timed(4_000, () => officeActs(namedManyTimes(big, 'word/header1.xml', 5_000), 'word/document.xml'))).toEqual({ is: true, acts: null })
    expect(officeActs(big, 'word/document.xml').acts).toBeNull()
    expect(problemOf(wordFile({ 'word/header1.xml': ' '.repeat(100_000) }), 'docx')).toBeNull()
  })
  it('an open field with a long run of spaces before its name is not read again at every field inside it', () => {
    const f = (kind: string) => `<w:r><w:fldChar w:fldCharType="${kind}"/></w:r>`, inner = (f('begin') + '<w:r><w:instrText>PAGE</w:instrText></w:r>' + f('end')).repeat(20_000)
    const text = `<w:document>${f('begin')}<w:r><w:instrText>${' '.repeat(3_000_000)}IF </w:instrText></w:r>${inner}${f('end')}</w:document>`
    expect(timed(4_000, () => officeActs(wordFile({ 'word/document.xml': text }), 'word/document.xml').acts)).toBe(false)
    expect(officeActs(wordFile({ 'word/document.xml': text.replace('IF ', '') }), 'word/document.xml').acts).toBeNull()
    expect(officeActs(wordFile({ 'word/document.xml': text.replace('IF ', 'DDEAUTO x y') }), 'word/document.xml').acts).toBe(true)
    // A field that ended is forgotten: an empty one inside does not make the next one look like the outer field's name.
    expect(officeActs(wordFile({ 'word/document.xml': `<w:document>${f('begin')}<w:r><w:instrText>IF </w:instrText></w:r>${f('begin')}${f('end')}${f('begin')}<w:r><w:instrText>PAGE</w:instrText></w:r>${f('end')}${f('end')}</w:document>` }), 'word/document.xml').acts).toBe(false)
  })
  it('the workbooks of charts share one room with the file that holds them', () => {
    const heavy = () => workbook({ 'xl/worksheets/_rels/sheet1.xml.rels': relsOf('<Relationship Id="r2" Type="x/drawing" Target="../drawings/drawing1.xml"/>') + ' '.repeat(4_500_000) })
    const charts = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`word/embeddings/Sheet${i}.xlsx`, heavy()]))
    expect(officeActs(wordFile(charts(3)), 'word/document.xml').acts).toBe(false)
    expect(timed(6_000, () => officeActs(wordFile(charts(8)), 'word/document.xml').acts)).toBeNull()
  })
})

describe('the main text is the part that the first links part names', () => {
  const made = (main: string, text: string, more: Record<string, string> = {}) => zipOf({ '[Content_Types].xml': '<Types/>', '_rels/.rels': mainLink(main), [main]: text, ...more })
  it('a Word file of Word for the web, with its text in word/document2.xml, is let in and looked into', () => {
    expect(officeActs(made('word/document2.xml', '<w:document/>'), 'word/document.xml')).toEqual({ is: true, acts: false })
    expect(problemOf(made('word/document2.xml', '<w:document/>'), 'docx')).toBeNull()
    expect(officeActs(made('word/document2.xml', wordField('DDEAUTO x y')), 'word/document.xml').acts).toBe(true)
    expect(officeActs(made('xl/workbook2.xml', '<workbook/>'), 'xl/workbook.xml')).toEqual({ is: true, acts: false })
  })
  it('another kind of part, a part that is not there, or the other program\'s text is not it', () => {
    expect(officeActs(made('word/documentary.xml', '<w:document/>'), 'word/document.xml').is).toBe(false)
    expect(officeActs(made('word/document2.bin', '<w:document/>', { 'word/document.xml': '<w:document/>' }), 'word/document.xml').is).toBe(false)
    expect(officeActs(made('other/document2.xml', '<w:document/>', { 'word/document.xml': '<w:document/>' }), 'word/document.xml').is).toBe(false)
    expect(officeActs(zipOf({ '_rels/.rels': mainLink('word/document2.xml'), 'word/document.xml': '<w:document/>' }), 'word/document.xml').is).toBe(false)
    expect(officeActs(made('word/document2.xml', '<w:document/>'), 'xl/workbook.xml').is).toBe(false)
    expect(officeActs(made('x/word/document.xml', '<w:document/>'), 'word/document.xml').is).toBe(false)
    expect(officeActs(zipOf({ '_rels/.rels': '<!-- x -->', 'readme.txt': 'x' }), 'word/document.xml')).toEqual({ is: false, acts: null })
    expect(problemOf(made('xl/workbook.xml', '<workbook/>'), 'docx')).toBe(W.notThatKind)
    const two = relsOf('<Relationship Id="r1" Type="x/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="x/officeDocument" Target="word/document2.xml"/>')
    expect(officeActs(zipOf({ '_rels/.rels': two, 'word/document.xml': '<w:document/>', 'word/document2.xml': '<w:document/>' }), 'word/document.xml').is).toBe(false)
  })
})
