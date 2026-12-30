// The podcast's desk (release C4), through its own route: real handler, real client; only the network is played: the
// database, the video maker, the store and the public address.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TEST_ADMIN_PATH, TEST_ADMIN_SECRET, TEST_SESSION_SECRET, signTestSession } from '../admin-session-fixtures'
import { ADMIN_SESSION_COOKIE, getAdminPath } from '../middleware-logic'
import { fetchEver } from './public'
import { DESK_WORDING as W } from './wording'

vi.mock('@sentry/nextjs', () => ({ captureException: () => {}, captureMessage: () => {} }))
const tags = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: (t: string) => { tags.list.push(t) } }))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }))
vi.stubEnv('ADMIN_PATH', undefined)
const ADMIN = getAdminPath()
vi.unstubAllEnvs()

type Row = Record<string, unknown>
const NOTE = '00000000-0000-4000-8000-00000000000a', FILE = 77
const NOTES = 'Two sellers talk about accruals.\n\nRead the free study note: https://accountingbody.com/study/financial-accounting/accruals?utm_source=podcast', SAID = 'Host: Hello there. '.repeat(20).trim()
const frame = (() => { const f = new Uint8Array(313); f.set([0xff, 0xfb, 0x70, 0xc0]); return f })()
const SOUND = new Uint8Array(Array.from({ length: 400 }, () => Array.from(frame)).flat())
let db: { media_items: Row[]; articles: Row[] }, store: Map<string, Uint8Array>, asked: string[], made: number
let world: { asset: Row | null; sound: Uint8Array; put: number; del: number; publicOk: boolean; shut?: boolean; insert: null | 'refused' | 'unanswered'; fail: string; films: Row[]; runs: Row[]; silent: boolean }
/** The sound files in the store; the feed and its cover stand beside them. */
const sounds = () => Array.from(store.keys()).filter(k => k.endsWith('.mp3')).length, feed = () => new TextDecoder().decode(store.get('podcast/feed.xml') ?? new Uint8Array(0))
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const fits = (r: Row, q: URLSearchParams) => Array.from(q).every(([k, v]) => {
  if (['select', 'order', 'limit', 'columns'].includes(k)) return true
  if (v.startsWith('eq.')) return String(r[k]) === v.slice(3)
  if (v.startsWith('in.(')) return v.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, '')).includes(String(r[k]))
  // As the database reads it: "%" is anything, "_" is any one sign, and a stroke before them makes them plain.
  if (v.startsWith('ilike.')) return new RegExp(`^${(v.slice(6).match(/\\.|[\s\S]/g) ?? []).map(c => (c === '%' ? '.*' : c === '_' ? '.' : (c.length === 2 ? c[1] : c).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`, 'i').test(String(r[k] ?? ''))
  if (v === 'not.is.null') return r[k] !== null && r[k] !== undefined
  throw new Error(`unknown filter ${k}=${v}`)
})
/** A finished film of the maker, with its sound. */
const film = (run: number, on: string, file: number): Row => ({ tag_name: `video-accruals-explained-${run}`, body: 'VIDEO: Accruals | x\nDONE', published_at: on, assets: [{ id: file, name: 'accruals-explained-episode.mp3', state: 'uploaded' }] })
const network: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input)), method = init?.method ?? 'GET'
  asked.push(`${method} ${url.host}${url.pathname}`)
  if (url.host === 'api.github.com') {
    if (url.pathname.endsWith('/releases')) return world.silent ? json({}, 500) : json(world.films)
    if (url.pathname.endsWith('/actions/workflows/video.yml/runs')) return json({ workflow_runs: world.runs })
    if (url.pathname.includes('/releases/tags/')) { const f = world.films.find(x => url.pathname.endsWith(`/${String(x.tag_name)}`)); return f ? json(f) : json({}, 404) }
    if (!url.pathname.endsWith(`/releases/assets/${FILE}`) || !world.asset) return json({}, 404)
    return new Headers(init?.headers).get('accept') === 'application/octet-stream' ? new Response(world.sound as unknown as BodyInit) : json(world.asset)
  }
  if (url.host.endsWith('r2.cloudflarestorage.com')) {
    const key = url.pathname.replace('/accountingbody-media/', '')
    if (method === 'PUT') { if (world.put === 200) store.set(key, init?.body as unknown as Uint8Array); return new Response(null, { status: world.put }) }
    if (world.del === 204) store.delete(key)
    return new Response(null, { status: world.del })
  }
  if (url.host === 'media.accountingbody.com' && world.shut) return new Response('no', { status: 403 })
  if (url.host === 'media.accountingbody.com') { const s = store.get(url.pathname.slice(1)); return world.publicOk && s ? new Response(method === 'HEAD' ? null : (s as unknown as BodyInit), { headers: { 'content-length': String(s.length), 'content-type': 'audio/mpeg' } }) : new Response(null, { status: 404 }) }
  const table = url.pathname.replace('/rest/v1/', '') as keyof typeof db
  if (world.fail === `${method} ${table}`) return json({ code: 'XX000', message: 'database words' }, 500)
  const one = (new Headers(init?.headers).get('accept') ?? '').includes('pgrst.object'), back = (list: Row[]) => (one ? (list.length === 1 ? json(list[0]) : json({ code: 'PGRST116', details: 'Results contain 0 rows', message: '' }, 406)) : json(list))
  if (method === 'POST') {
    if (world.insert === 'refused') return json({ code: '23514', message: 'database words' }, 400)
    const row: Row = { id: `00000000-0000-4000-8000-0000000001${String(made++).padStart(2, '0')}`, ...(JSON.parse(String(init?.body)) as Row) }
    if (db.media_items.some(r => r.slug === row.slug)) return json({ code: '23505', message: 'x' }, 409)
    db.media_items.push(row)
    if (world.insert === 'unanswered') throw new TypeError('fetch failed')
    return new Response(null, { status: 201 })
  }
  const here = db[table].filter(r => fits(r, url.searchParams))
  const [by, way] = (url.searchParams.get('order') ?? '').split('.')
  if (by.startsWith('season')) here.sort((a, b) => (Number(a[by]) - Number(b[by])) * (way === 'desc' ? -1 : 1)).splice(Number(url.searchParams.get('limit') ?? 1000))
  if (method === 'PATCH') here.forEach(r => Object.assign(r, JSON.parse(String(init?.body))))
  return back(here)
}

let session = ''
const route = (): Promise<Record<'GET' | 'POST', (r: NextRequest) => Promise<Response>>> => import(/* @vite-ignore */ join(process.cwd(), `app/api/${ADMIN}/content-studio/podcast/route.ts`))
const call = async (method: 'GET' | 'POST', body?: unknown, cookie = session) => {
  const res = await (await route())[method](new NextRequest(`https://accountingbody.com/api/${TEST_ADMIN_PATH}/content-studio/podcast`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { cookie: `${ADMIN_SESSION_COOKIE}=${cookie}` } }))
  return { status: res.status, json: await res.json() as Row }
}
const publish = (over: Row = {}) => call('POST', { action: 'publish', file: FILE, title: 'Accruals, explained', notes: NOTES, transcript: SAID, season: '', ...over })
beforeEach(async () => {
  for (const [k, v] of [['NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co'], ['SUPABASE_SECRET_KEY', 'k'], ['ADMIN_PATH', TEST_ADMIN_PATH], ['ADMIN_SECRET', TEST_ADMIN_SECRET], ['ADMIN_SESSION_SECRET', TEST_SESSION_SECRET], ['AB_VIDEO_KEY', 'github_pat_1234567890abcdef'], ['AB_R2_ACCOUNT', 'a'.repeat(32)], ['AB_R2_KEY_ID', 'b'.repeat(32)], ['AB_R2_SECRET', 'c'.repeat(64)]]) vi.stubEnv(k, v)
  vi.spyOn(console, 'error').mockImplementation(() => {}); vi.stubGlobal('fetch', vi.fn(network))
  session = await signTestSession(); tags.list = []; asked = []; store = new Map(); made = 0
  db = { media_items: [], articles: [{ id: NOTE, slug: 'accruals', status: 'published', updated_at: '2026-12-01T00:00:00Z' }] }
  world = { asset: { name: 'accruals-explained-episode.mp3', size: SOUND.length }, sound: SOUND, put: 200, del: 204, publicOk: true, insert: null, fail: '', films: [film(7, '2026-12-20T10:00:00Z', FILE)], runs: [], silent: false }
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('publishing an episode', () => {
  it('puts the sound into the store, looks whether the public address gives it, and only then writes the record', async () => {
    expect(await publish()).toEqual({ status: 201, json: { slug: 'accruals-explained', title: 'Accruals, explained' } })
    const [row] = db.media_items, key = String(row.file_key)
    expect(key).toMatch(/^podcast\/accruals-explained-[0-9a-f]{8}\.mp3$/)
    expect(row).toMatchObject({ kind: 'episode', state: 'published', slug: 'accruals-explained', notes: NOTES, transcript: SAID, seconds: Math.round((400 * 1152) / 44100), bytes: SOUND.length, public_address: `https://media.accountingbody.com/${key}`, made_from: NOTE, made_from_stamp: '2026-12-01T00:00:00Z' })
    expect([store.get(key)?.length, tags.list]).toEqual([SOUND.length, ['podcast']])
    const order = asked.filter(a => !a.startsWith('GET')); expect(order.map(a => a.split(' ')[0])).toEqual(['PUT', 'PUT', 'HEAD', 'POST', 'PUT'])
    // P1Z: the feed stands in the store, with its cover, written after the record.
    expect(asked.filter(a => a.startsWith('PUT')).map(a => a.replace(/^.*accountingbody-media\//, '').replace(/-[0-9a-f]{8}/, ''))).toEqual(['podcast/cover.jpg', 'podcast/accruals-explained.mp3', 'podcast/feed.xml'])
    expect(feed()).toContain(`<enclosure url="https://media.accountingbody.com/${key}"`); expect(store.get('podcast/cover.jpg')?.length).toBe(readFileSync('public/podcast-cover.jpg').length)
    expect((await call('GET')).json.feed).toBe('right')
  })
  it('asks for a session first', async () => {
    expect([(await call('GET', undefined, 'x')).status, (await call('POST', { action: 'take-off' }, 'x')).status, asked]).toEqual([401, 401, []])
  })
  it.each<[string, Row, string]>([['title', { title: 'x' }, W.badTitle], ['notes', { notes: 'short' }, W.badNotes], ['transcript', { transcript: 'Host: no' }, W.badTranscript], ['file', { file: '77' }, W.noFile]])('a wrong %s is said before anything is asked for', async (_name, over, said) => {
    expect((await publish(over)).json).toEqual({ error: said }); expect([asked, sounds(), db.media_items]).toEqual([[], 0, []])
  })
  it('without the store’s key nothing is tried; the list says so', async () => {
    vi.stubEnv('AB_R2_SECRET', ''); expect((await publish()).json).toEqual({ error: W.off }); expect(asked).toEqual([])
    expect((await call('GET')).json).toEqual({ on: false, episodes: [], feed: 'right' })
  })
  it('an address that stands, or ever stood, is given to no other episode', async () => {
    db.media_items.push({ id: 'x', kind: 'episode', state: 'withdrawn', slug: 'accruals-explained', file_key: null })
    expect((await publish()).json).toEqual({ error: W.sameTitle }); expect(sounds()).toBe(0)
    // Said before the sound is fetched and stored.
    expect(asked.filter(a => !a.includes('example.supabase.co'))).toEqual([])
  })
  it('a file that is gone, too large, not whole or no sound is no episode', async () => {
    const answers: unknown[] = []
    for (const change of [() => { world.asset = null }, () => { world.asset = { name: 'a.mp3', size: 61_000_000 } }, () => { world.asset = { name: 'a.mp4', size: SOUND.length } }, () => { world.asset = { name: 'a.mp3', size: SOUND.length + 1 } }, () => { world.sound = SOUND.slice(0, 1000); world.asset = { name: 'a.mp3', size: 1000 } }]) { change(); answers.push((await publish()).json.error) }
    // A file that is too large is never fetched: the second try asked only about it.
    expect(asked.filter(a => a.includes('/releases/assets/'))).toHaveLength(1 + 1 + 1 + 2 + 2)
    expect(answers).toEqual([W.noFile, W.noFile, W.noFile, W.noFile, W.notSound]); expect([sounds(), db.media_items]).toEqual([0, []])
  })
  it('when the store refuses, or its public address does not give the file, nothing is published and nothing is left behind', async () => {
    world.put = 403; expect((await publish()).json).toEqual({ error: W.notStored })
    world.put = 200; world.publicOk = false; expect((await publish()).json).toEqual({ error: W.notReached })
    expect([sounds(), db.media_items, tags.list]).toEqual([0, [], []])
  })
  it('a record the database refuses takes its file away again; one it never answered for keeps it, because the record may stand', async () => {
    world.insert = 'refused'; expect(await publish()).toEqual({ status: 500, json: { error: W.somethingWrong } }); expect(sounds()).toBe(0)
    world.insert = 'unanswered'; expect((await publish()).json).toEqual({ error: W.somethingWrong }); expect([sounds(), db.media_items.length]).toEqual([1, 1])
  })
  it.each(['GET media_items', 'GET articles'])('a read that fails (%s) publishes nothing', async (what) => {
    world.fail = what; expect((await publish()).json).toEqual({ error: W.somethingWrong }); expect([sounds(), db.media_items]).toEqual([0, []])
  })
})

describe('E1G: only the newest film gives an episode', () => {
  const none = () => expect([store.size, db.media_items.length]).toEqual([0, 0])
  it('not the sound of a film that a newer one replaced', async () => {
    world.films = [film(9, '2026-12-22T10:00:00Z', 999), film(7, '2026-12-20T10:00:00Z', FILE)]
    expect(await publish()).toEqual({ status: 409, json: { error: W.newer } }); none()
    // the newer one is still being filled, or did not pass its checks: the old one is the newest
    world.films = [{ ...film(9, '2026-12-22T10:00:00Z', 999), draft: true }, { ...film(8, '2026-12-21T10:00:00Z', 998), body: 'VIDEO: Accruals | x\nSTOPPED' }, film(7, '2026-12-20T10:00:00Z', FILE)]
    expect((await publish()).status).toBe(201)
  })
  it('not while the script is being made again; another script does not matter', async () => {
    world.runs = [{ status: 'queued', display_title: 'video: accruals-explained', run_number: 9 }]
    expect(await publish()).toEqual({ status: 409, json: { error: W.making } }); none()
    world.runs = [{ status: 'in_progress', display_title: 'video: prepayments', run_number: 9 }, { status: 'completed', display_title: 'video: accruals-explained', run_number: 7 }]
    expect((await publish()).status).toBe(201)
  })
  it('is held to the lesson its film was made from, so that a changed lesson is said (PA5)', async () => {
    const lesson = '22222222-2222-4222-8222-222222222222'; db.articles.push({ id: lesson, slug: 'x', status: 'lesson', updated_at: '2026-12-02T00:00:00Z' })
    world.films = [{ ...film(7, '2026-12-20T10:00:00Z', FILE), body: `VIDEO: Accruals | x\nFROM: LESSON-${lesson}\nDONE` }]
    expect((await publish()).status).toBe(201); expect(db.media_items[0]).toMatchObject({ made_from: lesson })
    db.articles.find(a => a.id === lesson)!.updated_at = '2026-12-28T00:00:00Z'
    expect(((await call('GET')).json.episodes as Row[])[0]).toMatchObject({ outOfDate: true })
  })
  it('not when nobody can say: a sound of no finished film, or a maker that does not answer', async () => {
    world.films = []; expect(await publish()).toEqual({ status: 409, json: { error: W.noFile } })
    world.silent = true; expect(await publish()).toEqual({ status: 502, json: { error: W.makerSilent } }); none()
  })
})

describe('PG1: the seasons', () => {
  const seasons = () => db.media_items.map(r => [r.title, r.season ?? null, r.season_name ?? null, r.season_place ?? null])
  it('the first episode opens a season, the next one of the same name stands behind it, another name opens the next season', async () => {
    for (const [title, season] of [['One', 'Accruals, step by step'], ['Two', '  accruals,  STEP by step '], ['Three', 'News and analysis'], ['Four', '']]) expect((await publish({ title, season })).status).toBe(201)
    expect(seasons()).toEqual([['One', 1, 'Accruals, step by step', 1], ['Two', 1, 'Accruals, step by step', 2], ['Three', 2, 'News and analysis', 1], ['Four', null, null, null]])
    expect(feed()).toContain('<itunes:season>1</itunes:season>\n      <itunes:episode>2</itunes:episode>\n      <podcast:season name="Accruals, step by step">1</podcast:season>'); expect(feed().match(/<itunes:season>/g)).toHaveLength(3)
    expect(((await call('GET')).json.episodes as Row[]).map(e => e.season).filter(Boolean)).toHaveLength(3)
  })
  it('an episode that was taken off keeps its number; no other takes it', async () => {
    await publish({ title: 'One', season: 'Tax' }); db.media_items[0].state = 'withdrawn'; await publish({ title: 'Two', season: 'Tax' })
    expect(seasons()[1]).toEqual(['Two', 1, 'Tax', 2])
  })
  it('an edit keeps the number while the season stays, and takes a new one when it changes; signs of a search in a name are plain signs', async () => {
    const edit = (season: string) => call('POST', { action: 'edit', id: db.media_items[0].id, title: 'One', notes: NOTES, transcript: SAID, season })
    await publish({ title: 'One', season: 'Tax 100%' }); await publish({ title: 'Two', season: 'Tax 100%' })
    await edit('Tax 100%'); expect(seasons()[0]).toEqual(['One', 1, 'Tax 100%', 1])
    await edit('Tax_series'); expect(seasons()[0]).toEqual(['One', 2, 'Tax_series', 1]); await edit(''); expect(seasons()[0]).toEqual(['One', null, null, null])
    expect(asked.length).toBeGreaterThan(0)
  })
  it('CL1: a season written with other capitals stays the same season: every episode takes the new spelling, and none a new number', async () => {
    await publish({ title: 'One', season: 'tax basics' }); await publish({ title: 'Two', season: 'tax basics' }); await publish({ title: 'Three', season: 'Other' })
    expect((await call('POST', { action: 'edit', id: db.media_items[0].id, title: 'One', notes: NOTES, transcript: SAID, season: 'Tax Basics' })).status).toBe(200)
    expect(seasons()).toEqual([['One', 1, 'Tax Basics', 1], ['Two', 1, 'Tax Basics', 2], ['Three', 2, 'Other', 1]])
  })
  it('"_" and "%" in the name of a season find that name only', async () => {
    for (const [title, season] of [['One', 'Taxation'], ['Two', 'Tax%'], ['Three', 'Tax_tion'], ['Four', 'Tax%']]) expect((await publish({ title, season })).status).toBe(201)
    expect(seasons().map(r => r.slice(1))).toEqual([[1, 'Taxation', 1], [2, 'Tax%', 1], [3, 'Tax_tion', 1], [2, 'Tax%', 2]])
  })
  it('a name that cannot be kept is said and nothing is published; a list that could not be read never becomes season one', async () => {
    for (const season of ['ab', 'x<b>y', 'x'.repeat(101), 7]) expect((await publish({ season })).json).toEqual({ error: W.badSeason })
    world.fail = 'GET media_items'; expect((await publish({ season: 'Tax' })).status).toBe(500); expect(db.media_items).toEqual([])
  })
  it('the desk is told the season a film belongs to: the news for a news film, and none when the film is not there', async () => {
    world.films = [{ ...film(9, '2026-12-21T10:00:00Z', FILE), tag_name: 'video-the-month-in-accounts-news-9' }]
    const ask = async (tag: string) => { const res = await (await route()).GET(new NextRequest(`https://accountingbody.com/api/${TEST_ADMIN_PATH}/content-studio/podcast?film=${tag}`, { headers: { cookie: `${ADMIN_SESSION_COOKIE}=${session}` } })); return [res.status, await res.json()] }
    expect(await ask('video-the-month-in-accounts-news-9')).toEqual([200, { season: 'News and analysis' }]); expect(await ask('video-nothing-1')).toEqual([404, { error: W.noFile }])
  })
})

describe('the episodes that stand', () => {
  const only = () => String(db.media_items[0].id)
  it('are listed with their texts; a note that changed since is said', async () => {
    await publish()
    const first = (await call('GET')).json as { on: boolean; episodes: Row[] }
    expect(first).toMatchObject({ on: true, episodes: [{ title: 'Accruals, explained', off: false, outOfDate: false, notes: NOTES }] })
    db.articles[0].updated_at = '2027-01-01T00:00:00Z'; expect(((await call('GET')).json.episodes as Row[])[0].outOfDate).toBe(true)
    world.fail = 'GET articles'; expect((await call('GET')).status).toBe(500)
  })
  it('get other texts, never another address or sound', async () => {
    await publish(); const before = { ...db.media_items[0] }; tags.list = []
    expect((await call('POST', { action: 'edit', id: only(), title: 'Another title', notes: `${NOTES}\nMore.`, transcript: SAID, season: '' })).json).toEqual({ success: true })
    expect(db.media_items[0]).toMatchObject({ title: 'Another title', slug: before.slug, file_key: before.file_key, public_address: before.public_address, published_at: before.published_at }); expect(tags.list).toEqual(['podcast'])
    expect((await call('POST', { action: 'edit', id: only(), title: 'Another title', notes: 'x', transcript: SAID, season: '' })).json).toEqual({ error: W.badNotes })
    db.media_items[0].state = 'withdrawn'; expect((await call('POST', { action: 'edit', id: only(), title: 'Again', notes: NOTES, transcript: SAID, season: '' })).json).toEqual({ error: W.gone })
  })
  // P1Z: a press whose answer was lost may have done its work: what visitors and the feed see is read anew all the same.
  it.each([['edit', (id: string) => ({ action: 'edit', id, title: 'Another title', notes: NOTES, transcript: SAID, season: '' })], ['take-off', (id: string) => ({ action: 'take-off', id })]])('%s without a clear answer renews the visitors\' copy, and says that it is not known', async (_name, body) => {
    await publish(); tags.list = []; world.fail = 'PATCH media_items'
    expect((await call('POST', body(only()))).json).toEqual({ error: W.somethingWrong }); expect(tags.list).toEqual(['podcast'])
  })
  it('the feed follows every change; one the store did not take is shown as old, and is written again by a press', async () => {
    expect((await call('GET')).json.feed).toBe('right') // no episode ever: no feed is missed
    await publish(); await call('POST', { action: 'edit', id: only(), title: 'Another title', notes: NOTES, transcript: SAID, season: '' }); expect(feed()).toContain('<title>Another title</title>')
    world.put = 500; expect((await call('POST', { action: 'edit', id: only(), title: 'A third title', notes: NOTES, transcript: SAID, season: '' })).json).toEqual({ success: true })
    expect([(await call('GET')).json.feed, (await call('POST', { action: 'feed' })).json]).toEqual(['old', { error: W.feedNotWritten }])
    world.put = 200; expect((await call('POST', { action: 'feed' })).json).toEqual({ success: true }); expect((await call('GET')).json.feed).toBe('right'); expect(feed()).toContain('<title>A third title</title>')
    world.publicOk = false; expect((await call('GET')).json.feed).toBe('old')
    world.shut = true; expect((await call('GET')).json.feed).toBe('unread'); world.shut = false // turned away there: it is not known
    world.publicOk = true; await call('POST', { action: 'take-off', id: only() }); expect([feed().includes('<item>'), feed().includes('<channel>'), (await call('GET')).json.feed]).toEqual([false, true, 'right'])
    // A list that cannot be read is never written as an empty show.
    const before = feed(); world.fail = 'GET media_items'; expect((await call('POST', { action: 'feed' })).json).toEqual({ error: W.feedNotWritten }); expect(feed()).toBe(before)
  })
  it('a note that changed after its episode was made is pointed out as soon as the episode stands', async () => {
    world.asset = { ...world.asset, created_at: '2026-11-30T00:00:00Z' }; await publish(); expect(((await call('GET')).json.episodes as Row[])[0]).toMatchObject({ outOfDate: true, noteAt: '2026-12-01T00:00:00Z' })
  })
  it('whether an episode ever stood is asked of every state, and a failed read is no answer', async () => {
    expect(await fetchEver()).toBe(false); await publish(); db.media_items[0].state = 'withdrawn'; expect(await fetchEver()).toBe(true)
    world.fail = 'GET media_items'; await expect(fetchEver()).rejects.toThrow('the podcast could not be read')
  })
  it('the second press for an episode that is off renews the copy, too; so does a publishing that was never answered', async () => {
    await publish(); db.media_items[0].state = 'withdrawn'; tags.list = []
    expect((await call('POST', { action: 'take-off', id: only() })).json).toEqual({ success: true, left: false }); expect(tags.list).toEqual(['podcast'])
    db.media_items = []; tags.list = []; world.insert = 'unanswered'; await publish(); expect(tags.list).toEqual(['podcast'])
  })
  it('an episode whose note changed is noted as still right, and the warning goes; nothing else of it changes', async () => {
    await publish(); const before = { ...db.media_items[0] }; db.articles[0].updated_at = '2027-01-01T00:00:00Z'
    expect((await call('POST', { action: 'confirm', id: only(), noteAt: db.articles[0].updated_at })).json).toEqual({ success: true }); expect(((await call('GET')).json.episodes as Row[])[0].outOfDate).toBe(false)
    db.articles[0].updated_at = '2027-01-05T00:00:00Z'; expect(((await call('GET')).json.episodes as Row[])[0].outOfDate).toBe(true) // the next change is said again
    expect({ ...db.media_items[0], made_from_stamp: 0 }).toEqual({ ...before, made_from_stamp: 0 })
    expect((await call('POST', { action: 'confirm', id: only(), noteAt: '2027-01-01T00:00:00Z' })).json).toEqual({ error: W.changedAgain })
    db.media_items[0].made_from = null; expect((await call('POST', { action: 'confirm', id: only(), noteAt: db.articles[0].updated_at })).json).toEqual({ error: W.gone })
  })
  it('come off the site first, then the sound goes; a file that could not be deleted is told, and pressed again it goes', async () => {
    await publish(); tags.list = []; world.del = 500
    expect((await call('POST', { action: 'take-off', id: only() })).json).toEqual({ success: true, left: true })
    db.articles[0].updated_at = '2027-01-01T00:00:00Z'; expect(((await call('GET')).json.episodes as Row[])[0].outOfDate).toBe(false)
    expect([db.media_items[0].state, sounds(), tags.list, ((await call('GET')).json.episodes as Row[])[0].off]).toEqual(['withdrawn', 1, ['podcast'], true])
    world.del = 204; expect((await call('POST', { action: 'take-off', id: only() })).json).toEqual({ success: true, left: false })
    expect(tags.list).toEqual(['podcast', 'podcast']); expect([sounds(), db.media_items[0].file_key, (await call('GET')).json.episodes]).toEqual([0, null, []])
    expect((await call('POST', { action: 'take-off', id: only() })).json).toEqual({ error: W.gone })
  })
  it('a request of another form is refused', async () => {
    for (const body of [{ action: 'publish' }, { action: 'take-off', id: 'x' }, { action: 'constructor' }, { action: 'take-off', id: NOTE, more: 1 }, [], 'x']) expect([body, (await call('POST', body)).status]).toEqual([body, 400])
    expect(asked).toEqual([])
  })
})

describe('the desk on the screen', () => {
  const file = (f: string) => readFileSync(join(process.cwd(), 'components/content-studio', f), 'utf8'), desk = file('PodcastDesk.tsx')
  it('publishing and taking off ask through the page’s one question; words that are not saved hold the page', () => {
    expect(desk).toContain('askAct(() => void onPublish(), e.currentTarget, { text: W.ask, go: W.yes, stay: W.stay })')
    expect(desk).toContain('askAct(takeOff, e.currentTarget, { text: W.takeOffAsk(episode.title), go: W.takeOffYes, danger: true })')
    // P1Z: an episode taken off leaves the list with its row: what was done is said above the list, in the region that is read out.
    expect(desk).toContain('onGone(W.takenOff)'); expect(desk.indexOf('{gone}</p>')).toBeGreaterThan(desk.indexOf('<div aria-live="polite">')); expect(desk.indexOf('{gone}</p>')).toBeLessThan(desk.indexOf('<ul className="flex flex-col gap-3">'))
    expect(desk).toContain("act({ action: 'confirm', id: episode.id, noteAt: episode.noteAt }")
    expect(file('VideoTab.tsx')).toContain('held.note || held.film || podcast')
    expect(file('VideoMaker.tsx').match(/onHeld=\{holdPodcast\}/g)).toHaveLength(2)
  })
})

describe('migrations/0077_podcast_episodes.sql', () => {
  const SQL = readFileSync('migrations/0077_podcast_episodes.sql', 'utf8')
  it('adds columns that may be empty, one rule and one index; it changes no row and stops on a second run', () => {
    expect(SQL.match(/^  ADD COLUMN \w+/gm)).toHaveLength(5)
    expect(SQL).not.toMatch(/^\s*(UPDATE|INSERT|DELETE|DROP|GRANT|REVOKE) /m)
    expect(SQL).toContain("CREATE UNIQUE INDEX media_items_one_episode ON public.media_items (slug) WHERE kind = 'episode' AND slug IS NOT NULL;")
    expect(SQL).toContain('(already applied, or not the table this change was designed against)')
  })
})
