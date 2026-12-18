// TP-1 (owner decisions D602-D607): the rules for study topics and exam
// papers. Pure: no database and no server-only import, so the admin screen
// and the server use the same rules.
//
// Every study note carries 1-3 topics and every practice set 1-2 (the
// columns articles.topics and question_sets.topics, migration 0047). A paper
// is a list of topics: its notes and practice are found from those topics, so
// no note is ever tagged to a paper. Topics live in study_topics (under a
// subject row of study_subjects), papers in qualification_papers (under an
// exam-body row). Both are added and edited in the admin "Subjects" screen;
// nothing is ever deleted (a topic or paper is hidden instead) and an address
// (slug) never changes once saved, so stored topic lists stay valid.

export interface Topic {
  /** The fixed address part. */
  slug:        string
  /** The subject (a kind 'subject' row of study_subjects) it sits under. Fixed once saved. */
  subjectSlug: string
  /** The display name; can be changed. */
  name:        string
  /** Place in its subject's list; 1 is first. */
  sortOrder:   number
  /** Offered in the editors' topic pickers. A hidden topic stays on the items that carry it. */
  shown:       boolean
}

export interface Paper {
  /** The fixed address part, for example "acca-fr". */
  slug:              string
  /** The qualification (a kind 'exam-body' row of study_subjects) it belongs to. Fixed once saved. */
  qualificationSlug: string
  /** The official short code ("FR"); '' when the body uses none. */
  code:              string
  name:              string
  /** One of the qualification's pathway stages. */
  stage:             string
  /** Place in its qualification's list; 1 is first. */
  sortOrder:         number
  /** Shown on the site. Papers that start later (D603) are saved hidden. */
  shown:             boolean
  /** The topics its official syllabus covers. */
  topics:            string[]
}

export const TOPIC_LIMITS = {
  topicSlug:   60,
  paperSlug:   80,
  name:        60,
  paperName:   100,
  stage:       80,
  paperTopics: 80,
  /** The most topics one study note carries. */
  noteTopics:  3,
  /** The most topics one practice set carries. */
  setTopics:   2,
  orderMin:    1,
  orderMax:    999,
} as const

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/
const CODE_PATTERN = /^[A-Z0-9]{0,8}$/
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1f\x7f]/

export const TOPIC_COLUMNS = 'slug, subject_slug, name, sort_order, shown'
export const PAPER_COLUMNS = 'slug, qualification_slug, code, name, stage, sort_order, shown, topics'

function isSlug(raw: unknown, max: number): raw is string {
  return typeof raw === 'string' && raw.length <= max && SLUG_PATTERN.test(raw)
}

function isOrder(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= TOPIC_LIMITS.orderMin && raw <= TOPIC_LIMITS.orderMax
}

/** Spaces tidied; null when empty, too long or holding a control character. */
function cleanText(raw: unknown, max: number, allowEmpty = false): string | null {
  if (typeof raw !== 'string' || CONTROL.test(raw)) return null
  const text = raw.trim().replace(/\s+/g, ' ')
  if ((!allowEmpty && text.length === 0) || text.length > max) return null
  return text
}

/**
 * A list of topic addresses as stored on a note, set or paper: every item a
 * valid address, repeats removed (first kept), at most `max`. null when the
 * value is not a list, an item is not a valid address, or there are too many.
 */
export function cleanTopicList(raw: unknown, max: number): string[] | null {
  if (!Array.isArray(raw)) return null
  const out: string[] = []
  for (const item of raw) {
    if (!isSlug(item, TOPIC_LIMITS.topicSlug)) return null
    if (!out.includes(item)) out.push(item)
  }
  return out.length <= max ? out : null
}

/** The address the form suggests for a topic name: "Leases & IFRS 16" -> "leases-and-ifrs-16". */
export function suggestTopicSlug(name: string): string {
  return slugOf(name, TOPIC_LIMITS.topicSlug)
}

/** The address of a new paper: its qualification, then its code (or its name when it has none): "acca-fr". */
export function suggestPaperSlug(qualificationSlug: string, code: string, name: string): string {
  return slugOf(`${qualificationSlug} ${code || name}`, TOPIC_LIMITS.paperSlug)
}

// The combining accent marks (U+0300 to U+036F) left after NFKD splits a letter such as "é" into "e" and its mark.
const ACCENT_MARKS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, 'g')

function slugOf(text: string, max: number): string {
  return text
    .normalize('NFKD')
    .replace(ACCENT_MARKS, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '')
}

/** Topics by subject order is the screen's work; here: by order, then by name. */
export function sortTopics<T extends Topic>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.subjectSlug.localeCompare(b.subjectSlug) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
}

export function sortPapers<T extends Paper>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.qualificationSlug.localeCompare(b.qualificationSlug) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
}

/** One database row as a Topic, or null if any field is out of shape. */
export function topicFromRow(row: unknown): Topic | null {
  if (typeof row !== 'object' || row === null) return null
  const r = row as Record<string, unknown>
  if (!isSlug(r.slug, TOPIC_LIMITS.topicSlug) || !isSlug(r.subject_slug, TOPIC_LIMITS.topicSlug)) return null
  if (typeof r.name !== 'string' || r.name.length === 0) return null
  if (typeof r.sort_order !== 'number' || !Number.isInteger(r.sort_order)) return null
  if (typeof r.shown !== 'boolean') return null
  return { slug: r.slug, subjectSlug: r.subject_slug, name: r.name, sortOrder: r.sort_order, shown: r.shown }
}

/** One database row as a Paper, or null if any field is out of shape. */
export function paperFromRow(row: unknown): Paper | null {
  if (typeof row !== 'object' || row === null) return null
  const r = row as Record<string, unknown>
  if (!isSlug(r.slug, TOPIC_LIMITS.paperSlug) || !isSlug(r.qualification_slug, TOPIC_LIMITS.topicSlug)) return null
  if (typeof r.code !== 'string' || typeof r.name !== 'string' || r.name.length === 0 || typeof r.stage !== 'string') return null
  if (typeof r.sort_order !== 'number' || !Number.isInteger(r.sort_order)) return null
  if (typeof r.shown !== 'boolean') return null
  const topics = cleanTopicList(r.topics, TOPIC_LIMITS.paperTopics)
  if (!topics) return null
  return { slug: r.slug, qualificationSlug: r.qualification_slug, code: r.code, name: r.name, stage: r.stage, sortOrder: r.sort_order, shown: r.shown, topics }
}

// ── Checks for the admin screen and the admin route (the same rules) ─────────

export type TopicProblem =
  | 'unexpectedField' | 'slugBad' | 'subjectBad' | 'qualificationBad' | 'nameNeeded' | 'nameTooLong'
  | 'orderBad' | 'flagBad' | 'codeBad' | 'stageBad' | 'topicsBad'

type Checked<T> = { ok: true; value: T } | { ok: false; problem: TopicProblem }

function onlyFields(body: unknown, allowed: readonly string[]): body is Record<string, unknown> {
  return typeof body === 'object' && body !== null && !Array.isArray(body) && Object.keys(body).every(k => allowed.includes(k))
}

export interface TopicFields { name: string; sortOrder: number; shown: boolean }

function checkTopicFields(r: Record<string, unknown>): Checked<TopicFields> {
  if (typeof r.name !== 'string' || r.name.trim().length === 0) return { ok: false, problem: 'nameNeeded' }
  const name = cleanText(r.name, TOPIC_LIMITS.name)
  if (name === null) return { ok: false, problem: 'nameTooLong' }
  if (!isOrder(r.sortOrder)) return { ok: false, problem: 'orderBad' }
  if (typeof r.shown !== 'boolean') return { ok: false, problem: 'flagBad' }
  return { ok: true, value: { name, sortOrder: r.sortOrder, shown: r.shown } }
}

/** A new topic: its address, its subject and every editable field. */
export function checkNewTopic(body: unknown): Checked<Topic> {
  if (!onlyFields(body, ['slug', 'subjectSlug', 'name', 'sortOrder', 'shown'])) return { ok: false, problem: 'unexpectedField' }
  if (!isSlug(body.slug, TOPIC_LIMITS.topicSlug)) return { ok: false, problem: 'slugBad' }
  if (!isSlug(body.subjectSlug, TOPIC_LIMITS.topicSlug)) return { ok: false, problem: 'subjectBad' }
  const fields = checkTopicFields(body)
  if (!fields.ok) return fields
  return { ok: true, value: { slug: body.slug, subjectSlug: body.subjectSlug, ...fields.value } }
}

/** An edit: which topic (its fixed address) and the new values. The address and the subject never change. */
export function checkTopicEdit(body: unknown): Checked<{ slug: string; fields: TopicFields }> {
  if (!onlyFields(body, ['slug', 'name', 'sortOrder', 'shown'])) return { ok: false, problem: 'unexpectedField' }
  if (!isSlug(body.slug, TOPIC_LIMITS.topicSlug)) return { ok: false, problem: 'slugBad' }
  const fields = checkTopicFields(body)
  if (!fields.ok) return fields
  return { ok: true, value: { slug: body.slug, fields: fields.value } }
}

export interface PaperFields { code: string; name: string; stage: string; sortOrder: number; shown: boolean; topics: string[] }

function checkPaperFields(r: Record<string, unknown>): Checked<PaperFields> {
  if (typeof r.code !== 'string') return { ok: false, problem: 'codeBad' }
  const code = r.code.trim().toUpperCase()
  if (!CODE_PATTERN.test(code)) return { ok: false, problem: 'codeBad' }
  if (typeof r.name !== 'string' || r.name.trim().length === 0) return { ok: false, problem: 'nameNeeded' }
  const name = cleanText(r.name, TOPIC_LIMITS.paperName)
  if (name === null) return { ok: false, problem: 'nameTooLong' }
  const stage = cleanText(r.stage, TOPIC_LIMITS.stage, true)
  if (stage === null) return { ok: false, problem: 'stageBad' }
  if (!isOrder(r.sortOrder)) return { ok: false, problem: 'orderBad' }
  if (typeof r.shown !== 'boolean') return { ok: false, problem: 'flagBad' }
  const topics = cleanTopicList(r.topics, TOPIC_LIMITS.paperTopics)
  if (!topics) return { ok: false, problem: 'topicsBad' }
  return { ok: true, value: { code, name, stage, sortOrder: r.sortOrder, shown: r.shown, topics } }
}

const PAPER_EDIT_FIELDS = ['slug', 'code', 'name', 'stage', 'sortOrder', 'shown', 'topics'] as const

/** A new paper: its address, its qualification and every editable field. */
export function checkNewPaper(body: unknown): Checked<Paper> {
  if (!onlyFields(body, [...PAPER_EDIT_FIELDS, 'qualificationSlug'])) return { ok: false, problem: 'unexpectedField' }
  if (!isSlug(body.slug, TOPIC_LIMITS.paperSlug)) return { ok: false, problem: 'slugBad' }
  if (!isSlug(body.qualificationSlug, TOPIC_LIMITS.topicSlug)) return { ok: false, problem: 'qualificationBad' }
  const fields = checkPaperFields(body)
  if (!fields.ok) return fields
  return { ok: true, value: { slug: body.slug, qualificationSlug: body.qualificationSlug, ...fields.value } }
}

/** An edit: which paper (its fixed address) and the new values. The address and the qualification never change. */
export function checkPaperEdit(body: unknown): Checked<{ slug: string; fields: PaperFields }> {
  if (!onlyFields(body, PAPER_EDIT_FIELDS)) return { ok: false, problem: 'unexpectedField' }
  if (!isSlug(body.slug, TOPIC_LIMITS.paperSlug)) return { ok: false, problem: 'slugBad' }
  const fields = checkPaperFields(body)
  if (!fields.ok) return fields
  return { ok: true, value: { slug: body.slug, fields: fields.value } }
}

export function topicEditValues(f: TopicFields): Record<string, unknown> {
  return { name: f.name, sort_order: f.sortOrder, shown: f.shown }
}

export function paperEditValues(f: PaperFields): Record<string, unknown> {
  return { code: f.code, name: f.name, stage: f.stage, sort_order: f.sortOrder, shown: f.shown, topics: f.topics }
}
