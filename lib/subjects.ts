// The study subjects list for the site's pages (S-1, D442, D443). Server only.
//
// readSubjects() is the one reader the study pages, the menu and the tools use
// from S-1b on: the table study_subjects (migration 0042), cached for an hour
// behind the cache guard (tag 'subjects', refreshed by every admin save). A
// failed read is never cached and never empties a page: the caller gets the
// list built into the code (BUILT_IN_SUBJECTS, the same rows the migration
// seeded). Malformed rows are left out; if none is usable the built-in list is
// used.
import { cache } from 'react'
import { revalidateTag, unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { errorCode } from '@/lib/recycle-bin'
import { withOneRetry } from '@/lib/read-retry'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { BUILT_IN_SUBJECTS, SUBJECT_COLUMNS, sortSubjects, subjectFromRow, type Subject } from '@/lib/subjects-rules'

export const SUBJECTS_CACHE_TAG = 'subjects'

/** Every row of study_subjects as Subjects (shown or not), sorted. Throws on a failed or empty read. */
export async function fetchSubjects(): Promise<Subject[]> {
  const { data, error, status } = await getServerSupabase('publicRead')
    .from('study_subjects')
    .select(SUBJECT_COLUMNS)
    .limit(1000)
  if (error) throw new Error(`fetchSubjects: study_subjects query failed (status ${status})`)
  const subjects = ((data ?? []) as unknown[]).map(subjectFromRow).filter((s): s is Subject => s !== null)
  if (subjects.length === 0) throw new Error('fetchSubjects: no usable rows')
  return sortSubjects(subjects)
}

const SUBJECTS_KEY = ['study-subjects']

const guardedSubjects = guardCachedRead(SUBJECTS_KEY, () =>
  // LE-1 (D566): one retry inside the read, so one slow first read does not put the built-in list in its place (NZZZV).
  unstable_cache(() => withOneRetry(fetchSubjects), SUBJECTS_KEY, { revalidate: 3600, tags: [SUBJECTS_CACHE_TAG] })()
)

/** The subjects list and where it came from: `fromTable` is false when the built-in list stands in (admin Settings says so, LE-1, D566). */
export const readSubjectsWithSource = cache(async (): Promise<{ subjects: Subject[]; fromTable: boolean }> => {
  try {
    return { subjects: await guardedSubjects(), fromTable: true }
  } catch (error) {
    console.error('readSubjects error:', errorCode(error))
    reportServerError('subjects read failed', error, { area: 'public' })
    return { subjects: sortSubjects(BUILT_IN_SUBJECTS), fromTable: false }
  }
})

/** Before a page says "not found" because the list does not hold an address: throws when the list itself could not be read, since a row that the team added is missing from the built-in one (C4). */
export async function mustKnowSubjects(): Promise<void> {
  if (!(await readSubjectsWithSource()).fromTable) throw new Error('the subjects list could not be read')
}

/** The subjects list (shown or not), sorted; the built-in list when the table cannot be read. */
export const readSubjects = cache(async (): Promise<Subject[]> => (await readSubjectsWithSource()).subjects)

/** After an admin save: the pages read the new list at once. Never throws (the save is already done). */
export function refreshSubjectsCache(): void {
  try {
    revalidateTag(SUBJECTS_CACHE_TAG, { expire: 0 })
  } catch (error) {
    console.error('subjects cache refresh failed')
    reportServerError('admin subjects cache refresh failed', error, { area: 'admin' })
  }
}
