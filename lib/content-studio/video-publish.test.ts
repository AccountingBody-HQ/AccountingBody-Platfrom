// From the maker to YouTube, onto the note and into our own store (release YL1), through the Studio's own address. Only the
// network and the database are played; every key is invented.
import { fileStandsBehind } from './video-line'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f, revalidateTag: () => {} }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
const DB = vi.hoisted(() => ({ calls: [] as unknown[], note: true, at: '', asked: [] as string[], error: null as unknown }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => {
  const q: Record<string, unknown> = {}
  for (const k of ['select', 'limit']) q[k] = () => q
  q.eq = (k: string, v: unknown) => { DB.asked.push(`${k}=${String(v)}`); return q }
  q.maybeSingle = async () => ({ data: DB.note ? { id: 'n1', updated_at: DB.at } : null, error: null })
  return { from: () => q, rpc: async (name: string, a: unknown) => { DB.calls.push([name, a]); return { error: DB.error } } }
} }))
import { handleMedia } from '@/lib/media-admin'
import { gigabytes, newerStands, noteOfMade, replacedBy, roomOf } from '@/lib/media-video'
import { MEDIA_WORDING } from '@/lib/media-wording'
import { wordsOf } from '@/lib/media-video'
import { WORDING as W } from './wording'

const PLACE = vi.hoisted(() => ({ now: { playlist: 'Financial Accounting', season: '' } as { playlist: string; season: string } | null, asked: [] as unknown[] }))
vi.mock('./film-place', () => ({ placeOfFilm: async (v: { name: string; from: unknown }) => { PLACE.asked.push([v.name, v.from]); return PLACE.now } }))

const YT = 'dQw4w9WgXcQ', TAG = 'video-an-accrual-7', SRT = '1\r\n00:00:00,800 --> 00:00:03,000\r\nThe power is used, but no bill\r\nhas come.\r\n\r\n2\r\n00:00:03,500 --> 00:00:05,000\r\nIs it a cost this month? Yes, it is.\r\n'
const FILES: Record<number, [string, string]> = { 1: ['an-accrual.mp4', 'film-bytes'], 2: ['an-accrual.srt', SRT], 3: ['an-accrual-thumbnail.png', 'png'], 4: ['an-accrual-upload-pack.txt', 'texts'], 5: ['an-accrual-chapters.txt', 'x'] }
let world: { body: string; tag: string; open: number | 'silent'; put: number; before: number; kept: Map<string, string>; storePut: number; list: number; short: boolean; sound: boolean; unlisted: boolean | null; newer: string; order: object | null; github: number; runs: object[] }, asked: { method: string; url: string; body: string }[]
const release = () => ({ tag_name: world.tag, published_at: '2026-12-29T22:00:00Z', body: world.body, assets: Object.entries(FILES).filter(([, [name]]) => !world.sound || !name.endsWith('.mp4')).map(([id, [name]]) => ({ id: Number(id), name, state: 'uploaded' })) })
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
const network = vi.fn(async (input: string, init: RequestInit = {}) => {
  const url = new URL(input), method = init.method ?? 'GET', h = new Headers(init.headers); asked.push({ method, url: input, body: typeof init.body === 'string' ? init.body : '' })
  if (url.host === 'www.youtube.com') { if (world.open === 'silent') throw new Error('no answer'); if (url.pathname === '/watch') return world.unlisted === null ? new Response('<html>Before you continue to YouTube') : new Response(`<script>"isUnlisted":${String(world.unlisted)}</script>`); return new Response('{}', { status: world.open }) }
  if (url.host.endsWith('r2.cloudflarestorage.com')) {
    if (method === 'DELETE') { if (world.storePut === 200) world.kept.delete(url.pathname.replace('/accountingbody-media/', '')); return new Response(null, { status: world.storePut === 200 ? 204 : world.storePut }) }
    if (method === 'PUT') { if (world.storePut === 200) world.kept.set(url.pathname.replace('/accountingbody-media/', ''), new TextDecoder().decode(init.body as unknown as Uint8Array)); return new Response(null, { status: world.storePut }) }
    // Two pages of the list, so that the second is asked for.
    const all = Array.from(world.kept.entries()), second = url.searchParams.get('continuation-token') === 'a+b/c=', part = second ? all.slice(1) : all.slice(0, 1)
    return new Response(`<ListBucketResult>${part.map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size></Contents>`).join('')}${!second && all.length > 1 ? '<NextContinuationToken>a+b/c=</NextContinuationToken>' : ''}</ListBucketResult>`, { status: world.list })
  }
  const p = url.pathname.split('/ab-post')[1], asset = /^\/releases\/assets\/(\d+)$/.exec(p)
  if (world.github !== 200 && method === 'GET') return json({}, world.github)
  if (asset) { const [name, text] = FILES[Number(asset[1])]; return h.get('accept') === 'application/octet-stream' ? new Response(world.short ? text.slice(1) : text) : json({ name, size: text.length }) }
  if (p === `/releases/tags/${world.tag}`) return json(release())
  if (p === '/releases') return json(url.searchParams.get('page') === '2' ? [] : [release(), ...(world.newer ? [{ ...release(), tag_name: world.newer, published_at: '2026-12-29T23:00:00Z', body: made('') }] : []), ...Array.from({ length: 19 }, (_, i) => ({ tag_name: `v${i}` }))])
  if (p.startsWith('/actions/')) return json({ workflow_runs: world.runs })
  if (p === '/contents/publish/an-accrual.json') return method === 'PUT' ? json({}, world.put) : json({ sha: 'old-sha', ...(world.order ? { content: Buffer.from(JSON.stringify(world.order)).toString('base64') } : {}) }, world.before)
  return json({}, 404)
})
const act = async (action: string, rest: object = { release: TAG }) => { const r = await handleMedia(new NextRequest('http://localhost/x/media', { method: 'POST', body: JSON.stringify({ action, ...rest }) })); return [r.status, await r.json()] }
const made = (extra: string) => `VIDEO: What is an accrual? | 8 scenes\n${extra}length 5:21 | 18.7 MB | made in 8 min\nDONE\n`
beforeEach(() => {
  for (const [k, v] of [['AB_VIDEO_KEY', 'invented_key_for_these_tests'], ['AB_R2_ACCOUNT', 'a'.repeat(32)], ['AB_R2_KEY_ID', 'b'.repeat(32)], ['AB_R2_SECRET', 'c'.repeat(64)]]) vi.stubEnv(k, v)
  vi.stubGlobal('fetch', network); asked = []; DB.calls = []; DB.note = true; DB.error = null; DB.at = '2026-12-01T00:00:00Z'; DB.asked = []
  // YT1: the line exactly as the uploader writes it (ab-post kit/publish_youtube.py): the id, how it stands, its link.
  world = { body: made(`FROM: AB-ART-02016\nYOUTUBE: ${YT} | private | https://youtu.be/${YT}\n`), tag: TAG, open: 200, put: 200, before: 404, kept: new Map(), storePut: 200, list: 200, short: false, sound: false, unlisted: false, newer: '', order: null, github: 200, runs: [] }
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('PG1: the playlist of an upload', () => {
  it('is asked for by the film\'s own text; when it could not be read nothing is ordered, and that is said', async () => {
    world.body = made('FROM: AB-ART-02016\n'); PLACE.asked = []; PLACE.now = null; expect(await act('to-youtube')).toEqual([502, { error: W.uploadPlaceUnread }]); expect(asked.some(a => a.method === 'PUT')).toBe(false)
    expect(PLACE.asked).toEqual([['an-accrual', ['AB-ART-02016']]]); PLACE.now = { playlist: 'Financial Accounting', season: '' }
  })
  it('SM1: a lesson\'s film that would get no playlist is ordered only after a person said so; any other film goes as before', async () => {
    const lesson = 'LESSON-0f8fad5b-d9cb-469f-a165-70867728950e'; PLACE.now = { playlist: '', season: '' }; world.body = made(`FROM: ${lesson}\n`)
    expect(await act('to-youtube')).toEqual([409, { error: W.uploadNoPlaylist, look: true }]); expect(asked.some(a => a.method === 'PUT')).toBe(false)
    expect(await act('to-youtube', { release: TAG, sure: true })).toEqual([200, { success: true }])
    world.body = made('FROM: AB-ART-02016\n'); expect((await act('to-youtube'))[0]).toBe(200); world.body = made(''); expect((await act('to-youtube'))[0]).toBe(200)
    PLACE.now = { playlist: 'Accruals', season: '' }; world.body = made(`FROM: ${lesson}\n`); expect((await act('to-youtube'))[0]).toBe(200); PLACE.now = { playlist: 'Financial Accounting', season: '' }
  })
})

describe('the list of finished videos', () => {
  const list = async (q = 'made=1') => (await handleMedia(new NextRequest(`http://localhost/x/media?${q}`))).json() as Promise<{ videos: Record<string, unknown>[]; more: boolean; store: unknown }>
  it('tells of each what it is made from, where it stands on YouTube and how long it is, and says none of it twice', async () => {
    world.kept.set('podcast/feed.xml', 'x'.repeat(10)); world.kept.set('podcast/a.mp3', 'y'.repeat(5))
    const l = await list(); expect(l.videos[0]).toMatchObject({ tag: TAG, name: 'an-accrual', from: ['AB-ART-02016'], youtube: YT, clock: '5:21' }); expect(l.videos[0].says).toEqual(['length 5:21 | 18.7 MB | made in 8 min'])
    expect([l.more, l.store]).toEqual([true, { used: 15, whole: [], part: [] }]); expect((await list('made=1&page=2')).more).toBe(false)
  })
  it('says nothing of the room when the store cannot be read, and nothing of YouTube when the number is none', async () => {
    world.list = 500; world.body = made('YOUTUBE: not a number\nFROM: AB-ART-1, something else\n'); const l = await list(); expect([l.store, l.videos[0].youtube, l.videos[0].from]).toEqual([null, null, ['AB-ART-1']])
  })
})
describe('to YouTube', () => {
  it('orders ONE upload for this release, always by the post box, and leaves the question about its making open for a person', async () => {
    world.body = made('FROM: AB-ART-02016\n'); expect(await act('to-youtube')).toEqual([200, { success: true }])
    const put = asked.find(a => a.method === 'PUT')!, sent = JSON.parse(put.body) as { content: string; branch: string; sha?: string }
    expect(put.url).toBe('https://api.github.com/repos/AccountingBody-HQ/ab-post/contents/publish/an-accrual.json'); expect(JSON.parse(Buffer.from(sent.content, 'base64').toString())).toMatchObject({ release: TAG, playlist: 'Financial Accounting', synthetic: '' }); expect(sent.sha).toBeUndefined()
    world.before = 200; asked = []; await act('to-youtube'); expect(JSON.parse(asked.find(a => a.method === 'PUT')!.body)).toMatchObject({ sha: 'old-sha' })
  })
  it('never a second time, never an unfinished video, never another tag; a refusal is said', async () => {
    expect(await act('to-youtube')).toEqual([409, { error: W.uploadThere }]); expect(asked.some(a => a.method === 'PUT')).toBe(false)
    world.body = 'VIDEO: A | 8 scenes\nSTOPPED: x'; expect(await act('to-youtube')).toEqual([404, { error: W.noVideo }]); expect(await act('to-youtube', { release: '../x' })).toEqual([404, { error: W.noVideo }])
    world.body = made(''); world.put = 422; expect(await act('to-youtube')).toEqual([502, { error: W.uploadNotOrdered }]); world.put = 401; expect(await act('to-youtube')).toEqual([502, { error: W.lineKeyRefused }])
    expect((await act('to-youtube', { release: TAG, more: 1 }))[0]).toBe(400)
    world.put = 200; world.sound = true; expect(await act('to-youtube')).toEqual([409, { error: W.uploadNoVideo }])
  })
  it('an upload ordered minutes ago is not ordered again; an old order, or one of another film of this name, is no reason to wait (E1A)', async () => {
    world.body = made(''); world.before = 200; const min = (n: number) => new Date(Date.now() - n * 60_000).toISOString()
    world.order = { release: TAG, ordered: min(5) }; expect(await act('to-youtube')).toEqual([409, { error: W.uploadWaits }]); expect(asked.some(a => a.method === 'PUT')).toBe(false)
    for (const order of [{ release: TAG, ordered: min(31) }, { release: 'video-an-accrual-6', ordered: min(5) }, { release: TAG }]) { world.order = order; expect((await act('to-youtube'))[0]).toBe(200) }
  })
  it('two films of one name, the first ordered again: the order between them does not make it forgotten; and a replaced film is refused by the server, too (E1D)', async () => {
    world.body = made(''); world.before = 200; const min = (n: number) => new Date(Date.now() - n * 60_000).toISOString(), other = 'video-an-accrual-6'
    world.order = { release: other, ordered: min(5), earlier: [{ release: TAG, ordered: min(12) }] }; expect(await act('to-youtube')).toEqual([409, { error: W.uploadWaits }])
    world.order = { release: other, ordered: min(5), earlier: [{ release: TAG, ordered: min(40) }] }; asked = []; expect((await act('to-youtube'))[0]).toBe(200)
    const put = JSON.parse(asked.find(a => a.method === 'PUT')!.body) as { content: string }, sent = JSON.parse(Buffer.from(put.content, 'base64').toString()) as { release: string; earlier: { release: string }[] }
    expect([sent.release, sent.earlier.map(e => e.release)]).toEqual([TAG, [other]])
    world.newer = 'video-an-accrual-8'; asked = []; expect(await act('to-youtube')).toEqual([409, { error: W.uploadReplaced }]); expect(asked.some(a => a.method === 'PUT')).toBe(false)
  })
  it('a film whose script is being made again is not sent out (E1G)', async () => {
    world.body = made(''); world.runs = [{ status: 'queued', display_title: 'video: an-accrual', run_number: 9 }]; asked = []
    expect(await act('to-youtube')).toEqual([409, { error: W.uploadMaking }]); expect(asked.some(a => a.method === 'PUT')).toBe(false)
    world.runs = []; world.newer = 'video-another-film-8'; expect((await act('to-youtube'))[0]).toBe(200) // a newer film of another name is no matter of this one
    world.newer = ''
    world.runs = [{ status: 'queued', display_title: 'video: an-accrual-short', run_number: 9 }, { status: 'completed', display_title: 'video: an-accrual', run_number: 7 }]; expect((await act('to-youtube'))[0]).toBe(200)
  })
  it('a film far down the list is still held against every newer one, and a sound there is still found (CS9)', async () => {
    const other = (page: number) => Array.from({ length: 100 }, (_, i) => ({ tag_name: `v${page}-${i}` })), pages: number[] = []
    const far = (newer: boolean) => vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input); if (!url.pathname.endsWith('/ab-post/releases')) return network(input, init)
      const page = Number(url.searchParams.get('page') ?? 1); pages.push(page)
      if (page === 1) return json([...other(1).slice(newer ? 1 : 0), ...(newer ? [{ ...release(), tag_name: 'video-an-accrual-8', published_at: '2026-12-29T23:00:00Z', assets: [] }] : [])])
      return json(page === 2 ? other(2) : page === 3 ? [release(), ...other(3).slice(1)] : other(page))
    }))
    world.body = made(''); far(true); expect(await act('to-youtube')).toEqual([409, { error: W.uploadReplaced }]); expect((await fileStandsBehind(1)).behind).toBe('newer')
    pages.length = 0; far(false); expect((await act('to-youtube'))[0]).toBe(200); expect(pages).toEqual([1, 2, 3]); expect((await fileStandsBehind(1)).behind).toBe(null)
    // a list that ends is not asked further
    vi.stubGlobal('fetch', network); asked = []; expect((await fileStandsBehind(999)).behind).toBe('gone'); expect(asked.filter(a => a.url.includes('/releases?'))).toHaveLength(1)
  })
  it('an older film takes the place of a newer one on a page only when the person knows of the newer (E1G)', async () => {
    world.newer = 'video-an-accrual-8'; expect(await act('on-note')).toEqual([409, { error: W.onNoteNewer, again: true }]); expect(await act('on-note-still-right')).toEqual([409, { error: W.onNoteNewer, again: true }]); expect(DB.calls).toEqual([])
    expect((await act('on-note', { release: TAG, older: true }))[0]).toBe(200); expect(DB.calls).toHaveLength(1)
    for (const odd of [false, 'true']) expect((await act('on-note', { release: TAG, older: odd }))[0]).toBe(400)
    world.newer = ''; expect((await act('on-note', { release: TAG, older: true, sure: true }))[0]).toBe(200); expect((await act('on-note', { sure: true }))[0]).toBe(400)
  })
  it('an answer that does not tell is said as one, and a maker that does not answer is not "no such video" (E1A)', async () => {
    world.body = made(''); world.put = 502; expect(await act('to-youtube')).toEqual([502, { error: W.uploadMaybe }]); world.put = 200
    for (const status of [500, 429]) { world.github = status; expect(await act('to-youtube')).toEqual([502, { error: W.lineNotReached }]) }
  })
  it('a tag of another form is never asked for', async () => { asked = []; for (const release of ['v1.0', 'video-x', '../../x', 7]) expect((await act('to-youtube', { release }))[0]).toBe(404); expect(asked).toEqual([])
  })
})
describe('onto its study note', () => {
  it('with its address, its length and its words, by the one step of the database', async () => {
    expect(await act('on-note')).toEqual([200, { success: true, note: 'AB-ART-02016' }])
    expect(DB.calls).toEqual([['media_video_record', { p_note: 'n1', p_address: `https://www.youtube.com/watch?v=${YT}`, p_seconds: 321, p_transcript: 'The power is used, but no bill has come. Is it a cost this month? Yes, it is.' }]])
  })
  it('only once everybody can open it on YouTube; when YouTube is silent nothing is changed', async () => {
    for (const [open, said, status] of [[401, W.stillPrivate, 409], [404, W.stillPrivate, 409], [500, W.youtubeSilent, 502], [429, W.youtubeSilent, 502], ['silent', W.youtubeSilent, 502]] as const) { world.open = open; expect(await act('on-note')).toEqual([status, { error: said }]) }
    world.body = made('FROM: AB-ART-02016\n'); expect(await act('on-note')).toEqual([409, { error: W.uploadFirst }]); expect(DB.calls).toEqual([])
  })
  it('a note that changed after the film was made is asked about first; a person may say that the film is still right', async () => {
    DB.at = '2026-12-30T00:00:00Z'; expect(await act('on-note')).toEqual([409, { error: W.noteChanged, changed: true }]); expect(DB.calls).toEqual([]); expect((await act('on-note-still-right'))[0]).toBe(200); expect(DB.calls).toHaveLength(1)
    // E1A: a change between the order and the finished film counts: the script was held to the text when it was ordered.
    DB.at = '2026-12-29T21:55:00Z'; world.body = made(`FROM: AB-ART-02016\nORDERED: 2026-12-29T21:50:00Z\nYOUTUBE: ${YT}\n`); expect((await act('on-note'))[0]).toBe(409); world.body = world.body.replace('21:50', '21:56'); expect((await act('on-note'))[0]).toBe(200)
    const l = await (await handleMedia(new NextRequest('http://localhost/x/media?made=1'))).json() as { videos: { says: string[]; ordered: string }[] }; expect([l.videos[0].ordered, l.videos[0].says.join()]).toEqual(['2026-12-29T21:56:00Z', 'length 5:21 | 18.7 MB | made in 8 min'])
  })
  it('a lesson of a course is found by its own record, and only while visitors can open it', async () => {
    const id = '12345678-1234-4234-8234-123456789012'; world.body = made(`FROM: LESSON-${id}\nYOUTUBE: ${YT}\n`); expect((await act('on-note'))[0]).toBe(200); expect(DB.asked.join()).toContain(`id=${id}`); expect(DB.asked.join()).toContain('status=lesson')
  })
  it('never a short, a film or a video of two notes; a note that is gone and a database that fails are said', async () => {
    world.body = made(`FROM: AB-ART-1, AB-ART-2\nYOUTUBE: ${YT}\n`); expect(await act('on-note')).toEqual([409, { error: W.noNote }])
    world.body = made(`FROM: AB-ART-02016\nYOUTUBE: ${YT}\n`); world.tag = 'video-an-accrual-short-7'; expect(await act('on-note', { release: world.tag })).toEqual([409, { error: W.noNote }]); world.tag = TAG
    DB.note = false; expect(await act('on-note')).toEqual([404, { error: MEDIA_WORDING.notFound }]); DB.note = true; DB.error = { code: 'XX000' }; expect(await act('on-note')).toEqual([500, { error: MEDIA_WORDING.somethingWrong }])
    expect([noteOfMade({ name: 'a-documentary', from: ['AB-ART-1'] }), noteOfMade({ name: 'a-lesson', from: ['AB-ART-1'] }), noteOfMade({ name: 'a-lesson', from: [] })]).toEqual([null, 'AB-ART-1', null])
  })
})
describe('the second copy', () => {
  it('keeps the film, its captions, its picture and its texts, and the list then says so; pressed again it copies nothing', async () => {
    expect(await act('second-copy')).toEqual([200, { success: true }])
    expect(Array.from(world.kept.keys())).toEqual(['an-accrual.mp4', 'an-accrual.srt', 'an-accrual-thumbnail.png', 'an-accrual-upload-pack.txt'].map(n => `video/${TAG}/${n}`)); expect(world.kept.get(`video/${TAG}/an-accrual.mp4`)).toBe('film-bytes')
    const l = await (await handleMedia(new NextRequest('http://localhost/x/media?made=1'))).json() as { store: { whole: string[] } }; expect(l.store.whole).toEqual([TAG])
    asked = []; expect(await act('second-copy')).toEqual([200, { success: true }]); expect(asked.some(a => a.method === 'PUT')).toBe(false)
    // A copy with a file missing is not whole; the next press brings that one file.
    world.kept.delete(`video/${TAG}/an-accrual.srt`); const half = await (await handleMedia(new NextRequest('http://localhost/x/media?made=1'))).json() as { store: { whole: string[]; part: string[] } }; expect([half.store.whole, half.store.part]).toEqual([[], [TAG]])
    asked = []; await act('second-copy'); expect(asked.filter(a => a.method === 'PUT').map(a => a.url.split('/').pop())).toEqual(['an-accrual.srt'])
  })
  it('is taken off again by a press, whole; what is not there is no fault; a store that refuses or cannot be read is said (E1A)', async () => {
    await act('second-copy'); world.kept.set('podcast/feed.xml', 'x'); world.storePut = 500; expect(await act('drop-copy')).toEqual([502, { error: W.dropFailed }]); expect(world.kept.size).toBe(5)
    world.storePut = 200; world.kept.delete(`video/${TAG}/an-accrual.srt`); asked = []; expect(await act('drop-copy')).toEqual([200, { success: true }]); expect(asked.filter(a => a.method === 'DELETE')).toHaveLength(3); expect(Array.from(world.kept.keys())).toEqual(['podcast/feed.xml'])
    world.list = 500; expect(await act('drop-copy')).toEqual([502, { error: W.storeUnread }]); const l = await (await handleMedia(new NextRequest('http://localhost/x/media?made=1'))).json() as { store: unknown; storeUnread: boolean }; expect([l.store, l.storeUnread]).toEqual([null, true])
    vi.stubEnv('AB_R2_SECRET', ''); expect(await act('drop-copy')).toEqual([409, { error: W.storeOff }])
  })
  it('when YouTube does not say whether a video is unlisted, a person looks and says so; that word never overrules YouTube (E1D)', async () => {
    world.unlisted = null; for (const a of ['second-copy', 'on-note']) expect(await act(a)).toEqual([409, { error: W.lookYourself, look: true }]); expect([world.kept.size, DB.calls.length]).toEqual([0, 0])
    const sure = { release: TAG, sure: true }; expect((await act('on-note', sure))[0]).toBe(200); expect((await act('second-copy', sure))[0]).toBe(200); expect([world.kept.size, DB.calls.length]).toEqual([4, 1])
    world.unlisted = true; expect(await act('on-note', sure)).toEqual([409, { error: W.stillUnlisted }]); world.open = 401; expect(await act('on-note', sure)).toEqual([409, { error: W.stillPrivate }])
    for (const odd of [false, 'true', 1]) expect((await act('on-note', { release: TAG, sure: odd }))[0]).toBe(400)
    // A text that changed is still asked about first, whatever was said of YouTube.
    world.open = 200; world.unlisted = null; DB.at = '2026-12-30T00:00:00Z'; expect(await act('on-note', sure)).toEqual([409, { error: W.noteChanged, changed: true }]); expect(await act('on-note-still-right')).toEqual([409, { error: W.lookYourself, look: true }]); expect((await act('on-note-still-right', sure))[0]).toBe(200)
  })
  it('an unlisted video is not public: neither page nor store (E1A)', async () => { world.unlisted = true; for (const a of ['second-copy', 'on-note']) expect(await act(a)).toEqual([409, { error: W.stillUnlisted }]); expect([world.kept.size, DB.calls.length]).toEqual([0, 0]) })
  it('never of a private video, because everybody can read our store; a file that did not come whole, a store that refuses or cannot be read are said', async () => {
    world.open = 401; expect(await act('second-copy')).toEqual([409, { error: W.stillPrivate }]); world.open = 200
    world.short = true; expect(await act('second-copy')).toEqual([502, { error: W.copyNoFile }]); world.short = false
    world.storePut = 500; expect(await act('second-copy')).toEqual([502, { error: W.copyNotKept }]); world.list = 500; expect(await act('second-copy')).toEqual([502, { error: W.storeUnread }]); expect(world.kept.size).toBe(0)
    vi.stubEnv('AB_R2_SECRET', ''); expect(await act('second-copy')).toEqual([409, { error: W.storeOff }])
  })
})
describe('small things beside it', () => {
  it('the words of the captions as paragraphs, and the room in plain numbers', () => {
    expect(wordsOf(Array.from({ length: 7 }, (_, i) => `${i + 1}\n00:00:0${i},000 --> 00:00:0${i},900\nSentence ${'abcdefg'[i]}.`).join('\n\n')).split('\n\n')).toEqual(['Sentence a. Sentence b. Sentence c. Sentence d. Sentence e.', 'Sentence f. Sentence g.'])
    expect(wordsOf('1\n00:00:00,000 --> 00:00:01,000\nIt was £4.2 million in\n2026\n\n2\n00:00:01,000 --> 00:00:02,000\n“Was it?” Yes. No stop at the end')).toBe('It was £4.2 million in 2026 “Was it?” Yes. No stop at the end')
    expect(wordsOf('1\n00:00:00,000 --> 00:00:01,000\nOne. Two. Three. Four. It cost £4.2 million. Six.').split('\n\n')).toEqual(['One. Two. Three. Four. It cost £4.2 million.', 'Six.'])
    expect([gigabytes(0), gigabytes(5e7), gigabytes(1.26e9), roomOf(7.9e9), roomOf(8e9)]).toEqual(['0.0', 'less than 0.1', '1.3', 'fine', 'near'])
    expect([W.onNote('X'), W.onNoteDone('X'), W.storeUsed('1.2'), W.storeNearlyFull('8.1')].every(t => /X|1\.2|8\.1/.test(t))).toBe(true)
  })
})

it('a film made again under the same name takes the way out from the older one, but not from one that is on YouTube (E1)', () => {
  const v = (on: string, more: object = {}) => ({ name: 'an-accrual', on, good: true, youtube: null as string | null, ...more }), old = v('2026-12-29T10:00:00Z'), young = v('2026-12-29T11:00:00Z')
  expect([replacedBy(old, [young, old]), replacedBy(young, [young, old]), replacedBy(old, [v('2026-12-29T11:00:00Z', { good: false }), old]), replacedBy(old, [v('2026-12-29T11:00:00Z', { name: 'another' }), old]), replacedBy(v('2026-12-29T10:00:00Z', { youtube: 'dQw4w9WgXcQ' }), [young])]).toEqual([true, false, false, false, false])
  // One that is on YouTube already keeps its ways, and the question then says that a newer one stands.
  expect([newerStands({ ...old, youtube: 'dQw4w9WgXcQ' }, [young]), newerStands(young, [old])]).toEqual([true, false])
})
