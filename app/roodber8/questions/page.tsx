import Link from 'next/link'
import { unstable_noStore as noStore } from 'next/cache'
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, adminPartNote, adminReads, readAdminList } from '@/lib/admin-list'
import ListNote from '@/components/roodber8/ListNote'
import { requireAdmin } from '@/lib/admin-auth'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import LibrarySelects from '@/components/roodber8/LibrarySelects'
import { chosenIn, isChosen, libraryChoices, libraryHref, type LibraryChoices } from '@/lib/library-choices'
import { londonDate } from '@/lib/admin-records'
import { readSubjectsWithSource } from '@/lib/subjects'
import { examBodyChoices } from '@/lib/subject-choices'
import {
  BookOpen, ExternalLink, CheckCircle2, FileText,
  Layers, PenLine, FileJson, Search
} from 'lucide-react'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'

const DIFF_STYLE: Record<string, { bg: string; color: string; border: string }> = {
  beginner:     { bg: 'rgba(16,185,129,0.08)',  color: '#10b981', border: 'rgba(16,185,129,0.2)'  },
  intermediate: { bg: 'rgba(245,158,11,0.08)',  color: '#f59e0b', border: 'rgba(245,158,11,0.2)'  },
  advanced:     { bg: 'rgba(239,68,68,0.08)',   color: '#f87171', border: 'rgba(239,68,68,0.2)'   },
}

const TYPE_LABEL: Record<string, string> = {
  'multiple-choice': 'MCQ',
  scenario:           'Scenario',
  writing:            'Writing',
  mixed:              'Mixed',
}

interface QuestionSetRow {
  id:             string
  title:          string
  slug?:          string
  status?:        string | null
  content_id?:    string | null
  difficulty?:    string
  topic?:         string
  exam_body?:     string[]
  question_type?: string
  created_at?:    string
  question_count?: number
}

const ALPHABET = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))
const PAGE_SIZE = 50

async function getQuestionSets(chosen: LibraryChoices, page: number): Promise<{ sets: QuestionSetRow[]; filteredCount: number; failed: boolean; cut: string | null }> {
  noStore()
  const supabase = getServerSupabase('admin')

  const from = (page - 1) * PAGE_SIZE
  const to   = from + PAGE_SIZE - 1

  let query = supabase
    .from('question_sets')
    .select('id, title, slug, content_id, difficulty, topic, exam_body, question_type, status, created_at')
    .is('course_id', null) // a planned course's sets are listed in the Course Planner (migration 0065)
    .order('created_at', { ascending: false }).order('id')
    .range(from, to)

  let countQuery = supabase
    .from('question_sets')
    .select('*', { count: 'exact', head: true })
    .is('course_id', null)

  query = chosenIn(query, chosen)
  countQuery = chosenIn(countQuery, chosen)

  const [{ data: setsData, error }, { count: filteredCount, error: countError }] = await Promise.all([
    query,
    countQuery,
  ])
  const sets = (setsData ?? []) as QuestionSetRow[]
  const failed = Boolean(error || countError)

  if (sets.length === 0) return { sets: [], filteredCount: filteredCount ?? 0, failed, cut: null }
  const setIds = sets.map(s => s.id)
  // Fifty sets can hold more questions than one request gives: read in pages, so the number beside a set is whole.
  const questions = await readAdminList<{ set_id: string }>(() =>
    supabase.from('questions').select('set_id', { count: 'exact' }).in('set_id', setIds).order('id'), 20000)

  const countsBySetId = new Map<string, number>()
  for (const q of questions.rows) countsBySetId.set(q.set_id, (countsBySetId.get(q.set_id) ?? 0) + 1)

  return {
    sets: sets.map(s => ({ ...s, question_count: countsBySetId.get(s.id) ?? 0 })),
    filteredCount: filteredCount ?? 0,
    failed: failed || questions.failed,
    cut: questions.failed ? null : adminPartNote(questions, 'questions of these sets'),
  }
}

export default async function QuestionsLibraryPage({
  searchParams,
}: {
  searchParams?: Promise<{ search?: string; letter?: string; page?: string; status?: string; site?: string; body?: string }>
}) {
  await requireAdmin()
  noStore()
  const urlQuery = firstWords(await searchParams)
  const chosen = libraryChoices(urlQuery ?? {}), { search: safeSearch, letter: safeLetter } = chosen

  const pageParam = parseInt(urlQuery?.page ?? '1', 10)
  const page = isNaN(pageParam) || pageParam < 1 ? 1 : pageParam

  const supabaseForCount = getServerSupabase('admin')
  const reads = adminReads()
  const [
    { sets: posts, filteredCount, failed, cut },
    { count: totalSets },
    { count: mcqCount },
    { count: scenarioCount },
    { count: writingCount },
    { count: totalQsCount },
  ] = await reads.all([
    getQuestionSets(chosen, page),
    supabaseForCount.from('question_sets').select('*', { count: 'exact', head: true }).is('course_id', null),
    supabaseForCount.from('question_sets').select('*', { count: 'exact', head: true }).is('course_id', null)
      .eq('question_type', 'multiple-choice'),
    supabaseForCount.from('question_sets').select('*', { count: 'exact', head: true }).is('course_id', null)
      .eq('question_type', 'scenario'),
    supabaseForCount.from('question_sets').select('*', { count: 'exact', head: true }).is('course_id', null)
      .eq('question_type', 'writing'),
    supabaseForCount.from('questions').select('*', { count: 'exact', head: true }).is('lesson_key', null),
  ])

  const totalPages = Math.ceil(filteredCount / PAGE_SIZE)
  const isFiltered = isChosen(chosen)
  const { subjects } = await readSubjectsWithSource(), bodies = examBodyChoices(subjects).map(c => ({ slug: c.slug, name: subjects.find(s => s.slug === c.slug)?.name ?? c.label.toUpperCase() }))
  const BASE = '/roodber8/questions'

  const total   = totalSets ?? 0
  const totalQs = totalQsCount ?? 0

  const prevPage = page > 1 ? page - 1 : null
  const nextPage = page < totalPages ? page + 1 : null

  function pageHref(p: number) {
    return libraryHref(BASE, chosen, { page: String(p) })
  }

  function pageNumbers(): (number | '…')[] {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1)
    }
    const pages = new Set<number>([1, totalPages, page])
    for (let d = 1; d <= 2; d++) {
      if (page - d >= 1) pages.add(page - d)
      if (page + d <= totalPages) pages.add(page + d)
    }
    const sorted = Array.from(pages).sort((a, b) => a - b)
    const withGaps: (number | '…')[] = []
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i] - sorted[i - 1] > 1) withGaps.push('…')
      withGaps.push(sorted[i])
    }
    return withGaps
  }

  return (
    <div className="p-4 sm:p-8">
      <AutoRefresh />

      <div className="flex items-center justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(212,160,23,0.12)' }}>
            <BookOpen size={20} style={{ color: '#C9982A' }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Practice Questions</h1>
            <p className="text-sm" style={{ color: '#8a98b3' }}>Generate and publish exam-standard question sets</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/roodber8/questions/import"
            className="flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
            style={{ background: 'rgba(212,160,23,0.12)', color: '#C9982A', border: '1px solid #C9982A' }}>
            <FileJson size={15} /> Import JSON
          </Link>
          <Link href="/roodber8/content-studio?tool=make"
            className="flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
            style={{ background: '#C9982A', color: '#0C1A3D' }}>
            <Layers size={15} /> Content Studio
          </Link>
        </div>
      </div>

      <ListNote notes={[failed ? adminListNote({ rows: [], total: 0, failed: true }, 'question sets') : null, failed ? null : cut, reads.note()]} />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
        {[
          { label: 'Question Sets',   value: total,         color: '#C9982A', bg: 'rgba(212,160,23,0.08)',  border: 'rgba(212,160,23,0.2)',  icon: BookOpen   },
          { label: 'Total Questions', value: totalQs,       color: '#60a5fa', bg: 'rgba(59,130,246,0.08)',  border: 'rgba(59,130,246,0.2)',  icon: CheckCircle2 },
          { label: 'MCQ Sets',        value: mcqCount ?? 0,      color: '#10b981', bg: 'rgba(16,185,129,0.08)',  border: 'rgba(16,185,129,0.2)',  icon: FileText   },
          { label: 'Scenario Sets',   value: scenarioCount ?? 0, color: '#a78bfa', bg: 'rgba(139,92,246,0.08)',  border: 'rgba(139,92,246,0.2)',  icon: Layers     },
          { label: 'Writing Sets',    value: writingCount ?? 0,  color: '#ec4899', bg: 'rgba(236,72,153,0.08)',  border: 'rgba(236,72,153,0.2)',  icon: PenLine    },
        ].map(s => (
          <div key={s.label} className="rounded-2xl border p-5"
            style={{ background: s.bg, borderColor: s.border }}>
            <p className="text-3xl font-black mb-1" style={{ color: s.color }}>{s.value}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: s.color }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* A–Z Filter */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        <Link href={libraryHref(BASE, chosen, { letter: '' })}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg"
          style={!safeLetter
            ? { background: '#C9982A', color: '#0C1A3D' }
            : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
          All
        </Link>
        {ALPHABET.map(l => (
          <Link key={l} href={libraryHref(BASE, chosen, { letter: l })}
            className="text-xs font-bold px-2.5 py-1.5 rounded-lg"
            style={safeLetter === l
              ? { background: '#C9982A', color: '#0C1A3D' }
              : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
            {l}
          </Link>
        ))}
      </div>

      {/* Search */}
      <div className="rounded-2xl border p-4 mb-6 flex items-center gap-3 flex-wrap"
        style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <form method="GET" className="flex items-center gap-3 flex-wrap flex-1">
          <div className="flex items-center gap-2 flex-1 min-w-48 rounded-xl px-3 py-2"
            style={{ background: '#111827', border: '1px solid #1f2937' }}>
            <Search size={13} style={{ color: '#8a98b3' }} />
            <input name="search" defaultValue={safeSearch} aria-label="Search by title, number or address" placeholder="Title, number or address…"
              className="bg-transparent text-white text-sm flex-1 focus:outline-none placeholder-slate-600"
              style={{ minWidth: 0 }} />
          </div>
          <LibrarySelects chosen={chosen} bodies={bodies} />
          <button type="submit"
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            Search
          </button>
          {isFiltered && (
            <Link href="/roodber8/questions" className="text-xs font-semibold" style={{ color: '#8a98b3' }}>Clear</Link>
          )}
        </form>
      </div>

      {/* Question sets list */}
      <div className="rounded-2xl border overflow-hidden" style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <div className="px-6 py-4 border-b flex items-center justify-between flex-wrap lg:flex-nowrap gap-3" style={{ borderColor: '#1a2238' }}>
          <h2 className="text-white font-bold text-sm">
            {safeLetter ? `Sets starting with '${safeLetter}'` : safeSearch ? `Search results for '${safeSearch}'` : isFiltered ? 'Chosen sets' : 'Newest first'}
          </h2>
          <span className="text-xs font-semibold" style={{ color: '#8a98b3' }}>
            {isFiltered ? `Showing ${posts.length} of ${filteredCount}` : `${filteredCount} sets`}
          </span>
        </div>

        {posts.length === 0 ? (
          <div className="px-6 py-20 text-center">
            <BookOpen size={32} style={{ color: '#1a2238' }} className="mx-auto mb-4" />
            <p className="text-white font-semibold mb-2">{isFiltered ? 'Nothing found' : 'No question sets yet'}</p>
            <p className="text-sm mb-6" style={{ color: '#7c8aa5' }}>{isFiltered ? 'No question sets match these choices.' : 'Make your first set in the Content Studio.'}</p>
            <Link href="/roodber8/content-studio?tool=make"
              className="inline-flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
              style={{ background: '#C9982A', color: '#0C1A3D' }}>
              <Layers size={14} /> Open the Content Studio
            </Link>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {posts.map((post) => {
              const diff  = DIFF_STYLE[post.difficulty ?? ''] ?? DIFF_STYLE.intermediate
              const qtype = TYPE_LABEL[post.question_type ?? ''] ?? post.question_type ?? '—'
              const slug  = post.slug ?? ''
              const examBody = post.exam_body?.[0] ?? ''
              return (
                <div key={post.id} className="px-6 py-4 flex items-center gap-4 hover:bg-white/[0.02] transition-colors flex-wrap sm:flex-nowrap">
                  <div className="flex-1 min-w-[11rem] sm:min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{post.title ?? 'Untitled'}</p>
                    {post.content_id && (
                      <span style={{
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid #1f2937',
                        color: '#8a98b3',
                        fontFamily: 'monospace',
                        fontSize: '10px',
                        padding: '2px 6px',
                        borderRadius: 6,
                        display: 'inline-block',
                        marginTop: 2,
                      }}>
                        {post.content_id}
                      </span>
                    )}
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {post.topic && <span className="text-xs" style={{ color: '#8a98b3' }}>{post.topic}</span>}
                      {examBody && (
                        <span className="text-xs font-bold uppercase px-2 py-0.5 rounded"
                          style={{ background: 'rgba(212,160,23,0.1)', color: '#C9982A' }}>
                          {examBody}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap sm:shrink-0">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg"
                      style={{ background: 'rgba(139,92,246,0.1)', color: '#a78bfa', border: '1px solid rgba(139,92,246,0.2)' }}>
                      {qtype}
                    </span>
                    {post.difficulty && (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-lg capitalize"
                        style={{ background: diff.bg, color: diff.color, border: `1px solid ${diff.border}` }}>
                        {post.difficulty}
                      </span>
                    )}
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 size={13} style={{ color: '#10b981' }} />
                      <span className="text-sm font-semibold text-white">{post.question_count ?? 0}</span>
                    </div>
                    <Link href={`/roodber8/questions/${post.id}`}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1"
                      style={{ background: 'rgba(212,160,23,0.1)', color: '#C9982A', border: '1px solid rgba(212,160,23,0.2)' }}>
                      Manage
                    </Link>
                    {post.status !== 'published' && <span className="text-xs font-semibold px-2.5 py-1 rounded-lg" style={{ background: 'rgba(245,158,11,0.1)', color: '#fbbf24' }}>{post.status ?? 'draft'}</span>}
                    {slug && post.status === 'published' && (
                      <a href={`/practice-questions/${slug}`} target="_blank" rel="noopener noreferrer"
                        className="text-xs font-medium flex items-center gap-1" style={{ color: '#60a5fa' }}>
                        View <ExternalLink size={10} />
                      </a>
                    )}
                    <span className="text-xs" style={{ color: '#7c8aa5' }}>
                      {londonDate(post.created_at)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t flex-wrap lg:flex-nowrap gap-3" style={{ borderColor: '#1a2238' }}>
            <span className="text-xs" style={{ color: '#8a98b3' }}>
              Page {page} of {totalPages} · {filteredCount} sets
            </span>
            <div className="flex items-center gap-2">
              {prevPage ? (
                <Link href={pageHref(prevPage)}
                  className="text-xs font-semibold px-4 py-2 rounded-xl"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#94a3b8' }}>
                  Prev
                </Link>
              ) : (
                <span className="text-xs font-semibold px-4 py-2 rounded-xl opacity-40 cursor-default"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#94a3b8' }}>
                  Prev
                </span>
              )}

              <div className="flex items-center gap-1.5">
                {pageNumbers().map((p, i) =>
                  p === '…' ? (
                    <span key={`gap-${i}`} className="text-xs" style={{ color: '#7c8aa5' }}>…</span>
                  ) : (
                    <Link key={p} href={pageHref(p)}
                      className="text-xs font-semibold w-8 h-8 rounded-lg flex items-center justify-center"
                      style={p === page
                        ? { background: '#C9982A', color: '#0C1A3D' }
                        : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
                      {p}
                    </Link>
                  )
                )}
              </div>

              {nextPage ? (
                <Link href={pageHref(nextPage)}
                  className="text-xs font-bold px-4 py-2 rounded-xl"
                  style={{ background: '#0C1A3D', color: '#fff', border: '1px solid #C9982A' }}>
                  Next
                </Link>
              ) : (
                <span className="text-xs font-bold px-4 py-2 rounded-xl opacity-40 cursor-default"
                  style={{ background: '#0C1A3D', color: '#fff', border: '1px solid #C9982A' }}>
                  Next
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
