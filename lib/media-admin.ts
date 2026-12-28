// The record of a note's video (release C1): the admin route behind the Video tab. A record is added, confirmed or
// marked as taken off; none is ever deleted. The note is found by its ID here, never taken from the browser.
import { revalidateTag } from 'next/cache'
import { NextResponse, type NextRequest } from 'next/server'
import { checkRead } from '@/lib/db-check'
import { normaliseNoteId } from '@/lib/content-studio/note'
import { handleVideoFile, handleVideoList } from '@/lib/content-studio/video-line'
import { clockOf, secondsOf, youtubeAddress, youtubeIdOf } from '@/lib/media-video'
import { MEDIA_WORDING as W } from '@/lib/media-wording'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
class Refusal extends Error { constructor(readonly status: number, readonly error: string) { super('media: refused') } }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MAX_BODY = 260000, TRANSCRIPT_MIN = 20, TRANSCRIPT_MAX = 200000
const db = () => getServerSupabase('admin')

async function noteOf(raw: unknown): Promise<{ id: string; updatedAt: string }> {
  const contentId = normaliseNoteId(raw)
  if (!contentId) throw new Refusal(404, W.notFound)
  const read = checkRead(await db().from('articles').select('id, updated_at').eq('content_id', contentId).eq('status', 'published').limit(1).maybeSingle(), 'media: note')
  if (!read.ok) throw new Refusal(500, W.somethingWrong)
  if (!read.data) throw new Refusal(404, W.notFound)
  const row = read.data as Row
  return { id: String(row.id), updatedAt: String(row.updated_at) }
}

/** The record that stands on the site for a note: one at the most (an index of migration 0069 holds it). */
async function standing(noteId: string): Promise<Row[]> {
  const read = checkRead(await db().from('media_items').select('id, public_address, seconds, transcript, made_from_stamp, created_at').eq('made_from', noteId).eq('kind', 'lesson-video').eq('state', 'published').order('created_at', { ascending: false }).limit(20), 'media: records')
  if (!read.ok) throw new Refusal(500, W.somethingWrong)
  return (read.data ?? []) as Row[]
}

function saved(error: unknown, what: string): void {
  if (!error) return
  console.error(`media: ${what} failed`, errorCode(error))
  reportServerError('admin media write failed', error, { area: 'admin' })
  throw new Refusal(500, W.somethingWrong)
}

/** After a write that succeeded; it never turns the success into an error. */
export function refreshMediaCaches(noteId: string): void {
  try {
    revalidateTag('media'); revalidateTag(`media:${noteId}`)
  } catch (error) {
    console.error('media cache refresh failed')
    reportServerError('admin media cache refresh failed', error, { area: 'admin' })
  }
}

export async function handleMedia(req: NextRequest): Promise<Response> {
  try {
    if (req.method === 'GET') {
      // C2: the video maker's own list and files come by the same address.
      const ask = req.nextUrl.searchParams, file = ask.get('file')
      if (file !== null) return handleVideoFile(file, req.headers.get('range'))
      if (ask.get('made') === '1') return handleVideoList()
      const note = await noteOf(req.nextUrl.searchParams.get('note')), now = (await standing(note.id))[0]
      // "Out of date" is a question to a person, not a verdict: the note was saved again after the video was recorded or confirmed.
      return reply({ video: now ? { id: now.id, address: now.public_address, clock: clockOf(Number(now.seconds) || 0), transcript: now.transcript, since: now.created_at, outOfDate: Date.parse(note.updatedAt) > Date.parse(String(now.made_from_stamp)) } : null })
    }
    const raw = await req.text()
    let body: unknown = null
    if (raw.length <= MAX_BODY) try { body = JSON.parse(raw) } catch { body = null }
    if (!isRecord(body)) throw new Refusal(400, W.somethingWrong)
    const fields = body.action === 'record' ? ['action', 'note', 'address', 'length', 'transcript'] : ['action', 'note', 'video']
    if (Object.keys(body).sort().join() !== [...fields].sort().join()) throw new Refusal(400, W.somethingWrong)
    const note = await noteOf(body.note)
    if (body.action === 'record') {
      const id = youtubeIdOf(body.address), seconds = secondsOf(body.length)
      const transcript = typeof body.transcript === 'string' ? body.transcript.replace(/\r\n?/g, '\n').trim() : ''
      if (!id) throw new Refusal(400, W.badAddress)
      if (!seconds) throw new Refusal(400, W.badSeconds)
      if (transcript.length < TRANSCRIPT_MIN || transcript.length > TRANSCRIPT_MAX) throw new Refusal(400, W.badTranscript)
      // One step of the database (migrations/0069_media_video_record.sql): the earlier one comes off and this one goes on, or nothing changes.
      const { error } = await db().rpc('media_video_record', { p_note: note.id, p_address: youtubeAddress(id), p_seconds: seconds, p_transcript: transcript })
      if (error && errorCode(error) === 'MV001') throw new Refusal(404, W.notFound)
      saved(error, 'record')
      refreshMediaCaches(note.id)
      return reply({ success: true }, 201)
    }
    if (body.action !== 'confirm' && body.action !== 'withdraw') throw new Refusal(400, W.somethingWrong)
    const now = (await standing(note.id))[0]
    if (typeof body.video !== 'string' || !UUID.test(body.video) || now?.id !== body.video) throw new Refusal(409, W.gone)
    // Another tab may have put a new video on since the page was read: only a video that still stands is changed.
    const written = await db().from('media_items').update({ ...(body.action === 'confirm' ? { made_from_stamp: note.updatedAt } : { state: 'withdrawn' }), updated_at: new Date().toISOString() }).eq('id', body.video).eq('state', 'published').select('id')
    saved(written.error, String(body.action))
    if (written.data?.length !== 1) throw new Refusal(409, W.gone)
    if (body.action === 'withdraw') refreshMediaCaches(note.id)
    return reply({ success: true })
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.error }, error.status)
    reportServerError('admin media request failed', error, { area: 'admin' })
    return reply({ error: W.somethingWrong }, 500)
  }
}
