// The podcast's desk (release C4): the admin route behind "Your podcast" in the Content Studio. An episode is published from a
// sound file of the video maker: our server takes the file, walks it whole, puts it into our store, looks whether the public
// address gives it, and only then writes the record that the site and the feed show. Its texts can be changed; its address and
// its sound cannot. Taking it off hides the record first and then deletes the sound file.
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { revalidateTag } from 'next/cache'
import { NextResponse, type NextRequest } from 'next/server'
import { fileStandsBehind, saidOf, soundOfMaker, videoOfMaker } from '@/lib/content-studio/video-line'
import { noteById } from '@/lib/media-record'
import { checkRead } from '@/lib/db-check'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { placeOfFilm } from '@/lib/content-studio/film-place'
import { SOUND_MOST_MB, noteSlugOf, notesOf, seasonOf, slugOf, titleOf, transcriptOf, type Season } from './episode'
import { secondsOfMp3 } from './mp3'
import { feedOf } from './feed'
import { PODCAST_CACHE_TAG, fetchEpisodes, fetchEver } from './public'
import { deleteSound, feedNow, putCover, putFeed, putSound, soundAddress, standsPublic, storeOn } from './store'
import { DESK_WORDING as W } from './wording'

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
class Refusal extends Error { constructor(readonly status: number, readonly error: string) { super('podcast: refused') } }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MAX_BODY = 260_000
const db = () => getServerSupabase('admin')
const COLUMNS = 'id, state, title, slug, notes, transcript, seconds, file_key, published_at, made_from, made_from_stamp, season, season_name, season_place'

export type FeedState = 'right' | 'old' | 'unread'
export interface DeskEpisode { id: string; off: boolean; title: string; slug: string; notes: string; transcript: string; seconds: number; on: string; season: Season | null; outOfDate: boolean; /** The state of the note as this list shows it: "Still right" is said of that one. */ noteAt: string }

function refresh(): void {
  try { revalidateTag(PODCAST_CACHE_TAG, { expire: 0 }) } catch (error) {
    console.error('podcast cache refresh failed')
    reportServerError('admin podcast cache refresh failed', error, { area: 'admin' })
  }
}
/** The feed that apps read, written from what stands now. false when the list or the store did not answer: the desk then shows it as old. */
async function writeFeed(): Promise<boolean> {
  try { return await putFeed(feedOf(await fetchEpisodes())) } catch (error) {
    reportServerError('admin podcast feed not written', error, { area: 'admin' })
    return false
  }
}
/** What visitors and apps see, made anew: after every write, also one that was never answered. */
async function renew(): Promise<void> { refresh(); await writeFeed() }
/** Whether the feed at its public address holds what stands here. */
async function feedState(): Promise<FeedState> {
  const list = await fetchEpisodes()
  if (list.length === 0 && !(await fetchEver())) return 'right'
  const now = await feedNow()
  return now === null ? 'unread' : now === feedOf(list) ? 'right' : 'old'
}
function saved(error: unknown, what: string): void {
  if (!error) return
  console.error(`podcast: ${what} failed`, errorCode(error))
  reportServerError('admin podcast write failed', error, { area: 'admin' })
  throw new Refusal(500, W.somethingWrong)
}

/** The episodes that stand, and those taken off whose sound file is still in the store. */
async function list(): Promise<DeskEpisode[]> {
  const read = checkRead(await db().from('media_items').select(COLUMNS).eq('kind', 'episode').in('state', ['published', 'withdrawn']).not('file_key', 'is', null).order('published_at', { ascending: false }).limit(500), 'podcast: episodes')
  if (!read.ok) throw new Refusal(500, W.somethingWrong)
  const found = (read.data ?? []) as Row[], ids = Array.from(new Set(found.map(r => r.made_from).filter((v): v is string => typeof v === 'string')))
  const changed = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 100) {
    const notes = checkRead(await db().from('articles').select('id, updated_at').in('id', ids.slice(i, i + 100)), 'podcast: notes')
    if (!notes.ok) throw new Refusal(500, W.somethingWrong)
    for (const n of (notes.data ?? []) as Row[]) changed.set(String(n.id), String(n.updated_at))
  }
  return found.map(r => ({
    id: String(r.id), off: r.state !== 'published', title: String(r.title), slug: String(r.slug), notes: String(r.notes), transcript: String(r.transcript), seconds: Number(r.seconds) || 0, on: String(r.published_at), season: typeof r.season === 'number' ? { no: r.season, name: String(r.season_name), place: Number(r.season_place) } : null,
    outOfDate: r.state === 'published' && typeof r.made_from === 'string' && Date.parse(changed.get(r.made_from) ?? '') > Date.parse(String(r.made_from_stamp)),
    noteAt: typeof r.made_from === 'string' ? changed.get(r.made_from) ?? '' : '',
  }))
}

/** The three texts of a request, or the sentence that names the first that cannot be kept. */
function textsOf(body: Row): { title: string; notes: string; transcript: string } {
  const title = titleOf(body.title), notes = notesOf(body.notes), transcript = transcriptOf(body.transcript)
  if (seasonOf(body.season) === null) throw new Refusal(400, W.badSeason)
  if (!title) throw new Refusal(400, W.badTitle)
  if (!notes) throw new Refusal(400, W.badNotes)
  if (!transcript) throw new Refusal(400, W.badTranscript)
  return { title, notes, transcript }
}

interface SeasonRow { season: number | null; season_name: string | null; season_place: number | null }
const NO_SEASON: SeasonRow = { season: null, season_name: null, season_place: null }
/** The place of an episode in a season (PG1): the season of that name with its next number, or a new season behind the last one. Episodes that were taken off count: apps remember their numbers. */
async function placeIn(raw: unknown): Promise<SeasonRow> {
  const name = seasonOf(raw)
  if (!name) return NO_SEASON
  const last = async (within?: number): Promise<Row | null> => {
    const all = db().from('media_items').select('season, season_name, season_place').eq('kind', 'episode').not('season', 'is', null)
    const read = checkRead(await (within === undefined ? all.order('season', { ascending: false }) : all.eq('season', within).order('season_place', { ascending: false })).limit(1), 'podcast: last of a season')
    if (!read.ok) throw new Refusal(500, W.somethingWrong)
    return ((read.data ?? []) as Row[])[0] ?? null
  }
  const known = checkRead(await db().from('media_items').select('season, season_name').eq('kind', 'episode').ilike('season_name', name.replace(/[\\%_]/g, '\\$&')).not('season', 'is', null).order('season', { ascending: true }).limit(1), 'podcast: season')
  if (!known.ok) throw new Refusal(500, W.somethingWrong)
  const row = ((known.data ?? []) as Row[])[0]
  if (row) return { season: Number(row.season), season_name: String(row.season_name), season_place: Number((await last(Number(row.season)))?.season_place ?? 0) + 1 }
  return { season: Number((await last())?.season ?? 0) + 1, season_name: name, season_place: 1 }
}

/** The state of the note the sound was made from: a note that changed since then is pointed out at once. */
const stampOf = (changed: string, made: string): string => (Date.parse(made) < Date.parse(changed) ? new Date(made).toISOString() : changed)

async function publish(body: Row): Promise<NextResponse> {
  if (!storeOn()) throw new Refusal(409, W.off)
  const texts = textsOf(body), slug = slugOf(texts.title)
  if (typeof body.file !== 'number') throw new Refusal(400, W.noFile)
  // An address that ever stood is never given to another episode: apps and links remember it.
  const same = checkRead(await db().from('media_items').select('id').eq('kind', 'episode').eq('slug', slug).limit(1), 'podcast: same address')
  if (!same.ok) throw new Refusal(500, W.somethingWrong)
  if ((same.data ?? []).length > 0) throw new Refusal(409, W.sameTitle)
  // An episode is public at once: the sound of a film that a newer one replaces, or is replacing now, never goes out (E1G).
  const { behind, from } = await fileStandsBehind(body.file).catch(e => { if (saidOf(e) === null) throw e; throw new Refusal(502, W.makerSilent) })
  if (behind) throw new Refusal(409, behind === 'newer' ? W.newer : behind === 'making' ? W.making : W.noFile)
  // What the episode is held to later: the text its film was made from (a note, or a lesson of a course), else the note its show notes link to.
  const slug0 = noteSlugOf(texts.notes), first = from.length === 1 ? await noteById(from[0]) : null
  if (first && !first.ok && first.status !== 404) throw new Refusal(500, W.somethingWrong)
  const linked = !first?.ok && slug0 ? checkRead(await db().from('articles').select('id, updated_at').eq('slug', slug0).eq('status', 'published').limit(1).maybeSingle(), 'podcast: note') : null
  if (linked && !linked.ok) throw new Refusal(500, W.somethingWrong)
  const note = first?.ok ? first.note : linked?.data ? { id: String((linked.data as Row).id), updatedAt: String((linked.data as Row).updated_at) } : null
  const found = await soundOfMaker(body.file, SOUND_MOST_MB * 1_000_000)
  if (!found) throw new Refusal(409, W.noFile)
  const { sound, made } = found, season = await placeIn(body.season)
  const seconds = secondsOfMp3(sound)
  if (seconds === null || seconds > 14_400) throw new Refusal(422, W.notSound)
  // The feed names its cover in our store: it stands there before the first episode does.
  if (!(await putCover(new Uint8Array(await readFile(join(process.cwd(), 'public/podcast-cover.jpg')))))) throw new Refusal(502, W.notStored)
  // A name that nobody can guess before the episode stands, and that no other file ever had.
  const file = `podcast/${slug}-${randomBytes(4).toString('hex')}.mp3`
  if (!(await putSound(file, sound))) throw new Refusal(502, W.notStored)
  if (!(await standsPublic(file, sound.length))) { await deleteSound(file); throw new Refusal(502, W.notReached) }
  const { error } = await db().from('media_items').insert({
    kind: 'episode', state: 'published', ...texts, ...season, slug, seconds: Math.round(seconds), bytes: sound.length, file_key: file, public_address: soundAddress(file), published_at: new Date().toISOString(),
    ...(note ? { made_from: note.id, made_from_stamp: stampOf(note.updatedAt, made) } : {}),
  })
  if (error) {
    // Without an answer the record may stand: what visitors and the feed see is read anew on every path (P1Z).
    await renew()
    // Refused by the database: no record names the file, so it goes. Without an answer the record may stand, and a file it names is never taken away.
    if (errorCode(error) !== 'unknown') await deleteSound(file)
    if (errorCode(error) === '23505') throw new Refusal(409, season.season !== null && /season_place/.test(error.message) ? W.seasonTaken : W.sameTitle)
    saved(error, 'publish')
  }
  await renew()
  return reply({ slug, title: texts.title }, 201)
}

async function edit(id: string, body: Row): Promise<NextResponse> {
  const texts = textsOf(body), read = checkRead(await db().from('media_items').select('season, season_name').eq('id', id).eq('kind', 'episode').eq('state', 'published').maybeSingle(), 'podcast: episode')
  if (!read.ok) throw new Refusal(500, W.somethingWrong)
  if (!read.data) throw new Refusal(409, W.gone)
  // An episode keeps its number while its season stays the same.
  const was = String((read.data as Row).season_name ?? ''), now = seasonOf(body.season) ?? '', same = was.toLowerCase() === now.toLowerCase()
  const { data, error } = await db().from('media_items').update({ ...texts, ...(same ? {} : await placeIn(body.season)), updated_at: new Date().toISOString() }).eq('id', id).eq('kind', 'episode').eq('state', 'published').select('id')
  // A season written with other capitals is the same season: all its episodes take the new spelling, and none a new number.
  const season = (read.data as Row).season
  if (!error && same && was !== now && typeof season === 'number') {
    const named = await db().from('media_items').update({ season_name: now }).eq('kind', 'episode').eq('season', season)
    if (named.error) { await renew(); saved(named.error, 'edit') }
  }
  await renew()
  if (error && errorCode(error) === '23505') throw new Refusal(409, W.seasonTaken)
  saved(error, 'edit')
  if (data?.length !== 1) throw new Refusal(409, W.gone)
  return reply({ success: true })
}

/** P1Z: a person listened again: the episode still says what its study note says now. */
async function confirm(id: string, seen: unknown): Promise<NextResponse> {
  const read = checkRead(await db().from('media_items').select('made_from').eq('id', id).eq('kind', 'episode').eq('state', 'published').maybeSingle(), 'podcast: episode')
  if (!read.ok) throw new Refusal(500, W.somethingWrong)
  const from = (read.data as Row | null)?.made_from
  if (typeof from !== 'string') throw new Refusal(409, W.gone)
  const note = checkRead(await db().from('articles').select('updated_at').eq('id', from).maybeSingle(), 'podcast: note')
  if (!note.ok) throw new Refusal(500, W.somethingWrong)
  if (!note.data) throw new Refusal(409, W.gone)
  // Changed again since the desk showed it: nobody has listened against that text yet.
  if (typeof seen !== 'string' || Date.parse(String((note.data as Row).updated_at)) !== Date.parse(seen)) throw new Refusal(409, W.changedAgain)
  const { data, error } = await db().from('media_items').update({ made_from_stamp: String((note.data as Row).updated_at) }).eq('id', id).eq('state', 'published').select('id')
  saved(error, 'confirm')
  if (data?.length !== 1) throw new Refusal(409, W.gone)
  return reply({ success: true })
}

/** Off the site first; then the file goes. Pressed again for an episode that is off, only the file is left to do. */
async function takeOff(id: string): Promise<NextResponse> {
  const read = checkRead(await db().from('media_items').select('state, file_key').eq('id', id).eq('kind', 'episode').maybeSingle(), 'podcast: episode')
  if (!read.ok) throw new Refusal(500, W.somethingWrong)
  const row = read.data as Row | null, file = row?.file_key
  if (!row || typeof file !== 'string' || (row.state !== 'published' && row.state !== 'withdrawn')) throw new Refusal(409, W.gone)
  if (row.state === 'published') {
    const off = await db().from('media_items').update({ state: 'withdrawn', updated_at: new Date().toISOString() }).eq('id', id).eq('state', 'published').select('id')
    await renew()
    saved(off.error, 'take off')
    if (off.data?.length !== 1) throw new Refusal(409, W.gone)
  } else await renew() // the answer of the press before may have been lost
  if (!(await deleteSound(file))) return reply({ success: true, left: true })
  const freed = await db().from('media_items').update({ file_key: null, updated_at: new Date().toISOString() }).eq('id', id).eq('state', 'withdrawn').select('id')
  saved(freed.error, 'free the file')
  return reply({ success: true, left: false })
}

/** The season a film's sound belongs to: its course, or the news; '' for none. The desk offers it, and a person may write another. */
async function seasonFor(tag: string): Promise<NextResponse> {
  const video = await videoOfMaker(tag).catch(e => { if (saidOf(e) === null) throw e; throw new Refusal(502, W.makerSilent) })
  if (!video) throw new Refusal(404, W.noFile)
  const place = await placeOfFilm(video)
  if (!place) throw new Refusal(500, W.somethingWrong)
  return reply({ season: place.season })
}

const FIELDS: Readonly<Record<string, readonly string[]>> = { publish: ['action', 'file', 'title', 'notes', 'transcript', 'season'], edit: ['action', 'id', 'title', 'notes', 'transcript', 'season'], 'take-off': ['action', 'id'], confirm: ['action', 'id', 'noteAt'], feed: ['action'] }
export async function handlePodcast(req: NextRequest): Promise<Response> {
  try {
    const film = req.method === 'GET' ? req.nextUrl.searchParams.get('film') : null
    if (film !== null) return await seasonFor(film)
    if (req.method === 'GET') { const on = storeOn(); return reply({ on, episodes: await list(), feed: on ? await feedState().catch(() => 'unread') : 'right' }) }
    const raw = await req.text()
    let body: unknown = null
    if (raw.length <= MAX_BODY) try { body = JSON.parse(raw) } catch { body = null }
    const wanted = isRecord(body) && typeof body.action === 'string' && Object.hasOwn(FIELDS, body.action) ? FIELDS[body.action] : null
    if (!isRecord(body) || !wanted || Object.keys(body).sort().join() !== [...wanted].sort().join()) throw new Refusal(400, W.somethingWrong)
    if (body.action === 'publish') return await publish(body)
    if (body.action === 'feed') { if (await writeFeed()) return reply({ success: true }); throw new Refusal(502, W.feedNotWritten) }
    if (typeof body.id !== 'string' || !UUID.test(body.id)) throw new Refusal(400, W.gone)
    return body.action === 'edit' ? await edit(body.id, body) : body.action === 'confirm' ? await confirm(body.id, body.noteAt) : await takeOff(body.id)
  } catch (error) {
    if (error instanceof Refusal) return reply({ error: error.error }, error.status)
    reportServerError('admin podcast request failed', error, { area: 'admin' })
    return reply({ error: W.somethingWrong }, 500)
  }
}
