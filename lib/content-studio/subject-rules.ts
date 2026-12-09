// What the admin Subjects list adds to the Content Studio (S-1d, D442, D450):
// the subjects a new note can be made for after today's ten, and the AI
// writing rules a brief carries. Pure: no database, no server-only import; the
// server passes the list it read (lib/subjects.ts readSubjects) and the notes
// screen the list it fetched (components/subjects/use-subjects-list.ts).
//
// Rules:
//   - the Notes subject list keeps today's ten exactly; a subject added in the
//     Subjects screen (shown, not an exam body, not Mock Exams) follows them in
//     its list order, under its name; its notes appear in its own category;
//   - an added subject's notes are written with its AI writing rules, or the
//     general rules when its box is empty;
//   - a built-in subject keeps its built-in rules unless its box is filled:
//     then those rules replace them (the Subjects screen's wording says so);
//   - with every box empty the brief, the prompt and its id are exactly as
//     before (nothing is added to the brief).
import { SUBJECT_KEYS, type SubjectKey, type SubjectRules } from '@/lib/content-engine/types'
import { BUILT_IN_SUBJECTS, sortSubjects, type Subject } from '@/lib/subjects-rules'

const BUILT_IN_ROWS = new Set(BUILT_IN_SUBJECTS.map(s => s.slug))
const ENGINE_KEYS = new Set<string>(SUBJECT_KEYS)
const MOCK_EXAMS_SLUG = 'mock-exams'

function subjectRow(slug: string, subjects: readonly Subject[]): Subject | undefined {
  return subjects.find(s => s.slug === slug && s.kind === 'subject' && s.slug !== MOCK_EXAMS_SLUG)
}

/**
 * A subject added in the Subjects screen (shown or hidden): not a built-in row
 * and not one of the engine's own subjects (an added "ethics-professional-standards"
 * keeps the engine's ethics rules and D386 mapping).
 */
export function isAddedSubject(slug: string, subjects: readonly Subject[]): boolean {
  return subjectRow(slug, subjects) !== undefined && !BUILT_IN_ROWS.has(slug) && !ENGINE_KEYS.has(slug)
}

/** The subjects a NEW note can be made for after today's ten: the shown added subjects, in list order. */
export function addedNoteSubjects(subjects: readonly Subject[]): { id: string; label: string }[] {
  return sortSubjects(subjects)
    .filter(s => s.shown && isAddedSubject(s.slug, subjects))
    .map(s => ({ id: s.slug, label: s.name }))
}

/** The name of an added subject, or '' when the slug is not one. */
export function addedSubjectName(slug: string, subjects: readonly Subject[]): string {
  return isAddedSubject(slug, subjects) ? subjectRow(slug, subjects)?.name ?? '' : ''
}

/**
 * The brief's subjectRules for a study category: an added subject → its
 * address, name and rules (empty: the general rules); a built-in or engine
 * subject whose AI writing rules box is filled → those rules; otherwise none.
 */
export function subjectRulesOf(slug: string, subjects: readonly Subject[]): SubjectRules | undefined {
  const row = subjectRow(slug, subjects)
  if (!row) return undefined
  const rules = row.aiRules.trim()
  if (!isAddedSubject(slug, subjects) && !rules) return undefined
  return { slug: row.slug, name: row.name, rules }
}

/**
 * The brief's subject fields for a study category: an added subject is the
 * engine's "general" subject with its own rules; anything else keeps `key`
 * (and gets subjectRules only when its box is filled).
 */
export function subjectFieldsOf(slug: string, key: SubjectKey, subjects: readonly Subject[]): { subject: SubjectKey; subjectRules?: SubjectRules } {
  const rules = subjectRulesOf(slug, subjects)
  return {
    subject: isAddedSubject(slug, subjects) ? 'general' : key,
    ...(rules ? { subjectRules: rules } : {}),
  }
}

/** The normaliser's listed category for a brief that carries an added subject (S-1c ListedCategory). */
export function listedOf(rules: SubjectRules | undefined): { slug: string; title: string }[] {
  return rules ? [{ slug: rules.slug, title: rules.name }] : []
}
