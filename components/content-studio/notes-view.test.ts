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
  publishedNoteOf,
  subjectOf,
  topicReady,
  whereLine,
  type NoteCheckResult,
  type NoteForm,
} from './notes-view'

const FORM: NoteForm = { ...initialNoteForm('2026-12-02'), topic: 'Accruals at the year end' }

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
    expect(n).toBe(11 * 10 * 6 * 6)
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
    expect(noteBodies.publish(c, { door: 'generate', answer: 'y' })).toEqual({ ...c, door: 'generate', answer: 'y' })
  })
})

describe('publishing', () => {
  const result = (ready: boolean): NoteCheckResult => ({ card: { ok: ready, score: 100, problems: [], warnings: [], notChecked: [] }, preview: null, ready, publishProblem: null })

  it('is open only for a ready check of the answer as it is now', () => {
    expect(canPublishNote({ busy: false, answer: 'a', result: result(true), checked: { door: 'copy', answer: 'a' } })).toBe(true)
    expect(canPublishNote({ busy: false, answer: 'a changed', result: result(true), checked: { door: 'copy', answer: 'a' } })).toBe(false)
    expect(canPublishNote({ busy: false, answer: '', result: result(true), checked: { door: 'generate', answer: 'raw' } })).toBe(true)
    expect(canPublishNote({ busy: true, answer: 'a', result: result(true), checked: { door: 'copy', answer: 'a' } })).toBe(false)
    expect(canPublishNote({ busy: false, answer: 'a', result: result(false), checked: { door: 'copy', answer: 'a' } })).toBe(false)
    expect(canPublishNote({ busy: false, answer: 'a', result: null, checked: null })).toBe(false)
  })

  it('reads only a real ID and a study page path from the answer', () => {
    expect(publishedNoteOf({ contentId: 'AB-ART-02018', slug: 's', path: '/study/financial-accounting/s-1' })).toEqual({ contentId: 'AB-ART-02018', path: '/study/financial-accounting/s-1' })
    for (const body of [null, {}, { contentId: 'AB-ART-02018' }, { contentId: 'X', path: '/study/a/b' }, { contentId: 'AB-ART-02018', path: 'https://evil.example/x' },
      { contentId: 'AB-ART-02018', path: '//evil.example/study/a/b' }, { contentId: 'AB-ART-02018', path: '/study/a/b?x=1' }, { contentId: 'AB-ART-02018', path: 'javascript:alert(1)' }]) {
      expect(publishedNoteOf(body)).toBeNull()
    }
  })
})
