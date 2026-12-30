// The "Explain a question" tab's server half (E4b-2, D401): finding a set,
// the explainer prompt, its check and "Generate here". Reads only; the one
// write stays the publish route (publish-explainer.test.ts).
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type CompiledPrompt } from '@/lib/content-engine'
import { explainerOutput } from '@/lib/content-engine/fixtures/outputs'
import { setLookupOf } from './explain-set'
import { wordPattern } from './find-content'
import { briefQuestionOf, explainerBrief } from './explainer'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { NOTE_ROW, TAX_ROW, noteOf } from './fixtures/notes'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({
  signedIn: true,
  db: null as unknown,
  ai: [] as { text: string; maxTokens: number }[],
  aiAnswer: null as null | { ok: true; text: string } | { ok: false },
}))

vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => fakeWriteClient(state.db as FakeWriteDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('./ai', () => ({
  askAi: async (text: string, maxTokens: number) => {
    state.ai.push({ text, maxTokens })
    return state.aiAnswer ?? { ok: false }
  },
}))

import { handleCheck, handleGenerate, handlePrompt } from './http'

// Invented ids, sets and questions (no real row is used).
const Q1 = '0b3c7c1e-4d2a-4f7e-9a51-2c6d8e1f0a11'
const Q2 = '5e9f2a7c-1b3d-4c8e-8f60-7a2b9c0d1e22'
const Q3 = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e44'
const SET_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const SET = { id: SET_ID, content_id: 'AB-QZ-00183', slug: 'invented-accruals-practice-questions', title: 'Invented Accruals Practice Questions', status: 'published', article_slug: NOTE_ROW.slug }
const TAX_SET = { id: 'set-of-tax', content_id: 'AB-QZ-00184', slug: 'invented-tax-practice-questions', title: 'Invented Accruals Tax Practice Questions', status: 'published', article_slug: TAX_ROW.slug }
const QUESTION = {
  id: Q1,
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
const BASE = { questionId: Q1, level: 'aat' }

function compiledFor(question = QUESTION): CompiledPrompt {
  const q = briefQuestionOf(question)
  if (!q) throw new Error('not a question')
  const made = explainerBrief(noteOf(NOTE_ROW), q, question.difficulty, { level: 'aat' })
  if (!made.ok) throw new Error(made.message)
  const c = compilePrompt(made.brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}

function answerFor(title = 'How to record an accrual for an unbilled expense', compiled = compiledFor()): string {
  const output = explainerOutput(compiled) as unknown as Record<string, unknown>
  output.title = title
  return JSON.stringify(output)
}

async function call(handler: (r: NextRequest) => Promise<NextResponse>, body: unknown) {
  const req = new NextRequest('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) })
  const res = await handler(req)
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

let db: FakeWriteDb
beforeEach(() => {
  state.signedIn = true
  state.ai = []
  state.aiAnswer = null
  db = fakeWriteDb({
    articles: [NOTE_ROW, TAX_ROW],
    question_sets: [SET, TAX_SET, { ...SET, id: 'draft', content_id: 'AB-QZ-00190', slug: 'invented-draft-practice-questions', status: 'draft' }],
    questions: [
      { ...QUESTION, id: Q2, question_order: 4, question_text: 'An invented second question about accruals?' },
      QUESTION,
      { ...QUESTION, id: Q3, question_order: 5, type: 'written', question_text: 'Explain accruals in your own words.' },
    ],
    question_explainers: [{ question_id: Q2, set_id: SET_ID, slug: 'why-accruals-match-costs-to-periods' }],
  })
  state.db = db
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('reading what the owner typed (E4b-2)', () => {
  it('reads an ID (padded to five digits), an address, a slug or title words', () => {
    expect(setLookupOf('ab-qz-183')).toEqual({ kind: 'id', contentId: 'AB-QZ-00183' })
    expect(setLookupOf(' AB-QZ-00183 ')).toEqual({ kind: 'id', contentId: 'AB-QZ-00183' })
    expect(setLookupOf('https://accountingbody.com/practice-questions/invented-accruals-practice-questions')).toEqual({ kind: 'slug', slug: 'invented-accruals-practice-questions' })
    expect(setLookupOf('/practice-questions/invented-accruals-practice-questions/?x=1')).toEqual({ kind: 'slug', slug: 'invented-accruals-practice-questions' })
    expect(setLookupOf('invented-accruals-practice-questions')).toEqual({ kind: 'slug', slug: 'invented-accruals-practice-questions' })
    expect(setLookupOf('Accruals  tax')).toEqual({ kind: 'words', words: 'Accruals tax' })
    expect(setLookupOf('ab')).toBeNull()
    expect(setLookupOf('')).toBeNull()
    expect(setLookupOf(42)).toBeNull()
    expect(setLookupOf('x'.repeat(121))).toBeNull()
  })

  it('matches % and _ in title words as themselves', () => {
    expect(wordPattern('50%')).toBe('%50\\%%')
    expect(wordPattern('off_now')).toBe('%off\\_now%')
  })
})

describe('finding a practice set to explain (E4b-2)', () => {
  it('answers 401 signed out, before any read', async () => {
    state.signedIn = false
    const r = await call(handlePrompt, { mode: 'find-set', set: 'AB-QZ-00183' })
    expect(r.status).toBe(401)
    expect(db.reads).toEqual([])
  })

  it('answers the set, its home and level, and its questions in page order with their marks', async () => {
    const r = await call(handlePrompt, { mode: 'find-set', set: 'AB-QZ-183' })
    expect(r.status).toBe(200)
    const set = r.json.set as Record<string, unknown>
    expect(set).toMatchObject({
      contentId: 'AB-QZ-00183',
      title: SET.title,
      slug: SET.slug,
      home: 'accountingbody.com',
      needsValidAsAt: false,
      problem: null,
    })
    expect(typeof set.defaultLevel).toBe('string')
    const questions = set.questions as Record<string, unknown>[]
    expect(questions.map(q => [q.id, q.number, q.suitable, q.explainedPath])).toEqual([
      [Q1, 1, true, null],
      [Q2, 2, true, '/practice-questions/invented-accruals-practice-questions/explained/why-accruals-match-costs-to-periods'],
      [Q3, 3, false, null],
    ])
    expect(questions[0]).toMatchObject({ text: QUESTION.question_text, options: [QUESTION.option_a, QUESTION.option_b, QUESTION.option_c, QUESTION.option_d], correctIndex: 0 })
    expect(db.inserts).toEqual([])
  })

  it('finds by address, and lists several title matches to choose from', async () => {
    const byAddress = await call(handlePrompt, { mode: 'find-set', set: '/practice-questions/invented-accruals-practice-questions' })
    expect((byAddress.json.set as Record<string, unknown>).contentId).toBe('AB-QZ-00183')
    const several = await call(handlePrompt, { mode: 'find-set', set: 'accruals' })
    expect(several.json).toEqual({ matches: [
      { contentId: 'AB-QZ-00183', title: SET.title },
      { contentId: 'AB-QZ-00184', title: TAX_SET.title },
    ], more: false })
    // PA5: more than ten are not all listed, and the list says that there are more.
    const held = db.tables.question_sets
    db.tables.question_sets = [...held, ...Array.from({ length: 10 }, (_, i) => ({ ...held.find(r => r.content_id === 'AB-QZ-00184')!, id: `more-${i}`, slug: `more-${i}`, content_id: `AB-QZ-009${10 + i}`, title: `More accruals ${i}` }))]
    const many = await call(handlePrompt, { mode: 'find-set', set: 'accruals' })
    expect([(many.json.matches as unknown[]).length, many.json.more]).toEqual([10, true])
    db.tables.question_sets = held
    const one = await call(handlePrompt, { mode: 'find-set', set: 'accruals tax' })
    expect((one.json.set as Record<string, unknown>).contentId).toBe('AB-QZ-00184')
    expect((one.json.set as Record<string, unknown>).needsValidAsAt).toBe(true)
    // P-2 (D434): every word, in any order
    const reversed = await call(handlePrompt, { mode: 'find-set', set: 'tax accruals' })
    expect((reversed.json.set as Record<string, unknown>).contentId).toBe('AB-QZ-00184')
    // P-2b (D436): * separates words; an address name that finds nothing is searched as title words
    const starred = await call(handlePrompt, { mode: 'find-set', set: 'tax*accruals' })
    expect((starred.json.set as Record<string, unknown>).contentId).toBe('AB-QZ-00184')
    const dashed = await call(handlePrompt, { mode: 'find-set', set: 'invented-accruals-tax' })
    expect((dashed.json.set as Record<string, unknown>).contentId).toBe('AB-QZ-00184')
    expect((await call(handlePrompt, { mode: 'find-set', set: '***' })).status).toBe(404)
  })

  it('never finds a set that is not published, nor nonsense', async () => {
    for (const typed of ['AB-QZ-00190', 'invented-draft-practice-questions', 'no such words here', 'ab']) {
      const r = await call(handlePrompt, { mode: 'find-set', set: typed })
      expect([typed, r.status, r.json]).toEqual([typed, 404, { error: WORDING.setNotFound }])
    }
  })

  it('a set without a published study note lists its questions with the reason nothing can be explained', async () => {
    db.tables.question_sets = [{ ...SET, article_slug: 'no-such-note' }]
    const r = await call(handlePrompt, { mode: 'find-set', set: 'AB-QZ-00183' })
    expect((r.json.set as Record<string, unknown>).problem).toBe(WORDING.explainerNoNote)
  })

  it('a failed read is a plain 500, never a "not found"', async () => {
    db.failing.add('questions')
    const r = await call(handlePrompt, { mode: 'find-set', set: 'AB-QZ-00183' })
    expect([r.status, r.json]).toEqual([500, { error: WORDING.somethingWrong }])
  })

  it('refuses unknown fields', async () => {
    const r = await call(handlePrompt, { mode: 'find-set', set: 'AB-QZ-00183', extra: 1 })
    expect(r.status).toBe(400)
  })
})

describe('the explainer prompt, check and Generate here (E4b-2)', () => {
  it('answers the prompt compiled from the database question, with its estimate', async () => {
    const r = await call(handlePrompt, { mode: 'explainer', ...BASE })
    expect(r.status).toBe(200)
    const c = compiledFor()
    expect(r.json).toMatchObject({ text: c.text, promptId: c.promptId, promptVersion: c.promptVersion })
    expect(String(r.json.estimate)).toMatch(/^\$\d+\.\d{2}$/)
  })

  it('refuses a written-answer question and an unknown question', async () => {
    expect((await call(handlePrompt, { mode: 'explainer', ...BASE, questionId: Q3 })).json).toEqual({ error: WORDING.explainerNotSuitable })
    expect((await call(handlePrompt, { mode: 'explainer', ...BASE, questionId: '1b3c7c1e-4d2a-4f7e-9a51-2c6d8e1f0a11' })).json).toEqual({ error: WORDING.questionNotFound })
    expect((await call(handlePrompt, { mode: 'explainer', ...BASE, level: 'nope' })).status).toBe(400)
  })

  it('checks a good output: ready, with the title, summary and blocks as data', async () => {
    const answer = answerFor()
    const r = await call(handleCheck, { mode: 'explainer', ...BASE, door: 'copy', answer })
    expect(r.status).toBe(200)
    expect(r.json.ready).toBe(true)
    expect(r.json.publishProblem).toBeNull()
    const preview = r.json.preview as Record<string, unknown>
    const output = JSON.parse(answer) as { title: string; summary: string; explainer: { blocks: unknown[] } }
    expect(preview).toEqual({ title: output.title, summary: output.summary, blocks: output.explainer.blocks })
    expect(JSON.stringify(r.json)).not.toContain('<p')
    expect(db.inserts).toEqual([])
  })

  it('says why a ready output cannot be published: already explained, or the title is taken in the set', async () => {
    const taken = await call(handleCheck, { mode: 'explainer', ...BASE, door: 'copy', answer: answerFor('Why accruals match costs to periods') })
    expect([taken.json.ready, taken.json.publishProblem]).toEqual([false, WORDING.explainerTitleTaken])
    const done = await call(handleCheck, { mode: 'explainer', ...BASE, questionId: Q2, door: 'copy', answer: answerFor('A title', compiledFor({ ...QUESTION, id: Q2, question_order: 4, question_text: 'An invented second question about accruals?' })) })
    expect([done.json.ready, done.json.publishProblem]).toEqual([false, WORDING.explainerExists])
  })

  it('an output made for another question is not ready', async () => {
    const other = compiledFor({ ...QUESTION, question_text: 'An invented different question about accruals at a pottery?' })
    const r = await call(handleCheck, { mode: 'explainer', ...BASE, door: 'copy', answer: answerFor(undefined, other) })
    expect(r.json.ready).toBe(false)
  })

  it('Generate here sends the compiled prompt once with the explainer limit, and answers the raw output', async () => {
    state.aiAnswer = { ok: true, text: 'RAW' }
    const r = await call(handleGenerate, { kind: 'explainer', ...BASE })
    expect([r.status, r.json]).toEqual([200, { raw: 'RAW' }])
    expect(state.ai).toEqual([{ text: compiledFor().text, maxTokens: 8000 }])
    state.aiAnswer = { ok: false }
    const failed = await call(handleGenerate, { kind: 'explainer', ...BASE })
    expect([failed.status, failed.json]).toEqual([502, { error: WORDING.aiFailed }])
  })

  it('refuses unknown fields and a missing door', async () => {
    expect((await call(handleCheck, { mode: 'explainer', ...BASE, answer: 'x' })).status).toBe(400)
    expect((await call(handleGenerate, { kind: 'explainer', ...BASE, answer: 'x' })).status).toBe(400)
  })
})
