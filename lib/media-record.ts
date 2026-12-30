// Puts a video of YouTube on the page of its study note (release C1; its own file since YL1, so that the maker's list can use it
// too): the note is found by its ID here, and one step of the database takes the earlier video off and puts this one on.
import { revalidateTag } from 'next/cache'
import { lessonIdOf } from '@/lib/content-studio/lesson-source'
import { normaliseNoteId } from '@/lib/content-studio/note'
import { LESSON_STATUS_LIVE } from '@/lib/course-kinds'
import { checkRead } from '@/lib/db-check'
import { secondsOf, youtubeAddress, youtubeIdOf } from '@/lib/media-video'
import { MEDIA_WORDING as W } from '@/lib/media-wording'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

const TRANSCRIPT_MIN = 20, TRANSCRIPT_MAX = 200000
type No = { ok: false; status: number; error: string }
export type Recorded = { ok: true } | No
const no = (status: number, error: string): No => ({ ok: false, status, error })

export async function noteById(raw: unknown): Promise<{ ok: true; note: { id: string; updatedAt: string } } | No> {
  // YL1: a lesson of a published course is named by its record's own id.
  const contentId = normaliseNoteId(raw), lesson = lessonIdOf(raw)
  if (!contentId && !lesson) return no(404, W.notFound)
  const table = getServerSupabase('admin').from('articles').select('id, updated_at')
  const read = checkRead(await (lesson ? table.eq('id', lesson).eq('status', LESSON_STATUS_LIVE) : table.eq('content_id', contentId as string).eq('status', 'published')).limit(1).maybeSingle(), 'media: note')
  if (!read.ok) return no(500, W.somethingWrong)
  if (!read.data) return no(404, W.notFound)
  const row = read.data as Record<string, unknown>
  return { ok: true, note: { id: String(row.id), updatedAt: String(row.updated_at) } }
}

/** After a write that succeeded; it never turns the success into an error. */
export function refreshMediaCaches(noteId: string): void {
  try {
    revalidateTag('media', { expire: 0 }); revalidateTag(`media:${noteId}`, { expire: 0 })
  } catch (error) {
    console.error('media cache refresh failed')
    reportServerError('admin media cache refresh failed', error, { area: 'admin' })
  }
}

export async function recordVideo({ note: raw, address, length, transcript: said }: { note: unknown; address: unknown; length: unknown; transcript: unknown }): Promise<Recorded> {
  const found = await noteById(raw)
  if (!found.ok) return found
  const id = youtubeIdOf(address), seconds = secondsOf(length)
  const transcript = typeof said === 'string' ? said.replace(/\r\n?/g, '\n').trim() : ''
  if (!id) return no(400, W.badAddress)
  if (!seconds) return no(400, W.badSeconds)
  if (transcript.length < TRANSCRIPT_MIN || transcript.length > TRANSCRIPT_MAX) return no(400, W.badTranscript)
  // One step of the database (migrations/0069_media_video_record.sql): the earlier one comes off and this one goes on, or nothing changes.
  const { error } = await getServerSupabase('admin').rpc('media_video_record', { p_note: found.note.id, p_address: youtubeAddress(id), p_seconds: seconds, p_transcript: transcript })
  if (error && errorCode(error) === 'MV001') return no(404, W.notFound)
  if (error) {
    console.error('media: record failed', errorCode(error))
    reportServerError('admin media record write failed', error, { area: 'admin' })
    return no(500, W.somethingWrong)
  }
  refreshMediaCaches(found.note.id)
  return { ok: true }
}
