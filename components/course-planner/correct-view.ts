// Pure helpers of the box that puts a part of a lesson right (release CS5): which part a press means, what its boxes
// hold, and the body the server reads. Runs in the browser; nothing here asks the server or keeps anything on the device.
import type { Block } from '@/lib/content-engine/types'
import { SHORT_SUMMARY, fieldsOf, placeOf, valuesOf, type Field } from '@/lib/course-lessons/correct'
import type { LessonText } from './lessons-view'

/** A part by its place, or by a sentence that stands in it. */
export interface Wanted { section: string; block?: number; sentence?: string }
/** The part as it is kept now. `whole`: it is the lesson's short summary. */
export interface Opened { section: string; block: number; fields: Field[]; was: Record<string, string>; whole: boolean }

export function openedOf(lesson: LessonText, wanted: Wanted): Opened | null {
  const whole = wanted.section === SHORT_SUMMARY
  const at = whole ? 0 : wanted.sentence !== undefined ? placeOf(lesson.sections, wanted.section, wanted.sentence) : wanted.block ?? null
  const block: Block | undefined = whole ? { type: 'paragraph', text: lesson.summary } : at === null ? undefined : lesson.sections.find(s => s.id === wanted.section)?.blocks[at]
  return block && at !== null ? { section: wanted.section, block: at, fields: fieldsOf(block), was: valuesOf(block), whole } : null
}

export const typedOver = (fields: readonly Field[], values: Record<string, string>): boolean => fields.some(f => (values[f.path] ?? f.value) !== f.value)

export const correctBody = (courseId: string, key: string, open: Opened, values: Record<string, string>) =>
  ({ courseId, action: 'correct', key, section: open.section, block: open.block, was: open.was, now: { ...open.was, ...values } })

/** How high a box starts: by its text, between one line and ten. */
export const rowsFor = (text: string): number => Math.min(10, Math.max(1, Math.ceil(text.length / 90)))
