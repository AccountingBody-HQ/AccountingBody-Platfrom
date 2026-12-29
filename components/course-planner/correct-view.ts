// Pure helpers of the box that puts a part of a lesson right (release CS5): which part a press means, what its boxes
// hold, and the body the server reads. Runs in the browser; nothing here asks the server or keeps anything on the device.
import type { Block } from '@/lib/content-engine/types'
import { SHORT_SUMMARY, fieldsOf, placesOf, valuesOf, type Field } from '@/lib/course-lessons/correct'
import type { LessonText } from './lessons-view'

/** A part by its place, or by a sentence that stands in it. */
export interface Wanted { section: string; block?: number; sentence?: string }
/** The part as it is kept now. `whole`: it is the lesson's short summary. */
export interface Opened { section: string; block: number; fields: Field[]; was: Record<string, string>; whole: boolean; /** CS7: the sentence stands in other parts of the section, too. */ twice: boolean }

export function openedOf(lesson: LessonText, wanted: Wanted): Opened | null {
  const whole = wanted.section === SHORT_SUMMARY
  const places = !whole && wanted.sentence !== undefined ? placesOf(lesson.sections, wanted.section, wanted.sentence) : []
  const at = whole ? 0 : wanted.sentence !== undefined ? places[0] ?? null : wanted.block ?? null
  const block: Block | undefined = whole ? { type: 'paragraph', text: lesson.summary } : at === null ? undefined : lesson.sections.find(s => s.id === wanted.section)?.blocks[at]
  return block && at !== null ? { section: wanted.section, block: at, fields: fieldsOf(block), was: valuesOf(block), whole, twice: places.length > 1 } : null
}

export const typedOver = (fields: readonly Field[], values: Record<string, string>): boolean => fields.some(f => (values[f.path] ?? f.value) !== f.value)

export const correctBody = (courseId: string, key: string, open: Opened, values: Record<string, string>) =>
  ({ courseId, action: 'correct', key, section: open.section, block: open.block, was: open.was, now: { ...open.was, ...values } })

/** CS7: what is said after a correction: that it is saved, what no longer is of this text, and what was made from the lesson and did not follow. */
export interface Saved { warnings: string[]; whole: boolean; items: string[]; /** P1Z: the assessments could not be looked up. */ unread: boolean; later: boolean }
export function savedOf(body: unknown, whole: boolean): Saved {
  const b = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const texts = (list: unknown) => (Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string') : [])
  // The short summary is told to no later lesson and is no matter of a question.
  return { warnings: texts(b.warnings), whole, items: whole ? [] : texts(b.items), unread: !whole && b.items === null, later: !whole && b.later === true }
}

/** How high a box starts: by its text, between one line and ten. */
export const rowsFor = (text: string): number => Math.min(10, Math.max(1, Math.ceil(text.length / 90)))
