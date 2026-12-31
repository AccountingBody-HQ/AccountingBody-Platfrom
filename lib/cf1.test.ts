// CF1: files for a course made before the Course Planner: its public page's reading, and the pieces of the two screens.
import { readFileSync, readdirSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const S = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], error: null as null | { code: string }, throws: false, asked: [] as string[], reports: [] as string[] }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (label: string) => { S.reports.push(label) } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: (role: string) => ({ from: (table: string) => {
  const said: string[] = [role, table]
  const q: Record<string, unknown> = { select: (c: string) => { said.push(c); return q }, eq: (k: string, v: unknown) => { said.push(`${k}=${v}`); return q }, is: (k: string, v: unknown) => { said.push(`${k} is ${v}`); return q }, order: () => q, limit: (n: number) => { said.push(`limit ${n}`); return q },
    then: (done: (r: unknown) => unknown) => { S.asked = said; if (S.throws) throw new Error('down'); return done(S.error ? { data: null, error: S.error } : { data: S.rows, error: null }) } }
  return q
} }) }))
const C = vi.hoisted(() => ({ calls: [] as { keyParts: string[]; options: unknown; args: unknown[] }[] }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, keyParts: string[], options: unknown) => (...args: unknown[]) => { C.calls.push({ keyParts, options, args }); return fn(...args) } }))
import { filesOfCourse } from './course-files-public'
import { resetCacheGuard, HOLD_MS, BACKOFF_MS } from './cache-guard'
import { FILES_WORDING as W } from './course-files-wording'

const row = (over: Row = {}): Row => ({ id: '00000000-0000-4000-8000-000000000001', lesson_key: null, title: 'Cash flow workbook', about: 'Fill in the cash of the shop.', file_key: 'course/cash-flow-workbook-1a2b3c4d.xlsx', public_address: 'https://media.accountingbody.com/course/cash-flow-workbook-1a2b3c4d.xlsx', bytes: 13000, ...over })
beforeEach(() => { resetCacheGuard(); C.calls = []; Object.assign(S, { rows: [], error: null, throws: false, asked: [], reports: [] }); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('CF1: the files of an older course on its public page', () => {
  it('are read for that course, with the public reader, only those of the whole course, at most fifty', async () => {
    S.rows = [row(), row({ id: '00000000-0000-4000-8000-000000000002', title: 'Data set', file_key: 'course/data-set-9f8e7d6c.csv', bytes: 2_500_000 })]
    const files = await filesOfCourse('00000000-0000-4000-8000-0000000000aa')
    expect(files.map(f => [f.title, f.about, f.lesson, f.facts])).toEqual([['Cash flow workbook', 'Fill in the cash of the shop.', null, 'Excel workbook, 13 KB'], ['Data set', 'Fill in the cash of the shop.', null, 'CSV table, 2.5 MB']])
    // The address is the site's own (it asks first whether a course still names the file), never the store's.
    expect(files.map(f => f.address)).toEqual(['/free-courses/files/cash-flow-workbook-1a2b3c4d.xlsx', '/free-courses/files/data-set-9f8e7d6c.csv'])
    expect(S.asked).toEqual(['publicRead', 'course_files', 'id, lesson_key, title, about, file_key, public_address, bytes', 'course_id=00000000-0000-4000-8000-0000000000aa', 'lesson_key is null', 'limit 50'])
  })
  it('a row that names no file of ours is left out; none is none', async () => {
    S.rows = [row({ file_key: 'elsewhere/x.exe' }), row({ title: 7 })]
    expect(await filesOfCourse('x')).toEqual([])
    S.rows = []; expect(await filesOfCourse('y')).toEqual([])
  })
  it('when the files cannot be read the page gets none and the fault is reported: the page itself never fails for them', async () => {
    S.error = { code: '57014' }
    expect(await filesOfCourse('x')).toEqual([]); expect(S.reports).toEqual(['course file record not read'])
    S.error = null; S.throws = true; S.reports = []
    expect(await filesOfCourse('z')).toEqual([]); expect(S.reports).toEqual(['course file record not read'])
  })
  it('NL7: the reading is kept for an hour through the cache guard, under the tag that a new or deleted file renews; a failure is never kept', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
    try {
      S.rows = [row()]
      expect((await filesOfCourse('a')).map(f => f.title)).toEqual(['Cash flow workbook'])
      expect(C.calls).toEqual([{ keyParts: ['public-course-files', 'whole-course'], options: { revalidate: 3600, tags: ['courses'] }, args: ['a'] }])
      // Within the hold the database is not asked again, also when it has gone away meanwhile; another course has its own entry.
      S.asked = []; S.throws = true
      expect((await filesOfCourse('a')).map(f => f.title)).toEqual(['Cash flow workbook']); expect(S.asked).toEqual([]); expect(C.calls).toHaveLength(1)
      // After the hold a failed refresh gives the last good list (nothing is reported: the page has its files).
      vi.setSystemTime(Date.now() + HOLD_MS + 1)
      expect((await filesOfCourse('a')).map(f => f.title)).toEqual(['Cash flow workbook']); expect(S.reports).toEqual([])
      // A course with no good value: the failure is thrown inside the kept function (so the cache keeps nothing), none is shown, and it is reported.
      expect(await filesOfCourse('b')).toEqual([]); expect(S.reports).toEqual(['course file record not read'])
      // Once the database is back (after the guard's pause) the course's files are read: "no files" was never kept.
      S.throws = false; S.rows = [row({ title: 'Back again' })]; vi.setSystemTime(Date.now() + BACKOFF_MS + 1)
      expect((await filesOfCourse('b')).map(f => f.title)).toEqual(['Back again'])
      // An error answer of the database is thrown too.
      S.error = { code: '57014' }; S.reports = []
      expect(await filesOfCourse('c')).toEqual([]); expect(S.reports).toEqual(['course file record not read'])
      S.error = null; vi.setSystemTime(Date.now() + BACKOFF_MS + 1)
      expect((await filesOfCourse('c')).map(f => f.title)).toEqual(['Back again'])
    } finally { vi.useRealTimers() }
  })
})

describe('CF1: the pieces on the pages', () => {
  const ADMIN = readdirSync('app').find(d => { try { return readFileSync(`app/${d}/layout.tsx`, 'utf8').includes('requireAdmin') } catch { return false } }) as string
  const stage = readFileSync('components/course-planner/FilesStage.tsx', 'utf8'), screen = readFileSync(`app/${ADMIN}/courses/[courseId]/page.tsx`, 'utf8'), page = readFileSync('app/free-courses/[slug]/page.tsx', 'utf8'), server = readFileSync('lib/course-files.ts', 'utf8')
  it('the older course\'s screen shows the files block for the whole course, on the planner\'s own server address, and holds what is typed in it', () => {
    expect(screen).toContain(`<FilesStage whole apiBase="/api/${ADMIN}/course-planner" courseId={courseId} lessons={NO_FILE_LESSONS} locked={false} onHeld={setFilesHeld} askAct={askAct} questionAt={questionAt} />`)
    expect(screen).toContain('const holds = notesHeld || filesHeld || waiting > 0 ||')
    expect(screen).toContain('const NO_FILE_LESSONS: readonly FileLesson[] = []')
  })
  it('for the whole course the block asks for no lesson and says where a learner opens the files', () => {
    expect(stage).toContain('<p className={HELP} style={C.muted}>{whole ? W.helpWhole : W.help}</p>')
    expect(stage).toContain('{!whole && <div><label htmlFor="cf-lesson"')
    expect(stage).toContain('whole = false }')
    expect(W.helpWhole).toBe('A workbook to fill in, a data set, a form: a learner opens them from the course’s page and from every lesson. Excel (.xlsx), CSV, PDF or Word (.docx), at most 4 MB each and 20 for a course.')
    // The planner's own use is unchanged: it does not say `whole`.
    expect(readFileSync('components/course-planner/CoursePlanner.tsx', 'utf8')).toMatch(/<FilesStage apiBase=\{apiBase\} courseId=\{detail\.id\}/)
  })
  it('the public page of an older course shows its files under the same heading, and a planned course\'s are read as before', () => {
    expect(page).toContain('const files = planned ? [] : siteTexts(await filesOfCourse(course.id), isEthioTax)')
    expect(page).toContain('{files.length > 0 && <div id="course-files" className="mt-8 scroll-mt-24"><PlannedFiles files={files} title={FILES_PUBLIC.title} /></div>}')
    expect(page).toContain('{planned && planned.files.length > 0 && <div id="course-files" className="mt-8 scroll-mt-24"><PlannedFiles files={planned.files} title={FILES_PUBLIC.title} lessons={`/free-courses/${course.slug}/learn`} /></div>}')
  })
  it('the server reads the course once for each of its three ways, and a planned course still goes through the planner\'s reading', () => {
    expect(server.split('await courseOf(courseId)').length - 1).toBe(3)
    expect(server.split('readPlanned(courseId)').length - 1).toBe(1)
    expect(server).toContain("if (course.kind !== COURSE_KIND_PLANNED) return { planned: false, published: course.status === 'published' }")
    expect(server).toContain('if (lesson !== null && !course.planned) throw new Refusal(409, W.wholeOnly)')
  })
})
