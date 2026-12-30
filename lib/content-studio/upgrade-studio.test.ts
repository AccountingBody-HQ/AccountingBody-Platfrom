// Upgrading an existing study note (D410): the prompt is written from the note
// itself; the check stores nothing; Publish saves the old values in
// article_revisions FIRST, then updates the same row, keeping its address,
// ID, title, subject, owner, sites and publish date.
import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ceilingOf, compilePrompt, isCompiled, type CompiledPrompt } from '@/lib/content-engine'
import { documentOutput, longDocumentOutput } from '@/lib/content-engine/fixtures/outputs'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { NOTE_ROW, TAX_ROW, noteOf } from './fixtures/notes'
import { UPGRADE_COLUMNS, upgradeBrief } from './upgrade'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({ signedIn: true, db: null as unknown, tags: [] as string[], ai: [] as number[], onRevision: null as null | (() => void) }))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: (t: string) => state.tags.push(t) }))
vi.mock('@/lib/admin-auth', () => ({
  isAuthenticated: async () => state.signedIn,
  signedOutResponse: () => NextResponse.json({ error: 'Signed out' }, { status: 401 }),
}))
vi.mock('@/lib/supabase-server', () => ({
  getServerSupabase: () => {
    const client = fakeWriteClient(state.db as FakeWriteDb)
    return {
      from(table: string) {
        const query = client.from(table)
        if (table !== 'article_revisions' || !state.onRevision) return query
        const hook = state.onRevision
        return { ...query, insert: (row: Record<string, unknown>) => { hook(); return query.insert(row) } }
      },
    }
  },
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('./ai', () => ({ askAi: async (_t: string, max: number) => { state.ai.push(max); return { ok: true, text: 'RAW' } } }))

import { handleCheck, handleGenerate, handlePrompt, handlePublishUpgrade } from './http'

const OLD = {
  ...NOTE_ROW,
  canonical_owner: 'accountingbody',
  show_on_sites: ['ab', 'et'],
  published_at: '2024-01-01T00:00:00.000Z',
  updated_at: '2025-06-01T00:00:00.000Z',
  excerpt: 'Old summary.',
  seo_description: 'Old summary.',
  read_time: 3,
  content_blocks: null,
  content_type: null,
}
const BASE = { noteId: NOTE_ROW.content_id, level: 'aat' }
const NOTE = noteOf(NOTE_ROW)
/** The note version the prompt reply gives: a fingerprint of the title and text the prompt is written from. */
const VERSION = createHash('sha256').update(`${NOTE.title}\n${NOTE.html}`).digest('hex').slice(0, 16)
const STEP = { ...BASE, version: VERSION }

function compiledFor(note = noteOf(NOTE_ROW)): CompiledPrompt {
  const made = upgradeBrief(note, { level: 'aat' })
  if (!made.ok) throw new Error(made.message)
  const c = compilePrompt(made.brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}

const answer = () => JSON.stringify(documentOutput(compiledFor()))

async function call(handler: (r: NextRequest) => Promise<NextResponse>, body: unknown) {
  const res = await handler(new NextRequest('http://localhost/api/test', { method: 'POST', body: JSON.stringify(body) }))
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

let db: FakeWriteDb
beforeEach(() => {
  state.signedIn = true
  state.tags = []
  state.ai = []
  state.onRevision = null
  db = fakeWriteDb({ articles: [{ ...OLD }, { ...TAX_ROW }], question_sets: [], article_revisions: [] })
  state.db = db
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('upgrading an existing study note (D410)', () => {
  it('the prompt is a study note written from the note itself, on its own topic and subject', async () => {
    const r = await call(handlePrompt, { mode: 'upgrade', ...BASE })
    expect(r.status).toBe(200)
    const c = compiledFor()
    expect(r.json).toMatchObject({ text: c.text, promptId: c.promptId, version: VERSION })
    expect(c.blueprintId).toBe('study-note')
    expect(c.text).toContain(noteOf(NOTE_ROW).title)
    expect(db.inserts).toEqual([])
    expect(db.updates).toEqual([])
  })

  it('checks without storing, and keeps the note\'s own title in the preview', async () => {
    const r = await call(handleCheck, { mode: 'upgrade', ...STEP, door: 'copy', answer: answer() })
    expect(r.status).toBe(200)
    expect(r.json.ready).toBe(true)
    expect((r.json.preview as Record<string, unknown>).title).toBe(NOTE_ROW.title)
    expect(db.inserts).toEqual([])
    expect(db.updates).toEqual([])
  })

  it('Generate here asks once with the note limit', async () => {
    const r = await call(handleGenerate, { kind: 'upgrade', ...STEP })
    expect([r.status, r.json, state.ai]).toEqual([200, { raw: 'RAW' }, [24000]])
  })

  it('D417: the prompt gives the shortening cost; a "Generate here" upgrade that is only too long can be shortened once', async () => {
    const prompt = await call(handlePrompt, { mode: 'upgrade', ...BASE })
    expect(String(prompt.json.shortenEstimate)).toMatch(/^\$\d+\.\d\d$/)
    const tooLong = JSON.stringify(longDocumentOutput(compiledFor(), ceilingOf({ max: 1600 })))
    expect((await call(handleCheck, { mode: 'upgrade', ...STEP, door: 'generate', answer: tooLong })).json).toMatchObject({ ready: false, canShorten: true })
    expect((await call(handleCheck, { mode: 'upgrade', ...STEP, door: 'copy', answer: tooLong })).json).toMatchObject({ canShorten: false })
    expect(state.ai).toEqual([])
    expect(await call(handleGenerate, { kind: 'upgrade-shorten', ...STEP, previous: tooLong })).toEqual({ status: 200, json: { raw: 'RAW' } })
    expect(state.ai).toEqual([24000])
    expect(await call(handleGenerate, { kind: 'upgrade-shorten', ...STEP, previous: answer() })).toEqual({ status: 400, json: { error: WORDING.nothingToShorten } })
    expect(await call(handleGenerate, { kind: 'upgrade-shorten', ...BASE, version: '0000000000000000', previous: tooLong })).toEqual({ status: 409, json: { error: WORDING.upgradeChanged } })
    expect(state.ai).toEqual([24000])
    expect(db.inserts).toEqual([])
    expect(db.updates).toEqual([])
  })

  it('publish saves the old values first, then updates the same row; address, ID, title, owner and dates kept', async () => {
    const r = await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: answer() })
    expect(r.status).toBe(200)
    expect(r.json.contentId).toBe(NOTE_ROW.content_id)
    expect(String(r.json.path)).toContain(NOTE_ROW.slug)
    expect(db.inserts).toHaveLength(1)
    const rev = db.inserts[0]
    expect(rev.table).toBe('article_revisions')
    expect(rev.row).toMatchObject({ content_id: NOTE_ROW.content_id, article_slug: NOTE_ROW.slug, reason: 'upgrade' })
    const previous = rev.row.previous as Record<string, unknown>
    expect(Object.keys(previous).sort()).toEqual([...UPGRADE_COLUMNS].sort())
    expect(previous).toMatchObject({ content: NOTE_ROW.content, excerpt: 'Old summary.', updated_at: OLD.updated_at })
    expect(db.updates).toHaveLength(1)
    expect(db.updates[0].matched).toBe(1)
    const values = db.updates[0].values
    for (const kept of ['title', 'slug', 'content_id', 'category', 'canonical_owner', 'show_on_sites', 'published_at', 'status']) expect(values).not.toHaveProperty(kept)
    expect(Object.keys(values).sort()).toEqual([...UPGRADE_COLUMNS].sort())
    const row = db.tables.articles[0]
    expect(row).toMatchObject({ title: NOTE_ROW.title, slug: NOTE_ROW.slug, content_id: NOTE_ROW.content_id, published_at: OLD.published_at, content_type: 'study-note' })
    expect(row.content).not.toBe(NOTE_ROW.content)
    expect(state.tags).toContain(`article:${NOTE_ROW.slug}`)
  })

  it('a note changed between the read and the update is refused, with the row untouched', async () => {
    state.onRevision = () => { db.tables.articles[0].updated_at = '2026-12-04T10:00:00.000Z' }
    const r = await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: answer() })
    state.onRevision = null
    expect([r.status, r.json]).toEqual([409, { error: WORDING.upgradeChanged }])
    expect(db.updates).toHaveLength(1)
    expect(db.updates[0].matched).toBe(0)
    expect(db.tables.articles[0].content).toBe(NOTE_ROW.content)
    expect(state.tags).toEqual([])
  })

  it('an upgrade that the database did not answer may stand, and that is said (CS9)', async () => {
    db.updateError = { message: 'TypeError: fetch failed', code: '' }
    const r = await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: answer() }); expect([r.status, r.json]).toEqual([504, { error: WORDING.publishUnsure }])
    db.updateError = { message: 'refused', code: 'XX000' }
    const no = await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: answer() }); expect([no.status, no.json]).toEqual([500, { error: WORDING.somethingWrong }]); db.updateError = undefined
  })

  it('after the prompt, a note whose title or text changed is refused at every step, and nothing is stored', async () => {
    db.tables.articles[0].content = `${NOTE_ROW.content}<p>Edited meanwhile.</p>`
    const refused = [409, { error: WORDING.upgradeChanged }]
    const check = await call(handleCheck, { mode: 'upgrade', ...STEP, door: 'copy', answer: answer() })
    expect([check.status, check.json]).toEqual(refused)
    const generate = await call(handleGenerate, { kind: 'upgrade', ...STEP })
    expect([generate.status, generate.json]).toEqual(refused)
    const publish = await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: answer() })
    expect([publish.status, publish.json]).toEqual(refused)
    expect([db.inserts, db.updates, state.ai, state.tags]).toEqual([[], [], [], []])
  })

  it('needs the version after the prompt, in its exact form', async () => {
    for (const version of [undefined, '', 'ABCDEF0123456789', VERSION.slice(1), 16]) {
      const r = await call(handlePublishUpgrade, { ...BASE, ...(version === undefined ? {} : { version }), door: 'copy', answer: answer() })
      expect(r.status).toBe(400)
    }
    expect((await call(handlePrompt, { mode: 'upgrade', ...STEP })).status).toBe(400)
    expect([db.inserts, db.updates]).toEqual([[], []])
  })

  it('refuses an unpublished or unknown note, a bad level, unknown fields, and anyone signed out', async () => {
    expect((await call(handlePrompt, { mode: 'upgrade', ...BASE, noteId: 'AB-ART-99999' })).json).toEqual({ error: WORDING.notFound })
    expect((await call(handlePrompt, { mode: 'upgrade', ...BASE, level: 'nope' })).status).toBe(400)
    expect((await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: answer(), extra: 1 })).status).toBe(400)
    state.signedIn = false
    expect((await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: answer() })).status).toBe(401)
    expect(db.inserts).toEqual([])
    expect(db.updates).toEqual([])
  })

  it('an output that does not pass the check is never published', async () => {
    const r = await call(handlePublishUpgrade, { ...STEP, door: 'copy', answer: '{"not":"a note"}' })
    expect([r.status, r.json]).toEqual([400, { error: WORDING.notReady }])
    expect(db.inserts).toEqual([])
    expect(db.updates).toEqual([])
  })
})
