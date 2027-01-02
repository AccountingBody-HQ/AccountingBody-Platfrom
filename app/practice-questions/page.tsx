import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import ReviewDueBox from '@/components/ReviewDueBox'
import { getPublicQuestionSets, getPublicPracticeFilters, QUESTION_SET_DIFFICULTIES, type PracticeFilters } from '@/lib/db'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { parseListPage, pickQualification, pickSubject, practiceQualifications, visibleDifficulties, visibleSubjects } from '@/lib/practice-list'
import { readSubjects } from '@/lib/subjects'
import { sortSubjects } from '@/lib/subjects-rules'
import { readMockExamSubjects } from '@/lib/mock-exam-subjects'
import { reportServerError } from '@/lib/report-error'
import { JobsRecruitmentSection } from '@/components/JobsRecruitmentSection'
import { PracticeQuestionsPagination } from './PracticeQuestionsPagination'
import { buildPracticeQuestionsUrl } from './buildUrl'
import { ownerCanonical } from '@/lib/canonical'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'
import { siteTexts } from '@/lib/et-wording'
import { firstWords } from '@/lib/first-words'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title:       'Practice Questions',
    description: 'Exam-standard practice questions for accounting qualifications. Fresh random sets every session.',
    ...ownerCanonical('accountingbody', '/practice-questions'),
  }
}

const DIFFICULTY_BADGE: Record<string, string> = {
  beginner:     'bg-green-50 text-green-700 border-green-200',
  intermediate: 'bg-amber-50 text-amber-700 border-amber-200',
  advanced:     'bg-red-50 text-red-700 border-red-200',
}

const PER_PAGE = 12

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')

// The level and subject filters, from one cached read. If it cannot be read,
// the problem is reported and the page looks as before: every level, no
// Subject panel, and a subject in the address is ignored.
async function practiceFilters(): Promise<PracticeFilters | null> {
  try {
    return await getPublicPracticeFilters()
  } catch (error) {
    reportServerError('practice filters read failed', error, { area: 'public' })
    return null
  }
}

export default async function PracticeQuestionsPage({
  searchParams,
}: {
  searchParams: Promise<{ difficulty?: string; search?: string; page?: string; letter?: string; sort?: string; category?: string; type?: string; qualification?: string }>
}) {
  const headersList  = await headers()
  const isEthioTax   = headersList.get('x-et-platform') === 'ethiotax'
  const sp           = firstWords(await searchParams)
  const difficulty   = sp.difficulty ?? ''
  const search       = sp.search ?? ''
  const page         = parseListPage(sp.page)
  const letter       = sp.letter ?? ''
  const sort         = sp.sort ?? 'alpha'
  const facts        = await practiceFilters()
  // Only a known subject counts, and only when the filters could be read;
  // anything else is no subject (not kept in links).
  const mockSubjects = await readMockExamSubjects()
  const subject      = facts ? pickSubject(mockSubjects, sp.category) : undefined
  const category     = subject?.slug ?? ''
  // QF-2 (D539): a known, shown qualification from the admin list; only when
  // the filters could be read (its sets come from them). Anything else = all.
  const qualifications = facts ? practiceQualifications(sortSubjects(await readSubjects())) : []
  const qual           = pickQualification(qualifications, sp.qualification)

  // The letter filter takes priority over text search: a letter matches
  // titles that start with it; a search matches titles that contain it.
  const { sets: posts, total } = siteTexts(await getPublicQuestionSets({
    difficulty: difficulty || undefined,
    search:     letter ? undefined : (search || undefined),
    startsWith: letter || undefined,
    category:   category || undefined,
    market:     qual?.market,
    page,
    perPage:    PER_PAGE,
    sortBy:     sort,
  }), isEthioTax)
  const filters: { difficulties: string[]; categories: { slug: string; title: string }[] } = {
    difficulties: visibleDifficulties(QUESTION_SET_DIFFICULTIES, facts?.difficultyCounts ?? null),
    categories:   facts ? visibleSubjects(mockSubjects, facts.subjectSetIds) : [],
  }

  const totalPages = Math.ceil(total / PER_PAGE)
  // A page after the last one is not a page: the site's normal 404.
  if (total > 0 && page > totalPages) notFound()

  // Build URL helper — preserves existing params and overrides one. The
  // actual logic lives in buildUrl.ts (framework-free) so it can also run
  // inside PracticeQuestionsPagination.tsx, a Client Component that can't
  // receive this as a closure directly — see that file for why.
  const filterState = { difficulty, search, letter, sort, category, qualification: qual?.slug ?? '', page }
  function buildUrl(overrides: Record<string, string | number>) {
    return buildPracticeQuestionsUrl(filterState, overrides)
  }

  return (
    <div>
      {/* HERO — the PAGE STANDARD hub header (D460). */}
      <PageHeader
        kind="hub"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Practice Questions' }]}
        eyebrow="Practice Questions"
        title="Exam-standard practice"
        accent="questions."
        intro="Scenario-based and multiple choice questions for accounting qualifications. Every session picks a fresh random set."
        actions={[
          { label: 'Browse question sets', href: '#practice-content' },
          { label: 'Take Mock Exams', href: isEthioTax ? '/study/mock-exams' : '/mock-exams' },
        ]}
      />

      {/* CONTENT */}
      <section id="practice-content" className="section bg-slate-50">
        <div className="container-site">
          {/* Spaced review on this device (D633): shown only when something is due. */}
          <ReviewDueBox />
          <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 items-start">

            {/* FILTER SIDEBAR */}
            <aside className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 lg:sticky lg:top-24">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-4">Filter</p>

              {/* Search */}
              <form method="GET" action="/practice-questions">
                {difficulty && <input type="hidden" name="difficulty" value={difficulty} />}
                {sort && sort !== 'alpha' && <input type="hidden" name="sort" value={sort} />}
                {category && <input type="hidden" name="category" value={category} />}
                {qual && <input type="hidden" name="qualification" value={qual.slug} />}
                <input
                  type="text"
                  name="search"
                  defaultValue={search}
                  aria-label="Search topics" placeholder="Search topics..."
                  className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 mb-3 focus:outline-none focus:ring-2 focus:ring-navy-950"
                />
                <button type="submit" className="w-full h-9 rounded-lg bg-navy-950 text-white text-sm font-semibold mb-5 hover:bg-navy-900 transition-colors">
                  Search
                </button>
              </form>

              {/* Qualification (QF-2, D539): from the admin list. */}
              {qualifications.length > 0 && (
                <>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">Qualification</p>
                  <div className="space-y-1 mb-5">
                    {[{ label: 'All qualifications', slug: '' }, ...qualifications.map(q => ({ label: q.name, slug: q.slug }))].map(opt => (
                      <Link
                        key={opt.slug}
                        href={buildUrl({ qualification: opt.slug, page: 1 })}
                        className={`block w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${(qual?.slug ?? '') === opt.slug ? 'bg-navy-950 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}
                      >
                        {opt.label}
                      </Link>
                    ))}
                  </div>
                </>
              )}

              {/* Sort */}
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">Sort by</p>
              <div className="space-y-1 mb-5">
                {[{ label: 'A – Z', value: 'alpha' }, { label: 'Newest first', value: 'newest' }].map(opt => (
                  <Link
                    key={opt.value}
                    href={buildUrl({ sort: opt.value, page: 1 })}
                    className={`block w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${sort === opt.value ? 'bg-navy-950 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    {opt.label}
                  </Link>
                ))}
              </div>

              {/* Difficulty */}
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">Difficulty</p>
              <div className="space-y-1">
                {[{ label: 'All levels', value: '' }, ...filters.difficulties.map(d => ({ label: d.charAt(0).toUpperCase() + d.slice(1), value: d }))].map(opt => (
                  <Link
                    key={opt.value}
                    href={buildUrl({ difficulty: opt.value, page: 1 })}
                    className={`block w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${difficulty === opt.value ? 'bg-navy-950 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    {opt.label}
                  </Link>
                ))}
              </div>

              {/* Subject Category */}
              {filters.categories.length > 0 && (
                <>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3 mt-5">Subject</p>
                  <div className="space-y-1">
                    {[{ label: 'All subjects', slug: '' }, ...filters.categories].map(cat => (
                      <Link
                        key={'slug' in cat ? cat.slug : ''}
                        href={buildUrl({ category: 'slug' in cat ? cat.slug : '', page: 1 })}
                        className={`block w-full text-left px-3 py-2 rounded-lg text-sm transition-colors ${'slug' in cat && category === cat.slug && cat.slug !== '' ? 'bg-navy-950 text-white font-semibold' : !category && !('slug' in cat && cat.slug) ? 'bg-navy-950 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}
                      >
                        {'title' in cat ? cat.title : cat.label}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </aside>

            {/* RESULTS */}
            <div>
              {/* A–Z alphabet filter */}
              <div className="flex flex-wrap gap-1 mb-5">
                <Link
                  href={buildUrl({ letter: '', page: 1 })}
                  className={`w-8 h-8 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors ${!letter ? 'bg-navy-950 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-navy-300'}`}
                >
                  All
                </Link>
                {ALPHABET.map(l => (
                  <Link
                    key={l}
                    href={buildUrl({ letter: l, page: 1 })}
                    className={`w-8 h-8 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors ${letter === l ? 'bg-navy-950 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-navy-300'}`}
                  >
                    <span translate="no">{l}</span>
                  </Link>
                ))}
              </div>

              {/* Results count + active filters */}
              <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
                <p className="text-sm text-slate-500">
                  {total} question set{total !== 1 ? 's' : ''}
                  {letter && <span className="ml-1 font-medium text-navy-950">starting with {letter}</span>}
                  {search && !letter && <span className="ml-1 font-medium text-navy-950">matching &ldquo;{search}&rdquo;</span>}
                  {subject && <span className="ml-1">· {subject.title}</span>}
                  {qual && <span className="ml-1">· for {qual.name}</span>}
                  {difficulty && <span className="ml-1">· {difficulty}</span>}
                </p>
                {(letter || search || difficulty || category || qual) && (
                  <Link href="/practice-questions" className="text-xs text-slate-500 hover:text-navy-950 transition-colors">
                    Clear filters
                  </Link>
                )}
              </div>

              {posts.length === 0 ? (
                <EmptyState
                  icon={
                    <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                    </svg>
                  }
                  title="No question sets found"
                  text="Try another letter, a different search word or fewer filters."
                  action={{ label: 'Clear filters', href: '/practice-questions' }}
                  linksLabel="Or try"
                  links={[
                    ...filters.categories.slice(0, 4).map(c => ({ label: c.title, href: `/practice-questions?category=${c.slug}` })),
                    { label: 'Mock Exams', href: isEthioTax ? '/study/mock-exams' : '/mock-exams' },
                    { label: 'Study notes', href: '/study' },
                  ]}
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {posts.map(post => {
                      const diffClass = DIFFICULTY_BADGE[post.difficulty ?? ''] ?? 'bg-slate-100 text-slate-600 border-slate-200'
                      return (
                        <Link
                          key={post.id}
                          href={`/practice-questions/${post.slug}`}
                          className="group bg-white rounded-2xl border border-slate-200 shadow-sm p-6 hover:border-navy-300 hover:shadow-md transition-all flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2"
                        >
                          {post.difficulty && (
                            <div className="flex flex-wrap gap-2 mb-3">
                              <span className={`text-xs font-medium px-2.5 py-1 rounded-md border ${diffClass}`}>
                                {post.difficulty}
                              </span>
                            </div>
                          )}
                          <h2 className="font-display text-navy-950 text-base font-semibold leading-snug mb-2 group-hover:text-gold-600 transition-colors flex-1">
                            {post.title}
                          </h2>
                          {post.excerpt && (
                            <p className="text-sm text-slate-500 leading-relaxed line-clamp-2 mt-1">{post.excerpt}</p>
                          )}
                          <div className="mt-4 flex items-center gap-1 text-xs font-semibold text-navy-700 group-hover:text-gold-600 transition-colors">
                            Start practising
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                          </div>
                        </Link>
                      )
                    })}
                  </div>

                  {/* PAGINATION — the same shared component /jobs/listings
                      uses, in its href-builder mode: every control renders
                      as a real, crawlable <Link>, never a button.
                      PracticeQuestionsPagination is the small Client
                      Component that builds the hrefFor closure from this
                      (serializable) filter state — see that file for why
                      this Server Component can't pass a closure directly. */}
                  <PracticeQuestionsPagination
                    page={page}
                    totalPages={totalPages}
                    total={total}
                    filters={filterState}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </section>
      <JobsRecruitmentSection isEthioTax={isEthioTax} />
    </div>
  )
}
