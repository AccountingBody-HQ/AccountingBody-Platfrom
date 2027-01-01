// The lessons tool (the lessons release, B3): what ONE lesson is asked for.
// Everything comes from the approved design, the lessons already written and
// the course's kept sources; the server builds the brief itself and nothing
// the browser sends is used as a prompt. Pure: reads and returns values.
import { SUBJECT_KEYS, validateBrief } from '@/lib/content-engine'
import type { Block, Brief, CompiledPrompt, EarlierLesson, KeptSource, LessonOutput, SubjectKey } from '@/lib/content-engine'
import { LESSON_LIMITS } from '@/lib/content-engine/blueprints/course-lesson'
import { blueprintFor, sectionsFor } from '@/lib/content-engine/blueprints/index'
import { countWords, blocksToText, validateBlocks } from '@/lib/content-engine/blocks'
import { canonicalJson, sha16 } from '@/lib/content-engine/canonical'
import { renderDocument } from '@/lib/content-engine/render'
import { isAddedSubject, subjectFieldsOf } from '@/lib/content-studio/subject-rules'
import { jurisdictionOf, levelFieldsOf } from '@/lib/content-studio/qualification-levels'
import type { PlanChoices } from '@/lib/course-planner/plan'
import type { Subject } from '@/lib/subjects-rules'

type Made<T> = ({ ok: true } & T) | { ok: false }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])

export interface DesignLesson { key: string; chapter: string; title: string; aim: string; outcomes: string[]; introduces: string[]; example: string }
/** The approved design as the lessons tool reads it. */
export interface ApprovedDesign {
  version: number
  title: string
  audience: string
  prerequisites: string[]
  outcomes: { id: string; text: string }[]
  runningCase: { name: string; about: string; figures: { label: string; value: string }[] }
  chapters: { id: string; title: string }[]
  lessons: DesignLesson[]
}

/** The saved design of `version`, or null when it cannot be read as one (lessons l1, l2, … in order, each in a chapter of the design). Never throws. */
export function readDesign(version: unknown, saved: unknown): ApprovedDesign | null {
  const d = isRecord(saved) && isRecord(saved.courseDesign) ? saved.courseDesign : null
  if (!d || typeof version !== 'number' || !Array.isArray(d.lessons) || !Array.isArray(d.chapters) || !isRecord(d.runningCase)) return null
  const chapters = d.chapters.filter(isRecord).map(c => ({ id: text(c.id), title: text(c.title) }))
  const lessons = d.lessons.filter(isRecord).map(l => ({ key: text(l.id), chapter: text(l.chapter), title: text(l.title), aim: text(l.aim), outcomes: texts(l.outcomes), introduces: texts(l.introduces), example: text(l.example) }))
  if (lessons.length === 0 || lessons.length !== d.lessons.length || chapters.length !== d.chapters.length) return null
  if (!lessons.every((l, i) => l.key === `l${i + 1}` && l.title !== '' && chapters.some(c => c.id === l.chapter))) return null
  const figures = Array.isArray(d.runningCase.figures) ? d.runningCase.figures.filter(isRecord).map(f => ({ label: text(f.label), value: text(f.value) })) : []
  return {
    version,
    title: text((saved as Record<string, unknown>).title),
    audience: text(d.audience),
    prerequisites: texts(d.prerequisites),
    outcomes: Array.isArray(d.outcomes) ? d.outcomes.filter(isRecord).map(o => ({ id: text(o.id), text: text(o.text) })) : [],
    runningCase: { name: text(d.runningCase.name), about: text(d.runningCase.about), figures },
    chapters,
    lessons,
  }
}

/** The place of a lesson in the design, from 1; 0 when the key is not a lesson of it. */
export function lessonNumber(design: ApprovedDesign, key: unknown): number {
  return design.lessons.findIndex(l => l.key === key) + 1
}

/**
 * What a later lesson is told of a written one: the points of its own "summary" section, whole points only, up to
 * the brief's limit; when not even the first point fits, the lesson's short summary (cut at a word). Never throws.
 */
export function earlierSummaryOf(blocks: unknown, shortSummary: string): string {
  const most = LESSON_LIMITS.earlierSummaryChars
  const sections = isRecord(blocks) && Array.isArray(blocks.sections) ? blocks.sections : []
  const summary = sections.filter(isRecord).find(s => s.id === 'summary')
  const points: string[] = []
  for (const b of summary ? validateBlocks(summary.blocks, 'summary').blocks : []) {
    if (b.type === 'takeaway') points.push(...b.points)
  }
  let out = ''
  for (const point of points.map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
    const next = out === '' ? point : `${out} ${point}`
    if (next.length > most) break
    out = next
  }
  if (out !== '') return out
  const short = shortSummary.replace(/\s+/g, ' ').trim()
  if (short.length <= most) return short
  const cut = short.slice(0, most)
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).trim()
}

/** ML1: the date a tax lesson states — the NEWEST "read on" date of the sources it is written from, never the day of the press (no one can know a rate holds on a later day than the day its source was read). M64: a date that is no day of the calendar, or a day after `today`, is not taken. null when there is no source to take it from. */
export function taxDateOf(sources: readonly { readOn: string }[], today: string): string | null {
  return sources.reduce<string | null>((newest, s) => (isDay(s.readOn) && s.readOn <= today && (newest === null || s.readOn > newest) ? s.readOn : newest), null)
}

/** MM1: the sources a lesson may use — one whose "read on" date is a day AFTER today is left out (it could not have been read yet; it would be handed to the model beside an earlier date). A date that is no day stays: it dates nothing. */
export function notAfter<T extends { readOn: string }>(sources: readonly T[], today: string): T[] {
  return sources.filter(s => !(isDay(s.readOn) && s.readOn > today))
}

/** A day of the calendar written YYYY-MM-DD (2026-13-45 is none). */
export function isDay(text: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text)) return false
  const day = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text
}

/** The day it is in London, YYYY-MM-DD: never earlier than the day a source's "read on" date was written on (those are written in UTC). */
export function londonDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** True when the plan's subject is taxation: such a lesson states rates and thresholds, so its brief carries a date. */
export function needsDate(choices: PlanChoices, subjects: readonly Subject[]): boolean {
  const known = (SUBJECT_KEYS as readonly string[]).includes(choices.subject)
  return subjectFieldsOf(choices.subject, known ? (choices.subject as SubjectKey) : 'general', subjects).subject === 'taxation'
}

/**
 * The engine brief of lesson `key`: its place, its outcomes, its new terms, the running case and its neighbours from
 * the approved design; the terms the earlier lessons introduce; what the earlier lessons said, as written; the kept
 * sources with their marks; and, for a tax course, the date its figures are stated as at (the newest "read on" date of the sources: `taxDateOf`).
 */
export function lessonBriefOf(choices: PlanChoices, subjects: readonly Subject[], design: ApprovedDesign, key: string, earlier: readonly EarlierLesson[], sources: readonly KeptSource[], validAsAt: string | null, ownNote: { title: string; text: string } | null = null): Made<{ brief: Brief }> {
  const n = lessonNumber(design, key)
  const known = (SUBJECT_KEYS as readonly string[]).includes(choices.subject)
  if (n === 0 || (!known && !isAddedSubject(choices.subject, subjects))) return { ok: false }
  const lesson = design.lessons[n - 1]
  const neighbour = (l: DesignLesson | undefined) => (l ? { title: l.title, aim: l.aim } : null)
  const outcomes = lesson.outcomes.map(id => design.outcomes.find(o => o.id === id)).filter((o): o is { id: string; text: string } => o !== undefined)
  if (outcomes.length !== lesson.outcomes.length || earlier.length !== n - 1 || !earlier.every((e, i) => e.lesson === `l${i + 1}`)) return { ok: false }
  const brief: Brief = {
    contentType: 'course-lesson',
    topic: lesson.title,
    ...levelFieldsOf(choices.level, subjects),
    ...subjectFieldsOf(choices.subject, known ? (choices.subject as SubjectKey) : 'general', subjects),
    jurisdiction: jurisdictionOf(choices.level, subjects, choices.level.startsWith('eticpa') ? 'ethiopia' : 'uk-ifrs'),
    difficulty: choices.difficulty,
    course: {
      title: design.title !== '' ? design.title : choices.title,
      audience: design.audience,
      prerequisites: design.prerequisites,
      lessonId: key,
      lessonTitle: lesson.title,
      aim: lesson.aim,
      outcomes,
      introduces: lesson.introduces,
      example: lesson.example,
      runningCase: design.runningCase,
      previous: neighbour(design.lessons[n - 2]),
      next: neighbour(design.lessons[n]),
    },
    taught: design.lessons.slice(0, n - 1).flatMap(l => l.introduces.map(term => ({ term, lesson: l.key }))),
    earlier: earlier.map(e => ({ lesson: e.lesson, title: e.title, summary: e.summary })),
    ...(sources.length ? { sources: sources.map(s => ({ id: s.id, title: s.title, publisher: s.publisher, readOn: s.readOn, passage: s.passage })) } : {}),
    ...(validAsAt ? { validAsAt } : {}),
    ...(ownNote ? { ownNote } : {}),
  }
  const checked = validateBrief(brief)
  return checked.brief ? { ok: true, brief: checked.brief } : { ok: false }
}

/** The fingerprint of a lesson's own brief: what its making is tied to (never the prompt's wording, which a release may change). */
export function briefSha(brief: Brief): string {
  return sha16(canonicalJson(brief))
}

/** A lesson's sections as the note renderer takes them: the SAME renderer, never a second one. */
function asDocument(output: LessonOutput) {
  return { ...output, document: { sections: output.lesson.sections } }
}

/** What an answer's text becomes in the lesson item: its page, its blocks, its short summary and how long it takes to read. The ONE way for a lesson that is written and for one that is corrected (CS5). */
export function lessonTextFields(output: LessonOutput): { content: string; excerpt: string; content_blocks: unknown; read_time: number; ai_summary: string } {
  return {
    content: renderDocument(asDocument(output), sectionsFor(blueprintFor('course-lesson'))),
    excerpt: output.summary.trim(),
    content_blocks: { sections: output.lesson.sections },
    read_time: Math.max(1, Math.ceil(lessonWords(output.lesson.sections) / 200)),
    ai_summary: output.summary.trim(),
  }
}

/** What the screen shows of a lesson: its blocks as data, in the page's order (never HTML). */
export function lessonPreview(sections: unknown): { id: string; title: string; blocks: Block[] }[] {
  const byId = new Map<string, Block[]>()
  for (const s of Array.isArray(sections) ? sections.filter(isRecord) : []) byId.set(text(s.id), validateBlocks(s.blocks, text(s.id)).blocks)
  return sectionsFor(blueprintFor('course-lesson')).filter(s => byId.has(s.id)).map(s => ({ id: s.id, title: s.title, blocks: byId.get(s.id) ?? [] }))
}

/** The same for a place where nothing may be missing (a public page, a book): null when a part or a block of it is not known. */
export function wholeLesson(kept: unknown): { id: string; title: string; blocks: Block[] }[] | null {
  if (!Array.isArray(kept) || kept.length === 0 || !kept.every(x => isRecord(x) && typeof x.id === 'string' && Array.isArray(x.blocks))) return null
  const whole = lessonPreview(kept), blocksIn = (list: readonly { blocks: unknown[] }[]) => list.reduce((n, x) => n + x.blocks.length, 0)
  return whole.length === kept.length && blocksIn(whole) === blocksIn(kept) ? whole : null
}

/** How many words a lesson's kept blocks hold. */
export function lessonWords(sections: unknown): number {
  return lessonPreview(sections).reduce((n, s) => n + countWords(blocksToText(s.blocks)), 0)
}

/**
 * The lesson item of a checked answer, as `course_lesson_store` takes it. The function itself writes the fixed
 * fields (the status, the address, no number, not searchable), whatever stands here.
 */
export function lessonItemOf(output: LessonOutput, compiled: CompiledPrompt, model: string, score: number): Record<string, unknown> {
  return {
    title: output.title.trim(),
    ...lessonTextFields(output),
    ai_key_terms: output.keyTerms,
    blueprint: compiled.blueprintId,
    prompt_id: compiled.promptId,
    prompt_version: compiled.promptVersion,
    model,
    quality_score: Math.max(0, Math.min(100, Math.round(score))),
    valid_as_at: output.validAsAt,
    difficulty: compiled.brief.difficulty,
  }
}
