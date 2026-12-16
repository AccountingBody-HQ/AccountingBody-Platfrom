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

// QF-1 (D516, D518): an exam body (qualification) also carries its market, its
// full name, the stages of its pathway and its badge colour, all set in the
// admin Subjects screen, so a qualification from any market is added with no
// code change. A subject leaves them empty.

/** The markets a qualification belongs to; '' for a subject. */
export const MARKETS = ['uk-international', 'us', 'canada', 'australia-nz'] as const
export type Market = typeof MARKETS[number]

/** The badge colours an exam body can take (the site's existing badge pairs); '' is the navy look. */
export const BADGE_COLOURS = ['blue', 'sky', 'teal', 'red', 'green', 'purple', 'amber'] as const
export type BadgeColour = typeof BADGE_COLOURS[number]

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
  /** Its own AI writing rules; empty keeps the built-in rules (the general rules for a new subject or an added qualification). A built-in qualification has none (QF-4d). */
  aiRules:     string
  /** Exam body only: its market; '' for a subject. */
  market:      Market | ''
  /** Exam body only: the body's full name ("Association of Chartered Certified Accountants"); '' for a subject. */
  fullName:    string
  /** Exam body only: the stages of the qualification, in order (the home page and study pathway); [] for a subject. */
  pathway:     string[]
  /** Exam body only: its badge colour; '' is the navy look. */
  colour:      BadgeColour | ''
}

export const SUBJECT_LIMITS = {
  slug:        60,
  name:        60,
  description: 300,
  aiRules:     20000,
  fullName:    120,
  stage:       80,
  stages:      8,
  orderMin:    1,
  orderMax:    999,
} as const

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

// The study hub's order; names and descriptions exactly as app/study/[category]/page.tsx
// wrote them before S-1; has a mock exam = lib/mock-exam-subjects.ts. Same rows as
// migrations/0042_study_subjects.sql (a test keeps the two the same).
export const BUILT_IN_SUBJECTS: readonly Subject[] = [
  { slug: 'financial-accounting',  kind: 'subject',   name: 'Financial Accounting',  description: 'Financial statements, bookkeeping, accounting standards and reporting practices.',             sortOrder: 1,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'financial-management',  kind: 'subject',   name: 'Financial Management',  description: 'Investment strategies, corporate finance, risk analysis and financial markets.',                sortOrder: 2,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'management-accounting', kind: 'subject',   name: 'Management Accounting', description: 'Budgeting, cost analysis, performance measurement and decision-making techniques.',            sortOrder: 3,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'financial-market',      kind: 'subject',   name: 'Financial Market',      description: 'Stocks, bonds, derivatives and investment instruments that shape the global economy.',         sortOrder: 4,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'business-management',   kind: 'subject',   name: 'Business Management',   description: 'Organisational structures, strategy, operations and leadership for growing businesses.',       sortOrder: 5,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'audit-assurance',       kind: 'subject',   name: 'Audit and Assurance',   description: 'Audit procedures, internal controls, risk assessment and financial reporting assurance.',      sortOrder: 6,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'taxation',              kind: 'subject',   name: 'Tax',                   description: 'Tax principles, compliance requirements and how taxation impacts financial decisions.',         sortOrder: 7,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'economics',             kind: 'subject',   name: 'Economics',             description: 'Macroeconomics, microeconomics, inflation and global policies that impact financial systems.',  sortOrder: 8,  shown: true, hasMockExam: true,  aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'mock-exams',            kind: 'subject',   name: 'Mock Exams',            description: 'Full exam simulations to test your knowledge and build exam confidence.',                     sortOrder: 9,  shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'cryptocurrency',        kind: 'subject',   name: 'Cryptocurrency',        description: 'Blockchain fundamentals, Bitcoin, Ethereum and the impact of crypto on modern finance.',       sortOrder: 10, shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'tools-templates',       kind: 'subject',   name: 'Tools and Templates',   description: 'Practical calculators, templates and downloadable tools to support your studies.',            sortOrder: 11, shown: true, hasMockExam: false, aiRules: '', market: '', fullName: '', pathway: [], colour: '' },
  { slug: 'acca',                  kind: 'exam-body', name: 'ACCA',                  description: 'Association of Chartered Certified Accountants — all 13 papers.',                              sortOrder: 1,  shown: true, hasMockExam: false, aiRules: '', market: 'uk-international', fullName: 'Association of Chartered Certified Accountants', pathway: ['Applied Knowledge', 'Applied Skills', 'Strategic Professional'], colour: 'blue' },
  { slug: 'cima',                  kind: 'exam-body', name: 'CIMA',                  description: 'Chartered Institute of Management Accountants full pathway.',                                  sortOrder: 2,  shown: true, hasMockExam: false, aiRules: '', market: 'uk-international', fullName: 'Chartered Institute of Management Accountants', pathway: ['Operational level', 'Management level', 'Strategic level'], colour: 'sky' },
  { slug: 'icaew',                 kind: 'exam-body', name: 'ICAEW',                 description: 'Institute of Chartered Accountants — ACA qualification pathway.',                              sortOrder: 3,  shown: true, hasMockExam: false, aiRules: '', market: 'uk-international', fullName: 'Institute of Chartered Accountants in England and Wales', pathway: ['Certificate Level', 'Professional Level', 'Advanced Level'], colour: 'red' },
  { slug: 'aat',                   kind: 'exam-body', name: 'AAT',                   description: 'Association of Accounting Technicians — Levels 2 to 4.',                                       sortOrder: 4,  shown: true, hasMockExam: false, aiRules: '', market: 'uk-international', fullName: 'Association of Accounting Technicians', pathway: ['Level 2 Foundation', 'Level 3 Advanced', 'Level 4 Professional'], colour: 'teal' },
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
  // The qualification fields (QF-1, migration 0044). Out of shape → the row is left out.
  const market = r.market ?? ''
  if (market !== '' && !(MARKETS as readonly unknown[]).includes(market)) return null
  const fullName = r.full_name ?? ''
  if (typeof fullName !== 'string') return null
  const pathway = r.pathway ?? []
  if (!Array.isArray(pathway) || !pathway.every(x => typeof x === 'string')) return null
  const colour = r.badge_colour ?? ''
  if (colour !== '' && !(BADGE_COLOURS as readonly unknown[]).includes(colour)) return null
  return {
    slug,
    kind: r.kind,
    name: r.name,
    description: r.description,
    sortOrder: r.sort_order,
    shown: r.shown,
    hasMockExam: r.has_mock_exam,
    aiRules: r.ai_rules,
    market: market as Market | '',
    fullName,
    pathway: pathway as string[],
    colour: colour as BadgeColour | '',
  }
}

/** The database columns of a Subject's editable fields. */
export const SUBJECT_COLUMNS = 'slug, kind, name, description, sort_order, shown, has_mock_exam, ai_rules, market, full_name, pathway, badge_colour'

// ── Checks for the admin screen and the admin route (the same rules) ─────────

export type SubjectProblem =
  | 'nameNeeded' | 'nameTooLong' | 'slugBad' | 'slugReserved' | 'kindBad'
  | 'descriptionTooLong' | 'orderBad' | 'aiRulesTooLong' | 'flagBad' | 'unexpectedField'
  | 'marketNeeded' | 'fullNameTooLong' | 'pathwayBad' | 'colourBad'

/** The editable fields, as the screen sends them. */
export interface SubjectFields {
  kind:        SubjectKind
  name:        string
  description: string
  sortOrder:   number
  shown:       boolean
  hasMockExam: boolean
  aiRules:     string
  market:      Market | ''
  fullName:    string
  pathway:     string[]
  colour:      BadgeColour | ''
}

const EDIT_FIELDS = ['kind', 'name', 'description', 'sortOrder', 'shown', 'hasMockExam', 'aiRules', 'market', 'fullName', 'pathway', 'colour'] as const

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
  // An exam body has no mock exam. Its writing rules are kept only for a qualification added in this list (QF-4d):
  // the Content Studio writes at an added qualification's level with them (QF-4c, D554); the built-in levels use
  // their own rules, so a built-in qualification keeps none (checkNewSubject / checkSubjectEdit).
  const examBody = r.kind === 'exam-body'
  // The qualification fields (QF-1): an exam body needs its market; a subject has none of them.
  let market: Market | '' = ''
  let fullName = ''
  let pathway: string[] = []
  let colour: BadgeColour | '' = ''
  if (examBody) {
    if (!(MARKETS as readonly unknown[]).includes(r.market)) return { ok: false, problem: 'marketNeeded' }
    market = r.market as Market
    if (typeof r.fullName !== 'string') return { ok: false, problem: 'fullNameTooLong' }
    fullName = r.fullName.trim().replace(/\s+/g, ' ')
    if (fullName.length > SUBJECT_LIMITS.fullName) return { ok: false, problem: 'fullNameTooLong' }
    if (!Array.isArray(r.pathway) || !r.pathway.every(x => typeof x === 'string')) return { ok: false, problem: 'pathwayBad' }
    pathway = (r.pathway as string[]).map(x => x.trim().replace(/\s+/g, ' ')).filter(x => x.length > 0)
    // eslint-disable-next-line no-control-regex
    if (pathway.length > SUBJECT_LIMITS.stages || pathway.some(x => x.length > SUBJECT_LIMITS.stage || /[\x00-\x1f\x7f]/.test(x))) return { ok: false, problem: 'pathwayBad' }
    if (r.colour !== '' && !(BADGE_COLOURS as readonly unknown[]).includes(r.colour)) return { ok: false, problem: 'colourBad' }
    colour = r.colour as BadgeColour | ''
  }
  return {
    ok: true,
    value: {
      kind: r.kind,
      name,
      description,
      sortOrder: r.sortOrder,
      shown: r.shown,
      hasMockExam: examBody ? false : r.hasMockExam,
      aiRules,
      market,
      fullName,
      pathway,
      colour,
    },
  }
}

// The rows built into the code (the four qualifications and the eleven subjects): the Content Studio writes at the
// four qualifications' levels with its own rules.
const BUILT_IN_SLUGS: ReadonlySet<string> = new Set(BUILT_IN_SUBJECTS.map(s => s.slug))

/**
 * LE-1 (D566): the one rule for an added qualification's address, shared by the admin Subjects form
 * (hasOwnWritingRules) and the Content Studio levels (lib/content-studio/qualification-levels.ts): not a row built
 * into the code, not an ETICPA address (isReservedSubjectSlug) and not the engine's reserved word 'qualification'.
 */
export function isAddedQualificationSlug(slug: string): boolean {
  return !BUILT_IN_SLUGS.has(slug) && !isReservedSubjectSlug(slug) && slug !== 'qualification'
}

/**
 * QF-4d: does this row keep AI writing rules of its own? Every subject does; a qualification only when it was
 * added in the list (not ACCA, CIMA, ICAEW or AAT, and not the engine's reserved word 'qualification'): the
 * Content Studio writes at an added qualification's level with them (QF-4c). The admin form shows the box
 * exactly when this is true.
 */
export function hasOwnWritingRules(kind: SubjectKind, slug: string): boolean {
  if (kind === 'subject') return true
  return isAddedQualificationSlug(slug)
}

function withOwnRulesOnly(slug: string, fields: SubjectFields): SubjectFields {
  return hasOwnWritingRules(fields.kind, slug) ? fields : { ...fields, aiRules: '' }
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
  return { ok: true, value: { slug, ...withOwnRulesOnly(slug, fields.value) } }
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
  return { ok: true, value: { slug, fields: withOwnRulesOnly(slug, fields.value) } }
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
    market: fields.market,
    full_name: fields.fullName,
    pathway: fields.pathway,
    badge_colour: fields.colour,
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
    market: fields.market,
    full_name: fields.fullName,
    pathway: fields.pathway,
    badge_colour: fields.colour,
  }
}
