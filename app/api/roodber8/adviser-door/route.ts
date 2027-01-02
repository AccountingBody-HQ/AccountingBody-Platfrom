// The owner's switch of the adviser's door (TD1A; lib/adviser-door/door.ts) and the last acts that came through it.
// GET: the state of both switches, the last acts and what was approved. POST { open: true | false }: opens or closes the door;
// closing it puts the second switch off too. POST { approveJobs: true | false } (DS1): whether the adviser may approve employers'
// listings; it goes on only while the door is open. POST { noteAway: id } (DS2) puts away a recommendation
// that stands on the Command Centre. Only the signed-in owner comes here; the door itself has no act that changes either.
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { putNoteAway } from '@/lib/adviser-desk/notes'
import { NOTES_CARD } from '@/lib/adviser-desk/wording'
import { readDoor } from '@/lib/adviser-door/state'
import { DOOR_SCREEN as W } from '@/lib/adviser-door/wording'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  const door = await readDoor()
  return door ? reply(door) : reply({ error: W.notRead }, 500)
}

/** DS2: the owner has read a recommendation. */
async function noteAway(id: string): Promise<NextResponse> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return reply({ error: NOTES_CARD.gone }, 404)
  try { return await putNoteAway(id) ? reply({ success: true }) : reply({ error: NOTES_CARD.gone }, 409) } catch (error) {
    reportServerError('admin desk note not put away', error, { area: 'admin', code: errorCode(error) })
    return reply({ error: NOTES_CARD.notAway }, 500)
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  const body: unknown = await req.json().catch(() => null)
  const one = typeof body === 'object' && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? body as Record<string, unknown> : {}
  if (typeof one.noteAway === 'string') return noteAway(one.noteAway)
  const { open, approveJobs } = one, at = new Date().toISOString(), table = () => getServerSupabase('admin').from('adviser_door')
  if (typeof open !== 'boolean' && typeof approveJobs !== 'boolean') return reply({ error: W.notChanged }, 400)
  if (approveJobs === true) {
    const door = await readDoor()
    if (!door) return reply({ error: W.notRead }, 500)
    if (!door.open) return reply({ error: W.openFirst }, 409)
  }
  const changed = typeof open === 'boolean'
    ? await table().update({ open, changed_at: at, ...(open ? {} : { may_approve_jobs: false, may_approve_changed_at: at }) }).eq('id', 1).select('id')
    : await table().update({ may_approve_jobs: approveJobs, may_approve_changed_at: at }).eq('id', 1).select('id')
  if (changed.error || !Array.isArray(changed.data) || changed.data.length !== 1) {
    reportServerError('admin adviser door not changed', changed.error ?? new Error('no row was changed'), { area: 'admin', code: changed.error ? errorCode(changed.error) : 'none' })
    return reply({ error: W.notChanged }, 500)
  }
  const door = await readDoor()
  return door ? reply({ ...door, message: typeof open === 'boolean' ? (open ? W.opened : W.shut) : approveJobs ? W.jobsOn : W.jobsOff }) : reply({ error: W.notRead }, 500)
}
