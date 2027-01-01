/* eslint-disable @typescript-eslint/no-explicit-any */
// lib/ab-press-course.ts
// A course as Accounting Body Press prints it (BK1): an older course as it always was, or a course made in the Course
// Planner. Of a planned course the book holds exactly what visitors read: the published chapters, their lessons
// without the working marks, and the course's own tests. A lesson or a test that nobody signed is never read here.
import { COURSE_KIND_PLANNED } from "@/lib/course-kinds"
import { readPlannedCourse, readPlannedTest } from "@/lib/course-planned"
import { plainBlocks } from "@/components/book/LessonPrint"
import type { Block } from "@/lib/content-engine/types"
import { readerSections, renamedHtml, type TopicHeading } from "@/lib/lesson-form"
import { readTopics } from "@/lib/lesson-topics"
import { wholeLesson } from "@/lib/course-lessons/brief"
import { cleanLessonHtml, cleanLessonSections } from "@/lib/course-planned-html"
import { getCourseBySlug, type Course } from "@/lib/coursesNew"

/** What the admin sees when a planned course's tests could not be read whole. */
export const TESTS_READ_FAILED = "Could not read the tests of this course, so nothing was made. Please try again in a minute."

/** What the admin sees when a lesson no longer passes the rules for its blocks: a book is never made with a piece missing. */
export const LESSON_NOT_WHOLE = "A lesson of this course could not be read whole, so nothing was made. Please tell your adviser."

export interface BookExhibit { title: string; html: string }
export interface BookQuestion {
  questionText: string
  options: string[]
  correctIndex: number | null
  explanation: string
  /** A question of a planned course: its answer is printed as it was written, and no word of it is taken for a label. */
  own?: true
  /** A written task: it has a model answer and marking points in place of options. */
  written?: true
  /** Minutes the task is meant to take; 0 when it does not say. */
  minutes?: number
  modelAnswer?: string
  markingPoints?: string
  /** The case it is set on; only at the first question of that case. */
  exhibit?: BookExhibit
}

export const isPlanned = (course: { kind?: string | null }): boolean => course.kind === COURSE_KIND_PLANNED

/** The course for a book; null when there is none, or when a planned course is not published. */
export async function readBookCourse(slug: string): Promise<Course | null> {
  const course = await getCourseBySlug(slug, true)
  return course !== null && isPlanned(course) ? getCourseBySlug(slug) : course
}

/** The stored HTML of an article or a lesson as it is printed. */
export const printedHtml = (course: { kind?: string | null }, html: string | null | undefined): string => (isPlanned(course) ? renamedHtml(cleanLessonHtml(html ?? "")) : html ?? "")

export interface PrintedSection { id: string; title: string; blocks: Block[] }
/** A planned lesson's checked blocks without the working marks; null for an older article, and for a lesson whose blocks cannot be read (its HTML is printed then). */
export function printedSections(course: { kind?: string | null }, blocks: unknown, topics?: readonly TopicHeading[]): PrintedSection[] | null {
  const kept = isPlanned(course) && typeof blocks === "object" && blocks !== null ? (blocks as { sections?: unknown }).sections : null
  const sound = Array.isArray(kept) && kept.length > 0 && kept.every((x) => typeof x?.id === "string" && Array.isArray(x?.blocks))
  // The titles of the sections belong to the lesson's own form and are not kept with each lesson.
  if (!sound) return null
  // The reading leaves out a section or a block that it does not know; a screen may, a book may not (BK1's reading).
  const whole = wholeLesson(kept)
  if (whole === null) throw new Error(LESSON_NOT_WHOLE)
  return readerSections(cleanLessonSections(whole), topics)
}
/** What the templates draw of a planned lesson: its sections, and the same as plain blocks for the Word file and the page count. */
export function printedLesson(course: { kind?: string | null }, blocks: unknown, topics?: readonly TopicHeading[]): { sections: PrintedSection[]; body: any[] } | null {
  const sections = printedSections(course, blocks, topics)
  return sections === null ? null : { sections, body: plainBlocks(sections) }
}

/** The topic headings of a planned course's lessons, by item; none of an older course. */
export const printedTopics = async (course: { kind?: string | null }, ids: readonly string[]): Promise<Map<string, TopicHeading[]>> => (isPlanned(course) ? readTopics(ids, "admin") : new Map())

/** True when visitors can read the article: a planned course's published lessons have a status of their own. */
export const isOut = (status: unknown): boolean => status === "published" || status === "lesson"

/** Every question of a planned course's published tests, at the last lesson that each test serves. */
export async function plannedQuestions(course: Course): Promise<Map<string, BookQuestion[]>> {
  const plan = await readPlannedCourse(course.slug)
  if (!plan) throw new Error(TESTS_READ_FAILED)
  const lessons = course.chapters.flatMap((ch) => ch.lessons), byArticle = new Map<string, BookQuestion[]>()
  for (const item of plan.items) {
    const last = lessons.find((l) => l.slug === item.after)?.articles.slice(-1)[0]
    const test = await readPlannedTest(course.slug, item.key)
    if (!last || !test) throw new Error(TESTS_READ_FAILED)
    const told = new Set<string>()
    const questions = test.quizQuestions.map((q: any): BookQuestion => {
      const found = q.caseId && !told.has(q.caseId) ? (test.cases ?? []).find((c: any) => c.caseId === q.caseId) : undefined
      if (found) told.add(q.caseId)
      const exhibit = found ? { exhibit: { title: found.title, html: found.exhibitHtml ?? "" } } : {}
      return q.type === "writing"
        ? { own: true, questionText: q.questionText, options: [], correctIndex: null, explanation: "", written: true, minutes: q.timeTargetMinutes ?? 0, modelAnswer: q.writingModelAnswer ?? "", markingPoints: q.writingExplanation ?? "", ...exhibit }
        : { own: true, questionText: q.questionText, options: q.options ?? [], correctIndex: q.correctIndex ?? null, explanation: q.explanation ?? "", ...exhibit }
    })
    byArticle.set(last.id, [...(byArticle.get(last.id) ?? []), ...questions])
  }
  return byArticle
}

/** The lines of a text that is set in lines (a written task, a model answer, marking points), without the empty ones. */
export const linesOf = (text: string | null | undefined): string[] => (text ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

/** What stands in the answers: of a written task its model answer and its marking points, each under its name; of another question of a planned course its explanation. */
export const answerParts = (q: Partial<Pick<BookQuestion, "own" | "explanation" | "written" | "modelAnswer" | "markingPoints">>): [string, string][] =>
  !q.written ? (q.own && q.explanation ? [["", q.explanation]] : []) : ([["Model answer", q.modelAnswer ?? ""], ["Marking points", q.markingPoints ?? ""]] as [string, string][]).filter(([, text]) => text.trim() !== "")
