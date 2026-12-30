// The "Explain a question" tab's logic (E4b-2, D401): the shapes the server
// answers, the exact request bodies, and the rules for when each button
// works. No visible text lives here (WORDING), and nothing is kept.
import type { Block } from '@/lib/content-engine/types'
import type { CardView, LevelId } from './view'

export interface ExplainQuestion {
  id: string
  number: number
  text: string
  options: string[]
  correctIndex: number | null
  suitable: boolean
  explainedPath: string | null
}

export interface ExplainSet {
  contentId: string
  title: string
  slug: string
  home: string
  defaultLevel: LevelId
  needsValidAsAt: boolean
  problem: string | null
  questions: ExplainQuestion[]
}

export interface ExplainerPreviewView { title: string; summary: string; blocks: Block[] }

export interface ExplainCheckResult {
  card: CardView
  preview: ExplainerPreviewView | null
  ready: boolean
  publishProblem: string | null
}

export type ExplainAnswer = { door: 'copy' | 'generate'; answer: string }

export interface ExplainChoices { questionId: string; level: LevelId; validAsAt?: string }

/** The choices sent to the server: the date only when the set's note needs one. */
export function explainChoicesOf(set: ExplainSet, questionId: string, level: LevelId, validAsAt: string): ExplainChoices {
  return { questionId, level, ...(set.needsValidAsAt ? { validAsAt } : {}) }
}

/** A question can be chosen when it is suitable, not yet explained, and its set has a study note. */
export function canExplain(set: ExplainSet, q: ExplainQuestion): boolean {
  return set.problem === null && q.suitable && q.explainedPath === null
}

/** The prompt can be asked for once a question is chosen and, if needed, a date is given. */
export function choicesReady(set: ExplainSet | null, questionId: string | null, validAsAt: string): boolean {
  if (!set || !questionId) return false
  return !set.needsValidAsAt || /^\d{4}-\d{2}-\d{2}$/.test(validAsAt)
}

export const explainBodies = {
  findSet: (typed: string) => ({ mode: 'find-set', set: typed }),
  prompt: (c: ExplainChoices) => ({ mode: 'explainer', ...c }),
  check: (c: ExplainChoices, a: ExplainAnswer) => ({ mode: 'explainer', ...c, door: a.door, answer: a.answer }),
  generate: (c: ExplainChoices) => ({ kind: 'explainer', ...c }),
  publish: (c: ExplainChoices, a: ExplainAnswer) => ({ ...c, door: a.door, answer: a.answer }),
}

export interface ExplainState { busy: boolean; answer: string; result: ExplainCheckResult | null; checked: ExplainAnswer | null }

/** Publish works only for the output that was checked, while it is still in the box, and only when the check said ready. */
export function canPublishExplainer(s: ExplainState): boolean {
  if (s.busy || !s.result || !s.checked || !s.result.ready) return false
  return s.checked.door === 'generate' || s.checked.answer === s.answer
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The find-set answer: one set, or a list of matches to choose from; null when the shape is wrong. */
export function foundSetOf(body: unknown): { set: ExplainSet } | { matches: { contentId: string; title: string }[]; more: boolean } | null {
  if (!isRecord(body)) return null
  if (Array.isArray(body.matches)) {
    const matches = body.matches.filter((m): m is { contentId: string; title: string } => isRecord(m) && typeof m.contentId === 'string' && typeof m.title === 'string')
    return matches.length > 0 ? { matches, more: body.more === true } : null
  }
  const set = body.set
  if (!isRecord(set) || typeof set.contentId !== 'string' || typeof set.title !== 'string' || !Array.isArray(set.questions)) return null
  return { set: set as unknown as ExplainSet }
}

/** The publish answer: the page's address and home, or null. */
export function publishedExplainerOf(body: unknown): { path: string; home: string } | null {
  if (!isRecord(body) || typeof body.path !== 'string' || !body.path.startsWith('/practice-questions/') || typeof body.home !== 'string') return null
  return { path: body.path, home: body.home }
}

/** The set after a publish: the question now carries its page's address. */
export function markExplained(set: ExplainSet, questionId: string, path: string): ExplainSet {
  return { ...set, questions: set.questions.map(q => (q.id === questionId ? { ...q, explainedPath: path } : q)) }
}

/** The first characters of a question for the list (whole words, at most 160 characters). */
export function shortText(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}
