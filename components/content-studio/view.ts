// Helpers of the Content Studio screen: the state rules, the request bodies
// (the exact shapes the server reads), the display splits and the two small
// browser helpers (an answer's error, copying). Runs in the browser; imports
// only the wording, types and the pure Subjects-list rules.
import type { ContentWaiting } from '@/lib/content-waiting'
import type { AdminResponse } from '@/lib/admin-fetch'
import { WORDING } from '@/lib/content-studio/wording'
import type { PublishPayload } from '@/lib/content-studio/publish'
import { addedLevelOptions } from '@/lib/content-studio/qualification-levels'
import type { Subject } from '@/lib/subjects-rules'

/** A level: one of today's six, or (QF-4c) the address of a qualification added in the admin Subjects list. */
export type LevelId = string

/** The level choices: today's six, then the qualifications added in the Subjects list ("<name> level"; none while the list loads). */
export function levelChoices(subjects: readonly Subject[] | null): { id: string; label: string }[] {
  return [...WORDING.levelOptions, ...addedLevelOptions(subjects ?? [])]
}
export type Count = 10 | 20 | 25

export interface PlanRow { contentId: string; title: string; subjectTitle: string }
export interface PlanSubject { slug: string; title: string; poolSize: number; notesWithoutSet: number }
export interface PlanView {
  subjects: PlanSubject[]
  queue1: PlanRow[]
  queue1Total: number
  queue2: PlanRow[]
  queue2Total: number
  eticpaMissing: { level: string; module: string; title: string }[]
  /** The next step of every course, news item and film in the making (PG1); null where it could not be read. */
  waiting: ContentWaiting
}

export interface NoteInfo {
  contentId: string
  title: string
  subjectTitle: string
  moduleLabel: string
  defaultLevel: LevelId
  needsValidAsAt: boolean
  setTitle: string | null
  setMessage: string | null
  /** The study note's home site, which its practice set takes (D396). */
  home: string
}

export interface Choices { noteId: string; level: LevelId; questionCount: Count; validAsAt?: string }

export interface Problem { message: string; path?: string }
export interface CardView {
  ok: boolean
  score: number
  problems: Problem[]
  warnings: Problem[]
  notChecked: string[]
}
export interface PreviewQuestion { questionText: string; options: string[]; correctIndex: number; explanation: string }
export interface CheckResult {
  card: CardView
  preview: PreviewQuestion[] | null
  publish: PublishPayload | null
  publishProblem: string | null
  /** The note or the rules changed after the questions were written (the server says so). */
  textMoved?: boolean
}

/** The answer a check was made from: pasted (Door 1) or the steps' answers (Door 2). */
export type Answer = { door: 'copy'; answer: string } | { door: 'generate'; parts: string[] }

export interface MakeState {
  note: NoteInfo | null
  busy: boolean
  answer: string
  result: CheckResult | null
  /** The answer the result was checked from. */
  checked: Answer | null
}

// ── State rules ──────────────────────────────────────────────────────────────

/** A note that is found and has no set yet: the make steps are open. */
export function canMake(note: NoteInfo | null): boolean {
  return note !== null && note.setMessage === null
}

export function canCheck(s: MakeState): boolean {
  return canMake(s.note) && !s.busy
}

/** Only the last check's payload, only while the answer it came from is unchanged. */
export function canPublish(s: MakeState): boolean {
  if (!canMake(s.note) || s.busy || !s.result || !s.result.publish || !s.checked) return false
  return s.checked.door === 'generate' || s.checked.answer === s.answer
}

/** What any change of note, level, count or date clears. */
export function clearOnChange() {
  return {
    answer: '',
    result: null,
    checked: null,
    reviewNotes: null,
    reviewPaste: '',
    message: null,
    published: null,
  } as const
}

// ── Display ──────────────────────────────────────────────────────────────────

export function foundLine(note: NoteInfo): string {
  return WORDING.found(note.title, note.subjectTitle, note.moduleLabel)
}

export function cardLines(card: CardView) {
  return {
    score: WORDING.score(card.score),
    verdict: card.ok ? WORDING.ready : WORDING.notReady,
    problemsTitle: WORDING.problems(card.problems.length),
    problems: card.problems.map(p => p.message),
    warningsTitle: WORDING.warnings(card.warnings.length),
    warnings: card.warnings.map(p => p.message),
    notChecked: card.notChecked,
  }
}

/** Today in London, written YYYY-MM-DD. */
export function londonToday(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function planUrl(apiBase: string, group?: 1 | 2, offset?: number): string {
  return group === undefined ? `${apiBase}/plan` : `${apiBase}/plan?group=${group}&offset=${offset ?? 0}`
}

/** The address of one page of a search of the whole plan. */
export function planSearchUrl(apiBase: string, q: string, offset: number): string {
  return `${apiBase}/plan?q=${encodeURIComponent(q.trim())}&offset=${offset}`
}

/** P-2 (D434): one item a Content Studio search found. Explain's set list sends contentId and title only. */
export interface FoundItem { contentId: string; title: string; kind?: 'note' | 'set' | 'lesson'; subjectTitle?: string }

/** P-2: a typed study note ID (AB-ART-<digits>) goes straight to the tab's own Find; anything else is searched first. */
export function isNoteId(typed: string): boolean {
  return /^AB-ART-[0-9]{1,10}$/i.test(typed.trim())
}

/** A whole day, as a date box gives it; an emptied box gives ''. */
export const isDay = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text)

/** P-2: the request body of a search. */
export function searchBody(what: string, kinds: 'notes' | 'notes-and-sets' | 'notes-and-lessons') {
  return { mode: 'search', what: what.trim(), kinds }
}

/** One search of the plan as the screen holds it: the words searched, the rows so far and how many match. */
export interface PlanSearch { q: string; rows: PlanRow[]; total: number }

// ── Request bodies (the exact shapes of the server) ──────────────────────────

export function choicesOf(note: NoteInfo, level: LevelId, questionCount: Count, validAsAt: string): Choices {
  return { noteId: note.contentId, level, questionCount, ...(note.needsValidAsAt ? { validAsAt } : {}) }
}

export const bodies = {
  find: (noteId: string) => ({ mode: 'find', noteId }),
  prompt: (c: Choices) => ({ mode: 'questions', ...c }),
  checkCopy: (c: Choices, answer: string) => ({ mode: 'questions', ...c, door: 'copy', answer }),
  checkGenerate: (c: Choices, parts: string[], basis: string) => ({ mode: 'questions', ...c, door: 'generate', parts, basis }),
  generateStep: (c: Choices, step: number, earlier: string[], basis: string) => ({ kind: 'questions', ...c, step, earlier, basis }),
  reviewPrompt: (c: Choices, a: Answer) => ({ mode: 'review', ...c, ...answerField(a) }),
  reviewGenerate: (c: Choices, a: Answer) => ({ kind: 'review', ...c, ...answerField(a) }),
  reviewCheck: (reviewAnswer: string) => ({ mode: 'review', reviewAnswer }),
  publish: (p: PublishPayload) => ({ bundle: p.bundle, articleSlug: p.articleSlug, registry: p.registry }),
}

function answerField(a: Answer): { answer: string } | { parts: string[] } {
  return a.door === 'copy' ? { answer: a.answer } : { parts: a.parts }
}

export function jsonPost(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

// ── Reading answers from the server ──────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The published set's id and question count from the publish route's answer, or null. */
export function publishedOf(body: unknown): { contentId: string; questionCount: number; linkWarning: string | null } | null {
  if (!isRecord(body) || typeof body.contentId !== 'string' || typeof body.questionCount !== 'number') return null
  return { contentId: body.contentId, questionCount: body.questionCount, linkWarning: typeof body.linkWarning === 'string' ? body.linkWarning : null }
}

export function errorOf(body: unknown, fallback: string): string {
  return isRecord(body) && typeof body.error === 'string' && body.error ? body.error : fallback
}

/** A failed answer's own message, or the plain "something went wrong". */
export async function failure(res: AdminResponse): Promise<string> {
  const body: unknown = await res.json()
  const message = errorOf(body, WORDING.somethingWrong)
  return /^Request failed/.test(message) ? WORDING.somethingWrong : message
}

/** What to say when a press of Publish brought no success (CS9): the server's own sentence; without one nobody knows whether it was done. */
export async function publishFailure(res: AdminResponse): Promise<string> {
  return res.said ? errorOf(await res.json(), WORDING.publishUnsure) : WORDING.publishUnsure
}

/** Why "Generate here" gave nothing: the server's own sentence (cut off, declined, no key, a changed note), or the plain one when the words are the platform's and not the route's. */
export async function generateFailure(res: AdminResponse): Promise<string> {
  return res.said ? errorOf(await res.json(), WORDING.aiFailed) : WORDING.aiFailed
}

/** What becomes of an answer the AI made here when its CHECK was not made: kept while the check may yet be made (signed out, or the server failed), dropped when the server refuses that very answer. A pasted answer stands in its own box. */
export function afterFailedCheck(res: Pick<AdminResponse, 'signedOut' | 'status'>, door: 'copy' | 'generate'): 'keep' | 'drop' | 'none' {
  if (door !== 'generate') return 'none'
  // 400, 409 and 422 speak of the answer or of what it was made from; every other refusal (signed out, too many calls, a note not found just now, the server) may be gone at the next press.
  return !res.signedOut && [400, 409, 422].includes(res.status) ? 'drop' : 'keep'
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
