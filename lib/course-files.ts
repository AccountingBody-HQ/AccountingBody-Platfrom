// The files a course gives its learners (PG2): a workbook to work along with, a data set, a form. A person chooses each file in the
// Course Planner; our server looks into it, puts it into our store at Cloudflare, sees that its public address gives it, and only
// then writes the record. The record names the file; the file never stands in the database.
// CF1: a course made before the Course Planner takes files too, from its own screen, for the whole course (its lessons have no
// key that a file's record could name).
import { randomBytes } from 'node:crypto'
import type { NextRequest, NextResponse } from 'next/server'
import { refreshCourseCaches } from '@/lib/course-cache'
import { officeActs, pdfActs } from '@/lib/course-file-look'
import { filesFrom } from '@/lib/course-files-rows'
import { FILE_MOST_BYTES, FILES_MOST, kindOfName, type FileKind } from '@/lib/course-files-view'
import { FILES_WORDING as W } from '@/lib/course-files-wording'
import { Refusal, courseIdOf, db, guarded, onlyFields, readBody, readPlanned, reply } from '@/lib/course-planner/http'
import { COURSE_KIND_PLANNED } from '@/lib/course-kinds'
import { checkRead } from '@/lib/db-check'
import { slugOf } from '@/lib/podcast/episode'
import { deleteCourseFile, putCourseFile, soundAddress, standsAt, storeOn } from '@/lib/podcast/store'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'

type Row = Record<string, unknown>
const COLUMNS = 'id, lesson_key, title, about, file_key, public_address, bytes'
const TYPES: Readonly<Record<FileKind, string>> = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', csv: 'text/csv; charset=utf-8' }

const latin = (b: Uint8Array): string => Buffer.from(b).toString('latin1')
/** What a file is, by what stands in it and not by its name alone: the sentence that says why it cannot be used, or null. */
export function problemOf(bytes: Uint8Array, kind: FileKind): string | null {
  if (bytes.length === 0) return W.empty
  if (bytes.length > FILE_MOST_BYTES) return W.tooLarge
  if (kind === 'csv') {
    let text = ''
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return W.notUtf8 }
    if (text.includes('\u0000')) return W.notThatKind
    // A cell that begins with one of these signs is run as a formula by a spreadsheet; a negative number, or a dash alone, is none.
    return text.split(/\r\n|\n|\r/).some(l => l.split(/[,;\t]/).some(c => /^\s*"?\s*(?:[=@]|[+-](?![\d.\s]*%?\s*"?\s*$))/.test(c))) ? W.csvFormula : null
  }
  if (kind === 'pdf') {
    if (latin(bytes.subarray(0, 5)) !== '%PDF-') return W.notThatKind
    const acts = pdfActs(bytes)
    return acts === null ? W.unreadInside : acts ? W.runsCode : null
  }
  const office = officeActs(bytes, kind === 'xlsx' ? 'xl/workbook.xml' : 'word/document.xml')
  return !office.is ? W.notThatKind : office.acts === null ? W.unreadInside : office.acts ? W.runsCode : null
}

async function listOf(courseId: string): Promise<Row[]> {
  const read = checkRead(await db().from('course_files').select(COLUMNS).eq('course_id', courseId).order('created_at', { ascending: true }).limit(FILES_MOST + 1), 'course files: list')
  if (!read.ok) throw new Refusal(500, W.unread)
  return (read.data ?? []) as Row[]
}
/** CF1: the course a file belongs to, of either kind. A planned course is read as the planner reads it (its own refusals stand). */
async function courseOf(courseId: string): Promise<{ planned: boolean; published: boolean }> {
  const read = checkRead(await db().from('courses').select('id, status, kind').eq('id', courseId).maybeSingle(), 'course files: course')
  if (!read.ok) throw new Refusal(500, W.unread)
  const course = read.data as Row | null
  if (!course) throw new Refusal(404, W.noCourse)
  if (course.kind !== COURSE_KIND_PLANNED) return { planned: false, published: course.status === 'published' }
  return { planned: true, published: (await readPlanned(courseId)).course.status === 'published' }
}
const lineOf = (raw: unknown, least: number, most: number): string | null => {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  return text.length >= least && text.length <= most && !/[<>]/.test(text) ? text : null
}

async function add(req: NextRequest): Promise<NextResponse> {
  if (Number(req.headers.get('content-length') ?? 0) > FILE_MOST_BYTES + 100_000) throw new Refusal(413, W.tooLarge)
  let form: FormData
  try { form = await req.formData() } catch { throw new Refusal(400, W.noFile) }
  const courseId = courseIdOf(form.get('courseId')), file = form.get('file'), typed = form.get('lesson')
  const title = lineOf(form.get('title'), 3, 120), about = lineOf(form.get('about'), 10, 400), lesson = typed === null || typed === '' ? null : String(typed)
  if (file === null || typeof file === 'string' || file.name === '') throw new Refusal(400, W.noFile)
  if (!title || slugOf(title) === '') throw new Refusal(400, W.badTitle)
  if (!about) throw new Refusal(400, W.badAbout)
  const kind = kindOfName(file.name)
  if (!kind) throw new Refusal(400, W.badKind)
  if (!storeOn()) throw new Refusal(409, W.off)
  const course = await courseOf(courseId), shown = course.published
  if (lesson !== null && !course.planned) throw new Refusal(409, W.wholeOnly)
  if (lesson !== null) {
    const known = checkRead(await db().from('course_lessons').select('id').eq('course_id', courseId).eq('lesson_key', lesson).limit(1), 'course files: lesson')
    if (!known.ok) throw new Refusal(500, W.somethingWrong)
    if (((known.data ?? []) as unknown[]).length === 0) throw new Refusal(409, W.noLesson)
  }
  if ((await listOf(courseId)).length >= FILES_MOST) throw new Refusal(409, W.full)
  const bytes = new Uint8Array(await file.arrayBuffer()), why = problemOf(bytes, kind)
  if (why) throw new Refusal(422, why)
  // A name that no other file ever had: an address gives one file, or none.
  const key = `course/${slugOf(title).slice(0, 60).replace(/-+$/, '')}-${randomBytes(4).toString('hex')}.${kind}`
  if (!(await putCourseFile(key, bytes, TYPES[kind]))) throw new Refusal(502, W.notStored)
  if (!(await standsAt(key, bytes.length, TYPES[kind].split(';')[0]))) { await deleteCourseFile(key); throw new Refusal(502, W.notReached) }
  const { error } = await db().from('course_files').insert({ course_id: courseId, lesson_key: lesson, title, about, file_key: key, public_address: soundAddress(key), bytes: bytes.length })
  if (shown) refreshCourseCaches()
  if (error) {
    console.error('course files: the record was not written', errorCode(error))
    reportServerError('admin course file write failed', error, { area: 'admin' })
    // Refused: no record names the file, so it goes. Without an answer the record may stand, and a file it names is never taken away.
    if (errorCode(error) !== 'unknown') { await deleteCourseFile(key); throw new Refusal(500, W.somethingWrong) }
    throw new Refusal(500, W.maybe)
  }
  return reply({ success: true }, 201)
}

/** The record goes first, so that no page names a file that is gone. */
async function remove(req: NextRequest): Promise<NextResponse> {
  const body = await readBody(req)
  onlyFields(body, ['courseId', 'file'])
  const courseId = courseIdOf(body.courseId), course = await courseOf(courseId)
  const { data, error } = await db().from('course_files').delete().eq('id', courseIdOf(body.file)).eq('course_id', courseId).select('file_key')
  if (course.published) refreshCourseCaches()
  if (error) {
    console.error('course files: the record was not deleted', errorCode(error))
    reportServerError('admin course file delete failed', error, { area: 'admin' })
    throw new Refusal(500, W.maybe)
  }
  const key = ((data ?? []) as Row[])[0]?.file_key
  if (typeof key !== 'string') throw new Refusal(409, W.gone)
  return reply({ success: true, left: !(await deleteCourseFile(key)) })
}

export async function handleFiles(req: NextRequest): Promise<NextResponse> {
  return guarded(req, async () => {
    if (req.method === 'DELETE') return remove(req)
    if (req.method === 'POST') return add(req)
    const courseId = courseIdOf(req.nextUrl.searchParams.get('course'))
    await courseOf(courseId)
    return reply({ on: storeOn(), files: filesFrom(await listOf(courseId)) })
  })
}
