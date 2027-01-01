// The adviser's door as the owner's Settings page shows it (TD1A): open or closed, since when, and the last acts.
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

export interface DoorActRow { at: string; act: string; lessonKey: string; outcome: string; said: string }
export interface DoorState { open: boolean; changedAt: string; acts: DoorActRow[] }
export const DOOR_ACTS_SHOWN = 20
type Row = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Null when it cannot be read (reported): the page then says so and offers no switch. */
export async function readDoor(): Promise<DoorState | null> {
  const db = getServerSupabase('admin')
  const door = await db.from('adviser_door').select('open, changed_at').eq('id', 1).maybeSingle()
  const acts = await db.from('adviser_acts').select('at, act, lesson_key, outcome, said').order('at', { ascending: false }).limit(DOOR_ACTS_SHOWN)
  const failed = door.error ?? acts.error ?? (door.data ? null : new Error('the door has no row'))
  if (failed) { reportServerError('admin adviser door not read', failed, { area: 'admin', code: door.error || acts.error ? errorCode(door.error ?? acts.error) : 'none' }); return null }
  const d = door.data as Row
  return { open: d.open === true, changedAt: str(d.changed_at), acts: (Array.isArray(acts.data) ? acts.data as Row[] : []).map(a => ({ at: str(a.at), act: str(a.act), lessonKey: str(a.lesson_key), outcome: str(a.outcome), said: str(a.said) })) }
}
