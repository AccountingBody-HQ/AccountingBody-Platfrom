// Building a course from our notes (CS1): the names a person types for notes, the address of a new course, and adding many
// notes at once; and what every change of a course's rows is held to (CS3). Used by the Courses screen's routes only; a planned course is never touched here (the routes refuse it).
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkRead } from '@/lib/db-check'
import { NOT_A_LESSON_ITEM } from '@/lib/course-kinds'
import { errorCode } from '@/lib/recycle-bin'
import { SITE_CODE_MAP } from '@/lib/site-codes'

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The most notes one press can find or add. */
export const NOTES_AT_ONCE = 100

/** `published` is false for a draft or an archived note: visitors do not see it, not even inside a published course. */
export interface FoundNote { id: string; title: string; slug: string; excerpt: string | null; read_time: number | null; published: boolean }
type Row = Omit<FoundNote, 'published'> & { status: string | null; content_id: string | null; wp_id: number | string | null }

/** What was typed, one name for each note: numbers, content ids (AB-ART-00001) or addresses, parted by commas, spaces or lines; none twice. */
export function noteNames(typed: string | null | undefined): string[] {
  const names = (typed ?? '').split(/[\s,;]+/).map((n) => n.trim().replace(/^https?:\/\/[^/]+/i, '').replace(/^\/?(articles|study\/[^/]+)\//i, '').replace(/[?#].*$/, '').replace(/^wp-(?=\d+$)/i, '').replace(/\/+$/, '')).filter(Boolean)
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
    const read = checkRead(await supabase.from('articles').select('id, title, slug, excerpt, read_time, status, content_id, wp_id').or(NOT_A_LESSON_ITEM).in(columns[kind], wanted), 'course notes lookup')
    if (!read.ok) return null
    rows.push(...((read.data ?? []) as Row[]))
  }
  const found: FoundNote[] = [], missing: string[] = []
  for (const name of names) {
    const kind = noteKind(name)
    const row = rows.find((r) => (kind === 'number' ? String(r.wp_id) === name : kind === 'content id' ? r.content_id === name.toUpperCase() : r.slug === name.toLowerCase()))
    if (!row) missing.push(name)
    else if (!found.some((f) => f.id === row.id)) found.push({ id: row.id, title: row.title, slug: row.slug, excerpt: row.excerpt, read_time: row.read_time, published: row.status === 'published' })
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

/** The longest title of a chapter or a lesson. */
export const ROW_TITLE_MOST = 300
/** The title of a chapter or a lesson, cleaned; or what to say of one that cannot be kept. */
export function rowTitle(typed: unknown, what: 'chapter' | 'lesson'): { ok: true; title: string } | { ok: false; error: string } {
  const title = typeof typed === 'string' ? typed.trim() : ''
  if (title === '') return { ok: false, error: `The ${what} needs a title.` }
  return title.length > ROW_TITLE_MOST ? { ok: false, error: `The title of the ${what} is too long (at most ${ROW_TITLE_MOST} characters).` } : { ok: true, title }
}

/** Whether a new order names exactly the rows that are there, each once. */
export const isWholeOrder = (order: readonly unknown[], there: readonly string[]): boolean =>
  order.length === there.length && new Set(order).size === order.length && order.every((id) => there.includes(id as string))

type NoteLink = { lesson_id: string; article_id: string; chapter_id: string }
/** The notes of a course that visitors can read (a draft, an archived note or one without a text is left out of the public page), each with its lesson and chapter. Null when a read failed. */
export async function shownNotes(supabase: SupabaseClient, courseId: string): Promise<NoteLink[] | null> {
  const read = checkRead(await supabase.from('course_lessons').select('id, chapter_id').eq('course_id', courseId), 'course lessons')
  if (!read.ok) return null
  const lessons = (read.data ?? []) as { id: string; chapter_id: string }[]
  if (lessons.length === 0) return []
  // A hundred ids for each question: a long course would make an address that the database refuses.
  const parts = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100))
  const links: { lesson_id: string; article_id: string }[] = [], shown = new Set<string>()
  for (const some of parts(lessons.map((l) => l.id))) {
    const linked = checkRead(await supabase.from('course_lesson_articles').select('lesson_id, article_id').in('lesson_id', some), 'course notes')
    if (!linked.ok) return null
    links.push(...((linked.data ?? []) as typeof links))
  }
  for (const some of parts(Array.from(new Set(links.map((k) => k.article_id))))) {
    const notes = checkRead(await supabase.from('articles').select('id').eq('status', 'published').neq('content', '').in('id', some), 'published notes of a course')
    if (!notes.ok) return null
    for (const n of (notes.data ?? []) as { id: string }[]) shown.add(n.id)
  }
  return links.filter((k) => shown.has(k.article_id)).map((k) => ({ ...k, chapter_id: lessons.find((l) => l.id === k.lesson_id)?.chapter_id ?? '' }))
}

/** Whether taking a chapter, a lesson or one note of a lesson out leaves visitors a course without any note, though it has one now. Null when a read failed. */
export async function leavesNoNote(supabase: SupabaseClient, courseId: string, gone: { chapterId: string } | { lessonId: string; articleId?: string }): Promise<boolean | null> {
  const links = await shownNotes(supabase, courseId)
  if (links === null) return null
  const goes = (k: NoteLink) =>
    'chapterId' in gone ? k.chapter_id === gone.chapterId : k.lesson_id === gone.lessonId && (gone.articleId === undefined || k.article_id === gone.articleId)
  return links.length > 0 && links.every(goes)
}

/** The key of one press (CS6): the row a press adds gets this id, so that the same press sent twice can never add it twice. Null when there is none. */
export const pressOf = (raw: unknown): string | null => (typeof raw === 'string' && UUID_RE.test(raw) ? raw.toLowerCase() : null)
/** The key of the row number `i` of one press (CS8): the press's own for the first, and one counted from it for each other, so that the same press sent again names the same rows. */
export const rowKeyOf = (press: string, i: number): string => press.slice(0, 28) + ((parseInt(press.slice(28), 16) ^ i) >>> 0).toString(16).padStart(8, '0')
/** Whether a write was refused because its row is there already. */
const isThere = (error: { code?: unknown } | null): boolean => error?.code === '23505'

export type AddPlace = { into: 'lesson'; lessonId: string } | { into: 'new-lesson'; chapterId: string; title: string } | { into: 'chapters' }
export type AddAnswer = { ok: true; added: number } | { ok: false; error: string; status: number }

const failed = (error: string, status = 500): AddAnswer => ({ ok: false, error, status })
const NOT_READ = 'Could not check this course. Nothing was changed.'
const NOT_ADDED = 'The notes could not be added. Nothing was changed.'
const UNSURE = 'The database did not answer, so the notes may or may not have been added. Look at the course before you add them again.'
/** A write without the database's own code was not answered: what it asked for may stand there. */
export const notAnswered = (error: { code?: unknown } | null): boolean => typeof error?.code !== 'string' || error.code === ''
const HALF = 'The notes were only partly added. Press the same button again to add the rest, or look at the course and take out what stands there.'
/** A write that did not go through: unsure when the database gave no answer (504: the page then says so, and the visitors' copy is read anew). */
const notDone = (error: { code?: unknown } | null): AddAnswer => (notAnswered(error) ? failed(UNSURE, 504) : failed(NOT_ADDED))

/**
 * Adds notes to a course in one go: to a lesson, as one new lesson, or as one chapter for each note. `articles` are read
 * by the caller (their titles name the new chapters and lessons). Every read comes before the first write; when a write
 * fails, what this call has made is taken away again, and a write that was not answered is said to be unsure.
 */
export async function addNotes(supabase: SupabaseClient, courseId: string, articles: readonly { id: string; title: string }[], place: AddPlace, press: string | null = null): Promise<AddAnswer> {
  const own = press ? { id: press } : {}
  const last = async (table: 'course_chapters' | 'course_lessons' | 'course_lesson_articles', order: string, column: string, value: string): Promise<number | null> => {
    const read = checkRead(await supabase.from(table).select(order).eq(column, value).order(order, { ascending: false }).limit(1).maybeSingle(), 'course next position')
    return read.ok ? Number((read.data as Record<string, unknown> | null)?.[order] ?? 0) : null
  }
  const link = (lessonId: string, notes: readonly { id: string }[], after = 0) => supabase.from('course_lesson_articles').insert(notes.map((n, i) => ({ lesson_id: lessonId, article_id: n.id, article_order: after + i + 1 })))
  /** What this very press made when it was sent before (CS8): the lessons named here that stand, each with its notes; notes that are missing are added. */
  const complete = async (lessons: readonly { id: string; notes: readonly { id: string }[] }[]): Promise<AddAnswer> => {
    for (const { id, notes } of lessons) {
      const there = checkRead(await supabase.from('course_lesson_articles').select('article_id, article_order').eq('lesson_id', id), 'course notes of the same press')
      if (!there.ok) return failed(UNSURE, 504)
      const links = (there.data ?? []) as { article_id: string; article_order: number | null }[]
      const missing = notes.filter((n) => !links.some((k) => k.article_id === n.id))
      if (missing.length === 0) continue
      const { error } = await link(id, missing, Math.max(0, ...links.map((k) => Number(k.article_order) || 0)))
      if (error) { console.error('course notes: link failed', errorCode(error)); return failed(UNSURE, 504) }
    }
    return { ok: true, added: articles.length }
  }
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
    if (isThere(error)) return failed('Some of these notes were just added to this lesson. Look at the course before you add more.', 409)
    if (error) { console.error('course notes: link failed', errorCode(error)); return notDone(error) }
    return { ok: true, added: fresh.length }
  }

  if (place.into === 'new-lesson') {
    const chapter = checkRead(await supabase.from('course_chapters').select('id').eq('id', place.chapterId).eq('course_id', courseId).maybeSingle(), 'course chapter check')
    if (!chapter.ok) return failed(NOT_READ)
    if (!chapter.data) return failed('This chapter is no longer in the course. Open the course again.', 404)
    const after = await last('course_lessons', 'lesson_order', 'chapter_id', place.chapterId)
    if (after === null) return failed(NOT_READ)
    const { data, error } = await supabase.from('course_lessons').insert({ ...own, chapter_id: place.chapterId, course_id: courseId, title: place.title, slug: address(), lesson_order: after + 1 }).select('id').single()
    // The same press again: its lesson stands. Whether the notes hang on it is looked at (CS8).
    if (press && isThere(error)) return complete([{ id: press, notes: articles }])
    if (error || !data) { console.error('course notes: lesson failed', errorCode(error)); return notDone(error) }
    const linked = await link(data.id, articles)
    if (!linked.error) return { ok: true, added: articles.length }
    if (press && isThere(linked.error)) return complete([{ id: press, notes: articles }])
    console.error('course notes: link failed', errorCode(linked.error))
    const undone = await supabase.from('course_lessons').delete().eq('id', data.id)
    return undone.error ? failed(HALF) : failed(NOT_ADDED)
  }

  const after = await last('course_chapters', 'chapter_order', 'course_id', courseId)
  if (after === null) return failed(NOT_READ)
  const made: string[] = []
  const undo = async (error: { code?: unknown } | null): Promise<AddAnswer> => {
    console.error('course notes: chapters failed', errorCode(error))
    if (made.length === 0) return notDone(error)
    const undone = await supabase.from('course_chapters').delete().in('id', made) // its lessons and links go with it
    return undone.error ? failed(HALF) : failed(NOT_ADDED)
  }
  const keys = press ? articles.map((_, i) => rowKeyOf(press, i)) : null
  /** The same press again (CS8): its chapters that stand each get the lesson and the note they are missing. */
  const again = async (own: readonly string[]): Promise<AddAnswer> => {
    const there = checkRead(await supabase.from('course_chapters').select('id').eq('course_id', courseId).in('id', [...own]), 'course chapters of the same press')
    if (!there.ok) return failed(UNSURE, 504)
    const stand = own.map((id, i) => ({ id, note: articles[i] })).filter((c) => ((there.data ?? []) as { id: string }[]).some((r) => r.id === c.id))
    const lessons = checkRead(await supabase.from('course_lessons').select('id').eq('course_id', courseId).in('id', [...own]), 'course lessons of the same press')
    if (!lessons.ok || stand.length === 0) return failed(UNSURE, 504)
    const bare = stand.filter((c) => !((lessons.data ?? []) as { id: string }[]).some((r) => r.id === c.id))
    if (bare.length > 0) {
      const { error } = await supabase.from('course_lessons').insert(bare.map((c) => ({ id: c.id, chapter_id: c.id, course_id: courseId, title: c.note.title, slug: address(), lesson_order: 1 })))
      if (error) { console.error('course notes: lessons failed', errorCode(error)); return failed(UNSURE, 504) }
    }
    return complete(stand.map((c) => ({ id: c.id, notes: [c.note] })))
  }
  // With a key every row names its id: in one insert the database takes a row without one as a row whose id is empty.
  const chapters = await supabase.from('course_chapters').insert(articles.map((a, i) => ({ ...(keys ? { id: keys[i] } : {}), course_id: courseId, chapter_title: a.title, chapter_order: after + i + 1 }))).select('id, chapter_order')
  if (keys && isThere(chapters.error)) return again(keys)
  if (chapters.error || !chapters.data) return undo(chapters.error)
  const inOrder = [...(chapters.data as { id: string; chapter_order: number }[])].sort((a, b) => a.chapter_order - b.chapter_order)
  made.push(...inOrder.map((c) => c.id))
  if (inOrder.length !== articles.length) return undo(null)
  const lessons = await supabase.from('course_lessons').insert(articles.map((a, i) => ({ ...(keys ? { id: keys[i] } : {}), chapter_id: inOrder[i].id, course_id: courseId, title: a.title, slug: address(), lesson_order: 1 }))).select('id, chapter_id')
  if (keys && isThere(lessons.error)) return again(keys)
  if (lessons.error || !lessons.data || lessons.data.length !== articles.length) return undo(lessons.error)
  const lessonOf = new Map((lessons.data as { id: string; chapter_id: string }[]).map((l) => [l.chapter_id, l.id]))
  const linked = await supabase.from('course_lesson_articles').insert(articles.map((a, i) => ({ lesson_id: lessonOf.get(inOrder[i].id), article_id: a.id, article_order: 1 })))
  if (keys && isThere(linked.error)) return again(keys)
  return linked.error ? undo(linked.error) : { ok: true, added: articles.length }
}
