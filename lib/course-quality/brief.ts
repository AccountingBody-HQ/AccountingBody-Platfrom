// What the two quality checks of a planned course read (release B4; stage 6 of the Course Planner). Everything comes
// from the database: a written lesson's own blocks, the sources it cites with the passages that were kept, the
// approved design and the assessment items. Nothing the browser sends is part of a prompt. Pure: reads and returns values.
import { sentencesOf } from '@/lib/content-engine'
import type { AcademicInput, ClaimsInput, ClaimsSection, KeptSource } from '@/lib/content-engine'
import { sectionsFor, blueprintFor } from '@/lib/content-engine/blueprints/index'
import { blocksToText, validateBlocks } from '@/lib/content-engine/blocks'
import { CHECK_LIMITS } from '@/lib/content-engine/check-limits'
import type { DesignItem } from '@/lib/course-assessments/brief'
import type { ApprovedDesign } from '@/lib/course-lessons/brief'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** The section that lists the sources: it says what was taken from each, and states nothing of the subject. */
const NOT_CHECKED = ['sources-used']

/** A stored lesson's sections as the checks read them: the blueprint's order and titles, plain text with the [sN] marks left in. */
export function checkedSections(sections: unknown): ClaimsSection[] {
  const byId = new Map<string, string>()
  for (const s of Array.isArray(sections) ? sections.filter(isRecord) : []) byId.set(text(s.id), blocksToText(validateBlocks(s.blocks, text(s.id)).blocks).trim())
  return sectionsFor(blueprintFor('course-lesson')).filter(s => !NOT_CHECKED.includes(s.id) && (byId.get(s.id) ?? '') !== '').map(s => ({ id: s.id, title: s.title, text: byId.get(s.id) as string }))
}

export interface WrittenLesson { key: string; title: string; sections: ClaimsSection[]; sources: KeptSource[] }

export function claimsInputOf(lesson: WrittenLesson): ClaimsInput {
  return { lessonKey: lesson.key, title: lesson.title, sections: lesson.sections, sources: lesson.sources }
}

/** One question of a kept item, as its row holds it. */
export interface KeptQuestion { text: string; options: string[]; correct: number | null; explanation: string; modelAnswer: string; markingPoints: string }
export interface KeptItem { key: string; exhibit: { title: string; text: string } | null; questions: KeptQuestion[] }

/** A question with everything a reviewer must judge: its options, the right one, why; or its model answer and marking points. */
export function questionWords(q: KeptQuestion): string {
  const options = q.options.map((o, i) => `${'ABCD'[i] ?? '?'}. ${o}`)
  return [
    q.text, ...options,
    ...(q.correct !== null && options[q.correct] ? [`Answer: ${'ABCD'[q.correct]}. ${q.explanation}`.trim()] : []),
    ...(q.modelAnswer !== '' ? [`Model answer: ${q.modelAnswer}`] : []),
    ...(q.markingPoints !== '' ? [`Marking points:\n${q.markingPoints}`] : []),
  ].join('\n').slice(0, CHECK_LIMITS.questionChars)
}

/** The whole course as the academic review reads it. `level` is the plan's level in words. */
export function reviewInputOf(level: string, design: ApprovedDesign, planned: string, lessons: readonly WrittenLesson[], plan: readonly DesignItem[], kept: readonly KeptItem[]): AcademicInput {
  return {
    courseTitle: (design.title !== '' ? design.title : planned).slice(0, CHECK_LIMITS.titleChars),
    audience: design.audience.slice(0, CHECK_LIMITS.lineChars),
    level: level.slice(0, CHECK_LIMITS.titleChars),
    prerequisites: design.prerequisites.map(p => p.trim().slice(0, CHECK_LIMITS.lineChars)).filter(Boolean).slice(0, CHECK_LIMITS.outcomes),
    runningCase: `${design.runningCase.name}: ${design.runningCase.about}`.slice(0, CHECK_LIMITS.lineChars),
    outcomes: design.outcomes.map(o => ({ id: o.id, text: o.text })),
    lessons: lessons.map(l => ({ key: l.key, title: l.title, text: l.sections.map(s => `${s.title}\n${s.text}`).join('\n\n') })),
    items: plan.map(item => {
      const made = kept.find(k => k.key === item.key)
      const words = (made?.questions ?? []).map(questionWords)
      if (made?.exhibit && words.length > 0) words[0] = `Exhibit for every question of this item — ${made.exhibit.title}\n${made.exhibit.text}\n\n${words[0]}`.slice(0, CHECK_LIMITS.questionChars)
      return { key: item.key, kind: item.kind, title: item.title, outcomes: item.outcomes, questions: words }
    }),
  }
}

/** How many sentences of a lesson the claims check is given. */
export const sentencesIn = (lesson: WrittenLesson): number => sentencesOf(lesson.sections).length
