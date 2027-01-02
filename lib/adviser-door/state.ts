// The adviser's door as the owner's Settings page shows it (TD1A): open or closed, since when, and the last acts.
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'

export interface DoorActRow { at: string; act: string; lessonKey: string; outcome: string; said: string }
/** A listing that was approved through the door. `page`: its address, null when it is not public any more. */
export interface DoorApproval { at: string; title: string; page: string | null }
export interface DoorState { open: boolean; changedAt: string; acts: DoorActRow[]; /** DS1: the second switch; true only while the door is open too. */ approveJobs: boolean; approvals: DoorApproval[] }
export const DOOR_ACTS_SHOWN = 20, DOOR_APPROVALS_SHOWN = 10
type Row = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Null when it cannot be read (reported): the page then says so and offers no switch. */
export async function readDoor(): Promise<DoorState | null> {
  const db = getServerSupabase('admin')
  const door = await db.from('adviser_door').select('open, changed_at, may_approve_jobs').eq('id', 1).maybeSingle()
  const acts = await db.from('adviser_acts').select('at, act, lesson_key, outcome, said').order('at', { ascending: false }).limit(DOOR_ACTS_SHOWN)
  const done = await db.from('adviser_acts').select('at, item_id').eq('act', 'desk.approve').eq('outcome', 'done').not('item_id', 'is', null).order('at', { ascending: false }).limit(DOOR_APPROVALS_SHOWN)
  const ids = (Array.isArray(done.data) ? done.data as Row[] : []).map(r => str(r.item_id))
  const jobs = ids.length === 0 ? { data: [], error: null } : await db.from('jobs').select('id, title, slug, status').in('id', ids)
  const error = door.error ?? acts.error ?? done.error ?? jobs.error
  const failed = error ?? (door.data ? null : new Error('the door has no row'))
  if (failed) { reportServerError('admin adviser door not read', failed, { area: 'admin', code: error ? errorCode(error) : 'none' }); return null }
  const d = door.data as Row, listings = (jobs.data ?? []) as Row[]
  const approvals = ((done.data ?? []) as Row[]).flatMap((r): DoorApproval[] => { const job = listings.find(j => j.id === r.item_id); return job ? [{ at: str(r.at), title: str(job.title), page: job.status === 'active' ? `/jobs/${str(job.slug)}` : null }] : [] })
  return { open: d.open === true, changedAt: str(d.changed_at), acts: (Array.isArray(acts.data) ? acts.data as Row[] : []).map(a => ({ at: str(a.at), act: str(a.act), lessonKey: str(a.lesson_key), outcome: str(a.outcome), said: str(a.said) })), approveJobs: d.open === true && d.may_approve_jobs === true, approvals }
}
