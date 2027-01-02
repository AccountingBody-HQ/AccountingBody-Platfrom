/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated, signedOutResponse } from '@/lib/admin-auth'
import { getServerSupabase } from '@/lib/supabase-server'
import { checkRead } from '@/lib/db-check'
import { COURSE_SET_READ_REFUSED, COURSE_SET_REFUSED, isCourseQuestion, isCourseSet } from '@/lib/course-sets'
import { linkArticleIfEmpty, replaceArticleLink, type LinkNotes } from '@/lib/question-article-link'
import { refreshQuestionCaches } from '@/lib/question-cache'
import { checkItemTopics } from '@/lib/topics-http'
import { TOPIC_LIMITS } from '@/lib/topics-rules'
import { READ_REFUSED, writeRefused } from '@/lib/write-refused'
import {
  BAD_ADDRESS,
  CHECKED_CASE_COLUMNS,
  CHECKED_QUESTION_COLUMNS,
  CORRECT_INDEX_RULE,
  LAST_QUESTION,
  NOT_READY_EMPTY,
  SET_CHECK_FAILED,
  SLUG_LOCKED,
  SLUG_RULE,
  UNLINK_FAILED,
  checkStoredSet,
  fixThisQuestionMessage,
  isSetAddress,
  notReadyProblemsMessage,
  slugTakenEditMessage,
  storedQuestionReasons,
  violatedRule,
} from '@/lib/question-publish-checks'
import { DELETE_FAILED, deleteAnswer, errorCode, keepCopyBeforeDelete, snapshotQuestionSet, snapshotRows } from '@/lib/recycle-bin'

export const runtime = 'nodejs'

const QUESTION_NOT_FOUND = 'Question not found'

function getClient() {
  return getServerSupabase('admin')
}

// ── GET /api/roodber8/questions/[setId]
// Returns the full question set with all questions ordered by question_order
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ setId: string }> }
) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const { setId } = await params
  const supabase = getClient()

  const { data: set, error: setError } = await supabase
    .from('question_sets')
    .select('*')
    .eq('id', setId)
    .single()

  if (setError || !set)
    return NextResponse.json({ error: 'Question set not found' }, { status: 404 })
  // A course's set is read in the Course Planner, never here.
  if (isCourseSet(set))
    return NextResponse.json({ error: COURSE_SET_READ_REFUSED }, { status: 409 })

  const { data: questions, error: qError } = await supabase
    .from('questions')
    .select('*')
    .eq('set_id', setId)
    .order('question_order', { ascending: true })

  if (qError)
    return NextResponse.json({ error: READ_REFUSED }, { status: 500 })

  return NextResponse.json({ set, questions: questions ?? [] })
}

// ── PATCH /api/roodber8/questions/[setId]
// body: { action: 'update_set', fields: {...} }
//     | { action: 'update_question', questionId: string, fields: {...} }
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ setId: string }> }
) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const { setId } = await params
  const body = (await req.json().catch(() => null)) ?? {}   // TB1: a request that cannot be read is an unknown action, refused below
  const { action } = body
  const supabase = getClient()

  if (action === 'update_set') {
    const { fields } = body
    if (!fields || typeof fields !== 'object')
      return NextResponse.json({ error: 'fields required' }, { status: 400 })

    // Whitelist updatable set fields
    const ALLOWED_SET_FIELDS = [
      'title', 'slug', 'excerpt', 'difficulty', 'topic',
      'exam_body', 'question_type', 'status', 'show_on_sites',
      'canonical_owner', 'seo_title', 'seo_description', 'topics',
    ]
    const sanitised: Record<string, any> = {}
    for (const key of ALLOWED_SET_FIELDS) {
      if (key in fields) sanitised[key] = fields[key]
    }
    sanitised.updated_at = new Date().toISOString()

    // TP-1 (D602): at most 2 topics, each once, each in the topic list; otherwise nothing is saved.
    if ('topics' in sanitised) {
      const topics = await checkItemTopics(supabase, sanitised.topics, TOPIC_LIMITS.setTopics)
      if (!topics.ok) return NextResponse.json({ error: topics.error }, { status: topics.status })
      sanitised.topics = topics.topics
    }

    // The set as it is now. A change of status or address needs it, so a
    // failed read stops those. Otherwise it only names the caches to refresh
    // (the broad tags cover every set).
    const before = checkRead(
      await supabase
        .from('question_sets')
        .select('slug, article_slug, status, published_at, created_at, course_id')
        .eq('id', setId)
        .maybeSingle(),
      'questions/[setId]: set before update',
    )
    const statusGiven = 'status' in sanitised
    if (!before.ok && (statusGiven || 'slug' in sanitised))
      return NextResponse.json({ error: SET_CHECK_FAILED }, { status: 500 })
    if (before.ok && !before.data)
      return NextResponse.json({ error: 'Question set not found' }, { status: 404 })
    const old = before.ok ? before.data : null
    // A course's set is changed by the course tools only (migration 0065).
    if (isCourseSet(old))
      return NextResponse.json({ error: COURSE_SET_REFUSED }, { status: 409 })

    const wasPublished = old?.status === 'published'
    const isPublished = statusGiven ? sanitised.status === 'published' : wasPublished
    const slugChanged = 'slug' in sanitised && sanitised.slug !== old?.slug

    // An address that is live, or ever was, never changes. published_at is set
    // when a set first goes live, and is never cleared.
    if (slugChanged && (wasPublished || isPublished || old?.published_at))
      return NextResponse.json({ error: SLUG_LOCKED }, { status: 400 })

    // A new address has the form every address has, and is free (any status).
    if (slugChanged) {
      if (!isSetAddress(sanitised.slug))
        return NextResponse.json({ error: BAD_ADDRESS }, { status: 400 })
      const taken = checkRead(
        await supabase.from('question_sets').select('id').eq('slug', sanitised.slug).limit(1).maybeSingle(),
        'questions/[setId]: web address',
      )
      if (!taken.ok)
        return NextResponse.json({ error: SET_CHECK_FAILED }, { status: 500 })
      if (taken.data)
        return NextResponse.json({ error: slugTakenEditMessage(sanitised.slug) }, { status: 409 })
    }

    // A set goes live only with questions, and only when all are complete.
    if (isPublished && !wasPublished) {
      const questions = checkRead(
        await supabase
          .from('questions')
          .select(CHECKED_QUESTION_COLUMNS)
          .eq('set_id', setId)
          .order('question_order', { ascending: true }),
        'questions/[setId]: questions before publishing',
      )
      const cases = checkRead(
        await supabase.from('question_cases').select(CHECKED_CASE_COLUMNS).eq('set_id', setId),
        'questions/[setId]: cases before publishing',
      )
      if (!questions.ok || !cases.ok)
        return NextResponse.json({ error: SET_CHECK_FAILED }, { status: 500 })
      if (!questions.data?.length)
        return NextResponse.json({ error: NOT_READY_EMPTY }, { status: 400 })
      const checked = checkStoredSet(questions.data, cases.data ?? [])
      if (!checked.ok)
        return NextResponse.json({ error: notReadyProblemsMessage(checked.problems) }, { status: 400 })
    }

    // A draft that was never published gets its date now (the public list
    // sorts by it).
    if (isPublished && !wasPublished && !old?.published_at)
      sanitised.published_at = sanitised.updated_at

    // A live set without that date keeps the sign that it was live.
    if (wasPublished && !isPublished && !old?.published_at)
      sanitised.published_at = old?.created_at ?? sanitised.updated_at

    // The write itself leaves a course's set alone (a second lock, for a set that could not be read first).
    const { data: changed, error } = await supabase
      .from('question_sets')
      .update(sanitised)
      .eq('id', setId)
      .is('course_id', null)
      .select('id')

    if (violatedRule(error) === SLUG_RULE)
      return NextResponse.json({ error: slugTakenEditMessage(sanitised.slug) }, { status: 409 })
    if (error) {
      const refused = writeRefused(error, () => refreshQuestionCaches({ setIds: [setId] }))
      return NextResponse.json(refused.body, { status: refused.status })
    }
    if (changed.length !== 1)
      return NextResponse.json({ error: 'Question set not found' }, { status: 404 })

    // The article's link follows the set.
    let linkNotes: LinkNotes = {}
    let unlinkWarning: string | undefined
    if (old?.article_slug && old.slug) {
      if (slugChanged) {
        if (!(await replaceArticleLink(supabase, old.article_slug, old.slug, sanitised.slug))) unlinkWarning = UNLINK_FAILED
      } else if (statusGiven && !isPublished) {
        if (!(await replaceArticleLink(supabase, old.article_slug, old.slug, null))) unlinkWarning = UNLINK_FAILED
      } else if (isPublished && !wasPublished) {
        linkNotes = await linkArticleIfEmpty(supabase, old.article_slug, old.slug)
      }
    }

    refreshQuestionCaches({
      slugs: [old?.slug, sanitised.slug],
      setIds: [setId],
      articleSlugs: [old?.article_slug],
    })
    return NextResponse.json({
      success: true,
      ...linkNotes,
      ...(unlinkWarning ? { unlinkWarning } : {}),
    })
  }

  if (action === 'update_question') {
    const { questionId, fields } = body
    if (!questionId || !fields)
      return NextResponse.json({ error: 'questionId and fields required' }, { status: 400 })

    // Whitelist updatable question fields
    const ALLOWED_Q_FIELDS = [
      'question_text', 'option_a', 'option_b', 'option_c', 'option_d',
      'correct_index', 'explanation', 'writing_model_answer',
      'writing_explanation', 'primary_topic', 'difficulty',
      'time_target_minutes', 'points',
    ]
    const sanitised: Record<string, any> = {}
    for (const key of ALLOWED_Q_FIELDS) {
      if (key in fields) sanitised[key] = fields[key]
    }

    // The question as it would be after the edit must be complete.
    const stored = checkRead(
      await supabase
        .from('questions')
        .select(`${CHECKED_QUESTION_COLUMNS}, lesson_key`)
        .eq('id', questionId)
        .eq('set_id', setId) // ensure question belongs to this set
        .maybeSingle(),
      'questions/[setId]: question before update',
    )
    if (!stored.ok)
      return NextResponse.json({ error: SET_CHECK_FAILED }, { status: 500 })
    if (!stored.data)
      return NextResponse.json({ error: QUESTION_NOT_FOUND }, { status: 404 })
    if (isCourseQuestion(stored.data))
      return NextResponse.json({ error: COURSE_SET_REFUSED }, { status: 409 })
    const reasons = storedQuestionReasons({ ...stored.data, ...sanitised })
    if (reasons.length > 0)
      return NextResponse.json({ error: fixThisQuestionMessage(reasons) }, { status: 400 })

    const { data: updated, error } = await supabase
      .from('questions')
      .update(sanitised)
      .eq('id', questionId)
      .eq('set_id', setId)
      .select('id')

    if (violatedRule(error) === CORRECT_INDEX_RULE)
      return NextResponse.json({ error: fixThisQuestionMessage(['correct-answer']) }, { status: 400 })
    if (error) {
      const refused = writeRefused(error, () => refreshQuestionCaches({ setIds: [setId] }))
      return NextResponse.json(refused.body, { status: refused.status })
    }
    if (updated.length !== 1)
      return NextResponse.json({ error: QUESTION_NOT_FOUND }, { status: 404 })

    refreshQuestionCaches({ setIds: [setId] })
    return NextResponse.json({ success: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}

// ── DELETE /api/roodber8/questions/[setId]
// body: { action: 'delete_set' }
//     | { action: 'delete_question', questionId: string }
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ setId: string }> }
) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const { setId } = await params
  const body = (await req.json().catch(() => null)) ?? {}   // TB1: a request that cannot be read is an unknown action, refused below
  const { action, questionId } = body
  const supabase = getClient()

  if (action === 'delete_set') {
    // A copy of the set, its questions and case exhibits goes to the recycle bin first.
    const snapshot = await snapshotQuestionSet(supabase, setId)
    // A course's set is not deleted here, and no copy of it goes to the recycle bin.
    if (snapshot.ok && snapshot.found && isCourseSet(snapshot.row))
      return NextResponse.json({ error: COURSE_SET_REFUSED }, { status: 409 })
    const kept = await keepCopyBeforeDelete(supabase, snapshot, {
      kind: 'question_set',
      sourceTable: 'question_sets',
      sourceId: setId,
      label: (row) => row.title,
      notFound: 'Question set not found',
    })
    if (!kept.ok)
      return NextResponse.json({ error: kept.error }, { status: kept.status })

    // CASCADE in Supabase schema handles question deletion automatically
    const { error } = await supabase
      .from('question_sets')
      .delete()
      .eq('id', setId)
      .is('course_id', null)

    if (error) {
      console.error('questions/[setId] delete_set failed', errorCode(error))
      const told = deleteAnswer(error)
      if (told.body.unsure) refreshQuestionCaches({ slugs: [kept.row.slug as string | null], setIds: [setId], articleSlugs: [kept.row.article_slug as string | null] })
      return NextResponse.json(told.body, { status: told.status })
    }

    // An article that points to this set would now point to a missing page.
    const slug = kept.row.slug as string | null | undefined
    const articleSlug = kept.row.article_slug as string | null | undefined
    const unlinked = !articleSlug || !slug || (await replaceArticleLink(supabase, articleSlug, slug, null))

    refreshQuestionCaches({
      slugs: [slug],
      setIds: [setId],
      articleSlugs: [articleSlug],
    })
    return NextResponse.json({ success: true, binId: kept.binId, ...(unlinked ? {} : { unlinkWarning: UNLINK_FAILED }) })
  }

  if (action === 'delete_question') {
    if (!questionId)
      return NextResponse.json({ error: 'questionId required' }, { status: 400 })

    // A live set is never empty.
    const set = checkRead(
      await supabase.from('question_sets').select('status, course_id').eq('id', setId).maybeSingle(),
      'questions/[setId]: set before question delete',
    )
    if (!set.ok)
      return NextResponse.json({ error: DELETE_FAILED }, { status: 500 })
    if (isCourseSet(set.data))
      return NextResponse.json({ error: COURSE_SET_REFUSED }, { status: 409 })
    if (set.data?.status === 'published') {
      const others = checkRead(
        await supabase.from('questions').select('id').eq('set_id', setId).limit(2),
        'questions/[setId]: questions before question delete',
      )
      if (!others.ok)
        return NextResponse.json({ error: DELETE_FAILED }, { status: 500 })
      if (others.data?.length === 1 && String(others.data[0].id) === String(questionId))
        return NextResponse.json({ error: LAST_QUESTION }, { status: 400 })
    }

    // A copy of the question goes to the recycle bin first.
    const kept = await keepCopyBeforeDelete(
      supabase,
      await snapshotRows(supabase, 'questions', { id: String(questionId), set_id: setId }),
      {
        kind: 'question',
        sourceTable: 'questions',
        sourceId: String(questionId),
        label: (row) => row.question_text,
        notFound: QUESTION_NOT_FOUND,
      },
    )
    if (!kept.ok)
      return NextResponse.json({ error: kept.error }, { status: kept.status })

    const { error } = await supabase
      .from('questions')
      .delete()
      .eq('id', questionId)
      .eq('set_id', setId) // ensure question belongs to this set

    if (error) {
      console.error('questions/[setId] delete_question failed', errorCode(error))
      const told = deleteAnswer(error)
      return NextResponse.json(told.body, { status: told.status })
    }

    refreshQuestionCaches({ setIds: [setId] })
    return NextResponse.json({ success: true, binId: kept.binId })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}

// ── POST /api/roodber8/questions/[setId]
// Add a new question manually to an existing set
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ setId: string }> }
) {
  if (!(await isAuthenticated(req)))
    return signedOutResponse()

  const { setId } = await params
  const body = (await req.json().catch(() => null)) ?? {}   // TB1: a request that cannot be read is an unknown action, refused below
  const supabase = getClient()

  // Verify set exists
  const { data: set, error: setError } = await supabase
    .from('question_sets')
    .select('id, course_id')
    .eq('id', setId)
    .single()

  if (setError || !set)
    return NextResponse.json({ error: 'Question set not found' }, { status: 404 })
  if (isCourseSet(set))
    return NextResponse.json({ error: COURSE_SET_REFUSED }, { status: 409 })

  // Get current max question_order for this set
  const maxRow = checkRead(
    await supabase
      .from('questions')
      .select('question_order')
      .eq('set_id', setId)
      .order('question_order', { ascending: false })
      .limit(1)
      .maybeSingle(),
    'question order lookup',
  )
  if (!maxRow.ok)
    return NextResponse.json({ error: 'Could not work out the next position. Nothing was added.' }, { status: 500 })

  const nextOrder = ((maxRow.data?.question_order as number) ?? 0) + 1

  const {
    type = 'multiple-choice',
    question_text,
    option_a = '',
    option_b = '',
    option_c = '',
    option_d = '',
    correct_index = null,
    explanation = '',
    writing_model_answer = null,
    writing_explanation = null,
    primary_topic = '',
    difficulty = 'intermediate',
    time_target_minutes = 2,
    points = 2,
  } = body

  if (!question_text)
    return NextResponse.json({ error: 'question_text is required' }, { status: 400 })

  const row = {
    set_id:               setId,
    question_order:       nextOrder,
    type,
    question_text,
    option_a,
    option_b,
    option_c,
    option_d,
    correct_index:        type === 'writing' ? null : correct_index,
    explanation:          type === 'writing' ? null : explanation,
    writing_model_answer: type === 'writing' ? writing_model_answer : null,
    writing_explanation:  type === 'writing' ? writing_explanation : null,
    primary_topic,
    difficulty,
    time_target_minutes,
    points,
  }
  const reasons = storedQuestionReasons(row)
  if (reasons.length > 0)
    return NextResponse.json({ error: fixThisQuestionMessage(reasons) }, { status: 400 })

  const { data: inserted, error: insertError } = await supabase
    .from('questions')
    .insert(row)
    .select('*')
    .single()

  if (violatedRule(insertError) === CORRECT_INDEX_RULE)
    return NextResponse.json({ error: fixThisQuestionMessage(['correct-answer']) }, { status: 400 })
  if (insertError || !inserted) {
    const refused = writeRefused(insertError, () => refreshQuestionCaches({ setIds: [setId] }))
    return NextResponse.json(refused.body, { status: refused.status })
  }

  refreshQuestionCaches({ setIds: [setId] })
  return NextResponse.json({ success: true, question: inserted })
}
