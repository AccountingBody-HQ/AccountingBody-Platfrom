// The study subjects and exam bodies (S-1, owner decisions D442, D443): the
// rules for one subject and the list built into the code. Pure: no database,
// no server-only import, so the admin screen uses the same rules as the server.
//
// The one list lives in the table study_subjects (migration 0042). The admin
// "Subjects" screen adds, renames (display name only) and hides subjects; the
// address part (slug) is fixed when a subject is added and never changes
// (CLAUDE.md section 6), and nothing is ever deleted. BUILT_IN_SUBJECTS is the
// same 15 rows the migration seeds: it is what the site uses when the table
// cannot be read, so a database problem never empties a page or the menu.

export type SubjectKind = 'subject' | 'exam-body'

export const SUBJECT_KINDS: readonly SubjectKind[] = ['subject', 'exam-body']

export interface Subject {
  /** The address part: /study/<slug>. Fixed once saved. */
  slug:        string
  kind:        SubjectKind
  /** The display name; can be changed. */
  name:        string
  /** One sentence under the name on the study pages. */
  description: string
  /** Place in its list (subjects and exam bodies are ordered separately); 1 is first. */
  sortOrder:   number
  /** Shown on the study pages and the menu. Hidden subjects keep their pages. */
  shown:       boolean
  /** Has a mock exam (it opens at 50 questions). */
  hasMockExam: boolean
  /** The subject's own AI writing rules; empty keeps the built-in rules (the general rules for a new subject). */
  aiRules:     string
}

export const SUBJECT_LIMITS = {
  slug:        60,
  name:        60,
  description: 300,
  aiRules:     20000,
  orderMin:    1,
  orderMax:    999,
} as const

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

// The study hub's order; names and descriptions exactly as app/study/[category]/page.tsx
// wrote them before S-1; has a mock exam = lib/mock-exam-subjects.ts. Same rows as
// migrations/0042_study_subjects.sql (a test keeps the two the same).
export const BUILT_IN_SUBJECTS: readonly Subject[] = [
  { slug: 'financial-accounting',  kind: 'subject',   name: 'Financial Accounting',  description: 'Financial statements, bookkeeping, accounting standards and reporting practices.',             sortOrder: 1,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'financial-management',  kind: 'subject',   name: 'Financial Management',  description: 'Investment strategies, corporate finance, risk analysis and financial markets.',                sortOrder: 2,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'management-accounting', kind: 'subject',   name: 'Management Accounting', description: 'Budgeting, cost analysis, performance measurement and decision-making techniques.',            sortOrder: 3,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'financial-market',      kind: 'subject',   name: 'Financial Market',      description: 'Stocks, bonds, derivatives and investment instruments that shape the global economy.',         sortOrder: 4,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'business-management',   kind: 'subject',   name: 'Business Management',   description: 'Organisational structures, strategy, operations and leadership for growing businesses.',       sortOrder: 5,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'audit-assurance',       kind: 'subject',   name: 'Audit and Assurance',   description: 'Audit procedures, internal controls, risk assessment and financial reporting assurance.',      sortOrder: 6,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'taxation',              kind: 'subject',   name: 'Tax',                   description: 'Tax principles, compliance requirements and how taxation impacts financial decisions.',         sortOrder: 7,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'economics',             kind: 'subject',   name: 'Economics',             description: 'Macroeconomics, microeconomics, inflation and global policies that impact financial systems.',  sortOrder: 8,  shown: true, hasMockExam: true,  aiRules: '' },
  { slug: 'mock-exams',            kind: 'subject',   name: 'Mock Exams',            description: 'Full exam simulations to test your knowledge and build exam confidence.',                     sortOrder: 9,  shown: true, hasMockExam: false, aiRules: '' },
  { slug: 'cryptocurrency',        kind: 'subject',   name: 'Cryptocurrency',        description: 'Blockchain fundamentals, Bitcoin, Ethereum and the impact of crypto on modern finance.',       sortOrder: 10, shown: true, hasMockExam: false, aiRules: '' },
  { slug: 'tools-templates',       kind: 'subject',   name: 'Tools and Templates',   description: 'Practical calculators, templates and downloadable tools to support your studies.',            sortOrder: 11, shown: true, hasMockExam: false, aiRules: '' },
  { slug: 'acca',                  kind: 'exam-body', name: 'ACCA',                  description: 'Association of Chartered Certified Accountants — all 13 papers.',                              sortOrder: 1,  shown: true, hasMockExam: false, aiRules: '' },
  { slug: 'cima',                  kind: 'exam-body', name: 'CIMA',                  description: 'Chartered Institute of Management Accountants full pathway.',                                  sortOrder: 2,  shown: true, hasMockExam: false, aiRules: '' },
  { slug: 'icaew',                 kind: 'exam-body', name: 'ICAEW',                 description: 'Institute of Chartered Accountants — ACA qualification pathway.',                              sortOrder: 3,  shown: true, hasMockExam: false, aiRules: '' },
  { slug: 'aat',                   kind: 'exam-body', name: 'AAT',                   description: 'Association of Accounting Technicians — Levels 2 to 4.',                                       sortOrder: 4,  shown: true, hasMockExam: false, aiRules: '' },
]

/** Subjects first, then exam bodies; each by its order, then by name. */
export function sortSubjects(list: readonly Subject[]): Subject[] {
  return [...list].sort((a, b) =>
    (a.kind === b.kind ? 0 : a.kind === 'subject' ? -1 : 1) ||
    a.sortOrder - b.sortOrder ||
    a.name.localeCompare(b.name))
}

/** A valid address part, or null. */
export function normaliseSubjectSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  return raw.length <= SUBJECT_LIMITS.slug && SLUG_PATTERN.test(raw) ? raw : null
}

/**
 * Addresses a new subject may not take: the ETICPA hubs have their own pages
 * (/study/eticpa…, EthioTax only, D318).
 */
export function isReservedSubjectSlug(slug: string): boolean {
  return slug.startsWith('eticpa')
}

// The combining accent marks (U+0300 to U+036F) left after NFKD splits a letter such as "é" into "e" and its mark.
const ACCENT_MARKS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, 'g')

/** The address the form suggests for a name: "Forensic Accounting & Fraud" → "forensic-accounting-and-fraud". */
export function suggestSubjectSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(ACCENT_MARKS, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SUBJECT_LIMITS.slug)
    .replace(/-+$/g, '')
}

/** One database row as a Subject, or null if any field is out of shape. */
export function subjectFromRow(row: unknown): Subject | null {
  if (typeof row !== 'object' || row === null) return null
  const r = row as Record<string, unknown>
  const slug = normaliseSubjectSlug(r.slug)
  if (!slug) return null
  if (r.kind !== 'subject' && r.kind !== 'exam-body') return null
  if (typeof r.name !== 'string' || r.name.length === 0) return null
  if (typeof r.description !== 'string') return null
  if (typeof r.sort_order !== 'number' || !Number.isInteger(r.sort_order)) return null
  if (typeof r.shown !== 'boolean' || typeof r.has_mock_exam !== 'boolean') return null
  if (typeof r.ai_rules !== 'string') return null
  return {
    slug,
    kind: r.kind,
    name: r.name,
    description: r.description,
    sortOrder: r.sort_order,
    shown: r.shown,
    hasMockExam: r.has_mock_exam,
    aiRules: r.ai_rules,
  }
}

/** The database columns of a Subject's editable fields. */
export const SUBJECT_COLUMNS = 'slug, kind, name, description, sort_order, shown, has_mock_exam, ai_rules'

// ── Checks for the admin screen and the admin route (the same rules) ─────────

export type SubjectProblem =
  | 'nameNeeded' | 'nameTooLong' | 'slugBad' | 'slugReserved' | 'kindBad'
  | 'descriptionTooLong' | 'orderBad' | 'aiRulesTooLong' | 'flagBad' | 'unexpectedField'

/** The editable fields, as the screen sends them. */
export interface SubjectFields {
  kind:        SubjectKind
  name:        string
  description: string
  sortOrder:   number
  shown:       boolean
  hasMockExam: boolean
  aiRules:     string
}

const EDIT_FIELDS = ['kind', 'name', 'description', 'sortOrder', 'shown', 'hasMockExam', 'aiRules'] as const

type Checked<T> = { ok: true; value: T } | { ok: false; problem: SubjectProblem }

function checkFields(r: Record<string, unknown>): Checked<SubjectFields> {
  if (typeof r.name !== 'string' || r.name.trim().length === 0) return { ok: false, problem: 'nameNeeded' }
  const name = r.name.trim().replace(/\s+/g, ' ')
  if (name.length > SUBJECT_LIMITS.name) return { ok: false, problem: 'nameTooLong' }
  if (r.kind !== 'subject' && r.kind !== 'exam-body') return { ok: false, problem: 'kindBad' }
  if (typeof r.description !== 'string') return { ok: false, problem: 'descriptionTooLong' }
  const description = r.description.trim().replace(/\s+/g, ' ')
  if (description.length > SUBJECT_LIMITS.description) return { ok: false, problem: 'descriptionTooLong' }
  if (typeof r.sortOrder !== 'number' || !Number.isInteger(r.sortOrder) ||
      r.sortOrder < SUBJECT_LIMITS.orderMin || r.sortOrder > SUBJECT_LIMITS.orderMax) return { ok: false, problem: 'orderBad' }
  if (typeof r.shown !== 'boolean' || typeof r.hasMockExam !== 'boolean') return { ok: false, problem: 'flagBad' }
  if (typeof r.aiRules !== 'string') return { ok: false, problem: 'aiRulesTooLong' }
  const aiRules = r.aiRules.replace(/\r\n/g, '\n').trim()
  if (aiRules.length > SUBJECT_LIMITS.aiRules) return { ok: false, problem: 'aiRulesTooLong' }
  // An exam body has no mock exam and no writing rules of its own: notes are never written for an exam body (D373).
  const examBody = r.kind === 'exam-body'
  return {
    ok: true,
    value: {
      kind: r.kind,
      name,
      description,
      sortOrder: r.sortOrder,
      shown: r.shown,
      hasMockExam: examBody ? false : r.hasMockExam,
      aiRules: examBody ? '' : aiRules,
    },
  }
}

function onlyFields(r: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(r).every(k => allowed.includes(k))
}

/** A new subject: the address plus every editable field. */
export function checkNewSubject(body: unknown): Checked<Subject> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, problem: 'unexpectedField' }
  const r = body as Record<string, unknown>
  if (!onlyFields(r, ['slug', ...EDIT_FIELDS])) return { ok: false, problem: 'unexpectedField' }
  const slug = normaliseSubjectSlug(r.slug)
  if (!slug) return { ok: false, problem: 'slugBad' }
  if (isReservedSubjectSlug(slug)) return { ok: false, problem: 'slugReserved' }
  const fields = checkFields(r)
  if (!fields.ok) return fields
  return { ok: true, value: { slug, ...fields.value } }
}

/** An edit: which subject (its fixed address and kind) and the new values of its other fields. The address and the kind never change. */
export function checkSubjectEdit(body: unknown): Checked<{ slug: string; fields: SubjectFields }> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, problem: 'unexpectedField' }
  const r = body as Record<string, unknown>
  if (!onlyFields(r, ['slug', ...EDIT_FIELDS])) return { ok: false, problem: 'unexpectedField' }
  const slug = normaliseSubjectSlug(r.slug)
  if (!slug) return { ok: false, problem: 'slugBad' }
  const fields = checkFields(r)
  if (!fields.ok) return fields
  return { ok: true, value: { slug, fields: fields.value } }
}

/**
 * The row values an edit writes: every editable field except the kind, which
 * is fixed once saved like the address (S-1b; the edit names the kind it
 * expects and changes nothing if the row's kind differs).
 */
export function subjectEditValues(fields: SubjectFields): Record<string, unknown> {
  return {
    name: fields.name,
    description: fields.description,
    sort_order: fields.sortOrder,
    shown: fields.shown,
    has_mock_exam: fields.hasMockExam,
    ai_rules: fields.aiRules,
  }
}

/** The row values written for a new subject. */
export function subjectRowValues(fields: SubjectFields): Record<string, unknown> {
  return {
    kind: fields.kind,
    name: fields.name,
    description: fields.description,
    sort_order: fields.sortOrder,
    shown: fields.shown,
    has_mock_exam: fields.hasMockExam,
    ai_rules: fields.aiRules,
  }
}
