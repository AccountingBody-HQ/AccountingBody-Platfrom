// A course published chapter by chapter (PG2, migrations/0080_seasons_and_chapters.sql): which chapter a lesson and a test stand in,
// and how many chapters visitors read already. Pure; the database keeps the same rules and has the last word.
import { servingKeys, type DesignItem } from './course-assessments/brief'
import type { ApprovedDesign } from './course-lessons/brief'

/** The place of a lesson's chapter in the design, from 1; 0 when it has none. */
export function chapterOf(design: Pick<ApprovedDesign, 'chapters' | 'lessons'>, lesson: string): number {
  const at = design.lessons.find(l => l.key === lesson)?.chapter
  return at === undefined ? 0 : design.chapters.findIndex(c => c.id === at) + 1
}
/** A test goes out with the last chapter that teaches what it asks. */
export const itemChapter = (design: ApprovedDesign, item: DesignItem): number => Math.max(...servingKeys(design, item).map(k => chapterOf(design, k)), 0) || Infinity

/** How many chapters visitors read: 0 of a course that is not published, Infinity of one that is published whole. */
export function chaptersLive(course: { status?: unknown; live_chapters?: unknown }): number {
  return course.status !== 'published' ? 0 : typeof course.live_chapters === 'number' ? course.live_chapters : Infinity
}
/** The chapters the next sign-off speaks of: a number, or null for the whole course. */
export const chaptersNext = (course: { release_chapters?: unknown }): number | null => (typeof course.release_chapters === 'number' ? course.release_chapters : null)
