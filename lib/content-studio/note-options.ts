// The notes tab's fixed choices that the screen and the server share (E3,
// D384, D386): where each subject's notes appear, and the subject of each
// guide. Runs in the browser too: it imports only the wording.
import { SUBJECT_OPTIONS, TYPE_OPTIONS } from './wording'

export type NoteTypeId = (typeof TYPE_OPTIONS)[number]['id']
export type NoteSubjectId = (typeof SUBJECT_OPTIONS)[number]['id']

/**
 * The study category each subject's notes appear in. Ethics and business law
 * have no study category of their own yet (D386): their notes appear under
 * Audit and Assurance and Business Management.
 */
export const CATEGORY_OF: Record<NoteSubjectId, NoteSubjectId> = {
  'financial-accounting': 'financial-accounting',
  'management-accounting': 'management-accounting',
  'financial-management': 'financial-management',
  'audit-assurance': 'audit-assurance',
  taxation: 'taxation',
  'business-management': 'business-management',
  economics: 'economics',
  'financial-market': 'financial-market',
  'ethics-professional-standards': 'audit-assurance',
  'business-law-regulation': 'business-management',
}

/** A guide is always written for its own subject. */
export const GUIDE_SUBJECT: Partial<Record<NoteTypeId, NoteSubjectId>> = {
  'accounting-guide': 'financial-accounting',
  'management-accounting-guide': 'management-accounting',
  'tax-guide': 'taxation',
  'audit-assurance-guide': 'audit-assurance',
  'financial-management-guide': 'financial-management',
  'ethics-professional-standards-guide': 'ethics-professional-standards',
  'business-law-regulation-guide': 'business-law-regulation',
}

/** The name of the study category a subject's notes appear in. */
export function categoryTitleOf(subject: NoteSubjectId): string {
  const category = CATEGORY_OF[subject]
  return SUBJECT_OPTIONS.find(s => s.id === category)?.label ?? ''
}

/** Tax notes and tax guides are written as at a date. */
export function noteNeedsDate(type: NoteTypeId, subject: NoteSubjectId): boolean {
  return subject === 'taxation' || type === 'tax-guide'
}
