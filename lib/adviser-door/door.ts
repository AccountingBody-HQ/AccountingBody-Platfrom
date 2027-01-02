// The adviser's door (release TD1A; the owner's decisions D1336 and D1340; the design is ab-control
// prework/s87/part1/td1/STUDY-TD1.md with BUILD-TD1A.md, "the road changed"). The adviser hands in a lesson's written
// answer WITHOUT any public address: it puts a request into our private post box, and the site itself fetches it.
//   - CLOSED until the owner opens it with his own sign-in (public.adviser_door); closed, a run reads the switch and
//     asks nobody anything;
//   - open, a run (the host's own timetable, every two minutes) reads the requests that have no answer yet from the
//     post box with the key the site already holds for it (lib/adviser-door/box.ts), at most DOOR_LIMITS.run a run;
//   - the acts of the list ACTS and no other, each built here from checked fields and given to the Course Planner's own
//     tools. LESSONS: read the stage or one lesson, open the NEXT lesson's making, its prompt, hand in an answer, correct
//     the words of one part. TD2: the ASSESSMENTS: the same, and making a draft set again; the CHECKS: the same, and
//     which chapters are to go out first (without that no check of a part can be made). All of it passes the planner's
//     own gates and is saved as a DRAFT. Never the paid AI ("step"); never "sign", "publish", "unpublish", "withdraw",
//     "remove", "clear" or "cancel" (a making that has gone stale is closed by its tool itself, as on the screen);
//     TD3: the NEWS DESK, for a DRAFT alone: read, its prompt, save a new draft, change a draft's words, its facts check.
//     Never "publish", "correct", "declare", "withdraw" or "remove", and no check of a published item;
//     TD4: the CONTENT STUDIO, to READ alone: its plan, a search, a note's facts, a prompt, the check of an answer (nothing is kept);
//     TD5: and laying a FINISHED piece of work, which that check has passed, on the owner's shelf, and reading how it went. He publishes it or sends it back;
//     DS1: the ADVISER'S DESK (lib/adviser-desk/desk.ts): what waits in the team's area as numbers, one employer's listing without
//     its sender, a written check beside it, and approving a genuine one, which needs a SECOND switch of the owner;
//     DS2: the open screens read by named columns, numbers of the others, and a recommendation left for the owner;
//   - every request is WRITTEN DOWN FIRST (public.adviser_acts; a request's name stands once), then done, then answered
//     in the post box beside the request;
//   - at most DOOR_LIMITS.hour acts an hour and DOOR_LIMITS.day a day.
// WHO MAY ASK: whoever may write to the main branch of the private post box; that is why the acts are narrow, drafts
// only but for the one approval of DS1, written down and shown to the owner, who holds both switches. Nothing of a person
// passes: of what people sent us only numbers, and a listing without its sender (lib/adviser-desk/access.ts holds the list,
// screen by screen). The answers about listings are sealed for the adviser alone (lib/adviser-desk/seal.ts).
// The text of an answer is not kept in the record, only its fingerprint.
import { NextRequest, NextResponse } from 'next/server'
import { deskForTheDoor, isArea, isChecked, VERDICTS, DESK_LIMITS } from '@/lib/adviser-desk/desk'
import { NOTE_LIMITS } from '@/lib/adviser-desk/notes'
import { isSealKey, sealFor } from '@/lib/adviser-desk/seal'
import { MAX_ANSWER_CHARS } from '@/lib/content-studio/config'
import { studioForTheDoor } from '@/lib/content-studio/http'
import { shelfForTheDoor } from '@/lib/content-studio/shelf'
import { assessmentsForTheDoor } from '@/lib/course-assessments/http'
import { lessonsForTheDoor } from '@/lib/course-lessons/http'
import { qualityForTheDoor } from '@/lib/course-quality/http'
import { getAdminPath } from '@/lib/middleware-logic'
import { handleNewsDesk } from '@/lib/news-desk/http'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { openRequests, requestText, writeAnswer } from './box'

/** TD2: the three tools of the Course Planner the door may ask, each by its own way past the sign-in check. TD3: and the News desk, for its DRAFTS alone. TD4: and the Content Studio, to READ alone. TD5: and its shelf, where finished work waits for the owner. DS1: and the adviser's desk. */
export type DoorTool = 'lessons' | 'assessments' | 'quality' | 'news' | 'studio' | 'shelf' | 'desk'
type FieldName = 'key' | 'job' | 'text' | 'check' | 'section' | 'block' | 'was' | 'now' | 'chapters' | 'id' | 'mark' | 'item' | 'answer' | 'of' | 'title' | 'summary' | 'texts' | 'group' | 'offset' | 'q' | 'what' | 'noteId' | 'kind' | 'ask' | 'seal' | 'verdict' | 'reason' | 'checked' | 'area' | 'find' | 'line'
/** Every act: the tool it asks, the action it is (null: the tool is only read), the request's own fields beside "act" (and "course", which a news item and the Studio have not), and what is added that the caller never says. */
const ACTS = {
  'lessons.read': { tool: 'lessons', action: null, fields: [] },
  'lessons.text': { tool: 'lessons', action: null, fields: ['key'] },
  'lessons.start': { tool: 'lessons', action: 'start', fields: ['key'] },
  'lessons.prompt': { tool: 'lessons', action: 'prompt', fields: ['job'] },
  'lessons.answer': { tool: 'lessons', action: 'answer', fields: ['job', 'text'] },
  'lessons.correct': { tool: 'lessons', action: 'correct', fields: ['key', 'section', 'block', 'was', 'now'] },
  'assessments.read': { tool: 'assessments', action: null, fields: [] },
  'assessments.text': { tool: 'assessments', action: null, fields: ['key'] },
  'assessments.start': { tool: 'assessments', action: 'start', fields: ['key'] },
  'assessments.again': { tool: 'assessments', action: 'start', fields: ['key'], more: { again: true } },
  'assessments.prompt': { tool: 'assessments', action: 'prompt', fields: ['job'] },
  'assessments.answer': { tool: 'assessments', action: 'answer', fields: ['job', 'text'] },
  'quality.read': { tool: 'quality', action: null, fields: [] },
  'quality.part': { tool: 'quality', action: 'part', fields: ['chapters'] },
  'quality.start': { tool: 'quality', action: 'start', fields: ['check', 'key'] },
  'quality.prompt': { tool: 'quality', action: 'prompt', fields: ['job'] },
  'quality.answer': { tool: 'quality', action: 'answer', fields: ['job', 'text'] },
  'news.read': { tool: 'news', action: null, fields: [] },
  'news.text': { tool: 'news', action: null, fields: ['id'] },
  'news.prompt': { tool: 'news', action: 'prompt', fields: ['item'] },
  'news.save': { tool: 'news', action: 'save', fields: ['item', 'answer'], more: { door: 'copy' } },
  'news.edit': { tool: 'news', action: 'edit', fields: ['id', 'mark', 'title', 'summary', 'texts'] },
  'news.checkprompt': { tool: 'news', action: 'facts-prompt', fields: ['id', 'mark'] },
  'news.checksave': { tool: 'news', action: 'facts-save', fields: ['id', 'mark', 'answer', 'of'], more: { door: 'copy' } },
  'studio.plan': { tool: 'studio', action: null, fields: [] },
  'studio.list': { tool: 'studio', action: null, fields: ['group', 'offset'] },
  'studio.search': { tool: 'studio', action: null, fields: ['q', 'offset'] },
  'studio.lookup': { tool: 'studio', action: 'search', fields: ['what'], more: { kinds: 'notes-and-lessons' } },
  'studio.note': { tool: 'studio', action: 'find', fields: ['noteId'] },
  'studio.news': { tool: 'studio', action: 'film-news', fields: [] },
  'studio.prompt': { tool: 'studio', action: 'the kind', fields: ['kind', 'ask'] },
  'studio.check': { tool: 'studio', action: 'the kind', fields: ['kind', 'ask', 'answer'], more: { door: 'copy' } },
  'studio.shelf': { tool: 'shelf', action: null, fields: [] },
  'studio.keep': { tool: 'shelf', action: 'keep', fields: ['kind', 'ask', 'answer'] },
  'desk.read': { tool: 'desk', action: 'read', fields: ['seal'] },
  'desk.listing': { tool: 'desk', action: 'listing', fields: ['id', 'seal'] },
  'desk.advise': { tool: 'desk', action: 'advise', fields: ['id', 'mark', 'verdict', 'reason', 'checked'] },
  'desk.approve': { tool: 'desk', action: 'approve', fields: ['id', 'mark'] },
  'desk.totals': { tool: 'desk', action: 'totals', fields: ['seal'] },
  'desk.list': { tool: 'desk', action: 'list', fields: ['area', 'offset', 'find', 'seal'] },
  'desk.item': { tool: 'desk', action: 'item', fields: ['area', 'id', 'seal'] },
  'desk.note': { tool: 'desk', action: 'note', fields: ['area', 'id', 'line'] },
  'desk.notes': { tool: 'desk', action: 'notes', fields: ['seal'] },
} as const satisfies Record<string, { tool: DoorTool; action: string | null; fields: readonly FieldName[]; more?: Record<string, unknown> }>
export type DoorAct = keyof typeof ACTS
export const DOOR_ACTS = Object.keys(ACTS) as readonly DoorAct[]
export const DOOR_LIMITS = { hour: 60, day: 300, run: 3, unread: 10, startMs: 90_000, inHandMs: 600_000 } as const
export const DOOR_WORDING = {
  form: 'The request has not the form the door takes: one act of its list, with that act\'s own fields and no other.',
  brokenOff: 'An act of this name was begun and broken off: it is not known whether it was done. Read the course again, then ask under a new name.',
  used: 'A request of this name was taken already. Nothing was done a second time; its outcome stands in the record of acts.',
  notWritten: 'The act could not be written down, so it was not done.',
  notSealed: 'The answer could not be sealed with the key of this request, so it is not given. Ask again with another key.',
  draftOnly: 'The door changes a draft of the News desk only. This item is published or withdrawn: what happens to it is the owner\'s, on the desk.',
} as const
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, KEY = /^[a-z0-9]{1,20}$/
type Row = Record<string, unknown>

/** The texts of one part of a lesson by their places, as the lessons tool's "correct" takes them: plain texts only. */
const isTexts = (v: unknown): v is Record<string, string> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const all = Object.entries(v)
  return all.length > 0 && all.length <= 400 && all.every(([k, t]) => /^[a-z]{1,20}(\.[0-9]{1,3}(\.([0-9]{1,3}|[a-z]{1,20}))?)?$/.test(k) && typeof t === 'string' && t.length <= 4000)
}
/** The form of each field. Nothing is passed on that is not of its form. */
const FORM: Readonly<Record<FieldName, (v: unknown) => boolean>> = {
  key: v => typeof v === 'string' && KEY.test(v),
  job: v => typeof v === 'string' && UUID.test(v),
  text: v => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_ANSWER_CHARS,
  check: v => v === 'claims' || v === 'academic',
  section: v => typeof v === 'string' && /^[a-z][a-z-]{0,39}$/.test(v),
  block: v => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1000,
  was: isTexts, now: isTexts,
  // How many chapters are to go out next; the number of all of them is the whole course (CW7). Choosing signs and publishes nothing.
  chapters: v => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 100,
  id: v => typeof v === 'string' && UUID.test(v),
  mark: v => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v),
  of: v => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v),
  answer: v => typeof v === 'string' && v.trim() !== '' && v.length <= MAX_ANSWER_CHARS,
  title: v => typeof v === 'string' && v.trim() !== '' && v.length <= 400, summary: v => typeof v === 'string' && v.trim() !== '' && v.length <= 1000,
  group: v => v === 1 || v === 2, offset: v => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000,
  q: v => typeof v === 'string' && v.trim() !== '' && v.length <= 200, what: v => typeof v === 'string' && v.trim() !== '' && v.length <= 300,
  noteId: v => typeof v === 'string' && v.trim() !== '' && v.length <= 300,
  kind: v => typeof v === 'string' && ['questions', 'document', 'explainer', 'upgrade', 'video', 'film'].includes(v),
  // The Studio reads the choices of a piece of work itself and refuses a field it does not know; what it is asked to do is never among them.
  ask: v => typeof v === 'object' && v !== null && !Array.isArray(v) && JSON.stringify(v).length <= 20_000 && !['mode', 'kind', 'door', 'answer'].some(k => k in v),
  // The desk reads the item and the boxes itself, and refuses a field it does not know.
  item: v => typeof v === 'object' && v !== null && !Array.isArray(v) && JSON.stringify(v).length <= 200_000,
  seal: isSealKey,
  verdict: v => VERDICTS.some(x => x === v),
  reason: v => typeof v === 'string' && v.trim().length >= 10 && v.length <= DESK_LIMITS.reason,
  checked: isChecked,
  area: isArea,
  find: v => typeof v === 'string' && v.length <= 100,
  line: v => typeof v === 'string' && v.trim().length >= 10 && v.length <= NOTE_LIMITS.line,
  texts: v => Array.isArray(v) && v.length > 0 && v.length <= 600 && v.every(t => typeof t === 'object' && t !== null && Object.keys(t).sort().join() === 'at,text' && typeof t.at === 'string' && /^[a-z-]{1,40}(\.[a-z0-9]{1,8}){1,3}$/.test(t.at) && typeof t.text === 'string' && t.text.length <= 4000),
}
export interface DoorRequest { act: DoorAct; /** null: an act of the News desk, the Studio or the adviser's desk. */ course: string | null; fields: Partial<Record<FieldName, unknown>> }
/** The request as the door takes it, or null: exactly the act's own fields, each of its own form. */
export function doorRequestOf(value: unknown): DoorRequest | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const v = value as Row, act = DOOR_ACTS.find(a => a === v.act)
  if (!act) return null
  const own: readonly FieldName[] = ACTS[act].fields, names = Object.keys(v)
  const free = ['news', 'studio', 'shelf', 'desk'].includes(ACTS[act].tool)
  if (names.length !== own.length + (free ? 1 : 2) || !own.every(n => names.includes(n))) return null
  if (!(free || (typeof v.course === 'string' && UUID.test(v.course))) || !own.every(n => FORM[n](v[n]))) return null
  return { act, course: free ? null : String(v.course), fields: Object.fromEntries(own.map(n => [n, v[n]])) }
}
/** What the tool is asked, built from the checked fields alone: the tool and the action are fixed by the act and are never the caller's word. */
export function toolRequestOf(r: DoorRequest): { tool: DoorTool; req: NextRequest } {
  const a: { tool: DoorTool; action: string | null; more?: Record<string, unknown> } = ACTS[r.act], at = `http://door.invalid/${a.tool}`
  if (a.tool === 'news') return { tool: a.tool, req: a.action === null ? new NextRequest(`${at}${typeof r.fields.id === 'string' ? `?id=${r.fields.id}` : ''}`, { method: 'GET' }) : new NextRequest(at, { method: 'POST', body: JSON.stringify({ ...r.fields, ...a.more, action: a.action }), headers: { 'Content-Type': 'application/json' } }) }
  if (a.tool === 'desk') return { tool: a.tool, req: new NextRequest(at, { method: 'POST', body: JSON.stringify({ ...r.fields, action: a.action }), headers: { 'Content-Type': 'application/json' } }) }
  // The shelf has one thing to take and one to tell: what is laid down goes as it is, each field of its form.
  if (a.tool === 'shelf') return { tool: a.tool, req: a.action === null ? new NextRequest(at, { method: 'GET' }) : new NextRequest(at, { method: 'POST', body: JSON.stringify(r.fields), headers: { 'Content-Type': 'application/json' } }) }
  if (a.tool === 'studio') {
    if (a.action === null) return { tool: a.tool, req: new NextRequest(`${at}?${new URLSearchParams(Object.entries(r.fields).map(([k, v]) => [k, String(v)]))}`, { method: 'GET' }) }
    const { kind, ask, ...rest } = r.fields
    return { tool: a.tool, req: new NextRequest(at, { method: 'POST', body: JSON.stringify({ ...(ask as Row | undefined), ...rest, ...a.more, mode: kind ?? a.action }), headers: { 'Content-Type': 'application/json' } }) }
  }
  if (a.action === null) return { tool: a.tool, req: new NextRequest(`${at}?course=${r.course}${typeof r.fields.key === 'string' ? `&key=${r.fields.key}` : ''}`, { method: 'GET' }) }
  return { tool: a.tool, req: new NextRequest(at, { method: 'POST', body: JSON.stringify({ ...r.fields, ...a.more, courseId: r.course, action: a.action }), headers: { 'Content-Type': 'application/json' } }) }
}
/** The text a request hands in, for its fingerprint and its length: an answer, or the new words of a correction. null when it hands in none. */
export const handedIn = (r: DoorRequest): string | null => (typeof r.fields.text === 'string' ? r.fields.text : typeof r.fields.answer === 'string' ? r.fields.answer : r.fields.now !== undefined ? JSON.stringify(r.fields.now) : r.fields.texts !== undefined ? JSON.stringify(r.fields.texts) : null)
async function sha256(text: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join('')
}
export interface DoorDeps { now: () => number; tools: Readonly<Record<DoorTool, (req: NextRequest) => Promise<NextResponse>>>; open: () => Promise<string[] | null>; read: (name: string) => Promise<string | null>; write: (name: string, answer: unknown) => Promise<boolean> }
/** TD3: the News desk for the door. An act on a kept item is done on a DRAFT alone: the item is read first, and a published or withdrawn one is the owner's (the desk itself would also take a new check of a published item). */
export async function newsDrafts(req: NextRequest, desk: (r: NextRequest) => Promise<NextResponse> = handleNewsDesk): Promise<NextResponse> {
  if (req.method === 'GET') return desk(req)
  const body = await req.clone().json() as Row
  if ('id' in body) {
    const found = await desk(new NextRequest(`http://door.invalid/news?id=${String(body.id)}`, { method: 'GET' }))
    if (found.status !== 200) return found
    const item = ((await found.json()) as Row).item as Row | null
    if (item?.status !== 'draft') return NextResponse.json({ error: DOOR_WORDING.draftOnly }, { status: 409 })
  }
  return desk(req)
}
const LIVE: DoorDeps = { now: () => Date.now(), tools: { lessons: lessonsForTheDoor, assessments: assessmentsForTheDoor, quality: qualityForTheDoor, news: newsDrafts, studio: studioForTheDoor, shelf: shelfForTheDoor, desk: deskForTheDoor }, open: () => openRequests(), read: name => requestText(name), write: (name, answer) => writeAnswer(name, answer) }
export interface DoorRun { open: boolean; found: number | null; done: { name: string; outcome: string }[] }

/**
 * One run of the door: nothing when it is closed; else the requests without an answer, one after another, at most
 * DOOR_LIMITS.run of them done. TD1C: the switch is read again before each request; no request is begun once the run has
 * used DOOR_LIMITS.startMs, so that one begun has the rest of the route's time; over the limit of an hour or a day the
 * requests WAIT (none is used up); one that cannot be read now does not hold up the ones behind it.
 */
export async function runDoor(deps: DoorDeps = LIVE): Promise<DoorRun> {
  const begun = deps.now()
  if (!(await isOpen())) return { open: false, found: null, done: [] }
  const names = await deps.open()
  if (names === null) return { open: true, found: null, done: [] }
  const done: DoorRun['done'] = []
  let taken = 0, unread = 0
  for (const name of names) {
    if (taken >= DOOR_LIMITS.run || unread >= DOOR_LIMITS.unread || deps.now() - begun >= DOOR_LIMITS.startMs) break
    if (done.length > 0 && !(await isOpen())) break
    const outcome = await oneRequest(name, deps)
    done.push({ name, outcome })
    if (outcome === 'over the limit' || outcome === 'not counted' || outcome === 'not written') break     // the same would meet the next one
    if (outcome === 'not read' || outcome === 'in hand') unread += 1; else taken += 1
  }
  return { open: true, found: names.length, done }
}
/** The owner's switch. A door that cannot be read is a closed door; a closed door asks nobody anything. */
async function isOpen(): Promise<boolean> {
  const door = await getServerSupabase('cron').from('adviser_door').select('open').eq('id', 1).maybeSingle()
  if (door.error) reportServerError('adviser door switch not read', door.error, { area: 'cron', code: errorCode(door.error) })
  return (door.data as Row | null)?.open === true
}
/** What the record of acts keeps of a sentence: the checks quote short pieces of the handed-in text between double marks; the record keeps none of them (TD1C). */
export const unquoted = (said: string): string => said.replace(/"[^\n]*"|\u201c[^\n]*\u201d/g, '"…"').slice(0, 600)

/** FS1 (TD2's reading): what the checks tool says of a sign-off names the person who signed. The post box is told only whether one is in force; no person's name goes there. TD3: nor the interest a signer declared on a news item. */
export function withoutSigner(body: Row): Row {
  if (typeof body.item === 'object' && body.item !== null && !Array.isArray(body.item)) return { ...body, item: Object.fromEntries(Object.entries(body.item).filter(([k]) => k !== 'interest')) }
  if (!('signoff' in body)) return body
  const s = body.signoff
  return { ...body, signoff: typeof s === 'object' && s !== null ? { current: (s as Row).current === true } : null }
}

/** TD4: the address of the team's area never goes into the post box, whichever tool's reply names it. */
export function withoutTeamAddress(body: Row): Row {
  const at = getAdminPath()
  return at === '' ? body : JSON.parse(JSON.stringify(body).split(`/${at}`).join('/[team]')) as Row
}

/** The request's name stands in the record already: another run has it in hand, or an earlier one did it and its answer did not reach the post box. It is never done twice. */
async function stoodAlready(name: string, deps: DoorDeps): Promise<string> {
  const found = await getServerSupabase('cron').from('adviser_acts').select('at, act, outcome, said').eq('request', name).maybeSingle()
  const row = found.data as Row | null
  if (found.error || !row) { reportServerError('adviser door act not read', found.error ?? new Error('no row'), { area: 'cron' }); return 'not read' }
  const at = Date.parse(String(row.at))
  // A run lasts five minutes at most: a younger act may still be on its way, and its own answer is the one to have.
  if (Number.isFinite(at) && deps.now() - at < DOOR_LIMITS.inHandMs) return 'in hand'
  const outcome = String(row.outcome)
  await deps.write(name, withoutTeamAddress({ act: row.act, outcome: outcome === 'begun' ? 'broken off' : outcome, said: row.said ?? null, error: outcome === 'begun' ? DOOR_WORDING.brokenOff : DOOR_WORDING.used }))
  return 'taken already'
}

/** DS1: what the post box is given of a reply. What is about a listing goes there sealed with the request's own key, or not at all; a refusal is a sentence of ours and stays readable. */
async function tellable(name: string, asked: DoorRequest, outcome: string, body: Row): Promise<Row> {
  const seal = asked.fields.seal
  if (outcome !== 'done' || !isSealKey(seal)) return { body }
  try { return { sealed: await sealFor(seal, name, body) } } catch (error) { reportServerError('adviser door answer not sealed', error, { area: 'cron' }); return { error: DOOR_WORDING.notSealed } }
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
  if (hour >= DOOR_LIMITS.hour || day >= DOOR_LIMITS.day) return 'over the limit'     // nothing is used up: it waits
  const handed = asked ? handedIn(asked) : null
  const row = {
    request: name, act: asked?.act ?? 'refused', course_id: asked?.course ?? null, ...(asked && ACTS[asked.act].tool === 'desk' && typeof asked.fields.id === 'string' ? { item_id: asked.fields.id } : {}), lesson_key: typeof asked?.fields.key === 'string' ? asked.fields.key : null, outcome: asked ? 'begun' : 'refused', said: asked ? null : DOOR_WORDING.form,
    answer_sha: handed === null ? null : await sha256(handed), answer_chars: handed === null ? null : handed.length,
  }
  const written = await db.from('adviser_acts').insert(row).select('id').single()
  if (written.error || !written.data) {
    if (written.error && errorCode(written.error) === '23505') return stoodAlready(name, deps)
    reportServerError('adviser door act not written', written.error ?? new Error('no row'), { area: 'cron' })
    return 'not written'                                                  // not done; it waits for the next run
  }
  if (asked === null) { await deps.write(name, { outcome: 'refused', error: DOOR_WORDING.form }); return 'refused' }
  const id = String((written.data as Row).id)
  let status = 500, body: Row = {}
  try {
    const asks = toolRequestOf(asked), res = await deps.tools[asks.tool](asks.req); status = res.status
    const read: unknown = await res.json().catch(() => ({})); body = typeof read === 'object' && read !== null && !Array.isArray(read) ? read as Row : {}
  } catch (error) { reportServerError('adviser door act failed', error, { area: 'cron' }) }
  const problems = Array.isArray(body.problems) ? body.problems.filter((p): p is string => typeof p === 'string') : []
  const outcome = status >= 500 ? 'failed' : status >= 400 || problems.length > 0 ? 'refused' : 'done'
  const said = unquoted(typeof body.error === 'string' ? body.error : problems[0] ?? (typeof body.state === 'string' ? body.state : ''))
  const closed = await db.from('adviser_acts').update({ outcome, said: said === '' ? null : said }).eq('id', id)
  if (closed.error) reportServerError('adviser door outcome not written', closed.error, { area: 'cron', code: errorCode(closed.error) })
  await deps.write(name, { act: asked.act, outcome, status, ...(await tellable(name, asked, outcome, withoutTeamAddress(withoutSigner(body)))) })
  return outcome
}
