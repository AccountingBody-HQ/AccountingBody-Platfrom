// Films in the Content Studio (C6, D2): the texts are read again from the database, their sources are numbered through, the checked
// script becomes the maker's one file, and nothing is stored. No company, person or figure here is real.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, runGate, type FilmOutput } from '@/lib/content-engine'
import { FILM_MATERIALS, filmOutput } from '@/lib/content-engine/fixtures/film'
import { FILM_PURPOSE } from '@/lib/content-engine/blueprints/film-script'
import { MAX_OUTPUT_TOKENS_SCRIPT } from './config'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { NOTE_ROW, TAX_ROW } from './fixtures/notes'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({ signedIn: true, db: null as unknown, ai: [] as { text: string; max: number }[], ordered: [] as { name: string; text: string }[] }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({ isAuthenticated: async () => state.signedIn, signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }) }))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => fakeWriteClient(state.db as FakeWriteDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('./ai', () => ({ askAi: async (text: string, max: number) => { state.ai.push({ text, max }); return { ok: true, text: 'RAW' } } }))
vi.mock('./video-line', () => ({ orderVideo: async (file: { name: string; text: string }) => { state.ordered.push(file); return NextResponse.json({ ordered: file.name }) } }))

import { filmFile, filmPreview, materialsOf, namedSources, newsText, parseFilmChoices, prepareFilm, readFilmText } from './film'
import { handleCheck, handleGenerate, handlePrompt } from './http'

const paragraph = (text: string) => ({ type: 'paragraph', text })
const NEWS = {
  slug: 'marlow-vale-reports', kind: 'brief', status: 'published', title: 'Marlow Vale Bakeries reports a profit and a fall in cash', summary: 'A growing bakery company reported a profit of £4.2 million and used £6.8 million of cash.',
  sections: [{ id: 'what-happened', blocks: FILM_MATERIALS[2].text.split('\n').map(paragraph) }, { id: 'our-reading', blocks: [paragraph('Our reading: compare sales with what customers owe. [s1][s7]')] }, { id: 'sources-used', blocks: [paragraph('[s1] The annual report.')] }],
  sources: [{ mark: 's1', title: 'Annual report 2025', publisher: 'Marlow Vale Bakeries plc', address: 'https://example.org/report', readOn: '2026-04-15', kind: 'official' }, { mark: 's2', title: 'Notice of 14 April 2026', publisher: 'Register of Company Notices', address: 'https://example.org/notice', readOn: '2026-04-15', kind: 'official' }],
  happened_on: '2026-03-04', show_on_sites: ['ab'], corrections: [], interest: 'None.', published_at: '2026-04-16T09:00:00Z',
}
const noteRow = (id: string, title: string, text: string) => ({ ...NOTE_ROW, content_id: id, slug: title.toLowerCase().replace(/[^a-z]+/g, '-'), title, content: text.split('\n').map(p => `<p>${p.replace(/&/g, '&amp;')}</p>`).join('') })
const ONE = noteRow('AB-ART-00101', FILM_MATERIALS[0].title, FILM_MATERIALS[0].text), TWO = noteRow('AB-ART-00102', FILM_MATERIALS[1].title, FILM_MATERIALS[1].text)
const DOC = { film: 'documentary', topic: 'Why a company can make a profit and run out of cash', texts: ['AB-ART-00101', 'AB-ART-00102', 'news:marlow-vale-reports'] } as const
const SHORT = { film: 'news-brief', topic: '', texts: ['news:marlow-vale-reports'] } as const

async function call(handler: (r: NextRequest) => Promise<NextResponse>, body: unknown) {
  const res = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) }))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}
const prepared = async (choices: Record<string, unknown> = DOC) => { const c = parseFilmChoices(choices); const made = c && await prepareFilm(c); if (!made || !made.ok) throw new Error(made ? made.message : 'no choices'); return made }

let db: FakeWriteDb
beforeEach(() => {
  Object.assign(state, { signedIn: true, ai: [], ordered: [] })
  db = fakeWriteDb({ articles: [{ ...ONE }, { ...TWO }, { ...TAX_ROW }, { ...NOTE_ROW, content_id: 'AB-ART-00045', slug: 'et', canonical_owner: 'ethiotax', show_on_sites: ['et'] }], question_sets: [], news_items: [{ ...NEWS }, { ...NEWS, slug: 'a-draft', status: 'draft' }, { ...NEWS, slug: 'for-et', show_on_sites: ['et'] }] })
  state.db = db
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the choices of a film', () => {
  it('are taken only whole', () => {
    expect(parseFilmChoices(DOC)).toEqual(DOC); expect(parseFilmChoices(SHORT)).toEqual(SHORT)
    expect(parseFilmChoices({ ...DOC, topic: '  Why\n cash? ', validAsAt: '2026-04-06' })).toEqual({ ...DOC, topic: 'Why cash?', validAsAt: '2026-04-06' })
    for (const wrong of [null, [], { ...DOC, film: 'opera' }, { ...DOC, topic: ' ' }, { ...DOC, topic: 7 }, { ...DOC, topic: 'x'.repeat(201) }, { ...DOC, texts: [] }, { ...DOC, texts: 'AB-ART-00101' }, { ...DOC, texts: ['AB-ART-1', 'AB-ART-1'] }, { ...DOC, texts: Array.from({ length: 9 }, (_, i) => `AB-ART-${i}`) }, { ...DOC, texts: ['news:../x'] }, { ...DOC, texts: ['AB-QZ-1'] }, { ...DOC, validAsAt: 'soon' },
      { ...SHORT, topic: 'x' }, { ...SHORT, texts: ['AB-ART-00101'] }, { ...SHORT, texts: ['news:a-b', 'news:c-d'] }]) expect(parseFilmChoices(wrong)).toBeNull()
  })
})

describe('the prompt of a film', () => {
  it('TD3: in none of the four formats does its purpose or its text ask for a source on the screen or by name (his rule of 1 January 2027)', () => {
    for (const [format, purpose] of Object.entries(FILM_PURPOSE)) expect([format, /source/i.test(purpose)]).toEqual([format, false])
    const src = readFileSync(join(process.cwd(), 'lib/content-engine/compiler.ts'), 'utf8')
    expect(src).not.toContain('Name those sources'); expect(src).toContain('In a "sources" list give those ids, never')
  })
})

describe('the texts of a film', () => {
  it('a news item is read as a visitor reads it, without its list of sources, and a mark of no source is taken out', async () => {
    const read = await readFilmText('news:marlow-vale-reports'); if (read.kind !== 'found') throw new Error(read.kind)
    expect(read.text).toMatchObject({ kind: 'news', newsKind: 'brief', link: 'https://accountingbody.com/news/marlow-vale-reports', sources: [{ mark: 's1', line: 'Marlow Vale Bakeries plc, Annual report 2025', address: 'https://example.org/report' }, { mark: 's2' }] })
    expect(read.text.text).toContain('What happened\nOn 4 March 2026'); expect(read.text.text).not.toContain('The annual report.')
    const { materials } = materialsOf([read.text]); expect(materials[0].text).toContain('what customers owe. [s1]'); expect(materials[0].text).not.toContain('[s7]')
  })
  it('sources are counted on through all texts, and the marks follow', () => {
    const item = newsText(NEWS); if (!item) throw new Error('no item')
    const { materials, places } = materialsOf([item, { ...item, id: 'news:other' }])
    expect(materials.map(m => m.sources.map(s => s.id))).toEqual([['s1', 's2'], ['s3', 's4']]); expect(materials[1].text).toContain('announced a loan of £10 million and shorter terms for new customers. [s4]'); expect(materials[1].text).not.toContain('[s1]')
    expect([places.get('s3'), places.get('s1')?.from]).toEqual([{ line: 'Marlow Vale Bakeries plc, Annual report 2025', address: 'https://example.org/report', from: 1 }, 0])
  })
  it('only what a visitor of our site can read is a text', async () => {
    for (const id of ['news:a-draft', 'news:for-et', 'news:nowhere', 'AB-ART-99999']) expect([id, (await readFilmText(id)).kind]).toEqual([id, 'not-found'])
    expect((await readFilmText('AB-ART-00045')).kind).toBe('parked')
    // Only what is published is asked for: a draft never leaves the database, not even one that would hide the published item.
    state.db = fakeWriteDb({ articles: [], question_sets: [], news_items: [{ ...NEWS, status: 'draft' }, { ...NEWS }] }); expect((await readFilmText(`news:${NEWS.slug}`)).kind).toBe('found'); state.db = db
    for (const odd of [{ ...NEWS, sections: 'x' }, { ...NEWS, sources: [] }, { ...NEWS, kind: 'poem' }, { ...NEWS, title: '' }, { ...NEWS, status: 'withdrawn' }]) expect(newsText(odd)).toBeNull()
  })
  it('says in words what is wrong', async () => {
    const said = async (choices: Record<string, unknown>) => { const c = parseFilmChoices(choices); const m = c && await prepareFilm(c); return m && !m.ok ? [m.status, m.message] : m }
    expect(await said({ ...DOC, texts: ['AB-ART-00101', 'news:nowhere'] })).toEqual([404, WORDING.filmTextGone('news:nowhere')])
    expect(await said({ ...DOC, texts: ['AB-ART-00045'] })).toEqual([400, WORDING.videoEthioTaxParked])
    expect((await said({ ...DOC, texts: ['AB-ART-00102'] }) as unknown[])[1]).toMatch(/^The chosen texts hold \d+ words; this film needs at least 1300/)
    expect(await said({ film: 'news-analysis', topic: '', texts: SHORT.texts })).toEqual([400, WORDING.filmNeedsAnalysis])
    expect(await said({ ...DOC, texts: [...DOC.texts, TAX_ROW.content_id] })).toEqual([400, WORDING.validAsAtNeeded])
    const dated = await prepared({ ...DOC, texts: [...DOC.texts, TAX_ROW.content_id], validAsAt: '2026-04-06' }); expect(dated.compiled.brief).toMatchObject({ subject: 'taxation', validAsAt: '2026-04-06' })
    for (const table of ['articles', 'news_items']) { db.failing = new Set([table]); expect(await said(DOC)).toEqual([503, WORDING.filmNotRead]) }
  })
})

describe('the maker\'s file', () => {
  it('holds the checked script and the value behind every figure of a chart, and names no source anywhere (FS1, his rule of 1 January 2027)', async () => {
    const made = await prepared(), output = filmOutput(made.compiled), card = runGate(JSON.stringify(output), made.compiled)
    expect(card.findings).toEqual([])
    const { name, text } = filmFile(output, made, 'bm_fable'), file = JSON.parse(text)
    expect(name).toBe('why-a-company-can-make-a-profit-and-run-out-of-cash-documentary.json')
    expect(file).toMatchObject({ format: 'film', film: 'documentary', voice: 'bm_fable', question: output.film.question, series: 'Financial Accounting', madeFrom: 'AB-ART-00101, AB-ART-00102, news:marlow-vale-reports' })
    const line = file.script.scenes.find((s: { layout: string }) => s.layout === 'line_chart'); expect(line.elements.map((e: { value: number }) => e.value)).toEqual([39.2e6, 48.5e6, 61e6])
    expect(file.script.scenes.find((s: { layout: string }) => s.layout === 'timeline').elements[0].value).toBeUndefined()
    for (const held of ['Marlow Vale Bakeries plc, Annual report 2025', 'Register of Company Notices, Notice of', 'example.org', 'sourceLine', 'credits', '"sources"']) expect([held, text.includes(held)]).toEqual([held, false])
    expect(output.film.scenes.every((s: FilmOutput['film']['scenes'][number]) => Array.isArray(s.sources))).toBe(true)      // the checked script keeps them: the gate holds each scene to its texts
    // Our own texts with a tag that says where a visit came from, and the honest line.
    expect(file.pack.youtube.read).toContain(`${ONE.title}: https://accountingbody.com/study/financial-accounting/`); expect(file.pack.youtube.read).toContain('https://accountingbody.com/news/marlow-vale-reports?utm_source=youtube&utm_medium=video&utm_campaign=marlow-vale-reports')
    expect(file.pack.podcast.read).toContain('utm_source=podcast'); expect(file.pack.youtube.honest).toBe('This film is written from Accounting Body study notes written or reviewed by a qualified accountant, and from news items published by Accounting Body.\n\nEducation and analysis, not investment, tax or legal advice.')
  })
  it('a film made from a news item alone says so, and claims no more (VF3)', async () => {
    const made = await prepared(SHORT), { pack } = JSON.parse(filmFile(filmOutput(made.compiled) as FilmOutput, made, 'bm_fable').text)
    expect(pack.youtube.honest).toBe('This film is written from news items published by Accounting Body.\n\nEducation and analysis, not investment, tax or legal advice.')
    const notes = await prepared({ ...DOC, texts: ['AB-ART-00101', 'AB-ART-00102'] }).catch(() => null)
    if (notes) expect(JSON.parse(filmFile(filmOutput(notes.compiled) as FilmOutput, notes, 'bm_fable').text).pack.youtube.honest).toBe('This film is written from texts of Accounting Body written or reviewed by a qualified accountant.')
  })
  it('names only the texts the film used', async () => {
    const made = await prepared(), output = filmOutput(made.compiled) as FilmOutput
    for (const s of output.film.scenes) s.sources = s.sources.filter(id => id === 'm2')
    expect(namedSources(output.film.scenes)).toEqual(['m2']); const file = JSON.parse(filmFile(output, made, 'bf_isabella').text)
    expect(file.pack.youtube.read).toMatch(/^Read the text behind this film, free of charge:\n.*cash conversion cycle[^\n]*$/i)
  })
  it('a news film says that it is no advice', async () => {
    const made = await prepared(SHORT), file = JSON.parse(filmFile(filmOutput(made.compiled), made, 'bf_isabella').text)
    expect(file).toMatchObject({ film: 'news-brief', series: 'News and analysis' }); expect(file.fileStem).toMatch(/-news$/); expect(file.pack.youtube.honest).toMatch(/Education and analysis, not investment, tax or legal advice\.$/)
  })
  it('the preview gives every scene its source and an honest length', async () => {
    const made = await prepared(), p = filmPreview(filmOutput(made.compiled), made.compiled)
    expect([p.minutes, p.scenes.length, p.scenes[1].sourceLine, p.scenes[2].sourceLine]).toEqual([13, 24, ['Marlow Vale Bakeries plc, Annual report 2025'], []])
  })
})

describe('the requests', () => {
  const answer = async () => JSON.stringify(filmOutput((await prepared()).compiled))
  it('gives the prompt with its texts, and the list of news', async () => {
    const { status, json } = await call(handlePrompt, { mode: 'film', ...DOC }); expect(status).toBe(200)
    expect(json).toMatchObject({ texts: [{ id: 'AB-ART-00101', sources: 0 }, { id: 'AB-ART-00102', sources: 0 }, { id: 'news:marlow-vale-reports', sources: 2 }], estimate: expect.stringMatching(/^\$/) })
    const c = compilePrompt((await prepared()).compiled.brief); expect(isCompiled(c) && json.text === c.text && json.promptId === c.promptId).toBe(true)
    const list = await call(handlePrompt, { mode: 'film-news' }); expect(list.json.news).toEqual(expect.arrayContaining([{ id: 'news:marlow-vale-reports', title: NEWS.title, kind: 'brief', publishedOn: '2026-04-16' }])); expect(JSON.stringify(list.json)).not.toContain('a-draft')
  })
  it('checks, makes the file, orders it, and stores nothing', async () => {
    const good = await answer(), check = await call(handleCheck, { mode: 'film', ...DOC, door: 'copy', answer: good })
    expect(check.json).toMatchObject({ ready: true, preview: { question: expect.stringMatching(/\?$/) } })
    const file = await call(handlePrompt, { mode: 'film-maker', ...DOC, voice: 'bm_fable', answer: good }); expect(file.json.name).toMatch(/-documentary\.json$/)
    const order = await call(handlePrompt, { mode: 'film-order', ...DOC, voice: 'bm_fable', answer: good }); expect(order.json).toEqual({ ordered: file.json.name }); expect(state.ordered[0].text).toBe(file.json.text)
    expect([db.inserts, db.updates]).toEqual([[], []])
  })
  it('a script with a problem is shown and never made', async () => {
    const o = filmOutput((await prepared()).compiled); o.film.scenes[1].elements[0].text = '£5.2 million'; const bad = JSON.stringify(o)
    expect((await call(handleCheck, { mode: 'film', ...DOC, door: 'copy', answer: bad })).json).toMatchObject({ ready: false, preview: expect.any(Object) })
    for (const mode of ['film-maker', 'film-order']) expect(await call(handlePrompt, { mode, ...DOC, voice: 'bm_fable', answer: bad })).toEqual({ status: 400, json: { error: WORDING.notReady } })
    // An answer to other choices is no answer to these.
    expect((await call(handlePrompt, { mode: 'film-maker', ...DOC, topic: 'Another film', voice: 'bm_fable', answer: await answer() })).status).toBe(400)
    expect(state.ordered).toEqual([])
  })
  it('the AI is asked with the same prompt, once', async () => {
    expect((await call(handleGenerate, { kind: 'film', ...SHORT })).json).toMatchObject({ raw: 'RAW' }); expect(state.ai).toEqual([{ text: (await prepared(SHORT)).compiled.text, max: MAX_OUTPUT_TOKENS_SCRIPT }])
  })
  it('refuses what is not whole, and everybody who is not signed in', async () => {
    for (const body of [{ mode: 'film', ...DOC, more: 1 }, { mode: 'film', ...DOC, texts: [] }, { mode: 'film-maker', ...DOC, voice: 'x', answer: 'x' }, { mode: 'film-news', all: 1 }]) expect((await call(handlePrompt, body)).status).toBe(400)
    expect((await call(handleCheck, { mode: 'film', ...DOC, door: 'side', answer: 'x' })).status).toBe(400)
    // A good script with one field too many is refused as a whole, at the check and at the maker.
    const good = await answer()
    expect((await call(handleCheck, { mode: 'film', ...DOC, door: 'copy', answer: good, more: 1 })).status).toBe(400)
    for (const mode of ['film-maker', 'film-order']) expect((await call(handlePrompt, { mode, ...DOC, voice: 'bm_fable', answer: good, more: 1 })).status).toBe(400)
    expect(state.ordered).toEqual([])
    db.failing = new Set(['news_items']); expect(await call(handlePrompt, { mode: 'film-news' })).toEqual({ status: 503, json: { error: WORDING.filmNotRead } })
    state.signedIn = false; for (const [h, body] of [[handlePrompt, { mode: 'film', ...DOC }], [handlePrompt, { mode: 'film-news' }], [handleCheck, { mode: 'film', ...DOC, door: 'copy', answer: 'x' }], [handleGenerate, { kind: 'film', ...SHORT }]] as const) expect((await call(h, body)).status).toBe(401)
  })
})
