// Pure helpers of the notes and guides tab (E3, D384): the form, the request
// bodies (the exact shapes the server reads) and the state rules. Runs in the
// browser; imports only the wording, the shared note options and types.
import type { Block } from '@/lib/content-engine/types'
import { GUIDE_SUBJECT, categoryTitleOf, noteNeedsDate, type NoteSubjectId, type NoteTypeId } from '@/lib/content-studio/note-options'
import { OWNER_OPTIONS, TYPE_OPTIONS, WORDING } from '@/lib/content-studio/wording'
import type { CardView, LevelId } from './view'

export interface NoteForm {
  type: NoteTypeId
  topic: string
  subject: NoteSubjectId
  level: LevelId
  /** "level-x/module", or '' for none. */
  module: string
  sourceNoteId: string
  validAsAt: string
  /** The canonical owner (D395): '' until chosen; never preselected. */
  owner: OwnerId | ''
}

export type OwnerId = (typeof OWNER_OPTIONS)[number]['id']

/** The fields the server reads for a note (prompt, check, generate and publish). */
export interface NoteChoices {
  contentType: NoteTypeId
  topic: string
  subject: NoteSubjectId
  level: LevelId
  eticpaModule?: string
  sourceNoteId?: string
  validAsAt?: string
}

export interface NotePreviewView { title: string; summary: string; sections: { title: string; blocks: Block[] }[] }
export interface NoteCheckResult {
  card: CardView
  preview: NotePreviewView | null
  ready: boolean
  publishProblem: string | null
}

export type NoteAnswer = { door: 'copy' | 'generate'; answer: string }

export const TOPIC_MIN = 3
export const TOPIC_MAX = 120

export function initialNoteForm(today: string): NoteForm {
  return { type: 'study-note', topic: '', subject: 'financial-accounting', level: 'acca', module: '', sourceNoteId: '', validAsAt: today, owner: '' }
}

/** The subject a type is written for: a guide's own, else the chosen one. */
export function subjectOf(form: Pick<NoteForm, 'type' | 'subject'>): NoteSubjectId {
  return GUIDE_SUBJECT[form.type] ?? form.subject
}

export function isGuide(type: NoteTypeId): boolean {
  return GUIDE_SUBJECT[type] !== undefined
}

/** The ETICPA module list is open only for ETICPA ATQ (the open modules are ATQ levels). */
export function moduleOpen(level: LevelId): boolean {
  return level === 'eticpa-atq'
}

export function needsDate(form: NoteForm): boolean {
  return noteNeedsDate(form.type, subjectOf(form))
}

export function cleanTopic(topic: string): string {
  return topic.trim().replace(/\s+/g, ' ')
}

export function topicReady(topic: string): boolean {
  const t = cleanTopic(topic)
  return t.length >= TOPIC_MIN && t.length <= TOPIC_MAX
}

/** The server's fields for a form: optional ones only when they apply. */
export function noteChoicesOf(form: NoteForm): NoteChoices {
  const source = form.sourceNoteId.trim()
  return {
    contentType: form.type,
    topic: cleanTopic(form.topic),
    subject: subjectOf(form),
    level: form.level,
    ...(moduleOpen(form.level) && form.module ? { eticpaModule: form.module } : {}),
    ...(source ? { sourceNoteId: source } : {}),
    ...(needsDate(form) ? { validAsAt: form.validAsAt } : {}),
  }
}

export const noteBodies = {
  prompt: (c: NoteChoices) => ({ mode: 'document', ...c }),
  check: (c: NoteChoices, a: NoteAnswer) => ({ mode: 'document', ...c, door: a.door, answer: a.answer }),
  generate: (c: NoteChoices) => ({ kind: 'document', ...c }),
  publish: (c: NoteChoices, a: NoteAnswer, owner: OwnerId) => ({ ...c, canonicalOwner: owner, door: a.door, answer: a.answer }),
}

export interface NoteState {
  busy: boolean
  answer: string
  result: NoteCheckResult | null
  checked: NoteAnswer | null
  owner: OwnerId | ''
}

/** Only a ready check with an owner chosen, only while the pasted answer it came from is unchanged. */
export function canPublishNote(s: NoteState): boolean {
  if (s.busy || !s.result || !s.result.ready || !s.checked || s.owner === '') return false
  return s.checked.door === 'generate' || s.checked.answer === s.answer
}

export function whereLine(form: Pick<NoteForm, 'type' | 'subject'>): string {
  return WORDING.where(categoryTitleOf(subjectOf(form)))
}

export function typeLabelOf(type: NoteTypeId): string {
  return TYPE_OPTIONS.find(t => t.id === type)?.label ?? ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isOwnerId(value: unknown): value is OwnerId {
  return OWNER_OPTIONS.some(o => o.id === value)
}

/** The home domain named in the published line. */
export function ownerHome(owner: OwnerId): string {
  return owner === 'ethiotax' ? 'ethiotax.com' : 'accountingbody.com'
}

/** The published note's ID, page path and owner from the server's answer, or null. */
export function publishedNoteOf(body: unknown): { contentId: string; path: string; owner: OwnerId } | null {
  if (!isRecord(body) || typeof body.contentId !== 'string' || typeof body.path !== 'string' || !isOwnerId(body.canonicalOwner)) return null
  if (!/^AB-ART-\d{5,}$/.test(body.contentId) || !/^\/study\/[a-z0-9-]+\/[a-z0-9-]+$/.test(body.path)) return null
  return { contentId: body.contentId, path: body.path, owner: body.canonicalOwner }
}
