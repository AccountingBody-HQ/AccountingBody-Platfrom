import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { getServerSupabase, type DbContext } from '@/lib/supabase-server'
import { guardCachedRead } from '@/lib/cache-guard'
import { errorCode } from '@/lib/recycle-bin'
import { LESSON_MEDIA, SHOWN_IN_COURSE, lessonsShown, type LessonToShow } from '@/lib/lessons-shown'

// Public pages use the public read limit (the default). getCourseBySlug's
// admin mode is used only by admin tools, which get the admin limit.
function getSupabase(context: DbContext = 'publicRead') {
  return getServerSupabase(context)
}

// A read problem as a real Error with fixed text and the database's short
// code only.
function readProblem(message: string, error: { code?: unknown }): Error & { code?: string } {
  const failed = new Error(message) as Error & { code?: string }
  if (typeof error.code === 'string' && /^[A-Za-z0-9_.-]{1,40}$/.test(error.code)) failed.code = error.code
  return failed
}

/** The words of an article that visitors may read inside a published course: a note's own, and that of a planned course's lesson. */
export { SHOWN_IN_COURSE }

export interface CourseArticle {
  id:         string
  title:      string
  slug:       string
  excerpt?:   string
  category?:  string
  readTime?:  number
  contentId?: string
  wpId?:      string
  content?:   string
}

export interface CourseLesson {
  id:               string
  title:            string
  slug:             string
  lessonOrder:      number
  estimatedTime?:   number
  videoUrl?:        string
  audioUrl?:        string
  externalQuizUrl?: string
  articles:         CourseArticle[]
}

export interface CourseChapter {
  id:           string
  title:        string
  chapterOrder: number
  lessons:      CourseLesson[]
}

export interface Course {
  id:               string
  title:            string
  slug:             string
  description?:     string
  metaDescription?: string
  level?:           string
  status:           string
  isFeatured:       boolean
  showOnSites:      string[]
  canonicalOwner:   string
  /** 'planned' for a course the course system made (lib/course-kinds.ts); none for every other course. */
  kind?:            string
  chapters:         CourseChapter[]
}

export interface CourseSummary {
  id:             string
  title:          string
  slug:           string
  description?:   string
  level?:         string
  status:         string
  isFeatured:     boolean
  showOnSites:    string[]
  canonicalOwner: string
  chapterCount:   number
  lessonCount:    number
}

interface RawArticleRow {
  id:         string
  title:      string
  slug:       string
  excerpt:    string | null
  read_time:  number | null
  content_id: string | null
  wp_id:      string | null
}

interface RawArticleFullRow extends RawArticleRow {
  content:  string | null
  category: string | null
}

interface RawCourseStageRow {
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

interface RawChapterStageRow {
  id:            string
  chapter_title: string
  chapter_order: number
}

interface RawChapterListRow {
  id:        string
  course_id: string
}

interface RawLessonStageRow {
  id:                string
  title:             string
  slug:              string
  lesson_order:      number
  chapter_id:        string
  estimated_time:    number | null
  video_url:         string | null
  audio_url:         string | null
  external_quiz_url: string | null
}

interface RawLessonListRow extends LessonToShow {
  chapter_id: string
}

interface RawLessonArticleStageRow {
  lesson_id:     string
  article_order: number
  articles:      RawArticleRow | null
}

interface RawLessonArticleLinkRow {
  lesson_id:     string
  article_order: number
  article_id:    string
}

// Runs the four stages. Any stage's database error is thrown with fixed
// text and the short code only. No error and no data at stage 1 is a genuine
// empty list.
async function readPublishedCourses(site?: string): Promise<CourseSummary[]> {
  const supabase = getSupabase()
  // Stage 1: fetch courses (flat, no embed)
  let query = supabase
    .from('courses')
    .select('id, title, slug, description, level, status, is_featured, show_on_sites, canonical_owner')
    .eq('status', 'published')
    .order('title', { ascending: true })

  if (site) {
    query = query.contains('show_on_sites', [site])
  }

  const { data: coursesData, error, status } = await query
  if (error) throw readProblem(`getPublishedCourses: courses query failed (status ${status})`, error)
  if (!coursesData) return []

  const courses = coursesData as unknown as RawCourseStageRow[]
  const courseIds = courses.map(c => c.id)

  const chaptersByCourseId = new Map<string, RawChapterListRow[]>()
  const lessonCountByChapterId = new Map<string, number>()

  if (courseIds.length > 0) {
    // Stage 2: fetch chapters (flat, no embed)
    const { data: chaptersData, error: chaptersError, status: chaptersStatus } = await supabase
      .from('course_chapters')
      .select('id, course_id')
      .in('course_id', courseIds)
    if (chaptersError) throw readProblem(`getPublishedCourses: course_chapters query failed (status ${chaptersStatus})`, chaptersError)

    const chapters = (chaptersData as unknown as RawChapterListRow[] | null) ?? []
    for (const ch of chapters) {
      const list = chaptersByCourseId.get(ch.course_id) ?? []
      list.push(ch)
      chaptersByCourseId.set(ch.course_id, list)
    }

    const chapterIds = Array.from(new Set(chapters.map(ch => ch.id)))

    if (chapterIds.length > 0) {
      // Stage 3: fetch lessons (flat, no embed)
      const { data: lessonsData, error: lessonsError, status: lessonsStatus } = await supabase
        .from('course_lessons')
        .select(`id, chapter_id, ${LESSON_MEDIA}`)
        .in('chapter_id', chapterIds)
      if (lessonsError) throw readProblem(`getPublishedCourses: course_lessons query failed (status ${lessonsStatus})`, lessonsError)

      const lessons = (lessonsData as unknown as RawLessonListRow[] | null) ?? []
      // Stage 4: which lessons hold something for a visitor. The course's page leaves the others out (CS6), so the list does not count them.
      const holds = await lessonsShown(supabase, lessons, (table, code, problem) => readProblem(`getPublishedCourses: ${table} query failed (status ${code})`, problem))
      for (const l of lessons.filter(x => holds.has(x.id))) {
        lessonCountByChapterId.set(l.chapter_id, (lessonCountByChapterId.get(l.chapter_id) ?? 0) + 1)
      }
    }
  }

  return courses.map(c => {
    const courseChapters = (chaptersByCourseId.get(c.id) ?? []).filter(ch => lessonCountByChapterId.has(ch.id))
    return {
      id:             c.id,
      title:          c.title,
      slug:           c.slug,
      description:    c.description ?? undefined,
      level:          c.level ?? undefined,
      status:         c.status,
      isFeatured:     c.is_featured,
      showOnSites:    c.show_on_sites,
      canonicalOwner: c.canonical_owner,
      chapterCount:   courseChapters.length,
      lessonCount:    courseChapters.reduce(
        (sum, ch) => sum + (lessonCountByChapterId.get(ch.id) ?? 0), 0
      ),
    }
  // CS8: a course that has nothing for a visitor yet is not offered.
  }).filter(c => c.lessonCount > 0)
}

// The published course list, cached for an hour per site (key parts plus the
// JSON of the argument). A failure is thrown, so unstable_cache never stores
// it; an empty list is a genuine answer and is stored.
const PUBLISHED_COURSES_KEY = ['published-courses']

export const getPublishedCoursesCached = guardCachedRead(PUBLISHED_COURSES_KEY, (site?: string) =>
  unstable_cache(readPublishedCourses, PUBLISHED_COURSES_KEY, {
    revalidate: 3600,
    tags: ['courses'],
  })(site)
)

// For request-time pages: a failed read throws, so the page shows its error
// page with a 500 instead of an empty or wrong list. Served from the cached
// list above: a change made in the admin is shown within a minute (refreshCourseCaches), one made elsewhere within an hour.
export async function getPublishedCoursesOrThrow(site?: string): Promise<CourseSummary[]> {
  return getPublishedCoursesCached(site)
}

// Returns null only when the course does not exist (.single() reports zero
// rows as HTTP 406 with PostgREST code PGRST116) or, outside admin mode, is
// not published. Any database error, in any stage, is logged and thrown, so
// a page renders its error page with a 500 instead of a 404 or a course with
// its chapters or lessons silently missing.
export async function getCourseBySlug(slug: string, adminMode = false): Promise<Course | null> {
  try {
  const supabase = getSupabase(adminMode ? 'admin' : 'publicRead')
  // Stage 1: fetch course
  const { data: courseData, error: courseError, status: courseStatus } = await supabase
    .from('courses')
    .select('id, title, slug, description, level, status, is_featured, show_on_sites, canonical_owner, kind')
    .eq('slug', slug)
    .single()

  if (courseError && courseStatus === 406 && courseError.code === 'PGRST116') return null
  if (courseError) throw readProblem(`getCourseBySlug: courses query failed (status ${courseStatus})`, courseError)
  if (!courseData) throw new Error('getCourseBySlug: empty response')
  if (!adminMode && courseData.status !== 'published') return null

  const course = courseData as unknown as RawCourseStageRow

  // Stage 2: fetch chapters
  const { data: chaptersData, error: chaptersError } = await supabase
    .from('course_chapters')
    .select('id, chapter_title, chapter_order')
    .eq('course_id', course.id)
    .order('chapter_order', { ascending: true })
    .order('id', { ascending: true })
  if (chaptersError) throw readProblem('getCourseBySlug: course_chapters query failed', chaptersError)

  const chapters = (chaptersData as unknown as RawChapterStageRow[] | null) ?? []

  // Stage 3: fetch all lessons for this course
  const { data: lessonsData, error: lessonsError } = await supabase
    .from('course_lessons')
    .select('id, title, slug, lesson_order, chapter_id, estimated_time, video_url, audio_url, external_quiz_url')
    .eq('course_id', course.id)
    .order('lesson_order', { ascending: true })
    .order('id', { ascending: true })
  if (lessonsError) throw readProblem('getCourseBySlug: course_lessons query failed', lessonsError)

  const lessons = (lessonsData as unknown as RawLessonStageRow[] | null) ?? []

  // Stage 4: fetch all lesson-article links for this course's lessons
  const lessonIds = lessons.map(l => l.id)
  let lessonArticles: RawLessonArticleStageRow[] = []

  if (lessonIds.length > 0) {
    // Stage 4a — flat: fetch lesson-article links (no embed)
    const { data: laLinkData, error: laLinkError } = await supabase
      .from('course_lesson_articles')
      .select('lesson_id, article_order, article_id')
      .in('lesson_id', lessonIds)
      .order('article_order', { ascending: true })
      .order('article_id', { ascending: true })
    if (laLinkError) throw readProblem('getCourseBySlug: course_lesson_articles query failed', laLinkError)

    const links = (laLinkData as unknown as RawLessonArticleLinkRow[] | null) ?? []

    // Stage 4b — flat: fetch article rows by id array
    const linkedArticleIds = Array.from(new Set(links.map(l => l.article_id)))
    let articlesById = new Map<string, RawArticleRow>()

    if (linkedArticleIds.length > 0) {
      // CS4: a draft or an archived note stands in no published course. CS8: nor does one without a text.
      const named = supabase
        .from('articles')
        .select('id, title, slug, excerpt, read_time, content_id, wp_id')
        .in('id', linkedArticleIds)
      const { data: articlesData, error: articlesError } = await (adminMode ? named : named.in('status', SHOWN_IN_COURSE).neq('content', ''))
      if (articlesError) throw readProblem('getCourseBySlug: articles query failed', articlesError)

      articlesById = new Map(
        ((articlesData as unknown as RawArticleRow[] | null) ?? []).map(a => [a.id, a])
      )
    }

    // JS join — reassemble into the same shape the assembly code below already expects
    lessonArticles = links.map(l => ({
      lesson_id:     l.lesson_id,
      article_order: l.article_order,
      articles:      articlesById.get(l.article_id) ?? null,
    }))
  }

  // Assemble the structure
  const courseChapters: CourseChapter[] = chapters.map(ch => {
    const chapterLessons: CourseLesson[] = lessons
      .filter(l => l.chapter_id === ch.id)
      .sort((a, b) => a.lesson_order - b.lesson_order)
      .map(l => {
        const articles: CourseArticle[] = lessonArticles
          .filter(la => la.lesson_id === l.id)
          .sort((a, b) => a.article_order - b.article_order)
          .map(la => la.articles)
          .filter((a): a is RawArticleRow => a !== null)
          .map(a => ({
            id:        a.id,
            title:     a.title,
            slug:      a.slug,
            excerpt:   a.excerpt ?? undefined,
            readTime:  a.read_time ?? undefined,
            contentId: a.content_id ?? undefined,
            wpId:      a.wp_id ?? undefined,
          }))

        return {
          id:              l.id,
          title:           l.title,
          slug:            l.slug,
          lessonOrder:     l.lesson_order,
          estimatedTime:   l.estimated_time ?? undefined,
          videoUrl:        l.video_url ?? undefined,
          audioUrl:        l.audio_url ?? undefined,
          externalQuizUrl: l.external_quiz_url ?? undefined,
          articles,
        }
      })
      // CS6: a lesson that holds nothing yet, and a chapter without a lesson, is work in progress: visitors do not meet it.
      .filter(l => adminMode || l.articles.length > 0 || l.videoUrl || l.audioUrl || l.externalQuizUrl)

    return {
      id:           ch.id,
      title:        ch.chapter_title,
      chapterOrder: ch.chapter_order,
      lessons:      chapterLessons,
    }
  }).filter(ch => adminMode || ch.lessons.length > 0)

  return {
    id:              course.id,
    title:           course.title,
    slug:            course.slug,
    description:     course.description ?? undefined,
    metaDescription: course.description ?? undefined,
    level:           course.level ?? undefined,
    status:          course.status,
    isFeatured:      course.is_featured,
    showOnSites:     course.show_on_sites,
    canonicalOwner:  course.canonical_owner,
    kind:            course.kind ?? undefined,
    chapters:        courseChapters,
  }
  } catch (err) {
    console.error('getCourseBySlug error:', errorCode(err))
    throw err
  }
}

export async function getLessonData(courseSlug: string, lessonSlug: string): Promise<{
  course: Course
  lesson: CourseLesson
  prevLesson: { slug: string; title: string; courseSlug: string } | null
  nextLesson: { slug: string; title: string; courseSlug: string } | null
} | null> {
  try {
  const supabase = getSupabase()
  const course = await getCourseBySlug(courseSlug)
  if (!course) return null

  const allLessons = course.chapters.flatMap(ch => ch.lessons)
  const lessonIndex = allLessons.findIndex(l => l.slug === lessonSlug)
  if (lessonIndex === -1) return null

  const lesson = allLessons[lessonIndex]

  // Fetch full article content for lesson reading using article IDs
  const articleIds = lesson.articles.map(a => a.id).filter(Boolean)
  let articlesWithContent: CourseArticle[] = lesson.articles

  if (articleIds.length > 0) {
    const { data: articleData, error: articlesError } = await supabase
      .from('articles')
      .select('id, title, slug, excerpt, content, category, read_time, content_id, wp_id')
      .in('id', articleIds)
    if (articlesError) throw readProblem('getLessonData: articles query failed', articlesError)

    const fullArticles = (articleData as unknown as RawArticleFullRow[] | null) ?? []

    articlesWithContent = lesson.articles.map(a => {
      const full = fullArticles.find(d => d.id === a.id)
      if (!full) return a
      return {
        id:        full.id,
        title:     full.title,
        slug:      full.slug,
        excerpt:   full.excerpt ?? undefined,
        content:   full.content ?? undefined,
        category:  full.category ?? undefined,
        readTime:  full.read_time ?? undefined,
        contentId: full.content_id ?? undefined,
        wpId:      full.wp_id ?? undefined,
      }
    })
  }

  const lessonWithContent: CourseLesson = { ...lesson, articles: articlesWithContent }

  const prevLesson = lessonIndex > 0
    ? { slug: allLessons[lessonIndex - 1].slug, title: allLessons[lessonIndex - 1].title, courseSlug }
    : null
  const nextLesson = lessonIndex < allLessons.length - 1
    ? { slug: allLessons[lessonIndex + 1].slug, title: allLessons[lessonIndex + 1].title, courseSlug }
    : null

  return { course, lesson: lessonWithContent, prevLesson, nextLesson }
  } catch (err) {
    // Rethrown, not returned as null: null means "no such lesson" (404).
    console.error('getLessonData error:', errorCode(err))
    throw err
  }
}

// Cached versions of getCourseBySlug (public mode only) and getLessonData,
// for the public course and lesson pages (same two-layer approach as
// getArticleBySlug in lib/db.ts: unstable_cache for an hour across requests,
// react's cache() on the outside so metadata and the page share one read per
// render). Public-only on purpose: admin tools call the uncached functions
// and always see fresh data; visitors see an edit made there within a minute.
// Each entry carries a per-course tag. A failure is thrown and never stored;
// a genuine not-found (null) is. The second key part is the data version: it changes when stored
// addresses change (W3-5b, migration 0046), so no entry read before the change is served after it;
// the first part stays the name in the logs.
const PUBLIC_COURSE_KEY = ['public-course-by-slug', 'v2']
const PUBLIC_LESSON_KEY = ['public-lesson-data', 'v2']

const guardedPublicCourse = guardCachedRead(PUBLIC_COURSE_KEY, (slug: string) =>
  unstable_cache((s: string) => getCourseBySlug(s, false), PUBLIC_COURSE_KEY, {
    revalidate: 3600,
    tags: ['courses', `course:${slug}`],
  })(slug)
)

const guardedPublicLesson = guardCachedRead(PUBLIC_LESSON_KEY, (courseSlug: string, lessonSlug: string) =>
  unstable_cache(getLessonData, PUBLIC_LESSON_KEY, {
    revalidate: 3600,
    tags: ['courses', `course:${courseSlug}`],
  })(courseSlug, lessonSlug)
)

export const getPublicCourseBySlug = cache(async (slug: string): Promise<Course | null> =>
  guardedPublicCourse(slug)
)

export const getPublicLessonData = cache(async (courseSlug: string, lessonSlug: string) =>
  guardedPublicLesson(courseSlug, lessonSlug)
)

// ── Helpers ───────────────────────────────────────────────────────────────────
// (Pure presentation helpers, unrelated to the Sanity→Supabase data-layer swap —
// restored here since existing pages still import them from this module.)

export function levelBadge(level?: string) {
  const map: Record<string, { bg: string; text: string; border: string }> = {
    beginner:     { bg: 'bg-teal-50',    text: 'text-teal-700',   border: 'border-teal-200'  },
    intermediate: { bg: 'bg-gold-50',    text: 'text-gold-700',   border: 'border-gold-200'  },
    advanced:     { bg: 'bg-crimson-50', text: 'text-crimson-700',border: 'border-crimson-200'},
  }
  return map[level?.toLowerCase() ?? ''] ?? { bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-200' }
}

export function capitalize(str?: string) {
  if (!str) return ''
  return str.charAt(0).toUpperCase() + str.slice(1)
}
