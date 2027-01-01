// A film that a person made public on YouTube goes onto its own page by itself (FM1), by the rules of the press and never
// against what a person decided.
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const S = vi.hoisted(() => ({ videos: [] as Record<string, unknown>[], on: true, ok: true, pages: {} as Record<string, { state: string; public_address: string | null }[] | 'gone' | 'broken'>, acts: [] as unknown[][], answer: 200, asked: [] as unknown[][], pagesOf: null as Record<string, unknown>[][] | null, bad: 0 }))
vi.mock('./video-line', () => ({ handleVideoList: async (page = 1) => (S.ok && page !== S.bad ? Response.json({ on: S.on, open: 0, lost: [], videos: S.pagesOf ? S.pagesOf[page - 1] : S.videos, more: S.pagesOf ? page < S.pagesOf.length : false }) : Response.json({ error: 'x' }, { status: 502 })) }))
vi.mock('./video-publish', () => ({ actOnVideo: async (...args: unknown[]) => { S.acts.push(args); return { status: S.answer, body: {} } } }))
vi.mock('@/lib/media-record', () => ({ noteById: async (id: string) => (S.pages[id] === 'gone' ? { ok: false, status: 404, error: 'gone' } : { ok: true, note: { id, updatedAt: '2026-12-01' } }) }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => ({ from: (table: string) => { const filters: unknown[] = [table]; const q = { select: () => q, eq: (...a: unknown[]) => { filters.push(a); return q }, in: (...a: unknown[]) => { filters.push(a); return q }, limit: async () => { S.asked.push(filters); const note = String((filters[1] as unknown[])[1]), rows = S.pages[note]; return rows === 'broken' ? { data: null, error: { code: 'XX000' }, status: 500 } : { data: rows ?? [], error: null, status: 200 } } }; return q } }) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => undefined }))
import { FILMS_A_RUN, filmsOntoPages, filmsWithPage, turnOf } from './film-pages'
import { contentWaiting } from '@/lib/content-waiting'
import { GET } from '@/app/api/cron/film-pages/route'

const film = (n: number, over: Record<string, unknown> = {}) => ({ tag: `video-film-${n}-${n}`, name: `film-${n}`, title: `Film ${n}`, on: '2027-01-01T10:00:00Z', good: true, from: [`AB-ART-${n}`], youtube: `abcdefghij${n % 10}`, clock: '5:00', ordered: null, says: [], files: [{ id: n, name: 'f.mp4', kind: 'video' }], ...over })
const address = (n: number) => `https://www.youtube.com/watch?v=abcdefghij${n}`
beforeEach(() => { Object.assign(S, { videos: [film(1)], on: true, ok: true, pages: {}, acts: [], answer: 200, asked: [], pagesOf: null, bad: 0 }); vi.spyOn(console, 'error').mockImplementation(() => undefined) })

describe('films onto their pages', () => {
  it('does the one press for a film whose page has none, with no "sure" and no "older"', async () => {
    expect(await filmsOntoPages()).toEqual({ looked: 1, placed: 1, waiting: 0 }); expect(S.acts).toEqual([['on-note', 'video-film-1-1']])
    expect(S.asked).toEqual([['media_items', ['made_from', 'AB-ART-1'], ['kind', 'lesson-video'], ['state', ['published', 'withdrawn']]]])
    S.answer = 409; expect(await filmsOntoPages()).toEqual({ looked: 1, placed: 0, waiting: 1 })
  })
  it('never acts where a person decided: a page that shows a film keeps it, and a film taken off is not put back', async () => {
    for (const rows of [[{ state: 'published', public_address: address(9) }], [{ state: 'published', public_address: null }], [{ state: 'withdrawn', public_address: address(1) }]]) { S.pages['AB-ART-1'] = rows; expect(await filmsOntoPages()).toEqual({ looked: 0, placed: 0, waiting: 0 }) }
    expect(S.acts).toEqual([])
    // Another film was taken off once: this one is a new one.
    S.pages['AB-ART-1'] = [{ state: 'withdrawn', public_address: address(9) }]; expect((await filmsOntoPages()).placed).toBe(1)
  })
  it('asks nothing of a page that is not public or not known, and looks at a few films a run', async () => {
    for (const bad of ['gone', 'broken'] as const) { S.pages['AB-ART-1'] = bad; expect((await filmsOntoPages()).looked).toBe(0) }
    S.pages = {}; S.videos = Array.from({ length: FILMS_A_RUN + 3 }, (_, i) => film(i + 1)); expect((await filmsOntoPages()).looked).toBe(FILMS_A_RUN)
  })
  it('films that cannot go on never hold back the ones behind them: each has its turn in a few hours (CW7)', async () => {
    S.videos = Array.from({ length: 19 }, (_, i) => film(i + 1)); S.answer = 409; const seen = new Set<unknown>()
    for (let h = 0; h < 19; h++) { S.acts = []; const run = await filmsOntoPages(undefined, h * 3_600_000); expect([run.looked, run.placed, run.waiting]).toEqual([FILMS_A_RUN, 0, 19]); S.acts.forEach(a => seen.add(a[1])) }
    expect(seen.size).toBe(19); expect(turnOf([1, 2, 3], 5)).toEqual([1, 2, 3])
  })
  it('looks past the newest twenty, and does nothing on a list that could not be read whole (CW7)', async () => {
    S.pagesOf = [[film(2, { name: 'x-short' })], [film(1), film(2, { name: 'x-short' })]]; expect((await filmsOntoPages()).placed).toBe(1)
    S.bad = 2; S.acts = []; expect((await filmsOntoPages()).looked).toBeNull(); expect(S.acts).toEqual([])
    S.bad = 0; S.pagesOf = Array.from({ length: 9 }, (_, i) => [film(i + 1)]); S.pages = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`AB-ART-${i + 1}`, []])); expect((await filmsOntoPages()).looked).toBe(6)
  })
  it('takes finished lesson films that stand on YouTube only, and the newest of a name', () => {
    const list = [film(1), film(2, { youtube: null }), film(3, { good: false }), film(4, { name: 'film-4-short' }), film(5, { from: ['AB-ART-1', 'AB-ART-2'] }), film(6, { clock: null }), film(1, { tag: 'video-film-1-8', on: '2027-01-02T10:00:00Z', youtube: null })]
    expect(filmsWithPage(list as never).map(v => v.tag)).toEqual([]); expect(filmsWithPage(list.slice(0, 6) as never).map(v => v.tag)).toEqual(['video-film-1-1'])
  })
  it('the list of what waits names a film that is up and not on its page yet, before those still to be uploaded', async () => {
    S.videos = [film(1), film(2, { youtube: null }), film(3)]; S.pages['AB-ART-3'] = [{ state: 'published', public_address: address(3) }]
    expect((await contentWaiting('/team')).films).toEqual([{ title: 'Film 1', step: 'Watch it on YouTube and make it public there. If it is public already, show it on its page here', href: '/team/content-studio?tool=video', person: 'filmWatch' }, { title: 'Film 2', step: 'Watch it, then upload it to YouTube', href: '/team/content-studio?tool=video', person: 'filmWatch' }])
  })
  it('without the maker nothing is looked at', async () => {
    S.on = false; expect(await filmsOntoPages()).toEqual({ looked: null, placed: 0, waiting: 0 }); S.on = true; S.ok = false; expect((await filmsOntoPages()).looked).toBeNull(); expect(S.acts).toEqual([])
  })
  it('is started by the timetable alone, and answers with counts', async () => {
    const ask = (key?: string) => GET(new NextRequest('https://x/api/cron/film-pages', key ? { headers: { authorization: `Bearer ${key}` } } : undefined))
    vi.stubEnv('CRON_SECRET', 'the-key'); expect([(await ask()).status, (await ask('wrong')).status]).toEqual([401, 401]); expect(S.acts).toEqual([])
    const ok = await ask('the-key'); expect([ok.status, await ok.json()]).toEqual([200, { looked: 1, placed: 1, waiting: 0 }])
    vi.stubEnv('CRON_SECRET', ''); expect((await ask('the-key')).status).toBe(503); vi.unstubAllEnvs()
  })
})
