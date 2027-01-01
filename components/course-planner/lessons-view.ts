// Pure helpers of the planner's stage 4, the lessons (the lessons release, B3): the request bodies (the exact
// shapes the server reads) and what a server answer holds. Runs in the browser; nothing here asks the server or
// keeps anything on the device.
import { topicsFrom, type TopicHeading } from '@/lib/lesson-form'
import type { Block } from '@/lib/content-engine/types'
import { LESSONS_WORDING as W } from '@/lib/course-lessons/wording'

export interface LessonRow { key: string; chapter: string; title: string; state: 'written' | 'next' | 'later'; words: number; score: number; /** PG2: visitors read it. */ live: boolean }
export interface LessonsView {
  version: number
  chapters: { id: string; title: string }[]
  lessons: LessonRow[]
  written: number
  /** CS6: how many texts stand; another number than `written` when one of them is missing; null when nothing stands. */
  held: number | null
  /** A lesson that is being written and can be continued: its record, its key, and whether the platform's AI will be asked again for it. */
  making: { job: string; key: string; problems: string[]; waits: boolean; why: string; note: string } | null
  /** ML1: the design's lessons have no request to the platform's AI left, and how many they have in all. */
  spent: boolean
  limit: number
  /** ML1: a part-made lesson that can no longer be continued stands on the server (closed at the next start), and what it has cost. */
  stale: boolean
  staleCost: string
  /** ML1: a tax course with no source to take its lessons' date from. */
  undated: boolean
  /** MM1: requests used of `limit`; whether a cost of these lessons could not be added to the record. */
  used: number
  /** Records of a making that could not be read (their requests are not in `used`). */
  unread: number
  costMissing: boolean
  /** M64: the date the next lesson of a tax course will state, as words ("30 November 2026"); '' for any other course. */
  date: string
  estimates: { one: string; all: string; most: string; note: string }
}
export interface LessonText { key: string; title: string; summary: string; /** CS7: the kinds of other makings a correction would end. */ started: string[]; /** ED1: the headings kept beside a lesson that brings none. */ topics: TopicHeading[]; sections: { id: string; title: string; blocks: Block[] }[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : [])
const whole = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0)

export const lessonBodies = {
  start: (courseId: string, key: string, again = false, note = '') => ({ courseId, action: 'start', key, ...(again ? { again: true } : {}), ...(note.trim() !== '' ? { note: note.trim() } : {}) }),
  step: (courseId: string, job: string) => ({ courseId, action: 'step', job }),
  prompt: (courseId: string, job: string) => ({ courseId, action: 'prompt', job }),
  answer: (courseId: string, job: string, answer: string) => ({ courseId, action: 'answer', job, text: answer }),
  cancel: (courseId: string, job: string) => ({ courseId, action: 'cancel', job }),
  remove: (courseId: string, key: string) => ({ courseId, action: 'remove', key }),
  clear: (courseId: string, written: number) => ({ courseId, action: 'clear', written }),
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "2026-11-30" as "30 November 2026"; '' for anything that is not such a date. */
export function dayWords(day: string): string {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(day)
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined
  return m && month && Number(m[3]) >= 1 && Number(m[3]) <= 31 ? `${Number(m[3])} ${month} ${m[1]}` : ''
}

export function lessonErrorOf(body: unknown): string {
  const message = isRecord(body) ? text(body.error) : ''
  return message === '' || /^Request failed/.test(message) ? W.somethingWrong : message
}

/** CS6: how many texts (or draft items) stand, as an answer says it, a refused one too; null when nothing stands. */
export const heldOf = (body: unknown): number | null => (isRecord(body) && body.stands === true ? whole(body.held) : null)

/** The stage's state as the server gave it; null when the answer is not one (no approved design yet, or an error). */
export function lessonsOf(body: unknown): LessonsView | null {
  if (!isRecord(body) || !Array.isArray(body.lessons) || typeof body.version !== 'number') return null
  const estimates = isRecord(body.estimates) ? body.estimates : {}
  const making = isRecord(body.making) && text(body.making.job) !== '' ? { job: text(body.making.job), key: text(body.making.key), problems: texts(body.making.problems), waits: body.making.waits === true, why: text(body.making.why), note: text(body.making.note) } : null
  const lessons = records(body.lessons).map(l => ({ key: text(l.key), chapter: text(l.chapter), title: text(l.title), state: (l.state === 'written' || l.state === 'next' ? l.state : 'later') as LessonRow['state'], words: whole(l.words), score: whole(l.score), live: l.live === true }))
  return { version: body.version, chapters: records(body.chapters).map(c => ({ id: text(c.id), title: text(c.title) })), lessons, written: whole(body.written), held: heldOf(body), making, spent: body.spent === true, limit: whole(body.limit), stale: body.stale === true, staleCost: text(body.staleCost), undated: body.undated === true, used: whole(body.used), unread: whole(body.unread), costMissing: body.costMissing === true, date: dayWords(text(body.date)), estimates: { one: text(estimates.one), all: text(estimates.all), most: text(estimates.most), note: text(estimates.note) } }
}

/** The lesson to write next (null when every one is written) and the last written one (null when none is). */
export function nextLesson(view: LessonsView): LessonRow | null {
  return view.lessons.find(l => l.state === 'next') ?? null
}
export function lastWritten(view: LessonsView): LessonRow | null {
  return view.written > 0 ? view.lessons[view.written - 1] ?? null : null
}

export type LessonAnswer =
  | { kind: 'saved'; number: number; total: number; warnings: string[] }
  /** Not accepted, and the same call may be made again (the platform's AI is asked again, or another answer pasted). */
  | { kind: 'again'; problems: string[] }
  /** Nothing more is asked by this way: a sentence says why and what to press. */
  | { kind: 'stopped'; message: string; problems: string[] }

/** What a "step" or an "answer" call answered. ONLY a 200 with `retry` goes on; every other answer stops the loop (a 422 never asks again). */
export function lessonAnswerOf(ok: boolean, body: unknown): LessonAnswer {
  const b = isRecord(body) ? body : {}
  if (ok && b.state === 'saved') return { kind: 'saved', number: whole(b.number), total: whole(b.total), warnings: texts(b.warnings) }
  if (ok && b.state === 'running' && b.retry === true) return { kind: 'again', problems: texts(b.problems) }
  return { kind: 'stopped', message: lessonErrorOf(b), problems: texts(b.problems) }
}

export function lessonTextOf(body: unknown): LessonText | null {
  if (!isRecord(body) || !Array.isArray(body.sections) || text(body.key) === '') return null
  return { key: text(body.key), title: text(body.title), summary: text(body.summary), started: texts(body.started), topics: topicsFrom(records(body.topics)), sections: records(body.sections).map(s => ({ id: text(s.id), title: text(s.title), blocks: (Array.isArray(s.blocks) ? s.blocks : []) as Block[] })) }
}

export function promptTextOf(body: unknown): string | null {
  return isRecord(body) && typeof body.prompt === 'string' && body.prompt !== '' ? body.prompt : null
}
