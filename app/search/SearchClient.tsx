'use client'
// app/search/SearchClient.tsx — the client part of /search. The server page (page.tsx) reads the
// request and passes the brand down, so the first HTML already carries the right site name.

import { useState, useEffect, useRef } from 'react'
import Link from '@/components/QuietLink'
import { useSearchParams, useRouter } from 'next/navigation'
import { resolveArticlePath } from '@/lib/article-path'
import { formatSalary } from '@/lib/job-format'
import { formatJobLocation } from '@/app/jobs/listings/jobLocation'
import { brandName } from '@/lib/brand'
import { studyCategoryName } from '@/lib/study-category-name'
import { BUILT_IN_EXAM_BODIES } from '@/lib/qualification-links'
import { studyStyle } from '@/lib/study-styles'

type ContentType = 'all' | 'article' | 'practicePost' | 'course' | 'lesson' | 'news'

// The filter row's own selection space is wider than ContentType: 'jobs'
// selects the jobs panel, which is a completely separate result set
// (JobResult[], not SearchResult[]) and was never a SearchResult._type.
// Kept distinct from ContentType rather than folding 'jobs' into it, since
// SearchResult._type must stay exactly the set of values /api/search can
// actually tag a content result with.
type ActiveFilter = ContentType | 'jobs'

// Deliberately hand-rolled, not imported from lib/jobs.ts's Job — same
// reasoning as SearchResult below: this client component only needs the
// fields the jobs panel renders, not the full server-side row shape.
interface JobResult {
  id:               string
  slug:             string
  title:            string
  company_name:     string
  location_text:    string | null
  location_country: string | null
  salary_text:      string | null
  salary_min:       number | null
  salary_max:       number | null
  salary_currency:  string
}

interface SearchResult {
  _id:          string
  _type:        ContentType
  title?:       string
  term?:        string
  slug:         string
  excerpt?:     string
  definition?:  string
  category?:    string
  examBody?:    string | string[]
  readTime?:    number
  publishedAt?: string
}

const FILTERS: { id: ContentType; label: string }[] = [
  { id: 'all',            label: 'All'                },
  { id: 'article',        label: 'Articles'           },
  { id: 'practicePost',   label: 'Practice Questions' },
  { id: 'course',         label: 'Courses'            },
  // Shown only while the results hold a news item, as the Jobs pill is.
  { id: 'news',           label: 'News'               },
]

const ET_POPULAR_SEARCHES = [
  'ETICPA ATQ', 'VAT Ethiopia', 'income tax',
  'trial balance', 'cost accounting', 'Ethiopian tax', 'audit',
]
const AB_POPULAR_SEARCHES = [
  'double entry', 'financial statements', 'cash flow',
  'ratio analysis', 'depreciation', 'trial balance', 'audit',
]

function getUrl(r: SearchResult): string {
  switch (r._type) {
    case 'article':
      return resolveArticlePath(r)
    case 'practicePost':   return `/practice-questions/${r.slug}`
    case 'course':         return `/free-courses/${r.slug}`
    case 'lesson':         return r.slug // its whole path: a lesson stands inside its course
    case 'news':           return `/news/${r.slug}`
    default:               return `/${r.slug}`
  }
}

/** The "Courses" filter shows a course and the lessons of courses. */
const inFilter = (r: SearchResult, type: ContentType): boolean => type === 'all' || r._type === type || (type === 'course' && r._type === 'lesson')

function getTypeLabel(type: ContentType): string {
  const map: Record<ContentType, string> = {
    all: 'All', article: 'Article', practicePost: 'Practice Question',
    course: 'Course', lesson: 'Course lesson', news: 'News',
  }
  return map[type]
}

/** An empty list names what is empty: with "Courses" chosen, or with jobs found, "No results" would not be true. */
const NOTHING: Record<ActiveFilter, string> = { all: 'No results', article: 'No articles', practicePost: 'No practice questions', course: 'No courses', lesson: 'No lessons', news: 'No news', jobs: 'No jobs' }

/** One sentence on what was found. */
export function foundWords(results: number, jobs: number, query: string, type: ActiveFilter = 'all'): string {
  const n = (k: number, one: string, many: string) => `${k.toLocaleString('en-GB')} ${k === 1 ? one : many}`
  const parts = [...(type !== 'jobs' && results > 0 ? [n(results, 'result', 'results')] : []), ...(jobs > 0 ? [n(jobs, 'matching job', 'matching jobs')] : [])]
  return `${parts.length ? parts.join(' and ') : NOTHING[type]} for “${query.trim()}”.`
}

function getTypeBadgeClass(type: ContentType): string {
  const map: Record<ContentType, string> = {
    all:            'bg-slate-100 text-slate-700 border-slate-200',
    article:        'bg-navy-50 text-navy-700 border-navy-200',
    practicePost:   'bg-gold-50 text-gold-700 border-gold-200',
    course:         'bg-teal-50 text-teal-700 border-teal-200',
    lesson:         'bg-teal-50 text-teal-700 border-teal-200',
    news:           'bg-navy-50 text-navy-700 border-navy-200',
  }
  return map[type]
}

/** A qualification of the admin list as the search page shows it (QF-4a part 2, D525). */
export interface SearchQualification {
  slug:   string
  name:   string
  /** The accent class of its badge colour (lib/study-styles.ts). */
  accent: string
}

/** A result's thin colour bar: the accent of its first exam body, matched by name or address. */
export function getExamBodyColor(examBody: string | string[] | undefined, qualifications: readonly SearchQualification[]): string {
  const b = (Array.isArray(examBody) ? examBody[0] : examBody)?.trim().toLowerCase()
  const q = b ? qualifications.find(x => x.slug === b || x.name.toLowerCase() === b) : undefined
  return q?.accent ?? 'bg-navy-400'
}

function ResultCard({ result, qualifications }: { result: SearchResult; qualifications: readonly SearchQualification[] }) {
  const title   = result.title || result.term || 'Untitled'
  const excerpt = result.excerpt || result.definition
  const hasBody = Array.isArray(result.examBody) ? result.examBody[0] : result.examBody

  return (
    <Link
      href={getUrl(result)}
      className="group flex flex-col bg-white rounded-xl border border-slate-200 p-5 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200"
    >
      {hasBody && <div className={`h-0.5 w-full rounded-full mb-4 ${getExamBodyColor(result.examBody, qualifications)}`} />}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${getTypeBadgeClass(result._type)}`}>
          {getTypeLabel(result._type)}
        </span>
        {result.category && (
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
            {studyCategoryName(result.category, { category: result.category, category_title: result.category })}
          </span>
        )}
      </div>
      <h3 className="font-display text-navy-950 text-base leading-snug mb-2 group-hover:text-navy-700 transition-colors flex-1">
        {title}
      </h3>
      {excerpt && (
        <p className="text-sm text-slate-500 line-clamp-2 leading-relaxed mb-3">{excerpt}</p>
      )}
      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
        <span className="text-xs text-slate-400">
          {result.publishedAt
            ? new Date(result.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
            : ''}
        </span>
        <span className="flex items-center gap-1 text-xs font-semibold text-navy-700 group-hover:text-gold-600 transition-colors">
          {result._type === 'practicePost' ? 'Try question' : 'Read more'}
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
          </svg>
        </span>
      </div>
    </Link>
  )
}

// Only the last 2 of the 5 fetched jobs are ever hidden (index >= 3), never
// re-shown by anything else — so rendering all 5 and hiding two below `lg`
// is a plain utility-class toggle, not a second data-fetching path. Simpler
// than trying to express "5 at this breakpoint, 3 below" as a fetch-time
// count, and the panel never requests more than JOB_PANEL_LIMIT (5) jobs in
// the first place, so there's nothing wasted by fetching what mobile hides.
function JobPanelEntry({ job, hiddenBelowLg }: { job: JobResult; hiddenBelowLg: boolean }) {
  const salary = formatSalary(job)
  const location = formatJobLocation(job.location_text, job.location_country)

  return (
    <Link
      href={`/jobs/${job.slug}`}
      className={`group block rounded-lg border border-slate-100 p-3 hover:border-slate-200 hover:bg-slate-50 transition-colors ${hiddenBelowLg ? 'hidden lg:block' : ''}`}
    >
      <h3 className="font-display text-navy-950 text-sm leading-snug mb-1 line-clamp-2 group-hover:text-navy-700 transition-colors">
        {job.title}
      </h3>
      <p className="text-xs text-slate-500 truncate mb-2">
        {job.company_name}{location ? ` · ${location}` : ''}
      </p>
      {salary && (
        <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap bg-gold-50 text-gold-600 border border-gold-200">
          {salary}
        </span>
      )}
    </Link>
  )
}

function JobsPanel({ jobs, jobsTotal, query, jobsSearchQuery, isJobsOnly }: {
  jobs: JobResult[]; jobsTotal: number; query: string; jobsSearchQuery: string | null; isJobsOnly: boolean
}) {
  // /jobs/listings runs the identical websearch_to_tsquery machinery this
  // panel's own tier cascade does (see jobsSearchQuery's definition in
  // app/api/search/route.ts) — linking with the WINNING TIER'S string,
  // not the raw query, is what makes its count match jobsTotal instead of
  // silently re-resolving to a broader (usually much larger) AND match on
  // the raw term. Falls back to the raw query only if the field is
  // somehow missing (older cached response shape) — that reproduces
  // today's mismatch rather than crashing, since jobsTotal came from
  // upstream either way.
  const linkQuery = jobsSearchQuery ?? query

  // Below `lg` the panel is already full width regardless of isJobsOnly
  // (no lg:-prefixed class touches it there) — only >=1024px needs a
  // second layout: side-by-side with content (fixed sidebar width) vs.
  // jobs-only (full width, entries reflowed into a grid instead of the
  // single narrow column that width was sized for).
  const asideWidthClass = isJobsOnly ? 'lg:w-full' : 'lg:w-[310px] lg:shrink-0 order-1 lg:order-2'
  const jobListClass = isJobsOnly
    ? 'flex flex-col gap-2 mb-4 lg:grid lg:grid-cols-3 lg:gap-3'
    : 'flex flex-col gap-2 mb-4'

  return (
    <aside aria-labelledby="matching-jobs-heading" className={`${asideWidthClass} bg-white rounded-2xl border border-slate-100 p-5`}>
      <h2 id="matching-jobs-heading" className="font-display text-navy-950 text-lg mb-4">Matching jobs</h2>
      <div className={jobListClass}>
        {jobs.map((job, i) => (
          <JobPanelEntry key={job.id} job={job} hiddenBelowLg={i >= 3} />
        ))}
      </div>
      <Link
        href={`/jobs/listings?search=${encodeURIComponent(linkQuery)}`}
        className="flex items-center justify-center h-10 px-4 rounded-lg bg-navy-950 text-white text-sm font-semibold hover:bg-navy-900 transition-colors"
      >
        See all {jobsTotal.toLocaleString('en-GB')} matching job{jobsTotal === 1 ? '' : 's'}
      </Link>
    </aside>
  )
}

function SkeletonCard() {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 animate-pulse">
      <div className="flex gap-2 mb-3">
        <div className="h-5 w-16 bg-slate-200 rounded-full" />
        <div className="h-5 w-12 bg-slate-200 rounded-full" />
      </div>
      <div className="h-5 bg-slate-200 rounded mb-2 w-3/4" />
      <div className="h-4 bg-slate-200 rounded mb-1 w-full" />
      <div className="h-4 bg-slate-200 rounded w-2/3" />
    </div>
  )
}

/** The built-in list (the page always passes the admin list's). */
const BUILT_IN_SEARCH_QUALIFICATIONS: readonly SearchQualification[] =
  BUILT_IN_EXAM_BODIES.map(b => ({ slug: b.slug, name: b.name, accent: studyStyle(b.slug, b.colour).accent }))

export function SearchInner({ isEthioTax, qualifications = BUILT_IN_SEARCH_QUALIFICATIONS }: { isEthioTax: boolean; qualifications?: readonly SearchQualification[] }) {
  const router       = useRouter()
  const searchParams = useSearchParams()

  const [query,      setQuery]      = useState(searchParams.get('q') ?? '')
  const [activeType, setActiveType] = useState<ActiveFilter>('all')
  const [results,    setResults]    = useState<SearchResult[]>([])
  const [jobs,       setJobs]       = useState<JobResult[]>([])
  const [jobsTotal,  setJobsTotal]  = useState(0)
  const [jobsSearchQuery, setJobsSearchQuery] = useState<string | null>(null)
  const [loading,    setLoading]    = useState(false)
  const [searched,   setSearched]   = useState(false)
  // WK4: a search that failed is said, never shown as "No results".
  const [problem,    setProblem]    = useState<'failed' | 'busy' | null>(null)
  const [again,      setAgain]      = useState(0)
  const POPULAR_SEARCHES = isEthioTax ? ET_POPULAR_SEARCHES : AB_POPULAR_SEARCHES
  const debounceRef                 = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const inputRef                    = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([])
      setJobs([])
      setJobsTotal(0)
      setJobsSearchQuery(null)
      setSearched(false)
      setLoading(false)
      setProblem(null)
      setActiveType(now => (query.trim() === '' ? 'all' : now))
      // CA1: the address forgets the words too, or a reload, or the way back from another page, brings them again.
      if (query.trim() === '' && new URLSearchParams(window.location.search).has('q')) router.replace('/search', { scroll: false })
      return
    }
    setLoading(true)
    // An answer that comes after the next letter was typed belongs to older words and is left aside.
    let current = true
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      router.replace(`/search?q=${encodeURIComponent(query)}`, { scroll: false })
      let why: 'failed' | 'busy' = 'failed'
      try {
        const res  = await fetch(`/api/search?q=${encodeURIComponent(query)}`)
        // Looked at before the body is read: a refusal need not be JSON.
        if (!res.ok) { if (res.status === 429) why = 'busy'; throw new Error('search failed') }
        const data = await res.json()
        if (!current) return
        setProblem(data.failed === true ? 'failed' : null)
        const newJobs: JobResult[] = data.jobs ?? []
        setResults(data.results ?? [])
        setJobs(newJobs)
        setJobsTotal(data.jobsTotal ?? 0)
        setJobsSearchQuery(data.jobsSearchQuery ?? null)
        // The Jobs pill only renders while jobs exist (requirement: never a
        // "Jobs 0" pill) — if it was selected and this new search has none,
        // there would be nothing left on screen and no visible pill to
        // recover with. Fall back to "All" rather than leave a blank page.
        const hasNews = (data.results ?? []).some((r: SearchResult) => r._type === 'news')
        setActiveType(now => (now === 'jobs' && newJobs.length === 0) || (now === 'news' && !hasNews) ? 'all' : now)
      } catch {
        if (!current) return
        setProblem(why)
        setResults([])
        setJobs([])
        setJobsTotal(0)
        setJobsSearchQuery(null)
        setActiveType(now => (now === 'jobs' || now === 'news' ? 'all' : now))
      }
      setSearched(true)
      setLoading(false)
    }, 350)
    return () => { current = false; clearTimeout(debounceRef.current) }
  }, [query, router, again])

  // Nothing of any kind was found: then the kind chosen for an earlier search is not to blame.
  const none = results.length === 0 && jobs.length === 0
  const countFor = (type: ContentType) =>
    results.filter(r => inFilter(r, type)).length

  const displayed = activeType === 'all' || activeType === 'jobs'
    ? results
    : results.filter(r => inFilter(r, activeType))

  return (
    <>
      <section className="bg-navy-950 pt-16 pb-14 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-full opacity-20"
            style={{ background: 'radial-gradient(ellipse at top, var(--hero-glow, #3a4f9a) 0%, transparent 65%)' }} />
          <div className="absolute inset-0 opacity-[0.03]"
            style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)', backgroundSize: '60px 60px' }} />
        </div>
        <div className="container-site relative z-10">
          <div className="max-w-3xl mx-auto text-center mb-10">
            <span className="eyebrow text-gold-400 mb-3 block">Search</span>
            <h1 className="font-display text-white mb-3 leading-tight" style={{ letterSpacing: '-0.025em' }}>
              Find what you need
            </h1>
            <p className="text-white/70 text-lg">
              Search across articles, practice questions, and courses.
            </p>
          </div>
          <div className="max-w-2xl mx-auto">
            <div className="relative">
              <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/70 pointer-events-none"
                fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={isEthioTax ? "Search for ETICPA ATQ, VAT Ethiopia, income tax…" : "Search for double entry, cash flow, depreciation…"}
                className="w-full h-14 pl-12 pr-12 rounded-xl text-base bg-white/10 border border-white/20 text-white placeholder:text-white/70 focus:outline-none focus:ring-2 focus:ring-gold-500 focus:border-transparent transition-all [&::-webkit-search-cancel-button]:appearance-none"
                aria-label={`Search ${brandName(isEthioTax)}`}
                autoComplete="off"
              />
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center">
                {loading ? (
                  <svg className="w-5 h-5 text-gold-400 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                ) : query ? (
                  <button onClick={() => { setQuery(''); inputRef.current?.focus() }}
                    className="p-0.5 -m-0.5 text-white/70 hover:text-white/80 transition-colors" aria-label="Clear search">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section bg-slate-50 min-h-[55vh]">
        <div className="container-site">

          {(!query || query.trim().length < 2) && (
            <div className="text-center py-20">
              <div className="w-16 h-16 rounded-2xl bg-navy-50 flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-navy-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeWidth="1.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <h2 className="font-display text-2xl text-navy-950 mb-2">Start typing to search</h2>
              <p className="text-slate-500 text-sm max-w-sm mx-auto mb-8">
                Search across articles, practice questions, and courses.
              </p>
              <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-3">Popular searches</p>
              <div className="flex flex-wrap justify-center gap-2 max-w-lg mx-auto">
                {POPULAR_SEARCHES.map(term => (
                  <button key={term} onClick={() => setQuery(term)}
                    className="h-8 px-3 rounded-full text-xs font-medium bg-white text-slate-700 border border-slate-200 hover:border-navy-300 hover:text-navy-700 transition-all">
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* What a search found, told to a person who hears the page (the cards below appear without a word). */}
          <p role="status" className="sr-only">{searched && !loading && !problem ? foundWords(displayed.length, activeType === 'all' || activeType === 'jobs' ? jobsTotal : 0, query, none ? 'all' : activeType) : ''}</p>

          {query.trim().length >= 2 && (
            <>
              {/* Filter row sits directly under the search box (previous
                  section) and above everything below, at every breakpoint —
                  operator decision: controls immediately under the search
                  field read as "narrow my search"; halfway down the page
                  they read as a second, disconnected feature. */}
              {searched && (results.length > 0 || jobs.length > 0) && (
                <div className="flex flex-wrap gap-2 mb-8" role="group" aria-label="Filter search results by type">
                  {FILTERS.filter(f => f.id !== 'news' || countFor('news') > 0).map(f => (
                    <button key={f.id} type="button" onClick={() => setActiveType(f.id)}
                      aria-pressed={activeType === f.id}
                      className={`flex items-center gap-1.5 h-9 px-4 rounded-full text-sm font-medium border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 ${
                        activeType === f.id
                          ? 'bg-navy-950 text-white border-navy-950'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-navy-300 hover:text-navy-700'
                      }`}>
                      {f.label}
                      {/* "All" deliberately carries no number: it shows both
                          content and jobs at once, and content counts in the
                          single digits beside a job count in the thousands
                          has no honest single number to display without
                          either summing to something meaningless or picking
                          one side and misrepresenting the other. */}
                      {f.id !== 'all' && (
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                          activeType === f.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                        }`}>{countFor(f.id)}</span>
                      )}
                    </button>
                  ))}
                  {/* Only rendered while jobs exist — a "Jobs 0" pill is
                      exactly the dead-pill defect this same change removes
                      Quizzes/Glossary for. */}
                  {jobs.length > 0 && (
                    <button type="button" onClick={() => setActiveType('jobs')}
                      aria-pressed={activeType === 'jobs'}
                      className={`flex items-center gap-1.5 h-9 px-4 rounded-full text-sm font-medium border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 ${
                        activeType === 'jobs'
                          ? 'bg-navy-950 text-white border-navy-950'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-navy-300 hover:text-navy-700'
                      }`}>
                      Jobs
                      <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                        activeType === 'jobs' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                      }`}>{jobsTotal.toLocaleString('en-GB')}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-col lg:flex-row lg:items-start gap-8">

                {(activeType === 'all' || activeType === 'jobs') && searched && !loading && jobs.length > 0 && (
                  <JobsPanel
                    jobs={jobs}
                    jobsTotal={jobsTotal}
                    query={query}
                    jobsSearchQuery={jobsSearchQuery}
                    isJobsOnly={activeType === 'jobs'}
                  />
                )}

                {activeType !== 'jobs' && (
                  <div className="flex-1 min-w-0 order-2 lg:order-1">

                    {loading && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {[...Array(6)].map((_, i) => <SkeletonCard key={i} />)}
                      </div>
                    )}

                    {searched && !loading && displayed.length === 0 && (
                      <div className="text-center py-20">
                        <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
                          <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeWidth="1.5" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </div>
                        <h2 className="font-display text-xl text-navy-950 mb-2">{problem === 'busy' ? 'Too many searches in one minute' : problem ? 'The search did not work just now' : <>{activeType === 'all' && jobs.length > 0 ? 'No study material' : NOTHING[none ? 'all' : activeType]} for <span translate="no">&ldquo;{query}&rdquo;</span></>}</h2>
                        <p className="text-slate-500 text-sm max-w-sm mx-auto mb-6" role={problem ? 'alert' : undefined}>
                          {problem === 'busy' ? 'Please wait a minute, then try again.' : problem ? 'It could not be finished. Please check your connection and try again in a moment, or browse by qualification.' : activeType === 'all' && jobs.length > 0 ? 'The jobs that match are on this page. For study material, try a shorter term or browse by qualification.' : 'Try a shorter term, check your spelling, or browse by qualification.'}
                        </p>
                        {problem && (
                          <button type="button" onClick={() => setAgain(n => n + 1)} className="h-11 px-5 mb-6 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors">Try again</button>
                        )}
                        <div className="flex flex-wrap justify-center gap-2">
                          {qualifications.map(q => (
                            <Link key={q.slug} href={`/study/${q.slug}`}
                              className="h-9 px-4 rounded-lg text-sm font-medium bg-white text-navy-950 border border-slate-200 hover:border-navy-300 transition-all">
                              Browse <span translate="no">{q.name}</span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {searched && !loading && displayed.length > 0 && (
                      <>
                        <p className="text-sm text-slate-500 mb-5">
                          <span className="font-semibold text-navy-950">{displayed.length}</span>{' '}
                          result{displayed.length !== 1 ? 's' : ''} for{' '}
                          <span translate="no" className="font-semibold text-navy-950">&ldquo;{query}&rdquo;</span>
                        </p>
                        {problem && (
                          <p className="text-sm text-slate-700 mb-5" role="alert">
                            Part of the search did not work just now, so some results may be missing.{' '}
                            <button type="button" onClick={() => setAgain(n => n + 1)} className="font-semibold text-navy-950 underline underline-offset-2">Try again</button>
                          </p>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {displayed.map(r => <ResultCard key={r._id} result={r} qualifications={qualifications} />)}
                        </div>
                      </>
                    )}

                  </div>
                )}
              </div>
            </>
          )}

        </div>
      </section>
    </>
  )
}
