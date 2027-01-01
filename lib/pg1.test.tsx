// Release PG1: what the approved plan of the course system still lacked (its sections 4, 8 and 10): the news round-up, the place
// of a film on YouTube and in the podcast, the way from a text to its episode, and the next step of everything in the making.
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FilmOutput, FilmMaterial, Brief } from '@/lib/content-engine'
import { compilePrompt, isCompiled, runGate, validateBrief } from '@/lib/content-engine'
import { FILM_MATERIALS, NEWS_FILM_BRIEF, filmOutput } from '@/lib/content-engine/fixtures/film'
import type { MadeVideo } from '@/lib/content-studio/video-line'

const W = vi.hoisted(() => ({ lesson: null as unknown, note: null as unknown, tables: {} as Record<string, unknown>, rpc: {} as Record<string, unknown>, made: null as unknown, links: null as unknown, calls: [] as unknown[] }))
vi.stubGlobal('React', React)
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@/lib/subjects', () => ({ readSubjects: async () => [] }))
vi.mock('@/lib/content-studio/lesson-source', async orig => ({ ...(await orig<object>()), readLessonSource: async () => W.lesson }))
vi.mock('@/lib/content-studio/note', async orig => ({ ...(await orig<object>()), readStudyNote: async () => W.note }))
vi.mock('@/lib/content-studio/video-line', async orig => ({ ...(await orig<object>()), handleVideoList: async () => { if (W.made instanceof Promise) return W.made; return W.made } }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => {
  const chain = (table: string): unknown => new Proxy({}, { get: (_t, k) => (k === 'then' ? (ok: (v: unknown) => void) => ok(W.tables[table] instanceof Error ? { data: null, error: { code: 'XX000' } } : { data: W.tables[table] ?? [], error: null }) : (...a: unknown[]) => { W.calls.push([table, k, ...a]); return chain(table) }) })
  return { from: chain, rpc: async (name: string, a: { p_course: string }) => { const v = (W.rpc[name] as Record<string, unknown> | undefined)?.[a.p_course]; return v instanceof Error ? { data: null, error: { code: 'XX000' } } : { data: v ?? null, error: null } } }
} }))

import { ListenLink } from '@/components/podcast/Podcast'
import { changed, episodeFiles } from '@/components/content-studio/podcast-view'
import { filmChoicesOf, textsFor } from '@/components/content-studio/film-view'
import WaitingSteps from '@/components/content-studio/WaitingSteps'
import { placeOfFilm } from '@/lib/content-studio/film-place'
import { parseFilmChoices } from '@/lib/content-studio/film'
import { contentWaiting, countsOf, courseStep, filmsToWatch, newsStep } from '@/lib/content-waiting'
import { packOf, seasonOf } from '@/lib/podcast/episode'
import { episodeOf } from '@/lib/podcast/public'

const SECOND: FilmMaterial = { id: 'm2', kind: 'news', title: 'A register is late', sources: [{ id: 's3', line: 'Register of Company Notices, Notice of 2 May 2026 (invented for tests)' }], text: `On 2 May 2026 the register said that 340 companies had filed late. [s3] ${'It gave no reasons and named no company. [s3] '.repeat(20)}` }
const ROUND: Brief = { ...NEWS_FILM_BRIEF, topic: 'A round-up of 2 news items', film: { format: 'news-round-up', materials: [{ ...FILM_MATERIALS[2], id: 'm1' }, SECOND] } }
const video = (over: Partial<MadeVideo>): MadeVideo => ({ tag: 'video-a-1', name: 'a', title: 'A', on: '2026-12-20T10:00:00Z', good: true, from: [], youtube: null, clock: '6:00', ordered: null, says: [], files: [{ id: 1, name: 'a.mp4', kind: 'video' }, { id: 2, name: 'a.mp3', kind: 'sound' }, { id: 3, name: 'a-upload-pack.txt', kind: 'texts' }, { id: 4, name: 'a.srt', kind: 'captions' }], ...over })
beforeEach(() => { Object.assign(W, { lesson: null, note: null, tables: {}, rpc: {}, made: Response.json({ videos: [] }), calls: [] }); vi.spyOn(console, 'error').mockImplementation(() => {}) })

it('an episode whose season alone was changed asks before it is left', () => {
  const t = { title: 'a', notes: 'b', transcript: 'c', season: '' }
  expect([changed(t, { ...t }), ...(['title', 'notes', 'transcript', 'season'] as const).map(k => changed(t, { ...t, [k]: 'x' }))]).toEqual([false, true, true, true, true])
})

describe('the news round-up', () => {
  it('is made from two to eight news items, and tells its writer to tell every one', () => {
    expect(validateBrief(ROUND).findings).toEqual([])
    const one = validateBrief({ ...ROUND, film: { format: 'news-round-up', materials: ROUND.film?.materials.slice(0, 1) ?? [] } }).findings.map(f => f.message)
    expect(one).toEqual(['This film is made from 2 to 8 published texts.'])
    const c = compilePrompt(ROUND); if (!isCompiled(c)) throw new Error('not compiled')
    expect(c.text).toContain('and tells every one of them'); expect(c.text).not.toContain('not every text needs to be used'); expect(c.text).toContain('Every item of MATERIAL is named by a scene'); expect(c.text).toContain('EVERY item of MATERIAL is told')
    const brief = compilePrompt(NEWS_FILM_BRIEF); expect(isCompiled(brief) && brief.text.includes('Every item of MATERIAL is named by a scene')).toBe(false)
  })
  it('the check names an item that no scene tells; a source that a scene names is enough', () => {
    const c = compilePrompt(ROUND); if (!isCompiled(c)) throw new Error('not compiled')
    const told = (change: (o: FilmOutput) => void) => { const o = filmOutput(c); change(o); return runGate(JSON.stringify(o), c).findings.map(f => f.message).filter(m => m.includes('is told in no scene')) }
    expect(told(o => o.film.scenes.forEach(s => { s.sources = ['s1'] }))).toEqual(['The item "A register is late" is told in no scene; a round-up tells every item it is made from.'])
    expect(told(o => o.film.scenes.forEach((s, i) => { s.sources = [i % 2 ? 's1' : 's3'] }))).toEqual([])
  })
  it('the server and the screen take it only from news items, two at the least', () => {
    const body = { film: 'news-round-up', topic: '', texts: ['news:a-b', 'news:c-d'] }
    expect(parseFilmChoices(body)).toEqual(body)
    for (const texts of [['news:a-b'], ['news:a-b', 'AB-ART-00101'], []]) expect(parseFilmChoices({ ...body, texts })).toBeNull()
    expect(parseFilmChoices({ ...body, topic: 'x' })).toBeNull()
    const chosen = [{ id: 'AB-ART-00101', title: 'N' }, { id: 'news:a-b', title: 'A' }, { id: 'news:c-d', title: 'B' }]
    expect(filmChoicesOf('news-round-up', 'left from before', chosen, '', '2026-04-06')).toEqual(body); expect(filmChoicesOf('news-round-up', '', chosen.slice(0, 2), '', null)).toBeNull()
    expect([textsFor('news-round-up', chosen).length, textsFor('documentary', chosen).length]).toEqual([2, 3])
  })
})

describe('where a film belongs', () => {
  const LESSON = 'LESSON-00000000-0000-4000-8000-00000000000a'
  it('a lesson to its course, a note to its subject, the news and the documentaries each to their own', async () => {
    W.lesson = { kind: 'found', note: { lesson: { course: 'Accruals and prepayments, step by step' } } }; W.note = { kind: 'found', note: { category: 'financial-accounting' } }
    expect(await placeOfFilm({ name: 'what-is-an-accrual', from: [LESSON] })).toEqual({ playlist: 'Accruals and prepayments, step by step', season: 'Accruals and prepayments, step by step' })
    // A lesson about the news is a lesson.
    expect((await placeOfFilm({ name: 'accounts-in-the-news', from: [LESSON] }))?.season).toBe('Accruals and prepayments, step by step')
    expect(await placeOfFilm({ name: 'an-accrual-short', from: ['AB-ART-00101'] })).toEqual({ playlist: 'Financial Accounting', season: '' })
    expect(await placeOfFilm({ name: 'the-spring-news', from: [] })).toEqual({ playlist: 'News and analysis', season: 'News and analysis' })
    expect(await placeOfFilm({ name: 'cash-documentary', from: ['AB-ART-1', 'AB-ART-2'] })).toEqual({ playlist: 'Documentaries', season: 'Documentaries' })
    expect(await placeOfFilm({ name: 'an-old-film', from: [] })).toEqual({ playlist: '', season: '' })
  })
  it('a text that could not be read is told; one that is gone gives no place; a long name is cut at a word', async () => {
    W.lesson = { kind: 'error' }; expect(await placeOfFilm({ name: 'x', from: [LESSON] })).toBeNull()
    W.lesson = { kind: 'not-found' }; expect(await placeOfFilm({ name: 'x', from: [LESSON] })).toEqual({ playlist: '', season: '' })
    W.lesson = { kind: 'found', note: { lesson: { course: `A <b> ${'long '.repeat(30)}` } } }; const season = (await placeOfFilm({ name: 'x', from: [LESSON] }))?.season ?? ''
    expect(season.length).toBeLessThanOrEqual(100); expect(season).toMatch(/^A b long .*long$/); expect(seasonOf(season)).toBe(season)
  })
})

describe('the sound of a film as an episode', () => {
  it('a documentary and a news film give their sound, with the captions as their words; a lesson\'s video does not', () => {
    expect(episodeFiles(video({ name: 'cash-documentary', from: ['AB-ART-1'] }))).toEqual({ sound: 2, pack: 3, transcript: 4, captions: true }); expect(episodeFiles(video({ name: 'spring-news' }))).toMatchObject({ captions: true })
    for (const none of [video({ name: 'accruals' }), video({ name: 'accounts-in-the-news', from: ['AB-ART-1'] }), video({ name: 'spring-news', good: false }), video({ name: 'spring-news', files: [] })]) expect(episodeFiles(none)).toBeNull()
  })
  it('the title and the notes are found behind the texts for YouTube', () => {
    expect(packOf('YOUTUBE TITLE\nX\n\nYOUTUBE TAGS\na, b\n\nPODCAST EPISODE TITLE\nThe spring\n\nPODCAST SHOW NOTES\nOne.\n\nTwo.\n')).toEqual({ title: 'The spring', notes: 'One.\n\nTwo.' })
    expect(packOf('YOUTUBE TITLE\nX\n')).toBeNull()
  })
})

describe('from a text to its episode', () => {
  it('the newest episode of that very text is linked; nothing on EthioTax, without a text, or when the read fails', async () => {
    W.tables = { media_items: [{ made_from: 'a', slug: 'new', title: 'New', seconds: 65 }, { made_from: 'a', slug: 'old', title: 'Old', seconds: 60 }, { made_from: 'b', slug: 'x', title: 'X', seconds: 0 }] }
    expect(await episodeOf('a', false)).toMatchObject({ slug: 'new' }); expect([await episodeOf('a', true), await episodeOf('b', false), await episodeOf(undefined, false)]).toEqual([null, null, null])
    const html = renderToStaticMarkup(<ListenLink episode={{ of: 'a', slug: 'new', title: 'New', seconds: 65 }} />)
    expect(html).toContain('href="/podcast/new"'); expect(html).toContain('1:05'); expect(html).not.toContain('<audio'); expect(renderToStaticMarkup(<ListenLink episode={null} />)).toBe('')
  })
})

describe('the next step of everything in the making', () => {
  const part = (kind: string, state: string) => ({ kind, state })
  it('a course: lessons, tests, checks, a signature, and then it is published', () => {
    const steps = [[part('claims', 'fresh'), part('claims', 'missing'), part('item', 'missing')], [part('claims', 'unchecked'), part('item', 'missing'), part('item', 'made')], [part('claims', 'old'), part('academic', 'unchecked')], [part('claims', 'fresh'), part('claims', 'uncited'), part('academic', 'old')], [part('claims', 'fresh'), part('claims', 'uncited'), part('item', 'made'), part('academic', 'fresh')]]
    expect(steps.map(s => courseStep(s, false).step)).toEqual(['Write its lessons: 1 of 2 are written', 'Make its tests: 1 of 2 are made', 'Run its checks: 2 are open', 'Run its last check', 'Read it and sign it'])
    expect(steps.map(s => courseStep(s, false).person)).toEqual([null, null, null, null, 'courseSign']); expect(courseStep(steps[4], true)).toEqual({ step: 'Signed: publish it', person: 'coursePublish' })
  })
  it('a news item: its facts, a signature, and then it is published; a mark of an earlier text counts for nothing', () => {
    expect([{ text_mark: 'b' }, { text_mark: 'b', checked_mark: 'a', signed_mark: 'a' }, { text_mark: 'b', checked_mark: 'b' }, { text_mark: 'b', checked_mark: 'b', signed_mark: 'b' }, { text_mark: '', checked_mark: '', signed_mark: '' }].map(n => newsStep(n).person)).toEqual([null, null, 'newsSign', 'newsPublish', null])
  })
  it('a film: finished, not on YouTube, and the newest of its name', () => {
    expect(filmsToWatch({ videos: [video({ title: 'New', on: '2026-12-22' }), video({ title: 'Old' }), video({ name: 'b', title: 'Up', youtube: 'abcdefghijk' }), video({ name: 'c', title: 'Bad', good: false }), video({ name: 'd-episode', title: 'Sound', files: [{ id: 1, name: 'd.mp3', kind: 'sound' }] })] })).toEqual(['New'])
  })
  it('are read for the page and counted for the Command Centre; a sign-off of an earlier state is none', async () => {
    W.tables = { courses: [{ id: 'c1', title: 'One' }, { id: 'c2', title: 'Two' }, { id: 'c3', title: 'Three' }], course_designs: [{ course_id: 'c1', state: 'approved' }, { course_id: 'c2', state: 'draft' }], course_signoffs: [{ state_stamp: 'now' }], news_items: [{ title: 'N', text_mark: 'b', checked_mark: 'b', signed_mark: null }], studio_shelf: [{ title: 'Accruals: ten questions' }, { title: 'Prepayments' }] }
    W.rpc = { course_quality_state: { c1: [part('claims', 'fresh')] }, course_state_stamp: { c1: 'now' } }; W.made = Response.json({ videos: [video({})] })
    const all = await contentWaiting('/x')
    expect(all.courses).toEqual([{ title: 'One', href: '/x/course-planner?course=c1', step: 'Signed: publish it', person: 'coursePublish' }, { title: 'Two', href: '/x/course-planner?course=c2', step: 'Read its design and approve it', person: null }, { title: 'Three', href: '/x/course-planner?course=c3', step: 'Make its design', person: null }])
    expect(countsOf(all)).toEqual({ courseSign: 0, coursePublish: 1, newsSign: 1, newsPublish: 0, filmWatch: 1, shelfRead: 2 }); expect(all.shelf?.[0]).toEqual({ title: 'Accruals: ten questions', step: 'Read it, then publish it or send it back', href: '/x/content-studio', person: 'shelfRead' })
    expect(W.calls).toContainEqual(['studio_shelf', 'eq', 'state', 'waiting']); expect(renderToStaticMarkup(<WaitingSteps waiting={all} />)).not.toContain('ten questions')
    W.rpc.course_state_stamp = { c1: 'later' }; W.made = Response.json({ videos: [] }); expect(countsOf(await contentWaiting('/x'))).toMatchObject({ courseSign: 1, coursePublish: 0, filmWatch: 0 })
    expect(W.calls).toContainEqual(['course_signoffs', 'is', 'withdrawn_at', null])
  })
  it('one group that could not be read is said, and hides none of the others', async () => {
    W.tables = { courses: new Error('x'), studio_shelf: new Error('x'), news_items: [{ title: 'N', text_mark: 'b' }] }; W.made = Response.json({}, { status: 502 })
    const all = await contentWaiting('/x'); expect([all.courses, all.news?.length, all.films]).toEqual([null, 1, null]); expect(countsOf(all)).toMatchObject({ courseSign: null, newsSign: 0, filmWatch: null, shelfRead: null })
    const html = renderToStaticMarkup(<WaitingSteps waiting={all} />); expect(html).toContain('The courses could not be read just now.'); expect(html).toContain('News · Have its facts checked'); expect(html).not.toContain('Nothing is in the making.')
    expect(renderToStaticMarkup(<WaitingSteps waiting={{ courses: [], news: [], films: [], shelf: [] }} />)).toContain('Nothing is in the making.')
    W.tables = { courses: [{ id: 'c1', title: 'One' }], course_designs: [{ course_id: 'c1', state: 'approved' }] }; W.rpc = { course_quality_state: { c1: new Error('x') } }; expect((await contentWaiting('/x')).courses).toBeNull()
  })
  it('a video maker that does not answer holds the page six seconds at the most', async () => {
    vi.useFakeTimers(); W.made = new Promise(() => {}); const all = contentWaiting('/x'); await vi.advanceTimersByTimeAsync(6001); expect((await all).films).toBeNull(); vi.useRealTimers()
  })
})
