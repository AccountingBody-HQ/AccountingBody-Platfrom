// The rows of course_files as files (PG2): for the desk and for the public pages. Pure.
import { fileAddress, kindOfName, type CourseFile } from '@/lib/course-files-view'

type Row = Record<string, unknown>
const fileOf = (r: Row): CourseFile | null => {
  const key = String(r.file_key ?? ''), kind = kindOfName(key), address = fileAddress(key)
  return kind && address && typeof r.id === 'string' && typeof r.title === 'string' && typeof r.about === 'string'
    ? { id: r.id, title: r.title, about: r.about, address, kind, bytes: Number(r.bytes) || 0, lesson: typeof r.lesson_key === 'string' ? r.lesson_key : null } : null
}
export const filesFrom = (rows: readonly Row[]): CourseFile[] => rows.map(fileOf).filter((f): f is CourseFile => f !== null)
