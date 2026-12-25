// The Course Planner (the planner release, B2), stage 1: the words a course is
// asked for, and the engine brief they make. The server builds the brief
// itself from the saved plan; nothing the browser sends is used as a prompt.
import { COURSE_SIZE_IDS, DESIGN_LIMITS, LESSON_LIMITS, SUBJECT_KEYS, validateBrief } from '@/lib/content-engine'
import type { Brief, KeptSource, SubjectKey } from '@/lib/content-engine'
import { DIFFICULTIES } from '@/lib/content-engine/types'
import { NOTE_SUBJECTS } from '@/lib/content-studio/document'
import { isStudioLevel, jurisdictionOf, levelFieldsOf } from '@/lib/content-studio/qualification-levels'
import { addedNoteSubjects, isAddedSubject, subjectFieldsOf } from '@/lib/content-studio/subject-rules'
import type { Subject } from '@/lib/subjects-rules'
import { PLANNER_WORDING as W } from './wording'

export type CourseSizeId = (typeof COURSE_SIZE_IDS)[number]
export type DifficultyId = (typeof DIFFICULTIES)[number]

export const PLAN_LIMITS = {
  title: { min: 3, max: DESIGN_LIMITS.titleChars },
  description: 600,
  audience: { min: 10, max: DESIGN_LIMITS.audienceChars },
  aim: { min: 10, max: DESIGN_LIMITS.audienceChars },
  slug: { min: 3, max: 80 },
  sources: LESSON_LIMITS.sources,
} as const

/** What a planned course is asked for: stage 1 of the planner. */
export interface PlanChoices {
  title: string
  description: string
  audience: string
  aim: string
  size: CourseSizeId
  /** One of the Content Studio's levels, or the address of a qualification added in the Subjects list. */
  level: string
  /** A subject key ("general" for a course outside the study subjects), or the address of a subject added in the Subjects list. */
  subject: string
  difficulty: DifficultyId
}

/** The part of the choices kept in `course_plans.brief` (the title and the description are the course's own columns). */
export type PlanBrief = Pick<PlanChoices, 'audience' | 'aim' | 'size' | 'level' | 'subject' | 'difficulty'>

type Made<T> = ({ ok: true } & T) | { ok: false; message: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clean(value: unknown): string | null {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : null
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value)
}

/** True for a subject the planner offers: a study subject, "general", or one added in the Subjects list. */
export function isPlanSubject(subject: unknown, subjects: readonly Subject[]): subject is string {
  return typeof subject === 'string' &&
    (subject === 'general' || NOTE_SUBJECTS.some(s => s.key === subject) || addedNoteSubjects(subjects).some(s => s.id === subject))
}

/** The choices from a request body, each checked; the message says which one to mend. */
export function parsePlanChoices(body: unknown, subjects: readonly Subject[] = []): Made<{ choices: PlanChoices }> {
  const wrong = { ok: false as const, message: W.somethingWrong }
  if (!isRecord(body)) return wrong
  const title = clean(body.title)
  const audience = clean(body.audience)
  const aim = clean(body.aim)
  const description = body.description === undefined ? '' : clean(body.description)
  if (title === null || audience === null || aim === null || description === null) return wrong
  if (!oneOf(COURSE_SIZE_IDS, body.size) || !oneOf(DIFFICULTIES, body.difficulty)) return wrong
  if (!isStudioLevel(body.level, subjects) || !isPlanSubject(body.subject, subjects)) return wrong
  if (title.length < PLAN_LIMITS.title.min || title.length > PLAN_LIMITS.title.max) return { ok: false, message: W.titleNeeded }
  if (audience.length < PLAN_LIMITS.audience.min || audience.length > PLAN_LIMITS.audience.max) return { ok: false, message: W.audienceNeeded }
  if (aim.length < PLAN_LIMITS.aim.min || aim.length > PLAN_LIMITS.aim.max) return { ok: false, message: W.aimNeeded }
  if (description.length > PLAN_LIMITS.description) return { ok: false, message: W.descriptionTooLong }
  return { ok: true, choices: { title, description, audience, aim, size: body.size, level: body.level, subject: body.subject, difficulty: body.difficulty } }
}

/** A course address made from its title: small letters and digits, words joined by single hyphens. Empty when none can be made. */
export function slugOfTitle(title: string): string {
  const slug = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, PLAN_LIMITS.slug.max).replace(/-+$/, '')
  return slug.length >= PLAN_LIMITS.slug.min ? slug : ''
}

export function isCourseSlug(slug: unknown): slug is string {
  return typeof slug === 'string' && slug.length >= PLAN_LIMITS.slug.min && slug.length <= PLAN_LIMITS.slug.max && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)
}

export function planBriefOf(choices: PlanChoices): PlanBrief {
  return { audience: choices.audience, aim: choices.aim, size: choices.size, level: choices.level, subject: choices.subject, difficulty: choices.difficulty }
}

/** The choices of a saved plan: the course's own title and description with its kept brief; null when the kept brief is not one. */
export function choicesOfPlan(course: { title?: unknown; description?: unknown }, brief: unknown, subjects: readonly Subject[] = []): PlanChoices | null {
  if (!isRecord(brief)) return null
  const parsed = parsePlanChoices({ ...brief, title: course.title, description: typeof course.description === 'string' ? course.description : '' }, subjects)
  return parsed.ok ? parsed.choices : null
}

/** A kept source as the planner reads it from the database. */
export interface PlanSource { title: string; publisher: string | null; readOn: string; passage: string | null }

/** The kept sources as the engine takes them: ids s1, s2, … in the given order; a source with no note is left out. */
export function keptSourcesOf(sources: readonly PlanSource[]): KeptSource[] {
  return sources
    .filter(s => typeof s.passage === 'string' && s.passage.trim() !== '')
    .slice(0, PLAN_LIMITS.sources)
    .map((s, i) => ({ id: `s${i + 1}`, title: s.title, publisher: s.publisher && s.publisher.trim() !== '' ? s.publisher : 'Publisher not recorded', readOn: s.readOn, passage: s.passage as string }))
}

/** The engine brief of a course design: the plan's words, its size, and the research pack when there is one. */
export function designBriefOf(choices: PlanChoices, sources: readonly PlanSource[], subjects: readonly Subject[] = []): Made<{ brief: Brief }> {
  const known = (SUBJECT_KEYS as readonly string[]).includes(choices.subject)
  if (!known && !isAddedSubject(choices.subject, subjects)) return { ok: false, message: W.somethingWrong }
  const kept = keptSourcesOf(sources)
  const brief: Brief = {
    contentType: 'course-design',
    topic: choices.title,
    ...levelFieldsOf(choices.level, subjects),
    ...subjectFieldsOf(choices.subject, known ? (choices.subject as SubjectKey) : 'general', subjects),
    jurisdiction: jurisdictionOf(choices.level, subjects, choices.level.startsWith('eticpa') ? 'ethiopia' : 'uk-ifrs'),
    difficulty: choices.difficulty,
    courseSize: choices.size,
    courseBrief: { audience: choices.audience, aim: choices.aim },
    ...(kept.length ? { sources: kept } : {}),
  }
  const checked = validateBrief(brief)
  if (!checked.brief) return { ok: false, message: W.somethingWrong }
  return { ok: true, brief: checked.brief }
}
