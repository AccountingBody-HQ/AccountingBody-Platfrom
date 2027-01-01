// Pure helpers of the planner's stage 6, the quality review (release B4): the request bodies (the exact shapes the
// server reads) and what a server answer holds. Runs in the browser; nothing here asks the server or keeps
// anything on the device.
import { QUALITY_WORDING as W } from '@/lib/course-quality/wording'
import { chaptersWords } from '@/lib/lesson-numbers'
import { dayWords } from './lessons-view'

export type CheckKind = 'claims' | 'academic'
export type CheckState = 'missing' | 'uncited' | 'unchecked' | 'old' | 'fresh'
export interface Counts { supported: number; notSupported: number; noSource: number; calculationWrong: number; /** Cited sentences the check did not judge. */ missed: number; /** Cited sentences it set aside: no fact, or a calculation only. */ aside: number; /** Sentences to look at, each once. */ look: number }
export interface LessonRow { key: string; title: string; state: CheckState; day: string; counts: Counts | null; /** The most one press can cost, or what stops it. */ cost: string; why: string; /** PG2: visitors read it. */ live: boolean }
export interface Subject { check: CheckKind; key: string; title: string }
export interface QualityView {
  lessons: LessonRow[]
  items: { key: string; title: string; made: boolean; /** CW5: visitors have it. */ live: boolean }[]
  review: { state: CheckState; day: string; lowest: number; cost: string; why: string }
  making: { job: string; check: CheckKind; key: string; problems: string[]; waits: boolean; why: string } | null
  spent: boolean
  limit: number
  used: number
  unread: number
  costMissing: boolean
  stale: boolean
  staleCost: string
  ready: boolean
  /** The fingerprint of the course as this page shows it: a signature is given for exactly this. */
  state: string
  /** P1Z: the short summary of each lesson, as search results show it. */
  short: { key: string; title: string; summary: string }[]
  summary: { notSupported: number; noSource: number; calculationWrong: number; missed: number; aside: number; lowestScore: number; uncited: number }
  signoff: { id: string; signer: string; day: string; current: boolean; /** PG2: the published chapters rest on it. */ standing: boolean } | null
  /** PG2: the course's chapters by name, how many go out next (null: the whole course) and how many visitors read. */
  part: { chapters: string[]; next: number | null; live: number }
  /** Stage 7: whether visitors can read the course, and where. */
  live: { on: boolean; address: string }
}
export interface ClaimLine { at: string; /** The section of the lesson the sentence stands in (CS5: it is corrected there). */ section: string; text: string; verdict: string; sources: string[]; note: string; /** The check's own word, when the platform read it as another. */ said: string }
export interface AreaLine { area: string; score: number; findings: { where: string[]; problem: string; suggestion: string }[]; /** Findings over the limit, not kept. */ more: number }
export type KeptCheck =
  | { check: 'claims'; key: string; title: string; model: string; day: string; old: boolean; look: ClaimLine[]; fine: ClaimLine[]; missed: { at: string; section: string; text: string }[]; aside: { at: string; section: string; text: string; why: string }[]; unlisted: number; sources: { id: string; title: string; publisher: string }[] }
  | { check: 'academic'; key: string; title: string; model: string; day: string; old: boolean; areas: AreaLine[]; overall: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : [])
const whole = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0)
const day = (value: unknown): string => dayWords(text(value).slice(0, 10))
const STATES: readonly CheckState[] = ['missing', 'uncited', 'unchecked', 'old', 'fresh']
const stateOf = (value: unknown): CheckState => (STATES.includes(value as CheckState) ? value as CheckState : 'missing')
const kindOf = (value: unknown): CheckKind => (value === 'academic' ? 'academic' : 'claims')

export const COURSE = { check: 'academic', key: 'course', title: W.courseName } as const

export const qualityBodies = {
  start: (courseId: string, check: CheckKind, key: string, again = false) => (again ? { courseId, action: 'start', check, key, again: true } : { courseId, action: 'start', check, key }),
  step: (courseId: string, job: string) => ({ courseId, action: 'step', job }),
  prompt: (courseId: string, job: string) => ({ courseId, action: 'prompt', job }),
  answer: (courseId: string, job: string, answer: string) => ({ courseId, action: 'answer', job, text: answer }),
  cancel: (courseId: string, job: string) => ({ courseId, action: 'cancel', job }),
  sign: (courseId: string, state: string, name: string) => ({ courseId, action: 'sign', state, name }),
  part: (courseId: string, chapters: number | null) => ({ courseId, action: 'part', chapters }),
  publish: (courseId: string, state: string) => ({ courseId, action: 'publish', state }),
  unpublish: (courseId: string) => ({ courseId, action: 'unpublish' }),
  withdraw: (courseId: string, signoff: string) => ({ courseId, action: 'withdraw', signoff }),
}

export function qualityErrorOf(body: unknown): string {
  const message = isRecord(body) ? text(body.error) : ''
  return message === '' || /^Request failed/.test(message) ? W.somethingWrong : message
}

const countsOf = (value: unknown): Counts | null => (isRecord(value) ? { supported: whole(value.supported), notSupported: whole(value.notSupported), noSource: whole(value.noSource), calculationWrong: whole(value.calculationWrong), missed: whole(value.missed), aside: whole(value.aside), look: whole(value.look) } : null)

/** The stage's state as the server gave it; null when the answer is not one. */
export function qualityOf(body: unknown): QualityView | null {
  if (!isRecord(body) || !Array.isArray(body.lessons) || typeof body.version !== 'number' || !isRecord(body.review)) return null
  const summary = isRecord(body.summary) ? body.summary : {}
  const m = isRecord(body.making) && text(body.making.job) !== '' ? body.making : null
  const s = isRecord(body.signoff) && text(body.signoff.id) !== '' ? body.signoff : null
  return {
    lessons: records(body.lessons).map(l => ({ key: text(l.key), title: text(l.title), state: stateOf(l.state), day: day(l.at), counts: countsOf(l.counts), cost: text(l.cost), why: text(l.why), live: l.live === true })),
    items: records(body.items).map(i => ({ key: text(i.key), title: text(i.title), made: i.made === true, live: i.live === true })),
    review: { state: stateOf(body.review.state), day: day(body.review.at), lowest: whole(body.review.lowest), cost: text(body.review.cost), why: text(body.review.why) },
    making: m ? { job: text(m.job), check: kindOf(m.check), key: text(m.key), problems: texts(m.problems), waits: m.waits === true, why: text(m.why) } : null,
    spent: body.spent === true, limit: whole(body.limit), used: whole(body.used), unread: whole(body.unread), costMissing: body.costMissing === true, stale: body.stale === true, staleCost: text(body.staleCost),
    ready: body.ready === true, state: text(body.state),
    summary: { notSupported: whole(summary.notSupported), noSource: whole(summary.noSource), calculationWrong: whole(summary.calculationWrong), missed: whole(summary.missed), aside: whole(summary.aside), lowestScore: whole(summary.lowestScore), uncited: whole(summary.uncited) },
    short: records(body.short).map(l => ({ key: text(l.key), title: text(l.title), summary: text(l.summary) })),
    signoff: s ? { id: text(s.id), signer: text(s.signer), day: day(s.at), current: s.current === true, standing: s.standing === true } : null,
    part: { chapters: isRecord(body.part) ? texts(body.part.chapters) : [], next: isRecord(body.part) && typeof body.part.next === 'number' ? whole(body.part.next) : null, live: isRecord(body.part) ? whole(body.part.live) : 0 },
    live: { on: isRecord(body.live) && body.live.on === true, address: isRecord(body.live) && /^\/free-courses\/[a-z0-9-]+$/.test(text(body.live.address)) ? text(body.live.address) : '' },
  }
}

/** An open check after the stage was read again: it says that its text changed as soon as that is so, and its source numbers then stand for nothing. */
export function stillReading(kept: KeptCheck | null, view: QualityView | null): KeptCheck | null {
  if (kept === null || view === null || kept.old) return kept
  const state = kept.check === 'academic' ? view.review.state : view.lessons.find(l => l.key === kept.key)?.state
  if (state === 'fresh') return kept
  return kept.check === 'claims' ? { ...kept, old: true, sources: [] } : { ...kept, old: true }
}

/** What can go out next: more chapters than visitors read, up to all but the last, and then the whole course (PG2). Empty when there is nothing to choose. */
export function partsOf(view: Pick<QualityView, 'part'>): { value: string; label: string }[] {
  const all = view.part.chapters.length
  if (all < 2 || view.part.live >= all) return []
  return [...Array.from({ length: all - 1 }, (_, i) => i + 1).filter(n => n > view.part.live).map(n => ({ value: String(n), label: `${chaptersWords(n)}: ${view.part.chapters.slice(0, n).slice(-1)[0]}` })), { value: 'all', label: W.partWhole(all) }]
}
/** "chapters 1 to 2", or null for the whole course. */
export const partWords = (view: Pick<QualityView, 'part'>): string | null => (view.part.next === null ? null : chaptersWords(view.part.next))

export const titleOf = (view: QualityView, check: CheckKind, key: string): string => (check === 'academic' ? W.courseName : view.lessons.find(l => l.key === key)?.title ?? '')

/** What a row says of its lesson, in the stage's words. */
export function lessonWords(l: LessonRow): string {
  if (l.state === 'missing') return W.stateMissing
  if (l.state === 'uncited') return W.stateUncited
  if (l.state === 'unchecked') return W.stateUnchecked
  const found = l.counts ? W.counts(l.counts) : ''
  return [l.state === 'old' ? W.stateOld : W.stateFresh(l.day), found].filter(Boolean).join(' — ')
}
export function reviewWords(r: QualityView['review']): string {
  if (r.state === 'missing' || r.state === 'uncited') return W.reviewMissing
  if (r.state === 'unchecked') return W.stateUnchecked
  return [r.state === 'old' ? W.stateOld : W.stateFresh(r.day), W.lowest(r.lowest)].join(' — ')
}

/** What still stands between the course and its sign-off, in the order it is done. */
export function openOf(view: QualityView): string[] {
  return [
    ...view.lessons.filter(l => l.state === 'missing' || l.state === 'unchecked' || l.state === 'old').map(l => `${W.openLesson(l.key.slice(1), l.title)} — ${l.state === 'missing' ? W.stateMissing : l.state === 'old' ? W.stateOld : W.stateUnchecked}`),
    ...view.items.filter(i => !i.made).map(i => W.openItem(i.key, i.title)),
    ...(view.review.state === 'fresh' ? [] : [`${W.openReview} — ${reviewWords({ ...view.review, lowest: 0 }).split(' — ')[0]}`]),
  ]
}

export type QualityAnswer =
  | { kind: 'saved'; message: string }
  /** The answer could not be used. Nothing is asked again by itself: the button to continue is pressed for the next request. */
  | { kind: 'again'; problems: string[] }
  | { kind: 'stopped'; message: string; problems: string[] }

export function qualityAnswerOf(ok: boolean, body: unknown, title: string): QualityAnswer {
  const b = isRecord(body) ? body : {}
  if (ok && b.state === 'saved') {
    const c = countsOf(b.counts)
    return { kind: 'saved', message: c ? W.savedClaims(title, c.look, c.missed) : W.savedReview(whole(b.lowest)) }
  }
  if (ok && b.state === 'running' && b.retry === true) return { kind: 'again', problems: texts(b.problems) }
  return { kind: 'stopped', message: qualityErrorOf(b), problems: texts(b.problems) }
}

/** What needs a look comes first, in this order; the rest is shown on request. */
const LOOK = ['not-supported', 'calculation-wrong', 'no-source']

/** A kept check as the server gave it; null when the answer is not one. */
export function keptOf(body: unknown): KeptCheck | null {
  if (!isRecord(body) || !isRecord(body.result) || text(body.key) === '') return null
  const r = body.result
  const base = { key: text(body.key), model: text(body.model), day: day(body.at), old: body.old === true }
  if (body.check === 'academic') {
    return {
      ...base, check: 'academic', title: W.courseName, overall: text(r.overall),
      areas: records(r.areas).map(a => ({ area: text(a.area), score: whole(a.score), findings: records(a.findings).map(f => ({ where: texts(f.where), problem: text(f.problem), suggestion: text(f.suggestion) })), more: whole(a.more) }))
        // The lowest score first; a 5 that still names something stands before one that does not.
        .sort((a, b) => a.score - b.score || b.findings.length - a.findings.length),
    }
  }
  const lines = records(r.statements).map(s => ({ at: text(s.at), section: text(s.section), text: text(s.text), verdict: text(s.verdict), sources: texts(s.sources), note: text(s.note), said: text(s.said) }))
  return {
    ...base, check: 'claims', title: text(body.title), unlisted: whole(r.unlisted),
    look: LOOK.flatMap(v => lines.filter(l => l.verdict === v)), fine: lines.filter(l => !LOOK.includes(l.verdict)),
    missed: records(r.missed).map(m => ({ at: text(m.at), section: text(m.section), text: text(m.text) })),
    aside: records(r.aside).map(m => ({ at: text(m.at), section: text(m.section), text: text(m.text), why: text(m.why) })),
    sources: records(body.sources).map(s => ({ id: text(s.id), title: text(s.title), publisher: text(s.publisher) })),
  }
}
