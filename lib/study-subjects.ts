// What the public study pages show from the subjects list (S-1b, D442, D443).
// Server only. Rules, the same on every page:
//   - a hidden row (shown = false) is left out of the lists, the glossary and
//     the sitemap; its page stays reachable at its address (never deleted);
//   - a row built into the code (today's 15) is listed as before, even with no
//     published note (its page says "Articles coming soon", as before);
//   - a row added in the admin Subjects screen is listed, and its page exists,
//     only once it has a published Accounting Body study note, so Google never
//     sees an empty page (D443).
// Presentation that the table does not hold (hub icons, exam-body colours and
// highlights) stays in the code for today's rows; a new row gets the default
// look (lib/study-styles.ts, components/study/subject-icons.tsx).
import { getCategoryCounts, getExamBodyCounts } from '@/lib/db'
import { readSubjects } from '@/lib/subjects'
import { BUILT_IN_SUBJECTS, type Subject } from '@/lib/subjects-rules'

const BUILT_IN = new Set(BUILT_IN_SUBJECTS.map(s => s.slug))

/** One of the 15 rows built into the code (and seeded by migration 0042). */
export function isBuiltInSubject(slug: string): boolean {
  return BUILT_IN.has(slug.toLowerCase())
}

/** The Mock Exams row is a link to the mock-exam hub, not a notes subject. */
export const MOCK_EXAMS_SLUG = 'mock-exams'

export interface StudyLists {
  /** Shown subjects in their order, Mock Exams included. */
  subjects:      Subject[]
  /** Shown exam bodies in their order. */
  examBodies:    Subject[]
  /** Published Accounting Body notes per subject (Mock Exams not counted here). */
  subjectCounts: Record<string, number>
}

/** The rows the study hub, the glossary and the sitemap list. */
export async function getStudyLists(): Promise<StudyLists> {
  const all = await readSubjects()
  const subjectRows = all.filter(s => s.kind === 'subject' && s.shown)
  const bodyRows = all.filter(s => s.kind === 'exam-body' && s.shown)
  const newBodies = bodyRows.filter(s => !isBuiltInSubject(s.slug)).map(s => s.slug)
  const [subjectCounts, bodyCounts] = await Promise.all([
    getCategoryCounts(subjectRows.filter(s => s.slug !== MOCK_EXAMS_SLUG).map(s => s.slug)),
    newBodies.length > 0 ? getExamBodyCounts(newBodies) : Promise.resolve({} as Record<string, number>),
  ])
  return {
    subjects: subjectRows.filter(s => isBuiltInSubject(s.slug) || (subjectCounts[s.slug] ?? 0) > 0),
    examBodies: bodyRows.filter(s => isBuiltInSubject(s.slug) || (bodyCounts[s.slug] ?? 0) > 0),
    subjectCounts,
  }
}

/**
 * The qualifications every public place names (QF-4a part 2, D525): the
 * study hub's exam bodies, without the subject counts. Never throws (the
 * list falls back to the built-in rows; a failed count leaves that added
 * qualification out, as on the study hub).
 */
export async function getShownExamBodies(): Promise<Subject[]> {
  const all = await readSubjects()
  const bodyRows = all.filter(s => s.kind === 'exam-body' && s.shown)
  const newBodies = bodyRows.filter(s => !isBuiltInSubject(s.slug)).map(s => s.slug)
  const bodyCounts = newBodies.length > 0 ? await getExamBodyCounts(newBodies) : {}
  return bodyRows.filter(s => isBuiltInSubject(s.slug) || (bodyCounts[s.slug] ?? 0) > 0)
}

/** The subjects-list row for an address (shown or hidden), or null. */
export async function findSubject(slug: string): Promise<Subject | null> {
  const key = slug.toLowerCase()
  return (await readSubjects()).find(s => s.slug === key) ?? null
}
