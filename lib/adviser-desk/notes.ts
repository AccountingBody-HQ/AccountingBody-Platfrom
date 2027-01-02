// What the adviser recommends on a page, a set, a course, a scholarship, a job source or an issue (release DS2; D1364: "a
// recommendation laid beside it"). A note changes nothing: it stands on the Command Centre with the way to its screen until
// the owner puts it away. Kept in public.adviser_notes; no person's data, which the desk refuses in the words of a note.
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { DESK_AREAS, type DeskArea } from './areas'

export const NOTE_LIMITS = { open: 50, line: 600 } as const
export interface DeskNote { id: string; area: string; title: string; line: string; at: string; page: string }
type Row = Record<string, unknown>
const db = () => getServerSupabase('admin')
const failed = (what: string, error: unknown) => Object.assign(new Error(`adviser desk: ${what}`), { code: errorCode(error) })

export async function openNotesCount(): Promise<number> {
  const { count, error } = await db().from('adviser_notes').select('*', { count: 'exact', head: true }).is('done_at', null)
  if (error || count === null) throw failed('notes not counted', error)
  return count
}
export async function leaveNote(area: DeskArea, item: Row, line: string): Promise<string> {
  const a = DESK_AREAS[area], { data, error } = await db().from('adviser_notes').insert({ area, item_id: item.id, title: String(item[a.title]).slice(0, 300) || '(no title)', page: a.page(item), line }).select('id').single()
  if (error || !data) throw failed('note not written', error)
  return String((data as Row).id)
}
/** How the notes went, for the adviser: the newest hundred. */
export async function notesSoFar(): Promise<Row[]> {
  const { data, error } = await db().from('adviser_notes').select('id, at, area, item_id, title, line, done_at').order('at', { ascending: false }).limit(100)
  if (error) throw failed('notes not read', error)
  return (data ?? []) as Row[]
}
/** What still stands, for the owner, the oldest first; null when it could not be read (reported). */
export async function openNotes(): Promise<DeskNote[] | null> {
  const { data, error } = await db().from('adviser_notes').select('id, area, title, line, at, page').is('done_at', null).order('at', { ascending: true }).limit(NOTE_LIMITS.open)
  if (error) { reportServerError('admin desk notes not read', error, { area: 'admin' }); return null }
  return ((data ?? []) as Row[]).map(r => ({ id: String(r.id), area: String(r.area), title: String(r.title), line: String(r.line), at: String(r.at), page: String(r.page) }))
}
/** The owner puts a note away. False when it was away already. */
export async function putNoteAway(id: string): Promise<boolean> {
  const { data, error } = await db().from('adviser_notes').update({ done_at: new Date().toISOString() }).eq('id', id).is('done_at', null).select('id')
  if (error) throw failed('note not put away', error)
  return Array.isArray(data) && data.length === 1
}
