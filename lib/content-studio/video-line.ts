// The road between the Content Studio and the video maker (release C2). The maker lives in a private repository of ours on
// GitHub: a script put into its folder "video" starts it, and what it made stands there as a release. This file puts the script
// there, lists what was made, and hands a file to the signed-in admin through our own server, so no page speaks to another host.
// It works only with the key AB_VIDEO_KEY (that one repository: contents to write, runs to read); without it nothing is asked of
// anyone and the Studio offers the file as a download, as before. The key is read inside the call and never leaves the server.
import { NextResponse } from 'next/server'
import { reportServerError } from '@/lib/report-error'
import { WORDING } from './wording'

const REPO = 'https://api.github.com/repos/AccountingBody-HQ/ab-post'
const WAIT_MS = 15000
/** A file is given for as long as a call may last; a player asks for it in parts of at most this many bytes. */
const FILE_WAIT_MS = 55000, PART = 4_000_000
/** The maker makes one video at a time and the others wait in a line (queue: max in the post box's video.yml). This many at most: a day's work, and never a line somebody forgot. */
const MOST_OPEN = 10
/** Releases on one page of the list. */
const PAGE = 20
const STEM = /^[a-z0-9][a-z0-9-]{2,90}$/, TAG = /^video-([a-z0-9][a-z0-9-]*)-\d+$/
const KINDS: Readonly<Record<string, string>> = { mp4: 'video/mp4', mp3: 'audio/mpeg', png: 'image/png', srt: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8' }
const kindOf = (name: string): string | undefined => KINDS[(/\.([a-z0-9]+)$/.exec(name) ?? [])[1] ?? '']

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRecord) : [])
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const key = (): string => (process.env.AB_VIDEO_KEY ?? '').trim()
/** The form of a key. Another one is never sent: the error of a broken header would repeat it. */
const KEY_FORM = /^[A-Za-z0-9_]{20,255}$/

export interface MadeFile { id: number; name: string; kind: 'video' | 'sound' | 'cover' | 'texts' | 'captions' | 'other' }
/** `tag` names the release; `from`: the texts it is made from; `youtube`: YouTube's number once it is there; `clock`: its length, as "6:05". */
export interface MadeVideo { tag: string; name: string; title: string; on: string; good: boolean; from: string[]; youtube: string | null; clock: string | null; /** When its script was ordered; null for a film of the time before the maker wrote it down. */ ordered: string | null; says: string[]; files: MadeFile[] }
/** `on` is false without a key: the screen then shows nothing of the maker. `open` counts the runs that are not over; `lost` names
    the orders of the last day that ended and left nothing, also while others run. */
export interface VideoLine { on: boolean; open: number; lost: string[]; videos: MadeVideo[]; /** Older ones stand on the next page. */ more: boolean; /** What stands in our own store: the room used, and the videos whose second copy is whole, and those of which only a part is kept; null when it is not known. */ store?: { used: number; whole: string[]; part: string[] } | null; /** The store is connected and did not answer. */ storeUnread?: boolean }

/** What went wrong, as the screen says it. The error service gets a fixed name and GitHub's number, or the network's own words. */
class LineError extends Error { constructor(readonly said: string) { super('video line: refused') } }

async function ask(path: string, init: { method?: string; body?: string; accept?: string; range?: string; wait?: number; silent?: string } = {}): Promise<Response> {
  if (!KEY_FORM.test(key())) { reportServerError('admin video line key refused', new Error('the key has not the form of a key'), { area: 'admin' }); throw new LineError(WORDING.lineKeyRefused) }
  const headers: Record<string, string> = { Authorization: `Bearer ${key()}`, Accept: init.accept ?? 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'AccountingBody content studio' }
  if (init.range) headers.Range = init.range
  let res: Response
  try {
    res = await fetch(`${REPO}${path}`, { method: init.method ?? 'GET', headers, ...(init.body ? { body: init.body } : {}), cache: 'no-store', signal: AbortSignal.timeout(init.wait ?? WAIT_MS) })
  } catch (error) {
    reportServerError('admin video line not reached', error, { area: 'admin' })
    throw new LineError(init.silent ?? WORDING.lineNotReached)
  }
  if (res.status === 401 || res.status === 403) {
    reportServerError('admin video line key refused', new Error('the key was refused'), { area: 'admin', code: String(res.status) })
    throw new LineError(WORDING.lineKeyRefused)
  }
  return res
}
async function read(path: string): Promise<unknown> {
  const res = await ask(path)
  // A private repository that the key cannot see answers 404, as if it were not there.
  if (!res.ok) { reportServerError('admin video line not read', new Error('an unexpected answer'), { area: 'admin', code: String(res.status) }); throw new LineError(res.status === 404 ? WORDING.lineKeyRefused : WORDING.lineNotReached) }
  return jsonOf(res)
}
/** What GitHub answered, read; an answer that is no JSON is reported by a fixed name, never by its words. */
async function jsonOf(res: Response): Promise<unknown> {
  try { return await res.json() as unknown } catch {
    reportServerError('admin video line not read', new Error('an answer that is no JSON'), { area: 'admin', code: String(res.status) }); throw new LineError(WORDING.lineNotReached)
  }
}
const runsOf = async (): Promise<Row[]> => {
  const answer = await read('/actions/workflows/video.yml/runs?per_page=30')
  return rows(isRecord(answer) ? answer.workflow_runs : null)
}
const openOf = (runs: Row[]): number => runs.filter(r => r.status !== 'completed').length
/** What an order was for: its run carries the words of the order, "video: <name>" (orderVideo below). */
const orderedBy = (run: Row): string => /^video: ([a-z0-9][a-z0-9-]*)/.exec(text(run.display_title))?.[1] ?? ''
const DAY_MS = 24 * 3600_000
/** The orders of the last day whose run is over, was no success and left no release (a release carries its run's number at the end of its tag). One that a later order of the same name made good, or makes now, is not named. */
export function lostOf(runs: Row[], releases: Row[], now = Date.now()): string[] {
  const no = (r: Row) => Number(r.run_number), made = (r: Row) => releases.some(x => x.draft !== true && text(x.tag_name).endsWith(`-${String(r.run_number)}`))
  const lost = runs.filter(r => r.status === 'completed' && r.conclusion !== 'success' && !made(r) && !(now - Date.parse(text(r.created_at)) > DAY_MS))
  return Array.from(new Set(lost.filter(r => !runs.some(x => no(x) > no(r) && orderedBy(x) !== '' && orderedBy(x) === orderedBy(r) && (x.status !== 'completed' || made(x)))).sort((a, b) => no(b) - no(a)).map(r => orderedBy(r) || WORDING.lineNoName)))
}

function fileOf(raw: Row): MadeFile[] {
  const name = text(raw.name), id = Number(raw.id)
  if (!Number.isSafeInteger(id) || id <= 0 || raw.state !== 'uploaded' || !kindOf(name)) return []
  const kind = name.endsWith('.mp4') ? 'video' : name.endsWith('.mp3') ? 'sound' : /-(?:cover|thumbnail)\.png$/.test(name) ? 'cover' : name.endsWith('-upload-pack.txt') ? 'texts' : name.endsWith('.srt') ? 'captions' : 'other'
  return [{ id, name, kind }]
}
/** A release of the maker as the screen shows it; one that is none of the maker's, or is still being filled, is left out. */
export function madeOf(raw: Row): MadeVideo[] {
  const tag = TAG.exec(text(raw.tag_name))
  if (!tag || raw.draft === true) return []
  const lines = text(raw.body).split('\n').map(l => l.trim()).filter(Boolean), first = /^VIDEO: (.+?) \| /.exec(lines[0] ?? '')
  const said = (start: string): string => lines.filter(l => l.startsWith(start)).pop()?.slice(start.length).trim() ?? '', youtube = said('YOUTUBE: ').split('|')[0].trim()   // YT1: the uploader writes `YOUTUBE: <id> | <private> | <link>` (ab-post kit/publish_youtube.py); the id is its first field
  return [{ tag: tag[0], name: tag[1], title: first ? first[1] : tag[1], on: text(raw.published_at) || text(raw.created_at), good: lines[lines.length - 1] === 'DONE',
    from: said('FROM: ').split(',').map(x => x.trim()).filter(x => /^(?:AB-ART-[0-9]{1,10}|LESSON-[0-9a-f-]{36})$/.test(x)), youtube: /^[A-Za-z0-9_-]{11}$/.test(youtube) ? youtube : null, clock: /^(\d{1,2}(?::\d{2}){1,2}) \|/.exec(said('length '))?.[1] ?? null, ordered: Number.isFinite(Date.parse(said('ORDERED: '))) ? said('ORDERED: ') : null,
    // The first line is the title and the last says that it is done: neither is said twice.
    says: lines.filter((l, i) => !(i === 0 && first) && l !== 'DONE' && !/^(?:FROM|YOUTUBE|ORDERED): /.test(l)), files: rows(raw.assets).flatMap(fileOf) }]
}

const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
async function guarded(run: () => Promise<Response>): Promise<Response> {
  try { return await run() } catch (error) {
    if (error instanceof LineError) return answer({ error: error.said }, 502)
    reportServerError('admin video line failed', error, { area: 'admin' })
    return answer({ error: WORDING.lineNotReached }, 502)
  }
}

/** What the maker made, the newest first, and how many videos are being made now. */
export async function handleVideoList(page = 1): Promise<Response> {
  if (!key()) return answer({ on: false, open: 0, lost: [], videos: [], more: false } satisfies VideoLine)
  return guarded(async () => {
    const [found, runs] = await Promise.all([read(`/releases?per_page=${PAGE}${page > 1 ? `&page=${page}` : ''}`), runsOf()]), releases = rows(found)
    // GitHub gives them in an order of its own: the newest first is ours.
    return answer({ on: true, open: openOf(runs), lost: page === 1 ? lostOf(runs, releases) : [], videos: releases.flatMap(madeOf).sort((a, b) => b.on.localeCompare(a.on)), more: releases.length === PAGE } satisfies VideoLine)
  })
}

/** The part a player asked for, never more than PART at once: it asks again for the next. Anything else is no part. */
export function partOf(range: string | null): string | undefined {
  const m = /^bytes=(\d{1,12})-(\d{0,12})$/.exec(range ?? '')
  if (!m) return undefined
  const from = Number(m[1]), to = m[2] === '' ? Infinity : Number(m[2])
  return to < from ? undefined : `bytes=${from}-${Math.min(to, from + PART - 1)}`
}
/** One file of the maker, through our server: whole as a download, in parts for a player. */
export async function handleVideoFile(raw: string, range: string | null): Promise<Response> {
  if (!key() || !/^[1-9][0-9]{0,15}$/.test(raw)) return answer({ error: WORDING.lineNoFile }, 404)
  const part = partOf(range)
  return guarded(async () => {
    const about = await ask(`/releases/assets/${raw}`), what = about.ok ? await jsonOf(about) : null
    const kind = isRecord(what) ? kindOf(text(what.name)) : undefined
    if (!kind) return answer({ error: WORDING.lineNoFile }, 404)
    const file = await ask(`/releases/assets/${raw}`, { accept: 'application/octet-stream', wait: FILE_WAIT_MS, ...(part ? { range: part } : {}) })
    if (!file.ok || !file.body) return answer({ error: WORDING.lineNoFile }, file.status === 416 ? 416 : 502)
    const headers: Record<string, string> = { 'Content-Type': kind, 'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `inline; filename="${text((what as Row).name)}"` }
    for (const name of ['content-length', 'content-range']) { const v = file.headers.get(name); if (v) headers[name] = v }
    return new Response(file.body, { status: file.status, headers })
  })
}

/** Puts a checked script into the maker's folder; that starts it. The time of the order stands in the file, so the same script can be ordered again. */
export async function orderVideo(file: { name: string; text: string }): Promise<Response> {
  const stem = file.name.replace(/\.json$/, '')
  if (!key() || !STEM.test(stem)) return answer({ error: WORDING.lineNotReached }, 400)
  return guarded(async () => {
    const runs = await runsOf()
    if (runs.some(r => r.status !== 'completed' && orderedBy(r) === stem)) return answer({ error: WORDING.lineAlready }, 409)
    if (openOf(runs) >= MOST_OPEN) return answer({ error: WORDING.lineBusy }, 409)
    const path = `/contents/video/${stem}/script.json`, before = await ask(path), old = before.ok ? await jsonOf(before) : null
    if (!before.ok && before.status !== 404) throw new LineError(WORDING.lineNotReached)
    const script = JSON.stringify({ ...(JSON.parse(file.text) as Row), ordered: new Date().toISOString() }, null, 1)
    const put = await ask(path, { method: 'PUT', silent: WORDING.lineMaybeOrdered, body: JSON.stringify({ message: `video: ${stem}`, branch: 'main', content: Buffer.from(script, 'utf8').toString('base64'), ...(isRecord(old) && text(old.sha) ? { sha: text(old.sha) } : {}) }) })
    if (!put.ok) { reportServerError('admin video line order refused', new Error('an unexpected answer'), { area: 'admin', code: String(put.status) }); throw new LineError(put.status >= 500 ? WORDING.lineMaybeOrdered : WORDING.lineNotOrdered) }
    return answer({ ordered: stem })
  })
}

/** One video of the maker by the tag of its release; null when there is none, or it is not finished (YL1). */
export async function videoOfMaker(tag: unknown): Promise<MadeVideo | null> {
  if (!key() || typeof tag !== 'string' || !TAG.test(tag) || tag.length > 120) return null
  const res = await ask(`/releases/tags/${tag}`)
  if (!res.ok && res.status !== 404) throw new LineError(WORDING.lineNotReached)
  const raw = res.ok ? await jsonOf(res) : null, video = isRecord(raw) ? madeOf(raw)[0] ?? null : null
  return video?.good ? video : null
}
/** Whether a newer film of the same name was made and is finished (E1): the server asks, too, so that a page left open cannot send the old one out. */
export async function newerOfMaker(video: MadeVideo): Promise<boolean> { return newerIn(await downTo(v => v.tag === video.tag), video) }
/** The films from the newest down to the one that is asked about (CS9): GitHub gives a hundred at a time, and a newer film may stand on any page before it. */
async function downTo(it: (v: MadeVideo) => boolean): Promise<MadeVideo[]> {
  const all: MadeVideo[] = []
  for (let page = 1; page <= 30; page++) {
    const here = rows(await read(`/releases?per_page=100${page > 1 ? `&page=${page}` : ''}`)), films = here.flatMap(madeOf)
    all.push(...films)
    if (here.length < 100 || films.some(it)) break
  }
  return all
}
const newerIn = (all: MadeVideo[], video: MadeVideo): boolean => all.some(v => v.good && v.name === video.name && v.on > video.on)
/** Whether a film may go out into the world (E1G): not when a newer one of its name is finished, nor while one is being made. */
export async function standsBehind(video: MadeVideo, known?: MadeVideo[]): Promise<'newer' | 'making' | null> {
  const [all, runs] = await Promise.all([known ?? downTo(v => v.tag === video.tag), runsOf()])
  return newerIn(all, video) ? 'newer' : runs.some(r => r.status !== 'completed' && orderedBy(r) === video.name) ? 'making' : null
}
/** The same for one file of the maker, which is all that the podcast's desk names, with the texts that its film is made from. 'gone': no finished film holds it, so nobody can say. */
export async function fileStandsBehind(id: number): Promise<{ behind: 'newer' | 'making' | 'gone' | null; from: string[] }> {
  const holds = (v: MadeVideo) => v.good && v.files.some(f => f.id === id), all = await downTo(holds), video = all.find(holds)
  return video ? { behind: await standsBehind(video, all), from: video.from } : { behind: 'gone', from: [] }
}
/** A file of the maker, whole; null when it is larger than `most`, or did not come whole. */
export async function fileOfMaker(id: number, most: number): Promise<{ bytes: Uint8Array; type: string } | null> {
  const about = await ask(`/releases/assets/${id}`)
  if (!about.ok && about.status !== 404) throw new LineError(WORDING.lineNotReached)
  const what = about.ok ? await jsonOf(about) : null, type = isRecord(what) ? kindOf(text(what.name)) : undefined
  if (!isRecord(what) || !type || !(Number(what.size) > 0 && Number(what.size) <= most)) return null
  const file = await ask(`/releases/assets/${id}`, { accept: 'application/octet-stream', wait: 120_000 }), bytes = file.ok ? new Uint8Array(await file.arrayBuffer()) : null
  return bytes && bytes.length === Number(what.size) ? { bytes, type } : null
}
/** An order as it stands in the post box; null when it cannot be read. */
function orderIn(content: string): Row | null {
  try { const v: unknown = JSON.parse(Buffer.from(content, 'base64').toString('utf8')); return isRecord(v) ? v : null } catch { return null }
}
/** An upload takes some minutes: until this long after its order the same film is not ordered a second time. */
const UPLOAD_MS = 30 * 60_000
/** Orders the upload to YouTube, always private (ab-post publish.yml), into the playlist of its course or subject (PG1). The time of the order stands in the file, so a failed one can be ordered again. 'maybe': GitHub's answer does not tell. */
export async function orderUpload(video: MadeVideo, playlist = ''): Promise<'ordered' | 'waits' | 'maybe' | 'not'> {
  const path = `/contents/publish/${video.name}.json`, before = await ask(path), old = before.ok ? await jsonOf(before) : null
  if (!before.ok && before.status !== 404) return 'not'
  const last = isRecord(old) ? orderIn(text(old.content)) : null
  // The file holds one order; the ones before it that may still run stand beside it, or a film ordered twice with another between them went out twice.
  const recent = (last ? [last, ...rows(last.earlier)] : []).filter(o => Date.now() - Date.parse(text(o.ordered)) < UPLOAD_MS).map(o => ({ release: text(o.release), ordered: text(o.ordered) }))
  if (recent.some(o => o.release === video.tag)) return 'waits'
  const order = JSON.stringify({ release: video.tag, playlist, synthetic: '', ordered: new Date().toISOString(), ...(recent.length > 0 ? { earlier: recent } : {}) }, null, 1)
  const put = await ask(path, { method: 'PUT', silent: WORDING.uploadMaybe, body: JSON.stringify({ message: `publish: ${video.name}`, branch: 'main', content: Buffer.from(order, 'utf8').toString('base64'), ...(isRecord(old) && text(old.sha) ? { sha: text(old.sha) } : {}) }) })
  if (!put.ok) reportServerError('admin video upload order refused', new Error('an unexpected answer'), { area: 'admin', code: String(put.status) })
  return put.ok ? 'ordered' : put.status >= 500 ? 'maybe' : 'not'
}
/** What went wrong on the road to the maker, in the screen's words; anything else is thrown on. */
export const saidOf = (error: unknown): string | null => (error instanceof LineError ? error.said : null)

/** The whole sound of one file of the maker (C4): what the podcast's desk puts into its store. null when there is none by this number, or it is too large. */
export async function soundOfMaker(id: number, mostBytes: number): Promise<{ sound: Uint8Array; /** When it was made, as the maker's store says; '' when it does not. */ made: string } | null> {
  if (!key() || !Number.isSafeInteger(id) || id <= 0) return null
  try {
    const about = await ask(`/releases/assets/${id}`), what = about.ok ? await jsonOf(about) : null
    if (!isRecord(what) || kindOf(text(what.name)) !== 'audio/mpeg' || !(Number(what.size) > 0 && Number(what.size) <= mostBytes)) return null
    const file = await ask(`/releases/assets/${id}`, { accept: 'application/octet-stream', wait: 30_000 })
    const bytes = file.ok ? new Uint8Array(await file.arrayBuffer()) : null
    return bytes && bytes.length === Number(what.size) ? { sound: bytes, made: text(what.created_at) } : null
  } catch (error) {
    if (!(error instanceof LineError)) reportServerError('admin podcast sound not read', error, { area: 'admin' })
    return null
  }
}
