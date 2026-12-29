import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ceilingOf, compilePrompt, isCompiled, shortenPromptText, type CompiledPrompt } from '@/lib/content-engine'
import { documentOutput, longDocumentOutput } from '@/lib/content-engine/fixtures/outputs'
import { documentBrief, parseDocumentChoices } from './document'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { WORDING } from './wording'
import { estimateUsd, formatUsd } from './cost'

const state = vi.hoisted(() => ({
  signedIn: true,
  db: null as unknown,
  reports: [] as unknown[][],
  ai: [] as { text: string; max: number }[],
  aiAnswer: { ok: true, text: 'raw answer' } as { ok: boolean; text?: string; stopReason?: string; noKey?: true },
}))

vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => fakeWriteClient(state.db as FakeWriteDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...args: unknown[]) => state.reports.push(args) }))
// S-1d: the Content Studio reads the admin Subjects list (cached server read); here it is today's built-in list.
vi.mock('@/lib/subjects', async () => {
  const { BUILT_IN_SUBJECTS } = await import('@/lib/subjects-rules')
  return { readSubjects: async () => [...BUILT_IN_SUBJECTS] }
})
vi.mock('./ai', () => ({
  askAi: async (text: string, max: number) => {
    state.ai.push({ text, max })
    return state.aiAnswer
  },
}))

import { handleCheck, handleGenerate, handlePrompt } from './http'

const CHOICES = { contentType: 'study-note', topic: 'Accruals at the year end', subject: 'financial-accounting', level: 'acca' }

function compiledFor(body: Record<string, unknown>): CompiledPrompt {
  const parsed = parseDocumentChoices(body)
  if (!parsed.ok) throw new Error(parsed.message)
  const made = documentBrief(parsed.choices, null)
  if (!made.ok) throw new Error(made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Error('not compiled')
  return compiled
}

async function call(handler: (req: NextRequest) => Promise<NextResponse>, body: unknown) {
  const res = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

let db: FakeWriteDb
beforeEach(() => {
  state.signedIn = true
  state.reports = []
  state.ai = []
  state.aiAnswer = { ok: true, text: 'raw answer' }
  db = fakeWriteDb({ articles: [], question_sets: [] })
  state.db = db
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the prompt of a note', () => {
  it('is the compiled prompt, with its id and the "up to" cost', async () => {
    const compiled = compiledFor(CHOICES)
    const r = await call(handlePrompt, { mode: 'document', ...CHOICES })
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ text: compiled.text, promptId: compiled.promptId, promptVersion: compiled.promptVersion })
    expect(String(r.json.estimate)).toMatch(/^\$\d+\.\d\d$/)
    // TP-1 (D607): the only read is the topic list for the writer (none in this fake database, so none is asked for).
    expect(db.reads).toEqual(['study_topics:slug, subject_slug, name, sort_order, shown'])
  })

  it('reads the choices strictly', async () => {
    expect(await call(handlePrompt, { mode: 'document', ...CHOICES, door: 'copy' })).toEqual({ status: 400, json: { error: WORDING.somethingWrong } })
    expect(await call(handlePrompt, { mode: 'document', ...CHOICES, topic: 'ab' })).toEqual({ status: 400, json: { error: WORDING.topicNeeded } })
    expect(await call(handlePrompt, { mode: 'document', ...CHOICES, contentType: 'tax-guide', subject: 'taxation' })).toEqual({ status: 400, json: { error: WORDING.validAsAtNeeded } })
  })

  it('answers 401 signed out', async () => {
    state.signedIn = false
    expect((await call(handlePrompt, { mode: 'document', ...CHOICES })).status).toBe(401)
  })
})

describe('checking a note', () => {
  it('gives the scorecard, the blocks in the page order and "ready" for a good answer', async () => {
    const compiled = compiledFor(CHOICES)
    const output = documentOutput(compiled)
    const r = await call(handleCheck, { mode: 'document', ...CHOICES, door: 'copy', answer: JSON.stringify(output) })
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ ready: true, publishProblem: null, card: { ok: true, score: 100, problems: [] } })
    const preview = r.json.preview as { title: string; sections: { title: string; blocks: unknown[] }[] }
    expect(preview.title).toBe(output.title)
    expect(preview.sections[0].title).toBe('Topic overview')
    expect(preview.sections.map(s => s.blocks)).toEqual(output.document.sections.map(s => s.blocks))
    expect(db.inserts).toEqual([])
  })

  it('reads an answer copied as formatted text (D388) and finds it ready', async () => {
    const pretty = JSON.stringify(documentOutput(compiledFor(CHOICES)), null, 2)
    const copied = pretty.split('\n').map(line => line.replace(/_/g, '\\_').replace(/^ /, '&#x20;')).join('\\\n')
    const r = await call(handleCheck, { mode: 'document', ...CHOICES, door: 'copy', answer: copied })
    expect(r.json).toMatchObject({ ready: true, card: { ok: true, problems: [] } })
  })

  it('says before Publish when the title\'s address is already used', async () => {
    db.tables.articles.push({ content_id: 'AB-ART-00001', slug: 'accrued-costs-at-a-small-tile-maker' })
    const r = await call(handleCheck, { mode: 'document', ...CHOICES, door: 'copy', answer: JSON.stringify(documentOutput(compiledFor(CHOICES))) })
    expect(r.json).toMatchObject({ ready: false, publishProblem: WORDING.titleTaken, card: { ok: true } })
  })

  it('is not ready, with no preview, for a wrong answer', async () => {
    const r = await call(handleCheck, { mode: 'document', ...CHOICES, door: 'copy', answer: '{"engine": "x"}' })
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ ready: false, preview: null, card: { ok: false } })
    expect((r.json.card as { problems: unknown[] }).problems.length).toBeGreaterThan(0)
  })

  it('reads the request strictly', async () => {
    const answer = JSON.stringify(documentOutput(compiledFor(CHOICES)))
    for (const body of [{ mode: 'document', ...CHOICES, door: 'paste', answer }, { mode: 'document', ...CHOICES, answer }, { mode: 'document', ...CHOICES, door: 'copy', answer, parts: [] }, { mode: 'document', ...CHOICES, door: 'copy', answer, noteId: 'AB-ART-1' }]) {
      expect(await call(handleCheck, body)).toEqual({ status: 400, json: { error: WORDING.somethingWrong } })
    }
    expect(await call(handleCheck, { mode: 'document', ...CHOICES, door: 'copy', answer: ' ' })).toEqual({ status: 400, json: { error: WORDING.pasteFirst } })
  })
})

describe('"Generate here" for a note', () => {
  it('asks the AI once with the compiled prompt and the note allowance, and answers the raw text', async () => {
    const compiled = compiledFor(CHOICES)
    const r = await call(handleGenerate, { kind: 'document', ...CHOICES })
    expect(r).toEqual({ status: 200, json: { raw: 'raw answer' } })
    expect(state.ai).toEqual([{ text: compiled.text, max: 24000 }])
  })

  it('says the AI did not answer, and saves nothing', async () => {
    state.aiAnswer = { ok: false }
    expect(await call(handleGenerate, { kind: 'document', ...CHOICES })).toEqual({ status: 502, json: { error: WORDING.aiFailed } })
    expect(db.inserts).toEqual([])
  })

  it('a cut-off answer is never handed on as if it were whole: the screen is told, and gets none of it', async () => {
    state.aiAnswer = { ok: true, text: '{"title": "Half a no', stopReason: 'max_tokens' }
    expect(await call(handleGenerate, { kind: 'document', ...CHOICES })).toEqual({ status: 502, json: { error: WORDING.aiCutOff } })
    expect(WORDING.aiCutOff).toContain('ran out of room before the end of its answer')
    state.aiAnswer = { ok: true, text: '', stopReason: 'max_tokens' }
    expect(await call(handleGenerate, { kind: 'document', ...CHOICES })).toEqual({ status: 502, json: { error: WORDING.aiCutOff } })
    state.aiAnswer = { ok: false, noKey: true }
    expect(await call(handleGenerate, { kind: 'document', ...CHOICES })).toEqual({ status: 502, json: { error: WORDING.aiNoKey } })
    state.aiAnswer = { ok: true, text: 'whole', stopReason: 'end_turn' }
    expect(await call(handleGenerate, { kind: 'document', ...CHOICES })).toEqual({ status: 200, json: { raw: 'whole' } })
  })

  it('every kind of "Generate here" answers through that ONE rule', () => {
    const source = readFileSync(join(process.cwd(), 'lib/content-studio/http.ts'), 'utf8')
    const count = (part: string) => source.split(part).length - 1
    expect([count('await askAi('), count('return given(await askAi('), count('raw: answer.text')]).toEqual([8, 8, 1])
  })

  it('never asks the AI for a wrong request or signed out', async () => {
    await call(handleGenerate, { kind: 'document', ...CHOICES, answer: 'x' })
    await call(handleGenerate, { kind: 'document', ...CHOICES, topic: 'a' })
    state.signedIn = false
    expect((await call(handleGenerate, { kind: 'document', ...CHOICES })).status).toBe(401)
    expect(state.ai).toEqual([])
  })
})

describe('the one shortening step for a note (D417)', () => {
  const tooLong = () => JSON.stringify(longDocumentOutput(compiledFor(CHOICES), ceilingOf({ max: 1600 })))

  it('the prompt also gives the most the shortening step can cost', async () => {
    const r = await call(handlePrompt, { mode: 'document', ...CHOICES })
    expect(String(r.json.shortenEstimate)).toMatch(/^\$\d+\.\d\d$/)
    expect(Number(String(r.json.shortenEstimate).slice(1))).toBeGreaterThan(Number(String(r.json.estimate).slice(1)))
    // The instructions and a full-length answer in (three characters a token), a full answer out.
    expect(r.json.shortenEstimate).toBe(formatUsd(estimateUsd([compiledFor(CHOICES).text.length + 24000 * 3], 24000)))
  })

  it('a "Generate here" answer that is only too long can be shortened; a pasted one or a good one cannot', async () => {
    expect((await call(handleCheck, { mode: 'document', ...CHOICES, door: 'generate', answer: tooLong() })).json).toMatchObject({ ready: false, canShorten: true })
    expect((await call(handleCheck, { mode: 'document', ...CHOICES, door: 'copy', answer: tooLong() })).json).toMatchObject({ ready: false, canShorten: false })
    const good = JSON.stringify(documentOutput(compiledFor(CHOICES)))
    expect((await call(handleCheck, { mode: 'document', ...CHOICES, door: 'generate', answer: good })).json).toMatchObject({ ready: true, canShorten: false })
    expect((await call(handleCheck, { mode: 'document', ...CHOICES, door: 'generate', answer: '{"engine": "x"}' })).json).toMatchObject({ canShorten: false })
  })

  it('asks the AI once with the shortening prompt and answers the raw text', async () => {
    const compiled = compiledFor(CHOICES)
    const previous = tooLong()
    state.aiAnswer = { ok: true, text: 'shorter answer' }
    const r = await call(handleGenerate, { kind: 'document-shorten', ...CHOICES, previous })
    expect(r).toEqual({ status: 200, json: { raw: 'shorter answer' } })
    expect(state.ai).toHaveLength(1)
    expect(state.ai[0].max).toBe(24000)
    const words = Number(/Your answer below has (\d+) words/.exec(state.ai[0].text)?.[1])
    expect(words).toBeGreaterThan(2000)
    expect(state.ai[0].text).toBe(shortenPromptText(compiled, previous, words))
    expect(db.inserts).toEqual([])
  })

  it('refuses, without asking the AI, an answer that is not only too long', async () => {
    for (const previous of [JSON.stringify(documentOutput(compiledFor(CHOICES))), '{"engine": "x"}', 'not json']) {
      expect(await call(handleGenerate, { kind: 'document-shorten', ...CHOICES, previous })).toEqual({ status: 400, json: { error: WORDING.nothingToShorten } })
    }
    expect(state.ai).toEqual([])
  })

  it('says the AI did not answer; reads the request strictly; answers 401 signed out', async () => {
    state.aiAnswer = { ok: false }
    expect(await call(handleGenerate, { kind: 'document-shorten', ...CHOICES, previous: tooLong() })).toEqual({ status: 502, json: { error: WORDING.aiFailed } })
    state.ai = []
    expect(await call(handleGenerate, { kind: 'document-shorten', ...CHOICES, previous: tooLong(), answer: 'x' })).toEqual({ status: 400, json: { error: WORDING.somethingWrong } })
    expect(await call(handleGenerate, { kind: 'document-shorten', ...CHOICES })).toEqual({ status: 400, json: { error: WORDING.somethingWrong } })
    expect(await call(handleGenerate, { kind: 'document-shorten', ...CHOICES, previous: ' ' })).toEqual({ status: 400, json: { error: WORDING.pasteFirst } })
    state.signedIn = false
    expect((await call(handleGenerate, { kind: 'document-shorten', ...CHOICES, previous: tooLong() })).status).toBe(401)
    expect(state.ai).toEqual([])
  })
})
