import { NextRequest, NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { compilePrompt, isCompiled, type CompiledPrompt } from '@/lib/content-engine'
import { documentOutput } from '@/lib/content-engine/fixtures/outputs'
import { documentBrief, documentHtml, parseDocumentChoices } from './document'
import { fakeWriteClient, fakeWriteDb, type FakeWriteDb } from './fixtures/fake-write-db'
import { NOTE_ROW, noteOf } from './fixtures/notes'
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
// S-1d: the Content Studio reads the admin Subjects list (cached server read); here it is today's built-in list.
vi.mock('@/lib/subjects', async () => {
  const { BUILT_IN_SUBJECTS } = await import('@/lib/subjects-rules')
  return { readSubjects: async () => [...BUILT_IN_SUBJECTS] }
})

import { handlePublishNote } from './http'

const CHOICES = { contentType: 'study-note', topic: 'Accruals at the year end', subject: 'financial-accounting', level: 'acca' }

function compiledFor(body: Record<string, unknown>): CompiledPrompt {
  const parsed = parseDocumentChoices(body)
  if (!parsed.ok) throw new Error(parsed.message)
  const source = parsed.choices.sourceNoteId ? noteOf(NOTE_ROW) : null
  const made = documentBrief(parsed.choices, source)
  if (!made.ok) throw new Error(made.message)
  const compiled = compilePrompt(made.brief)
  if (!isCompiled(compiled)) throw new Error('not compiled')
  return compiled
}

function answerFor(body: Record<string, unknown>, change: (o: Record<string, unknown>) => void = () => {}): string {
  const output = documentOutput(compiledFor(body)) as unknown as Record<string, unknown>
  change(output)
  return JSON.stringify(output)
}

async function post(body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const req = new NextRequest('http://localhost/api/test', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
  const res = await handlePublishNote(req)
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

let db: FakeWriteDb
beforeEach(() => {
  state.signedIn = true
  state.tags = []
  state.reports = []
  db = fakeWriteDb({ articles: [{ ...NOTE_ROW, content_id: 'AB-ART-02017', slug: 'invented-latest' }, NOTE_ROW], question_sets: [] })
  state.db = db
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('publishing a note (E3)', () => {
  it('answers 401 signed out, before any read or write', async () => {
    state.signedIn = false
    const r = await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(CHOICES) })
    expect(r.status).toBe(401)
    expect(db.reads).toEqual([])
    expect(db.inserts).toEqual([])
  })

  it('publishes one row made on the server and answers its ID, address and path', async () => {
    const compiled = compiledFor(CHOICES)
    const output = documentOutput(compiled)
    const r = await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: JSON.stringify(output) })
    expect(r.status).toBe(200)
    expect(r.json).toEqual({
      contentId: 'AB-ART-02018',
      slug: 'accrued-costs-at-a-small-tile-maker',
      path: '/study/financial-accounting/accrued-costs-at-a-small-tile-maker',
      canonicalOwner: 'accountingbody',
    })
    expect(db.inserts).toHaveLength(1)
    const row = db.inserts[0].row
    expect(db.inserts[0].table).toBe('articles')
    expect(row).toMatchObject({
      title: output.title,
      slug: 'accrued-costs-at-a-small-tile-maker',
      content: documentHtml(output, compiled),
      excerpt: output.summary,
      category: 'financial-accounting',
      category_title: 'Financial Accounting',
      exam_body: [],
      show_on_sites: ['ab', 'et'],
      status: 'published',
      platform: 'ab',
      canonical_owner: 'accountingbody',
      content_id: 'AB-ART-02018',
      ai_summary: output.summary,
      ai_key_terms: output.keyTerms,
      content_type: 'study-note',
      eticpa_level: null,
      eticpa_module: null,
      content_blocks: output.document,
      blueprint: 'study-note',
      prompt_id: compiled.promptId,
      prompt_version: compiled.promptVersion,
      model: 'outside-ai',
      quality_score: 100,
      valid_as_at: null,
    })
    expect(String(row.content).startsWith('<h2>Topic overview</h2>')).toBe(true)
    expect(state.tags).toEqual(expect.arrayContaining(['articles', 'article:accrued-costs-at-a-small-tile-maker']))
    expect(state.reports).toEqual([])
  })

  it('stores the chosen canonical owner and names it in the answer (D395)', async () => {
    const r = await post({ ...CHOICES, canonicalOwner: 'ethiotax', door: 'copy', answer: answerFor(CHOICES) })
    expect(r.status).toBe(200)
    expect(r.json.canonicalOwner).toBe('ethiotax')
    expect(db.inserts[0].row).toMatchObject({ canonical_owner: 'ethiotax', show_on_sites: ['ab', 'et'] })
  })

  it('refuses to publish without one of the two owners, before any read or write (D395)', async () => {
    const answer = answerFor(CHOICES)
    for (const owner of [undefined, '', 'EthioTax', 'ethiotax.com', 'et', null, 1]) {
      const body: Record<string, unknown> = { ...CHOICES, door: 'copy', answer }
      if (owner !== undefined) body.canonicalOwner = owner
      expect(await post(body)).toEqual({ status: 400, json: { error: WORDING.ownerNeeded } })
    }
    expect(db.reads).toEqual([])
    expect(db.inserts).toEqual([])
  })

  it('records the site\'s model for "Generate here"', async () => {
    const r = await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'generate', answer: answerFor(CHOICES) })
    expect(r.status).toBe(200)
    expect(db.inserts[0].row.model).toBe('claude-sonnet-5-6')
  })

  it('refuses an answer that does not pass the check, and writes nothing', async () => {
    for (const answer of ['{not json', answerFor(CHOICES, o => { o.promptId = '0000000000000000' }), answerFor(CHOICES, o => { o.document = { sections: [] } })]) {
      const r = await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer })
      expect([r.status, r.json]).toEqual([400, { error: WORDING.notReady }])
    }
    expect(db.inserts).toEqual([])
  })

  it('refuses a title whose address is taken, and writes nothing', async () => {
    db.tables.articles.push({ content_id: 'AB-ART-00007', slug: 'accrued-costs-at-a-small-tile-maker', status: 'draft' })
    const r = await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(CHOICES) })
    expect([r.status, r.json]).toEqual([409, { error: WORDING.titleTaken }])
    expect(db.inserts).toEqual([])
  })

  it('refuses when the insert meets an address clash, and reports nothing', async () => {
    db.insertError = { message: 'duplicate key value violates unique constraint "articles_slug_key"', code: '23505' }
    const r = await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(CHOICES) })
    expect([r.status, r.json]).toEqual([409, { error: WORDING.titleTaken }])
    expect(state.reports).toEqual([])
  })

  it('answers "nothing was saved" when a read or the insert fails', async () => {
    db.failing.add('articles')
    expect(await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(CHOICES) })).toEqual({ status: 500, json: { error: WORDING.somethingWrong } })
    db.failing.clear()
    db.insertError = { message: 'invented failure', code: 'XX000' }
    expect(await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(CHOICES) })).toEqual({ status: 500, json: { error: WORDING.somethingWrong } })
    expect(db.inserts).toEqual([])
    // CS9: without a code nobody answered, and the note may stand.
    db.insertError = { message: 'TypeError: fetch failed', code: '' }
    expect(await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(CHOICES) })).toEqual({ status: 504, json: { error: WORDING.publishUnsure } })
  })

  it('reads the request strictly', async () => {
    const answer = answerFor(CHOICES)
    const bodies: unknown[] = [
      '{not json', '[1]', {}, { ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy' }, { ...CHOICES, canonicalOwner: 'accountingbody', door: 'paste', answer },
      { ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer, extra: 1 }, { ...CHOICES, contentType: 'practice-question-set', canonicalOwner: 'accountingbody', door: 'copy', answer },
      { ...CHOICES, subject: 'general', canonicalOwner: 'accountingbody', door: 'copy', answer }, { ...CHOICES, level: 'cpa', canonicalOwner: 'accountingbody', door: 'copy', answer },
      { ...CHOICES, eticpaModule: 'level-2/financial-accounting', canonicalOwner: 'accountingbody', door: 'copy', answer },
      { ...CHOICES, level: 'eticpa-atq', eticpaModule: 'level-3/anything', canonicalOwner: 'accountingbody', door: 'copy', answer },
      { ...CHOICES, topic: 7, canonicalOwner: 'accountingbody', door: 'copy', answer },
    ]
    for (const body of bodies) expect(await post(body)).toEqual({ status: 400, json: { error: WORDING.somethingWrong } })
    expect(await post({ ...CHOICES, topic: ' ab ', canonicalOwner: 'accountingbody', door: 'copy', answer })).toEqual({ status: 400, json: { error: WORDING.topicNeeded } })
    expect(await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: ' ' })).toEqual({ status: 400, json: { error: WORDING.pasteFirst } })
    expect(await post({ ...CHOICES, subject: 'taxation', canonicalOwner: 'accountingbody', door: 'copy', answer })).toEqual({ status: 400, json: { error: WORDING.validAsAtNeeded } })
    expect(await post({ ...CHOICES, sourceNoteId: 'AB-ART-99999', canonicalOwner: 'accountingbody', door: 'copy', answer })).toEqual({ status: 404, json: { error: WORDING.notFound } })
    expect(db.inserts).toEqual([])
  })

  it('writes an ETICPA note with its level and module, and a tax note with its date', async () => {
    const eticpa = { ...CHOICES, level: 'eticpa-atq', eticpaModule: 'level-2/financial-accounting' }
    expect((await post({ ...eticpa, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(eticpa) })).status).toBe(200)
    expect(db.inserts[0].row).toMatchObject({ eticpa_level: 'level-2', eticpa_module: 'financial-accounting' })
    const tax = { ...CHOICES, subject: 'taxation', validAsAt: '2026-04-06' }
    expect((await post({ ...tax, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(tax, o => { o.title = 'Invented tax timing' }) })).status).toBe(200)
    expect(db.inserts[1].row).toMatchObject({ valid_as_at: '2026-04-06', category: 'taxation', content_id: 'AB-ART-02019' })
  })

  it('writes from a source note when one is given', async () => {
    const based = { ...CHOICES, sourceNoteId: ' ab-art-00042 ' }
    const r = await post({ ...based, canonicalOwner: 'accountingbody', door: 'copy', answer: answerFor(based) })
    expect(r.status).toBe(200)
    expect(db.reads.some(read => read.startsWith('articles:content_id, title, slug'))).toBe(true)
  })

  it('refuses markup in the answer, and escapes every other hostile text in the page', async () => {
    const withMarkup = answerFor(CHOICES, o => {
      const doc = o.document as { sections: { blocks: { type: string; text?: string }[] }[] }
      doc.sections[0].blocks.unshift({ type: 'paragraph', text: 'Look <script>alert(1)</script> here' })
    })
    expect(await post({ ...CHOICES, canonicalOwner: 'accountingbody', door: 'copy', answer: withMarkup })).toEqual({ status: 400, json: { error: WORDING.notReady } })
    expect(db.inserts).toEqual([])
    const hostile = '"onerror="alert(1)\' onmouseover=\'x javascript:alert(1) &amp; & "quoted"'
    const r = await post({
      ...CHOICES,
      canonicalOwner: 'accountingbody', door: 'copy',
      answer: answerFor(CHOICES, o => {
        const doc = o.document as { sections: { blocks: { type: string; text?: string }[] }[] }
        doc.sections[0].blocks.unshift({ type: 'paragraph', text: hostile })
      }),
    })
    expect(r.status).toBe(200)
    const content = String(db.inserts[0].row.content)
    expect(content).toContain('<p class="ce-paragraph">&quot;onerror=&quot;alert(1)&#39; onmouseover=&#39;x javascript:alert(1) &amp;amp; &amp; &quot;quoted&quot;</p>')
    expect(content).not.toMatch(/\son[a-z]+=["']/i)
    expect(content).not.toContain('href')
  })
})
