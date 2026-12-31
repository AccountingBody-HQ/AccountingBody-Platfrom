// app/api/roodber8/courses/[courseId]/route.ts
// Admin CRUD for a single course — chapters, lessons, and lesson-article links.
// Separate from lib/coursesNew.ts (the public-facing data layer, untouched).

import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { checkRead } from '@/lib/db-check'
import { reportServerError } from '@/lib/report-error'
import { refreshCourseCaches } from '@/lib/course-cache'
import { COURSE_GONE, COURSE_SYSTEM_MESSAGES, TIE_REFUSED, isPlannedCourse } from '@/lib/course-kinds'
import { clearCourseSystemRows, lessonItemsAmong } from '@/lib/course-guards'
import { NOTES_AT_ONCE, UUID_RE, addNotes, courseFields, isWholeOrder, leavesNoNote, notAnswered, pressOf, rowTitle, shownNotes, type AddPlace } from '@/lib/course-build'
import {
  DELETE_FAILED,
  DELETE_UNSURE,
  dropBinCopy,
  errorCode,
  keepCopyBeforeDelete,
  snapshotChapter,
  snapshotCourse,
  snapshotLesson,
  snapshotRows,
} from '@/lib/recycle-bin'

export const runtime = 'nodejs'
export const maxDuration = 60

function getClient() {
  return getServerSupabase('admin')
}

// Answers for a check that could not be read; the action stops before any write.
function courseCheckFailed() {
  return NextResponse.json({ error: 'Could not check this course. Nothing was changed.' }, { status: 500 })
}

// A delete that failed after its recycle bin copy was kept: code in the log only.
function deleteFailed(action: string, error: unknown) {
  console.error(`courses/[courseId] ${action} failed`, errorCode(error))
  // CS8: a delete the database did not answer may have been done.
  if (notAnswered(error as { code?: unknown } | null)) {
    refreshCourseCaches()
    return NextResponse.json({ error: DELETE_UNSURE, unsure: true }, { status: 504 })
  }
  return NextResponse.json({ error: DELETE_FAILED }, { status: 500 })
}

// A course that could not be read is said so: it is never shown as a course without chapters.
function readFailed() {
  return NextResponse.json({ error: 'This course could not be read just now. Please try again.' }, { status: 500 })
}

// A write that failed: code in the log only, never the database's own words. An order is written row by row and may have
// failed half-way, and a write that was not answered may stand: the visitors' copy is refreshed all the same.
function writeFailed(action: string, error: unknown) {
  console.error(`courses/[courseId] ${action} failed`, errorCode(error))
  refreshCourseCaches()
  if (notAnswered(error as { code?: unknown } | null)) return NextResponse.json({ error: 'The database did not answer, so it is not known whether this was saved.', unsure: true }, { status: 504 })
  return NextResponse.json({ error: 'The change could not be saved. Please try again.' }, { status: 500 })
}

function nextPositionFailed() {
  return NextResponse.json({ error: 'Could not work out the next position. Nothing was added.' }, { status: 500 })
}

// An order from a page that does not know every row of today is refused whole: rows it lacks would share a place with others.
function orderIsOld() {
  return NextResponse.json({ error: 'The course has changed since this page read it, so the new order was not saved.' }, { status: 409 })
}

// Something another page has deleted in the meantime: never "saved".
function notThere(what: 'chapter' | 'lesson') {
  return NextResponse.json({ error: `This ${what} is no longer in the course. Nothing was saved.` }, { status: 404 })
}

// A published course is not emptied: its last note stays until it is a draft.
const LAST_NOTE = 'This would take the last note out of a published course, and visitors would find it empty. Set the course to draft first. Nothing was changed.'

// ── Row types ────────────────────────────────────────────────────────────────

interface CourseRow {
  id:              string
  title:           string
  slug:            string
  description:     string | null
  level:           string | null
  status:          string
  is_featured:     boolean
  show_on_sites:   string[]
  canonical_owner: string
  kind?:           string | null
}

interface ChapterRow {
  id:            string
  chapter_title: string
  chapter_order: number
}

interface LessonRow {
  id:           string
  title:        string
  slug:         string
  lesson_order: number
  chapter_id:   string
}

interface LessonArticleLinkRow {
  lesson_id:     string
  article_order: number
  article_id:    string
}

interface ArticleRow {
  id:        string
  title:     string
  slug:      string
  excerpt:   string | null
  read_time: number | null
  status:    string | null
}

// ── GET /api/roodber8/courses/[courseId]
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ courseId: string }> }
) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const { courseId } = await params
  const supabase = getClient()

  // Query 1 — course
  if (!UUID_RE.test(courseId)) return NextResponse.json({ error: 'Course not found' }, { status: 404 })
  const courseRead = checkRead(
    await supabase
      .from('courses')
      .select('id, title, slug, description, level, status, is_featured, show_on_sites, canonical_owner, kind')
      .eq('id', courseId)
      .maybeSingle(),
    'course editor: course',
  )
  if (!courseRead.ok) return readFailed()
  if (!courseRead.data) return NextResponse.json({ error: COURSE_GONE }, { status: 404 })

  const course = courseRead.data as unknown as CourseRow

  // Query 2 — chapters (flat)
  const chaptersRead = checkRead(
    await supabase
      .from('course_chapters')
      .select('id, chapter_title, chapter_order')
      .eq('course_id', courseId)
      .order('chapter_order', { ascending: true })
      .order('id', { ascending: true }),
    'course editor: chapters',
  )
  if (!chaptersRead.ok) return readFailed()
  const chapters = (chaptersRead.data ?? []) as ChapterRow[]

  // Query 3 — lessons (flat)
  const lessonsRead = checkRead(
    await supabase
      .from('course_lessons')
      .select('id, title, slug, lesson_order, chapter_id')
      .eq('course_id', courseId)
      .order('lesson_order', { ascending: true })
      .order('id', { ascending: true }),
    'course editor: lessons',
  )
  if (!lessonsRead.ok) return readFailed()
  const lessons = (lessonsRead.data ?? []) as LessonRow[]
  const lessonIds = lessons.map(l => l.id)

  // Query 4a — lesson-article links (flat, no embed — Rule 52)
  let links: LessonArticleLinkRow[] = []
  if (lessonIds.length > 0) {
    const linksRead = checkRead(
      await supabase
        .from('course_lesson_articles')
        .select('lesson_id, article_order, article_id')
        .in('lesson_id', lessonIds)
        .order('article_order', { ascending: true })
        .order('article_id', { ascending: true }),
      'course editor: notes of lessons',
    )
    if (!linksRead.ok) return readFailed()
    links = (linksRead.data ?? []) as LessonArticleLinkRow[]
  }

  // Query 4b — articles by id (flat)
  const articleIds = Array.from(new Set(links.map(l => l.article_id)))
  let articlesById = new Map<string, ArticleRow>()
  if (articleIds.length > 0) {
    const articlesRead = checkRead(
      await supabase.from('articles').select('id, title, slug, excerpt, read_time, status').in('id', articleIds),
      'course editor: notes',
    )
    if (!articlesRead.ok) return readFailed()
    articlesById = new Map(((articlesRead.data ?? []) as ArticleRow[]).map(a => [a.id, a]))
  }

  // Assemble
  const resultChapters = chapters.map(ch => {
    const chapterLessons = lessons
      .filter(l => l.chapter_id === ch.id)
      .sort((a, b) => a.lesson_order - b.lesson_order)
      .map(l => {
        const articles = links
          .filter(link => link.lesson_id === l.id)
          .sort((a, b) => a.article_order - b.article_order)
          .map(link => {
            const article = articlesById.get(link.article_id)
            if (!article) return null
            return {
              id:            article.id,
              title:         article.title,
              slug:          article.slug,
              excerpt:       article.excerpt ?? undefined,
              read_time:     article.read_time ?? undefined,
              published:     article.status === 'published',
              article_order: link.article_order,
            }
          })
          .filter((a): a is NonNullable<typeof a> => a !== null)

        return {
          id:           l.id,
          title:        l.title,
          slug:         l.slug,
          lesson_order: l.lesson_order,
          articles,
        }
      })

    return {
      id:            ch.id,
      chapter_title: ch.chapter_title,
      chapter_order: ch.chapter_order,
      lessons:       chapterLessons,
    }
  })

  return NextResponse.json({
    course: {
      id:              course.id,
      title:           course.title,
      slug:            course.slug,
      description:     course.description ?? '',
      level:           course.level ?? 'beginner',
      status:          course.status,
      is_featured:     course.is_featured,
      show_on_sites:   course.show_on_sites,
      canonical_owner: course.canonical_owner,
      planned:         isPlannedCourse(course),
    },
    chapters: resultChapters,
  })
}

// ── PATCH /api/roodber8/courses/[courseId]
// body: { action: string, ...actionFields }
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ courseId: string }> }
) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const { courseId } = await params
  const supabase = getClient()

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch (error) {
    reportServerError('admin course update request unreadable', error, { area: 'admin' })
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const action = body.action as string | undefined

  // A planned course is built by the course system: no action here changes
  // it. The whole row is read so the check also works on a database that has
  // no `kind` column yet. A failed read stops before any write.
  const kindRead = checkRead(
    await supabase.from('courses').select('*').eq('id', courseId).maybeSingle(),
    'course kind check',
  )
  if (!kindRead.ok) return courseCheckFailed()
  if (!kindRead.data) return NextResponse.json({ error: 'This course no longer exists.' }, { status: 404 })
  if (isPlannedCourse(kindRead.data))
    return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.plannedCourse }, { status: 409 })
  const published = kindRead.data.status === 'published'

  // ── update_metadata ──────────────────────────────────────────────────────
  if (action === 'update_metadata') {
    const checked = courseFields(body)
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 })

    // A course is published only when a lesson of it holds a published note, and the last of these is not taken out while it is published
    // (LAST_NOTE, below). Both look once: two people in the same second can still pass each other.
    if (checked.fields.status === 'published') {
      const notes = await shownNotes(supabase, courseId)
      if (notes === null) return courseCheckFailed()
      if (notes.length === 0)
        return NextResponse.json({ error: 'This course has no lesson with a published note yet, so it cannot be published.' }, { status: 409 })
    }

    const { error } = await supabase
      .from('courses')
      .update({ ...checked.fields, updated_at: new Date().toISOString() })
      .eq('id', courseId)

    if (error) return writeFailed('update_metadata', error)
    refreshCourseCaches()
    return NextResponse.json({ success: true })
  }

  // ── add_notes: many notes in one go (lib/course-build.ts) ──
  if (action === 'add_notes') {
    const ids = body.articleIds
    const place = body.place as Partial<Record<'into' | 'lessonId' | 'chapterId' | 'title', unknown>> | null | undefined
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > NOTES_AT_ONCE || !ids.every((id) => typeof id === 'string' && UUID_RE.test(id)) || new Set(ids).size !== ids.length)
      return NextResponse.json({ error: `Choose between 1 and ${NOTES_AT_ONCE} notes.` }, { status: 400 })
    const isId = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v)
    const lessonTitle = typeof place?.title === 'string' ? place.title.trim().slice(0, 300) : ''
    const to: AddPlace | null =
      place?.into === 'chapters' ? { into: 'chapters' }
      : place?.into === 'lesson' && isId(place.lessonId) ? { into: 'lesson', lessonId: place.lessonId }
      : place?.into === 'new-lesson' && isId(place.chapterId) ? { into: 'new-lesson', chapterId: place.chapterId, title: lessonTitle }
      : null
    if (!to) return NextResponse.json({ error: 'Choose where the notes go.' }, { status: 400 })

    // A lesson written by the course system belongs to its planned course only.
    const lessonItem = await lessonItemsAmong(supabase, ids, 'courses/[courseId]: article kinds before add')
    if (lessonItem === null) return courseCheckFailed()
    if (lessonItem) return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.lessonItemLink }, { status: 409 })
    const notesRead = checkRead(await supabase.from('articles').select('id, title').in('id', ids), 'course notes before add')
    if (!notesRead.ok) return courseCheckFailed()
    const titles = new Map(((notesRead.data ?? []) as { id: string; title: string }[]).map((n) => [n.id, n.title]))
    const notes = (ids as string[]).flatMap((id) => (titles.has(id) ? [{ id, title: titles.get(id) as string }] : []))
    if (notes.length !== ids.length) return NextResponse.json({ error: 'One of these notes no longer exists. Find them again.' }, { status: 409 })

    if (to.into === 'new-lesson' && to.title === '') to.title = notes[0].title
    const done = await addNotes(supabase, courseId, notes, to, pressOf(body.press))
    if (!done.ok) {
      // Unsure or partly done: what stands is shown to visitors (CS8).
      if (done.status >= 500) refreshCourseCaches()
      return NextResponse.json({ error: done.error }, { status: done.status })
    }
    refreshCourseCaches()
    return NextResponse.json({ success: true, added: done.added })
  }

  // ── update_chapter ───────────────────────────────────────────────────────
  if (action === 'update_chapter') {
    const chapterId = body.chapterId as string
    const title = rowTitle(body.chapter_title, 'chapter')
    if (!chapterId || !title.ok) return NextResponse.json({ error: title.ok ? 'chapterId required' : title.error }, { status: 400 })

    const { data: changed, error } = await supabase
      .from('course_chapters')
      .update({ chapter_title: title.title })
      .eq('id', chapterId)
      .eq('course_id', courseId)
      .select('id')

    if (error) return writeFailed('update_chapter', error)
    if (!changed || changed.length === 0) return notThere('chapter')
    refreshCourseCaches()
    return NextResponse.json({ success: true })
  }

  // ── add_chapter ──────────────────────────────────────────────────────────
  if (action === 'add_chapter') {
    const maxRead = checkRead(
      await supabase
        .from('course_chapters')
        .select('chapter_order')
        .eq('course_id', courseId)
        .order('chapter_order', { ascending: false })
        .limit(1)
        .maybeSingle(),
      'chapter order lookup',
    )
    if (!maxRead.ok) return nextPositionFailed()
    const maxRow = maxRead.data

    const nextOrder = ((maxRow?.chapter_order as number) ?? 0) + 1
    const press = pressOf(body.press)

    const { data: inserted, error } = await supabase
      .from('course_chapters')
      .insert({ ...(press ? { id: press } : {}), course_id: courseId, chapter_title: 'New Chapter', chapter_order: nextOrder })
      .select('id, chapter_title, chapter_order')
      .single()

    // The same press again (its first answer was lost): the chapter it made is the answer.
    if (press && errorCode(error) === '23505') {
      const made = checkRead(await supabase.from('course_chapters').select('id, chapter_title, chapter_order').eq('id', press).eq('course_id', courseId).maybeSingle(), 'chapter of the same press')
      if (made.ok && made.data) return NextResponse.json({ success: true, chapter: made.data })
    }
    if (error || !inserted) return writeFailed('add_chapter', error)
    refreshCourseCaches()
    return NextResponse.json({ success: true, chapter: inserted })
  }

  // ── delete_chapter ───────────────────────────────────────────────────────
  if (action === 'delete_chapter') {
    const chapterId = body.chapterId as string
    if (!chapterId) return NextResponse.json({ error: 'chapterId required' }, { status: 400 })

    const chapterRead = checkRead(
      await supabase
        .from('course_chapters')
        .select('id')
        .eq('id', chapterId)
        .eq('course_id', courseId)
        .maybeSingle(),
      'course chapter check',
    )
    if (!chapterRead.ok) return courseCheckFailed()
    const chapter = chapterRead.data

    if (!chapter) return NextResponse.json({ error: 'This chapter is no longer in the course.' }, { status: 404 })

    if (published) {
      const last = await leavesNoNote(supabase, courseId, { chapterId })
      if (last === null) return courseCheckFailed()
      if (last) return NextResponse.json({ error: LAST_NOTE }, { status: 409 })
    }

    // A copy of the chapter, its lessons and their links goes to the recycle bin first.
    const kept = await keepCopyBeforeDelete(supabase, await snapshotChapter(supabase, chapterId), {
      kind: 'course_chapter',
      sourceTable: 'course_chapters',
      sourceId: chapterId,
      label: (row) => row.chapter_title,
      notFound: 'This chapter is no longer in the course.',
    })
    if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: kept.status })

    const { error } = await supabase
      .from('course_chapters')
      .delete()
      .eq('id', chapterId)
      .eq('course_id', courseId)

    if (error) return deleteFailed('delete_chapter', error)
    refreshCourseCaches()
    return NextResponse.json({ success: true, binId: kept.binId })
  }

  // ── reorder_chapters ─────────────────────────────────────────────────────
  if (action === 'reorder_chapters') {
    const orderedIds = body.orderedIds as string[]
    if (!Array.isArray(orderedIds)) return NextResponse.json({ error: 'orderedIds required' }, { status: 400 })

    const ownedRead = checkRead(
      await supabase
        .from('course_chapters')
        .select('id')
        .eq('course_id', courseId),
      'course chapters check',
    )
    if (!ownedRead.ok) return courseCheckFailed()
    if (!isWholeOrder(orderedIds, ((ownedRead.data ?? []) as { id: string }[]).map((r) => r.id))) return orderIsOld()

    for (let i = 0; i < orderedIds.length; i++) {
      const { error } = await supabase
        .from('course_chapters')
        .update({ chapter_order: i + 1 })
        .eq('id', orderedIds[i])
        .eq('course_id', courseId)
      if (error) return writeFailed('reorder_chapters', error)
    }
    refreshCourseCaches()
    return NextResponse.json({ success: true })
  }

  // ── update_lesson ────────────────────────────────────────────────────────
  if (action === 'update_lesson') {
    const lessonId = body.lessonId as string
    const title = rowTitle(body.title, 'lesson')
    if (!lessonId || !title.ok) return NextResponse.json({ error: title.ok ? 'lessonId required' : title.error }, { status: 400 })

    const { data: changed, error } = await supabase
      .from('course_lessons')
      .update({ title: title.title })
      .eq('id', lessonId)
      .eq('course_id', courseId)
      .select('id')

    if (error) return writeFailed('update_lesson', error)
    if (!changed || changed.length === 0) return notThere('lesson')
    refreshCourseCaches()
    return NextResponse.json({ success: true })
  }

  // ── add_lesson ───────────────────────────────────────────────────────────
  if (action === 'add_lesson') {
    const chapterId = body.chapterId as string
    const named = rowTitle(body.title, 'lesson')
    if (!named.ok) return NextResponse.json({ error: named.error }, { status: 400 })
    const title = named.title
    if (!chapterId) return NextResponse.json({ error: 'chapterId required' }, { status: 400 })

    const chapterRead = checkRead(
      await supabase
        .from('course_chapters')
        .select('id, chapter_order')
        .eq('id', chapterId)
        .eq('course_id', courseId)
        .maybeSingle(),
      'course chapter check',
    )
    if (!chapterRead.ok) return courseCheckFailed()
    const chapter = chapterRead.data

    if (!chapter) return NextResponse.json({ error: 'This chapter is no longer in the course.' }, { status: 404 })

    const maxRead = checkRead(
      await supabase
        .from('course_lessons')
        .select('lesson_order')
        .eq('chapter_id', chapterId)
        .order('lesson_order', { ascending: false })
        .limit(1)
        .maybeSingle(),
      'lesson order lookup',
    )
    if (!maxRead.ok) return nextPositionFailed()
    const maxRow = maxRead.data

    const nextOrder = ((maxRow?.lesson_order as number) ?? 0) + 1
    const press = pressOf(body.press)
    const randomSuffix = Math.random().toString(36).slice(2, 6)
    const slug = `${courseId}-ch${chapter.chapter_order}-l${nextOrder}-${randomSuffix}`

    const { data: inserted, error } = await supabase
      .from('course_lessons')
      .insert({
        ...(press ? { id: press } : {}),
        chapter_id:   chapterId,
        course_id:    courseId,
        title,
        slug,
        lesson_order: nextOrder,
      })
      .select('id, title, slug, lesson_order')
      .single()

    // The same press again (its first answer was lost): the lesson it made is the answer.
    if (press && errorCode(error) === '23505') {
      const made = checkRead(await supabase.from('course_lessons').select('id, title, slug, lesson_order').eq('id', press).eq('course_id', courseId).maybeSingle(), 'lesson of the same press')
      if (made.ok && made.data) return NextResponse.json({ success: true, lesson: made.data })
    }
    if (error || !inserted) return writeFailed('add_lesson', error)
    refreshCourseCaches()
    return NextResponse.json({ success: true, lesson: inserted })
  }

  // ── delete_lesson ────────────────────────────────────────────────────────
  if (action === 'delete_lesson') {
    const lessonId = body.lessonId as string
    if (!lessonId) return NextResponse.json({ error: 'lessonId required' }, { status: 400 })

    const lessonRead = checkRead(
      await supabase
        .from('course_lessons')
        .select('id')
        .eq('id', lessonId)
        .eq('course_id', courseId)
        .maybeSingle(),
      'course lesson check',
    )
    if (!lessonRead.ok) return courseCheckFailed()
    const lesson = lessonRead.data

    if (!lesson) return NextResponse.json({ error: 'This lesson is no longer in the course.' }, { status: 404 })

    if (published) {
      const last = await leavesNoNote(supabase, courseId, { lessonId })
      if (last === null) return courseCheckFailed()
      if (last) return NextResponse.json({ error: LAST_NOTE }, { status: 409 })
    }

    // A copy of the lesson and its links goes to the recycle bin first.
    const kept = await keepCopyBeforeDelete(supabase, await snapshotLesson(supabase, lessonId), {
      kind: 'course_lesson',
      sourceTable: 'course_lessons',
      sourceId: lessonId,
      label: (row) => row.title,
      notFound: 'This lesson is no longer in the course.',
    })
    if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: kept.status })

    const { error } = await supabase
      .from('course_lessons')
      .delete()
      .eq('id', lessonId)
      .eq('course_id', courseId)

    if (error) return deleteFailed('delete_lesson', error)
    refreshCourseCaches()
    return NextResponse.json({ success: true, binId: kept.binId })
  }

  // ── reorder_lessons ──────────────────────────────────────────────────────
  if (action === 'reorder_lessons') {
    const chapterId = body.chapterId as string
    const orderedIds = body.orderedIds as string[]
    if (!chapterId || !Array.isArray(orderedIds))
      return NextResponse.json({ error: 'chapterId and orderedIds required' }, { status: 400 })

    const chapterRead = checkRead(
      await supabase
        .from('course_chapters')
        .select('id')
        .eq('id', chapterId)
        .eq('course_id', courseId)
        .maybeSingle(),
      'course chapter check',
    )
    if (!chapterRead.ok) return courseCheckFailed()
    const chapter = chapterRead.data

    if (!chapter) return NextResponse.json({ error: 'This chapter is no longer in the course.' }, { status: 404 })

    const ownedRead = checkRead(
      await supabase
        .from('course_lessons')
        .select('id')
        .eq('chapter_id', chapterId),
      'chapter lessons check',
    )
    if (!ownedRead.ok) return courseCheckFailed()
    if (!isWholeOrder(orderedIds, ((ownedRead.data ?? []) as { id: string }[]).map((r) => r.id))) return orderIsOld()

    for (let i = 0; i < orderedIds.length; i++) {
      const { error } = await supabase
        .from('course_lessons')
        .update({ lesson_order: i + 1 })
        .eq('id', orderedIds[i])
        .eq('chapter_id', chapterId)
      if (error) return writeFailed('reorder_lessons', error)
    }
    refreshCourseCaches()
    return NextResponse.json({ success: true })
  }

  // ── add_article ──────────────────────────────────────────────────────────
  if (action === 'add_article') {
    const lessonId = body.lessonId as string
    const articleId = body.articleId as string
    if (!lessonId || !articleId)
      return NextResponse.json({ error: 'lessonId and articleId required' }, { status: 400 })

    const lessonRead = checkRead(
      await supabase
        .from('course_lessons')
        .select('id')
        .eq('id', lessonId)
        .eq('course_id', courseId)
        .maybeSingle(),
      'course lesson check',
    )
    if (!lessonRead.ok) return courseCheckFailed()
    const lesson = lessonRead.data

    if (!lesson) return NextResponse.json({ error: 'This lesson is no longer in the course.' }, { status: 404 })

    const maxRead = checkRead(
      await supabase
        .from('course_lesson_articles')
        .select('article_order')
        .eq('lesson_id', lessonId)
        .order('article_order', { ascending: false })
        .limit(1)
        .maybeSingle(),
      'article order lookup',
    )
    if (!maxRead.ok) return nextPositionFailed()
    const maxRow = maxRead.data

    const nextOrder = ((maxRow?.article_order as number) ?? 0) + 1

    // A lesson written by the course system belongs to its planned course only.
    const lessonItem = await lessonItemsAmong(supabase, [articleId], 'courses/[courseId]: article kind before link')
    if (lessonItem === null) return courseCheckFailed()
    if (lessonItem) return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.lessonItemLink }, { status: 409 })

    const { error } = await supabase
      .from('course_lesson_articles')
      .insert({ lesson_id: lessonId, article_id: articleId, article_order: nextOrder })

    if (error) return writeFailed('add_article', error)
    refreshCourseCaches()
    return NextResponse.json({ success: true })
  }

  // ── remove_article ───────────────────────────────────────────────────────
  if (action === 'remove_article') {
    const lessonId = body.lessonId as string
    const articleId = body.articleId as string
    if (!lessonId || !articleId)
      return NextResponse.json({ error: 'lessonId and articleId required' }, { status: 400 })

    const lessonRead = checkRead(
      await supabase
        .from('course_lessons')
        .select('id')
        .eq('id', lessonId)
        .eq('course_id', courseId)
        .maybeSingle(),
      'course lesson check',
    )
    if (!lessonRead.ok) return courseCheckFailed()
    const lesson = lessonRead.data

    if (!lesson) return NextResponse.json({ error: 'This lesson is no longer in the course.' }, { status: 404 })

    if (published) {
      const last = await leavesNoNote(supabase, courseId, { lessonId, articleId })
      if (last === null) return courseCheckFailed()
      if (last) return NextResponse.json({ error: LAST_NOTE }, { status: 409 })
    }

    // A copy of the link goes to the recycle bin first.
    const kept = await keepCopyBeforeDelete(
      supabase,
      await snapshotRows(supabase, 'course_lesson_articles', { lesson_id: lessonId, article_id: articleId }),
      {
        kind: 'course_lesson_article',
        sourceTable: 'course_lesson_articles',
        label: () => '',
        notFound: 'Article link not found',
      },
    )
    if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: kept.status })

    const { error } = await supabase
      .from('course_lesson_articles')
      .delete()
      .eq('lesson_id', lessonId)
      .eq('article_id', articleId)

    if (error) return deleteFailed('remove_article', error)
    refreshCourseCaches()
    return NextResponse.json({ success: true, binId: kept.binId })
  }

  // ── reorder_articles ─────────────────────────────────────────────────────
  if (action === 'reorder_articles') {
    const lessonId = body.lessonId as string
    const orderedIds = body.orderedIds as string[]
    if (!lessonId || !Array.isArray(orderedIds))
      return NextResponse.json({ error: 'lessonId and orderedIds required' }, { status: 400 })

    const lessonRead = checkRead(
      await supabase
        .from('course_lessons')
        .select('id')
        .eq('id', lessonId)
        .eq('course_id', courseId)
        .maybeSingle(),
      'course lesson check',
    )
    if (!lessonRead.ok) return courseCheckFailed()
    const lesson = lessonRead.data

    if (!lesson) return NextResponse.json({ error: 'This lesson is no longer in the course.' }, { status: 404 })

    const thereRead = checkRead(await supabase.from('course_lesson_articles').select('article_id').eq('lesson_id', lessonId), 'lesson notes check')
    if (!thereRead.ok) return courseCheckFailed()
    if (!isWholeOrder(orderedIds, ((thereRead.data ?? []) as { article_id: string }[]).map((r) => r.article_id))) return orderIsOld()

    for (let i = 0; i < orderedIds.length; i++) {
      const { error } = await supabase
        .from('course_lesson_articles')
        .update({ article_order: i + 1 })
        .eq('lesson_id', lessonId)
        .eq('article_id', orderedIds[i])
      if (error) return writeFailed('reorder_articles', error)
    }
    refreshCourseCaches()
    return NextResponse.json({ success: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}

// ── DELETE /api/roodber8/courses/[courseId]
/** CF1: whether a course still has a file for its learners. null: that could not be read. */
async function courseHasFiles(supabase: ReturnType<typeof getClient>, courseId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('course_files').select('id').eq('course_id', courseId).limit(1)
  if (error) {
    console.error('admin course delete: files not read', errorCode(error))
    reportServerError('admin course delete files not read', error, { area: 'admin' })
    return null
  }
  return (data ?? []).length > 0
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ courseId: string }> }
) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const { courseId } = await params
  const supabase = getClient()

  try {
    // A full copy of the course goes to the recycle bin first.
    const snapshot = await snapshotCourse(supabase, courseId)
    // A course planned in the course system is deleted by its own tools only: no copy is kept and nothing is deleted here.
    if (snapshot.ok && snapshot.found && isPlannedCourse(snapshot.row)) {
      return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.plannedCourseDelete }, { status: 409 })
    }
    // CF1: the files of the course are not in the copy that the recycle bin keeps, and they would stay in our store with no
    // record to delete them by. So a course that still has files is not deleted: the team deletes them first, in the files block.
    // (Asked only for a course that was read: one that could not be read, or is gone, is answered by the copy's step below.)
    if (snapshot.ok && snapshot.found) {
      const files = await courseHasFiles(supabase, courseId)
      if (files === null) return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.courseFilesUnread }, { status: 500 })
      if (files) return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.courseHasFiles }, { status: 409 })
    }
    const kept = await keepCopyBeforeDelete(supabase, snapshot, {
      kind: 'course',
      sourceTable: 'courses',
      sourceId: courseId,
      label: (row) => row.title,
      notFound: COURSE_GONE,
    })
    if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: kept.status })

    // SM1: looked at once more, because a colleague may have added a file while the copy was made. The copy goes again.
    const late = await courseHasFiles(supabase, courseId)
    if (late !== false) {
      await dropBinCopy(supabase, kept.binId)
      return late ? NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.courseHasFiles }, { status: 409 }) : NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.courseFilesUnread }, { status: 500 })
    }

    // CASCADE removes course_chapters → course_lessons → course_lesson_articles
    const { error } = await supabase
      .from('courses')
      .delete()
      .eq('id', courseId)

    if (error && errorCode(error) === TIE_REFUSED) {
      // The course has a course design: the database keeps both. The copy
      // just kept is removed again, because nothing was deleted.
      console.error('courses/[courseId] delete course refused', TIE_REFUSED)
      await dropBinCopy(supabase, kept.binId)
      return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.courseHasDesign }, { status: 409 })
    }
    if (error) return deleteFailed('delete course', error)
    await clearCourseSystemRows(supabase, 'course', courseId)
    refreshCourseCaches()
    return NextResponse.json({ success: true, binId: kept.binId })
  } catch (err: unknown) {
    reportServerError('admin course delete failed', err, { area: 'admin' })
    return NextResponse.json({ error: 'The course could not be deleted. Please look at the list before you try again.' }, { status: 500 })
  }
}
