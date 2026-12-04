import { describe, expect, it } from 'vitest'
import { normaliseArticle } from '@/lib/article-normaliser'
import { CONTENT_TYPES, SUBJECT_KEYS, blueprintFor, compilePrompt, isCompiled, sectionsFor } from '@/lib/content-engine'
import { documentOutput } from '@/lib/content-engine/fixtures/outputs'
import { DOCUMENT_TYPES, NOTE_SUBJECTS, documentBrief, documentHtml, documentPreview, noteOwnerOf, noteRowOf, parseDocumentChoices } from './document'
import { WORDING } from './wording'

const BASE = { contentType: 'study-note', topic: 'Accruals at the year end', subject: 'financial-accounting', level: 'acca' }
const REGISTRY = { prompt_id: '0123456789abcdef', prompt_version: 'v', model: 'outside-ai', quality_score: 97 }

describe('what can be made', () => {
  it('is the eleven document types (D384), in the engine\'s order', () => {
    expect(DOCUMENT_TYPES).toEqual([
      'article', 'study-note', 'exam-technique-guide', 'subject-overview', 'accounting-guide', 'management-accounting-guide',
      'tax-guide', 'audit-assurance-guide', 'financial-management-guide', 'ethics-professional-standards-guide',
      'business-law-regulation-guide',
    ])
    expect(DOCUMENT_TYPES.every(t => CONTENT_TYPES.includes(t))).toBe(true)
  })

  it('is written for study categories only, with the site\'s own names where the site has them', () => {
    expect(NOTE_SUBJECTS.map(s => s.key)).toEqual([
      'financial-accounting', 'management-accounting', 'financial-management', 'audit-assurance', 'taxation',
      'business-management', 'economics', 'financial-market', 'ethics-professional-standards', 'business-law-regulation',
    ])
    for (const s of NOTE_SUBJECTS.slice(0, 8)) {
      expect(SUBJECT_KEYS).toContain(s.key)
      const made = normaliseArticle(JSON.stringify({ title: 'T', content: '<p>x</p>', category: s.title })).article
      expect([made.category, made.category_title]).toEqual([s.key, s.title])
    }
    expect(NOTE_SUBJECTS.map(s => s.key)).not.toContain('general')
  })

  it('offers every guide its own subject', () => {
    for (const type of DOCUMENT_TYPES) {
      const preset = blueprintFor(type).preset
      if (preset) expect(NOTE_SUBJECTS.map(s => s.key)).toContain(preset.subject)
    }
  })
})

describe('the owner\'s choices', () => {
  it('reads a full set of choices, trimming the topic and the optional fields', () => {
    const r = parseDocumentChoices({ ...BASE, topic: '  Accruals   at the  year end ', level: 'eticpa-atq', eticpaModule: ' level-1/cost-accounting ', sourceNoteId: ' ab-art-42 ', validAsAt: '2026-04-06' })
    expect(r).toEqual({ ok: true, choices: { ...BASE, level: 'eticpa-atq', eticpa: { level: 'level-1', module: 'cost-accounting' }, sourceNoteId: 'AB-ART-42', validAsAt: '2026-04-06' } })
    expect(parseDocumentChoices({ ...BASE, eticpaModule: '', sourceNoteId: ' ', validAsAt: '' })).toEqual({ ok: true, choices: BASE })
  })

  it('asks for a topic of 3 to 120 characters', () => {
    for (const topic of ['', '  ', 'ab', 'x'.repeat(121)]) expect(parseDocumentChoices({ ...BASE, topic })).toEqual({ ok: false, message: WORDING.topicNeeded })
    expect(parseDocumentChoices({ ...BASE, topic: 'x'.repeat(120) }).ok).toBe(true)
  })

  it('refuses anything else as something wrong', () => {
    const wrong = { ok: false, message: WORDING.somethingWrong }
    for (const body of [null, [], 'x', { ...BASE, contentType: 'question-explainer' }, { ...BASE, subject: 'general' }, { ...BASE, level: 'x' },
      { ...BASE, topic: 1 }, { ...BASE, eticpaModule: 'level-1/cost-accounting' }, { ...BASE, level: 'eticpa-cpa', eticpaModule: 'level-1/cost-accounting' },
      { ...BASE, level: 'eticpa-atq', eticpaModule: 'level-1/cost-accounting/x' }, { ...BASE, level: 'eticpa-atq', eticpaModule: 'level-1/no-such-module' }, { ...BASE, level: 'eticpa-atq', eticpaModule: 'level-2/business-skills' },
      { ...BASE, sourceNoteId: 5 }, { ...BASE, validAsAt: 20260406 }, { ...BASE, contentType: 'tax-guide' }, { ...BASE, contentType: 'accounting-guide', subject: 'economics' }]) {
      expect(parseDocumentChoices(body)).toEqual(wrong)
    }
    expect(parseDocumentChoices({ ...BASE, sourceNoteId: 'note 7' })).toEqual({ ok: false, message: WORDING.notFound })
  })
})

describe('the brief', () => {
  const choicesOf = (body: Record<string, unknown>) => {
    const r = parseDocumentChoices(body)
    if (!r.ok) throw new Error(r.message)
    return r.choices
  }

  it('is the same every time for the same choices, so the prompt is too', () => {
    const a = documentBrief(choicesOf(BASE), null)
    const b = documentBrief(choicesOf(JSON.parse(JSON.stringify(BASE))), null)
    if (!a.ok || !b.ok) throw new Error('no brief')
    expect(a.brief).toEqual({ contentType: 'study-note', topic: 'Accruals at the year end', level: 'acca', subject: 'financial-accounting', jurisdiction: 'uk-ifrs' })
    const ca = compilePrompt(a.brief)
    const cb = compilePrompt(b.brief)
    if (!isCompiled(ca) || !isCompiled(cb)) throw new Error('not compiled')
    expect(ca.promptId).toBe(cb.promptId)
  })

  it('follows Ethiopian rules for ETICPA levels, and needs a date for tax', () => {
    const e = documentBrief(choicesOf({ ...BASE, level: 'eticpa-atq', eticpaModule: 'level-2/management-accounting' }), null)
    expect(e.ok && e.brief).toMatchObject({ jurisdiction: 'ethiopia', eticpa: { level: 'level-2', module: 'management-accounting' } })
    expect(documentBrief(choicesOf({ ...BASE, level: 'eticpa-cpa' }), null)).toMatchObject({ ok: true, brief: { jurisdiction: 'ethiopia' } })
    expect(documentBrief(choicesOf({ ...BASE, subject: 'taxation' }), null)).toEqual({ ok: false, message: WORDING.validAsAtNeeded })
    expect(documentBrief(choicesOf({ ...BASE, contentType: 'tax-guide', subject: 'taxation', validAsAt: '2026-02-30' }), null)).toEqual({ ok: false, message: WORDING.validAsAtNeeded })
    expect(documentBrief(choicesOf({ ...BASE, contentType: 'tax-guide', subject: 'taxation', validAsAt: '2026-04-06' }), null)).toMatchObject({ ok: true, brief: { validAsAt: '2026-04-06' } })
    for (const type of ['ethics-professional-standards-guide', 'business-law-regulation-guide', 'accounting-guide']) {
      const subject = blueprintFor(type as never).preset?.subject
      expect(documentBrief(choicesOf({ ...BASE, contentType: type, subject }), null).ok).toBe(true)
    }
    const noDate = documentBrief(choicesOf({ ...BASE, validAsAt: '2026-04-06' }), null)
    expect(noDate.ok && 'validAsAt' in noDate.brief).toBe(false)
  })
})

describe('the row', () => {
  it('is made from the checked answer with the site\'s own rules for address, read time and search text', () => {
    const made = documentBrief({ contentType: 'study-note', topic: 'Accruals', subject: 'economics', level: 'aat' }, null)
    if (!made.ok) throw new Error(made.message)
    const compiled = compilePrompt(made.brief)
    if (!isCompiled(compiled)) throw new Error('not compiled')
    const output = documentOutput(compiled, 'Accruals: recording expenses in the right period')
    const r = noteRowOf(output, compiled, REGISTRY, new Date('2026-12-03T10:00:00Z'), 'accountingbody')
    if (!r.ok) throw new Error(r.message)
    const html = documentHtml(output, compiled)
    const same = normaliseArticle(JSON.stringify({ title: output.title, content: html, excerpt: output.summary, category: 'economics', category_title: 'Economics', status: 'published' })).article
    expect(r.row).toMatchObject({
      slug: 'accruals-recording-expenses-in-the-right-period',
      category: 'economics',
      category_title: 'Economics',
      seo_title: same.seo_title,
      seo_description: same.seo_description,
      read_time: same.read_time,
      author_name: 'Accounting Body Editorial Team',
      published_at: '2026-12-03T10:00:00.000Z',
      ...REGISTRY,
      blueprint: 'study-note',
    })
    expect(Object.keys(r.row)).not.toContain('content_id')
  })

  it('puts ethics and business law notes in the existing study categories (D386)', () => {
    for (const [type, subject, category, title] of [
      ['ethics-professional-standards-guide', 'ethics-professional-standards', 'audit-assurance', 'Audit and Assurance'],
      ['business-law-regulation-guide', 'business-law-regulation', 'business-management', 'Business Management'],
      ['study-note', 'ethics-professional-standards', 'audit-assurance', 'Audit and Assurance'],
    ] as const) {
      const made = documentBrief({ contentType: type, topic: 'Independence', subject, level: 'acca' }, null)
      if (!made.ok) throw new Error(made.message)
      expect(made.brief.subject).toBe(subject)
      const compiled = compilePrompt(made.brief)
      if (!isCompiled(compiled)) throw new Error('not compiled')
      const r = noteRowOf(documentOutput(compiled, `Independence ${type}`), compiled, REGISTRY, new Date(), 'accountingbody')
      if (!r.ok) throw new Error(r.message)
      expect([r.row.category, r.row.category_title]).toEqual([category, title])
    }
  })

  it('stores the chosen canonical owner, on both sites, so the owner is trusted (D395)', () => {
    const made = documentBrief({ contentType: 'tax-guide', topic: 'Ethiopian VAT registration', subject: 'taxation', level: 'eticpa-cpa', validAsAt: '2026-12-03' }, null)
    if (!made.ok) throw new Error(made.message)
    const compiled = compilePrompt(made.brief)
    if (!isCompiled(compiled)) throw new Error('not compiled')
    for (const owner of ['accountingbody', 'ethiotax'] as const) {
      const r = noteRowOf(documentOutput(compiled, 'Ethiopian VAT registration'), compiled, REGISTRY, new Date(), owner)
      if (!r.ok) throw new Error(r.message)
      expect([r.row.canonical_owner, r.row.show_on_sites]).toEqual([owner, ['ab', 'et']])
    }
  })

  it('reads only the two owners, never a default (D395)', () => {
    expect([noteOwnerOf('accountingbody'), noteOwnerOf('ethiotax')]).toEqual(['accountingbody', 'ethiotax'])
    for (const bad of [undefined, null, '', 'EthioTax', 'ethiotax.com', 'ab', 'et', 1, ['ethiotax'], { owner: 'ethiotax' }]) expect(noteOwnerOf(bad)).toBeNull()
  })

  it('refuses an answer whose title gives no address', () => {
    const made = documentBrief({ contentType: 'study-note', topic: 'Accruals', subject: 'economics', level: 'aat' }, null)
    if (!made.ok) throw new Error(made.message)
    const compiled = compilePrompt(made.brief)
    if (!isCompiled(compiled)) throw new Error('not compiled')
    expect(noteRowOf(documentOutput(compiled, '£ — £'), compiled, REGISTRY, new Date(), 'accountingbody')).toEqual({ ok: false, message: WORDING.notPublishable })
  })
})

describe('a note whose sections start by repeating their titles (D391)', () => {
  it('shows and publishes each title once, and the prompt asks for no repeat', () => {
    const made = documentBrief({ contentType: 'study-note', topic: 'Accruals', subject: 'economics', level: 'aat' }, null)
    if (!made.ok) throw new Error(made.message)
    const compiled = compilePrompt(made.brief)
    if (!isCompiled(compiled)) throw new Error('not compiled')
    expect(compiled.text).toContain('The page prints each section\'s title above its blocks: do not begin a section with a heading that repeats its title.')
    const output = documentOutput(compiled, 'Accruals: recording expenses in the right period')
    const clean = documentHtml(output, compiled)
    const titleOf = new Map(sectionsFor(blueprintFor('study-note')).map(s => [s.id, s.title] as const))
    const doubled = JSON.parse(JSON.stringify(output)) as typeof output
    doubled.document.sections.forEach(s => s.blocks.unshift({ type: 'heading', level: 2, text: titleOf.get(s.id) ?? s.id }))
    expect(doubled.document.sections.length).toBeGreaterThan(3)
    expect(documentHtml(doubled, compiled)).toBe(clean)
    expect(documentPreview(doubled, compiled)).toEqual(documentPreview(output, compiled))
  })
})
