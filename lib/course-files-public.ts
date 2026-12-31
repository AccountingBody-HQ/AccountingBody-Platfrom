// Whether a course still names a file (CL1): asked before the site gives it. Server only.
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { filesFrom } from '@/lib/course-files-rows'
import { fileFacts, type FileKind } from '@/lib/course-files-view'
import type { PlannedFile } from '@/lib/course-planned'

export const TYPES_OF_FILES: Readonly<Record<FileKind, string>> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
function told(error: unknown): null {
  console.error('course file: the record could not be read', errorCode(error))
  reportServerError('course file record not read', error, { area: 'public' })
  return null
}
/** true: a course names it; false: none does; null: it could not be read. */
export async function courseFileNamed(name: string): Promise<boolean | null> {
  try {
    const { data, error } = await getServerSupabase('publicRead').from('course_files').select('id').eq('file_key', `course/${name}`).limit(1)
    return error ? told(error) : (data ?? []).length === 1
  } catch (error) {
    return told(error)
  }
}

/**
 * CF1: the files of a course made before the Course Planner, for its public page: each is the whole course's (its lessons have
 * no key that a file could name). A planned course's files come with its design (lib/course-planned.ts). When the files cannot
 * be read the page shows none and the fault is reported: a course's page never fails for its files.
 */
export async function filesOfCourse(courseId: string): Promise<PlannedFile[]> {
  try {
    const { data, error } = await getServerSupabase('publicRead').from('course_files').select('id, lesson_key, title, about, file_key, public_address, bytes').eq('course_id', courseId).is('lesson_key', null).order('created_at', { ascending: true }).limit(50)
    if (error) { told(error); return [] }
    return filesFrom((data ?? []) as Record<string, unknown>[]).map(f => ({ title: f.title, about: f.about, address: f.address, facts: fileFacts(f), lesson: null }))
  } catch (error) {
    told(error); return []
  }
}
