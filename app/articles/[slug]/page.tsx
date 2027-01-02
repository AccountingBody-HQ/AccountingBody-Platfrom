import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { headers } from 'next/headers'
import { getArticleBySlug } from '@/lib/db'
import { resolveLegacyRenamedPath } from '@/lib/legacy-renamed-path'
import HtmlRenderer from '@/components/HtmlRenderer'
import { PageHeader } from '@/components/page/PageHeader'
import { OnThisPage } from '@/components/page/OnThisPage'
import { CONTENTS_MIN_HEADINGS, noteContents } from '@/lib/note-contents'
import QuizRenderer from '@/components/QuizRenderer'
import { JobsRecruitmentBanner } from '@/components/JobsRecruitmentSection'
import { brandExamBodies } from '@/lib/brand'
import { articleTitleOwner, ownerUrl, resolveArticleCanonical } from '@/lib/canonical'
import StructuredData from '@/components/StructuredData'
import { articleSchema, breadcrumbSchema, videoSchema } from '@/lib/structured-data'
import VideoPlayer from '@/components/course/VideoPlayer'
import { ListenLink } from '@/components/podcast/Podcast'
import { episodeOf } from '@/lib/podcast/public'
import { videoOf } from '@/lib/media-public'
import { toStoredSlug } from '@/lib/slug-param'
import { notePracticeQuiz } from '@/lib/note-practice'
import { readSubjects } from '@/lib/subjects'
import { examBodyTagStyle } from '@/lib/study-styles'
import { siteTexts } from '@/lib/et-wording'
import { getRequestBrand } from '@/lib/brand-server'

export const revalidate = 0

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const stored = toStoredSlug(slug)
  if (stored === null) return { title: 'Page Not Found' }
  const article = siteTexts(await getArticleBySlug(stored), (await getRequestBrand()).isEthioTax)
  if (!article) return { title: 'Page Not Found' }
  const { alternates, openGraph } = resolveArticleCanonical(article)
  const canonicalUrl = openGraph.url
  const metaTitle = article.seo_title || article.title
  const metaDesc  = article.seo_description || article.excerpt
  // The title brand keeps its own rule (unchanged); the canonical follows the owner (D272).
  const brand     = (await articleTitleOwner(article)) === 'ethiotax' ? 'EthioTax' : 'Accounting Body'
  return {
    title:       `${metaTitle} | ${brand}`,
    description: metaDesc,
    alternates,
    openGraph: { title: metaTitle, description: metaDesc, type: 'article', url: canonicalUrl },
  }
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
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
  if (!article) return null
  const notePractice = siteTexts(await notePracticeQuiz(article.mcq_url), isEthioTax)
  const [video, episode] = [siteTexts(await videoOf(article.id), isEthioTax), await episodeOf(article.id, isEthioTax)]

  const examBodies = brandExamBodies(article.exam_body, isEthioTax)
  // QF-4a part 2 (D525): qualification colours and names from the admin list.
  const examBodyRows = await readSubjects()
  const accentBar  = examBodyTagStyle(examBodies[0], examBodyRows)?.accent ?? 'bg-navy-950'

  const formattedReviewed = article.last_reviewed
    ? new Date(article.last_reviewed).toLocaleDateString('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric',
      })
    : null

  // "On this page": the note's headings with stable ids (W3-2).
  const contents = noteContents(article.content ?? '')

  // Hidden labels repeat what this page shows (no description: this page does not show the excerpt);
  // each address is that page's own canonical.
  const canonicalUrl = resolveArticleCanonical(article).openGraph.url

  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[
        articleSchema({ title: article.title, url: canonicalUrl, authorName: article.author_name || undefined, isEthioTax }),
        breadcrumbSchema([
          { name: 'Home', url: ownerUrl(isEthioTax ? 'ethiotax' : 'accountingbody', '/') },
          { name: 'Articles', url: ownerUrl('accountingbody', '/articles') },
          { name: article.title, url: canonicalUrl },
        ]),
        ...(video ? [videoSchema({ name: article.title, video })] : []),
      ]} />
      {/* ── Hero — PageHeader detail (PAGE STANDARD, W3-2) ──────────────────── */}
      <PageHeader
        kind="detail"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Articles', href: '/articles' }, { label: article.title }]}
        eyebrow={article.category_title || 'Study note'}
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


              <OnThisPage headings={contents.headings.length >= CONTENTS_MIN_HEADINGS ? contents.headings : []} />

              {video && <VideoPlayer video={video} title={article.title} />}
              <ListenLink episode={episode} />

              <HtmlRenderer html={contents.html} stripLeadingH1 />

              {notePractice && <QuizRenderer {...notePractice} />}

              {/* Test your knowledge — bottom of article */}
              <div className="mt-10 p-6 bg-navy-950 rounded-2xl relative overflow-hidden">
                <div className="absolute inset-0 opacity-10" style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }} />
                <div className="relative z-10">
                  <p className="font-display text-white text-lg mb-1">Test your knowledge</p>
                  {article.mcq_url ? (
                    <>
                      <p className="text-white/60 text-sm mb-4">Practice questions specifically for this topic.</p>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <Link
                          href={article.mcq_url}
                          className="inline-flex items-center justify-center gap-2 bg-gold-500 text-navy-950 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-gold-400 transition-colors"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                          </svg>
                          Practice this topic
                        </Link>
                        <Link
                          href="/practice-questions"
                          className="inline-flex items-center justify-center gap-2 border border-white/20 text-white/70 px-5 py-2.5 rounded-xl text-sm font-medium hover:border-white/40 hover:text-white transition-colors"
                        >
                          Browse all question sets
                        </Link>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-white/60 text-sm mb-4">Exam-standard practice questions across all topics.</p>
                      <Link
                        href="/practice-questions"
                        className="inline-flex items-center justify-center gap-2 bg-gold-500 text-navy-950 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-gold-400 transition-colors"
                      >
                        Browse practice questions
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
                        </svg>
                      </Link>
                    </>
                  )}
                </div>
              </div>

              {/* Author + reviewed bar — always visible */}
              <div className="mt-10 pt-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                {article.author_name && (
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-navy-950 flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Written by</p>
                      <p className="text-sm font-semibold text-navy-950">{article.author_name}</p>
                    </div>
                  </div>
                )}
                {formattedReviewed && (
                  <div className="flex items-center gap-2 text-sm text-slate-400">
                    <svg className="w-4 h-4 text-teal-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Last reviewed on
                    <span className="text-slate-600 font-medium ml-1">{formattedReviewed}</span>
                  </div>
                )}
              </div>
            </div>

            {/* ── Sidebar ─────────────────────────────────────────────────── */}
            <aside className="lg:sticky lg:top-24 space-y-6">

              {/* Article details card */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-5">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-4">
                  Article details
                </p>
                <dl className="space-y-3">
                  {examBodies.length > 0 && (
                    <div className="flex justify-between text-sm gap-2">
                      <dt className="text-slate-500 shrink-0">Qualification</dt>
                      <dd className="flex flex-wrap gap-1 justify-end">
                        {examBodies.map((body: string) => {
                          const tagStyle = examBodyTagStyle(body, examBodyRows)
                          const bc = tagStyle?.badge ?? 'bg-slate-100 text-slate-600 border-slate-200'
                          return (
                            <span key={body} className={`text-xs font-bold px-2 py-0.5 rounded-md border ${bc}`}>
                              {tagStyle?.name ?? body.toUpperCase()}
                            </span>
                          )
                        })}
                      </dd>
                    </div>
                  )}
                  {article.category_title && (
                    <div className="flex justify-between text-sm">
                      <dt className="text-slate-500">Subject</dt>
                      <dd className="text-navy-950 font-medium">{article.category_title}</dd>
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

              {/* Jobs card */}
              <div className="rounded-xl overflow-hidden border border-slate-200">
                <div
                  className="p-5 relative overflow-hidden"
                  style={{ background: isEthioTax ? '#1A4731' : '#0C1A3D' }}
                >
                  <div
                    className="absolute inset-0 opacity-10 pointer-events-none"
                    style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }}
                  />
                  <div className="relative z-10">
                    <p className="font-display text-white text-sm mb-1 leading-snug">
                      Find jobs in this field
                    </p>
                    <p className="text-white/70 text-xs leading-relaxed mb-3">
                      Live jobs — updated daily.
                    </p>
                    <Link
                      href="/jobs/listings"
                      className="flex items-center justify-center gap-2 w-full h-10 rounded-lg text-xs font-semibold transition-colors"
                      style={{ background: '#C9982A', color: isEthioTax ? '#0f2d1e' : '#0C1A3D' }}
                    >
                      Browse jobs →
                    </Link>
                  </div>
                </div>
              </div>

              {/* Practice questions CTA */}
              <div className="bg-navy-950 rounded-xl p-5 relative overflow-hidden">
                <div
                  className="absolute inset-0 opacity-10"
                  style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }}
                />
                <div className="relative z-10">
                  <p className="font-display text-white text-base mb-2 leading-snug">
                    Test your knowledge
                  </p>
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
                        Exam-standard practice questions on this topic.
                      </p>
                      <Link
                        href="/practice-questions"
                        className="flex items-center justify-center gap-2 w-full h-10 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors"
                      >
                        Browse questions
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
                href="/articles"
                className="flex items-center gap-2 text-sm text-navy-700 hover:text-gold-600 transition-colors font-medium"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeWidth="2" d="M7 16l-4-4m0 0l4-4m-4 4h18" />
                </svg>
                Back to all articles
              </Link>

            </aside>
          </div>
        </div>
      </section>

      <JobsRecruitmentBanner isEthioTax={isEthioTax} />

    </div>
  )
}
