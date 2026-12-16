// What the admin Subjects list adds to the Content Studio's levels (QF-4c,
// D525): a qualification added there becomes a level the Studio can write at,
// as an added subject already became a subject (S-1d, ./subject-rules.ts).
// Pure: no database, no server-only import; the server passes the list it
// read (lib/subjects.ts readSubjects) and the screens the list they fetched.
//
// Rules:
//   - today's six levels stay exactly as they are (same ids, same briefs, same
//     prompts);
//   - every exam body of the list that is not built in — shown OR hidden, so its
//     notes can be prepared before it is switched on — is offered after them as
//     "<name> level", under its address;
//   - its brief is the engine's 'qualification' level with qualificationRules
//     (its address, name and AI writing rules; empty rules → the engine's
//     general professional calibration);
//   - its jurisdiction follows its market: us → us-gaap; canada and
//     australia-nz → local-gaap; uk-international or none → uk-ifrs;
//   - a note made at its level is saved tagged with it (exam_body [address]),
//     so it reaches /study/<address> without a manual tick.
import type { Jurisdiction, LevelId, SubjectRules } from '@/lib/content-engine/types'
import { isAddedQualificationSlug, sortSubjects, type Subject } from '@/lib/subjects-rules'

/** Today's levels, as the Studio offers them (the engine's 'qualification' is never chosen directly). */
export const STUDIO_LEVEL_IDS = ['acca', 'cima', 'icaew', 'aat', 'eticpa-cpa', 'eticpa-atq'] as const
export type StudioLevelId = (typeof STUDIO_LEVEL_IDS)[number]

/** A level the Studio can write at: one of today's six, or the address of a qualification added in the list. */
export type StudioLevel = string

const STUDIO_LEVELS = new Set<string>(STUDIO_LEVEL_IDS)

function addedRow(slug: string, subjects: readonly Subject[]): Subject | undefined {
  // LE-1 (D566): the same rule as the admin Subjects form (today's six levels are built-in or ETICPA addresses).
  if (!isAddedQualificationSlug(slug)) return undefined
  return subjects.find(s => s.slug === slug && s.kind === 'exam-body')
}

/** True for an exam body added in the Subjects list (shown or hidden), not a built-in one. */
export function isAddedQualification(slug: string, subjects: readonly Subject[]): boolean {
  return addedRow(slug, subjects) !== undefined
}

/** The levels offered after today's six: the added qualifications, in list order. */
export function addedLevelOptions(subjects: readonly Subject[]): { id: string; label: string }[] {
  return sortSubjects(subjects)
    .filter(s => addedRow(s.slug, subjects) !== undefined)
    .map(s => ({ id: s.slug, label: `${s.name} level` }))
}

/** The name of an added qualification's level, or '' (today's levels). */
export function addedLevelName(level: string, subjects: readonly Subject[] | null): string {
  return addedRow(level, subjects ?? [])?.name ?? ''
}

/** True when the Studio may write at this level: one of today's six, or an added qualification. */
export function isStudioLevel(level: unknown, subjects: readonly Subject[]): level is StudioLevel {
  return typeof level === 'string' && (STUDIO_LEVELS.has(level) || isAddedQualification(level, subjects))
}

/** The brief's level fields: today's levels unchanged; an added qualification → 'qualification' with its rules. */
export function levelFieldsOf(level: StudioLevel, subjects: readonly Subject[]): { level: LevelId; qualificationRules?: SubjectRules } {
  const row = addedRow(level, subjects)
  if (!row) return { level: level as LevelId }
  return { level: 'qualification', qualificationRules: { slug: row.slug, name: row.name, rules: row.aiRules.trim() } }
}

/** The brief's jurisdiction: an added qualification's market decides; otherwise `fallback` (today's rule). */
export function jurisdictionOf(level: StudioLevel, subjects: readonly Subject[], fallback: Jurisdiction): Jurisdiction {
  const row = addedRow(level, subjects)
  if (!row) return fallback
  if (row.market === 'us') return 'us-gaap'
  if (row.market === 'canada' || row.market === 'australia-nz') return 'local-gaap'
  return 'uk-ifrs'
}

/** The qualification tag a new note gets: [address] for an added qualification's level; none otherwise (as before). */
export function examBodyTagOf(level: StudioLevel, subjects: readonly Subject[]): string[] {
  return isAddedQualification(level, subjects) ? [level] : []
}
