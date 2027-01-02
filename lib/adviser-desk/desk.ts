// The adviser's desk (release DS1; the owner's decisions D1364, D1365 and D1368; the study is ab-control
// prework/s87/part3/STUDY-ADVISER-DESK.md). Through the adviser's door the adviser sees what waits in the team's area,
// checks an employer's listing, lays the written check beside it, and approves ONE kind of thing: a listing of an employer
// that is clearly genuine. What may pass of each screen stands in lib/adviser-desk/access.ts.
//   read     what waits, as numbers and days; of a listing that waits also its title, its firm and its mark
//   listing  one waiting listing, without the sender (lib/adviser-desk/listing.ts)
//   advise   the check: eight points, a verdict and its reason, kept in public.adviser_advice and shown on the listing's card
//   list, item   DS2: the open screens (lib/adviser-desk/areas.ts): fifty of an area, or one whole, by named columns
//   totals       DS2: numbers of the screens that hold people, the recycle bin by kind, the settings by name
//   note, notes  DS2: a recommendation left on the Command Centre (lib/adviser-desk/notes.ts), and how the earlier ones went
//   approve  only while the owner's SECOND switch is on; only a listing that an employer sent, that waits, whose text is
//            the one that was checked, whose newest check says "approve", and that the site's own stops let through;
//            at most DESK_LIMITS.approvals within a day. Then the same steps as the owner's button.
// Never: refusing, closing, featuring, a note, a deletion, a payment, a person's details, either switch.
import { NextRequest, NextResponse } from 'next/server'
import { waitingItems, type WaitingKind } from '@/lib/admin-waiting'
import { contentWaiting, countsOf } from '@/lib/content-waiting'
import { jobIndexNowUrl, queueIndexNow } from '@/lib/indexnow'
import { withoutPeople } from '@/lib/job-strip'
import { JOB_DECIDED_FROM, approveJob, getJobById, type Job } from '@/lib/jobs'
import { getAllProviders } from '@/lib/providers'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { keysEnding } from '@/lib/site-settings'
import { getServerSupabase } from '@/lib/supabase-server'
import { tellEmployer } from '@/lib/tell-employer'
import { WAITING_RECORDS, waitingCount, waitingSince } from '@/lib/waiting-counts'
import { DESK_AREA_NAMES, areaItem, areaList, deskTotals, type DeskArea } from './areas'
import { LISTING_COLUMNS, firm, listingForDesk, listingMark, listingStops, ownNameFirm, type DeskRow } from './listing'
import { NOTE_LIMITS, leaveNote, notesSoFar, openNotesCount } from './notes'
import { CHECK_POINT_NAMES, DESK_WORDING as W, type CheckPoint } from './wording'

export const DESK_LIMITS = { approvals: 5, listings: 50, reason: 1000, line: 300 } as const
export const VERDICTS = ['approve', 'reject', 'ask'] as const
export type Verdict = (typeof VERDICTS)[number]
export interface CheckLine { point: CheckPoint; ok: 'yes' | 'no' | 'unsure'; line: string }
export interface Advice { itemId: string; at: string; mark: string; verdict: Verdict; reason: string; checked: CheckLine[] }

type Row = Record<string, unknown>
const DAY_MS = 86_400_000
const db = () => getServerSupabase('admin')
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const no = (status: number, error: string) => reply({ error }, status)
const failed = (what: string, error: unknown) => Object.assign(new Error(`adviser desk: ${what}`), { code: errorCode(error) })
const plain = (v: string): string => v.replace(/\s+/g, ' ').trim()

/** The eight points, each once and in their order, each with a yes, a no or "not sure" and a line of its own. */
export function isChecked(v: unknown): v is CheckLine[] {
  return Array.isArray(v) && v.length === CHECK_POINT_NAMES.length && v.every((l: unknown, i) => {
    if (typeof l !== 'object' || l === null || Object.keys(l).sort().join() !== 'line,ok,point') return false
    const c = l as Row
    return c.point === CHECK_POINT_NAMES[i] && ['yes', 'no', 'unsure'].includes(str(c.ok)) && typeof c.line === 'string' && plain(c.line).length >= 3 && c.line.length <= DESK_LIMITS.line
  })
}

async function listingOf(id: unknown): Promise<DeskRow | null> {
  const { data, error } = await db().from('jobs').select(LISTING_COLUMNS).eq('id', String(id)).maybeSingle()
  if (error) throw failed('listing not read', error)
  return data as unknown as DeskRow | null
}
/** Why this listing is not for the desk, or null. */
const notForDesk = (row: DeskRow | null): NextResponse | null =>
  row === null ? no(404, W.gone) : row.source !== 'employer' ? no(409, W.notEmployer) : row.status !== JOB_DECIDED_FROM ? no(409, W.decided) : null

const adviceOf = (r: Row): Advice => ({ itemId: str(r.item_id), at: str(r.at), mark: str(r.mark), verdict: r.verdict as Verdict, reason: str(r.reason), checked: isChecked(r.checked) ? r.checked : [] })
/** The newest check of each of these listings. Throws when it cannot be read. */
export async function newestAdvice(ids: readonly string[]): Promise<Map<string, Advice>> {
  const found = new Map<string, Advice>()
  if (ids.length === 0) return found
  const { data, error } = await db().from('adviser_advice').select('item_id, at, mark, verdict, reason, checked').eq('kind', 'job').in('item_id', [...ids]).order('at', { ascending: false }).order('id').limit(1000)
  if (error) throw failed('checks not read', error)
  for (const r of (data ?? []) as Row[]) if (!found.has(str(r.item_id))) found.set(str(r.item_id), adviceOf(r))
  return found
}

/** Everything that waits, by kind: a number (null when it could not be read) and, for records, since when. */
async function waits(): Promise<{ what: string; count: number | null; since: string | null }[]> {
  const client = db()
  const records = await Promise.all(WAITING_RECORDS.map(async kind => {
    const count = await waitingCount(client, kind)
    if (count.error) { reportServerError('admin desk number not read', count.error, { area: 'admin' }); return [kind, null, null] as const }
    if (!count.count) return [kind, 0, null] as const
    const since = await waitingSince(client, kind)
    return [kind, count.count, since.error ? null : str(((since.data ?? [])[0] as Row | undefined)?.created_at) || null] as const
  }))
  const providers = await getAllProviders().catch((error: unknown) => { reportServerError('admin desk sources not read', error, { area: 'admin' }); return null })
  const counts = { ...Object.fromEntries(records.map(([k, n]) => [k, n])), ...countsOf(await contentWaiting('')), providersDown: providers?.filter(p => p.health_status === 'down').length ?? null, keysEnding: keysEnding() } as Record<WaitingKind, number | null>
  const days = Object.fromEntries(records.map(([k, , day]) => [k, day])) as Partial<Record<WaitingKind, string | null>>
  return (Object.keys(counts) as WaitingKind[]).filter(k => counts[k] !== 0).map(k => ({ what: waitingItems({ ...NOTHING, [k]: counts[k] }, '')[0].label, count: counts[k], since: days[k] ?? null }))
}
const NOTHING = { helpAb: 0, helpEt: 0, contactAb: 0, contactEt: 0, briefs: 0, candidates: 0, firms: 0, firmsReview: 0, jobs: 0, untoldCandidates: 0, untoldFirms: 0, untoldJobs: 0, sendAsks: 0, scholarships: 0, courseSign: 0, coursePublish: 0, newsSign: 0, newsPublish: 0, shelfRead: 0, filmWatch: 0, keysEnding: 0, providersDown: 0 } satisfies Record<WaitingKind, number>

async function read(): Promise<NextResponse> {
  const { data, error } = await db().from('jobs').select(LISTING_COLUMNS).eq('source', 'employer').eq('status', JOB_DECIDED_FROM).order('created_at', { ascending: true }).order('id').limit(DESK_LIMITS.listings)
  if (error) throw failed('listings not read', error)
  const rows = (data ?? []) as unknown as DeskRow[], advice = await newestAdvice(rows.map(r => r.id))
  const listings = await Promise.all(rows.map(async r => {
    const mark = await listingMark(r), check = advice.get(r.id), held = ownNameFirm(r)
    return { id: r.id, mark, cameAt: r.created_at, ...(held ? { held: W.held } : { title: withoutPeople(r.title, { name: r.employer_name, email: r.employer_email, phone: r.employer_phone }), company: firm(r.company_name) }), check: check ? { verdict: check.verdict, at: check.at, ofThisText: check.mark === mark } : null }
  }))
  return reply({ waiting: await waits(), listings, mayApprove: await mayApprove() })
}

/** Other listings of the same firm under the same title that stand or wait. */
async function doubles(row: DeskRow): Promise<number> {
  const { count, error } = await db().from('jobs').select('*', { count: 'exact', head: true }).eq('company_name', row.company_name).eq('title', row.title).in('status', ['active', JOB_DECIDED_FROM]).neq('id', row.id)
  if (error) throw failed('doubles not counted', error)
  return count ?? 0
}
async function listing(body: Row): Promise<NextResponse> {
  const row = await listingOf(body.id), not = notForDesk(row)
  if (not || !row) return not ?? no(404, W.gone)
  const check = (await newestAdvice([row.id])).get(row.id) ?? null
  return reply({ listing: await listingForDesk(row), doubles: ownNameFirm(row) ? null : await doubles(row), check })
}

async function advise(body: Row): Promise<NextResponse> {
  const verdict = VERDICTS.find(v => v === body.verdict), reason = plain(str(body.reason)), checked = body.checked
  if (!verdict || reason.length < 10 || reason.length > DESK_LIMITS.reason || !isChecked(checked)) return no(400, W.form)
  const lines = checked.map(l => ({ point: l.point, ok: l.ok, line: plain(l.line) }))
  // The record of a check holds no person's details either.
  if ([reason, ...lines.map(l => l.line)].some(t => withoutPeople(t) !== t)) return no(409, W.person)
  if (verdict === 'approve' && lines.some(l => l.ok !== 'yes')) return no(409, W.notAllYes)
  const row = await listingOf(body.id), not = notForDesk(row)
  if (not || !row) return not ?? no(404, W.gone)
  // Nor the sender's own name, which the site knows and the adviser does not.
  const sender = { name: row.employer_name, email: row.employer_email, phone: row.employer_phone }
  if (!ownNameFirm(row) && [reason, ...lines.map(l => l.line)].some(t => withoutPeople(t.split(row.company_name).join(' '), sender) !== t.split(row.company_name).join(' '))) return no(409, W.person)
  if (await listingMark(row) !== body.mark) return no(409, W.moved)
  const stops = listingStops(row)
  if (verdict === 'approve' && stops.length > 0) return reply({ error: W.stops, stops }, 409)
  const { data, error } = await db().from('adviser_advice').insert({ kind: 'job', item_id: row.id, mark: body.mark, verdict, reason, checked: lines }).select('id').single()
  if (error || !data) throw failed('check not written', error)
  return reply({ state: 'the check stands beside the listing', verdict }, 201)
}

/** Both switches of the owner, read at this moment: the second one counts only while the door itself is open. */
export async function mayApprove(): Promise<boolean> {
  const { data, error } = await db().from('adviser_door').select('open, may_approve_jobs').eq('id', 1).maybeSingle()
  if (error) throw failed('switch not read', error)
  const door = data as Row | null
  return door?.open === true && door.may_approve_jobs === true
}
async function approve(body: Row): Promise<NextResponse> {
  if (!(await mayApprove())) return no(409, W.switchOff)
  // This very act stands in the record already, as "begun": so one more than the limit is counted when it is used up. An act that broke off or failed counts too: it may have been done.
  const today = await db().from('adviser_acts').select('id', { count: 'exact', head: true }).eq('act', 'desk.approve').neq('outcome', 'refused').gte('at', new Date(Date.now() - DAY_MS).toISOString())
  if (today.error || today.count === null) throw failed('approvals not counted', today.error)
  if (today.count > DESK_LIMITS.approvals) return no(409, W.enough)
  const row = await listingOf(body.id), not = notForDesk(row)
  if (not || !row) return not ?? no(404, W.gone)
  if (await listingMark(row) !== body.mark) return no(409, W.moved)
  const stops = listingStops(row)
  if (stops.length > 0) return reply({ error: W.stops, stops }, 409)
  const check = (await newestAdvice([row.id])).get(row.id)
  if (!check || check.mark !== body.mark || check.verdict !== 'approve' || check.checked.length === 0 || check.checked.some(l => l.ok !== 'yes')) return no(409, W.noAdvice)
  // From here the same steps as the owner's button; approveJob itself takes only a listing that still waits.
  // DS2: both switches once more in the last moment; and when the answer of the write is lost, the listing itself says whether it is live.
  if (!(await mayApprove())) return no(409, W.switchOff)
  let job: Job | null
  try { job = await approveJob(row.id) } catch (error) {
    job = await getJobById(row.id)
    if (job?.status !== 'active') throw error
    reportServerError('admin desk approval answer lost', error, { area: 'admin' })
  }
  if (!job) return no(409, W.decided)
  queueIndexNow([jobIndexNowUrl(job)])
  const told = await tellEmployer(job)
  return reply({ state: told.emailed ? 'approved, and the employer was told' : 'approved; the employer was not told', page: `/jobs/${job.slug}`, told: told.emailed, why: told.why ?? null })
}

export const isArea = (v: unknown): v is DeskArea => DESK_AREA_NAMES.some(a => a === v)
async function list(body: Row): Promise<NextResponse> {
  if (!isArea(body.area) || typeof body.offset !== 'number' || typeof body.find !== 'string') return no(400, W.form)
  return reply({ area: body.area, offset: body.offset, ...(await areaList(body.area, body.offset, body.find)) })
}
async function item(body: Row): Promise<NextResponse> {
  if (!isArea(body.area)) return no(400, W.form)
  const found = await areaItem(body.area, str(body.id))
  return found ? reply({ area: body.area, item: found }) : no(404, W.noItem)
}
async function note(body: Row): Promise<NextResponse> {
  const line = plain(str(body.line))
  if (!isArea(body.area) || line.length < 10 || line.length > NOTE_LIMITS.line) return no(400, W.form)
  if (withoutPeople(line) !== line) return no(409, W.person)
  if (await openNotesCount() >= NOTE_LIMITS.open) return no(409, W.notesFull)
  const found = await areaItem(body.area, str(body.id))
  return found ? reply({ id: await leaveNote(body.area, found, line), state: 'the note stands on the Command Centre' }, 201) : no(404, W.noItem)
}

const ACTIONS: Readonly<Record<string, (body: Row) => Promise<NextResponse>>> = { read: () => read(), listing, advise, approve, list, item, note, totals: async () => reply(await deskTotals()), notes: async () => reply({ notes: await notesSoFar() }) }
/** The one way in, for the adviser's door alone: it is no route, and no address leads here. */
export async function deskForTheDoor(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json() as Row, name = str(body.action)
    return Object.hasOwn(ACTIONS, name) ? await ACTIONS[name](body) : no(400, W.form)
  } catch (error) {
    console.error('[adviser desk] act failed:', errorCode(error))
    reportServerError('admin desk act failed', error, { area: 'admin' })
    return no(500, W.wrong)
  }
}
