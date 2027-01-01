// The shelf of the Content Studio (release TD5; the owner's direction of 31 December 2026, D1336: the adviser does the
// background work, the owner reads and approves). Work the adviser has finished, a set of questions, a note or guide, an
// explainer or the upgrade of a note, is laid here through the adviser's door, and the owner finds it ready on the Plan tab.
//   - Only work that passes the Studio's own check is laid on the shelf, and it is checked AGAIN each time the owner opens
//     it and when he publishes it (by the Studio's own publishing handlers, which this file does not touch).
//   - The door may lay work down and read how it went; it can neither publish nor close anything.
//   - The owner publishes it, or sends it back with a line of his own, which the adviser reads. The text of a closed
//     piece of work is not kept: a published one stands on the site, one sent back is made anew.
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { MAX_ANSWER_CHARS } from './config'
import { studioForTheDoor } from './http'
import { normaliseNoteId } from './note'
import { WORDING } from './wording'

export const SHELF_KINDS = ['questions', 'document', 'explainer', 'upgrade'] as const
export type ShelfKind = (typeof SHELF_KINDS)[number]
/** How many may wait at a time, and how long the owner's line may be. */
export const SHELF_LIMITS = { waiting: 30, line: 500 } as const
export interface ShelfRow { id: string; kind: ShelfKind; title: string; score: number; madeAt: string }
const LIST = 'id, kind, title, score, state, line, created_at, closed_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const no = (status: number, error: string, more: Row = {}) => reply({ error, ...more }, status)
const shelf = () => getServerSupabase('admin').from('studio_shelf')
const ask = (body: unknown) => new NextRequest('http://studio.invalid/shelf', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })

/** The Studio's own check of a piece of work, asked as for an answer that was pasted. */
async function checkOf(kind: ShelfKind, choices: Row, answer: string): Promise<{ status: number; body: Row }> {
  const res = await studioForTheDoor(ask({ ...choices, door: 'copy', answer, mode: kind })), body: unknown = await res.json()
  return { status: res.status, body: isRecord(body) ? body : {} }
}
/** What stands against publishing a checked piece of work, or none. */
function against(kind: ShelfKind, body: Row): string[] {
  const card = isRecord(body.card) ? body.card : {}, said = Array.isArray(card.problems) ? card.problems.map(p => str(isRecord(p) ? p.message : '')).filter(m => m !== '') : []
  const last = str(body.publishProblem)
  if (card.ok === true && last === '' && (kind === 'questions' ? body.publish !== null && body.publish !== undefined : body.ready === true)) return []
  return said.length > 0 || last !== '' ? [...said, ...(last !== '' ? [last] : [])] : [WORDING.notPublishable]
}
/** The name it has on the shelf: the page's title; for a set of questions, the title of the note it belongs to. And what the note of a
 *  set says against another one (CW1): a note has one set, so a second could never be published. */
async function placeOf(kind: ShelfKind, choices: Row, body: Row): Promise<{ title: string; taken: string[] }> {
  if (kind !== 'questions') return { title: str(isRecord(body.preview) ? body.preview.title : '').trim(), taken: [] }
  const res = await studioForTheDoor(ask({ mode: 'find', noteId: choices.noteId })), found: unknown = await res.json(), note = isRecord(found) && isRecord(found.note) ? found.note : {}
  return { title: str(note.title).trim(), taken: str(note.setMessage) === '' ? [] : [str(note.setMessage)] }
}
/** CW3: a set is checked against its note as the note stands, so a better version of a note waits until the set that waits for the same note is out. */
async function setFirst(kind: ShelfKind, choices: Row): Promise<string | null> {
  if (kind !== 'upgrade') return null
  const { data, error } = await shelf().select('id').eq('state', 'waiting').eq('kind', 'questions').eq('ask->>noteId', str(choices.noteId)).limit(1)
  if (error) throw failed('sets not read', error)
  return Array.isArray(data) && data.length > 0 ? WORDING.shelfSetFirst : null
}
async function guarded(run: () => Promise<NextResponse>): Promise<NextResponse> {
  try { return await run() } catch (error) {
    console.error('[studio shelf] request failed:', errorCode(error))
    reportServerError('admin studio shelf request failed', error, { area: 'admin' })
    return no(500, WORDING.somethingWrong)
  }
}
const failed = (what: string, error: unknown) => Object.assign(new Error(`studio shelf: ${what}`), { code: errorCode(error) })

/** The adviser's door: how the work on the shelf went (GET), and laying a finished piece of work down (POST). */
export async function shelfForTheDoor(req: NextRequest): Promise<NextResponse> {
  return guarded(async () => {
    if (req.method === 'GET') {
      const { data, error } = await shelf().select(LIST).order('created_at', { ascending: false }).limit(100)
      if (error) throw failed('list not read', error)
      return reply({ work: ((data ?? []) as Row[]).map(r => ({ id: r.id, kind: r.kind, title: r.title, score: r.score, state: r.state, line: r.line, madeAt: r.created_at, closedAt: r.closed_at })) })
    }
    const body = await req.json() as Row, kind = SHELF_KINDS.find(k => k === body.kind), choices = body.ask, answer = body.answer
    if (!kind || !isRecord(choices) || ['mode', 'kind', 'door', 'answer'].some(k => k in choices) || typeof answer !== 'string' || answer.trim() === '' || answer.length > MAX_ANSWER_CHARS) return no(400, WORDING.somethingWrong)
    const checked = await checkOf(kind, choices, answer)
    if (checked.status !== 200) return reply(checked.body, checked.status)
    const problems = against(kind, checked.body)
    if (problems.length > 0) return no(409, WORDING.shelfNotReady, { problems })
    // CW4: a note's id is kept in its one true spelling, so two pieces for one note are always seen to be for one note.
    const noteId = normaliseNoteId(choices.noteId), kept = noteId === null ? choices : { ...choices, noteId }
    const { title, taken } = await placeOf(kind, kept, checked.body), score = Number((checked.body.card as Row).score)
    if (taken.length > 0) return no(409, WORDING.shelfNotReady, { problems: taken })
    if (title === '' || title.length > 300) return no(409, WORDING.shelfNotReady, { problems: [WORDING.shelfNoTitle] })
    const waiting = await shelf().select('id, kind, title').eq('state', 'waiting').limit(SHELF_LIMITS.waiting)
    if (waiting.error) throw failed('waiting not read', waiting.error)
    const rows = (waiting.data ?? []) as Row[]
    if (rows.some(r => r.kind === kind && r.title === title)) return no(409, WORDING.shelfThere)
    if (rows.length >= SHELF_LIMITS.waiting) return no(409, WORDING.shelfFull)
    const { data, error } = await shelf().insert({ kind, title, ask: kept, answer, score: Number.isFinite(score) ? Math.round(score) : 0 }).select('id').single()
    if (error || !data) throw failed('not laid down', error)
    return reply({ id: (data as Row).id, title, state: 'waiting' }, 201)
  })
}

/** The owner's side: what waits; one piece of work with its check as it stands now; closing it. */
export async function handleShelf(req: NextRequest): Promise<NextResponse> {
  if (!(await isAuthenticated(req))) return signedOutResponse()
  return guarded(async () => {
    if (req.method === 'GET') {
      const id = req.nextUrl.searchParams.get('id')
      if (id === null) {
        const { data, error } = await shelf().select(LIST).eq('state', 'waiting').order('created_at', { ascending: true }).limit(SHELF_LIMITS.waiting)
        if (error) throw failed('list not read', error)
        return reply({ work: ((data ?? []) as Row[]).map((r): ShelfRow => ({ id: str(r.id), kind: r.kind as ShelfKind, title: str(r.title), score: Number(r.score), madeAt: str(r.created_at) })) })
      }
      if (!UUID.test(id)) return no(404, WORDING.shelfGone)
      const { data, error } = await shelf().select('id, kind, title, ask, answer, state').eq('id', id).limit(1).maybeSingle()
      if (error) throw failed('work not read', error)
      const row = data as Row | null, kind = SHELF_KINDS.find(k => k === row?.kind)
      if (!row || !kind || row.state !== 'waiting' || !isRecord(row.ask)) return no(404, WORDING.shelfGone)
      const checked = await checkOf(kind, row.ask, str(row.answer))
      return reply({ id, kind, title: row.title, ask: row.ask, answer: row.answer, first: await setFirst(kind, row.ask), ...(checked.status === 200 ? { check: checked.body, against: [...against(kind, checked.body), ...(await placeOf(kind, row.ask, checked.body)).taken] } : { check: null, against: [str(checked.body.error) || WORDING.somethingWrong] }) })
    }
    const raw = await req.text()
    let body: unknown = null
    if (raw.length <= 10_000) try { body = JSON.parse(raw) } catch { body = null }
    if (!isRecord(body) || typeof body.id !== 'string' || !UUID.test(body.id)) return no(400, WORDING.somethingWrong)
    const names = Object.keys(body).sort().join(), line = str(body.line).replace(/\s+/g, ' ').trim()
    if (!(body.action === 'published' && names === 'action,id') && !(body.action === 'back' && names === 'action,id,line')) return no(400, WORDING.somethingWrong)
    if (body.action === 'back' && (line.length < 3 || line.length > SHELF_LIMITS.line)) return no(400, WORDING.shelfLineNeeded)
    // A closed piece of work keeps its name, its day and the owner's line; its text goes.
    const { data, error } = await shelf().update({ state: body.action === 'back' ? 'back' : 'published', line: body.action === 'back' ? line : null, answer: '', closed_at: new Date().toISOString() }).eq('id', body.id).eq('state', 'waiting').select('id')
    if (error) throw failed('not closed', error)
    if (!Array.isArray(data) || data.length !== 1) return no(409, WORDING.shelfGone)
    return reply({ success: true })
  })
}
