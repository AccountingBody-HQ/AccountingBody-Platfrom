// The owner's switch of the adviser's door (TD1A; lib/adviser-door/door.ts) and the last acts that came through it.
// GET: { open, changedAt, acts }. POST { open: true | false }: opens or closes the door. Only the signed-in owner comes here;
// the door itself has no act that changes this.
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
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

export async function POST(req: NextRequest) {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  const body: unknown = await req.json().catch(() => null)
  const open = typeof body === 'object' && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? (body as Record<string, unknown>).open : undefined
  if (typeof open !== 'boolean') return reply({ error: W.notChanged }, 400)
  const changed = await getServerSupabase('admin').from('adviser_door').update({ open, changed_at: new Date().toISOString() }).eq('id', 1).select('id')
  if (changed.error || !Array.isArray(changed.data) || changed.data.length !== 1) {
    reportServerError('admin adviser door not changed', changed.error ?? new Error('no row was changed'), { area: 'admin', code: changed.error ? errorCode(changed.error) : 'none' })
    return reply({ error: W.notChanged }, 500)
  }
  const door = await readDoor()
  return door ? reply({ ...door, message: open ? W.opened : W.shut }) : reply({ error: W.notRead }, 500)
}
