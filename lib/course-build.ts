// Building a course from our notes (CS1): the names a person types for notes, the address of a new course, and adding many
// notes at once. Used by the Courses screen's routes only; a planned course is never touched here (the routes refuse it).
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkRead } from '@/lib/db-check'
import { NOT_A_LESSON_ITEM } from '@/lib/course-kinds'
import { errorCode } from '@/lib/recycle-bin'
import { SITE_CODE_MAP } from '@/lib/site-codes'

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The most notes one press can find or add. */
export const NOTES_AT_ONCE = 100

export interface FoundNote { id: string; title: string; slug: string; excerpt: string | null; read_time: number | null }
type Row = FoundNote & { content_id: string | null; wp_id: number | string | null }

/** What was typed, one name for each note: numbers, content ids (AB-ART-00001) or addresses, parted by commas, spaces or lines; none twice. */
export function noteNames(typed: string | null | undefined): string[] {
  const names = (typed ?? '').split(/[\s,;]+/).map((n) => n.trim().replace(/^https?:\/\/[^/]+/i, '').replace(/^\/?(articles|study\/[^/]+)\//i, '').replace(/^wp-(?=\d+$)/i, '').replace(/\/+$/, '')).filter(Boolean)
  return Array.from(new Set(names))
}

export type NoteKind = 'number' | 'content id' | 'address'
export const noteKind = (name: string): NoteKind => (/^\d{1,9}$/.test(name) ? 'number' : /^AB-/i.test(name) ? 'content id' : 'address')

/** The web address made from a title: small Latin letters, digits and hyphens. */
export const addressOf = (title: string): string =>
  title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100).replace(/-+$/, '')

/** The named notes in the order they were typed, and the names that fit none. Null when a read failed. A lesson of a planned course is never found. */
export async function findNotes(supabase: SupabaseClient, names: readonly string[]): Promise<{ found: FoundNote[]; missing: string[] } | null> {
  const columns = { number: 'wp_id', 'content id': 'content_id', address: 'slug' } as const
  const rows: Row[] = []
  for (const kind of Object.keys(columns) as NoteKind[]) {
    const wanted = names.filter((n) => noteKind(n) === kind).map((n) => (kind === 'content id' ? n.toUpperCase() : kind === 'address' ? n.toLowerCase() : n))
    if (wanted.length === 0) continue
    const read = checkRead(await supabase.from('articles').select('id, title, slug, excerpt, read_time, content_id, wp_id').or(NOT_A_LESSON_ITEM).in(columns[kind], wanted), 'course notes lookup')
    if (!read.ok) return null
    rows.push(...((read.data ?? []) as Row[]))
  }
  const found: FoundNote[] = [], missing: string[] = []
  for (const name of names) {
    const kind = noteKind(name)
    const row = rows.find((r) => (kind === 'number' ? String(r.wp_id) === name : kind === 'content id' ? r.content_id === name.toUpperCase() : r.slug === name.toLowerCase()))
    if (!row) missing.push(name)
    else if (!found.some((f) => f.id === row.id)) found.push({ id: row.id, title: row.title, slug: row.slug, excerpt: row.excerpt, read_time: row.read_time })
  }
  return { found, missing }
}

/**
 * The details of a course a request may change, checked one by one. Its web address is never among them: a published
 * course would lose its links. The owner of the canonical address sets the platform with it.
 */
export function courseFields(body: Record<string, unknown>): { ok: true; fields: Record<string, unknown> } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error })
  const fields: Record<string, unknown> = {}
  if ('title' in body) {
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (!title) return no('The course needs a title.')
    if (title.length > 200) return no('The title is too long (at most 200 characters).')
    fields.title = title
  }
  if ('description' in body) {
    if (typeof body.description !== 'string') return no('The description could not be read.')
    if (body.description.length > 5000) return no('The description is too long (at most 5,000 characters).')
    fields.description = body.description.trim()
  }
  if ('level' in body) {
    // EthioTax's courses carry the level of their qualification (“Level 1”); it can be put back after another was chosen.
    const level = typeof body.level === 'string' ? body.level.trim() : ''
    if (!/^(beginner|intermediate|advanced|level [1-9])$/i.test(level)) return no('Choose a level.')
    fields.level = level
  }
  if ('status' in body) {
    if (!['draft', 'published', 'archived'].includes(body.status as string)) return no('Choose a status.')
    fields.status = body.status
  }
  if ('is_featured' in body) {
    if (typeof body.is_featured !== 'boolean') return no('The choice for the homepage could not be read.')
    fields.is_featured = body.is_featured
  }
  if ('show_on_sites' in body) {
    const sites = Array.isArray(body.show_on_sites) ? Array.from(new Set(body.show_on_sites.map((s) => SITE_CODE_MAP[String(s)] ?? s))) : []
    if (sites.length === 0) return no('Choose at least one site. To hide the course, set it to draft.')
    if (sites.some((s) => s !== 'ab' && s !== 'et')) return no('Choose from the two sites.')
    fields.show_on_sites = sites
  }
  if ('canonical_owner' in body) {
    if (body.canonical_owner !== 'accountingbody' && body.canonical_owner !== 'ethiotax') return no('Choose which site owns the course.')
    fields.canonical_owner = body.canonical_owner
    fields.platform = body.canonical_owner === 'ethiotax' ? 'et' : 'ab'
  }
  return Object.keys(fields).length === 0 ? no('There is nothing to change.') : { ok: true, fields }
}

export type AddPlace = { into: 'lesson'; lessonId: string } | { into: 'new-lesson'; chapterId: string; title: string } | { into: 'chapters' }
export type AddAnswer = { ok: true; added: number } | { ok: false; error: string; status: number }

const failed = (error: string, status = 500): AddAnswer => ({ ok: false, error, status })
const NOT_READ = 'Could not check this course. Nothing was changed.'
const NOT_ADDED = 'The notes could not be added. Nothing was changed.'
const HALF = 'The notes were only partly added. Open the course again and look at what stands there.'

/**
 * Adds notes to a course in one go: to a lesson, as one new lesson, or as one chapter for each note. `articles` are read
 * by the caller (their titles name the new chapters and lessons). Every read comes before the first write; when a write
 * fails, what this call has made is taken away again.
 */
export async function addNotes(supabase: SupabaseClient, courseId: string, articles: readonly { id: string; title: string }[], place: AddPlace): Promise<AddAnswer> {
  const last = async (table: 'course_chapters' | 'course_lessons' | 'course_lesson_articles', order: string, column: string, value: string): Promise<number | null> => {
    const read = checkRead(await supabase.from(table).select(order).eq(column, value).order(order, { ascending: false }).limit(1).maybeSingle(), 'course next position')
    return read.ok ? Number((read.data as Record<string, unknown> | null)?.[order] ?? 0) : null
  }
  const link = (lessonId: string, notes: readonly { id: string }[], after = 0) => supabase.from('course_lesson_articles').insert(notes.map((n, i) => ({ lesson_id: lessonId, article_id: n.id, article_order: after + i + 1 })))
  const address = () => `${courseId}-${Math.random().toString(36).slice(2, 10)}`

  if (place.into === 'lesson') {
    const lesson = checkRead(await supabase.from('course_lessons').select('id').eq('id', place.lessonId).eq('course_id', courseId).maybeSingle(), 'course lesson check')
    if (!lesson.ok) return failed(NOT_READ)
    if (!lesson.data) return failed('This lesson is no longer in the course. Open the course again.', 404)
    const there = checkRead(await supabase.from('course_lesson_articles').select('article_id').eq('lesson_id', place.lessonId), 'course lesson notes')
    if (!there.ok) return failed(NOT_READ)
    const held = new Set(((there.data ?? []) as { article_id: string }[]).map((r) => r.article_id))
    const fresh = articles.filter((a) => !held.has(a.id))
    if (fresh.length === 0) return failed('These notes are already in the lesson.', 409)
    const after = await last('course_lesson_articles', 'article_order', 'lesson_id', place.lessonId)
    if (after === null) return failed(NOT_READ)
    const { error } = await link(place.lessonId, fresh, after)
    if (error) { console.error('course notes: link failed', errorCode(error)); return failed(NOT_ADDED) }
    return { ok: true, added: fresh.length }
  }

  if (place.into === 'new-lesson') {
    const chapter = checkRead(await supabase.from('course_chapters').select('id').eq('id', place.chapterId).eq('course_id', courseId).maybeSingle(), 'course chapter check')
    if (!chapter.ok) return failed(NOT_READ)
    if (!chapter.data) return failed('This chapter is no longer in the course. Open the course again.', 404)
    const after = await last('course_lessons', 'lesson_order', 'chapter_id', place.chapterId)
    if (after === null) return failed(NOT_READ)
    const { data, error } = await supabase.from('course_lessons').insert({ chapter_id: place.chapterId, course_id: courseId, title: place.title, slug: address(), lesson_order: after + 1 }).select('id').single()
    if (error || !data) { console.error('course notes: lesson failed', errorCode(error)); return failed(NOT_ADDED) }
    const linked = await link(data.id, articles)
    if (!linked.error) return { ok: true, added: articles.length }
    console.error('course notes: link failed', errorCode(linked.error))
    const undone = await supabase.from('course_lessons').delete().eq('id', data.id)
    return failed(undone.error ? HALF : NOT_ADDED)
  }

  const after = await last('course_chapters', 'chapter_order', 'course_id', courseId)
  if (after === null) return failed(NOT_READ)
  const made: string[] = []
  const undo = async (error: unknown): Promise<AddAnswer> => {
    console.error('course notes: chapters failed', errorCode(error))
    if (made.length === 0) return failed(NOT_ADDED)
    const undone = await supabase.from('course_chapters').delete().in('id', made) // its lessons and links go with it
    return failed(undone.error ? HALF : NOT_ADDED)
  }
  const chapters = await supabase.from('course_chapters').insert(articles.map((a, i) => ({ course_id: courseId, chapter_title: a.title, chapter_order: after + i + 1 }))).select('id, chapter_order')
  if (chapters.error || !chapters.data) return undo(chapters.error)
  const inOrder = [...(chapters.data as { id: string; chapter_order: number }[])].sort((a, b) => a.chapter_order - b.chapter_order)
  made.push(...inOrder.map((c) => c.id))
  if (inOrder.length !== articles.length) return undo(null)
  const lessons = await supabase.from('course_lessons').insert(articles.map((a, i) => ({ chapter_id: inOrder[i].id, course_id: courseId, title: a.title, slug: address(), lesson_order: 1 }))).select('id, chapter_id')
  if (lessons.error || !lessons.data || lessons.data.length !== articles.length) return undo(lessons.error)
  const lessonOf = new Map((lessons.data as { id: string; chapter_id: string }[]).map((l) => [l.chapter_id, l.id]))
  const linked = await supabase.from('course_lesson_articles').insert(articles.map((a, i) => ({ lesson_id: lessonOf.get(inOrder[i].id), article_id: a.id, article_order: 1 })))
  return linked.error ? undo(linked.error) : { ok: true, added: articles.length }
}
