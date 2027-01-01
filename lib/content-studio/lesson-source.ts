// A lesson of a published planned course as the source of its video, its short or its podcast episode (release YL1): the same
// shape as a study note, with its own address and the course's own level and subject. Only a lesson that visitors can open is
// ever a source; a draft is never read here. Server only.
import { cleanLessonHtml } from '@/lib/course-planned-html'
import { COURSE_KIND_PLANNED, LESSON_STATUS_LIVE } from '@/lib/course-kinds'
import { checkRead } from '@/lib/db-check'
import { getServerSupabase } from '@/lib/supabase-server'
import { FIND_MATCHES_MAX, wordPattern, type ContentFind, type ContentMatch } from './find-content'
import type { NoteRead, StudyNote } from './note'

type Row = Record<string, unknown>
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : ''), isRecord = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
/** A lesson has no number of the notes: its record's own id stands in its place. */
const LESSON_ID = new RegExp(`^LESSON-(${UUID})$`)
export const lessonIdOf = (raw: unknown): string | null => (typeof raw === 'string' ? LESSON_ID.exec(raw.trim())?.[1] ?? null : null)
const idFor = (article: unknown): string => `LESSON-${text(article)}`

interface Place { lesson: Row; course: Row }
/** Where these lessons stand: only those of a published planned course. null when it could not be read. */
async function placesOf(articles: readonly string[]): Promise<Map<string, Place> | null> {
  const out = new Map<string, Place>(), db = getServerSupabase('admin')
  if (articles.length === 0) return out
  const links = checkRead(await db.from('course_lesson_articles').select('lesson_id, article_id').in('article_id', articles).limit(400), 'content studio: lesson links')
  if (!links.ok) return null
  const linked = (links.data ?? []) as Row[]
  const lessons = linked.length ? checkRead(await db.from('course_lessons').select('id, slug, title, course_id').in('id', linked.map(l => l.lesson_id)).limit(400), 'content studio: lessons') : { ok: true as const, data: [] }
  if (!lessons.ok) return null
  const found = (lessons.data ?? []) as Row[]
  const courses = found.length ? checkRead(await db.from('courses').select('id, slug, title').in('id', Array.from(new Set(found.map(l => l.course_id)))).eq('kind', COURSE_KIND_PLANNED).eq('status', 'published').limit(400), 'content studio: courses') : { ok: true as const, data: [] }
  if (!courses.ok) return null
  for (const link of linked) {
    const lesson = found.find(l => l.id === link.lesson_id), course = ((courses.data ?? []) as Row[]).find(c => c.id === lesson?.course_id)
    if (lesson && course && text(lesson.slug) && text(course.slug)) out.set(String(link.article_id), { lesson, course })
  }
  return out
}

/** The whole lesson, as the script is written from it. */
export async function readLessonSource(article: string): Promise<NoteRead> {
  const db = getServerSupabase('admin')
  const read = checkRead(await db.from('articles').select('id, title, slug, content, canonical_owner').eq('id', article).eq('status', LESSON_STATUS_LIVE).limit(1).maybeSingle(), 'content studio: lesson')
  if (!read.ok) return { kind: 'error' }
  const row = read.data as Row | null
  if (!row || text(row.content) === '' || text(row.title) === '') return { kind: 'not-found' }
  const places = await placesOf([article])
  if (!places) return { kind: 'error' }
  const place = places.get(article)
  if (!place) return { kind: 'not-found' }
  const plan = checkRead(await db.from('course_plans').select('brief').eq('course_id', place.course.id).limit(1).maybeSingle(), 'content studio: course plan')
  if (!plan.ok) return { kind: 'error' }
  const brief = isRecord((plan.data as Row | null)?.brief) ? (plan.data as { brief: Row }).brief : {}
  // A lesson's own marks ([s2], its second source) mean nothing in a film, whose prompt numbers the lesson's PARTS that way (E1);
  // OW1: its written "Sources used" part goes with them, so no film, short or episode reads out a list of sources.
  const note: StudyNote = {
    contentId: idFor(row.id), title: text(row.title), slug: text(row.slug), category: text(brief.subject), categoryTitle: '', eticpaLevel: null, eticpaModule: null, html: cleanLessonHtml(text(row.content)), setTitle: null,
    home: row.canonical_owner === 'ethiotax' ? 'ethiotax.com' : 'accountingbody.com',
    lesson: { course: text(place.course.title), path: `/free-courses/${text(place.course.slug)}/learn/${text(place.lesson.slug)}`, level: text(brief.level) },
  }
  return { kind: 'found', note }
}

/** An address of a lesson, as a visitor's browser shows it. */
export const lessonAddressOf = (typed: string): { course: string; lesson: string } | null => {
  const m = /(?:^|\/)free-courses\/([a-z0-9-]+)\/learn\/([a-z0-9-]+)\/?(?:[?#].*)?$/.exec(typed.trim())
  return m ? { course: m[1], lesson: m[2] } : null
}
const matchOf = (row: Row, place: Place): ContentMatch => ({ contentId: idFor(row.id), title: text(row.title), kind: 'lesson', subjectTitle: text(place.course.title) })

/** So many titles are looked at before the lessons of hidden courses are left out: a word such as "introduction" stands in many. */
const LOOKED_AT = 200
/** Lessons by their address, or by words of their title; only those that visitors can open. */
export async function findLessons(ask: { address: { course: string; lesson: string } } | { words: readonly string[] }): Promise<ContentFind> {
  const db = getServerSupabase('admin')
  let ids: string[] | null = null
  if ('address' in ask) {
    const course = checkRead(await db.from('courses').select('id').eq('slug', ask.address.course).eq('kind', COURSE_KIND_PLANNED).eq('status', 'published').limit(1).maybeSingle(), 'content studio: course by address')
    if (!course.ok) return { kind: 'error' }
    const lesson = course.data ? checkRead(await db.from('course_lessons').select('id').eq('course_id', (course.data as Row).id).eq('slug', ask.address.lesson).limit(1).maybeSingle(), 'content studio: lesson by address') : { ok: true as const, data: null }
    if (!lesson.ok) return { kind: 'error' }
    const links = lesson.data ? checkRead(await db.from('course_lesson_articles').select('article_id').eq('lesson_id', (lesson.data as Row).id).limit(1), 'content studio: lesson item') : { ok: true as const, data: [] }
    if (!links.ok) return { kind: 'error' }
    ids = ((links.data ?? []) as Row[]).map(l => String(l.article_id))
    if (ids.length === 0) return { kind: 'matches', matches: [], more: false }
  }
  let query = db.from('articles').select('id, title').eq('status', LESSON_STATUS_LIVE)
  if (ids) query = query.in('id', ids)
  else for (const word of (ask as { words: readonly string[] }).words) query = query.ilike('title', wordPattern(word))
  const read = checkRead(await query.order('title', { ascending: true }).limit(LOOKED_AT), 'content studio: find lessons')
  if (!read.ok) return { kind: 'error' }
  const rows = (read.data ?? []) as Row[], places = await placesOf(rows.map(r => String(r.id)))
  if (!places) return { kind: 'error' }
  const matches = rows.flatMap(r => { const p = places.get(String(r.id)); return p && text(r.title) ? [matchOf(r, p)] : [] })
  return { kind: 'matches', matches: matches.slice(0, FIND_MATCHES_MAX), more: matches.length > FIND_MATCHES_MAX || rows.length === LOOKED_AT }
}
