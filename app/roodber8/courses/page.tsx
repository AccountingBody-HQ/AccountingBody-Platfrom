import Link from 'next/link'
import { unstable_noStore as noStore } from 'next/cache'
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, adminReads, readAdminList, type AdminList } from '@/lib/admin-list'
import ListNote from '@/components/roodber8/ListNote'
import { requireAdmin } from '@/lib/admin-auth'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import { BookOpen, Plus, ExternalLink } from 'lucide-react'

export const dynamic = 'force-dynamic'

const C = {
  card:    { background: '#0d1424', border: '1px solid #1a2238', borderRadius: 16 },
  idle:    { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#94a3b8' },
  success: { background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', color: '#10b981' },
}

const DIFF_STYLE: Record<string, { bg: string; color: string; border: string }> = {
  beginner:     { bg: 'rgba(16,185,129,0.08)',  color: '#10b981', border: 'rgba(16,185,129,0.2)'  },
  intermediate: { bg: 'rgba(245,158,11,0.08)',  color: '#f59e0b', border: 'rgba(245,158,11,0.2)'  },
  advanced:     { bg: 'rgba(239,68,68,0.08)',   color: '#f87171', border: 'rgba(239,68,68,0.2)'   },
}

interface CourseRow {
  id:            string
  title:         string
  slug:          string
  level:         string | null
  status:        string
  kind:          string | null
  show_on_sites: string[] | null
  created_at:    string | null
  chapterCount:  number
  lessonCount:   number
  articleCount:  number
}

interface RawCourseRow {
  id:            string
  title:         string
  slug:          string
  level:         string | null
  status:        string
  kind:          string | null
  show_on_sites: string[] | null
  created_at:    string | null
}

async function getCourses(): Promise<AdminList<CourseRow> & { cut: (string | null)[] }> {
  noStore()
  const supabase = getServerSupabase('admin')
  // Flat reads (no embed, Rule 52), each in pages: the counts beside a course are those of the whole library.
  const LIMIT = 20000
  const [list, chapters, lessons, links] = await Promise.all([
    readAdminList<RawCourseRow>(() => supabase.from('courses').select('id, title, slug, level, status, kind, show_on_sites, created_at', { count: 'exact' }).order('created_at', { ascending: false }).order('id')),
    readAdminList<{ id: string; course_id: string }>(() => supabase.from('course_chapters').select('id, course_id', { count: 'exact' }).order('id'), LIMIT),
    readAdminList<{ id: string; course_id: string }>(() => supabase.from('course_lessons').select('id, course_id', { count: 'exact' }).order('id'), LIMIT),
    readAdminList<{ lesson_id: string }>(() => supabase.from('course_lesson_articles').select('lesson_id', { count: 'exact' }).order('id'), LIMIT),
  ])
  if ([list, chapters, lessons, links].some((l) => l.failed)) return { rows: [], total: 0, failed: true, cut: [] }

  const count = (ids: (string | undefined)[]) => {
    const by = new Map<string, number>()
    for (const id of ids) if (id) by.set(id, (by.get(id) ?? 0) + 1)
    return by
  }
  const courseOfLesson = new Map(lessons.rows.map((l) => [l.id, l.course_id]))
  const chapterCountByCourseId = count(chapters.rows.map((c) => c.course_id))
  const lessonCountByCourseId = count(lessons.rows.map((l) => l.course_id))
  const articleCountByCourseId = count(links.rows.map((l) => courseOfLesson.get(l.lesson_id)))

  const rows = list.rows.map(c => ({
    ...c,
    chapterCount: chapterCountByCourseId.get(c.id) ?? 0,
    lessonCount:  lessonCountByCourseId.get(c.id) ?? 0,
    articleCount: articleCountByCourseId.get(c.id) ?? 0,
  }))
  return { ...list, rows, cut: [adminListNote(chapters, 'chapters', ''), adminListNote(lessons, 'lessons', ''), adminListNote(links, 'notes of lessons', '')] }
}

export default async function CourseLibraryPage() {
  await requireAdmin()
  const supabase = getServerSupabase('admin')

  const reads = adminReads()
  const [
    list,
    { count: totalCourses },
    { count: publishedCount },
    { count: draftCount },
    { count: totalChapters },
    { count: totalLessons },
  ] = await reads.all([
    getCourses(),
    supabase.from('courses').select('*', { count: 'exact', head: true }),
    supabase.from('courses').select('*', { count: 'exact', head: true }).eq('status', 'published'),
    supabase.from('courses').select('*', { count: 'exact', head: true }).eq('status', 'draft'),
    supabase.from('course_chapters').select('*', { count: 'exact', head: true }),
    supabase.from('course_lessons').select('*', { count: 'exact', head: true }),
  ])

  const courses = list.rows
  const STATS = [
    { label: 'Total Courses',  value: totalCourses ?? 0,   color: '#C9982A', bg: 'rgba(212,160,23,0.08)', border: 'rgba(212,160,23,0.2)' },
    { label: 'Published',      value: publishedCount ?? 0, color: '#10b981', bg: 'rgba(16,185,129,0.08)', border: 'rgba(16,185,129,0.2)' },
    { label: 'Draft',          value: draftCount ?? 0,     color: '#f59e0b', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)' },
    { label: 'Total Chapters', value: totalChapters ?? 0,  color: '#60a5fa', bg: 'rgba(59,130,246,0.08)', border: 'rgba(59,130,246,0.2)' },
    { label: 'Total Lessons',  value: totalLessons ?? 0,   color: '#a78bfa', bg: 'rgba(139,92,246,0.08)', border: 'rgba(139,92,246,0.2)' },
  ]

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      {/* Header */}
      <div className="flex items-center justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(212,160,23,0.12)' }}>
            <BookOpen size={20} style={{ color: '#C9982A' }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Courses</h1>
            <p className="text-sm" style={{ color: '#8a98b3' }}>All structured courses — manage, edit, publish</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* The hub (D1048) took the planner out of the menu: its plain way in from here. */}
          <Link href="/roodber8/course-planner"
            className="flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl border"
            style={{ borderColor: '#C9982A', color: '#C9982A' }}>
            Course Planner
          </Link>
          <Link href="/roodber8/course-factory"
            className="flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
            style={{ background: '#C9982A', color: '#0C1A3D' }}>
            <Plus size={15} /> New Course
          </Link>
        </div>
      </div>

      <ListNote notes={[adminListNote(list, 'courses', ''), ...list.cut, reads.note()]} />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
        {STATS.map(s => (
          <div key={s.label} className="rounded-2xl border p-5"
            style={{ background: s.bg, borderColor: s.border }}>
            <p className="text-3xl font-black mb-1" style={{ color: s.color }}>{s.value}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: s.color }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Course list */}
      <div className="rounded-2xl border overflow-hidden" style={C.card}>
        <div className="px-6 py-4 border-b flex items-center justify-between flex-wrap lg:flex-nowrap gap-3" style={{ borderColor: '#1a2238' }}>
          <h2 className="text-white font-bold text-sm">All Courses</h2>
          <span className="text-xs font-semibold" style={{ color: '#8a98b3' }}>
            {courses.length} courses
          </span>
        </div>

        {courses.length === 0 ? (
          <div className="px-6 py-20 text-center">
            <BookOpen size={32} style={{ color: '#1a2238' }} className="mx-auto mb-4" />
            <p className="text-white font-semibold mb-2">No courses yet</p>
            <p className="text-sm mb-6" style={{ color: '#7c8aa5' }}>Plan your first course in the Course Planner, or build one from existing articles with New Course.</p>
            <Link href="/roodber8/course-factory"
              className="inline-flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
              style={{ background: '#C9982A', color: '#0C1A3D' }}>
              <Plus size={14} /> Create your first course
            </Link>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {courses.map(course => {
              const diff = course.level ? DIFF_STYLE[course.level] ?? DIFF_STYLE.intermediate : null
              const sites = course.show_on_sites ?? []
              const statusStyle = course.status === 'published'
                ? C.success
                : course.status === 'draft'
                  ? { background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', color: '#f59e0b' }
                  : C.idle
              return (
                <div key={course.id} className="px-6 py-4 flex items-center gap-4 hover:bg-white/[0.02] transition-colors flex-wrap sm:flex-nowrap">
                  <div className="flex-1 min-w-[11rem] sm:min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{course.title || 'Untitled'}</p>
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {diff && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded capitalize"
                          style={{ background: diff.bg, color: diff.color, border: `1px solid ${diff.border}` }}>
                          {course.level}
                        </span>
                      )}
                      <span className="text-xs" style={{ color: '#8a98b3' }}>{course.chapterCount} chapters</span>
                      <span className="text-xs" style={{ color: '#8a98b3' }}>{course.lessonCount} lessons</span>
                      <span className="text-xs" style={{ color: '#8a98b3' }}>{course.articleCount} articles</span>
                      <span className="text-xs" style={{ color: '#7c8aa5' }}>
                        {course.created_at
                          ? new Date(course.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                          : '—'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap sm:shrink-0">
                    {course.kind === 'planned' && (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-lg" style={C.idle}>Planned</span>
                    )}
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg capitalize" style={statusStyle}>
                      {course.status}
                    </span>
                    {sites.includes('ab') && (
                      <span className="text-xs font-bold px-2 py-0.5 rounded" style={{ background: 'rgba(37,99,235,0.1)', color: '#60a5fa' }}>AB</span>
                    )}
                    {sites.includes('et') && (
                      <span className="text-xs font-bold px-2 py-0.5 rounded" style={{ background: 'rgba(212,160,23,0.1)', color: '#C9982A' }}>ET</span>
                    )}
                    {/* A planned course belongs to the course system: it opens in the Course Planner, never in the course editor. */}
                    <Link href={course.kind === 'planned' ? `/roodber8/course-planner?course=${course.id}` : `/roodber8/courses/${course.id}`}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1"
                      style={{ background: 'rgba(212,160,23,0.1)', color: '#C9982A', border: '1px solid rgba(212,160,23,0.2)' }}>
                      {course.kind === 'planned' ? 'Open in planner' : 'Manage'}
                    </Link>
                    {course.status === 'published' && course.slug && (
                      <a href={`/free-courses/${course.slug}`} target="_blank" rel="noopener noreferrer"
                        className="text-xs font-medium flex items-center gap-1" style={{ color: '#60a5fa' }}>
                        View <ExternalLink size={10} />
                      </a>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
