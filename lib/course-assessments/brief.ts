// The assessments tool (release B3b): what ONE assessment item of a planned
// course is asked for, and what is stored of a checked answer. Everything
// comes from the approved design and the course's WRITTEN lessons; the server
// builds the brief itself and nothing the browser sends is used as a prompt.
// Pure: reads and returns values.
import { SUBJECT_KEYS, validateBrief } from '@/lib/content-engine'
import type { AssessmentOutput, Brief, CompiledPrompt, SubjectKey } from '@/lib/content-engine'
import { ASSESSMENT_BRIEF_LIMITS, CASE_ID } from '@/lib/content-engine/blueprints/course-assessment'
import { blocksForReader, validateBlocks } from '@/lib/content-engine/blocks'
import { blueprintFor, sectionsFor } from '@/lib/content-engine/blueprints/index'
import { canonicalJson, sha16 } from '@/lib/content-engine/canonical'
import { inline } from '@/lib/content-engine/render'
import { isAddedSubject, subjectFieldsOf } from '@/lib/content-studio/subject-rules'
import { jurisdictionOf, levelFieldsOf } from '@/lib/content-studio/qualification-levels'
import { isDay, type ApprovedDesign } from '@/lib/course-lessons/brief'
import type { PlanChoices } from '@/lib/course-planner/plan'
import type { Subject } from '@/lib/subjects-rules'

type Made<T> = ({ ok: true } & T) | { ok: false }
export type ItemKind = 'quiz' | 'exercise' | 'case'
const KINDS: readonly ItemKind[] = ['quiz', 'exercise', 'case']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** An assessment item as the approved design plans it. */
export interface DesignItem { key: string; kind: ItemKind; title: string; outcomes: string[] }

/**
 * The assessment items of a saved design, or null when they cannot be read as such: a1, a2, … in order, each of a
 * known kind with a title and at least one outcome, every outcome one of the design's own. Never throws.
 */
export function readItems(saved: unknown): DesignItem[] | null {
  const d = isRecord(saved) && isRecord(saved.courseDesign) ? saved.courseDesign : null
  if (!d || !Array.isArray(d.assessment) || !Array.isArray(d.outcomes)) return null
  const known = new Set(d.outcomes.filter(isRecord).map(o => text(o.id)))
  const items: DesignItem[] = []
  for (let i = 0; i < d.assessment.length; i++) {
    const a: unknown = d.assessment[i]
    if (!isRecord(a) || a.id !== `a${i + 1}` || !KINDS.includes(a.kind as ItemKind) || text(a.title).trim() === '' || !Array.isArray(a.outcomes)) return null
    const outcomes = a.outcomes.filter((o): o is string => typeof o === 'string')
    if (outcomes.length === 0 || outcomes.length !== a.outcomes.length || new Set(outcomes).size !== outcomes.length || !outcomes.every(o => known.has(o))) return null
    items.push({ key: a.id, kind: a.kind as ItemKind, title: text(a.title), outcomes })
  }
  return items.length ? items : null
}

/** The lessons of the design that serve an outcome the item proves, in the course's order: the item is set on exactly these. */
export function servingKeys(design: ApprovedDesign, item: DesignItem): string[] {
  return design.lessons.filter(l => l.outcomes.some(o => item.outcomes.includes(o))).map(l => l.key)
}

/** The sections of a lesson that TEACH: what comes next and the list of sources are no matter to set a question on. */
const NOT_TAUGHT = ['whats-next', 'sources-used']

/**
 * A written lesson's own text as an item is set on it: the heading and the text of the blocks of each section that
 * teaches, in the page's order. Longer than the brief's limit, it ends at the last whole line inside it. Never throws.
 */
export function lessonTextOf(sections: unknown): string {
  const most = ASSESSMENT_BRIEF_LIMITS.lessonTextChars
  const byId = new Map<string, string>()
  for (const s of Array.isArray(sections) ? sections.filter(isRecord) : []) byId.set(text(s.id), blocksForReader(validateBlocks(s.blocks, text(s.id)).blocks).trim())
  const whole = sectionsFor(blueprintFor('course-lesson')).filter(s => !NOT_TAUGHT.includes(s.id) && (byId.get(s.id) ?? '') !== '').map(s => `${s.title}\n${byId.get(s.id)}`).join('\n\n').trim()
  if (whole.length <= most) return whole
  const cut = whole.slice(0, most)
  return cut.slice(0, Math.max(cut.lastIndexOf('\n'), 1)).trim()
}

/** The date a tax item states: the NEWEST date its lessons state (each lesson's own "valid as at"). null when none of them states a day. */
export function itemDateOf(dates: readonly (string | null)[]): string | null {
  return dates.reduce<string | null>((newest, d) => (d !== null && isDay(d) && (newest === null || d > newest) ? d : newest), null)
}

/** One written lesson as the brief takes it. */
export interface KeptLesson { key: string; text: string }

/**
 * The engine brief of item `item`: the item and the text of every outcome it proves, the running case, and EVERY
 * lesson that serves one of its outcomes with its own written text (`kept` must hold exactly those, in the course's
 * order — an item is never set on the plan alone); for a tax course, the date its figures are stated as at.
 */
export function assessmentBriefOf(choices: PlanChoices, subjects: readonly Subject[], design: ApprovedDesign, item: DesignItem, kept: readonly KeptLesson[], validAsAt: string | null): Made<{ brief: Brief }> {
  const known = (SUBJECT_KEYS as readonly string[]).includes(choices.subject)
  if (!known && !isAddedSubject(choices.subject, subjects)) return { ok: false }
  const serving = servingKeys(design, item)
  if (serving.length === 0 || kept.length !== serving.length || !kept.every((k, i) => k.key === serving[i] && k.text.trim() !== '')) return { ok: false }
  const outcomes = item.outcomes.map(id => design.outcomes.find(o => o.id === id)).filter((o): o is { id: string; text: string } => o !== undefined)
  if (outcomes.length !== item.outcomes.length) return { ok: false }
  const brief: Brief = {
    contentType: 'course-assessment',
    topic: item.title,
    ...levelFieldsOf(choices.level, subjects),
    ...subjectFieldsOf(choices.subject, known ? (choices.subject as SubjectKey) : 'general', subjects),
    jurisdiction: jurisdictionOf(choices.level, subjects, choices.level.startsWith('eticpa') ? 'ethiopia' : 'uk-ifrs'),
    difficulty: choices.difficulty,
    assessment: {
      courseTitle: design.title !== '' ? design.title : choices.title,
      audience: design.audience,
      item: { id: item.key, kind: item.kind, title: item.title, outcomes },
      runningCase: design.runningCase,
      lessons: kept.map(k => {
        const lesson = design.lessons.find(l => l.key === k.key)
        // Only the outcomes this item proves: a question is never set on another one.
        return { id: k.key, title: lesson ? lesson.title : '', outcomes: lesson ? lesson.outcomes.filter(o => item.outcomes.includes(o)) : [], text: k.text }
      }),
    },
    ...(validAsAt ? { validAsAt } : {}),
  }
  const checked = validateBrief(brief)
  return checked.brief ? { ok: true, brief: checked.brief } : { ok: false }
}

/** The fingerprint of an item's own brief: what its making is tied to (the lessons' text is part of it, so a lesson written again ends the making). */
export function assessmentSha(brief: Brief): string {
  return sha16(canonicalJson(brief))
}

/**
 * A case's exhibit as the practice page shows it: every character escaped FIRST, then **bold** and *italic* marks,
 * a paragraph for each block of lines and a line break inside one. The gate lets no < or > through; this never trusts that.
 */
export function exhibitHtml(exhibit: string): string {
  return exhibit.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map(p => p.trim()).filter(Boolean).map(p => `<p>${p.split('\n').map(line => inline(line.trim())).join('<br />')}</p>`).join('')
}

/** What `course_assessment_store` takes of a checked answer: the set's own fields, the case (or null) and the questions as the engine made them. */
export interface StoredAssessment { set: Record<string, unknown>; case: { caseId: string; title: string; exhibit_html: string } | null; questions: AssessmentOutput['assessment']['questions'] }

export function storedOf(output: AssessmentOutput, compiled: CompiledPrompt, model: string, score: number): StoredAssessment {
  const a = output.assessment
  return {
    set: {
      title: output.title.trim(),
      excerpt: output.summary.trim(),
      difficulty: compiled.brief.difficulty,
      topic: a.questions[0]?.primaryTopic ?? '',
      prompt_id: compiled.promptId,
      prompt_version: compiled.promptVersion,
      model,
      quality_score: Math.max(0, Math.min(100, Math.round(score))),
    },
    case: a.case ? { caseId: CASE_ID, title: a.case.title.trim(), exhibit_html: exhibitHtml(a.case.exhibit) } : null,
    questions: a.questions,
  }
}
