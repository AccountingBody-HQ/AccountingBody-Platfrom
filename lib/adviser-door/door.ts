// The adviser's door (release TD1A; the owner's decisions D1336 and D1340; the design is ab-control
// prework/s87/part1/td1/STUDY-TD1.md with BUILD-TD1A.md, "the road changed"). The adviser hands in a lesson's written
// answer WITHOUT any public address: it puts a request into our private post box, and the site itself fetches it.
//   - CLOSED until the owner opens it with his own sign-in (public.adviser_door); closed, a run reads the switch and
//     asks nobody anything;
//   - open, a run (the host's own timetable, every two minutes) reads the requests that have no answer yet from the
//     post box with the key the site already holds for it (lib/adviser-door/box.ts), at most DOOR_LIMITS.run a run;
//   - FOUR acts and no other, each built here from checked fields and given to the Course Planner's own lessons tool:
//     read the stage, open the NEXT lesson's making, its prompt, hand in an answer (which passes the planner's own gate
//     and is saved as a DRAFT). Never the paid AI ("step"), never "again", "correct", "remove", "clear" or "cancel";
//   - every request is WRITTEN DOWN FIRST (public.adviser_acts; a request's name stands once), then done, then answered
//     in the post box beside the request;
//   - at most DOOR_LIMITS.hour acts an hour and DOOR_LIMITS.day a day.
// WHO MAY ASK: whoever may write to the main branch of the private post box; that is why the acts are narrow, drafts
// only, written down and shown to the owner, who holds the switch. No person's data passes: course material only.
// The text of an answer is not kept in the record, only its fingerprint.
import { NextRequest, NextResponse } from 'next/server'
import { MAX_ANSWER_CHARS } from '@/lib/content-studio/config'
import { lessonsForTheDoor } from '@/lib/course-lessons/http'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { openRequests, requestText, writeAnswer } from './box'

export const DOOR_ACTS = ['lessons.read', 'lessons.start', 'lessons.prompt', 'lessons.answer'] as const
export type DoorAct = typeof DOOR_ACTS[number]
export const DOOR_LIMITS = { hour: 30, day: 200, run: 3 } as const
export const DOOR_WORDING = {
  form: 'The request has not the form the door takes: one act of its list, with that act\'s own fields and no other.',
  tooMany: (hour: boolean) => `The door has taken its ${hour ? `${DOOR_LIMITS.hour} acts of an hour` : `${DOOR_LIMITS.day} acts of a day`}. Nothing was done. Try again later.`,
  used: 'A request of this name was taken already. Nothing was done a second time; its outcome stands in the record of acts.',
  notWritten: 'The act could not be written down, so it was not done.',
} as const
const FIELDS: Readonly<Record<DoorAct, readonly string[]>> = { 'lessons.read': ['act', 'course'], 'lessons.start': ['act', 'course', 'key'], 'lessons.prompt': ['act', 'course', 'job'], 'lessons.answer': ['act', 'course', 'job', 'text'] }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, KEY = /^[a-z0-9]{1,20}$/
type Row = Record<string, unknown>

export interface DoorRequest { act: DoorAct; course: string; key: string | null; job: string | null; text: string | null }
/** The request as the door takes it, or null: exactly the act's own fields, each of its own form. */
export function doorRequestOf(value: unknown): DoorRequest | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const v = value as Row, act = DOOR_ACTS.find(a => a === v.act)
  if (!act) return null
  const names = Object.keys(v), wanted = FIELDS[act]
  if (names.length !== wanted.length || !wanted.every(n => names.includes(n))) return null
  if (typeof v.course !== 'string' || !UUID.test(v.course)) return null
  if (wanted.includes('key') && (typeof v.key !== 'string' || !KEY.test(v.key))) return null
  if (wanted.includes('job') && (typeof v.job !== 'string' || !UUID.test(v.job))) return null
  if (wanted.includes('text') && (typeof v.text !== 'string' || v.text.trim() === '' || v.text.length > MAX_ANSWER_CHARS)) return null
  return { act, course: v.course, key: wanted.includes('key') ? v.key as string : null, job: wanted.includes('job') ? v.job as string : null, text: wanted.includes('text') ? v.text as string : null }
}
/** What the lessons tool is asked, built from the checked fields alone: the action is fixed by the act and is never the caller's word. */
export function lessonsRequestOf(r: DoorRequest): NextRequest {
  const at = 'http://door.invalid/lessons'
  if (r.act === 'lessons.read') return new NextRequest(`${at}?course=${r.course}`, { method: 'GET' })
  const body = r.act === 'lessons.start' ? { courseId: r.course, action: 'start', key: r.key } : r.act === 'lessons.prompt' ? { courseId: r.course, action: 'prompt', job: r.job } : { courseId: r.course, action: 'answer', job: r.job, text: r.text }
  return new NextRequest(at, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
}
async function sha256(text: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join('')
}
export interface DoorDeps { now: () => number; lessons: (req: NextRequest) => Promise<NextResponse>; open: () => Promise<string[] | null>; read: (name: string) => Promise<string | null>; write: (name: string, answer: unknown) => Promise<boolean> }
const LIVE: DoorDeps = { now: () => Date.now(), lessons: lessonsForTheDoor, open: () => openRequests(), read: name => requestText(name), write: (name, answer) => writeAnswer(name, answer) }
export interface DoorRun { open: boolean; found: number | null; done: { name: string; outcome: string }[] }

/** One run of the door: nothing when it is closed; else the first requests without an answer, one after another. */
export async function runDoor(deps: DoorDeps = LIVE): Promise<DoorRun> {
  const db = getServerSupabase('cron')
  // 1. The owner's switch. A door that cannot be read is a closed door; a closed door asks nobody anything.
  const door = await db.from('adviser_door').select('open').eq('id', 1).maybeSingle()
  if (door.error) reportServerError('adviser door switch not read', door.error, { area: 'cron', code: errorCode(door.error) })
  if ((door.data as Row | null)?.open !== true) return { open: false, found: null, done: [] }
  // 2. The requests that wait.
  const names = await deps.open()
  if (names === null) return { open: true, found: null, done: [] }
  const done: DoorRun['done'] = []
  for (const name of names.slice(0, DOOR_LIMITS.run)) done.push({ name, outcome: await oneRequest(name, deps) })
  return { open: true, found: names.length, done }
}

/** One request: read, written down FIRST (its name may stand once), done by the Course Planner's own tool, answered beside the request. */
async function oneRequest(name: string, deps: DoorDeps): Promise<string> {
  const db = getServerSupabase('cron')
  const text = await deps.read(name)
  if (text === null) return 'not read'                                    // it waits for the next run
  let asked: DoorRequest | null = null
  try { asked = text === '' ? null : doorRequestOf(JSON.parse(text)) } catch { asked = null }
  const since = (ms: number) => new Date(deps.now() - ms).toISOString()
  const count = async (ms: number) => { const r = await db.from('adviser_acts').select('id', { count: 'exact', head: true }).gte('at', since(ms)); return r.error ? null : r.count ?? 0 }
  const hour = await count(3_600_000), day = await count(86_400_000)
  if (hour === null || day === null) { reportServerError('adviser door acts not counted', new Error('the record of acts could not be counted'), { area: 'cron' }); return 'not counted' }
  const refusal = asked === null ? DOOR_WORDING.form : hour >= DOOR_LIMITS.hour ? DOOR_WORDING.tooMany(true) : day >= DOOR_LIMITS.day ? DOOR_WORDING.tooMany(false) : ''
  const row = {
    request: name, act: asked && refusal === '' ? asked.act : 'refused', course_id: asked?.course ?? null, lesson_key: asked?.key ?? null, outcome: refusal === '' ? 'begun' : 'refused', said: refusal === '' ? null : refusal,
    answer_sha: asked?.text ? await sha256(asked.text) : null, answer_chars: asked?.text ? asked.text.length : null,
  }
  const written = await db.from('adviser_acts').insert(row).select('id').single()
  if (written.error || !written.data) {
    // The name stands already: an earlier run did it and could not write its answer. It is never done twice.
    if (written.error && errorCode(written.error) === '23505') { await deps.write(name, { error: DOOR_WORDING.used }); return 'taken already' }
    reportServerError('adviser door act not written', written.error ?? new Error('no row'), { area: 'cron' })
    return 'not written'                                                  // not done; it waits for the next run
  }
  if (asked === null || refusal !== '') { await deps.write(name, { outcome: 'refused', error: refusal }); return 'refused' }
  const id = String((written.data as Row).id)
  let status = 500, body: Row = {}
  try {
    const res = await deps.lessons(lessonsRequestOf(asked)); status = res.status
    const read: unknown = await res.json().catch(() => ({})); body = typeof read === 'object' && read !== null && !Array.isArray(read) ? read as Row : {}
  } catch (error) { reportServerError('adviser door act failed', error, { area: 'cron' }) }
  const problems = Array.isArray(body.problems) ? body.problems.filter((p): p is string => typeof p === 'string') : []
  const outcome = status >= 500 ? 'failed' : status >= 400 || problems.length > 0 ? 'refused' : 'done'
  const said = (typeof body.error === 'string' ? body.error : problems[0] ?? (typeof body.state === 'string' ? body.state : '')).slice(0, 600)
  const closed = await db.from('adviser_acts').update({ outcome, said: said === '' ? null : said }).eq('id', id)
  if (closed.error) reportServerError('adviser door outcome not written', closed.error, { area: 'cron', code: errorCode(closed.error) })
  await deps.write(name, { act: asked.act, outcome, status, body })
  return outcome
}
