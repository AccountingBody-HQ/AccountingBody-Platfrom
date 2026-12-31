// The road to the video maker (release C2): without a key nothing is asked; with one, an order, the list and a file. GitHub is a
// stand-in and the key is invented: nothing leaves this machine.
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f, revalidateTag: () => {} }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => { throw new Error('no database here') } }))
const REPORTED = vi.hoisted(() => [] as unknown[][])
vi.mock('@/lib/report-error', () => ({ reportServerError: (...a: unknown[]) => { REPORTED.push(a) } }))
import { handleMedia } from '@/lib/media-admin'
import { lostOf, madeOf, orderVideo, partOf } from './video-line'
import { WORDING } from './wording'

const KEY = 'invented_key_for_these_tests'
interface Call { url: string; method: string; headers: Record<string, string>; body: string }
const calls: Call[] = []
type Said = { status?: number; json?: unknown; bytes?: string; headers?: Record<string, string> } | 'silent'
/** Answers by the end of the address; the last fitting one wins. */
const github = (said: Record<string, Said>) => vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
  const headers = init.headers as Record<string, string>
  calls.push({ url, method: init.method ?? 'GET', headers, body: String(init.body ?? '') })
  const found = Object.entries(said).filter(([k]) => `${init.method} ${url}${headers.Accept === 'application/octet-stream' ? ' bytes' : ''}`.endsWith(k)).pop()?.[1] ?? { status: 404 }
  if (found === 'silent') throw new Error('no answer')
  return new Response(found.bytes ?? JSON.stringify(found.json ?? {}), { status: found.status ?? 200, headers: found.headers })
}))
const get = (q: string, headers: Record<string, string> = {}) => handleMedia(new NextRequest(`http://localhost/x/media?${q}`, { headers }))
const RUNS = '/actions/workflows/video.yml/runs?per_page=30', PATH = '/contents/video/an-accrual-short/script.json'
const FILE = { name: 'an-accrual-short.json', text: JSON.stringify({ title: 'An accrual', fileStem: 'an-accrual-short' }) }
const asset = (id: number, name: string, state = 'uploaded') => ({ id, name, state })
const RELEASE = { tag_name: 'video-an-accrual-short-7', published_at: '2026-12-28T18:00:00Z', body: 'VIDEO: What is an accrual? | 3 scenes, 8 spoken lines | voice af_heart\nlistening: 8 of 8 lines heard exactly as written (9 s)\nok: at most 60 seconds\nDONE\n',
  assets: [asset(1, 'an-accrual-short.mp4'), asset(2, 'an-accrual-short-cover.png'), asset(3, 'an-accrual-short-upload-pack.txt'), asset(4, 'an-accrual-short.srt'), asset(5, 'an-accrual-short-sheet.png'), asset(6, 'half.mp4', 'starter'), asset(7, 'page.html')] }
beforeEach(() => { vi.unstubAllGlobals(); vi.stubEnv('AB_VIDEO_KEY', KEY); calls.length = 0; REPORTED.length = 0 })
afterEach(() => { vi.unstubAllEnvs() })

describe('without a key', () => {
  it('nothing is asked of anyone, and the screen is told so', async () => {
    vi.stubEnv('AB_VIDEO_KEY', '  '); github({})
    expect(await (await get('made=1')).json()).toEqual({ on: false, open: 0, lost: [], videos: [], more: false, store: null, storeUnread: false })
    expect([(await get('file=1')).status, (await orderVideo(FILE)).status, calls.length]).toEqual([404, 400, 0])
  })
})

describe('the list', () => {
  it('names each video, its checks and its files, and counts what is being made', async () => {
    github({ '/releases?per_page=20': { json: [RELEASE, { tag_name: 'v1.0', body: 'DONE' }] }, [RUNS]: { json: { workflow_runs: [{ status: 'in_progress' }, { status: 'queued' }, { status: 'completed', conclusion: 'failure', run_number: 7, created_at: '2026-12-28T18:00:00Z' }] } } })
    const r = await get('made=1')
    expect(r.headers.get('Cache-Control')).toBe('no-store')
    expect(await r.json()).toEqual({ on: true, open: 2, lost: [], more: false, store: null, storeUnread: false, videos: [{ tag: 'video-an-accrual-short-7', from: [], youtube: null, clock: null, ordered: null, name: 'an-accrual-short', title: 'What is an accrual?', on: '2026-12-28T18:00:00Z', good: true, says: ['listening: 8 of 8 lines heard exactly as written (9 s)', 'ok: at most 60 seconds'],
      files: [{ id: 1, name: 'an-accrual-short.mp4', kind: 'video' }, { id: 2, name: 'an-accrual-short-cover.png', kind: 'cover' }, { id: 3, name: 'an-accrual-short-upload-pack.txt', kind: 'texts' }, { id: 4, name: 'an-accrual-short.srt', kind: 'captions' }, { id: 5, name: 'an-accrual-short-sheet.png', kind: 'other' }] }] })
    expect(calls.every(c => c.url.startsWith('https://api.github.com/repos/AccountingBody-HQ/ab-post/') && c.headers.Authorization === `Bearer ${KEY}`)).toBe(true)
  })
  it('names every order of the last day that ended and left nothing, also while others run; not one that was made good since', () => {
    const now = Date.parse('2026-12-30T12:00:00Z'), run = (run_number: number, conclusion: string | null, name = 'a-film', created_at = '2026-12-30T10:00:00Z') => ({ run_number, conclusion, status: conclusion === null ? 'in_progress' : 'completed', display_title: `video: ${name}, with the mended drawing`, created_at })
    const made = (n: number) => ({ ...RELEASE, tag_name: `video-a-film-${n}` })
    expect(lostOf([run(9, null, 'b'), run(8, 'failure'), run(7, 'success')], [made(7)], now)).toEqual(['a-film'])
    expect(lostOf([run(3, 'failure', 'c'), run(8, 'cancelled', 'b'), run(10, 'success', 'd')], [], now)).toEqual(['b', 'c'])
    expect(lostOf([run(8, 'failure')], [made(8)], now)).toEqual([]) // it failed after its film was there
    expect(lostOf([run(8, 'failure')], [{ ...made(8), draft: true }], now)).toEqual(['a-film']) // it broke off while its files went up: a draft is no film (E1G)
    expect(lostOf([run(8, 'failure'), run(9, null)], [], now)).toEqual([]) // ordered again, and being made
    expect(lostOf([run(8, 'failure'), run(9, 'success')], [made(9)], now)).toEqual([]) // made good
    expect(lostOf([run(8, 'failure'), run(9, 'failure')], [made(18)], now)).toEqual(['a-film']) // twice lost, named once; 18 is not 8
    expect(lostOf([run(8, 'failure')], [made(18)], now)).toEqual(['a-film'])
    expect(lostOf([run(8, 'failure', 'a-film', '2026-12-29T11:00:00Z')], [], now)).toEqual([]) // more than a day ago
    expect(lostOf([{ ...run(8, 'failure'), display_title: 'The kit' }, { ...run(9, null), display_title: 'The kit' }], [], now)).toEqual([WORDING.lineNoName])
  })
  it('YT1: an uploaded film is read from the lines exactly as the uploader writes them (the first real upload, 31 Dec 2026)', () => {
    // The record of the first film after its upload, shortened in the middle; the last four lines are the uploader's own.
    const body = 'VIDEO: How to work out an accrual: three ways to find the amount | 12 scenes, 77 spoken lines | voice bf_isabella\nFROM: LESSON-80c40721-cae2-4e9a-a787-bfe1cd8c8697\nORDERED: 2026-12-29T23:55:32.000Z\nok: sound 48 kHz\nlength 5:44 | 19.3 MB | made in 10 min\n\nYOUTUBE: eq9nvOFAIiU | private | https://youtu.be/eq9nvOFAIiU\nNOT DONE: the picture (403 forbidden): do it by hand on YouTube\nok: the captions\nDONE\n'
    const film = madeOf({ ...RELEASE, body })[0]
    expect([film.youtube, film.good, film.clock, film.from]).toEqual(['eq9nvOFAIiU', true, '5:44', ['LESSON-80c40721-cae2-4e9a-a787-bfe1cd8c8697']])
    // What YouTube did not take is said on the screen; the line of the id is not said twice.
    expect(film.says).toContain('NOT DONE: the picture (403 forbidden): do it by hand on YouTube')
    expect(film.says.some(line => line.startsWith('YOUTUBE: '))).toBe(false)
    // The id alone (the older form) is read as before; anything that is no id is none, whatever follows it.
    expect(madeOf({ ...RELEASE, body: 'VIDEO: A | 3 scenes\nYOUTUBE: eq9nvOFAIiU\nDONE' })[0].youtube).toBe('eq9nvOFAIiU')
    for (const line of ['YOUTUBE: not a number | private | https://youtu.be/eq9nvOFAIiU', 'YOUTUBE:  | private | x', 'YOUTUBE: eq9nvOFAIiU9 | private', 'YouTube, not uploaded: the picture is larger than the 2 MB YouTube takes']) expect(madeOf({ ...RELEASE, body: `VIDEO: A | 3 scenes\n${line}\nDONE` })[0].youtube).toBeNull()
  })
  it('a release that is still being filled is not shown', () => { expect([madeOf({ ...RELEASE, draft: true }), madeOf({ ...RELEASE, draft: false }).length]).toEqual([[], 1]) })
  it('a key of another form is never sent, and a repository the key cannot see is said as the key', async () => {
    github({ '/releases?per_page=20': { status: 404 }, [RUNS]: { json: {} } }); expect(await (await get('made=1')).json()).toEqual({ error: WORDING.lineKeyRefused })
    github({ '/releases?per_page=20': { bytes: '<html>private words' }, [RUNS]: { json: {} } }); expect(await (await get('made=1')).json()).toEqual({ error: WORDING.lineNotReached })
    calls.length = 0; vi.stubEnv('AB_VIDEO_KEY', 'broken\nkey_that_is_long_enough'); expect(await (await get('made=1')).json()).toEqual({ error: WORDING.lineKeyRefused })
    expect(calls).toEqual([]); expect(REPORTED.length).toBeGreaterThan(2); expect(REPORTED.map(r => String(r[1])).join()).not.toMatch(/broken|private words/)
  })
  it('stands the newest first, whatever the order of the answer', async () => {
    github({ '/releases?per_page=20': { json: ['2026-12-28T18:34:13Z', '2026-12-28T19:28:48Z', '2026-12-28T17:48:31Z'].map((published_at, i) => ({ ...RELEASE, tag_name: `video-made-${i}`, published_at })) }, [RUNS]: { json: {} } })
    expect(((await (await get('made=1')).json()) as { videos: { on: string }[] }).videos.map(v => v.on.slice(11, 13))).toEqual(['19', '18', '17'])
  })
  it('a run that stopped is no finished video, and says why', () => {
    expect(madeOf({ ...RELEASE, body: 'VIDEO: A | 3 scenes\nSTOPPED: too many lines were heard otherwise than written' })[0]).toMatchObject({ good: false, says: ['STOPPED: too many lines were heard otherwise than written'] })
    expect(madeOf({ ...RELEASE, body: 'strange words', assets: null })[0]).toMatchObject({ title: 'an-accrual-short', good: false, says: ['strange words'], files: [] })
  })
  it('a silent maker and a refused key are told apart; neither the key nor an answer is reported', async () => {
    github({ '/releases?per_page=20': 'silent', [RUNS]: { json: {} } })
    expect([(await get('made=1')).status, await (await get('made=1')).json()]).toEqual([502, { error: WORDING.lineNotReached }])
    github({ '/releases?per_page=20': { status: 401, json: { message: 'Bad credentials' } }, [RUNS]: { status: 401 } })
    expect(await (await get('made=1')).json()).toEqual({ error: WORDING.lineKeyRefused })
    github({ '/releases?per_page=20': { status: 500 }, [RUNS]: { json: {} } })
    expect(await (await get('made=1')).json()).toEqual({ error: WORDING.lineNotReached })
    expect(REPORTED.length).toBeGreaterThan(2); expect(JSON.stringify(REPORTED)).not.toMatch(new RegExp(`${KEY}|Bad credentials`))
  })
})

describe('an order', () => {
  it('puts the script into its own folder, new or again, with the time of the order', async () => {
    github({ [`GET ${''}`]: { status: 404 }, [RUNS]: { json: { workflow_runs: [{ status: 'in_progress' }] } }, [`PUT https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: { status: 201 } })
    const r = await orderVideo(FILE); expect([r.status, await r.json()]).toEqual([200, { ordered: 'an-accrual-short' }])
    const put = JSON.parse(calls[calls.length - 1].body) as Record<string, string>, script = JSON.parse(Buffer.from(put.content, 'base64').toString('utf8')) as Record<string, string>
    expect([put.message, put.branch, 'sha' in put, script.title]).toEqual(['video: an-accrual-short', 'main', false, 'An accrual']); expect(Date.parse(script.ordered)).toBeGreaterThan(0)
    github({ [`GET https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: { json: { sha: 'abc' } }, [RUNS]: { json: { workflow_runs: [{ status: 'completed', display_title: 'video: an-accrual-short' }] } }, [`PUT https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: { status: 200 } })
    await orderVideo(FILE); expect((JSON.parse(calls[calls.length - 1].body) as { sha: string }).sha).toBe('abc')
  })
  it('waits when ten are made or waiting; says when it was not taken; takes only a plain name', async () => {
    github({ [RUNS]: { json: { workflow_runs: [{ status: 'in_progress' }, ...Array.from({ length: 9 }, () => ({ status: 'queued' }))] } } })
    // The same script while it waits or is made: one film of it is enough.
    github({ [RUNS]: { json: { workflow_runs: [{ status: 'queued', display_title: 'video: an-accrual-short' }] } } }); expect(await (await orderVideo(FILE)).json()).toEqual({ error: WORDING.lineAlready }); expect(calls.some(c => c.method === 'PUT')).toBe(false)
    github({ [RUNS]: { json: { workflow_runs: [{ status: 'in_progress' }, ...Array.from({ length: 9 }, () => ({ status: 'queued' }))] } } })
    const busy = await orderVideo(FILE); expect([busy.status, await busy.json()]).toEqual([409, { error: WORDING.lineBusy }]); expect(calls.some(c => c.method === 'PUT')).toBe(false)
    github({ [RUNS]: { json: {} }, [`PUT https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: { status: 409 } })
    expect(await (await orderVideo(FILE)).json()).toEqual({ error: WORDING.lineNotOrdered })
    github({ [RUNS]: { json: {} }, [`GET https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: { status: 500 } })
    expect(await (await orderVideo(FILE)).json()).toEqual({ error: WORDING.lineNotReached })
    github({ [RUNS]: { json: {} }, [`PUT https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: 'silent' })
    expect(await (await orderVideo(FILE)).json()).toEqual({ error: WORDING.lineMaybeOrdered })
    // A fault of GitHub's own does not prove that the script was not taken.
    github({ [RUNS]: { json: {} }, [`PUT https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: { status: 502 } }); expect(await (await orderVideo(FILE)).json()).toEqual({ error: WORDING.lineMaybeOrdered })
    REPORTED.length = 0; github({ [RUNS]: { json: {} }, [`GET https://api.github.com/repos/AccountingBody-HQ/ab-post${PATH}`]: { bytes: '<html>private words' } }); expect(await (await orderVideo(FILE)).json()).toEqual({ error: WORDING.lineNotReached })
    github({ '/releases/assets/9': { bytes: 'private words' } }); expect((await get('file=9')).status).toBe(502); expect(REPORTED.map(r => String(r[1])).join()).toBe('Error: an answer that is no JSON,Error: an answer that is no JSON')
    calls.length = 0
    for (const name of ['../out/x.json', 'A.json', 'a b.json', '.json']) expect((await orderVideo({ ...FILE, name })).status).toBe(400)
    expect(calls).toEqual([])
  })
})

describe('a file', () => {
  const about = { '/releases/assets/9': { json: { name: 'x.mp4' } } }
  it('comes through our server, whole or in the part the player asks for, never kept by anyone', async () => {
    github({ ...about, '/releases/assets/9 bytes': { bytes: 'film', headers: { 'content-length': '4', 'content-type': 'application/octet-stream', 'set-cookie': 'a=b' } } })
    const whole = await get('file=9'); expect([whole.status, whole.headers.get('Content-Type'), whole.headers.get('Cache-Control'), whole.headers.get('X-Content-Type-Options'), whole.headers.get('set-cookie'), await whole.text()]).toEqual([200, 'video/mp4', 'private, no-store', 'nosniff', null, 'film'])
    expect('Range' in calls[1].headers).toBe(false)
    github({ ...about, '/releases/assets/9 bytes': { status: 206, bytes: 'fi', headers: { 'content-range': 'bytes 0-1/4' } } }); calls.length = 0
    const part = await get('file=9', { range: 'bytes=0-' }); expect([part.status, part.headers.get('content-range'), calls[1].headers.Range]).toEqual([206, 'bytes 0-1/4', 'bytes=0-3999999'])
  })
  it('only a file of a known kind and a plain number', async () => {
    github({ '/releases/assets/9': { json: { name: 'page.html' } } }); expect((await get('file=9')).status).toBe(404)
    calls.length = 0; for (const f of ['../1', '0', 'x', '', '1e3']) expect((await get(`file=${encodeURIComponent(f)}`)).status).toBe(404); expect(calls).toEqual([])
    github({ ...about, '/releases/assets/9 bytes': { status: 416 } }); expect((await get('file=9', { range: 'bytes=900-' })).status).toBe(416)
  })
  it('a part is what a player asks for, four million bytes at the most', () => {
    expect([partOf('bytes=0-'), partOf('bytes=5-9'), partOf('bytes=10-99999999'), partOf('bytes=9-5'), partOf('bytes=-5'), partOf('bytes=0-1,4-5'), partOf(null)]).toEqual(['bytes=0-3999999', 'bytes=5-9', 'bytes=10-4000009', undefined, undefined, undefined, undefined])
  })
})
