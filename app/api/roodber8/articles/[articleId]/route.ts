import { NextRequest, NextResponse } from 'next/server'
import { cleanLabels } from '@/lib/article-labels'
import { cleanRegions } from '@/lib/article-regions'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { deleteAnswer, dropBinCopy, errorCode, keepCopyBeforeDelete, snapshotArticle } from '@/lib/recycle-bin'
import { COURSE_SYSTEM_MESSAGES, TIE_REFUSED, isLessonStatus, isOrdinaryArticleStatus } from '@/lib/course-kinds'
import { LAST_NOTE_OF_A_COURSE, lastNoteOfACourse, articleInPlannedCourse, clearCourseSystemRows } from '@/lib/course-guards'
import { checkRead } from '@/lib/db-check'
import { refreshArticleCaches } from '@/lib/article-cache'
import { checkItemTopics } from '@/lib/topics-http'
import { TOPIC_LIMITS } from '@/lib/topics-rules'
import { writeRefused } from '@/lib/write-refused'
import {
  NOTE_CHECK_FAILED,
  NOTE_DELETE_CHECK_FAILED,
  NOTE_HAS_SET,
  NOTE_SLUG_HAS_SET,
  NOTE_SLUG_LOCKED,
  isNoteAddressLocked,
  noteHasPracticeSet,
} from '@/lib/note-guards'

const STATUS_UNKNOWN = 'The status must be published, draft or archived. Nothing was saved.'

export const runtime = 'nodejs'
export const maxDuration = 30

function getClient() {
  return getServerSupabase('admin')
}

// Only these keys may be written via PATCH — everything else is silently dropped
const ALLOWED_FIELDS = [
  'title', 'slug', 'content', 'excerpt', 'category', 'category_title',
  'exam_body', 'show_on_sites', 'featured_image_url', 'seo_title',
  'seo_description', 'mcq_url', 'read_time', 'author_name',
  'last_reviewed', 'status', 'canonical_owner', 'ai_summary',
  'ai_key_terms', 'ai_searchable', 'eticpa_level', 'eticpa_module',
  'eticpa_topic', 'content_type', 'difficulty', 'labels', 'regions', 'topics',
]

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

type RouteParams = { params: Promise<{ articleId: string }> }

// ── GET /api/roodber8/articles/[articleId]
// Load one article for the editor.
export async function GET(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { articleId } = await params
  const supabase = getClient()

  const { data, error } = await supabase
    .from('articles')
    .select('*')
    .eq('id', articleId)
    .single()

  if (error || !data) {
    return NextResponse.json({ error: 'Article not found' }, { status: 404 })
  }

  return NextResponse.json({ article: data })
}

// ── PATCH /api/roodber8/articles/[articleId]
// body: { fields: Record<string, unknown> } — field-whitelisted update.
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { articleId } = await params
  const body: unknown = await req.json().catch(() => null)
  const fields = isRecord(body) ? body.fields : undefined

  if (!isRecord(fields)) {
    return NextResponse.json({ error: 'fields object is required' }, { status: 400 })
  }

  const sanitised: Record<string, unknown> = {}
  for (const key of ALLOWED_FIELDS) {
    if (key in fields) sanitised[key] = fields[key]
  }
  // LF-1: only known labels are stored (lib/article-labels.ts).
  if ('labels' in sanitised) sanitised.labels = cleanLabels(sanitised.labels)
  // QF-3: only known regions are stored; none = all regions (lib/article-regions.ts).
  if ('regions' in sanitised) sanitised.regions = cleanRegions(sanitised.regions)
  sanitised.updated_at = new Date().toISOString()

  const supabase = getClient()

  // TP-1 (D602): at most 3 topics, each once, each in the topic list; otherwise nothing is saved.
  if ('topics' in sanitised) {
    const topics = await checkItemTopics(supabase, sanitised.topics, TOPIC_LIMITS.noteTopics)
    if (!topics.ok) return NextResponse.json({ error: topics.error }, { status: topics.status })
    sanitised.topics = topics.topics
  }

  // The note as it is now. A lesson of a planned course is never changed here,
  // so a failed read stops every change. It also names the caches to refresh.
  const before = checkRead(
    await supabase.from('articles').select('slug, status').eq('id', articleId).maybeSingle(),
    'articles/[articleId]: note before update',
  )
  const statusGiven = 'status' in sanitised
  if (!before.ok)
    return NextResponse.json({ error: NOTE_CHECK_FAILED }, { status: 500 })
  if (!before.data)
    return NextResponse.json({ error: 'Article not found' }, { status: 404 })
  const old = before.data

  // The course system writes its lessons and their status words; this editor
  // never does (lib/course-kinds.ts).
  if (isLessonStatus(old.status))
    return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.lessonItem }, { status: 409 })
  if (statusGiven && isLessonStatus(sanitised.status))
    return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.lessonStatusByHand }, { status: 400 })
  // Only a known status word is written by hand; the word the article already has may be sent back.
  if (statusGiven && sanitised.status !== null && sanitised.status !== old.status && !isOrdinaryArticleStatus(sanitised.status))
    return NextResponse.json({ error: STATUS_UNKNOWN }, { status: 400 })

  // The last note of a published course is not taken off the site (CS6).
  if (statusGiven && old.status === 'published' && sanitised.status !== 'published') {
    const last = await lastNoteOfACourse(supabase, articleId, 'articles/[articleId]: last note before a change of status')
    if (last === null) return NextResponse.json({ error: NOTE_CHECK_FAILED }, { status: 500 })
    if (last) return NextResponse.json({ error: LAST_NOTE_OF_A_COURSE }, { status: 409 })
  }

  // A published note's address never changes, and nor does the address of a
  // note that a practice set links to (lib/note-guards.ts).
  if ('slug' in sanitised && sanitised.slug !== old.slug) {
    if (isNoteAddressLocked(old.status, sanitised.status, statusGiven))
      return NextResponse.json({ error: NOTE_SLUG_LOCKED }, { status: 400 })
    const hasSet = await noteHasPracticeSet(supabase, old.slug, 'articles/[articleId]: practice set before address change')
    if (hasSet === null) return NextResponse.json({ error: NOTE_CHECK_FAILED }, { status: 500 })
    if (hasSet) return NextResponse.json({ error: NOTE_SLUG_HAS_SET }, { status: 400 })
  }

  const { error } = await supabase
    .from('articles')
    .update(sanitised)
    .eq('id', articleId)
    .select('id')
    .single()

  if (error) {
    const refused = writeRefused(error, () => refreshArticleCaches({ slugs: [old.slug] }))
    return NextResponse.json(refused.body, { status: refused.status })
  }

  // A change of status or sites can change the practice list and the linked
  // set's page as well.
  refreshArticleCaches({
    slugs: [old.slug, typeof sanitised.slug === 'string' ? sanitised.slug : null],
    practiceSets: statusGiven || 'show_on_sites' in sanitised,
  })

  return NextResponse.json({ success: true })
}

// ── DELETE /api/roodber8/articles/[articleId]
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  if (!(await isAuthenticated(req))) {
    return signedOutResponse()
  }

  const { articleId } = await params
  const supabase = getClient()

  // A note that a practice set links to is never deleted: the set would point
  // at a missing note (lib/note-guards.ts). A failed check deletes nothing.
  const found = checkRead(
    await supabase.from('articles').select('slug, status').eq('id', articleId).maybeSingle(),
    'articles/[articleId]: note before delete',
  )
  if (!found.ok) return NextResponse.json({ error: NOTE_DELETE_CHECK_FAILED }, { status: 500 })
  if (!found.data) return NextResponse.json({ error: 'Article not found' }, { status: 404 })
  // A lesson of a planned course is never deleted here.
  if (isLessonStatus(found.data.status))
    return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.lessonItemDelete }, { status: 409 })
  const slug = found.data.slug as string | null
  if (slug) {
    const hasSet = await noteHasPracticeSet(supabase, slug, 'articles/[articleId]: practice set before delete')
    if (hasSet === null) return NextResponse.json({ error: NOTE_DELETE_CHECK_FAILED }, { status: 500 })
    if (hasSet) return NextResponse.json({ error: NOTE_HAS_SET }, { status: 409 })
  }

  // Nor is an article that a lesson of a planned course uses: the old tie
  // would take that lesson's link with it. A failed check deletes nothing.
  const planned = await articleInPlannedCourse(supabase, articleId, 'articles/[articleId]: planned course before delete')
  if (planned === null) return NextResponse.json({ error: NOTE_DELETE_CHECK_FAILED }, { status: 500 })
  if (planned) return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.articleInPlannedCourse }, { status: 409 })
  // Nor the last note of a published course (CS6): its links go with it, and visitors would find the course empty.
  const last = await lastNoteOfACourse(supabase, articleId, 'articles/[articleId]: last note before delete')
  if (last === null) return NextResponse.json({ error: NOTE_DELETE_CHECK_FAILED }, { status: 500 })
  if (last) return NextResponse.json({ error: LAST_NOTE_OF_A_COURSE }, { status: 409 })

  // A copy of the article and its course links goes to the recycle bin first.
  const kept = await keepCopyBeforeDelete(supabase, await snapshotArticle(supabase, articleId), {
    kind: 'article',
    sourceTable: 'articles',
    sourceId: articleId,
    label: (row) => row.title,
    notFound: 'Article not found',
  })
  if (!kept.ok) return NextResponse.json({ error: kept.error }, { status: kept.status })

  const { error } = await supabase
    .from('articles')
    .delete()
    .eq('id', articleId)

  if (error) {
    const code = errorCode(error)
    console.error('articles DELETE failed', code)
    if (code === TIE_REFUSED) {
      // A source or a media item of the course system points at this article:
      // the database keeps both. The copy just kept is removed again.
      await dropBinCopy(supabase, kept.binId)
      return NextResponse.json({ error: COURSE_SYSTEM_MESSAGES.articleInUse }, { status: 409 })
    }
    const told = deleteAnswer(error)
    if (told.body.unsure) refreshArticleCaches({ slugs: [slug] })
    return NextResponse.json(told.body, { status: told.status })
  }

  await clearCourseSystemRows(supabase, 'article', articleId)

  // Its course lesson links went with it, so the course pages are refreshed too.
  refreshArticleCaches({ slugs: [slug] })

  return NextResponse.json({ success: true, binId: kept.binId })
}
