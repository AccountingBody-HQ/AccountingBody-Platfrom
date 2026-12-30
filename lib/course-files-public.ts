// Whether a course still names a file (CL1): asked before the site gives it. Server only.
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import type { FileKind } from '@/lib/course-files-view'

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
