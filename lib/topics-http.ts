// TP-1 (D602-D607): the admin work for study topics and exam papers. The
// subjects route (app/api/<admin>/subjects) checks the admin session first and
// then calls these. Nothing is ever deleted (a topic or paper is hidden); an
// address never changes once saved.
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { errorCode } from '@/lib/recycle-bin'
import { reportServerError } from '@/lib/report-error'
import { getServerSupabase } from '@/lib/supabase-server'
import { refreshTopicsCache } from '@/lib/topics'
import {
  PAPER_COLUMNS, TOPIC_COLUMNS, checkNewPaper, checkNewTopic, checkPaperEdit, checkTopicEdit, cleanTopicList,
  paperEditValues, paperFromRow, sortPapers, sortTopics, topicEditValues, topicFromRow, type Paper, type Topic,
} from '@/lib/topics-rules'
import { TOPICS_WORDING as W } from '@/lib/topics-wording'

type Client = ReturnType<typeof getServerSupabase>

export interface AdminTopic extends Topic {
  /** Published study notes (both sites) that carry it; null when not counted. */
  notes: number | null
  /** Practice sets that carry it; null when not counted. */
  sets:  number | null
}

/** Items with no topic yet (the admin "not yet tagged" line); null when not counted. */
export interface Untagged { notes: number | null; sets: number | null }

export interface TopicsAndPapers { topics: AdminTopic[]; papers: Paper[]; untagged: Untagged }

function refuse(error: string, status: number): NextResponse {
  return NextResponse.json({ error }, { status })
}

async function bodyOf(req: NextRequest): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    return undefined
  }
}

const PAGE = 1000

// Every non-empty topic list of one table's published rows, page by page (the
// Data API answers at most 1,000 rows at a time). null when a page fails.
async function topicLists(client: Client, table: 'articles' | 'question_sets'): Promise<string[][] | null> {
  const lists: string[][] = []
  for (let from = 0; from < 100 * PAGE; from += PAGE) {
    const { data, error } = await client
      .from(table)
      .select('topics')
      .eq('status', 'published')
      .neq('topics', '{}')
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error || !Array.isArray(data)) {
      console.error(`topic usage read failed (${table}):`, errorCode(error))
      return null
    }
    for (const row of data as { topics?: unknown }[]) if (Array.isArray(row.topics)) lists.push(row.topics.filter((t): t is string => typeof t === 'string'))
    if (data.length < PAGE) return lists
  }
  return lists
}

async function untaggedCount(client: Client, table: 'articles' | 'question_sets'): Promise<number | null> {
  const { count, error } = await client
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('status', 'published')
    .eq('topics', '{}')
  if (error || typeof count !== 'number') {
    console.error(`untagged count failed (${table}):`, errorCode(error))
    return null
  }
  return count
}

function usage(lists: string[][] | null): Map<string, number> | null {
  if (!lists) return null
  const m = new Map<string, number>()
  for (const list of lists) for (const slug of Array.from(new Set(list))) m.set(slug, (m.get(slug) ?? 0) + 1)
  return m
}

/**
 * Every topic and paper (shown or hidden), sorted. With `counts`, each topic's
 * published notes and practice sets and the "not yet tagged" totals are counted;
 * without (the editors' pickers), every count is null. Throws when the topics
 * or papers cannot be read (the caller decides what the screen shows).
 */
export async function readTopicsAndPapers({ counts }: { counts: boolean }): Promise<TopicsAndPapers> {
  const client = getServerSupabase('admin')
  const [t, p] = await Promise.all([
    client.from('study_topics').select(TOPIC_COLUMNS).limit(5000),
    client.from('qualification_papers').select(PAPER_COLUMNS).limit(5000),
  ])
  if (t.error || !t.data || p.error || !p.data) {
    console.error('admin topics read failed:', errorCode(t.error ?? p.error))
    throw new Error('admin topics read failed')
  }
  const topics = sortTopics((t.data as unknown[]).map(topicFromRow).filter((x): x is Topic => x !== null))
  const papers = sortPapers((p.data as unknown[]).map(paperFromRow).filter((x): x is Paper => x !== null))
  if (!counts) {
    return { topics: topics.map(x => ({ ...x, notes: null, sets: null })), papers, untagged: { notes: null, sets: null } }
  }
  const [noteLists, setLists, untaggedNotes, untaggedSets] = await Promise.all([
    topicLists(client, 'articles'), topicLists(client, 'question_sets'),
    untaggedCount(client, 'articles'), untaggedCount(client, 'question_sets'),
  ])
  const notes = usage(noteLists)
  const sets = usage(setLists)
  return {
    topics: topics.map(x => ({ ...x, notes: notes ? notes.get(x.slug) ?? 0 : null, sets: sets ? sets.get(x.slug) ?? 0 : null })),
    papers,
    untagged: { notes: untaggedNotes, sets: untaggedSets },
  }
}

type Kind = 'subject' | 'exam-body'

/** Is `slug` a row of study_subjects of this kind? null when the check could not be made. */
async function isSubjectOfKind(client: Client, slug: string, kind: Kind): Promise<boolean | null> {
  const { data, error } = await client.from('study_subjects').select('slug').eq('slug', slug).eq('kind', kind).limit(1)
  if (error || !Array.isArray(data)) {
    console.error('topics: subject check failed:', errorCode(error))
    return null
  }
  return data.length === 1
}

/**
 * Do all these topic addresses exist (shown or hidden)? true for an empty list;
 * null when the check could not be made. Used before any topic list is saved
 * on a paper, a study note or a practice set.
 */
export async function topicsExist(client: Client, slugs: readonly string[]): Promise<boolean | null> {
  if (slugs.length === 0) return true
  const { data, error } = await client.from('study_topics').select('slug').in('slug', [...slugs]).limit(slugs.length)
  if (error || !Array.isArray(data)) {
    console.error('topics: existence check failed:', errorCode(error))
    return null
  }
  const found = new Set((data as { slug?: unknown }[]).map(r => r.slug))
  return slugs.every(s => found.has(s))
}

/**
 * The topics a note (max 3) or practice set (max 2) save may store: a clean
 * list, or a refusal the save route returns as it is. Every topic must exist.
 */
export async function checkItemTopics(client: Client, raw: unknown, max: number): Promise<{ ok: true; topics: string[] } | { ok: false; error: string; status: number }> {
  const topics = cleanTopicList(raw, max)
  if (!topics) return { ok: false, error: W.itemTopicsBad(max), status: 400 }
  const exist = await topicsExist(client, topics)
  if (exist === null) return { ok: false, error: W.itemTopicsCheckFailed, status: 500 }
  if (!exist) return { ok: false, error: W.itemTopicsUnknown, status: 400 }
  return { ok: true, topics }
}

// A check or write that did not happen: logged; the write failures are also reported where they happen.
function failed(what: string, error: unknown): NextResponse {
  console.error(`admin ${what} failed:`, errorCode(error))
  return refuse(W.saveFailed, 500)
}

/** POST ?part=topic: add one topic under a subject. Its address is fixed from now on. */
export async function handleTopicAdd(req: NextRequest): Promise<NextResponse> {
  const checked = checkNewTopic(await bodyOf(req))
  if (!checked.ok) return refuse(W.problems[checked.problem], 400)
  const topic = checked.value
  try {
    const client = getServerSupabase('admin')
    const isSubject = await isSubjectOfKind(client, topic.subjectSlug, 'subject')
    if (isSubject === null) return failed('topic subject check', null)
    if (!isSubject) return refuse(W.problems.subjectBad, 400)
    const now = new Date().toISOString()
    const { data, error } = await client
      .from('study_topics')
      .insert({ slug: topic.slug, subject_slug: topic.subjectSlug, ...topicEditValues(topic), created_at: now, updated_at: now })
      .select(TOPIC_COLUMNS)
      .single()
    if (error && (error as { code?: unknown }).code === '23505') return refuse(W.topicAddressTaken, 409)
    const saved = topicFromRow(data)
    if (error || !saved) {
      reportServerError('admin topic add write failed', new Error('admin topic add write failed'), { area: 'admin' })
      return failed('topic add write', error)
    }
    refreshTopicsCache()
    return NextResponse.json({ topic: saved })
  } catch (error) {
    reportServerError('admin topic add failed', error, { area: 'admin' })
    return refuse(W.saveFailed, 500)
  }
}

/** PATCH ?part=topic: change a topic's name, order or shown. Never its address or subject. */
export async function handleTopicEdit(req: NextRequest): Promise<NextResponse> {
  const checked = checkTopicEdit(await bodyOf(req))
  if (!checked.ok) return refuse(W.problems[checked.problem], 400)
  const { slug, fields } = checked.value
  try {
    const { data, error } = await getServerSupabase('admin')
      .from('study_topics')
      .update({ ...topicEditValues(fields), updated_at: new Date().toISOString() })
      .eq('slug', slug)
      .select(TOPIC_COLUMNS)
    if (error || !data) {
      reportServerError('admin topic edit write failed', new Error('admin topic edit write failed'), { area: 'admin' })
      return failed('topic edit write', error)
    }
    if (data.length === 0) return refuse(W.notFound, 404)
    const saved = topicFromRow(data[0])
    if (data.length !== 1 || !saved) return failed('topic edit unexpected row', null)
    refreshTopicsCache()
    return NextResponse.json({ topic: saved })
  } catch (error) {
    reportServerError('admin topic edit failed', error, { area: 'admin' })
    return refuse(W.saveFailed, 500)
  }
}

/** POST ?part=paper: add one paper to a qualification. Its address is fixed from now on. */
export async function handlePaperAdd(req: NextRequest): Promise<NextResponse> {
  const checked = checkNewPaper(await bodyOf(req))
  if (!checked.ok) return refuse(W.problems[checked.problem], 400)
  const paper = checked.value
  try {
    const client = getServerSupabase('admin')
    const isBody = await isSubjectOfKind(client, paper.qualificationSlug, 'exam-body')
    if (isBody === null) return failed('paper qualification check', null)
    if (!isBody) return refuse(W.problems.qualificationBad, 400)
    const exist = await topicsExist(client, paper.topics)
    if (exist === null) return failed('paper topics check', null)
    if (!exist) return refuse(W.itemTopicsUnknown, 400)
    const now = new Date().toISOString()
    const { data, error } = await client
      .from('qualification_papers')
      .insert({ slug: paper.slug, qualification_slug: paper.qualificationSlug, ...paperEditValues(paper), created_at: now, updated_at: now })
      .select(PAPER_COLUMNS)
      .single()
    if (error && (error as { code?: unknown }).code === '23505') return refuse(W.paperAddressTaken, 409)
    const saved = paperFromRow(data)
    if (error || !saved) {
      reportServerError('admin paper add write failed', new Error('admin paper add write failed'), { area: 'admin' })
      return failed('paper add write', error)
    }
    return NextResponse.json({ paper: saved })
  } catch (error) {
    reportServerError('admin paper add failed', error, { area: 'admin' })
    return refuse(W.saveFailed, 500)
  }
}

/** PATCH ?part=paper: change a paper's code, name, stage, order, shown or topics. Never its address or qualification. */
export async function handlePaperEdit(req: NextRequest): Promise<NextResponse> {
  const checked = checkPaperEdit(await bodyOf(req))
  if (!checked.ok) return refuse(W.problems[checked.problem], 400)
  const { slug, fields } = checked.value
  try {
    const client = getServerSupabase('admin')
    const exist = await topicsExist(client, fields.topics)
    if (exist === null) return failed('paper topics check', null)
    if (!exist) return refuse(W.itemTopicsUnknown, 400)
    const { data, error } = await client
      .from('qualification_papers')
      .update({ ...paperEditValues(fields), updated_at: new Date().toISOString() })
      .eq('slug', slug)
      .select(PAPER_COLUMNS)
    if (error || !data) {
      reportServerError('admin paper edit write failed', new Error('admin paper edit write failed'), { area: 'admin' })
      return failed('paper edit write', error)
    }
    if (data.length === 0) return refuse(W.notFound, 404)
    const saved = paperFromRow(data[0])
    if (data.length !== 1 || !saved) return failed('paper edit unexpected row', null)
    return NextResponse.json({ paper: saved })
  } catch (error) {
    reportServerError('admin paper edit failed', error, { area: 'admin' })
    return refuse(W.saveFailed, 500)
  }
}
