import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, renderBlocks, type CompiledPrompt } from '@/lib/content-engine'
import { explainerOutput } from '@/lib/content-engine/fixtures/outputs'
import { briefQuestionOf, explainerBrief } from './explainer'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { NOTE_ROW, TAX_ROW, noteOf } from './fixtures/notes'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({
  signedIn: true,
  db: null as unknown,
  tags: [] as string[],
  reports: [] as unknown[][],
}))

vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...a: unknown[]) => unknown) => fn,
  revalidateTag: (tag: string) => state.tags.push(tag),
}))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => fakeWriteClient(state.db as FakeWriteDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...args: unknown[]) => state.reports.push(args) }))

import { handlePublishExplainer } from './http'

// Invented ids, set and question (no real row is used).
const Q_ID = '0b3c7c1e-4d2a-4f7e-9a51-2c6d8e1f0a11'
const Q2_ID = '5e9f2a7c-1b3d-4c8e-8f60-7a2b9c0d1e22'
const SET_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const SET = { id: SET_ID, slug: 'invented-accruals-practice-questions', status: 'published', article_slug: NOTE_ROW.slug }
const QUESTION = {
  id: Q_ID,
  set_id: SET_ID,
  question_order: 3,
  type: 'multiple-choice',
  question_text: 'Hollin Brook Pottery used electricity costing £2,317 in its final month, but the invoice arrives after the year end. What entry records this at the year end?',
  option_a: 'Debit electricity expense £2,317 and credit accruals £2,317',
  option_b: 'Debit accruals £2,317 and credit electricity expense £2,317',
  option_c: 'Debit prepayments £2,317 and credit electricity expense £2,317',
  option_d: 'No entry until the invoice arrives',
  correct_index: 0,
  explanation: 'The cost belongs to the year in which the electricity was used.',
  difficulty: 'beginner',
}
const BODY = { questionId: Q_ID, level: 'aat', door: 'copy' }

function compiledFor(question = QUESTION, note = noteOf(NOTE_ROW), level: 'aat' | 'acca' = 'aat', validAsAt?: string): CompiledPrompt {
  const q = briefQuestionOf(question)
  if (!q) throw new Error('not a question')
  const made = explainerBrief(note, q, question.difficulty, { level, ...(validAsAt ? { validAsAt } : {}) })
  if (!made.ok) throw new Error(made.message)
  const c = compilePrompt(made.brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}

function answerFor(change: (o: Record<string, unknown>) => void = () => {}, compiled = compiledFor()): string {
  const output = explainerOutput(compiled) as unknown as Record<string, unknown>
  output.title = 'How to record an accrual for an unbilled expense'
  change(output)
  return JSON.stringify(output)
}

async function post(body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const req = new NextRequest('http://localhost/api/test', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
  const res = await handlePublishExplainer(req)
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

let db: FakeWriteDb
beforeEach(() => {
  state.signedIn = true
  state.tags = []
  state.reports = []
  db = fakeWriteDb({
    articles: [NOTE_ROW, TAX_ROW],
    question_sets: [SET, { ...SET, id: 'set-of-tax', slug: 'invented-tax-practice-questions', article_slug: TAX_ROW.slug }],
    questions: [QUESTION, { ...QUESTION, id: Q2_ID, question_order: 4 }],
    question_explainers: [],
  })
  state.db = db
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('publishing a question explainer (E4b-1, D401)', () => {
  it('answers 401 signed out, before any read or write', async () => {
    state.signedIn = false
    const r = await post({ ...BODY, answer: answerFor() })
    expect(r.status).toBe(401)
    expect(db.reads).toEqual([])
    expect(db.inserts).toEqual([])
  })

  it('publishes one row made on the server and answers its address and home', async () => {
    const compiled = compiledFor()
    const output = explainerOutput(compiled)
    output.title = 'How to record an accrual for an unbilled expense'
    const r = await post({ ...BODY, answer: JSON.stringify(output) })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({
      slug: 'how-to-record-an-accrual-for-an-unbilled-expense',
      path: '/practice-questions/invented-accruals-practice-questions/explained/how-to-record-an-accrual-for-an-unbilled-expense',
      home: 'accountingbody.com',
    })
    expect(db.inserts).toHaveLength(1)
    expect(db.inserts[0].table).toBe('question_explainers')
    const row = db.inserts[0].row
    expect(Object.keys(row).sort()).toEqual([
      'blueprint', 'content', 'content_blocks', 'model', 'prompt_id', 'prompt_version', 'published_at', 'quality_score',
      'question_id', 'set_id', 'slug', 'status', 'summary', 'title',
    ])
    expect(row).toMatchObject({
      question_id: Q_ID,
      set_id: SET_ID,
      slug: 'how-to-record-an-accrual-for-an-unbilled-expense',
      title: 'How to record an accrual for an unbilled expense',
      summary: output.summary,
      content: renderBlocks(output.explainer.blocks),
      content_blocks: output.explainer,
      blueprint: 'question-explainer',
      prompt_id: compiled.promptId,
      prompt_version: compiled.promptVersion,
      model: 'outside-ai',
      status: 'published',
    })
    expect(typeof row.quality_score).toBe('number')
    expect(Number.isNaN(Date.parse(String(row.published_at)))).toBe(false)
    expect(state.tags.sort()).toEqual(['question-explainers', `question-explainers-set:${SET_ID}`])
  })

  it('rebuilds the question from the database: a prompt made from another question is refused', async () => {
    const other = compiledFor({ ...QUESTION, question_text: 'An invented different question about accruals at a pottery?' })
    const r = await post({ ...BODY, answer: answerFor(() => {}, other) })
    expect(r.status).toBe(400)
    expect(r.json).toEqual({ error: WORDING.notReady })
    expect(db.inserts).toEqual([])
  })

  it('refuses a level the prompt was not made with', async () => {
    const r = await post({ ...BODY, level: 'acca', answer: answerFor() })
    expect(r.status).toBe(400)
    expect(db.inserts).toEqual([])
  })

  it('refuses a title over 90 characters (the gate) and an answer that is not ready', async () => {
    let r = await post({ ...BODY, answer: answerFor(o => { o.title = 'A'.repeat(91) }) })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.notReady }])
    r = await post({ ...BODY, answer: '{"not": "an explainer"}' })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.notReady }])
    expect(db.inserts).toEqual([])
  })

  it('needs the date for a taxation note, and uses it', async () => {
    db.tables.question_sets = [{ ...SET, article_slug: TAX_ROW.slug }]
    let r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.validAsAtNeeded }])
    const compiled = compiledFor(QUESTION, noteOf(TAX_ROW), 'aat', '2026-04-06')
    r = await post({ ...BODY, validAsAt: '2026-04-06', answer: answerFor(o => { o.validAsAt = '2026-04-06' }, compiled) })
    expect(r.status).toBe(200)
    expect(db.inserts).toHaveLength(1)
  })

  it('answers 404 for an unknown, malformed or unpublished question', async () => {
    for (const questionId of ['3f1e0000-0000-4000-8000-000000000000', 'not-an-id', 42]) {
      const r = await post({ ...BODY, questionId, answer: answerFor() })
      expect([r.status, r.json]).toEqual([404, { error: WORDING.questionNotFound }])
    }
    db.tables.question_sets = [{ ...SET, status: 'draft' }]
    const r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([404, { error: WORDING.questionNotFound }])
    expect(db.inserts).toEqual([])
  })

  it('refuses a question that is not four options with an answer, and a set without a published note', async () => {
    db.tables.questions = [{ ...QUESTION, type: 'writing' }]
    let r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.explainerNotSuitable }])
    db.tables.questions = [{ ...QUESTION, option_d: ' ' }]
    r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.explainerNotSuitable }])
    db.tables.questions = [{ ...QUESTION, correct_index: null } as unknown as typeof QUESTION]
    r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.explainerNotSuitable }])
    db.tables.questions = [QUESTION]
    db.tables.question_sets = [{ ...SET, article_slug: 'no-such-note' }]
    r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.explainerNoNote }])
    db.tables.question_sets = [{ ...SET, article_slug: null } as unknown as typeof SET]
    r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.explainerNoNote }])
    expect(db.inserts).toEqual([])
  })

  it('refuses a second explainer for the same question, and a title already used in the set', async () => {
    db.tables.question_explainers = [{ question_id: Q_ID, set_id: SET_ID, slug: 'something-else' }]
    let r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([409, { error: WORDING.explainerExists }])
    db.tables.question_explainers = [{ question_id: Q2_ID, set_id: SET_ID, slug: 'how-to-record-an-accrual-for-an-unbilled-expense' }]
    r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([409, { error: WORDING.explainerTitleTaken }])
    expect(db.inserts).toEqual([])
  })

  it('turns a unique clash at insert into the same two refusals', async () => {
    db.insertError = { message: 'duplicate key value violates unique constraint "question_explainers_one_per_question"', code: '23505' }
    let r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([409, { error: WORDING.explainerExists }])
    db.insertError = { message: 'duplicate key value violates unique constraint "question_explainers_one_address_per_set"', code: '23505' }
    r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([409, { error: WORDING.explainerTitleTaken }])
  })

  it('answers 500 with the plain text, and reports, when a read or the insert fails', async () => {
    for (const table of ['questions', 'question_sets', 'articles', 'question_explainers']) {
      db.failing = new Set([table])
      const r = await post({ ...BODY, answer: answerFor() })
      expect([table, r.status, r.json]).toEqual([table, 500, { error: WORDING.somethingWrong }])
    }
    db.failing = new Set()
    db.insertError = { message: 'invented', code: 'XX000' }
    const r = await post({ ...BODY, answer: answerFor() })
    expect([r.status, r.json]).toEqual([500, { error: WORDING.somethingWrong }])
    expect(state.reports.at(-1)?.[0]).toBe('admin content studio request failed')
    expect(db.inserts).toEqual([])
    db.insertError = { message: 'TypeError: fetch failed', code: '' }
    const silent = await post({ ...BODY, answer: answerFor() })
    expect([silent.status, silent.json]).toEqual([504, { error: WORDING.publishUnsure }]); expect(state.reports.at(-1)?.[0]).toBe('admin content studio write not answered')
  })

  it('reads only the listed fields: any other field, a bad door or level, or an empty answer is refused', async () => {
    let r = await post({ ...BODY, answer: answerFor(), canonicalOwner: 'ethiotax' })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.somethingWrong }])
    r = await post({ ...BODY, door: 'other', answer: answerFor() })
    expect(r.status).toBe(400)
    r = await post({ ...BODY, level: 'nope', answer: answerFor() })
    expect(r.status).toBe(400)
    r = await post({ ...BODY, answer: '  ' })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.pasteFirst }])
    r = await post({ questionId: Q_ID, level: 'aat', door: 'copy' })
    expect(r.status).toBe(400)
    expect(db.inserts).toEqual([])
  })

  it('records the Studio model for the generate door', async () => {
    const r = await post({ ...BODY, door: 'generate', answer: answerFor() })
    expect(r.status).toBe(200)
    expect(db.inserts[0].row.model).not.toBe('outside-ai')
  })
})
