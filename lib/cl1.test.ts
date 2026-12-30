// CL1: what closes parts 1 and 2. A file of a course is read from the inside and given by the site itself; a scenario's options
// keep their order.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { officeActs, pdfActs } from './course-file-look'
import { mainLink, packedObjects, pdfOf, relsOf, wordFile, workbook, zipOf } from './course-file-fixtures'
import { filesFrom } from './course-files-rows'
import { FILE_NAME, fileAddress } from './course-files-view'
import { orderedAnew } from './test-order'

const w = vi.hoisted(() => ({ rows: [] as { id: string }[], fails: false as boolean | 'throws', store: null as null | { status: number; body?: string; length?: string } | 'lost', asked: [] as string[], reports: [] as string[] }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: () => { const q: Record<string, unknown> = { select: () => q, eq: (_c: string, v: string) => { w.asked.push(v); return q }, limit: async () => { if (w.fails === 'throws') throw new Error('x'); return w.fails ? { data: null, error: { code: 'X' } } : { data: w.rows, error: null } } }; return q } }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { w.reports.push(label) } }))

const CATALOG = '<< /Type /Catalog /Pages 2 0 R >>', PAGES = '<< /Type /Pages /Kids [] /Count 0 >>'
describe('what a PDF holds', () => {
  it('a plain PDF holds nothing that acts, whatever stands in its pictures', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES]))).toBe(false)
    // The bytes of a picture are no part of the PDF's own text: three letters there refuse nothing.
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /XObject /Subtype /Image', stream: 'xx/JS (app.alert(1)) /JavaScript /Launch yy endstream zz /JS ' }]))).toBe(false)
    expect(pdfActs(pdfOf([CATALOG, PAGES, '<< /Title (A stream of cash) /JSON (no) /Launcher 1 /JS2 2 >>']))).toBe(false)
  })
  it.each([
    ['a script', '<< /S /JavaScript /JS (app.alert(1)) >>'], ['a script named in numbers', '<< /S /J#61vaScript /#4AS (x) >>'], ['a program started', '<< /S /Launch /F (cmd.exe) >>'],
    ['a file inside it', '<< /Names << /EmbeddedFiles 5 0 R >> >>'], ['a name closed by a sign', '<< /JS<6170> >>'],
  ])('%s is seen', (_n, object) => { expect(pdfActs(pdfOf([CATALOG, PAGES, object]))).toBe(true) })
  it('objects packed together are unpacked and read', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedObjects('<< /S /JavaScript /JS (x) >>')]))).toBe(true)
    expect(pdfActs(pdfOf([CATALOG, PAGES, packedObjects('<< /Type /Font /BaseFont /Helvetica >>')]))).toBe(false)
  })
  it('what cannot be read through is said to be that, never passed', () => {
    expect(pdfActs(pdfOf([CATALOG, PAGES], '<< /Root 1 0 R /Encrypt 7 0 R >>'))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode', stream: 'not packed at all' }]))).toBeNull()
    expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: '/Type /ObjStm /N 1 /First 4 /Filter /LZWDecode', stream: 'x' }]))).toBeNull()
    // Packed with a second step that is not undone here: what comes out would not be the objects' text.
    const again = packedObjects('<< /Type /Font >>'); expect(pdfActs(pdfOf([CATALOG, PAGES, { dict: `${again.dict} /DecodeParms << /Predictor 12 /Columns 4 >>`, stream: again.stream }]))).toBeNull()
    expect(pdfActs(new Uint8Array(Buffer.from('%PDF-1.7\n1 0 obj\n<< /Length 9 >>\nstream\nno end', 'latin1')))).toBeNull()
  })
})

describe('what a workbook or a Word file holds', () => {
  const ext = (type: string, mode = ' TargetMode="External"') => relsOf(`<Relationship Id="r9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="https://elsewhere.example/x.dotm"${mode}/>`)
  it('a plain one is what it says and holds nothing that acts; a link a reader presses is none', () => {
    expect([officeActs(workbook(), 'xl/workbook.xml'), officeActs(wordFile(), 'word/document.xml')]).toEqual([{ is: true, acts: false }, { is: true, acts: false }])
    expect(officeActs(wordFile({ 'word/_rels/document.xml.rels': ext('hyperlink') }), 'word/document.xml')).toEqual({ is: true, acts: false })
    expect(officeActs(wordFile({ 'word/_rels/settings.xml.rels': ext('attachedTemplate', '') }), 'word/document.xml').acts).toBe(false)
    expect(officeActs(zipOf({ '_rels/.rels': mainLink('xl/workbook.xml'), 'xl/workbook.xml': '<workbook/>' }, false), 'xl/workbook.xml')).toEqual({ is: true, acts: false })
  })
  it('the other kind, or no such file, is not it', () => {
    expect([officeActs(workbook(), 'word/document.xml').is, officeActs(new Uint8Array(Buffer.from('MZ xl/workbook.xml')), 'xl/workbook.xml').is, officeActs(new Uint8Array(2), 'xl/workbook.xml').is]).toEqual([false, false, false])
    // The name of the main part written somewhere in the file does not make it one.
    expect(officeActs(zipOf({ 'readme.txt': 'xl/workbook.xml' }), 'xl/workbook.xml').is).toBe(false)
  })
  it.each(['xl/vbaProject.bin', 'xl/activeX/activeX1.xml', 'xl/embeddings/oleObject1.bin', 'xl/externalLinks/externalLink1.xml'])('a part %s acts', part => { expect(officeActs(workbook({ [part]: 'x' }), 'xl/workbook.xml').acts).toBe(true) })
  it.each(['attachedTemplate', 'oleObject', 'subDocument', 'frame', 'externalLinkPath'])('a %s fetched from elsewhere acts, though its part is packed', type => {
    expect(officeActs(wordFile({ 'word/_rels/settings.xml.rels': ext(type) }), 'word/document.xml').acts).toBe(true)
    expect(officeActs(wordFile({ 'word/_rels/settings.xml.rels': ext(type).replace(/(Type="[^"]*") (Target="[^"]*") (TargetMode="External")/, '$3 $2 $1') }), 'word/document.xml').acts).toBe(true)
  })
  it('a link between parts that is not packed is read as well, and a file that only ends like one is none', () => {
    const open = { '[Content_Types].xml': '<Types/>', '_rels/.rels': mainLink('word/document.xml'), 'word/document.xml': '<w:document/>', 'word/_rels/settings.xml.rels': ext('attachedTemplate') }
    expect(officeActs(zipOf(open, false), 'word/document.xml')).toEqual({ is: true, acts: true })
    const odd = workbook(); odd[0] = 0x58; expect(officeActs(odd, 'xl/workbook.xml')).toEqual({ is: false, acts: null })
  })
  it('a list of contents that cannot be read is said to be that', () => {
    const cut = workbook().slice(0, -30); expect(officeActs(cut, 'xl/workbook.xml')).toEqual({ is: true, acts: null })
    const broken = wordFile({ 'word/_rels/settings.xml.rels': 'x'.repeat(200) }); const at = Buffer.from(broken).indexOf('word/_rels/settings.xml.rels') + 28; broken.fill(0xff, at, at + 6)
    expect(officeActs(broken, 'word/document.xml').acts).toBeNull()
  })
})

describe('the address of a file is the site\'s own', () => {
  it('a page names it under /free-courses/files/, never by our store', () => {
    const row = { id: 'f1', title: 'Cash workbook', about: 'A workbook to fill in.', file_key: 'course/cash-workbook-0a1b2c3d.xlsx', public_address: 'https://media.accountingbody.com/course/cash-workbook-0a1b2c3d.xlsx', bytes: 9, lesson_key: null }
    expect(filesFrom([row])[0]).toMatchObject({ address: '/free-courses/files/cash-workbook-0a1b2c3d.xlsx', kind: 'xlsx' }); expect(JSON.stringify(filesFrom([row]))).not.toContain('accountingbody.com')
    expect(['course/a.exe', 'podcast/a-0a1b2c3d.pdf', 'course/../a-0a1b2c3d.pdf', 'course/A-0a1b2c3d.pdf', 'course/a-0a1b2c3.pdf', 'a-0a1b2c3d.pdf'].map(fileAddress)).toEqual([null, null, null, null, null, null])
    expect(fileAddress('abcdefga-0a1b2c3d.pdf')).toBeNull(); expect(filesFrom([{ ...row, file_key: 'course/Cash-0a1b2c3d.xlsx' }])).toEqual([])
    expect(filesFrom([{ ...row, file_key: 'course/x.exe' }])).toEqual([]); expect(FILE_NAME.test('cash-flow-table-52396fec.csv')).toBe(true)
  })
  describe('the site gives it', () => {
    const NAME = 'cash-workbook-0a1b2c3d.xlsx'
    const get = async (name = NAME) => { const { GET } = await import('@/app/free-courses/files/[name]/route'); return GET(new Request(`https://x.test/free-courses/files/${name}`), { params: Promise.resolve({ name }) }) }
    beforeEach(() => {
      Object.assign(w, { rows: [{ id: 'f1' }], fails: false, store: { status: 200, body: 'BYTES', length: '5' }, asked: [], reports: [] })
      vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { w.asked.push(`${url} ${init.redirect}`); if (w.store === 'lost' || w.store === null) throw new Error('lost'); return new Response(w.store.body ?? null, { status: w.store.status, headers: w.store.length ? { 'content-length': w.store.length } : {} }) }))
    })
    it('a file that a course names, as a download of its kind', async () => {
      const res = await get()
      expect([res.status, await res.text(), res.headers.get('content-type'), res.headers.get('content-disposition'), res.headers.get('x-content-type-options'), res.headers.get('content-length'), res.headers.get('x-robots-tag')]).toEqual([200, 'BYTES', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `attachment; filename="${NAME}"`, 'nosniff', '5', 'noindex'])
      expect(w.asked).toEqual([`course/${NAME}`, `https://media.accountingbody.com/course/${NAME} manual`])
    })
    it('nothing else: a strange name asks nobody, and a file no course names is not fetched', async () => {
      for (const name of ['x.exe', '..%2Fa-0a1b2c3d.pdf', 'feed.xml', 'A-0a1b2c3d.pdf']) expect((await get(name)).status).toBe(404)
      expect(w.asked).toEqual([]); w.rows = []; expect((await get()).status).toBe(404); expect(fetch).not.toHaveBeenCalled()
    })
    it('what could not be read is said as that, to be tried again', async () => {
      for (const fails of [true, 'throws'] as const) { w.fails = fails; const res = await get(); expect([res.status, res.headers.get('retry-after'), res.headers.get('cache-control')]).toEqual([503, '120', 'no-store']) }
      expect(fetch).not.toHaveBeenCalled(); w.fails = false
      w.store = 'lost'; expect((await get()).status).toBe(503); w.store = { status: 500 }; expect((await get()).status).toBe(503); w.store = { status: 500, body: 'an error page' }; expect((await get()).status).toBe(503); w.store = { status: 302 }; expect((await get()).status).toBe(503)
      expect(w.reports).toHaveLength(6); expect(new Set(w.reports)).toEqual(new Set(['course file record not read', 'course file not fetched']))
      w.store = { status: 404 }; expect((await get()).status).toBe(404); expect(w.reports).toHaveLength(6)
    })
  })
})

it('the options of a scenario keep their order; the questions and the other options do not', () => {
  const qs = Array.from({ length: 8 }, (_, i) => ({ id: i, type: i % 2 ? 'scenario' : 'multiple-choice', options: ['a', 'b', 'c', 'd'], correctIndex: 1 }))
  let seed = 7; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const out = orderedAnew(qs, random)
  expect(out.map(q => q.id)).not.toEqual(qs.map(q => q.id)); expect(out.filter(q => q.type === 'scenario').every(q => q.options.join('') === 'abcd' && q.correctIndex === 1)).toBe(true)
  const others = out.filter(q => q.type !== 'scenario'); expect(others.some(q => q.options.join('') !== 'abcd')).toBe(true); expect(others.every(q => q.options[q.correctIndex] === 'b')).toBe(true)
})
