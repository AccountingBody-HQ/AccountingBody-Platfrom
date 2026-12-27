// Pure helpers of the planner's stage 5, the assessments (release B3b): the request bodies (the exact shapes the
// server reads) and what a server answer holds. Runs in the browser; nothing here asks the server or keeps
// anything on the device.
import { ASSESSMENTS_WORDING as W } from '@/lib/course-assessments/wording'
import { dayWords } from './lessons-view'

export type ItemState = 'waiting' | 'ready' | 'made' | 'published'
export interface ItemRow { key: string; kind: string; title: string; outcomes: number; state: ItemState; missing: string[]; questions: number; score: number; old: boolean; /** Why a press would not start it ('' when it would): the server's sentence. */ blocked: string }
export interface AssessmentsView {
  version: number
  items: ItemRow[]
  made: number
  /** How many draft items "Take all the assessments away" would delete, and how many of them were made from an earlier design. */
  drafts: number
  earlier: number
  /** An item that is being made and can be continued: its record, its key, and whether the platform's AI will be asked again for it (and why not). */
  making: { job: string; key: string; problems: string[]; waits: boolean; why: string } | null
  spent: boolean
  limit: number
  used: number
  /** Records of a making that could not be read (their requests are not in `used`). */
  unread: number
  costMissing: boolean
  stale: boolean
  staleCost: string
  /** The date a tax item will state, as words ("30 November 2026"); '' for any other course. */
  date: string
  estimates: { one: string; most: string }
}
export interface ItemQuestion { text: string; options: string[]; correct: number | null; explanation: string; modelAnswer: string; markingPoints: string[]; lesson: string; outcome: string; points: number }
export interface ItemText { key: string; kind: string; title: string; exhibit: { title: string; paragraphs: string[] } | null; questions: ItemQuestion[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : [])
const whole = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0)
const STATES: readonly ItemState[] = ['waiting', 'ready', 'made', 'published']

export const assessmentBodies = {
  start: (courseId: string, key: string, again = false) => (again ? { courseId, action: 'start', key, again: true } : { courseId, action: 'start', key }),
  step: (courseId: string, job: string) => ({ courseId, action: 'step', job }),
  prompt: (courseId: string, job: string) => ({ courseId, action: 'prompt', job }),
  answer: (courseId: string, job: string, answer: string) => ({ courseId, action: 'answer', job, text: answer }),
  cancel: (courseId: string, job: string) => ({ courseId, action: 'cancel', job }),
  remove: (courseId: string, key: string) => ({ courseId, action: 'remove', key }),
  clear: (courseId: string, drafts: number) => ({ courseId, action: 'clear', drafts }),
}

export function assessmentErrorOf(body: unknown): string {
  const message = isRecord(body) ? text(body.error) : ''
  return message === '' || /^Request failed/.test(message) ? W.somethingWrong : message
}

/** The stage's state as the server gave it; null when the answer is not one (no approved design yet, or an error). An item in a state the screen does not know waits. */
export function assessmentsOf(body: unknown): AssessmentsView | null {
  if (!isRecord(body) || !Array.isArray(body.items) || typeof body.version !== 'number') return null
  const estimates = isRecord(body.estimates) ? body.estimates : {}
  const making = isRecord(body.making) && text(body.making.job) !== '' ? { job: text(body.making.job), key: text(body.making.key), problems: texts(body.making.problems), waits: body.making.waits === true, why: text(body.making.why) } : null
  const items = records(body.items).map(i => ({
    key: text(i.key), kind: text(i.kind), title: text(i.title), outcomes: whole(i.outcomes), state: (STATES.includes(i.state as ItemState) ? i.state : 'waiting') as ItemState,
    missing: texts(i.missing), questions: whole(i.questions), score: whole(i.score), old: i.old === true, blocked: text(i.blocked),
  }))
  return {
    version: body.version, items, made: whole(body.made), drafts: whole(body.drafts), earlier: whole(body.earlier), making, spent: body.spent === true, limit: whole(body.limit), used: whole(body.used),
    unread: whole(body.unread), costMissing: body.costMissing === true, stale: body.stale === true, staleCost: text(body.staleCost), date: dayWords(text(body.date)),
    estimates: { one: text(estimates.one), most: text(estimates.most) },
  }
}

/** The first item that can be made now (null when none can): the one the outside way starts when no item is in hand. */
export function nextItem(view: AssessmentsView): ItemRow | null {
  return view.items.find(i => i.state === 'ready' && i.blocked === '') ?? null
}

/** Why a button of this row is off ('' when nothing stops the item). That the design's requests are used is said once, above the list. */
export function offWhy(view: AssessmentsView, item: ItemRow): string {
  if (item.state !== 'ready' && item.state !== 'made') return ''
  void view
  return item.blocked
}

/** What a row says of its item, in the tool's words. */
export function rowWords(item: ItemRow): string {
  if (item.state === 'published') return W.statePublished
  if (item.state === 'made') return W.stateMade(item.questions, item.score)
  return item.state === 'ready' ? (item.blocked === '' ? W.stateReady : item.blocked === W.blockedUnread ? W.stateBlockedFor : W.stateBlocked) : W.stateWaiting(item.missing)
}

export type AssessmentAnswer =
  | { kind: 'saved'; questions: number; score: number; warnings: string[] }
  /** Not accepted, and the same call may be made again (the platform's AI is asked again, or another answer pasted). */
  | { kind: 'again'; problems: string[] }
  /** Nothing more is asked by this way: a sentence says why and what to press. */
  | { kind: 'stopped'; message: string; problems: string[] }

/** What a "step" or an "answer" call answered. ONLY a 200 with `retry` goes on; every other answer stops the loop (a 422 never asks again). */
export function assessmentAnswerOf(ok: boolean, body: unknown): AssessmentAnswer {
  const b = isRecord(body) ? body : {}
  if (ok && b.state === 'saved') return { kind: 'saved', questions: whole(b.questions), score: whole(b.score), warnings: texts(b.warnings) }
  if (ok && b.state === 'running' && b.retry === true) return { kind: 'again', problems: texts(b.problems) }
  return { kind: 'stopped', message: assessmentErrorOf(b), problems: texts(b.problems) }
}

/** The marking points of a written question: its lines, each without the "- " that starts it. */
export function markingPointsOf(value: string): string[] {
  return value.split('\n').map(line => line.replace(/^\s*-\s+/, '').trim()).filter(Boolean)
}

/** A kept item as the server gave it: its exhibit as paragraphs of plain text, its questions in order. null when the answer is not one. */
export function itemTextOf(body: unknown): ItemText | null {
  if (!isRecord(body) || !Array.isArray(body.questions) || text(body.key) === '') return null
  const exhibit = isRecord(body.exhibit) ? { title: text(body.exhibit.title), paragraphs: text(body.exhibit.text).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean) } : null
  return {
    key: text(body.key), kind: text(body.kind), title: text(body.title), exhibit,
    questions: records(body.questions).map(q => ({
      text: text(q.text), options: texts(q.options), correct: typeof q.correct === 'number' && Number.isInteger(q.correct) && q.correct >= 0 && q.correct <= 3 ? q.correct : null, explanation: text(q.explanation),
      modelAnswer: text(q.modelAnswer), markingPoints: markingPointsOf(text(q.markingPoints)), lesson: text(q.lesson), outcome: text(q.outcome), points: whole(q.points),
    })),
  }
}

/** The letter of an option: A, B, C, D. */
export function optionLetter(index: number): string {
  return 'ABCD'.charAt(index)
}
