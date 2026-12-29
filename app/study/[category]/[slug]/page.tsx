import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { headers } from 'next/headers'
import { getArticleBySlug, getAllArticleSlugs } from '@/lib/db'
import { resolveLegacyRenamedPath } from '@/lib/legacy-renamed-path'
import type { ArticleFull } from '@/lib/db'
import HtmlRenderer from '@/components/HtmlRenderer'
import { PageHeader } from '@/components/page/PageHeader'
import { OnThisPage } from '@/components/page/OnThisPage'
import { CONTENTS_MIN_HEADINGS, noteContents } from '@/lib/note-contents'
import QuizRenderer from '@/components/QuizRenderer'
import { JobsRecruitmentBanner } from '@/components/JobsRecruitmentSection'
import { brandExamBodies } from '@/lib/brand'
import { ownerUrl, resolveArticleCanonical } from '@/lib/canonical'
import StructuredData from '@/components/StructuredData'
import { articleSchema, breadcrumbSchema, videoSchema } from '@/lib/structured-data'
import VideoPlayer from '@/components/course/VideoPlayer'
import { videoOf } from '@/lib/media-public'
import { toStoredSlug } from '@/lib/slug-param'
import { studyCategoryName } from '@/lib/study-category-name'
import { studyEticpaRedirect } from '@/lib/study-eticpa-redirect'
import { notePracticeQuiz } from '@/lib/note-practice'
import { readSubjects } from '@/lib/subjects'
import { examBodyTagStyle } from '@/lib/study-styles'
import { siteTexts } from '@/lib/et-wording'
import { getRequestBrand } from '@/lib/brand-server'

export async function generateStaticParams() {
  const slugs = await getAllArticleSlugs()
  // getAllArticleSlugs returns slug strings only — use 'acca' as the
  // default category segment. The category param is not used for DB lookup
  // (getArticleBySlug uses slug only), so this pre-generates the primary
  // canonical path. Non-acca paths are served dynamically on first request.
  return slugs.map(slug => ({ category: 'acca', slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ category: string; slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const stored = toStoredSlug(slug)
  if (stored === null) return { title: 'Page Not Found' }
  const article = siteTexts(await getArticleBySlug(stored), (await getRequestBrand()).isEthioTax)
  if (!article) return { title: 'Page Not Found' }
  const { alternates, openGraph } = resolveArticleCanonical(article)
  return {
    title:       article.title,
    description: article.excerpt,
    alternates,
    openGraph: { title: article.title, description: article.excerpt, type: 'article', url: openGraph.url },
  }
}

// ── Author bio ────────────────────────────────────────────────────────────────

function AuthorBio({ article }: { article: ArticleFull }) {
  if (!article.author_name) return null
  const name = article.author_name
  return (
    <div className="mt-10 p-6 rounded-xl bg-navy-50 border border-navy-100">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-full shrink-0 overflow-hidden bg-navy-200 flex items-center justify-center">
          <span className="font-display text-lg text-navy-700 font-bold" translate="no">{name.charAt(0).toUpperCase()}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-navy-500 uppercase tracking-widest mb-1">Written by</p>
          <p className="font-display text-base font-semibold text-navy-950">
            {name}
          </p>
        </div>
      </div>
    </div>
  )
}

// ── Practice question buttons ─────────────────────────────────────────────────

function QuestionButtons({ article }: { article: ArticleFull }) {
  const items = [
    { url: article.mcq_url, label: 'Multiple Choice Questions', sublabel: 'Test your recall', bg: 'bg-navy-50', color: 'text-navy-700', border: 'border-navy-200 hover:border-navy-400' },
  ].filter(b => !!b.url)

  if (items.length === 0) return null

  return (
    <div className="mt-12 pt-10 border-t border-slate-200">
      <p className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-5">Continue Learning</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map(btn => (
          <a
            key={btn.label}
            href={btn.url!}
            className={`group flex items-center gap-4 p-4 rounded-xl border bg-white transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 ${btn.border}`}
          >
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${btn.bg} ${btn.color}`}>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeWidth="1.75" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-navy-950 group-hover:text-navy-700 transition-colors leading-snug">
                {btn.label}
              </p>
              <p className="text-xs text-slate-500">{btn.sublabel}</p>
            </div>
            <svg className="w-4 h-4 text-slate-500 group-hover:text-slate-500 group-hover:translate-x-0.5 transition-all ml-auto shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
            </svg>
          </a>
        ))}
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function ArticlePage({ params }: { params: Promise<{ category: string; slug: string }> }) {
  const { category, slug } = await params
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const stored = toStoredSlug(slug)
  if (stored === null) notFound()
  const article = siteTexts(await getArticleBySlug(stored), isEthioTax)
  if (!article) {
    const path = await resolveLegacyRenamedPath(stored)
    if (path) permanentRedirect(path)
    notFound()
  }
  const eticpaTarget = studyEticpaRedirect(isEthioTax, category, article.slug)
  if (eticpaTarget) permanentRedirect(eticpaTarget)
  const notePractice = siteTexts(await notePracticeQuiz(article.mcq_url), isEthioTax)
  const video = siteTexts(await videoOf(article.id), isEthioTax)

  const examBodies = brandExamBodies(article.exam_body, isEthioTax)
  // QF-4a part 2 (D525): qualification colours and names from the admin list.
  const examBodyRows = await readSubjects()
  const accentBar = examBodyTagStyle(examBodies[0], examBodyRows)?.accent ?? 'bg-navy-950'

  const formattedPublished = article.published_at
    ? new Date(article.published_at).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric',
      })
    : null
  // Hidden — evergreen content should not show potentially outdated dates
  void formattedPublished

  const formattedReviewed = article.last_reviewed
    ? new Date(article.last_reviewed).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric',
      })
    : null

  // "On this page": the note's headings with stable ids (W3-2).
  const contents = noteContents(article.content ?? '')

  // Hidden labels repeat what this page shows; each address is that page's own canonical.
  const canonicalUrl = resolveArticleCanonical(article).openGraph.url

  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[
        articleSchema({ title: article.title, description: article.excerpt || undefined, url: canonicalUrl, authorName: article.author_name || undefined, isEthioTax }),
        breadcrumbSchema([
          { name: 'Home', url: ownerUrl(isEthioTax ? 'ethiotax' : 'accountingbody', '/') },
          { name: 'Study', url: ownerUrl('accountingbody', '/study') },
          { name: studyCategoryName(category, article), url: ownerUrl('accountingbody', `/study/${category}`) },
          { name: article.title, url: canonicalUrl },
        ]),
        ...(video ? [videoSchema({ name: article.title, video })] : []),
      ]} />
      {/* ── Hero — PageHeader detail (PAGE STANDARD, W3-2) ──────────────────── */}
      <PageHeader
        kind="detail"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Study', href: '/study' }, { label: studyCategoryName(category, article), href: `/study/${category}` }, { label: article.title }]}
        eyebrow={studyCategoryName(category, article)}
        title={article.title}
        // No review date up here (owner, 12 Dec, D494): it stays in the closing line and the side box.
        facts={[
          ...examBodies.map((body: string) => examBodyTagStyle(body, examBodyRows)?.name ?? body.toUpperCase()),
          ...(article.author_name ? [`By ${article.author_name}`] : []),
          ...(article.read_time ? [`${article.read_time} min read`] : []),
        ]}
      />

      {/* Qualification accent bar */}
      <div className={`h-1 w-full brand-accent-bar ${accentBar}`} />

      {/* ── Body ──────────────────────────────────────────────────────────── */}
      <section className="section bg-white">
        <div className="container-site">
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-12 items-start">

            {/* Main content */}
            <div>
              {article.excerpt && (
                <p className="text-lg text-slate-600 leading-relaxed mb-8 pb-8 border-b border-slate-200 font-medium">
                  {article.excerpt}
                </p>
              )}

              <OnThisPage headings={contents.headings.length >= CONTENTS_MIN_HEADINGS ? contents.headings : []} />

              {video && <VideoPlayer video={video} title={article.title} />}

              <HtmlRenderer html={contents.html} stripLeadingH1 />

              {formattedReviewed && (
                <div className="mt-10 flex items-center gap-2 text-sm text-slate-400 pt-6 border-t border-slate-100">
                  <svg className="w-4 h-4 text-teal-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Last reviewed on
                  <span className="text-slate-600 font-medium ml-1">{formattedReviewed}</span>
                </div>
              )}

              <AuthorBio article={article} />
              {notePractice && <QuizRenderer {...notePractice} />}
              <QuestionButtons article={article} />
            </div>

            {/* ── Sidebar ─────────────────────────────────────────────────── */}
            <aside className="lg:sticky lg:top-24 space-y-6">

              {/* Article details */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-5">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-4">
                  Article details
                </p>
                <dl className="space-y-3">
                  {examBodies.length > 0 && (
                    <div className="flex justify-between items-start text-sm gap-2" translate="no">
                      <dt className="text-slate-500 shrink-0">Qualification</dt>
                      <dd className="flex flex-wrap gap-1 justify-end" translate="no">
                        {examBodies.map((body: string) => {
                          const tagStyle = examBodyTagStyle(body, examBodyRows)
                          const cls = tagStyle?.badge ?? 'bg-slate-100 text-slate-600 border-slate-200'
                          return <span key={body} className={`text-xs font-bold px-2 py-0.5 rounded-md border ${cls}`} translate="no">{tagStyle?.name ?? body.toUpperCase()}</span>
                        })}
                      </dd>
                    </div>
                  )}
                  {article.category && (
                    <div className="flex justify-between text-sm">
                      <dt className="text-slate-500">Subject</dt>
                      <dd className="text-navy-950 font-medium">{article.category.replace(/-/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())}</dd>
                    </div>
                  )}
                  {article.read_time && (
                    <div className="flex justify-between text-sm">
                      <dt className="text-slate-500">Read time</dt>
                      <dd className="text-navy-950 font-medium">{article.read_time} minutes</dd>
                    </div>
                  )}

                  {formattedReviewed && (
                    <div className="flex justify-between text-sm">
                      <dt className="text-slate-500">Reviewed</dt>
                      <dd className="text-teal-700 font-medium">{formattedReviewed}</dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Jobs CTA */}
              {(() => {
                const categorySlug = article.category?.toLowerCase().replace(/\s+/g, '-') ?? ''
                const roleMap: Record<string, string> = {
                  'financial-accounting':  'financial+accountant',
                  'financial-management':  'finance+manager',
                  'management-accounting': 'management+accountant',
                  'taxation':              'tax+manager',
                  'audit-assurance':       'auditor',
                  'audit-and-assurance':   'auditor',
                  'business-management':   'finance+business+partner',
                  'economics':             'financial+analyst',
                  'financial-market':      'financial+analyst',
                }
                const roleTerm = roleMap[categorySlug] ?? 'accountant'
                const jobsHref = `/jobs/listings?role=${roleTerm}`
                const cardBg = isEthioTax ? '#1A4731' : '#0C1A3D'
                const ctaBg = '#C9982A'
                const ctaColor = isEthioTax ? '#0f2d1e' : '#0C1A3D'
                return (
                  <div className="rounded-xl overflow-hidden border border-slate-200">
                    <div className="p-5 relative overflow-hidden" style={{ background: cardBg }}>
                      <div
                        className="absolute inset-0 opacity-10 pointer-events-none"
                        style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }}
                      />
                      <div className="relative z-10">
                        <p className="font-display text-white text-sm mb-1 leading-snug">
                          Find jobs in this field
                        </p>
                        <p className="text-white/70 text-xs leading-relaxed mb-3">
                          Live accounting and finance vacancies — updated daily.
                        </p>
                        <Link
                          href={jobsHref}
                          className="flex items-center justify-center gap-2 w-full h-10 rounded-lg text-xs font-semibold transition-colors"
                          style={{ background: ctaBg, color: ctaColor }}
                        >
                          Browse jobs →
                        </Link>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Practice questions CTA — dynamic */}
              <div className="bg-navy-950 rounded-xl p-5 relative overflow-hidden">
                <div
                  className="absolute inset-0 opacity-10"
                  style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }}
                />
                <div className="relative z-10">
                  <p className="font-display text-white text-base mb-2 leading-snug">Test your knowledge</p>
                  {article.mcq_url ? (
                    <>
                      <p className="text-white/70 text-xs leading-relaxed mb-3">
                        Practice questions for this exact topic.
                      </p>
                      <Link
                        href={article.mcq_url}
                        className="flex items-center justify-center gap-2 w-full h-10 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors mb-2"
                      >
                        Practice this topic
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                        </svg>
                      </Link>
                      <Link
                        href="/practice-questions"
                        className="flex items-center justify-center w-full h-9 rounded-lg text-xs font-medium border border-white/20 text-white/60 hover:border-white/40 hover:text-white transition-colors"
                      >
                        Browse all question sets
                      </Link>
                    </>
                  ) : (
                    <>
                      <p className="text-white/70 text-xs leading-relaxed mb-3">
                        Topic-specific questions are being developed for this study note. Browse all available question sets in the meantime.
                      </p>
                      <Link
                        href="/practice-questions"
                        className="flex items-center justify-center gap-2 w-full h-10 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors"
                      >
                        Browse question sets
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                        </svg>
                      </Link>
                    </>
                  )}
                </div>
              </div>

              {/* Back link */}
              <Link
                href={`/study/${category}`}
                className="flex items-center gap-2 text-sm text-navy-700 hover:text-gold-600 transition-colors font-medium"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeWidth="2" d="M7 16l-4-4m0 0l4-4m-4 4h18" />
                </svg>
                All {studyCategoryName(category, article)} notes
              </Link>

            </aside>
          </div>
        </div>
      </section>

      <JobsRecruitmentBanner isEthioTax={isEthioTax} />

    </div>
  )
}
