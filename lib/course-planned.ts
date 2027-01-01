// A planned course as visitors read it (release B5): what its approved design promises, the day a lesson's facts hold for and
// the questions of its tests. A course and its tests are read from a PUBLISHED planned course, a lesson from an item of
// the status `lesson`, which only a published course's lessons have: a draft is never read here, whatever address is asked for. A failed read throws, so a page shows its error page and nothing half-read is cached.
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { guardCachedRead } from '@/lib/cache-guard'
import { fileFacts } from '@/lib/course-files-view'
import { filesFrom } from '@/lib/course-files-rows'
import { COURSE_KIND_PLANNED } from '@/lib/course-kinds'
import { cleanLessonSections } from '@/lib/course-planned-html'
import { wholeLesson } from '@/lib/course-lessons/brief'
import { readerHtml, readerSections } from '@/lib/lesson-form'
import { readBeside } from '@/lib/lesson-topics'
import { errorCode } from '@/lib/recycle-bin'
import { getServerSupabase } from '@/lib/supabase-server'
import type { QuizBankData } from '@/components/QuizBankRenderer'

export type ItemKind = 'quiz' | 'case' | 'exercise'
/** `after`: the address of the last lesson that serves the item; the item is offered at that lesson's end. */
export interface PlannedItem { key: string; kind: ItemKind; title: string; questions: number; /** Those the player can mark: a written answer has no mark. */ marked: number; after: string }
export interface PlannedCourse { /** PG2: of a course that goes out chapter by chapter, how many chapters stand here, how many it will have, and the names of those that follow; null of a whole course. */ growing: { now: number; of: number; next: string[] } | null; audience: string; prerequisites: string[]; outcomes: string[]; minutes: number; items: PlannedItem[]; /** PG2: what it gives its learners; `lesson` is the address of the lesson a file is used in, or null. */ files: PlannedFile[] }
export interface PlannedFile { title: string; about: string; address: string; facts: string; lesson: { slug: string; title: string } | null }
/** OW2: a lesson's page shows no source (OW1), so none is read for it. */
export interface PlannedLessonFacts { validAsAt: string | null; minutes: number | null; /** ED1: the lesson in its one editorial form, made from its checked blocks; '' when they cannot be read whole (its kept page is shown then). */ html: string }

type Row = Record<string, unknown>
const isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const list = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRecord) : [])
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [])
const KINDS: readonly string[] = ['quiz', 'case', 'exercise']

async function rows(what: string, read: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
  const { data, error } = await read
  if (error) throw new Error(`planned course: ${what} could not be read (${errorCode(error)})`)
  return list(data)
}

/** The published planned course behind an address: its id and the version it went live with; null when there is none. */
async function liveCourse(slug: string): Promise<{ id: string; version: number; design: Row; part: number | null } | null> {
  const db = getServerSupabase('publicRead')
  const course = (await rows('course', db.from('courses').select('id, live_chapters').eq('slug', slug).eq('status', 'published').eq('kind', COURSE_KIND_PLANNED).limit(1)))[0]
  if (!course) return null
  const saved = (await rows('design', db.from('course_designs').select('version, design').eq('course_id', course.id).eq('state', 'approved').limit(1)))[0]
  const design = isRecord(saved?.design) && isRecord(saved.design.courseDesign) ? saved.design.courseDesign : null
  if (!design) throw new Error('planned course: the approved design cannot be read')
  return { id: str(course.id), version: num(saved.version), design, part: typeof course.live_chapters === 'number' ? course.live_chapters : null }
}
/** PG2: a test stands for visitors when every lesson that teaches it does: the drafts of later chapters are never read. */
function testOut(live: { design: Row; part: number | null }, key: unknown): boolean {
  if (live.part === null) return true
  const proven = texts(list(live.design.assessment).find(a => a.id === key)?.outcomes), chapters = list(live.design.chapters).map(c => c.id)
  const serving = list(live.design.lessons).filter(l => texts(l.outcomes).some(o => proven.includes(o)))
  return serving.length > 0 && serving.every(l => { const at = chapters.indexOf(l.chapter); return at >= 0 && at < (live.part as number) })
}

export async function readPlannedCourse(slug: string): Promise<PlannedCourse | null> {
  const live = await liveCourse(slug)
  if (!live) return null
  const db = getServerSupabase('publicRead')
  const lessons = await rows('lessons', db.from('course_lessons').select('id, slug, title, lesson_key').eq('course_id', live.id).limit(200))
  const links = lessons.length ? await rows('links', db.from('course_lesson_articles').select('lesson_id, article_id').in('lesson_id', lessons.map(l => l.id)).limit(400)) : []
  const items = links.length ? await rows('texts', db.from('articles').select('id, read_time').in('id', links.map(l => l.article_id)).eq('status', 'lesson').limit(400)) : []
  const sets = await rows('tests', db.from('question_sets').select('id, item_key, title').eq('course_id', live.id).eq('design_version', live.version).limit(50)).then(all => all.filter(s => testOut(live, s.item_key)))
  const chapters = list(live.design.chapters)
  const questions = sets.length ? await rows('questions', db.from('questions').select('set_id, type, time_target_minutes').in('set_id', sets.map(s => s.id)).limit(1000)) : []
  const given = filesFrom(await rows('files', db.from('course_files').select('id, lesson_key, title, about, file_key, public_address, bytes').eq('course_id', live.id).order('created_at', { ascending: true }).limit(50)))
  // A file of a lesson that visitors cannot read yet waits with it.
  const read = new Set(links.filter(k => items.some(i => i.id === k.article_id)).map(k => k.lesson_id))
  const files = given.flatMap((f): PlannedFile[] => {
    const lesson = f.lesson === null ? null : lessons.find(l => l.lesson_key === f.lesson && read.has(l.id))
    return lesson === undefined ? [] : [{ title: f.title, about: f.about, address: f.address, facts: fileFacts(f), lesson: lesson && { slug: str(lesson.slug), title: str(lesson.title) } }]
  })
  const slugOf = (key: string) => str(lessons.find(l => l.lesson_key === key)?.slug)
  const tests = list(live.design.assessment).flatMap(a => {
    const set = sets.find(s => s.item_key === a.id), proven = texts(a.outcomes)
    if (!set || !KINDS.includes(str(a.kind))) return []
    const serving = list(live.design.lessons).filter(l => texts(l.outcomes).some(o => proven.includes(o)))
    return [{ key: str(a.id), kind: str(a.kind) as ItemKind, title: str(set.title) || str(a.title), questions: questions.filter(q => q.set_id === set.id).length, marked: questions.filter(q => q.set_id === set.id && q.type !== 'writing').length, after: slugOf(str((serving[serving.length - 1] ?? {}).id)) }]
  })
  return {
    growing: live.part === null ? null : { now: live.part, of: chapters.length, next: chapters.slice(live.part).map(c => str(c.title).trim()).filter(Boolean) },
    audience: str(live.design.audience).trim(), prerequisites: texts(live.design.prerequisites), outcomes: list(live.design.outcomes).map(o => str(o.text).trim()).filter(Boolean),
    minutes: items.reduce((n, a) => n + num(a.read_time), 0) + questions.reduce((n, q) => n + num(q.time_target_minutes), 0), items: tests, files,
  }
}

/** What a lesson of a published planned course rests on. `articleId` is the lesson's own item. */
export async function readPlannedLesson(articleId: string): Promise<PlannedLessonFacts> {
  const db = getServerSupabase('publicRead')
  const item = (await rows('lesson', db.from('articles').select('id, read_time, valid_as_at, content_blocks').eq('id', articleId).eq('status', 'lesson').limit(1)))[0]
  if (!item) return { validAsAt: null, minutes: null, html: '' }
  const kept = isRecord(item.content_blocks) ? item.content_blocks.sections : null, sections = wholeLesson(kept)
  const html = sections === null ? '' : readerHtml(readerSections(cleanLessonSections(sections), (await readBeside([articleId], 'publicRead')).get(articleId)))
  return { validAsAt: str(item.valid_as_at) || null, minutes: num(item.read_time) || null, html }
}

/** A question's options without the empty ones, and the place of the right one among them (-1 when it is empty itself). */
export function optionsOf(all: readonly unknown[], right: unknown): { options: string[]; correctIndex: number } {
  const kept = all.map((o, place) => ({ text: str(o), place })).filter(o => o.text.trim() !== '')
  return { options: kept.map(o => o.text), correctIndex: kept.findIndex(o => o.place === (typeof right === 'number' ? right : 0)) }
}

/** The questions of one test, in the shape the question player reads; null when the course has no such test. */
export async function readPlannedTest(slug: string, key: string): Promise<QuizBankData | null> {
  if (!/^a[1-9][0-9]?$/.test(key)) return null
  const live = await liveCourse(slug)
  if (!live || !testOut(live, key)) return null
  const db = getServerSupabase('publicRead')
  const set = (await rows('test', db.from('question_sets').select('id, title').eq('course_id', live.id).eq('design_version', live.version).eq('item_key', key).limit(1)))[0]
  if (!set) return null
  const questions = await rows('questions', db.from('questions').select('id, type, question_text, option_a, option_b, option_c, option_d, correct_index, explanation, writing_model_answer, writing_explanation, case_id, difficulty, time_target_minutes').eq('set_id', set.id).order('question_order', { ascending: true }).limit(100))
  const cases = await rows('exhibits', db.from('question_cases').select('case_id, title, exhibit_html').eq('set_id', set.id).limit(10))
  if (questions.length === 0) return null
  return {
    title: str(set.title), showTimer: false, showMap: questions.length > 1, theme: 'light',
    cases: cases.map(c => ({ caseId: str(c.case_id), title: str(c.title), exhibitHtml: str(c.exhibit_html) })),
    quizQuestions: questions.map((q, i) => ({
      id: `q${i + 1}`, type: q.type === 'writing' ? 'writing' as const : q.type === 'scenario' ? 'scenario' as const : 'multiple-choice' as const, questionText: str(q.question_text),
      ...(q.type === 'writing' ? { writingModelAnswer: str(q.writing_model_answer), writingExplanation: str(q.writing_explanation) } : { ...optionsOf([q.option_a, q.option_b, q.option_c, q.option_d], q.correct_index), explanation: str(q.explanation) }),
      ...(str(q.case_id) ? { caseId: str(q.case_id) } : {}), ...(num(q.time_target_minutes) ? { timeTargetMinutes: num(q.time_target_minutes) } : {}),
    })),
  }
}

// Kept for an hour, as the course and its lessons are; the tag `courses` renews all of them when a course goes live or is taken back.
const COURSE_KEY = ['public-planned-course', 'by-chapters'], LESSON_KEY = ['public-planned-lesson', 'one-form', 'beside'], TEST_KEY = ['public-planned-test']
const guardedCourse = guardCachedRead(COURSE_KEY, (slug: string) => unstable_cache(readPlannedCourse, COURSE_KEY, { revalidate: 3600, tags: ['courses', `course:${slug}`] })(slug))
const guardedLesson = guardCachedRead(LESSON_KEY, (id: string) => unstable_cache(readPlannedLesson, LESSON_KEY, { revalidate: 3600, tags: ['courses'] })(id))
const guardedTest = guardCachedRead(TEST_KEY, (slug: string, key: string) => unstable_cache(readPlannedTest, TEST_KEY, { revalidate: 3600, tags: ['courses', `course:${slug}`] })(slug, key))
export const getPlannedCourse = cache((slug: string) => guardedCourse(slug))
export const getPlannedLesson = cache((id: string) => guardedLesson(id))
export const getPlannedTest = cache((slug: string, key: string) => guardedTest(slug, key))
