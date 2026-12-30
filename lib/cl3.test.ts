// cl3: the last points of the look into a course's file, from the reading of CL2. Office finds a part by the KIND of the link that
// leads to it and its main text by its first links part; a PDF parts its words with a zero byte and a comment too; and no file
// makes the look read the same signs again and again.
import { describe, expect, it } from 'vitest'
import { officeActs, pdfActs } from './course-file-look'
import { decoyWord, insideLink, mainLink, outsideLink, packedWith, pdfOf, relsOf, wordField, wordFile, wordWithChart, workbook, zipOf } from './course-file-fixtures'
import { problemOf } from './course-files'
import { FILES_WORDING as W } from './course-files-wording'

const CATALOG = '<< /Type /Catalog /Pages 2 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>', FONT = '<< /Type /Font /BaseFont /Helvetica >>'
const NUL = String.fromCharCode(0), word = (more: Record<string, string | Uint8Array>) => officeActs(wordFile(more), 'word/document.xml'), book = (more: Record<string, string | Uint8Array>) => officeActs(workbook(more), 'xl/workbook.xml')
const within = async (ms: number, work: () => unknown): Promise<unknown> => { const from = Date.now(), out = work(); expect(Date.now() - from).toBeLessThan(ms); return out }

describe('a part is found by the kind of its link, whatever its name', () => {
  it.each(['oleObject', 'externalLink', 'externalLinkPath', 'connections', 'vbaProject', 'wordVbaData', 'control', 'activeXControlBinary', 'aFChunk', 'attachedToolbars', 'subDocument', 'webextension', 'webextensiontaskpanes'])('an inside link of the kind %s acts', kind => {
    expect(word({ 'word/things/a.bin': 'x', 'word/_rels/document.xml.rels': insideLink(kind, 'things/a.bin') })).toEqual({ is: true, acts: true })
    expect(book({ 'xl/things/a.xml': '<x/>', 'xl/_rels/workbook.xml.rels': insideLink(kind, 'things/a.xml') }).acts).toBe(true)
    expect(word({ 'word/_rels/document.xml.rels': insideLink(kind.toUpperCase(), 'things/a.bin') }).acts).toBe(true)
  })
  it.each(['image', 'styles', 'chart', 'customXml', 'theme', 'hyperlink', 'notControl/x', 'controls', 'oleObjects', 'myoleObject'])('an inside link of the kind %s does not', kind => {
    expect(word({ 'word/media/a.png': 'x', 'word/_rels/document.xml.rels': insideLink(kind, 'media/a.png') })).toEqual({ is: true, acts: false })
  })
  it('a whole other text inside a Word file acts, and so does a link of Microsoft\'s own kind', () => {
    expect(word({ 'word/afchunk.mht': 'MIME-Version: 1.0', 'word/_rels/document.xml.rels': insideLink('aFChunk', 'afchunk.mht') }).acts).toBe(true)
    expect(book({ 'xl/_rels/workbook.xml.rels': relsOf('<Relationship Id="r3" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="macros.dat"/>') }).acts).toBe(true)
    expect(problemOf(wordFile({ 'word/things/a.bin': 'x', 'word/_rels/document.xml.rels': insideLink('oleObject', 'things/a.bin') }), 'docx')).toBe(W.runsCode)
  })
  it('a file packed inside is let in only as the workbook of a chart, where it is looked into', () => {
    expect(officeActs(wordWithChart(), 'word/document.xml')).toEqual({ is: true, acts: false })
    expect(word({ 'word/charts/_rels/chart1.xml.rels': insideLink('package', '/word/embeddings/Sheet1.xlsx'), 'word/embeddings/Sheet1.xlsx': workbook() }).acts).toBe(false)
    expect(word({ 'word/things/b.docm': 'x', 'word/_rels/document.xml.rels': insideLink('package', 'things/b.docm') }).acts).toBe(true)
    expect(word({ 'word/things/b.xlsx': workbook(), 'word/charts/_rels/chart1.xml.rels': insideLink('package', '../embeddings/../things/b.xlsx') }).acts).toBe(true)
    expect(word({ 'word/things/b.xlsx': workbook(), 'word/charts/_rels/chart1.xml.rels': insideLink('package', './../things/b.xlsx') }).acts).toBe(true)
    expect(book({ 'xl/charts/_rels/chart1.xml.rels': insideLink('package', '../../word/embeddings/Sheet1.xlsx') }).acts).toBe(true)
  })
  it('a second word of the same name, with a prefix, does not hide the first; the same word twice cannot be read', () => {
    const twice = (more: string) => relsOf(`<Relationship Id="r9" Type="x/image" Target="https://elsewhere.example/x.png" TargetMode="External" ${more}/>`)
    expect(word({ 'word/_rels/document.xml.rels': twice('x:TargetMode="Internal"') }).acts).toBe(true)
    expect(word({ 'word/_rels/document.xml.rels': twice('TargetMode="Internal"') }).acts).toBeNull()
    expect(word({ 'word/document.xml': wordField('DDEAUTO x y').replace('w:fldCharType="begin"', 'w:fldCharType="begin" x:fldCharType="end"') }).acts).toBeNull()
    expect(word({ 'word/document.xml': '<w:document><w:fldSimple w:instr="PAGE" x:instr="DDE x y"/></w:document>' }).acts).toBeNull()
  })
})

describe('the main text of a file is the part its first links part names', () => {
  it('a file whose links name another text, more than one, or none, is not what its name says', () => {
    expect(officeActs(decoyWord(), 'word/document.xml')).toEqual({ is: false, acts: null })
    // The same file with its true text under a name that is read: what acts is said first.
    expect(officeActs(decoyWord('word/document2.xml'), 'word/document.xml')).toEqual({ is: true, acts: true })
    expect(problemOf(decoyWord(), 'docx')).toBe(W.notThatKind)
    const two = relsOf('<Relationship Id="r1" Type="x/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="x/officeDocument" Target="word/other.xml"/>')
    expect(officeActs(zipOf({ '_rels/.rels': two, 'word/document.xml': '<w:document/>' }), 'word/document.xml').is).toBe(false)
    expect(officeActs(zipOf({ '_rels/.rels': relsOf('<Relationship Id="r1" Type="x/extended-properties" Target="docProps/app.xml"/>'), 'xl/workbook.xml': '<workbook/>' }), 'xl/workbook.xml').is).toBe(false)
    expect(officeActs(zipOf({ 'xl/workbook.xml': '<workbook/>' }), 'xl/workbook.xml')).toEqual({ is: false, acts: null })
    expect(officeActs(zipOf({ 'xl/_rels/.rels': mainLink('workbook.xml'), 'xl/workbook.xml': '<workbook/>' }), 'xl/workbook.xml').is).toBe(false)
  })
  it('the same part named another way is the same part; a first links part that cannot be read is said to be that', () => {
    for (const target of ['/xl/workbook.xml', 'xl/workbook.xml', './xl/workbook.xml', 'xl/../xl/workbook.xml']) expect(officeActs(zipOf({ '_rels/.rels': mainLink(target), 'xl/workbook.xml': '<workbook/>' }), 'xl/workbook.xml')).toEqual({ is: true, acts: false })
    expect(officeActs(zipOf({ '_rels/.rels': `<!-- x -->${mainLink('xl/workbook.xml')}`, 'xl/workbook.xml': '<workbook/>' }), 'xl/workbook.xml')).toEqual({ is: true, acts: null })
    // What acts is still said first.
    expect(officeActs(zipOf({ '_rels/.rels': mainLink('word/real.bin'), 'word/document.xml': '<w:document/>', 'word/_rels/document.xml.rels': outsideLink('image') }), 'word/document.xml')).toEqual({ is: true, acts: true })
  })
})

describe('no file makes the look read the same signs again and again', () => {
  it('a tag longer than a tag is, or not written as XML, cannot be read', () => {
    const link = (id: string) => relsOf(`<Relationship Id="${id}" Type="x/image" Target="https://elsewhere.example/x.png" TargetMode="External"/>`)
    expect(word({ 'word/_rels/document.xml.rels': link('a'.repeat(9_000)) }).acts).toBe(true)
    expect(word({ 'word/_rels/document.xml.rels': link('a'.repeat(10_001)) }).acts).toBeNull()
    for (const bad of ['<Relationship Id>', '<Relationship Id="a', '<Relationship Id=a/>', '<Relationship ="a"/>', '<Relationship Id="a" Id2', '<Relationship']) expect(word({ 'word/_rels/document.xml.rels': relsOf(bad) }).acts).toBeNull()
    expect(word({ 'word/_rels/document.xml.rels': relsOf('<Relationship Id=aXa Type="x/image" Target="https://elsewhere.example/x.png" TargetMode="External"/>') }).acts).toBeNull()
    expect(word({ 'word/_rels/document.xml.rels': relsOf('<Relationship\tId = \'a\'\n Type="x/styles" Target="styles.xml" ></Relationship><Relationships2 x/>') }).acts).toBe(false)
  })
  it('long words without an end are read once', async () => {
    const long = '<Relationship ' + 'a'.repeat(9_000), many = long.repeat(400)
    expect(await within(3_000, () => word({ 'word/_rels/document.xml.rels': many }).acts)).toBeNull()
    const quotes = '<w:fldChar "'.repeat(300_000) + 'instr'
    expect(await within(3_000, () => word({ 'word/document.xml': quotes }).acts)).toBeNull()
    const fields = ('<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>').repeat(60_000)
    expect(await within(4_000, () => word({ 'word/document.xml': `<w:document>${fields}</w:document>` }).acts)).toBe(false)
  })
  it('a links part larger than a links part is, and more charts than a file holds, cannot be read', () => {
    expect(word({ 'word/_rels/document.xml.rels': relsOf('<Relationship Id="r2" Type="x/styles" Target="styles.xml"/>' + ' '.repeat(5_000_000)) }).acts).toBeNull()
    expect(word({ 'word/_rels/document.xml.rels': relsOf('<Relationship Id="r2" Type="x/styles" Target="styles.xml"/>' + ' '.repeat(4_000_000)) }).acts).toBe(false)
    const charts = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`word/embeddings/Sheet${i}.xlsx`, workbook()]))
    expect([word(charts(16)).acts, word(charts(17)).acts]).toEqual([false, null])
  })
  it('many streams without an object between them are read once', async () => {
    const streams = '<< /Length 1 >>\nstream\nx\nendstream\n'.repeat(60_000)
    expect(await within(4_000, () => pdfActs(pdfOf([CATALOG, PAGES, streams + FONT])))).toBe(false)
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Length 1 >>\nstream\nx\nendstream\n'.repeat(80) + SCRIPT]))).toBe(true)
  })
})

describe('a PDF parts its words with a zero byte and a comment too', () => {
  const FLATE = '/N 1 /First 4 /Filter /FlateDecode'
  it.each([['a comment', '/Type%x\n/ObjStm'], ['a zero byte', `/Type${NUL}/ObjStm`], ['nothing at all', '/Type/ObjStm'], ['no kind named', ''], ['a kind named in numbers', '/Type /O#62jStm']])('packed objects are unpacked though their kind is written with %s', (_n, kind) => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith(`${kind} ${FLATE}`, SCRIPT)]))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith(`${kind} ${FLATE}`, FONT)]))).toBe(false)
  })
  it('a kind given by reference, and a step named behind a comment, are not guessed', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith(`/Type 9 0 R ${FLATE}`, SCRIPT)]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith('/Type /ObjStm /N 1 /First 4 /Filter%x\n[/FlateDecode%y\n/ASCIIHexDecode]', SCRIPT)]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith('/Type /ObjStm /N 1 /First 4 /Filter%x\n[%y\n/FlateDecode ]', SCRIPT)]))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject /Subtype /Image /FirstChar 1', stream: 'picture /JS' }]))).toBe(false)
    // A text between the word and its step is no step; packed objects that name their kind but not their first object are still unpacked.
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith('/Type /ObjStm /N 1 /First 4 /Filter (x) /FlateDecode', SCRIPT)]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedWith('/Type /ObjStm /N 1 /Filter /FlateDecode', SCRIPT)]))).toBe(true)
    // Each stream is judged by its own object's words: a picture behind an object that names a first object is still a picture.
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /First 3 0 R >>', { dict: '/Type /XObject', stream: 'picture' }]))).toBe(false)
  })
  it('an object inside a stream is seen however its head is parted', () => {
    for (const head of ['7 0 obj', `7${NUL}0${NUL}obj`, '7 0%c\nobj', '7 0\r\n\tobj']) expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: `\n${head}\n${SCRIPT}\nendobj\n` }]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: 'a job in 70 objects, 7 0 objs and 7 0 % obj' }]))).toBe(false)
  })
  it('the length of a stream is read from its own words', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Type /XObject /Length%c\n20 >>\nstream\n/JS endstream /JS xx\nendstream']))).toBe(false)
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Type /XObject /Length 9 0 R >>\nstream\npicture\nendstream', SCRIPT]))).toBe(true)
  })
})
