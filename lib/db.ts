// Session 41 — private repo deploy test
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { getServerSupabase, type DbContext } from '@/lib/supabase-server'
import { guardCachedRead } from '@/lib/cache-guard'
import { reportServerError } from '@/lib/report-error'
import { readPaged, readPagedIn } from '@/lib/mock-exam-pool'
import { findMockExamSubject, readMockExamSubjects } from '@/lib/mock-exam-subjects'
import { noteSuitsMarket } from '@/lib/article-regions'
import { MARKETS } from '@/lib/subjects-rules'
import { errorCode } from '@/lib/recycle-bin'
import { withOneRetry } from '@/lib/read-retry'
import type { SitemapExplainer } from '@/lib/explainer'

// Every function in this file that has a caller serves public pages, so all
// use the public read limit (the default), except the whole-table counts,
// which name the heavy read limit.
function getSupabase(context: DbContext = 'publicRead') {
  return getServerSupabase(context)
}

// A read problem as a real Error with fixed text and the database's short
// code only (same shape as the getArticleBySlug problem below).
function readProblem(message: string, error: { code?: unknown }): Error & { code?: string } {
  const failed = new Error(message) as Error & { code?: string }
  if (typeof error.code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)) failed.code = error.code
  return failed
}

export interface ArticleSummary {
  id:             string
  title:          string
  slug:           string
  excerpt?:       string
  category?:      string
  category_title?: string
  exam_body?:     string[]
  read_time?:     number
  published_at?:  string
  author_name?:   string
}

export interface ArticleFull extends ArticleSummary {
  content:          string
  seo_title?:       string
  seo_description?: string
  mcq_url?:         string
  last_reviewed?:   string
  canonical_owner?: string
  show_on_sites?:   string[]
  wp_id?:           string
  content_id?:      string
}

export interface QuestionSet {
  id:               string
  title:            string
  slug:             string
  excerpt?:         string
  difficulty?:      string
  topic?:           string
  exam_body?:       string[]
  question_type?:   string
  article_slug?:    string
  seo_title?:       string
  seo_description?: string
  published_at?:    string
  created_at?:      string
  question_count?:  number
}

export interface Question {
  id:                   string
  set_id:               string
  question_order:       number
  type:                 string
  question_text:        string
  option_a:             string | null
  option_b:             string | null
  option_c:             string | null
  option_d:             string | null
  correct_index:        number | null
  explanation?:         string
  writing_model_answer?: string | null
  writing_explanation?: string | null
  case_id?:             string | null
  primary_topic?:       string
  difficulty?:          string
  time_target_minutes?: number
  points?:              number
}

// ── Articles ──────────────────────────────────────────────────────────────────

// The uncached query behind getArticleBySlug. unstable_cache stores whatever
// this RETURNS (null included) for the full revalidate window, but stores
// nothing when it THROWS — so only a genuine "no such published article"
// may return null here. .single() reports zero rows as HTTP 406 with
// PostgREST code PGRST116; anything else (a 503/504 from the gateway, a
// timeout, a network failure — status 0) is transient and is thrown, so it
// can never be cached for an hour as "article not found".
async function fetchPublishedArticleBySlug(slug: string): Promise<ArticleFull | null> {
  const supabase = getSupabase()
  const { data, error, status } = await supabase
    .from('articles')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'published')
    .single()
  if (error && status === 406 && error.code === 'PGRST116') return null
  // A real Error, not the plain PostgREST error object, so the page's error
  // boundary and Sentry get a message and a stack.
  if (error) {
    const failed = new Error(`getArticleBySlug: articles query failed (status ${status})`) as Error & { code?: string }
    if (typeof error.code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)) failed.code = error.code
    throw failed
  }
  if (!data) throw new Error('getArticleBySlug: article read returned no data')
  return data as ArticleFull
}

// Same two-layer approach as getCachedPublishedQuestionCount below:
// unstable_cache persists across requests for an hour, react's cache() on
// the outside dedupes generateMetadata and the page component within one
// render. The unstable_cache wrapper is built per call only so each entry
// can carry its own `article:<slug>` tag (tags are fixed at construction);
// the cache key itself is keyParts + JSON.stringify([slug]), so one slug can
// never return another's row. No platform in the key because none is in the
// query: the row is identical for both hosts, and every host-specific
// decision (canonical, branding) is made by the caller from headers(). The
// publish routes revalidateTag only `article:<slug>`; the shared `articles`
// tag is kept on every entry for future bulk tools.
// Returns null only for a genuine not-found. Any other failure is logged and
// re-thrown, so an article page renders its error boundary with a 500
// instead of a 404 that tells crawlers the article doesn't exist.
const ARTICLE_BY_SLUG_KEY = ['article-by-slug', 'published']

const guardedArticleBySlug = guardCachedRead(ARTICLE_BY_SLUG_KEY, (slug: string) =>
  unstable_cache(fetchPublishedArticleBySlug, ARTICLE_BY_SLUG_KEY, {
    revalidate: 3600,
    tags: ['articles', `article:${slug}`],
  })(slug)
)

export const getArticleBySlug = cache(async (slug: string): Promise<ArticleFull | null> => {
  try {
    return await guardedArticleBySlug(slug)
  } catch (error) {
    console.error('getArticleBySlug error:', errorCode(error))
    throw error
  }
})

// ── Pages sitemap ─────────────────────────────────────────────────────────────

// The reads behind app/sitemaps/pages.xml/route.ts: published AB articles,
// published AB question sets and published courses shown on AB with their
// lessons. If any read fails (or returns no data), the problem is logged and
// reported here and the result is { ok: false }, so the route answers 500
// (never cached) instead of an hour-long sitemap that quietly leaves those
// pages out. Real empty lists are ok: true. Same contract as
// getJobSitemapChunk in lib/jobs.ts.
export interface PagesSitemapArticle {
  slug:             string
  updated_at:       string | null
  category?:        string
  canonical_owner?: string
  show_on_sites?:   string[]
}

export interface PagesSitemapQuestionSet {
  id:           string
  slug:         string
  updated_at:   string | null
  article_slug: string | null
}

export interface PagesSitemapCourse {
  slug:            string
  updated_at:      string | null
  canonical_owner: string | null
  show_on_sites:   string[] | null
  lessonSlugs:     string[]
}

export type PagesSitemapContent =
  | { ok: true; articles: PagesSitemapArticle[]; questionSets: PagesSitemapQuestionSet[]; explainers: SitemapExplainer[]; courses: PagesSitemapCourse[] }
  | { ok: false }

type PagesSitemapCourseRow = Omit<PagesSitemapCourse, 'lessonSlugs'> & { id: string }

// Published courses shown on AB, each with the addresses its lesson pages
// answer on: a lesson counts only inside a chapter of the same course (the
// rule getLessonData in lib/coursesNew.ts uses). Flat reads, one per table.
// Throws on a failed read.
async function readSitemapCourses(supabase: ReturnType<typeof getSupabase>): Promise<PagesSitemapCourse[]> {
  const readOrThrow = <T>(read: { data: T | null; error: { code?: unknown } | null }): T => {
    if (read.error) throw readProblem('sitemap pages read failed', read.error)
    if (!read.data) throw readProblem('sitemap pages read returned no data', {})
    return read.data
  }

  const rows = readOrThrow(await supabase
    .from('courses')
    .select('id, slug, updated_at, canonical_owner, show_on_sites')
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])) as PagesSitemapCourseRow[]
  if (rows.length === 0) return []
  const courseIds = rows.map(c => c.id)

  const chapters = readOrThrow(await supabase
    .from('course_chapters')
    .select('id, course_id')
    .in('course_id', courseIds)) as { id: string; course_id: string }[]
  const courseByChapter = new Map(chapters.map(ch => [ch.id, ch.course_id]))

  const lessons = readOrThrow(await supabase
    .from('course_lessons')
    .select('slug, course_id, chapter_id')
    .in('course_id', courseIds)) as { slug: string | null; course_id: string; chapter_id: string }[]

  return rows.map(({ id, ...course }) => ({
    ...course,
    lessonSlugs: Array.from(new Set(
      lessons
        .filter(l => l.slug && l.course_id === id && courseByChapter.get(l.chapter_id) === id)
        .map(l => l.slug as string),
    )),
  }))
}

export async function getPagesSitemapContent(): Promise<PagesSitemapContent> {
  const supabase = getSupabase()

  const articlesRead = await supabase
    .from('articles')
    .select('slug, updated_at, category, canonical_owner, show_on_sites')
    .eq('status', 'published')
    .eq('platform', 'ab')

  const questionSetsRead = await supabase
    .from('question_sets')
    .select('id, slug, updated_at, article_slug')
    .eq('status', 'published')
    .eq('platform', 'ab')

  // Published question explainers (D401); each follows its set's owner.
  const explainersRead = await supabase
    .from('question_explainers')
    .select('set_id, slug, updated_at')
    .eq('status', 'published')

  try {
    const problem = articlesRead.error ?? questionSetsRead.error ?? explainersRead.error
    if (problem || !articlesRead.data || !questionSetsRead.data || !explainersRead.data) {
      throw readProblem(problem ? 'sitemap pages read failed' : 'sitemap pages read returned no data', problem ?? {})
    }
    return {
      ok:           true,
      articles:     articlesRead.data as PagesSitemapArticle[],
      questionSets: questionSetsRead.data as PagesSitemapQuestionSet[],
      explainers:   explainersRead.data as SitemapExplainer[],
      courses:      await readSitemapCourses(supabase),
    }
  } catch (err) {
    const error = err as Error & { code?: string }
    console.error('getPagesSitemapContent error:', error.code ?? 'no code')
    reportServerError('sitemap pages read failed', error, { area: 'public' })
    return { ok: false }
  }
}

const QUALIFICATION_SLUGS = ['acca', 'cima', 'aat', 'icaew', 'eticpa', 'eticpa-atq', 'eticpa-cpa']

// The uncached query behind getArticlesByCategory. It throws on any error,
// so unstable_cache never stores a failure as an empty category.
// byExamBody: the page knows the row's kind from the subjects list (S-1b);
// without it the fixed list of qualification addresses decides, as before.
async function fetchArticlesByCategory(categorySlug: string, byExamBody?: boolean): Promise<ArticleSummary[]> {
  const supabase = getSupabase()
  const isQualification = byExamBody ?? QUALIFICATION_SLUGS.includes(categorySlug.toLowerCase())
  let query = supabase
    .from('articles')
    .select('id, title, slug, excerpt, category, category_title, exam_body, read_time, published_at, author_name')
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])
    .order('title', { ascending: true })

  if (isQualification) {
    query = query.contains('exam_body', [categorySlug.toLowerCase()])
  } else {
    query = query.eq('category', categorySlug)
  }

  const { data, error, status } = await query.limit(3000)
  if (error) throw readProblem(`getArticlesByCategory: articles query failed (status ${status})`, error)
  if (!data) return []
  return data as ArticleSummary[]
}

// Cached the same way as getArticleBySlug: the category list was read from
// the database on every request, the slowest part of a /study/<category>
// page. unstable_cache keeps it for an hour; the cache key is keyParts +
// JSON.stringify([categorySlug]), so one category can never return another's
// rows, and each entry carries its own `articles-category:<slug>` tag. No
// platform in the key because none varies in the query (it always reads
// show_on_sites 'ab'). A newly published article can take up to an hour to
// appear in its category list; that lag is accepted (FINDINGS DT).
const ARTICLES_BY_CATEGORY_KEY = ['articles-by-category', 'published', 'ab']

const guardedArticlesByCategory = guardCachedRead(ARTICLES_BY_CATEGORY_KEY, (categorySlug: string, byExamBody?: boolean) =>
  byExamBody === undefined
    ? unstable_cache(fetchArticlesByCategory, ARTICLES_BY_CATEGORY_KEY, {
        revalidate: 3600,
        tags: ['articles', `articles-category:${categorySlug}`],
      })(categorySlug)
    : unstable_cache(fetchArticlesByCategory, ARTICLES_BY_CATEGORY_KEY, {
        revalidate: 3600,
        tags: ['articles', `articles-category:${categorySlug}`],
      })(categorySlug, byExamBody)
)

// Returns an empty list only for a genuine empty result. Any failure is
// thrown, so the page renders its error page with a 500 instead of an
// empty category.
// byExamBody (S-1b): the row's kind from the subjects list. When it matches
// the fixed qualification list (every row today) the read and its cache key
// are exactly as before; only a row whose kind differs from that list (a new
// exam body added in the admin Subjects screen) passes its kind on.
export async function getArticlesByCategory(categorySlug: string, byExamBody?: boolean): Promise<ArticleSummary[]> {
  const asBefore = byExamBody === undefined || byExamBody === QUALIFICATION_SLUGS.includes(categorySlug.toLowerCase())
  return asBefore ? guardedArticlesByCategory(categorySlug) : guardedArticlesByCategory(categorySlug, byExamBody)
}

export async function getAllArticleSlugs(): Promise<string[]> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('articles')
    .select('slug')
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])
  if (error || !data) return []
  return data.map((r: { slug: string }) => r.slug)
}

// Count functions below all follow the same shape. unstable_cache stores
// whatever it's given (a fallback 0 would be served for the whole TTL) and
// nothing when the function throws, so failures, including a missing count
// with no error, throw inside the cached function. The exported function
// catches outside the cache and returns the 0.
async function fetchCategoryCount(category: string): Promise<number> {
  const { count, error, status } = await getSupabase()
    .from('articles')
    .select('*', { count: 'exact', head: true })
    .eq('category', category)
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])
  if (error) throw readProblem(`category count query failed (status ${status})`, error)
  if (count === null) throw new Error(`category count query returned no count (status ${status})`)
  return count
}

const cachedCategoryCount = guardCachedRead(['getCategoryCounts'], unstable_cache(fetchCategoryCount, ['getCategoryCounts'], {
  revalidate: 3600,
  tags: ['counts', 'articles'],
}))

// Cached per category, so one failed count reads as 0 for that category only
// and the others keep their real values, as they did before caching. Read in
// parallel, so a cold cache costs one round trip, not ten; keys keep the
// category order.
// The ten subjects counted before S-1b; the pages now pass the subjects list's
// own addresses (S-1b), which for today's rows are these ten.
const DEFAULT_COUNT_CATEGORIES = [
  'financial-accounting', 'financial-management', 'management-accounting',
  'financial-market', 'business-management', 'audit-assurance',
  'taxation', 'economics', 'cryptocurrency', 'tools-templates',
]

export async function getCategoryCounts(categories: readonly string[] = DEFAULT_COUNT_CATEGORIES): Promise<Record<string, number>> {
  return Object.fromEntries(await Promise.all(categories.map(async (cat): Promise<[string, number]> => {
    try {
      return [cat, await cachedCategoryCount(cat)]
    } catch (error) {
      console.error('getCategoryCounts error:', errorCode(error))
      reportServerError('article category count read failed', error, { area: 'public' })
      return [cat, 0]
    }
  })))
}

// Published Accounting Body notes tagged with one exam body (S-1b): only asked
// for an exam body added in the admin Subjects screen, whose page and card
// appear once it has a note. Same shape as fetchCategoryCount.
async function fetchExamBodyCount(examBody: string): Promise<number> {
  const { count, error, status } = await getSupabase()
    .from('articles')
    .select('*', { count: 'exact', head: true })
    .contains('exam_body', [examBody])
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])
  if (error) throw readProblem(`exam body count query failed (status ${status})`, error)
  if (count === null) throw new Error(`exam body count query returned no count (status ${status})`)
  return count
}

// LE-1 (D566): one retry inside the read, so one slow first count does not hide an added qualification (NZZZV).
const cachedExamBodyCount = guardCachedRead(['getExamBodyCounts'], unstable_cache((examBody: string) => withOneRetry(() => fetchExamBodyCount(examBody)), ['getExamBodyCounts'], {
  revalidate: 3600,
  tags: ['counts', 'articles'],
}))

// A failed count reads as 0 for that exam body only (its card stays hidden
// until the next read), as getCategoryCounts does.
export async function getExamBodyCounts(examBodies: readonly string[]): Promise<Record<string, number>> {
  return Object.fromEntries(await Promise.all(examBodies.map(async (body): Promise<[string, number]> => {
    try {
      return [body, await cachedExamBodyCount(body)]
    } catch (error) {
      console.error('getExamBodyCounts error:', errorCode(error))
      reportServerError('article exam body count read failed', error, { area: 'public' })
      return [body, 0]
    }
  })))
}

export async function searchArticles(query: string): Promise<ArticleSummary[]> {
  const supabase = getSupabase()
  const safeQuery = query.replace(/[,()]/g, '')
  if (!safeQuery) return []
  const { data, error } = await supabase
    .from('articles')
    .select('id, title, slug, excerpt, category, category_title, exam_body, published_at')
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])
    .or(`title.ilike.%${safeQuery}%,excerpt.ilike.%${safeQuery}%`)
    .order('published_at', { ascending: false })
    .limit(50)
  if (error || !data) return []
  return data as ArticleSummary[]
}

// ── Question Sets ─────────────────────────────────────────────────────────────

// Returns null only for a genuine "no such published set": .single() reports
// zero rows as HTTP 406 with PostgREST code PGRST116 (same rule as
// fetchPublishedArticleBySlug above). Any other failure is thrown, so the
// page renders its error page with a 500 instead of a 404.
export async function getQuestionSetBySlug(slug: string): Promise<QuestionSet | null> {
  const supabase = getSupabase()
  const { data, error, status } = await supabase
    .from('question_sets')
    .select('*')
    .eq('slug', slug)
    .eq('status', 'published')
    .single()
  if (error && status === 406 && error.code === 'PGRST116') return null
  if (error) throw readProblem(`getQuestionSetBySlug: question_sets query failed (status ${status})`, error)
  if (!data) throw new Error('getQuestionSetBySlug: empty response')
  return data as QuestionSet
}

export async function getQuestionsBySetId(setId: string): Promise<Question[]> {
  const supabase = getSupabase()
  const { data, error, status } = await supabase
    .from('questions')
    .select('*')
    .eq('set_id', setId)
    .order('question_order', { ascending: true })
  if (error) throw readProblem(`getQuestionsBySetId: questions query failed (status ${status})`, error)
  if (!data) return []
  return data as Question[]
}

export interface QuestionCase {
  id:           string
  set_id:       string
  case_id:      string
  title:        string
  exhibit_html: string
  created_at:   string
}

export async function getCasesBySetId(setId: string): Promise<QuestionCase[]> {
  const supabase = getSupabase()
  const { data, error, status } = await supabase
    .from('question_cases')
    .select('*')
    .eq('set_id', setId)
    .order('created_at', { ascending: true })
  if (error) throw readProblem(`getCasesBySetId: question_cases query failed (status ${status})`, error)
  if (!data) return []
  return data as QuestionCase[]
}

// Cached versions of the three reads above, for the public question-set page
// only (same two-layer approach as getArticleBySlug: unstable_cache for an
// hour across requests, react's cache() on the outside so metadata and the
// page share one read per render). The uncached functions stay as they are
// for every other caller, so admin tools always see fresh data; visitors may
// see an edit up to an hour late. Each entry carries its own per-set tag. A
// failure is thrown and never stored; a genuine not-found (null or []) is.
const PUBLIC_QUESTION_SET_KEY = ['public-question-set-by-slug']
const PUBLIC_QUESTIONS_KEY = ['public-questions-by-set']
const PUBLIC_CASES_KEY = ['public-cases-by-set']

const guardedPublicQuestionSet = guardCachedRead(PUBLIC_QUESTION_SET_KEY, (slug: string) =>
  unstable_cache(getQuestionSetBySlug, PUBLIC_QUESTION_SET_KEY, {
    revalidate: 3600,
    tags: ['question-sets', `question-set:${slug}`],
  })(slug)
)

const guardedPublicQuestions = guardCachedRead(PUBLIC_QUESTIONS_KEY, (setId: string) =>
  unstable_cache(getQuestionsBySetId, PUBLIC_QUESTIONS_KEY, {
    revalidate: 3600,
    tags: ['question-sets', `question-set-id:${setId}`],
  })(setId)
)

const guardedPublicCases = guardCachedRead(PUBLIC_CASES_KEY, (setId: string) =>
  unstable_cache(getCasesBySetId, PUBLIC_CASES_KEY, {
    revalidate: 3600,
    tags: ['question-sets', `question-set-id:${setId}`],
  })(setId)
)

export const getPublicQuestionSetBySlug = cache(async (slug: string): Promise<QuestionSet | null> =>
  guardedPublicQuestionSet(slug)
)

export const getPublicQuestionsBySetId = cache(async (setId: string): Promise<Question[]> =>
  guardedPublicQuestions(setId)
)

export const getPublicCasesBySetId = cache(async (setId: string): Promise<QuestionCase[]> =>
  guardedPublicCases(setId)
)

// Text used inside an ilike pattern matches itself only: the LIKE wildcards
// % and _ and the escape character \ are escaped (\ is PostgreSQL's default
// LIKE escape).
export function escapeLikeText(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`)
}

// The filters shared by the list read and its total-only read.
function questionSetsListQuery<Columns extends string>(
  supabase: ReturnType<typeof getSupabase>,
  columns: Columns,
  options: { count: 'exact'; head?: boolean },
  filters: { difficulty?: string; search?: string; startsWith?: string; ids?: string[] },
) {
  let query = supabase
    .from('question_sets')
    .select(columns, options)
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])

  if (filters.difficulty) query = query.eq('difficulty', filters.difficulty)
  if (filters.search)     query = query.ilike('title', `%${filters.search}%`)
  if (filters.startsWith) query = query.ilike('title', `${escapeLikeText(filters.startsWith)}%`)
  if (filters.ids)        query = query.in('id', filters.ids)
  return query
}

// PostgREST answers a range that starts after the last row with HTTP 416 and
// code PGRST103 ("Requested range not satisfiable"); supabase-js passes the
// status and code through and gives no count. That page is past the end, not
// a failure.
function isRangePastEnd(error: { code?: unknown }, status: number): boolean {
  return status === 416 || error.code === 'PGRST103'
}

export async function getQuestionSets(params: {
  difficulty?: string
  search?: string
  startsWith?: string
  category?: string
  // Only these sets (the subject filter). An empty list matches nothing and
  // sends no query.
  ids?: string[]
  page?: number
  perPage?: number
  sortBy?: string
}): Promise<{ sets: QuestionSet[]; total: number }> {
  const { difficulty, search, startsWith, ids, page = 1, perPage = 12, sortBy = 'alpha' } = params
  if (ids && ids.length === 0) return { sets: [], total: 0 }
  const supabase = getSupabase()
  const start = (page - 1) * perPage
  const end   = start + perPage - 1
  const filters = { difficulty, search, startsWith, ids }

  let query = questionSetsListQuery(
    supabase,
    'id, title, slug, excerpt, difficulty, topic, exam_body, question_type, published_at',
    { count: 'exact' },
    filters,
  )
  if (sortBy === 'newest') {
    query = query.order('published_at', { ascending: false })
  } else {
    query = query.order('title', { ascending: true })
  }

  query = query.range(start, end)

  const { data, error, count, status } = await query
  if (error && start > 0 && isRangePastEnd(error, status)) {
    // No rows on this page: read the exact total of the same filters.
    const counted = await questionSetsListQuery(supabase, 'id', { count: 'exact', head: true }, filters)
    if (counted.error) throw readProblem(`getQuestionSets: question_sets count failed (status ${counted.status})`, counted.error)
    if (counted.count === null) throw new Error(`getQuestionSets: question_sets count returned no count (status ${counted.status})`)
    return { sets: [], total: counted.count }
  }
  if (error) throw readProblem(`getQuestionSets: question_sets query failed (status ${status})`, error)
  if (!data) return { sets: [], total: 0 }
  return { sets: data as QuestionSet[], total: count ?? 0 }
}

// Cached list read for the public /practice-questions page only. Plain list
// pages (no search, page 1-20, a known difficulty, 12 per page, with or
// without a subject) are kept for an hour; every other request reads fresh
// through getQuestionSets. The key holds primitives only: the subject is its
// slug ('' for none), and its set ids come from getPublicPracticeFilters().
// getQuestionSets itself stays uncached for its other caller. A failure is
// thrown and never stored.
const PUBLIC_QUESTION_SETS_LIST_KEY = ['public-question-sets-list']
const PUBLIC_LIST_DIFFICULTIES = ['', 'beginner', 'intermediate', 'advanced']

// A subject slug of the mock-exam subjects (exact match), or '' for none.
async function listSubject(category: string | undefined): Promise<string> {
  return (category && (await findMockExamSubject(category))?.slug) || ''
}

// The set ids of a subject, or undefined for no subject.
async function subjectSetIds(subjectSlug: string): Promise<string[] | undefined> {
  const subject = subjectSlug ? await findMockExamSubject(subjectSlug) : undefined
  if (!subject) return undefined
  return (await getPublicPracticeFilters()).subjectSetIds[subject.category] ?? []
}

async function fetchPublicQuestionSetsList(difficulty: string, page: number, sort: 'newest' | 'alpha', subject: string) {
  const ids = await subjectSetIds(subject)
  return getQuestionSets({ difficulty: difficulty || undefined, ids, page, perPage: 12, sortBy: sort })
}

const guardedPublicQuestionSetsList = guardCachedRead(
  PUBLIC_QUESTION_SETS_LIST_KEY,
  (difficulty: string, page: number, sort: 'newest' | 'alpha', subject: string) =>
    unstable_cache(fetchPublicQuestionSetsList, PUBLIC_QUESTION_SETS_LIST_KEY, {
      revalidate: 3600,
      tags: ['question-sets', 'question-sets-list'],
    })(difficulty, page, sort, subject)
)

export async function getPublicQuestionSets(params: {
  difficulty?: string
  search?: string
  startsWith?: string
  category?: string
  // QF-2: a qualification's market; only the sets that suit it.
  market?: string
  page?: number
  perPage?: number
  sortBy?: string
}): Promise<{ sets: QuestionSet[]; total: number }> {
  const { difficulty = '', search, startsWith, category, market, page = 1, perPage = 12, sortBy } = params
  const subject = await listSubject(category)
  if (market) {
    const marketIds = (await getPublicPracticeFilters()).marketSetIds[market] ?? []
    const subjectIds = await subjectSetIds(subject)
    const ids = subjectIds ? marketIds.filter(id => subjectIds.includes(id)) : marketIds
    return getQuestionSets({ ...params, ids })
  }
  const cacheable =
    !search &&
    !startsWith &&
    Number.isInteger(page) && page >= 1 && page <= 20 &&
    PUBLIC_LIST_DIFFICULTIES.includes(difficulty) &&
    perPage === 12
  if (!cacheable) return getQuestionSets({ ...params, ids: await subjectSetIds(subject) })
  return guardedPublicQuestionSetsList(difficulty, page, sortBy === 'newest' ? 'newest' : 'alpha', subject)
}

// The levels of the /practice-questions level filter, in its order.
export const QUESTION_SET_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const

// The /practice-questions filters: how many live AB sets each level has, and
// for each mock-exam subject the ids of its sets (S-1d-2: the subjects come
// from the admin Subjects list, read outside the cache; their categories are
// part of the cache key, so a list change is never served from an old entry,
// and a failed list read is never stored). A set belongs
// to a subject when its article is a published article of that category, the
// same rule as the mock-exam pool (lib/mock-exam-pool.ts). Read with GET and
// an exact total, in pages (readPaged), never head counts; kept for an hour
// under the list's tags. Any failed or short read is thrown and never stored.
export interface PracticeFilters {
  difficultyCounts: Record<string, number>
  subjectSetIds: Record<string, string[]>
  // QF-2 (D539): for each market, the ids of the sets whose note suits it
  // (the note's regions are empty or hold the market; lib/article-regions.ts).
  marketSetIds: Record<string, string[]>
}

// QF-2: a new key, so an entry stored before marketSetIds existed is never served.
const PUBLIC_PRACTICE_FILTERS_KEY = ['public-practice-filters-qf2']

async function fetchPracticeFilters(categories: string): Promise<PracticeFilters> {
  const supabase = getSupabase()
  const sets = await readPaged<{ id: string; article_slug: string | null; difficulty: string | null }>('practice-filters question_sets', () =>
    supabase.from('question_sets').select('id, article_slug, difficulty', { count: 'exact' })
      .eq('status', 'published').contains('show_on_sites', ['ab'])
      .order('id', { ascending: true }))
  const slugs = Array.from(new Set(sets.map(s => s.article_slug).filter((s): s is string => !!s))).sort()
  const articles = await readPagedIn<{ slug: string; category: string | null; regions: string[] | null }>('practice-filters articles', slugs, chunk =>
    supabase.from('articles').select('slug, category, regions', { count: 'exact' })
      .eq('status', 'published').in('slug', chunk)
      .order('slug', { ascending: true }))
  const categoryOf = new Map(articles.map(a => [a.slug, a.category]))
  const regionsOf = new Map(articles.map(a => [a.slug, a.regions ?? []]))

  const difficultyCounts: Record<string, number> = {}
  for (const level of QUESTION_SET_DIFFICULTIES) difficultyCounts[level] = 0
  const subjectSetIds: Record<string, string[]> = {}
  for (const category of categories.split(',').filter(Boolean)) subjectSetIds[category] = []
  const marketSetIds: Record<string, string[]> = {}
  for (const market of MARKETS) marketSetIds[market] = []
  const has = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key)

  for (const set of sets) {
    if (set.difficulty && has(difficultyCounts, set.difficulty)) difficultyCounts[set.difficulty]++
    const category = set.article_slug ? categoryOf.get(set.article_slug) : undefined
    if (category && has(subjectSetIds, category)) subjectSetIds[category].push(set.id)
    // A set whose note is not a published note has no region: it suits every market.
    const regions = set.article_slug ? regionsOf.get(set.article_slug) : undefined
    for (const market of MARKETS) if (noteSuitsMarket(regions ?? [], market)) marketSetIds[market].push(set.id)
  }
  for (const ids of Object.values(subjectSetIds)) ids.sort()
  for (const ids of Object.values(marketSetIds)) ids.sort()
  return { difficultyCounts, subjectSetIds, marketSetIds }
}

const guardedPracticeFilters = guardCachedRead(
  PUBLIC_PRACTICE_FILTERS_KEY,
  (categories: string) =>
    unstable_cache(fetchPracticeFilters, PUBLIC_PRACTICE_FILTERS_KEY, {
      revalidate: 3600,
      tags: ['question-sets', 'question-sets-list'],
    })(categories)
)

export async function getPublicPracticeFilters(): Promise<PracticeFilters> {
  const categories = (await readMockExamSubjects()).map(s => s.category).join(',')
  return guardedPracticeFilters(categories)
}

async function fetchQuestionSetCount(): Promise<number> {
  const supabase = getSupabase('publicHeavyRead')
  const { count, error, status } = await supabase
    .from('question_sets')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'published')
    .contains('show_on_sites', ['ab'])
  if (error) throw readProblem(`question set count query failed (status ${status})`, error)
  if (count === null) throw new Error(`question set count query returned no count (status ${status})`)
  return count
}

const cachedQuestionSetCount = guardCachedRead(['getQuestionSetCount'], unstable_cache(fetchQuestionSetCount, ['getQuestionSetCount'], {
  revalidate: 3600,
  tags: ['counts', 'questions'],
}))

export async function getQuestionSetCount(): Promise<number> {
  try {
    return await cachedQuestionSetCount()
  } catch (error) {
    console.error('getQuestionSetCount error:', errorCode(error))
    reportServerError('question set count read failed', error, { area: 'public' })
    return 0
  }
}

// The footer's "Practice Questions" tile was showing the SET count
// (question_sets rows — 181), not the individual QUESTION count the label
// actually claims. Individual questions live in their own `questions`
// table (see the Question interface above and getQuestionsBySetId below),
// each with a `set_id` foreign key back to question_sets — not a JSON
// array embedded on the set row — so counting them is a normal indexed
// COUNT, not a read of every set's contents. `questions` itself carries no
// status/show_on_sites of its own; "published" and host-reachability are
// properties of the parent set, so this filters through an embedded
// `question_sets!inner(...)` join (PostgREST/Supabase's standard way to
// filter a count on a related table) rather than fetching sets first and
// counting client-side — still exactly one HEAD-only round trip, same cost
// class as every other count here. Deliberately no siteCode parameter, for
// the same reason getQuestionSetCount() has none: /practice-questions
// itself has no per-host split for question sets yet (fixed 'ab' filter,
// see getQuestionSets above), so a question living in an 'ab'-only set is
// what both hosts already see — matching, not inventing, that reality.
async function fetchPublishedQuestionCount(): Promise<number> {
  const supabase = getSupabase('publicHeavyRead')
  const { count, error, status } = await supabase
    .from('questions')
    .select('*, question_sets!inner(status, show_on_sites)', { count: 'exact', head: true })
    .eq('question_sets.status', 'published')
    .contains('question_sets.show_on_sites', ['ab'])
  if (error) throw readProblem(`question count query failed (status ${status})`, error)
  if (count === null) throw new Error(`question count query returned no count (status ${status})`)
  return count
}

const cachedPublishedQuestionCount = guardCachedRead(['getPublishedQuestionCount'], unstable_cache(fetchPublishedQuestionCount, ['getPublishedQuestionCount'], {
  revalidate: 3600,
  tags: ['counts', 'questions'],
}))

export async function getPublishedQuestionCount(): Promise<number> {
  try {
    return await cachedPublishedQuestionCount()
  } catch (error) {
    console.error('getPublishedQuestionCount error:', errorCode(error))
    reportServerError('question count read failed', error, { area: 'public' })
    return 0
  }
}

// unstable_cache (inside getPublishedQuestionCount) persists this across
// requests for 1 hour — see the equivalent comment on
// getCachedBrowsableJobsCount in lib/jobs.ts for the full reasoning,
// including why react's cache() stays on the outside. No platform
// argument here to key on: getPublishedQuestionCount() is deliberately
// fixed to 'ab' for both hosts already (see its own comment above), so one
// cache entry serving both platforms matches, not changes, that.
export const getCachedPublishedQuestionCount = cache(getPublishedQuestionCount)

// Real per-host article count for the footer stat. Deliberately mirrors
// the filter of getPublishedArticlesForSite() in lib/articles-list.ts (the /articles page's reader) — status='published'
// AND show_on_sites contains the requesting host's code — NOT
// canonical_owner, which is a different, narrower concept (which site
// originally authored a piece, used by app/et-sitemap/route.ts) that
// currently returns zero rows for EthioTax. show_on_sites is what actually
// decides whether an article is reachable on a given host — it's the same
// column /articles itself filters on — so a count built from it agrees
// with what a visitor to that host's /articles page would actually see,
// including EthioTax showing shared-library articles that were authored
// on Accounting Body but tagged reachable on both.
async function fetchPublishedArticleCount(siteCode: string): Promise<number> {
  const supabase = getSupabase('publicHeavyRead')
  const { count, error, status } = await supabase
    .from('articles')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'published')
    .contains('show_on_sites', [siteCode])
  if (error) throw readProblem(`article count query failed (status ${status})`, error)
  if (count === null) throw new Error(`article count query returned no count (status ${status})`)
  return count
}

const cachedPublishedArticleCount = guardCachedRead(['getPublishedArticleCount'], unstable_cache(fetchPublishedArticleCount, ['getPublishedArticleCount'], {
  revalidate: 3600,
  tags: ['counts', 'articles'],
}))

export async function getPublishedArticleCount(siteCode: string): Promise<number> {
  try {
    return await cachedPublishedArticleCount(siteCode)
  } catch (error) {
    console.error('getPublishedArticleCount error:', errorCode(error))
    reportServerError('article count read failed', error, { area: 'public' })
    return 0
  }
}

// unstable_cache (inside getPublishedArticleCount) persists this across
// requests for 1 hour; siteCode is the wrapped function's own argument, so
// 'ab' and 'et' are genuinely separate cache entries (see the fuller
// reasoning on getCachedBrowsableJobsCount in lib/jobs.ts — same two-layer
// approach, same platform-keying guarantee).
export const getCachedPublishedArticleCount = cache(getPublishedArticleCount)

// Returns an empty list only for a genuine empty result. Any failure is
// thrown, so the module page renders its error page with a 500 instead of
// "0 published" study notes.
export async function getETICPAModuleArticles(level: string, module: string): Promise<ArticleSummary[]> {
  const supabase = getSupabase()
  const { data, error, status } = await supabase
    .from('articles')
    .select('id, title, slug, excerpt, category, category_title, exam_body, read_time, published_at, author_name')
    .eq('status', 'published')
    .eq('eticpa_level', level)
    .eq('eticpa_module', module)
    .order('title', { ascending: true })
    .limit(5000)
  if (error) throw readProblem(`getETICPAModuleArticles: articles query failed (status ${status})`, error)
  if (!data) return []
  return data as ArticleSummary[]
}

// ── Admin: Question Sets ─────────────────────────────────────────────────────

export async function getAllQuestionSetsForAdmin(): Promise<QuestionSet[]> {
  const supabase = getSupabase()
  const { data: setsData, error: setsError } = await supabase
    .from('question_sets')
    .select('id, title, slug, difficulty, topic, exam_body, question_type, created_at')
    .order('created_at', { ascending: false })

  if (setsError || !setsData) return []

  const setIds = (setsData as QuestionSet[]).map(s => s.id)
  const countsBySetId = new Map<string, number>()

  if (setIds.length > 0) {
    const { data: questionsData, error: questionsError } = await supabase
      .from('questions')
      .select('id, set_id')
      .in('set_id', setIds)

    if (questionsError) return []

    for (const q of (questionsData as { id: string; set_id: string }[] | null) ?? []) {
      countsBySetId.set(q.set_id, (countsBySetId.get(q.set_id) ?? 0) + 1)
    }
  }

  return (setsData as QuestionSet[]).map(s => ({
    ...s,
    question_count: countsBySetId.get(s.id) ?? 0,
  }))
}
