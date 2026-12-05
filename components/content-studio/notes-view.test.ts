import { describe, expect, it } from 'vitest'
import { ETICPA_MODULES, blueprintFor } from '@/lib/content-engine'
import { DOCUMENT_TYPES, documentBrief, parseDocumentChoices } from '@/lib/content-studio/document'
import { CATEGORY_OF, GUIDE_SUBJECT } from '@/lib/content-studio/note-options'
import { ETICPA_ALL_MODULES } from '@/lib/content-studio/plan'
import { ETICPA_MODULE_OPTIONS, LEVEL_OPTIONS, SUBJECT_OPTIONS, TYPE_OPTIONS, WORDING } from '@/lib/content-studio/wording'
import {
  canPublishNote,
  initialNoteForm,
  needsDate,
  noteBodies,
  noteChoicesOf,
  ownerHome,
  publishedNoteOf,
  subjectOf,
  topicReady,
  whereLine,
  type NoteCheckResult,
  type NoteForm,
} from './notes-view'

const FORM: NoteForm = { ...initialNoteForm('2026-12-02'), topic: 'Accruals at the year end' }

describe('the canonical owner (D395)', () => {
  it('starts unchosen, stays out of the prompt, and names the home domain once published', () => {
    expect(initialNoteForm('2026-12-02').owner).toBe('')
    expect(Object.keys(noteChoicesOf({ ...FORM, owner: 'ethiotax' }))).not.toContain('canonicalOwner')
    expect(noteChoicesOf({ ...FORM, owner: 'ethiotax' })).toEqual(noteChoicesOf({ ...FORM, owner: 'accountingbody' }))
    expect([ownerHome('accountingbody'), ownerHome('ethiotax')]).toEqual(['accountingbody.com', 'ethiotax.com'])
  })
})

describe('the notes tab choices', () => {
  it('offers exactly the eleven document types and gives every guide its engine subject', () => {
    expect(TYPE_OPTIONS.map(t => t.id).sort()).toEqual([...DOCUMENT_TYPES].sort())
    for (const t of TYPE_OPTIONS) expect([t.id, GUIDE_SUBJECT[t.id]]).toEqual([t.id, blueprintFor(t.id).preset?.subject])
  })

  it('offers the open ETICPA modules with their names', () => {
    expect(ETICPA_MODULE_OPTIONS.map(o => o.id)).toEqual(ETICPA_MODULES.map(m => `${m.level}/${m.module}`))
    for (const o of ETICPA_MODULE_OPTIONS) {
      const [level, slug] = o.id.split('/')
      const title = ETICPA_ALL_MODULES.find(m => m.level === level && m.module === slug)?.title
      expect(o.label).toBe(`Level ${level.slice(-1)} · ${title}`)
    }
  })

  it('puts ethics notes under Audit and Assurance and business law notes under Business Management (D386)', () => {
    expect(CATEGORY_OF['ethics-professional-standards']).toBe('audit-assurance')
    expect(CATEGORY_OF['business-law-regulation']).toBe('business-management')
    expect(whereLine({ type: 'ethics-professional-standards-guide', subject: 'taxation' })).toBe('Study › Audit and Assurance · both sites')
    expect(whereLine({ type: 'study-note', subject: 'business-law-regulation' })).toBe('Study › Business Management · both sites')
    expect(whereLine({ type: 'study-note', subject: 'economics' })).toBe(WORDING.where('Economics'))
  })
})

describe('the form', () => {
  it('sends only what applies', () => {
    expect(noteChoicesOf(FORM)).toEqual({ contentType: 'study-note', topic: 'Accruals at the year end', subject: 'financial-accounting', level: 'acca' })
    expect(noteChoicesOf({ ...FORM, topic: '  a   b c ', module: 'level-1/cost-accounting', sourceNoteId: ' ' })).toEqual({ contentType: 'study-note', topic: 'a b c', subject: 'financial-accounting', level: 'acca' })
    expect(noteChoicesOf({ ...FORM, level: 'eticpa-atq', module: 'level-1/cost-accounting', sourceNoteId: ' AB-ART-00042 ' })).toMatchObject({ eticpaModule: 'level-1/cost-accounting', sourceNoteId: 'AB-ART-00042' })
    expect(noteChoicesOf({ ...FORM, type: 'tax-guide' })).toMatchObject({ subject: 'taxation', validAsAt: '2026-12-02' })
    expect(noteChoicesOf({ ...FORM, subject: 'taxation' })).toMatchObject({ validAsAt: '2026-12-02' })
    expect(needsDate({ ...FORM, type: 'accounting-guide', subject: 'taxation' })).toBe(false)
    expect(subjectOf({ type: 'audit-assurance-guide', subject: 'economics' })).toBe('audit-assurance')
  })

  it('makes choices the server accepts, for every type, subject, level and module', () => {
    let n = 0
    for (const type of TYPE_OPTIONS) {
      for (const subject of SUBJECT_OPTIONS) {
        for (const level of LEVEL_OPTIONS) {
          for (const mod of ['', ...ETICPA_MODULE_OPTIONS.map(o => o.id)]) {
            const c = noteChoicesOf({ ...FORM, type: type.id, subject: subject.id, level: level.id, module: mod })
            const parsed = parseDocumentChoices(c)
            expect([c, parsed.ok]).toEqual([c, true])
            if (!parsed.ok) continue
            expect(documentBrief(parsed.choices, null).ok).toBe(true)
            n++
          }
        }
      }
    }
    expect(n).toBe(11 * 10 * 6 * 10)
  })

  it('asks for a prompt only for a topic of 3 to 120 characters', () => {
    expect(['', 'ab', '  ab  ', 'x'.repeat(121)].map(topicReady)).toEqual([false, false, false, false])
    expect(['abc', ' a  b ', 'x'.repeat(120)].map(topicReady)).toEqual([true, true, true])
  })

  it('builds the exact bodies the server reads', () => {
    const c = noteChoicesOf(FORM)
    expect(noteBodies.prompt(c)).toEqual({ mode: 'document', ...c })
    expect(noteBodies.check(c, { door: 'copy', answer: 'x' })).toEqual({ mode: 'document', ...c, door: 'copy', answer: 'x' })
    expect(noteBodies.generate(c)).toEqual({ kind: 'document', ...c })
    // D417: the one shortening step sends the same choices and the first answer.
    expect(noteBodies.shorten(c, 'FIRST')).toEqual({ kind: 'document-shorten', ...c, previous: 'FIRST' })
    expect(noteBodies.publish(c, { door: 'generate', answer: 'y' }, 'ethiotax')).toEqual({ ...c, canonicalOwner: 'ethiotax', door: 'generate', answer: 'y' })
  })
})

describe('publishing', () => {
  const result = (ready: boolean): NoteCheckResult => ({ card: { ok: ready, score: 100, problems: [], warnings: [], notChecked: [] }, preview: null, ready, publishProblem: null })

  it('is open only for a ready check of the answer as it is now', () => {
    expect(canPublishNote({ busy: false, answer: 'a', result: result(true), checked: { door: 'copy', answer: 'a' }, owner: 'accountingbody' })).toBe(true)
    expect(canPublishNote({ busy: false, answer: 'a changed', result: result(true), checked: { door: 'copy', answer: 'a' }, owner: 'accountingbody' })).toBe(false)
    expect(canPublishNote({ busy: false, answer: '', result: result(true), checked: { door: 'generate', answer: 'raw' }, owner: 'ethiotax' })).toBe(true)
    expect(canPublishNote({ busy: true, answer: 'a', result: result(true), checked: { door: 'copy', answer: 'a' }, owner: 'accountingbody' })).toBe(false)
    expect(canPublishNote({ busy: false, answer: 'a', result: result(false), checked: { door: 'copy', answer: 'a' }, owner: 'accountingbody' })).toBe(false)
    expect(canPublishNote({ busy: false, answer: 'a', result: null, checked: null, owner: 'accountingbody' })).toBe(false)
    // D395: never without a chosen owner
    expect(canPublishNote({ busy: false, answer: 'a', result: result(true), checked: { door: 'copy', answer: 'a' }, owner: '' })).toBe(false)
  })

  it('reads only a real ID, a study page path and one of the two owners from the answer', () => {
    expect(publishedNoteOf({ contentId: 'AB-ART-02018', slug: 's', path: '/study/financial-accounting/s-1', canonicalOwner: 'ethiotax' }))
      .toEqual({ contentId: 'AB-ART-02018', path: '/study/financial-accounting/s-1', owner: 'ethiotax' })
    const ok = { contentId: 'AB-ART-02018', path: '/study/a/b', canonicalOwner: 'accountingbody' }
    for (const body of [null, {}, { contentId: 'AB-ART-02018' }, { ...ok, contentId: 'X' }, { ...ok, path: 'https://evil.example/x' },
      { ...ok, path: '//evil.example/study/a/b' }, { ...ok, path: '/study/a/b?x=1' }, { ...ok, path: 'javascript:alert(1)' },
      { ...ok, canonicalOwner: undefined }, { ...ok, canonicalOwner: 'EthioTax' }, { ...ok, canonicalOwner: '' }]) {
      expect(publishedNoteOf(body)).toBeNull()
    }
  })
})

describe('the Plan tab ETICPA shortcut (ET-1)', () => {
  it('has a subject for every module the notes tab offers, and only those', async () => {
    const { MODULE_SUBJECT } = await import('./notes-view')
    expect(Object.keys(MODULE_SUBJECT)).toEqual(ETICPA_MODULE_OPTIONS.map(o => o.id))
    for (const s of Object.values(MODULE_SUBJECT)) expect(SUBJECT_OPTIONS.map(o => o.id)).toContain(s)
  })

  it('opens a study note at ETICPA ATQ level for the module, never choosing the home site', async () => {
    const { presetNoteForm, initialNoteForm } = await import('./notes-view')
    expect(presetNoteForm('2026-12-04', 'level-2/ethiopian-taxation')).toEqual({
      ...initialNoteForm('2026-12-04'), level: 'eticpa-atq', module: 'level-2/ethiopian-taxation', subject: 'taxation', owner: '',
    })
    expect(presetNoteForm('2026-12-04', 'level-1/business-skills')).toMatchObject({ subject: 'business-management', owner: '' })
    expect(presetNoteForm('2026-12-04', 'level-3/')).toEqual(initialNoteForm('2026-12-04'))
    expect(presetNoteForm('2026-12-04', 'nope')).toEqual(initialNoteForm('2026-12-04'))
  })
})
