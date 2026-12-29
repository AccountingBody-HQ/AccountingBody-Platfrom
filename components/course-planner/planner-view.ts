// Pure helpers of the Course Planner screen (the planner release, B2): the
// form, the request bodies (the exact shapes the server reads), what a
// server answer holds, and the saved design as lines to show. Runs in the
// browser; imports only wording, option lists and types. Nothing here asks
// the server or keeps anything on the device.
import { subjectChoices } from '@/components/content-studio/notes-view'
import { levelChoices } from '@/components/content-studio/view'
import { PLANNER_WORDING as W } from '@/lib/course-planner/wording'
import type { Subject } from '@/lib/subjects-rules'

export interface PlanForm {
  title: string
  slug: string
  description: string
  audience: string
  aim: string
  size: string
  level: string
  subject: string
  difficulty: string
}

export const EMPTY_FORM: PlanForm = { title: '', slug: '', description: '', audience: '', aim: '', size: 'standard', level: 'acca', subject: 'general', difficulty: 'intermediate' }

export interface SourceRow { id: string; title: string; publisher: string | null; address: string | null; readOn: string; note: string | null }
export interface Proposal { title: string; publisher: string; address: string; note: string }
export interface VersionRow { version: number; state: string; createdAt: string }
export interface MakingView { job: string; done: number; total: number | null; /** MM1: a cost of this design could not be added to its record. */ costMissing: boolean }
export interface Note { message: string }

export interface CourseDetail {
  id: string
  title: string
  slug: string
  form: PlanForm
  sources: SourceRow[]
  versions: VersionRow[]
  design: { version: number; state: string; view: DesignView | null } | null
  making: MakingView | null
  /** True when a part-made design of an EARLIER plan or of other sources still stands: it cannot be continued; a new start closes it. */
  stale: boolean
  /** True when the saved plan can no longer be used: the course can only be changed or deleted. */
  unusable: boolean
  /** True while the course holds written lessons: its plan and its approved design stand still (migration 0063). */
  frozen: boolean
  /** CS6: true when the plan can no longer be used and assessments made from it still stand. */
  assessments: boolean
  /** Published: it stands still whole, and its buttons are off until it is taken back. */
  live: boolean
  estimates: { design: string; designMost: string; research: string }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : [])
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null)

/** A date as "25 Dec 2026", or '' when it is not one. */
export function dayOf(value: unknown): string {
  const date = typeof value === 'string' ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' }) : ''
}

// ── Choices ──────────────────────────────────────────────────────────────────

export function subjectOptions(subjects: readonly Subject[] | null): { id: string; label: string }[] {
  return [{ id: 'general', label: W.subjectGeneral }, ...subjectChoices(subjects)]
}

export function levelOptions(subjects: readonly Subject[] | null): { id: string; label: string }[] {
  return levelChoices(subjects)
}

/** The options of a select, with the saved value first as "no longer offered" when it is not among them. */
export function withSaved(options: readonly { id: string; label: string }[], value: string): { id: string; label: string }[] {
  return options.some(o => o.id === value) ? [...options] : [{ id: value, label: W.notOffered }, ...options]
}

/** "l3" → "3": the design's own mark of a chapter, a lesson or an assessment, as a person reads it. */
export const numberOf = (key: string): string => key.replace(/^[a-z]+(?=\d+$)/, '')

/** The stages after the design stay on the page while there is something in them to take away or take back, also when the plan can no longer be used (CS4). */
export const stagesShown = (d: Pick<CourseDetail, 'unusable' | 'frozen' | 'assessments' | 'live'>): boolean => !d.unusable || d.frozen || d.assessments || d.live

/** True when the form can be sent: the three texts are inside their limits (the server checks again). */
export function formReady(form: PlanForm): boolean {
  const length = (value: string) => value.trim().replace(/\s+/g, ' ').length
  return length(form.title) >= 3 && length(form.title) <= 120 && length(form.audience) >= 10 && length(form.audience) <= 600 &&
    length(form.aim) >= 10 && length(form.aim) <= 600 && length(form.description) <= 600
}

/** True when the form differs from the saved plan (the address is not part of a saved plan's form). */
export function formChanged(form: PlanForm, saved: PlanForm): boolean {
  return (Object.keys(saved) as (keyof PlanForm)[]).some(key => key !== 'slug' && form[key] !== saved[key])
}

/** The named sources of the research box: one on each line; null when there are too many or one is too long. */
export function namedOf(value: string): string[] | null {
  const lines = value.split('\n').map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean)
  return lines.length > 5 || lines.some(line => line.length > 200) ? null : lines
}

// ── Request bodies ───────────────────────────────────────────────────────────

const choices = (form: PlanForm) => ({ title: form.title, description: form.description, audience: form.audience, aim: form.aim, size: form.size, level: form.level, subject: form.subject, difficulty: form.difficulty })

export const bodies = {
  make: (form: PlanForm) => (form.slug.trim() === '' ? choices(form) : { ...choices(form), slug: form.slug.trim() }),
  change: (courseId: string, form: PlanForm) => ({ courseId, ...choices(form) }),
  remove: (courseId: string) => ({ courseId }),
  addSource: (courseId: string, source: { title: string; publisher: string; address: string; note: string }) =>
    (source.address.trim() === '' ? { courseId, title: source.title, publisher: source.publisher, note: source.note } : { courseId, title: source.title, publisher: source.publisher, note: source.note, address: source.address.trim() }),
  removeSource: (courseId: string, sourceId: string) => ({ courseId, sourceId }),
  research: (courseId: string, named: string[]) => (named.length ? { courseId, named } : { courseId }),
  // MM1: over a part-made design the start names that making (`job`): a question confirmed late closes only the making it was asked about.
  start: (courseId: string, replace = false, job?: string) => (replace ? (job ? { courseId, action: 'start', replace: true, job } : { courseId, action: 'start', replace: true }) : { courseId, action: 'start' }),
  // The second way: the prompt of the step now due, and the answer of an outside AI.
  prompt: (courseId: string, job: string) => ({ courseId, action: 'prompt', job }),
  answer: (courseId: string, job: string, text: string) => ({ courseId, action: 'answer', job, text }),
  researchPrompt: (courseId: string, named: string[]) => (named.length ? { courseId, named, action: 'prompt' } : { courseId, action: 'prompt' }),
  researchAnswer: (courseId: string, text: string) => ({ courseId, action: 'answer', text }),
  step: (courseId: string, job: string) => ({ courseId, action: 'step', job }),
  // The second way's last call: check and save the whole design; the platform's AI is never asked by it.
  join: (courseId: string, job: string) => ({ courseId, action: 'join', job }),
  cancel: (courseId: string, job: string) => ({ courseId, action: 'cancel', job }),
  approve: (courseId: string, version: number) => ({ courseId, action: 'approve', version }),
}

export function request(method: 'POST' | 'PATCH' | 'DELETE', body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

// ── Reading answers from the server ──────────────────────────────────────────

export function errorOf(body: unknown): string {
  const message = isRecord(body) ? text(body.error) : ''
  return message === '' || /^Request failed/.test(message) ? W.somethingWrong : message
}

const notesOf = (value: unknown): Note[] => records(value).map(n => ({ message: text(n.message) })).filter(n => n.message !== '')

/** True when the server says that the answer stopped before its end. */
export const wasCut = (body: unknown): boolean => isRecord(body) && body.cut === true

export function proposalsOf(body: unknown): Proposal[] {
  return records(isRecord(body) ? body.proposals : null)
    .map(p => ({ title: text(p.title), publisher: text(p.publisher), address: text(p.address), note: text(p.note) }))
    .filter(p => p.title !== '' && /^https:\/\//.test(p.address))
}

export function detailOf(body: unknown): CourseDetail | null {
  if (!isRecord(body) || !isRecord(body.course) || !isRecord(body.choices)) return null
  const c = body.choices
  const estimates = isRecord(body.estimates) ? body.estimates : {}
  const design = isRecord(body.design) && whole(body.design.version) !== null
    ? { version: body.design.version as number, state: text(body.design.state), view: designView(body.design.design) } : null
  const making = isRecord(body.making) && text(body.making.job) !== '' && whole(body.making.done) !== null
    ? { job: text(body.making.job), done: body.making.done as number, total: whole(body.making.total), costMissing: body.making.costMissing === true } : null
  return {
    id: text(body.course.id),
    title: text(body.course.title),
    slug: text(body.course.slug),
    form: { title: text(c.title), slug: '', description: text(c.description), audience: text(c.audience), aim: text(c.aim), size: text(c.size), level: text(c.level), subject: text(c.subject), difficulty: text(c.difficulty) },
    sources: records(body.sources).map(s => ({ id: text(s.id), title: text(s.title), publisher: typeof s.publisher === 'string' ? s.publisher : null, address: typeof s.address === 'string' && /^https:\/\//.test(s.address) ? s.address : null, readOn: dayOf(s.readOn), note: typeof s.note === 'string' ? s.note : null })),
    versions: records(body.designs).filter(v => whole(v.version) !== null).map(v => ({ version: v.version as number, state: text(v.state), createdAt: dayOf(v.created_at) })),
    design,
    making,
    stale: body.stale === true,
    unusable: body.unusable === true,
    frozen: body.frozen === true,
    assessments: body.assessments === true,
    live: body.live === true,
    estimates: { design: text(estimates.design), designMost: text(estimates.designMost), research: text(estimates.research) },
  }
}

/** The prompt a "prompt" call answered: a text, or null when every step is made (the whole design is checked next); undefined when the answer is not one. */
export function promptOfBody(body: unknown): string | null | undefined {
  if (!isRecord(body)) return undefined
  if (body.prompt === null) return null
  return typeof body.prompt === 'string' && body.prompt !== '' ? body.prompt : undefined
}

/** The sentence a "source added" answer carries when its address was already kept, or ''. */
export function alreadyKeptOf(body: unknown): string {
  return isRecord(body) && body.already === true ? text(body.message) : ''
}

/** What one "step" call answered. */
export type StepAnswer =
  | { kind: 'running'; done: number; total: number | null; problems: string[] }
  | { kind: 'saved'; version: number; warnings: Note[] }
  | { kind: 'stopped'; message: string; problems: string[] }

/**
 * How many kept steps of a part-made design this change would discard: 0 when there is none, or when only the
 * description changes (it is no part of what a design is made from).
 */
export function discardedBy(detail: CourseDetail | null, form?: PlanForm): number {
  if (!detail?.making) return 0
  if (form && !formChanged({ ...form, description: detail.form.description }, detail.form)) return 0
  return detail.making.done
}

/** True when a refused paste stays in its box: the press was too early, or something failed; the prompt it answers is still the one to use. */
export function pasteStays(message: string): boolean {
  return message === W.stepBusy || message === W.makingLost || message === W.somethingWrong
}

export function stepOf(ok: boolean, body: unknown): StepAnswer {
  const b = isRecord(body) ? body : {}
  if (ok && b.state === 'saved' && whole(b.version) !== null) return { kind: 'saved', version: b.version as number, warnings: notesOf(b.warnings) }
  if (ok && b.state === 'running' && whole(b.done) !== null) return { kind: 'running', done: b.done as number, total: whole(b.total), problems: texts(b.problems) }
  return { kind: 'stopped', message: errorOf(b), problems: [...texts(b.problems), ...notesOf(b.errors).map(n => n.message)] }
}

/** The line shown while a design is being made. */
export function workingLine(done: number, total: number | null): string {
  if (total === null) return W.workingFrame
  return done >= total ? W.workingJoin : W.workingStep(done + 1, total)
}

// ── The saved design, as lines to show ───────────────────────────────────────

export interface DesignView {
  audience: string
  prerequisites: string[]
  outcomes: { id: string; text: string }[]
  caseName: string
  caseAbout: string
  figures: { label: string; value: string }[]
  chapters: { id: string; title: string; aim: string; lessons: { id: string; title: string; aim: string; lines: string[] }[] }[]
  assessment: { id: string; line: string }[]
  completion: string
  media: string
  lessonCount: number
}

/** A saved design as the screen shows it, or null when it is not a design. Every text is shown as plain text. */
export function designView(value: unknown): DesignView | null {
  const d = isRecord(value) && isRecord(value.courseDesign) ? value.courseDesign : null
  if (!d) return null
  const runningCase = isRecord(d.runningCase) ? d.runningCase : {}
  const lessons = records(d.lessons)
  // CS4: the design names its aims and lessons by ids of its own ("o1", "l3"); a person reads their numbers, as they stand on the page.
  const chapterIds = records(d.chapters).map(c => c.id), inOrder = chapterIds.flatMap(c => lessons.filter(l => l.chapter === c))
  const numbered = (ids: string[], list: Record<string, unknown>[]) => ids.map(id => list.findIndex(x => x.id === id) + 1).filter(n => n > 0).sort((a, b) => a - b).join(', ')
  const aims = (ids: string[]) => numbered(ids, records(d.outcomes))
  const lessonOf = (l: Record<string, unknown>) => ({
    id: text(l.id),
    title: text(l.title),
    aim: text(l.aim),
    lines: [
      aims(texts(l.outcomes)) !== '' ? W.lessonServes(aims(texts(l.outcomes))) : '',
      texts(l.introduces).length ? W.lessonTerms(texts(l.introduces).join('; ')) : '',
      numbered(texts(l.buildsOn), inOrder) !== '' ? W.lessonBuildsOn(numbered(texts(l.buildsOn), inOrder)) : '',
      text(l.example) !== '' ? W.lessonExample(text(l.example)) : '',
    ].filter(Boolean),
  })
  return {
    audience: text(d.audience),
    prerequisites: texts(d.prerequisites),
    outcomes: records(d.outcomes).map(o => ({ id: text(o.id), text: text(o.text) })),
    caseName: text(runningCase.name),
    caseAbout: text(runningCase.about),
    figures: records(runningCase.figures).map(f => ({ label: text(f.label), value: text(f.value) })),
    chapters: records(d.chapters).map(c => ({ id: text(c.id), title: text(c.title), aim: text(c.aim), lessons: lessons.filter(l => l.chapter === c.id).map(lessonOf) })),
    assessment: records(d.assessment).map(a => ({ id: text(a.id), line: [text(a.title), text(a.kind), aims(texts(a.outcomes)) !== '' ? W.assessmentProves(aims(texts(a.outcomes))) : ''].filter(Boolean).join(' · ') })),
    completion: text(d.completion),
    media: text(d.media),
    lessonCount: lessons.length,
  }
}

export function stateName(state: string): string {
  return W.designStates[state] ?? state
}
