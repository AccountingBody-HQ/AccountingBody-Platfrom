// The subject (category) choices of the admin article editor and the article
// import screen, and the subjects the article import matches (S-1c, D442, D443).
// Pure: no database, no server-only import, so the admin screens and the server
// use the same rules.
//
// Rules:
//   - today's ten categories stay exactly as these screens listed them before
//     S-1c: same order, same labels (the label is also what a click stores as
//     the article's category_title), kept in the code like lib/study-styles.ts;
//   - a subject added in the admin Subjects screen is offered after them, in
//     its list order, under its name;
//   - a hidden subject is not offered for a new choice, but an article that
//     already has it keeps it (the choice stays on that article's screen);
//   - exam bodies and the Mock Exams row are never a category;
//   - when the list cannot be read, the screens offer today's ten, as before.
import { BUILT_IN_SUBJECTS, sortSubjects, type Subject } from '@/lib/subjects-rules'

export interface CategoryChoice {
  /** articles.category */
  slug:  string
  /** The button text, and the articles.category_title a click stores. */
  label: string
}

// Exactly the list both screens held before S-1c (KNOWN_CATEGORIES).
export const BUILT_IN_CATEGORY_CHOICES: readonly CategoryChoice[] = [
  { slug: 'financial-accounting',  label: 'Financial Accounting' },
  { slug: 'management-accounting', label: 'Management Accounting' },
  { slug: 'financial-management',  label: 'Financial Management' },
  { slug: 'audit-assurance',       label: 'Audit & Assurance' },
  { slug: 'taxation',              label: 'Taxation' },
  { slug: 'business-management',   label: 'Business Management' },
  { slug: 'economics',             label: 'Economics' },
  { slug: 'financial-market',      label: 'Financial Market' },
  { slug: 'cryptocurrency',        label: 'Cryptocurrency' },
  { slug: 'tools-templates',       label: 'Tools & Templates' },
]

const BUILT_IN_ROWS = new Set(BUILT_IN_SUBJECTS.map(s => s.slug))
const MOCK_EXAMS_SLUG = 'mock-exams'

/** A subjects-list row that can be an article's category (a subject, not the Mock Exams link). */
function isCategoryRow(s: Subject): boolean {
  return s.kind === 'subject' && s.slug !== MOCK_EXAMS_SLUG
}

/**
 * The category buttons for one screen. `subjects` is the subjects list (shown
 * and hidden), or null when it could not be read; `current` is the category the
 * article already has ('' for none).
 */
export function categoryChoices(subjects: readonly Subject[] | null, current = ''): CategoryChoice[] {
  if (!subjects) return [...BUILT_IN_CATEGORY_CHOICES]
  const bySlug = new Map(subjects.map(s => [s.slug, s]))
  // A built-in category missing from the list is still offered (never fewer choices by accident).
  const builtIn = BUILT_IN_CATEGORY_CHOICES.filter(c => c.slug === current || (bySlug.get(c.slug)?.shown ?? true))
  const added = sortSubjects(subjects)
    .filter(s => isCategoryRow(s) && !BUILT_IN_ROWS.has(s.slug) && (s.shown || s.slug === current))
    .map(s => ({ slug: s.slug, label: s.name }))
  return [...builtIn, ...added]
}

// ── Exam bodies (QF-1, D516, D518) ───────────────────────────────────────────

export interface ExamBodyChoice {
  /** The tag stored in articles.exam_body / question_sets.exam_body. */
  slug:  string
  /** The button text (shown in capitals). */
  label: string
}

// Exactly the buttons the article editor, the article import and the question
// import showed before QF-1, in that order; ETICPA (EthioTax's own hubs, never a
// row of the list) stays last.
const BUILT_IN_EXAM_BODIES = ['acca', 'cima', 'icaew', 'aat'] as const
export const ETICPA_EXAM_BODY: ExamBodyChoice = { slug: 'eticpa', label: 'eticpa' }

/**
 * The exam-body buttons for one screen: today's four (unless hidden, and not
 * on this item), then every exam body added in the admin Subjects screen (shown,
 * or already on this item) under its name, then ETICPA. `subjects` null (not
 * read yet, or unreadable) → today's five buttons, as before.
 */
export function examBodyChoices(subjects: readonly Subject[] | null, current: readonly string[] = []): ExamBodyChoice[] {
  const builtIn = BUILT_IN_EXAM_BODIES.map(slug => ({ slug, label: slug as string }))
  if (!subjects) return [...builtIn, ETICPA_EXAM_BODY]
  const bySlug = new Map(subjects.map(s => [s.slug, s]))
  const keep = (slug: string, shown: boolean) => shown || current.includes(slug)
  const added = sortSubjects(subjects)
    .filter(s => s.kind === 'exam-body' && !(BUILT_IN_EXAM_BODIES as readonly string[]).includes(s.slug) && s.slug !== 'eticpa' && keep(s.slug, s.shown))
    .map(s => ({ slug: s.slug, label: s.name }))
  return [...builtIn.filter(c => keep(c.slug, bySlug.get(c.slug)?.shown ?? true)), ...added, ETICPA_EXAM_BODY]
}

/**
 * The subjects the article import matches by address and by name, beside the
 * built-in names and short forms (lib/article-normaliser.ts): every shown
 * subject. A built-in subject keeps its built-in title.
 */
export function importCategories(subjects: readonly Subject[]): { slug: string; title: string }[] {
  return sortSubjects(subjects)
    .filter(s => isCategoryRow(s) && s.shown)
    .map(s => ({ slug: s.slug, title: s.name }))
}

/**
 * The subjects from the admin Subjects route's answer ({ subjects: [...] }), or
 * null when the answer is not that shape (the screens then offer today's ten).
 * Rows out of shape are left out.
 */
export function subjectsFromAnswer(body: unknown): Subject[] | null {
  const list = (body as { subjects?: unknown } | null)?.subjects
  if (!Array.isArray(list)) return null
  return list.filter((r): r is Subject => {
    if (typeof r !== 'object' || r === null) return false
    const s = r as Record<string, unknown>
    return typeof s.slug === 'string' && s.slug.length > 0 &&
      (s.kind === 'subject' || s.kind === 'exam-body') &&
      typeof s.name === 'string' && s.name.length > 0 &&
      typeof s.sortOrder === 'number' && typeof s.shown === 'boolean'
  })
}
