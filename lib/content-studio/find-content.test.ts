// P-2 (D434): the one search every Content Studio box uses — what the owner
// typed, read as an ID, an address or title words; the published items found;
// and the server's "search" mode. Reads only; invented rows only.
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FIND_MATCHES_MAX, contentLookupOf, findContent, wordPattern, wordsOf } from './find-content'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({ signedIn: true, db: null as unknown }))

vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {} }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({ getServerSupabase: () => fakeWriteClient(state.db as FakeWriteDb) }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('./ai', () => ({ askAi: async () => ({ ok: false }) }))

import { handlePrompt } from './http'

// Invented notes and sets.
const note = (n: number, title: string, extra: Record<string, unknown> = {}) => ({
  content_id: `AB-ART-${String(n).padStart(5, '0')}`, title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  category: 'financial-accounting', category_title: 'Financial Accounting', status: 'published', ...extra,
})
const set = (n: number, title: string, extra: Record<string, unknown> = {}) => ({
  content_id: `AB-QZ-${String(n).padStart(5, '0')}`, title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), status: 'published', ...extra,
})
const NOTES = [
  note(42, 'Invented Deferred Tax Explained'),
  note(43, 'Invented Tax, Deferred: Worked Journals', { category: 'taxation', category_title: 'Taxation' }),
  note(44, 'Invented Accruals and Prepayments'),
  note(45, 'Invented Deferred Tax Draft', { status: 'draft' }),
  note(46, 'Invented 50% Rule_Notes', { category_title: null }),
]
const SETS = [
  set(183, 'Invented Deferred Tax Practice Questions'),
  set(184, 'Invented Draft Deferred Tax Set', { status: 'draft' }),
]

let db: FakeWriteDb
beforeEach(() => {
  state.signedIn = true
  db = fakeWriteDb({ articles: NOTES.map(r => ({ ...r })), question_sets: SETS.map(r => ({ ...r })) })
  state.db = db
})

async function search(body: Record<string, unknown>) {
  const req = new NextRequest('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) })
  const res = await handlePrompt(req)
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}
const ids = (json: Record<string, unknown>) => (json.matches as { contentId: string }[]).map(m => m.contentId)

describe('reading what the owner typed (P-2)', () => {
  it('reads IDs (padded), addresses, bare address names and title words', () => {
    expect(contentLookupOf(' ab-art-42 ', 'notes')).toEqual({ kind: 'id', table: 'articles', contentId: 'AB-ART-00042' })
    expect(contentLookupOf('AB-QZ-183', 'notes-and-sets')).toEqual({ kind: 'id', table: 'question_sets', contentId: 'AB-QZ-00183' })
    expect(contentLookupOf('AB-QZ-183', 'notes')).toBeNull()
    expect(contentLookupOf('https://accountingbody.com/study/financial-accounting/invented-deferred-tax-explained?x=1', 'notes'))
      .toEqual({ kind: 'slug', tables: ['articles'], slug: 'invented-deferred-tax-explained' })
    expect(contentLookupOf('/articles/invented-deferred-tax-explained/', 'notes')).toEqual({ kind: 'slug', tables: ['articles'], slug: 'invented-deferred-tax-explained' })
    expect(contentLookupOf('/practice-questions/invented-deferred-tax-practice-questions', 'notes-and-sets'))
      .toEqual({ kind: 'slug', tables: ['question_sets'], slug: 'invented-deferred-tax-practice-questions' })
    expect(contentLookupOf('/practice-questions/invented-deferred-tax-practice-questions', 'notes')).toBeNull()
    expect(contentLookupOf('invented-deferred-tax-explained', 'notes-and-sets'))
      .toEqual({ kind: 'slug', tables: ['articles', 'question_sets'], slug: 'invented-deferred-tax-explained' })
    expect(contentLookupOf('  Deferred   TAX deferred ', 'notes')).toEqual({ kind: 'words', words: ['deferred', 'tax'] })
    // P-2b (D436): * is a word separator, never sent to the database (a wildcard there)
    expect(contentLookupOf('deferred*tax *', 'notes')).toEqual({ kind: 'words', words: ['deferred', 'tax'] })
    expect(contentLookupOf('***', 'notes')).toBeNull()
  })

  it('refuses nothing, too little, too much, control characters and non-text', () => {
    for (const bad of ['', '   ', 'ab', 'x'.repeat(121), 'x'.repeat(301), `tax${String.fromCharCode(10)}rules`, `tax${String.fromCharCode(127)}`, 42, null]) {
      expect(contentLookupOf(bad, 'notes-and-sets')).toBeNull()
    }
  })

  it('keeps each word once, at most eight, and matches %, _ and \\ as themselves', () => {
    expect(wordsOf('a b c d e f g h i j a')).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(wordPattern('50%')).toBe('%50\\%%')
    expect(wordPattern('rule_notes')).toBe('%rule\\_notes%')
    expect(wordPattern('a\\b')).toBe('%a\\\\b%')
  })
})

describe('finding published notes and sets (P-2)', () => {
  it('every word must appear, in any order, without case; drafts never', async () => {
    const found = await findContent({ kind: 'words', words: ['tax', 'deferred'] }, 'notes')
    expect(found).toEqual({ kind: 'matches', more: false, matches: [
      { contentId: 'AB-ART-00042', title: 'Invented Deferred Tax Explained', kind: 'note', subjectTitle: 'Financial Accounting' },
      { contentId: 'AB-ART-00043', title: 'Invented Tax, Deferred: Worked Journals', kind: 'note', subjectTitle: 'Taxation' },
    ] })
  })

  it('lists notes first, then sets, when sets are asked for', async () => {
    const found = await findContent({ kind: 'words', words: ['deferred', 'tax'] }, 'notes-and-sets')
    expect(found.kind === 'matches' && found.matches.map(m => [m.contentId, m.kind])).toEqual([
      ['AB-ART-00042', 'note'], ['AB-ART-00043', 'note'], ['AB-QZ-00183', 'set'],
    ])
  })

  it('treats % and _ as plain characters, and falls back to the subject slug', async () => {
    const found = await findContent({ kind: 'words', words: ['50%', 'rule_notes'] }, 'notes')
    expect(found).toEqual({ kind: 'matches', more: false, matches: [
      { contentId: 'AB-ART-00046', title: 'Invented 50% Rule_Notes', kind: 'note', subjectTitle: 'financial-accounting' },
    ] })
    expect(await findContent({ kind: 'words', words: ['50x'] }, 'notes')).toEqual({ kind: 'matches', more: false, matches: [] })
  })

  it('shows at most ten and says when there are more', async () => {
    db.tables.articles = Array.from({ length: 12 }, (_, i) => note(100 + i, `Invented Ledger Note ${String(i).padStart(2, '0')}`))
    const found = await findContent({ kind: 'words', words: ['ledger'] }, 'notes')
    expect(found.kind === 'matches' && [found.matches.length, found.more]).toEqual([FIND_MATCHES_MAX, true])
  })

  it('searches an address name that finds nothing as title words (P-2b)', async () => {
    const found = await findContent({ kind: 'slug', tables: ['articles'], slug: 'deferred-tax' }, 'notes')
    expect(found.kind === 'matches' && found.matches.map(m => m.contentId)).toEqual(['AB-ART-00042', 'AB-ART-00043'])
    expect(await findContent({ kind: 'slug', tables: ['articles'], slug: 'no-such-thing-here' }, 'notes')).toEqual({ kind: 'matches', more: false, matches: [] })
  })

  it('answers an error when a read fails', async () => {
    db.failing.add('articles')
    expect(await findContent({ kind: 'words', words: ['tax'] }, 'notes')).toEqual({ kind: 'error' })
  })
})

describe('the search mode of the prompt request (P-2)', () => {
  it('answers 401 signed out, before any read', async () => {
    state.signedIn = false
    expect((await search({ mode: 'search', what: 'tax', kinds: 'notes' })).status).toBe(401)
    expect(db.reads).toEqual([])
  })

  it('finds by title words, ID, address and bare address name', async () => {
    expect(ids((await search({ mode: 'search', what: 'deferred tax', kinds: 'notes' })).json)).toEqual(['AB-ART-00042', 'AB-ART-00043'])
    expect(ids((await search({ mode: 'search', what: 'deferred*tax', kinds: 'notes' })).json)).toEqual(['AB-ART-00042', 'AB-ART-00043'])
    expect(ids((await search({ mode: 'search', what: 'invented-deferred-tax', kinds: 'notes-and-sets' })).json)).toEqual(['AB-ART-00042', 'AB-ART-00043', 'AB-QZ-00183'])
    expect(ids((await search({ mode: 'search', what: 'ab-art-44', kinds: 'notes' })).json)).toEqual(['AB-ART-00044'])
    expect(ids((await search({ mode: 'search', what: 'https://ethiotax.com/study/financial-accounting/invented-accruals-and-prepayments', kinds: 'notes' })).json)).toEqual(['AB-ART-00044'])
    expect(ids((await search({ mode: 'search', what: 'AB-QZ-00183', kinds: 'notes-and-sets' })).json)).toEqual(['AB-QZ-00183'])
    expect(ids((await search({ mode: 'search', what: 'invented-deferred-tax-practice-questions', kinds: 'notes-and-sets' })).json)).toEqual(['AB-QZ-00183'])
    expect((await search({ mode: 'search', what: 'deferred tax', kinds: 'notes' })).json.more).toBe(false)
  })

  it('answers an empty list for nothing published, a draft, a set ID on a notes box, or unreadable text', async () => {
    for (const what of ['no such words here', 'AB-ART-00045', 'AB-QZ-00183', 'ab', 'x'.repeat(301)]) {
      expect([what, (await search({ mode: 'search', what, kinds: 'notes' })).json]).toEqual([what, { matches: [], more: false }])
    }
    expect((await search({ mode: 'search', what: 'AB-QZ-00184', kinds: 'notes-and-sets' })).json).toEqual({ matches: [], more: false })
  })

  it('refuses a bad request: unknown kinds, text that is not a string, extra or missing fields', async () => {
    for (const body of [
      { mode: 'search', what: 'tax', kinds: 'sets' },
      { mode: 'search', what: 42, kinds: 'notes' },
      { mode: 'search', what: 'tax', kinds: 'notes', extra: 1 },
      { mode: 'search', what: 'tax' },
    ]) {
      expect((await search(body)).status).toBe(400)
    }
    expect(db.reads).toEqual([])
  })

  it('answers 500 when a read fails, and never writes', async () => {
    db.failing.add('question_sets')
    expect(await search({ mode: 'search', what: 'deferred tax', kinds: 'notes-and-sets' })).toEqual({ status: 500, json: { error: WORDING.somethingWrong } })
    expect(db.inserts).toEqual([])
    expect(db.updates).toEqual([])
  })
})
