// cl2: the look into a course's file is closed where a file made on purpose still passed, a Word file with a chart is let in,
// and the site reads a file whole from our store, under its own name, before it gives it.
import { deflateSync } from 'node:zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { officeActs, pdfActs } from './course-file-look'
import { hiddenBehindText, hiddenInStream, mainLink, outsideLink, packedObjects, packedTwice, pdfOf, relsOf, wordField, wordFieldInField, wordFile, wordSimpleField, wordWithChart, workbook, zipOf } from './course-file-fixtures'
import { problemOf } from './course-files'
import { FILES_WORDING as W } from './course-files-wording'
import { FILE_MOST_BYTES } from './course-files-view'
import { standsAt } from './podcast/store'

const w = vi.hoisted(() => ({ rows: [{ id: 'f1' }] as { id: string }[], reports: [] as string[] }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: () => { const q: Record<string, unknown> = { select: () => q, eq: () => q, limit: async () => ({ data: w.rows, error: null }) }; return q } }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (_label: string, error: Error) => { w.reports.push(error.message) } }))

const CATALOG = '<< /Type /Catalog /Pages 2 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>', SCRIPT = '<< /S /JavaScript /JS (app.alert(1)) >>', FONT = '<< /Type /Font /BaseFont /Helvetica >>'
const raw = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'latin1'))
describe('a PDF made on purpose does not pass the look', () => {
  it('objects packed in two steps cannot be read; one step named in a list can', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedTwice(SCRIPT)]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedTwice(FONT)]))).toBeNull()
    const one = (text: string) => ({ ...packedObjects(text), dict: '/Type /ObjStm /N 1 /First 4 /Filter [ /FlateDecode ]' })
    expect([pdfActs(pdfOf([CATALOG, PAGES, one(SCRIPT)])), pdfActs(pdfOf([CATALOG, PAGES, one(FONT)]))]).toEqual([true, false])
    // The step named twice, or a step whose name only begins like ours: nobody can say which a reader takes.
    expect(pdfActs(pdfOf([CATALOG, PAGES, { ...packedObjects(SCRIPT), dict: '/Type /ObjStm /N 1 /First 4 /Filter /ASCIIHexDecode /Filter /FlateDecode' }]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, { ...packedObjects(SCRIPT), dict: '/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode2' }]))).toBeNull()
  })
  it('the word stream inside a text or a comment hides nothing', () => {
    expect(pdfActs(hiddenBehindText(SCRIPT))).toBe(true)
    expect(pdfActs(hiddenBehindText('<< /O 5 0 R >>'))).toBe(false)
    // A bracket inside a text's brackets belongs to the text.
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /Title (a (b) >>\nstream\n) /AA ${SCRIPT} >>`, { dict: '/Type /XObject', stream: 'picture' }]))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, `% a note >>\n% stream\n${SCRIPT}`, { dict: '/Type /XObject', stream: 'picture' }]))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Title (one \\( bracket and a \\\\) /Subject (two (in) one) >>', { dict: '/Type /XObject', stream: 'picture' }, SCRIPT]))).toBe(true)
  })
  it('the word where no stream can begin, or a text that never ends, is said to be unreadable', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, `[ 1 2 ]\nstream\n${SCRIPT}\nendstream`]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /A << /B 1 >>\nstream\n${SCRIPT}\nendstream`]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Length 3 >>\nstream abc\nendstream']))).toBeNull()
    // A second stream straight behind the first has no dictionary of its own.
    expect(pdfActs(pdfOf([CATALOG, PAGES, `<< /Length 1 >>\nstream\nx\nendstream\nstream\n${SCRIPT}\nendstream`]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Title (never closed >>']))).toBeNull()
    expect(pdfActs(raw('%PDF-1.7\n1 0 obj\n<< /Id <0a1b'))).toBeNull()
  })
  it('a stream that begins after a lone carriage return is one, and its packed objects are read', () => {
    const body = deflateSync(Buffer.from(`9 0 ${SCRIPT}`, 'latin1'))
    const file = Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${body.length} >>\rstream\r`, 'latin1'), body, Buffer.from('\rendstream\rendobj\r', 'latin1')])
    expect(pdfActs(new Uint8Array(file))).toBe(true)
  })
  it('an object written inside another object\'s stream is not stepped over', () => {
    expect(pdfActs(hiddenInStream(SCRIPT))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject', stream: 'a job in 7 0 objects' }]))).toBe(false)
    // Each stream is judged by its own object's dictionary: a picture behind packed objects is still a picture.
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedObjects(FONT), { dict: '/Type /XObject', stream: 'picture' }]))).toBe(false)
  })
  it('a form of the XFA kind acts; a name that only begins so does not', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /AcroForm << /XFA 5 0 R >> >>']))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /X#46A [ (template) 6 0 R ] >>']))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /XFAQ 1 >>']))).toBe(false)
    expect(problemOf(pdfOf([CATALOG, PAGES, '<< /XFA 5 0 R >>']), 'pdf')).toBe(W.runsCode)
    expect(problemOf(raw('%PDF-1.7\n1 0 obj\n[ 1 ]\nstream\nx\nendstream\nendobj\n'), 'pdf')).toBe(W.unreadInside)
  })
})

describe('a Word file with a chart', () => {
  it('is let in when the workbook of the chart holds nothing that acts', () => {
    expect(officeActs(wordWithChart(), 'word/document.xml')).toEqual({ is: true, acts: false })
    expect(problemOf(wordWithChart(), 'docx')).toBeNull()
    expect(officeActs(wordWithChart(zipOf({ '_rels/.rels': mainLink('xl/workbook.xml'), 'xl/workbook.xml': '<workbook/>' }, false)), 'word/document.xml').acts).toBe(false)
  })
  it('is refused when that workbook acts, is no workbook, or cannot be read', () => {
    expect(officeActs(wordWithChart(workbook({ 'xl/vbaProject.bin': 'x' })), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(workbook({ 'xl/_rels/workbook.xml.rels': outsideLink('externalLinkPath') })), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(workbook({ 'xl/connections.xml': '<connections/>' })), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(zipOf({ 'readme.txt': 'x' })), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(wordFile()), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(new Uint8Array(Buffer.from('MZ not a workbook'))), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(workbook().slice(0, -30)), 'word/document.xml').acts).toBeNull()
    expect(problemOf(wordWithChart(workbook({ 'xl/vbaProject.bin': 'x' })), 'docx')).toBe(W.runsCode)
  })
  it('anything else under embeddings stays refused, and so does a workbook inside a workbook', () => {
    expect(officeActs(wordWithChart(workbook(), 'oleObject1.bin'), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(workbook(), 'Microsoft_Excel_Macro-Enabled_Worksheet1.xlsm'), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(workbook(), 'deeper/Sheet1.xlsx'), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordFile({ 'embeddings/Sheet1.xlsx': workbook() }), 'word/document.xml').acts).toBe(true)
    expect(officeActs(workbook({ 'xl/embeddings/Microsoft_Excel_Sheet1.xlsx': workbook() }), 'xl/workbook.xml').acts).toBe(true)
    expect(officeActs(wordWithChart(workbook({ 'xl/embeddings/Sheet2.xlsx': workbook() })), 'word/document.xml').acts).toBe(true)
    expect(officeActs(workbook({ 'word/embeddings/Microsoft_Excel_Sheet1.xlsx': workbook() }), 'xl/workbook.xml').acts).toBe(true)
  })
})

describe('the links between the parts are read as XML', () => {
  const FORMS = ['plain', 'single', 'prefix', 'numbers', 'angle'] as const
  it.each(FORMS)('a picture fetched from elsewhere acts, written the %s way; a link a reader presses does not', form => {
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': outsideLink('image', form) }), 'word/document.xml')).toEqual({ is: true, acts: true })
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': outsideLink('hyperlink', form) }), 'word/document.xml')).toEqual({ is: true, acts: false })
    expect(officeActs(workbook({ 'xl/worksheets/_rels/sheet1.xml.rels': outsideLink('hyperlink', form) }), 'xl/workbook.xml').acts).toBe(false)
  })
  it.each(['image', 'video', 'audio', 'attachedTemplate', 'oleObject', 'frame', 'anythingNew'])('any part of the kind %s fetched from elsewhere acts', type => {
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': outsideLink(type) }), 'word/document.xml').acts).toBe(true)
    expect(officeActs(workbook({ 'xl/drawings/_rels/drawing1.xml.rels': outsideLink(type) }), 'xl/workbook.xml').acts).toBe(true)
  })
  it('a part inside the file is none, whatever its kind; a kind that only ends like a pressed link is not one', () => {
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': relsOf('<Relationship Id="r2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>') }), 'word/document.xml').acts).toBe(false)
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': relsOf('<Relationship Id="r2" Type="x/image" Target="media/image1.png" TargetMode="Internal"/>') }), 'word/document.xml').acts).toBe(false)
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': outsideLink('nothyperlink') }), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': outsideLink('hyperlink').replace('TargetMode="External"', 'TargetMode=" external "') }), 'word/document.xml').acts).toBe(false)
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': outsideLink('image').replace('TargetMode="External"', 'TargetMode=" external "') }), 'word/document.xml').acts).toBe(true)
  })
  it('a links part written as its program never writes it is said to be unreadable', () => {
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': outsideLink('hyperlink').replace('<Relationships', '<!-- a note --><Relationships') }), 'word/document.xml').acts).toBeNull()
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': `<!DOCTYPE r [<!ENTITY e "External">]>${relsOf('<Relationship Id="r1" Type="x/image" Target="https://elsewhere.example/x.png" TargetMode="&e;"/>')}` }), 'word/document.xml').acts).toBeNull()
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': new Uint8Array(Buffer.from(outsideLink('image'), 'utf16le')) }), 'word/document.xml').acts).toBeNull()
    // What acts is said before what cannot be read: the sentence then names the real reason.
    expect(officeActs(wordFile({ 'word/_rels/a.xml.rels': '<!-- x -->', 'word/_rels/document.xml.rels': outsideLink('image') }), 'word/document.xml').acts).toBe(true)
  })
  it('a list of data connections in a workbook acts; a part that is only named alike does not', () => {
    expect(officeActs(workbook({ 'xl/connections.xml': '<connections/>' }), 'xl/workbook.xml').acts).toBe(true)
    expect(officeActs(workbook({ 'XL/Connections.XML': '<connections/>' }), 'xl/workbook.xml').acts).toBe(true)
    expect(officeActs(workbook({ 'xl/worksheets/myconnections.xml': '<x/>', 'xl/connections.xml.txt': 'x' }), 'xl/workbook.xml').acts).toBe(false)
    expect(problemOf(workbook({ 'xl/connections.xml': '<connections/>' }), 'xlsx')).toBe(W.runsCode)
  })
})

describe('a field of a Word text that asks another program', () => {
  const inWord = (text: string, part = 'word/document.xml') => officeActs(wordFile({ [part]: text }), 'word/document.xml').acts
  it.each([['whole', ['DDEAUTO c:\\\\windows\\\\system32\\\\cmd.exe "/k calc"']], ['in pieces', ['DD', 'E', 'AUTO "excel" x']], ['in small letters, after a space', ['  dde excel "book" r1c1']], ['with a letter as a number', ['&#68;DE&#x41;UTO x y']]])('DDE written %s acts', (_n, pieces) => { expect(inWord(wordField(...pieces))).toBe(true) })
  it('it acts in a header, in a short field of either quotation mark, and when the field is never closed', () => {
    expect(inWord(wordField('DDEAUTO x y'), 'word/header1.xml')).toBe(true)
    expect([inWord(wordSimpleField('DDE excel x')), inWord(wordSimpleField(' DDEAUTO excel x', "'"))]).toEqual([true, true])
    expect(inWord(wordField('DDEAUTO x y').replace(/<w:r><w:fldChar w:fldCharType="(?:separate|end)"\/><\/w:r>/g, ''))).toBe(true)
    expect(inWord('<w:document><w:r><w:instrText>DDE x y</w:instrText></w:r></w:document>')).toBe(true)
    expect(problemOf(wordFile({ 'word/document.xml': wordField('DDEAUTO x y') }), 'docx')).toBe(W.runsCode)
  })
  it('an ordinary field does not, also one that only holds the letters', () => {
    for (const pieces of [['PAGE'], ['HYPERLINK "https://example.com/dde/ DDE"'], ['DDESTUFF x'], ['TOC \\o "1-3"'], ['IF ', 'DDE = 1 "a" "b"']]) expect(inWord(wordField(...pieces))).toBe(false)
    expect([inWord(wordSimpleField('PAGE')), inWord(wordSimpleField('DATE \\@ "d MMMM yyyy"', "'")), inWord('<w:document><w:t>instructions: DDE is an old way</w:t></w:document>')]).toEqual([false, false, false])
    // A field inside the result of another, as a table of contents holds page numbers.
    const toc = wordField('TOC \\o').replace('<w:r><w:t>result</w:t></w:r>', '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGEREF _Toc1 \\h</w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>')
    expect(inWord(toc)).toBe(false)
  })
  it('a name that comes out of another field, or a text written as Word never writes it, is said to be unreadable', () => {
    expect(inWord(wordFieldInField())).toBeNull()
    expect(inWord(wordField('DD<!-- -->EAUTO x'))).toBeNull()
    expect(inWord(wordField('<![CDATA[DDEAUTO x]]>'))).toBeNull()
    expect(officeActs(wordFile({ 'word/header1.xml': new Uint8Array(Buffer.from(wordField('DDEAUTO x y'), 'utf16le')) }), 'word/document.xml').acts).toBeNull()
    expect(problemOf(wordFile({ 'word/document.xml': wordFieldInField() }), 'docx')).toBe(W.unreadInside)
  })
  it('a workbook\'s own parts are not read for fields', () => { expect(officeActs(workbook({ 'xl/worksheets/sheet1.xml': wordField('DDEAUTO x y') }), 'xl/workbook.xml').acts).toBe(false) })
})

describe('the site reads a file whole before it gives it', () => {
  const NAME = 'cash-workbook-0a1b2c3d.xlsx', sent: { url: string; init: RequestInit }[] = []
  const get = async () => { const { GET } = await import('@/app/free-courses/files/[name]/route'); return GET(new Request(`https://x.test/free-courses/files/${NAME}`), { params: Promise.resolve({ name: NAME }) }) }
  const answer = (make: () => Response) => vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { sent.push({ url, init }); return make() }))
  const pieces = (list: (Uint8Array | 'breaks')[], waitMs = 0): ReadableStream<Uint8Array> => new ReadableStream({ async pull(c) { const next = list.shift(); if (waitMs) await new Promise(r => setTimeout(r, waitMs)); if (next === undefined) c.close(); else if (next === 'breaks') c.error(new Error('the line broke')); else c.enqueue(next) } })
  beforeEach(() => { sent.length = 0; w.reports.length = 0; w.rows = [{ id: 'f1' }] })
  it('a file that comes in slow pieces is given whole, with its length, though the store names none', async () => {
    answer(() => new Response(pieces([raw('BY'), raw('T'), raw('ES')], 15)))
    const res = await get()
    expect([res.status, res.headers.get('content-length'), await res.text(), w.reports]).toEqual([200, '5', 'BYTES', []])
  })
  it('a file that breaks off on the way is never given as a part', async () => {
    answer(() => new Response(pieces([raw('BY'), 'breaks']), { headers: { 'content-length': '5' } }))
    const res = await get()
    expect([res.status, res.headers.get('retry-after'), res.headers.get('cache-control'), await res.text(), w.reports]).toEqual([503, '120', 'no-store', 'The file could not be read just now. Please try again later.', ['the line broke']])
  })
  it('more than a file may hold is not read to its end, and an empty answer is not a file', async () => {
    let asked = 0
    const endless = () => new Response(new ReadableStream<Uint8Array>({ pull(c) { asked++; c.enqueue(new Uint8Array(1_000_000)) } }))
    answer(endless)
    expect([(await get()).status, asked <= 7, w.reports]).toEqual([503, true, ['the store gave more than a file may hold']])
    answer(() => new Response(pieces([new Uint8Array(FILE_MOST_BYTES)])))
    const full = await get(); expect([full.status, (await full.arrayBuffer()).byteLength]).toEqual([200, FILE_MOST_BYTES])
    answer(() => new Response(pieces([new Uint8Array(FILE_MOST_BYTES), raw('x')])))
    expect((await get()).status).toBe(503)
    w.reports.length = 0
    answer(() => new Response(pieces([raw('x')]), { headers: { 'content-length': String(FILE_MOST_BYTES + 1) } }))
    expect([(await get()).status, w.reports]).toEqual([503, ['the store gave more than a file may hold']])
    w.reports.length = 0
    answer(() => new Response(''))
    expect([(await get()).status, w.reports]).toEqual([503, ['the store gave an empty file']])
    w.reports.length = 0
    answer(() => new Response(null, { status: 200 }))
    expect([(await get()).status, w.reports]).toEqual([503, ['the store gave an empty file']])
  })
  it('the site names itself to the store as the check does, and its clock stands on the request', async () => {
    answer(() => new Response('BYTES', { headers: { 'content-length': '5', 'content-type': 'text/csv' } }))
    await get(); await standsAt(`course/${NAME}`, 5, 'text/csv')
    const [gave, checked] = sent.map(s => s.init.headers as Record<string, string>)
    expect(sent.map(s => s.url)).toEqual([`https://media.accountingbody.com/course/${NAME}`, `https://media.accountingbody.com/course/${NAME}`])
    expect(gave).toEqual(checked); expect(gave['User-Agent']).toMatch(/^AccountingBody-/); expect(gave['Accept-Encoding']).toBe('identity')
    expect([sent[0].init.signal instanceof AbortSignal, sent[0].init.redirect, sent[0].init.cache, sent[0].init.method]).toEqual([true, 'manual', 'no-store', undefined])
  })
  it('the clock ends a store that never finishes: twenty seconds, then the visitor is told', async () => {
    const clock = new AbortController(), timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(clock.signal)
    try {
      vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_ok, no) => { init.signal?.addEventListener('abort', () => no(new Error('the clock ended'))) })))
      const waiting = get()
      let done = false; void waiting.then(() => { done = true }); await new Promise(r => setTimeout(r, 20)); expect(done).toBe(false)
      clock.abort()
      expect([(await waiting).status, w.reports, timeout.mock.calls]).toEqual([503, ['the clock ended'], [[20_000]]])
    } finally { timeout.mockRestore() }
  })
})
