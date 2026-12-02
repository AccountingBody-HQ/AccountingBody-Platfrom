import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type CompiledPrompt } from '@/lib/content-engine'
import { documentOutput } from '@/lib/content-engine/fixtures/outputs'
import { documentBrief, parseDocumentChoices } from './document'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({
  signedIn: true,
  db: null as unknown,
  reports: [] as unknown[][],
  ai: [] as { text: string; max: number }[],
  aiAnswer: { ok: true, text: 'raw answer' } as { ok: boolean; text?: string },
}))

vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => fakeWriteClient(state.db as FakeWriteDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...args: unknown[]) => state.reports.push(args) }))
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
    expect(db.reads).toEqual([])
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
    expect(state.ai).toEqual([{ text: compiled.text, max: 12000 }])
  })

  it('says the AI did not answer, and saves nothing', async () => {
    state.aiAnswer = { ok: false }
    expect(await call(handleGenerate, { kind: 'document', ...CHOICES })).toEqual({ status: 502, json: { error: WORDING.aiFailed } })
    expect(db.inserts).toEqual([])
  })

  it('never asks the AI for a wrong request or signed out', async () => {
    await call(handleGenerate, { kind: 'document', ...CHOICES, answer: 'x' })
    await call(handleGenerate, { kind: 'document', ...CHOICES, topic: 'a' })
    state.signedIn = false
    expect((await call(handleGenerate, { kind: 'document', ...CHOICES })).status).toBe(401)
    expect(state.ai).toEqual([])
  })
})
