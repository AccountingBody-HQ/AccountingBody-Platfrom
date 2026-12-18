// The admin "Subjects" route's work (S-1a, D443): list with published-note
// counts, add, edit. The route file checks the admin session first and then
// calls these. Nothing is ever deleted: a subject is hidden instead. The
// address (slug) is fixed when a subject is added; an edit never changes it.
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { refreshSubjectsCache } from '@/lib/subjects'
import {
  SUBJECT_COLUMNS, checkNewSubject, checkSubjectEdit, sortSubjects, subjectEditValues, subjectFromRow, subjectRowValues,
  type Subject,
} from '@/lib/subjects-rules'
import { SUBJECTS_WORDING as W } from '@/lib/subjects-wording'
import { readTopicsAndPapers, type TopicsAndPapers } from '@/lib/topics-http'

export interface AdminSubject extends Subject {
  /** Published study notes filed under it (both sites); null when the count could not be read. */
  notes: number | null
}

function refuse(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status })
}

async function bodyOf(req: NextRequest): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    return undefined
  }
}

// Counts every published note on both sites (the screen is about the one
// shared list, not one site). A subject's notes are filed under its address in
// articles.category; an exam body's notes carry it in articles.exam_body, as
// the study pages read them (lib/db.ts).
async function countNotes(subject: Subject): Promise<number | null> {
  let query = getServerSupabase('admin')
    .from('articles')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'published')
  query = subject.kind === 'exam-body' ? query.contains('exam_body', [subject.slug]) : query.eq('category', subject.slug)
  const { count, error } = await query
  if (error || typeof count !== 'number') {
    console.error('subject note count failed:', errorCode(error))
    return null
  }
  return count
}

/**
 * GET: every subject and exam body (shown or hidden), sorted, with its
 * published-note count. `counts: false` (the article editor and import
 * screens, S-1c) reads the list only: no count queries, every count null.
 */
export async function handleSubjectsList({ counts = true }: { counts?: boolean } = {}): Promise<NextResponse> {
  try {
    const { data, error } = await getServerSupabase('admin')
      .from('study_subjects')
      .select(SUBJECT_COLUMNS)
      .limit(1000)
    if (error || !data) {
      console.error('admin subjects read failed:', errorCode(error))
      reportServerError('admin subjects read failed', new Error('admin subjects read failed'), { area: 'admin' })
      return refuse(W.loadFailed, 500)
    }
    const subjects = sortSubjects((data as unknown[]).map(subjectFromRow).filter((s): s is Subject => s !== null))
    const notes = counts ? await Promise.all(subjects.map(countNotes)) : subjects.map(() => null)
    const list: AdminSubject[] = subjects.map((s, i) => ({ ...s, notes: notes[i] }))
    // TP-1: the topics and papers come with the list. If they cannot be read the subjects still arrive
    // (topics, papers and untagged are null; the screen says so and the editors offer no topics).
    let tp: TopicsAndPapers | null = null
    try {
      tp = await readTopicsAndPapers({ counts })
    } catch (error) {
      reportServerError('admin topics read failed', error, { area: 'admin' })
    }
    return NextResponse.json({ subjects: list, topics: tp?.topics ?? null, papers: tp?.papers ?? null, untagged: tp?.untagged ?? null })
  } catch (error) {
    reportServerError('admin subjects list failed', error, { area: 'admin' })
    return refuse(W.loadFailed, 500)
  }
}

/** POST: add one subject. Its address must be free; it is fixed from now on. */
export async function handleSubjectAdd(req: NextRequest): Promise<NextResponse> {
  const checked = checkNewSubject(await bodyOf(req))
  if (!checked.ok) return refuse(W.problems[checked.problem], 400)
  const subject = checked.value
  try {
    const now = new Date().toISOString()
    const { data, error } = await getServerSupabase('admin')
      .from('study_subjects')
      .insert({ slug: subject.slug, ...subjectRowValues(subject), created_at: now, updated_at: now })
      .select(SUBJECT_COLUMNS)
      .single()
    if (error && (error as { code?: unknown }).code === '23505') return refuse(W.addressTaken, 409)
    const saved = subjectFromRow(data)
    if (error || !saved) {
      console.error('admin subject add failed:', errorCode(error))
      reportServerError('admin subject add write failed', new Error('admin subject add write failed'), { area: 'admin' })
      return refuse(W.saveFailed, 500)
    }
    refreshSubjectsCache()
    return NextResponse.json({ subject: saved })
  } catch (error) {
    reportServerError('admin subject add failed', error, { area: 'admin' })
    return refuse(W.saveFailed, 500)
  }
}

/** PATCH: change one subject's editable fields (never its address or its kind: the row must still have the kind the screen showed). */
export async function handleSubjectEdit(req: NextRequest): Promise<NextResponse> {
  const checked = checkSubjectEdit(await bodyOf(req))
  if (!checked.ok) return refuse(W.problems[checked.problem], 400)
  const { slug, fields } = checked.value
  try {
    const { data, error } = await getServerSupabase('admin')
      .from('study_subjects')
      .update({ ...subjectEditValues(fields), updated_at: new Date().toISOString() })
      .eq('slug', slug)
      .eq('kind', fields.kind)
      .select(SUBJECT_COLUMNS)
    if (error || !data) {
      console.error('admin subject edit failed:', errorCode(error))
      reportServerError('admin subject edit write failed', new Error('admin subject edit write failed'), { area: 'admin' })
      return refuse(W.saveFailed, 500)
    }
    if (data.length === 0) return refuse(W.notFound, 404)
    const saved = subjectFromRow(data[0])
    if (data.length !== 1 || !saved) {
      reportServerError('admin subject edit unexpected row', new Error('admin subject edit unexpected row'), { area: 'admin' })
      return refuse(W.saveFailed, 500)
    }
    refreshSubjectsCache()
    return NextResponse.json({ subject: saved })
  } catch (error) {
    reportServerError('admin subject edit failed', error, { area: 'admin' })
    return refuse(W.saveFailed, 500)
  }
}
