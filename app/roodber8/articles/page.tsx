import Link from 'next/link'
import { unstable_noStore as noStore } from 'next/cache'
import AutoRefresh from '@/components/roodber8/AutoRefresh'
import LibrarySelects from '@/components/roodber8/LibrarySelects'
import { chosenIn, isChosen, libraryChoices, libraryHref, type LibraryChoices } from '@/lib/library-choices'
import { londonDate } from '@/lib/admin-records'
import { readSubjectsWithSource } from '@/lib/subjects'
import { examBodyChoices } from '@/lib/subject-choices'
import { getServerSupabase } from '@/lib/supabase-server'
import { adminListNote, adminPartNote, adminReads, readAdminList } from '@/lib/admin-list'
import ListNote from '@/components/roodber8/ListNote'
import { requireAdmin } from '@/lib/admin-auth'
import { NOT_A_LESSON_ITEM } from '@/lib/course-kinds'
import { FileText, Layers, ExternalLink, FileJson, Search } from 'lucide-react'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'

interface ArticleRow {
  id:             string
  title:          string
  slug:           string
  content_id:     string | null
  category:       string | null
  category_title: string | null
  exam_body:      string[] | null
  status:         string | null
  show_on_sites:  string[] | null
  platform:       string | null
  published_at:   string | null
  created_at:     string | null
  author_name:    string | null
  read_time:      number | null
  difficulty:     string | null
}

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

const ALPHABET = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i))
const PAGE_SIZE = 50
const LIST_COLUMNS = 'id, title, slug, content_id, category, category_title, exam_body, status, show_on_sites, platform, published_at, created_at, author_name, read_time, difficulty'

async function getArticles(
  chosen: LibraryChoices,
  page: number,
  pqFilter: 'all' | 'with_pq' | 'without_pq',
  linkedSlugs: ReadonlySet<string>
) {
  noStore()

  const supabase = getServerSupabase('admin')

  const from = (page - 1) * PAGE_SIZE
  const to   = from + PAGE_SIZE - 1

  let listQuery = supabase
    .from('articles')
    .select(LIST_COLUMNS)
    // A lesson of a planned course is not a note: it is read and written in the Course Planner only.
    .or(NOT_A_LESSON_ITEM)
    .order('created_at', { ascending: false }).order('id') // many came in one import: without a second order a row stood on two pages, and another on none
    .range(from, to)

  let countQuery = supabase
    .from('articles')
    .select('*', { count: 'exact', head: true })
    .or(NOT_A_LESSON_ITEM)

  listQuery = chosenIn(listQuery, chosen)
  countQuery = chosenIn(countQuery, chosen)

  if (pqFilter !== 'all') {
    // The addresses with a practice set are too many to name in one request: the list of all addresses is read in
    // pages, the filter is applied here, and only the rows of this page are read in full.
    const all = await readAdminList<{ id: string; slug: string }>(() =>
      chosenIn(supabase.from('articles').select('id, slug', { count: 'exact' }).or(NOT_A_LESSON_ITEM).order('created_at', { ascending: false }).order('id'), chosen), 20000)
    const fits = all.rows.filter(a => linkedSlugs.has(a.slug) === (pqFilter === 'with_pq'))
    const ids = fits.slice(from, to + 1).map(a => a.id)
    if (ids.length === 0) return { articles: [] as ArticleRow[], filteredCount: fits.length, failed: all.failed, cut: adminPartNote(all, 'articles behind this filter') }
    const { data, error } = await supabase.from('articles').select(LIST_COLUMNS).in('id', ids).or(NOT_A_LESSON_ITEM)
    const byId = new Map(((data ?? []) as unknown as ArticleRow[]).map(a => [a.id, a]))
    return { articles: ids.flatMap(id => byId.get(id) ?? []), filteredCount: fits.length, failed: all.failed || Boolean(error), cut: adminPartNote(all, 'articles behind this filter') }
  }

  const [{ data: articles, error }, { count: filteredCount, error: countError }] = await Promise.all([
    listQuery,
    countQuery,
  ])

  return {
    articles: (articles ?? []) as unknown as ArticleRow[],
    filteredCount: filteredCount ?? 0,
    failed: Boolean(error || countError),
    cut: null,
  }
}

export default async function ArticlesLibraryPage({
  searchParams,
}: {
  searchParams?: Promise<{ search?: string; letter?: string; page?: string; pqFilter?: string; status?: string; site?: string; body?: string }>
}) {
  await requireAdmin()
  const urlQuery = firstWords(await searchParams)
  const chosen = libraryChoices(urlQuery ?? {}), { search: safeSearch, letter: safeLetter } = chosen
  const pqFilterParam = urlQuery?.pqFilter ?? 'all'
  const pqFilter: 'all' | 'with_pq' | 'without_pq' =
    pqFilterParam === 'with_pq' || pqFilterParam === 'without_pq' ? pqFilterParam : 'all'

  const pageParam = parseInt(urlQuery?.page ?? '1', 10)
  const page = isNaN(pageParam) || pageParam < 1 ? 1 : pageParam

  const supabase = getServerSupabase('admin')

  const linked = await readAdminList<{ article_slug: string }>(() =>
    supabase.from('question_sets').select('article_slug', { count: 'exact' }).not('article_slug', 'is', null).order('id'), 20000)
  const linkedArticleSlugs = new Set(linked.rows.map(r => r.article_slug))
  const reads = adminReads()

  const [
    { articles, filteredCount, failed, cut },
    { count: total },
    { count: publishedCount },
    { count: draftCount },
    { count: abContainsCount },
    { count: bothSitesCount },
  ] = await reads.all([
    getArticles(chosen, page, pqFilter, linkedArticleSlugs),
    supabase.from('articles').select('*', { count: 'exact', head: true }).or(NOT_A_LESSON_ITEM),
    supabase.from('articles').select('*', { count: 'exact', head: true })
      .eq('status', 'published'),
    supabase.from('articles').select('*', { count: 'exact', head: true })
      .eq('status', 'draft'),
    supabase.from('articles').select('*', { count: 'exact', head: true })
      .contains('show_on_sites', ['ab']).or(NOT_A_LESSON_ITEM),
    supabase.from('articles').select('*', { count: 'exact', head: true })
      .contains('show_on_sites', ['ab', 'et']).or(NOT_A_LESSON_ITEM),
  ])

  const abOnlyCount = (abContainsCount ?? 0) - (bothSitesCount ?? 0)

  const pqLinkedCount = linkedArticleSlugs.size
  const noLinkedCount = (total ?? 0) - pqLinkedCount

  const totalPages = Math.ceil(filteredCount / PAGE_SIZE)
  const isFiltered = isChosen(chosen) || pqFilter !== 'all'
  const { subjects } = await readSubjectsWithSource(), bodies = examBodyChoices(subjects).map(c => ({ slug: c.slug, name: subjects.find(s => s.slug === c.slug)?.name ?? c.label.toUpperCase() }))
  const BASE = '/roodber8/articles', keptPq: Record<string, string> = pqFilter === 'all' ? {} : { pqFilter }

  const STATS = [
    { label: 'Total Articles', value: total ?? 0,           color: '#C9982A', bg: 'rgba(212,160,23,0.08)', border: 'rgba(212,160,23,0.2)' },
    { label: 'Published',      value: publishedCount ?? 0,  color: '#10b981', bg: 'rgba(16,185,129,0.08)', border: 'rgba(16,185,129,0.2)' },
    { label: 'Draft',          value: draftCount ?? 0,      color: '#f59e0b', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)' },
    { label: 'AB Only',        value: abOnlyCount,          color: '#60a5fa', bg: 'rgba(59,130,246,0.08)', border: 'rgba(59,130,246,0.2)' },
    { label: 'Both Sites',     value: bothSitesCount ?? 0,  color: '#a78bfa', bg: 'rgba(139,92,246,0.08)', border: 'rgba(139,92,246,0.2)' },
    { label: 'PQ Linked',      value: pqLinkedCount,        color: '#10b981', bg: 'rgba(16,185,129,0.08)', border: 'rgba(16,185,129,0.2)' },
    { label: 'No PQ',          value: noLinkedCount,        color: '#f59e0b', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)' },
  ]

  const prevPage = page > 1 ? page - 1 : null
  const nextPage = page < totalPages ? page + 1 : null

  function pageHref(p: number) {
    return libraryHref(BASE, chosen, { ...keptPq, page: String(p) })
  }

  function pqFilterHref(value: 'all' | 'with_pq' | 'without_pq') {
    return libraryHref(BASE, chosen, { pqFilter: value === 'all' ? '' : value })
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

      {/* Header */}
      <div className="flex items-center justify-between mb-8 flex-wrap lg:flex-nowrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: 'rgba(212,160,23,0.12)' }}>
            <FileText size={20} style={{ color: '#C9982A' }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Articles</h1>
            <p className="text-sm" style={{ color: '#8a98b3' }}>Manage, edit, and import study content</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/roodber8/articles/import"
            className="flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
            style={{ background: 'rgba(212,160,23,0.12)', color: '#C9982A', border: '1px solid #C9982A' }}>
            <FileJson size={15} /> Import JSON
          </Link>
          <Link href="/roodber8/content-studio?tool=notes"
            className="flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
            style={{ background: '#C9982A', color: '#0C1A3D' }}>
            <Layers size={15} /> Content Studio
          </Link>
        </div>
      </div>

      <ListNote notes={[linked.failed || failed ? adminListNote({ rows: [], total: 0, failed: true }, 'articles') : null, failed ? null : cut, linked.failed ? null : adminPartNote(linked, 'practice sets of the articles'), reads.note()]} />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 mb-6">
        {STATS.map(s => (
          <div key={s.label} className="rounded-2xl border p-5"
            style={{ background: s.bg, borderColor: s.border }}>
            <p className="text-3xl font-black mb-1" style={{ color: s.color }}>{s.value}</p>
            <p className="text-xs font-bold uppercase tracking-wider" style={{ color: s.color }}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* A–Z Filter */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        <Link href={libraryHref(BASE, chosen, { ...keptPq, letter: '' })}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg"
          style={!safeLetter
            ? { background: '#C9982A', color: '#0C1A3D' }
            : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
          All
        </Link>
        {ALPHABET.map(l => (
          <Link key={l} href={libraryHref(BASE, chosen, { ...keptPq, letter: l })}
            className="text-xs font-bold px-2.5 py-1.5 rounded-lg"
            style={safeLetter === l
              ? { background: '#C9982A', color: '#0C1A3D' }
              : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
            {l}
          </Link>
        ))}
      </div>

      {/* PQ Filter */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        <Link href={pqFilterHref('all')}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg"
          style={pqFilter === 'all'
            ? { background: '#C9982A', color: '#0C1A3D' }
            : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
          All Articles
        </Link>
        <Link href={pqFilterHref('with_pq')}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg"
          style={pqFilter === 'with_pq'
            ? { background: '#C9982A', color: '#0C1A3D' }
            : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
          PQ Linked ✓
        </Link>
        <Link href={pqFilterHref('without_pq')}
          className="text-xs font-bold px-2.5 py-1.5 rounded-lg"
          style={pqFilter === 'without_pq'
            ? { background: '#C9982A', color: '#0C1A3D' }
            : { background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937', color: '#8a98b3' }}>
          No PQ
        </Link>
      </div>

      {/* Search */}
      <div className="rounded-2xl border p-4 mb-6 flex items-center gap-3 flex-wrap"
        style={{ background: '#0d1424', borderColor: '#1a2238' }}>
        <form method="GET" className="flex items-center gap-3 flex-wrap flex-1">
          <div className="flex items-center gap-2 flex-1 min-w-48 rounded-xl px-3 py-2"
            style={{ background: '#111827', border: '1px solid #1f2937' }}>
            <Search size={13} style={{ color: '#8a98b3' }} />
            <input name="search" defaultValue={safeSearch} aria-label="Search by title, number or address" placeholder="Title, number (AB-ART-…) or address…"
              className="bg-transparent text-white text-sm flex-1 focus:outline-none placeholder-slate-600"
              style={{ minWidth: 0 }} />
          </div>
          <LibrarySelects chosen={chosen} bodies={bodies} />
          {pqFilter !== 'all' && <input type="hidden" name="pqFilter" value={pqFilter} />}
          <button type="submit"
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: '#0C1A3D', color: '#ffffff', border: '1px solid #C9982A' }}>
            Search
          </button>
          {isFiltered && (
            <Link href="/roodber8/articles" className="text-xs font-semibold" style={{ color: '#8a98b3' }}>Clear</Link>
          )}
        </form>
      </div>

      {/* Article list */}
      <div className="rounded-2xl border overflow-hidden" style={C.card}>
        <div className="px-6 py-4 border-b flex items-center justify-between flex-wrap lg:flex-nowrap gap-3" style={{ borderColor: '#1a2238' }}>
          <h2 className="text-white font-bold text-sm">
            {safeLetter ? `Articles starting with '${safeLetter}'` : safeSearch ? `Search results for '${safeSearch}'` : 'All Articles'}
          </h2>
          <span className="text-xs font-semibold" style={{ color: '#8a98b3' }}>
            {isFiltered ? `Showing ${articles.length} of ${filteredCount}` : `${filteredCount} articles`}
          </span>
        </div>

        {articles.length === 0 ? (
          <div className="px-6 py-20 text-center">
            <FileText size={32} style={{ color: '#1a2238' }} className="mx-auto mb-4" />
            <p className="text-white font-semibold mb-2">{isFiltered ? 'Nothing found' : 'No articles yet'}</p>
            <p className="text-sm mb-6" style={{ color: '#7c8aa5' }}>
              {isFiltered ? 'No articles match these choices.' : 'Import your first article using the button above.'}
            </p>
            <Link href="/roodber8/articles/import"
              className="inline-flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
              style={{ background: '#C9982A', color: '#0C1A3D' }}>
              <FileJson size={14} /> Import JSON
            </Link>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: '#1a2238' }}>
            {articles.map(article => {
              const diff = article.difficulty ? DIFF_STYLE[article.difficulty] ?? DIFF_STYLE.intermediate : null
              const examBody = article.exam_body?.[0] ?? ''
              const isPqLinked = article.slug ? linkedArticleSlugs.has(article.slug) : false
              return (
                <div key={article.id} className="px-6 py-4 flex items-center gap-4 hover:bg-white/[0.02] transition-colors flex-wrap sm:flex-nowrap">
                  <div className="flex-1 min-w-[11rem] sm:min-w-0">
                    <p className="text-white text-sm font-semibold truncate">{article.title || 'Untitled'}</p>
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {(article.category_title || article.category) && (
                        <span className="text-xs" style={{ color: '#8a98b3' }}>
                          {article.category_title || article.category}
                        </span>
                      )}
                      {article.author_name && (
                        <span className="text-xs" style={{ color: '#8a98b3' }}>{article.author_name}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap sm:shrink-0">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg capitalize"
                      style={article.status === 'published' ? C.success : C.idle}>
                      {article.status ?? 'draft'}
                    </span>
                    {examBody && (
                      <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-lg"
                        style={{ background: 'rgba(212,160,23,0.1)', color: '#C9982A' }}>
                        {examBody}
                      </span>
                    )}
                    {diff && (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-lg capitalize"
                        style={{ background: diff.bg, color: diff.color, border: `1px solid ${diff.border}` }}>
                        {article.difficulty}
                      </span>
                    )}
                    {article.read_time != null && (
                      <span className="text-xs" style={{ color: '#8a98b3' }}>{article.read_time} min read</span>
                    )}
                    {article.content_id && (
                      <span
                        style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid #1f2937', color: '#8a98b3', fontFamily: 'monospace', fontSize: '10px', padding: '2px 6px', borderRadius: 6 }}>
                        {article.content_id}
                      </span>
                    )}
                    {isPqLinked ? (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-lg"
                        style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', color: '#10b981' }}>
                        PQ ✓
                      </span>
                    ) : (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-lg"
                        style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', color: '#f59e0b' }}>
                        No PQ
                      </span>
                    )}
                    <Link href={`/roodber8/articles/${article.id}`}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1"
                      style={{ background: 'rgba(212,160,23,0.1)', color: '#C9982A', border: '1px solid rgba(212,160,23,0.2)' }}>
                      Manage
                    </Link>
                    {article.slug && article.status === 'published' && (
                      <a href={(() => {
                          const body = article.exam_body?.[0]
                          return body
                            ? `/study/${body.toLowerCase()}/${article.slug}`
                            : `/articles/${article.slug}`
                        })()} target="_blank" rel="noopener noreferrer"
                        className="text-xs font-medium flex items-center gap-1" style={{ color: '#60a5fa' }}>
                        View <ExternalLink size={10} />
                      </a>
                    )}
                    <span className="text-xs" style={{ color: '#7c8aa5' }}>
                      {londonDate(article.created_at)}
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
              Page {page} of {totalPages} · {filteredCount} articles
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
