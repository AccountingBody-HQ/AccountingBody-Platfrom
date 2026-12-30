// PG2: the files a course gives its learners: what is let in, what becomes of the file and its record, and how a file goes again.
// Real handler; only the database, the store and the public address are played.
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const S = vi.hoisted(() => ({ signedIn: true, on: true, put: true, stands: true, del: true, insert: null as null | { code?: string }, course: { id: '', status: 'draft' } as Record<string, unknown>, files: [] as Record<string, unknown>[], lessons: ['l1'], store: new Map<string, string>(), tags: 0, log: [] as string[] }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => S.signedIn, signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/course-cache', () => ({ refreshCourseCaches: () => { S.tags += 1 } }))
vi.mock('@/lib/podcast/store', () => ({ storeOn: () => S.on, soundAddress: (f: string) => `https://media.accountingbody.com/${f}`,
  putCourseFile: async (f: string, _b: Uint8Array, type: string) => { if (S.put) S.store.set(f, type); S.log.push('put'); return S.put }, deleteCourseFile: async (f: string) => { S.log.push('delete'); if (S.del) S.store.delete(f); return S.del }, standsAt: async () => { S.log.push('look'); return S.stands } }))
vi.mock('@/lib/course-planner/http', async orig => {
  const real = await orig<typeof import('@/lib/course-planner/http')>()
  const table = (name: string) => {
    const eq: Row = {}; let act = 'select', payload: Row = {}
    const q: Record<string, unknown> = { select: () => q, order: () => q, limit: () => q, eq: (k: string, v: unknown) => { eq[k] = v; return q }, insert: (p: Row) => { act = 'insert'; payload = p; return q }, delete: () => { act = 'delete'; return q },
      then: (done: (r: unknown) => unknown) => {
        const fits = (r: Row) => Object.entries(eq).every(([k, v]) => r[k] === v)
        if (name === 'course_lessons') return done({ data: S.lessons.includes(String(eq.lesson_key)) ? [{ id: 'x' }] : [], error: null })
        if (act === 'insert') { S.log.push('record'); if (S.insert) return done({ data: null, error: S.insert }); S.files.push({ id: `00000000-0000-4000-8000-00000000000${S.files.length + 1}`, ...payload }); return done({ data: null, error: null }) }
        if (act === 'delete') { const gone = S.files.filter(fits); S.files = S.files.filter(r => !fits(r)); S.log.push('unrecord'); return done({ data: gone, error: null }) }
        return done({ data: S.files.filter(fits), error: null })
      } }
    return q
  }
  return { ...real, db: () => ({ from: table }), readPlanned: async (id: string) => { if (id !== S.course.id) throw new real.Refusal(404, 'none'); return { course: S.course } } }
})
import { pdfOf, wordFile, workbook } from './course-file-fixtures'
import { handleFiles, problemOf } from './course-files'
import { fileFacts, kindOfName } from './course-files-view'
import { FILES_WORDING as W } from './course-files-wording'

const ID = '00000000-0000-4000-8000-0000000000aa', bytes = (s: string) => new Uint8Array(Buffer.from(s, 'latin1')), BOOK = workbook()
const add = async (over: Record<string, string | File | null> = {}) => {
  const form = new FormData()
  for (const [k, v] of Object.entries({ courseId: ID, title: 'Cash flow workbook', about: 'Fill in the cash of the shop.', lesson: '', file: new File([BOOK as BlobPart], 'my book.XLSX'), ...over })) if (v !== null) form.set(k, v)
  const res = await handleFiles(new NextRequest('http://localhost/x', { method: 'POST', body: form })); return [res.status, await res.json()] as [number, Row]
}
const list = async () => (await (await handleFiles(new NextRequest(`http://localhost/x?course=${ID}`))).json()) as { on: boolean; files: Row[] }
const take = async (file: unknown) => { const res = await handleFiles(new NextRequest('http://localhost/x', { method: 'DELETE', body: JSON.stringify({ courseId: ID, file }) })); return [res.status, await res.json()] }
beforeEach(() => { Object.assign(S, { signedIn: true, on: true, put: true, stands: true, del: true, insert: null, course: { id: ID, status: 'draft' }, files: [], store: new Map(), tags: 0, log: [] }); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('what is let in', () => {
  it('is what its name says, and holds nothing that acts by itself', () => {
    expect([problemOf(BOOK, 'xlsx'), problemOf(wordFile(), 'docx'), problemOf(pdfOf(['<< /Type /Catalog >>']), 'pdf'), problemOf(bytes('Day,Cash\n1,-40\n2,"-1.5"\n3,-\n4,5%'), 'csv')]).toEqual([null, null, null, null])
    expect([problemOf(BOOK, 'docx'), problemOf(bytes('MZ xl/workbook.xml'), 'xlsx'), problemOf(bytes('hello'), 'pdf'), problemOf(bytes('a\u0000b'), 'csv')]).toEqual([W.notThatKind, W.notThatKind, W.notThatKind, W.notThatKind])
    for (const part of ['xl/vbaProject.bin', 'xl/activeX/a.xml', 'xl/embeddings/b.bin', 'xl/externalLinks/externalLink1.xml']) expect(problemOf(workbook({ [part]: 'x' }), 'xlsx')).toBe(W.runsCode)
    for (const act of ['/JavaScript', '/JS (x)', '/Launch', '/EmbeddedFiles']) expect(problemOf(pdfOf([`<< ${act} >>`]), 'pdf')).toBe(W.runsCode)
    // CL1: what cannot be read through is refused as that, in its own words.
    expect([problemOf(pdfOf(['<< >>'], '<< /Encrypt 2 0 R >>'), 'pdf'), problemOf(BOOK.slice(0, -30), 'xlsx')]).toEqual([W.unreadInside, W.unreadInside])
    for (const cell of ['=1+1', ' =SUM(A1)', '"=A1"', '@SUM(1)', '+cmd|x', '-A1']) expect(problemOf(bytes(`a,b\n1,${cell}`), 'csv')).toBe(W.csvFormula)
    expect([problemOf(new Uint8Array(0), 'pdf'), problemOf(new Uint8Array(4_200_001), 'pdf'), problemOf(new Uint8Array([0x61, 0xe9, 0x62]), 'csv')]).toEqual([W.empty, W.tooLarge, W.notUtf8])
    expect(['a.xlsx', 'B.PDF', 'c.docx ', 'd.csv', 'e.xlsm', 'f.exe', 'g', 'xlsx'].map(kindOfName)).toEqual(['xlsx', 'pdf', 'docx', 'csv', null, null, null, null])
    expect([fileFacts({ kind: 'csv', bytes: 40 }), fileFacts({ kind: 'pdf', bytes: 99_400 }), fileFacts({ kind: 'xlsx', bytes: 1_260_000 })]).toEqual(['CSV table, 1 KB', 'PDF, 99 KB', 'Excel workbook, 1.3 MB'])
  })
  it('each part of the form is asked for by its own sentence, before anything is stored', async () => {
    const wrong: [Record<string, string | File | null>, string][] = [[{ file: null }, W.noFile], [{ file: 'text' }, W.noFile], [{ title: 'ab' }, W.badTitle], [{ title: '!!!' }, W.badTitle], [{ title: '<b>Cash' }, W.badTitle], [{ about: 'short' }, W.badAbout], [{ file: new File([BOOK as BlobPart], 'x.xlsm') }, W.badKind], [{ lesson: 'l9' }, W.noLesson], [{ file: new File([bytes('no')], 'x.pdf') }, W.notThatKind]]
    for (const [over, said] of wrong) expect((await add(over))[1]).toEqual({ error: said })
    S.on = false; expect(await add()).toEqual([409, { error: W.off }]); expect([S.log, S.files]).toEqual([[], []])
    S.signedIn = false; expect((await add())[0]).toBe(401)
  })
})
describe('a file of a course', () => {
  it('is stored, looked at from outside, and only then recorded; the learner\'s pages are renewed when the course is published', async () => {
    expect(await add({ lesson: 'l1' })).toEqual([201, { success: true }]); expect([S.log, S.tags]).toEqual([['put', 'look', 'record'], 0])
    expect(S.files[0]).toMatchObject({ course_id: ID, lesson_key: 'l1', title: 'Cash flow workbook', bytes: BOOK.length }); expect(S.files[0].file_key).toMatch(/^course\/cash-flow-workbook-[0-9a-f]{8}\.xlsx$/)
    expect((await list()).files[0]).toMatchObject({ kind: 'xlsx', lesson: 'l1', address: `/free-courses/files/${String(S.files[0].file_key).slice(7)}` })
    S.course.status = 'published'; await add(); expect([S.tags, S.files[0].file_key === S.files[1].file_key]).toEqual([1, false])
  })
  it('leaves nothing behind when a step fails; a record that may stand keeps its file', async () => {
    S.put = false; expect((await add())[1]).toEqual({ error: W.notStored }); S.put = true
    S.stands = false; expect((await add())[1]).toEqual({ error: W.notReached }); expect(S.store.size).toBe(0); S.stands = true
    S.insert = { code: '23514' }; expect((await add())[1]).toEqual({ error: W.somethingWrong }); expect(S.store.size).toBe(0)
    S.insert = {}; expect((await add())[1]).toEqual({ error: W.maybe }); expect(S.store.size).toBe(1)
  })
  it('there are twenty at the most', async () => {
    S.files = Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, course_id: ID })); expect((await add())[1]).toEqual({ error: W.full }); expect(S.log).toEqual([])
  })
  it('goes from the pages first, then from the store; what could not be deleted there is told', async () => {
    await add(); const id = S.files[0].id; S.log = []; S.course.status = 'published'
    expect(await take(id)).toEqual([200, { success: true, left: false }]); expect([S.log, S.tags, S.store.size]).toEqual([['unrecord', 'delete'], 1, 0])
    expect(await take(id)).toEqual([409, { error: W.gone }]); await add(); S.del = false; expect((await take(S.files[0].id))[1]).toEqual({ success: true, left: true })
  })
})
