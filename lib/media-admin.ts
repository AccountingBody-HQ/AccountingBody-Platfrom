// The record of a note's video (release C1): the admin route behind the Video tab. A record is added, confirmed or
// marked as taken off; none is ever deleted. The note is found by its ID here, never taken from the browser.
import { NextResponse, type NextRequest } from 'next/server'
import { checkRead } from '@/lib/db-check'
import { handleVideoFile } from '@/lib/content-studio/video-line'
import { actOnVideo, isAct, madeList } from '@/lib/content-studio/video-publish'
import { noteById, recordVideo, refreshMediaCaches } from '@/lib/media-record'
import { clockOf } from '@/lib/media-video'
import { MEDIA_WORDING as W } from '@/lib/media-wording'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
class Refusal extends Error { constructor(readonly status: number, readonly error: string) { super('media: refused') } }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MAX_BODY = 260000
const db = () => getServerSupabase('admin')

async function noteOf(raw: unknown): Promise<{ id: string; updatedAt: string }> {
  const read = await noteById(raw)
  if (!read.ok) throw new Refusal(read.status, read.error)
  return read.note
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

export async function handleMedia(req: NextRequest): Promise<Response> {
  try {
    if (req.method === 'GET') {
      // C2: the video maker's own list and files come by the same address.
      const ask = req.nextUrl.searchParams, file = ask.get('file')
      if (file !== null) return handleVideoFile(file, req.headers.get('range'))
      if (ask.get('made') === '1') return madeList(ask.get('page'))
      const note = await noteOf(req.nextUrl.searchParams.get('note')), now = (await standing(note.id))[0]
      // "Out of date" is a question to a person, not a verdict: the note was saved again after the video was recorded or confirmed.
      return reply({ video: now ? { id: now.id, address: now.public_address, clock: clockOf(Number(now.seconds) || 0), transcript: now.transcript, since: now.created_at, outOfDate: Date.parse(note.updatedAt) > Date.parse(String(now.made_from_stamp)) } : null })
    }
    const raw = await req.text()
    let body: unknown = null
    if (raw.length <= MAX_BODY) try { body = JSON.parse(raw) } catch { body = null }
    if (!isRecord(body)) throw new Refusal(400, W.somethingWrong)
    // YL1: a press on a finished video of the maker: to YouTube, onto its note, or into the store.
    if (isAct(body.action)) {
      if (Object.keys(body).some(k => !['action', 'release', 'sure', 'older'].includes(k)) || !('release' in body) || ('sure' in body && body.sure !== true) || ('older' in body && body.older !== true)) throw new Refusal(400, W.somethingWrong)
      const done = await actOnVideo(body.action, body.release, body.sure === true, body.older === true)
      return reply(done.body, done.status)
    }
    const fields = body.action === 'record' ? ['action', 'note', 'address', 'length', 'transcript'] : ['action', 'note', 'video']
    if (Object.keys(body).sort().join() !== [...fields].sort().join()) throw new Refusal(400, W.somethingWrong)
    if (body.action === 'record') {
      const done = await recordVideo({ note: body.note, address: body.address, length: body.length, transcript: body.transcript })
      if (!done.ok) throw new Refusal(done.status, done.error)
      return reply({ success: true }, 201)
    }
    if (body.action !== 'confirm' && body.action !== 'withdraw') throw new Refusal(400, W.somethingWrong)
    const note = await noteOf(body.note)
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
