// app/mock-exams/page.tsx
import Link from '@/components/QuietLink'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import { JobsRecruitmentSection } from '@/components/JobsRecruitmentSection'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import StructuredData from '@/components/StructuredData'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'
import { getMockExamSubjectStates, pickQualificationFromList, readQualificationChoices } from '@/lib/mock-exam-subjects'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Mock Exams',
    description: 'Free timed mock exams organised by subject. 50 questions per attempt drawn from a live question bank. Unlimited attempts.',
    ...ownerCanonical('accountingbody', '/mock-exams'),
  }
}

export const dynamic = 'force-dynamic'

// Keyed by each subject's icon key in lib/mock-exam-subjects.ts.
const CATEGORY_ICONS: Record<string, string> = {
  'ledger':         'M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z',
  'bar-chart':      'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  'shield-check':   'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  'cash':           'M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z',
  'trend-up':       'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
  'briefcase':      'M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  'presentation':   'M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z',
  'trend-down':     'M13 17h8m0 0V9m0 8l-8-8-4 4-6-6',
}

const DEFAULT_ICON = 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253'

// The props are read with `?.` (not destructured): Next.js always passes them,
// and an older caller with no argument still gets today's page.
export default async function MockExamsPage(props: { searchParams?: Promise<{ qualification?: string }> }) {
  const headersList = await headers()
  const isEthioTax  = headersList.get('x-et-platform') === 'ethiotax'

  // ET users stay on their own mock exams page
  if (isEthioTax) redirect('/study/mock-exams')

  // QF-2b (D542): the qualifications of the admin list, and the one chosen in
  // the address (a known one only; anything else = all qualifications).
  const qualifications = await readQualificationChoices()
  const qual           = await pickQualificationFromList((await props?.searchParams)?.qualification)
  const withQual       = qual ? `?qualification=${qual.slug}` : ''

  // Each subject with whether its question bank has reached 50 (a failed
  // read counts as open, as before: lib/mock-exam-subjects.ts) — counted on
  // the sets that suit the chosen qualification, when there is one.
  const categories = await getMockExamSubjectStates(qual?.market)

  return (
    <div>
      {/* Hidden labels: the eyebrow, intro and breadcrumb as shown (Accounting Body only; EthioTax redirects above). */}
      <StructuredData isEthioTax={isEthioTax} data={[
        webPageSchema({
          type: 'CollectionPage', name: 'Mock Exams',
          description: 'Free timed mock exams organised by subject. Every attempt draws 50 fresh questions from the live question bank. Unlimited attempts.',
          url: ownerUrl('accountingbody', '/mock-exams'),
        }),
        breadcrumbSchema([
          { name: 'Home', url: ownerUrl('accountingbody', '/') },
          { name: 'Study', url: ownerUrl('accountingbody', '/study') },
          { name: 'Mock Exams', url: ownerUrl('accountingbody', '/mock-exams') },
        ]),
      ]} />
      {/* HERO — the PAGE STANDARD hub header (D460). */}
      <PageHeader
        kind="hub"
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Study', href: '/study' }, { label: 'Mock Exams' }]}
        eyebrow="Mock Exams"
        title="Test your knowledge."
        accent="Build exam confidence."
        intro="Free timed mock exams organised by subject. Every attempt draws 50 fresh questions from the live question bank. Unlimited attempts."
        actions={[{ label: 'Choose your subject', href: '#subjects' }, { label: 'Practice Questions', href: `/practice-questions${withQual}` }]}
      />

      {/* STATS BAR */}
      <section className="bg-white border-b border-slate-100">
        <div className="container-site py-8">
          <div className="grid grid-cols-3 gap-4 sm:gap-8 max-w-2xl mx-auto">
            {[
              { value: '50',        label: 'Per exam' },
              { value: '75 mins',   label: 'Time allowed' },
              { value: '60%',       label: 'Pass mark' },
            ].map(stat => (
              <div key={stat.label} className="text-center">
                <p className="font-display text-3xl font-bold text-navy-950 mb-1"><span translate="no"><span translate="no">{stat.value}</span></span></p>
                <p className="text-xs text-slate-500">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CATEGORY CARDS */}
      <section id="subjects" className="section bg-slate-50 scroll-mt-24">
        <div className="container-site">
          <div className="max-w-2xl mb-12">
            <p className="eyebrow mb-3 block text-navy-950">By Subject{qual && <> · for {qual.name}</>}</p>
            <h2 className="section-title mb-4">Choose your subject</h2>
            <p className="text-slate-500 text-lg leading-relaxed">
              Select a subject to start a 50-question timed exam. Every attempt draws a fresh random set from that subject&apos;s question bank.
            </p>
          </div>

          {/* Qualification (QF-2b, D542): from the admin list; the chosen one is kept in every subject link. */}
          {qualifications.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mb-10">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mr-2">Qualification</p>
              {[{ label: 'All qualifications', slug: '' }, ...qualifications.map(q => ({ label: q.name, slug: q.slug }))].map(opt => {
                const chosen = (qual?.slug ?? '') === opt.slug
                return (
                  <Link
                    key={opt.slug}
                    href={opt.slug ? `/mock-exams?qualification=${opt.slug}#subjects` : '/mock-exams#subjects'}
                    aria-current={chosen ? 'true' : undefined}
                    className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${chosen ? 'bg-navy-950 text-white font-semibold' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}
                  >
                    {opt.label}
                  </Link>
                )
              })}
            </div>
          )}

          {categories.length === 0 ? (
            <EmptyState
              icon={
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
              }
              title="No exam subjects yet"
              text="Mock exams open subject by subject as their question banks grow. Practise with the question sets in the meantime."
              action={{ label: 'Browse practice questions', href: '/practice-questions' }}
              linksLabel="Also useful"
              links={[
                { label: 'Study notes', href: '/study' },
                { label: 'Free courses', href: '/free-courses' },
                { label: 'Dictionary', href: '/dictionary' },
              ]}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {categories.map(({ subject: cat, open }) => {
                const iconPath = CATEGORY_ICONS[cat.icon] ?? DEFAULT_ICON
                if (!open) {
                  // Coming soon: the same card, not a link, until the bank reaches 50 questions.
                  return (
                    <div
                      key={cat.slug}
                      data-coming-soon={cat.slug}
                      className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden"
                    >
                      <div className="h-1 bg-slate-200" />
                      <div className="p-6 flex flex-col flex-1">
                        <div className="flex items-center justify-between mb-5">
                          <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-600">
                            Mock Exam
                          </span>
                          <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-600">
                            Coming soon
                          </span>
                        </div>
                        <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 bg-slate-50 border border-slate-100">
                          <svg viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6" aria-hidden="true">
                            <path d={iconPath} />
                          </svg>
                        </div>
                        <h3 className="font-display text-base text-slate-600 leading-snug mb-1">
                          {cat.title}
                        </h3>
                        <p className="text-xs text-slate-500 mb-3">Questions are being added. This exam opens when the bank reaches 50 questions.</p>
                      </div>
                    </div>
                  )
                }
                return (
                  <Link
                    key={cat.slug}
                    href={`/mock-exams/${cat.slug}${withQual}`}
                    className="group flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden transition-all duration-200 hover:shadow-lg hover:-translate-y-1 hover:border-navy-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2"
                  >
                    <div className="h-1 bg-navy-950" />
                    <div className="p-6 flex flex-col flex-1">
                      <div className="flex items-center justify-between mb-5">
                        <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-600">
                          Mock Exam
                        </span>
                        <span className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-md bg-navy-950 text-gold-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-gold-400 animate-pulse" />
                          Live
                        </span>
                      </div>
                      <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 bg-slate-100 border border-slate-200">
                        <svg viewBox="0 0 24 24" fill="none" stroke="#0C1A3D" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
                          <path d={iconPath} />
                        </svg>
                      </div>
                      <h3 className="font-display text-base text-navy-950 group-hover:text-gold-600 transition-colors leading-snug mb-1">
                        {cat.title}
                      </h3>
                      <p className="text-xs text-slate-500 mb-3">Exam-standard question bank</p>
                      <div className="flex items-center gap-4 mb-5">
                        <div>
                          <p className="font-display text-xl font-bold text-navy-950">50</p>
                          <p className="text-xs text-slate-500">per attempt</p>
                        </div>
                        <div className="w-px h-8 bg-slate-100" />
                        <div>
                          <p className="font-display text-xl font-bold text-navy-950">75</p>
                          <p className="text-xs text-slate-500">minutes</p>
                        </div>
                        <div className="w-px h-8 bg-slate-100" />
                        <div>
                          <p className="font-display text-xl font-bold text-navy-950">∞</p>
                          <p className="text-xs text-slate-500">attempts</p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold mt-auto text-navy-950 group-hover:gap-2.5 transition-all">
                        Start mock exam
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                      </span>
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <JobsRecruitmentSection isEthioTax={false} />
    </div>
  )
}
