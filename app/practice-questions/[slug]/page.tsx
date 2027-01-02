import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import { getPublicQuestionSetBySlug, getPublicQuestionsBySetId, getPublicCasesBySetId, getArticleBySlug } from '@/lib/db'
import QuizRenderer from '@/components/QuizRenderer'
import { JobsRecruitmentBanner } from '@/components/JobsRecruitmentSection'
import { ownerCanonical, questionSetOwner, resolveArticlePath } from '@/lib/canonical'
import StructuredData from '@/components/StructuredData'
import { quizSchema } from '@/lib/structured-data'
import { buildQuizJson } from '@/lib/quiz-data'
import { explainerHrefs, getPublicExplainerLinks } from '@/lib/explainer'
import { PageHeader } from '@/components/page/PageHeader'
import { siteTexts } from '@/lib/et-wording'
import { getRequestBrand } from '@/lib/brand-server'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  // Cached public reads (lib/db.ts): visitors may see an edit up to an hour
  // late; admin tools read the uncached functions.
  const qset = siteTexts(await getPublicQuestionSetBySlug(slug), (await getRequestBrand()).isEthioTax)
  if (!qset) return { title: 'Page Not Found' }
  // A set takes its study note's owner (D396). The note read is the page's own
  // (cached per request); if it fails, the set keeps accountingbody (D272).
  const note = qset.article_slug ? await getArticleBySlug(qset.article_slug).catch(() => null) : null
  // The brand once (PAGE STANDARD rule 9): the root template adds " | <brand>";
  // most set titles already end "— Practice Questions".
  const title = /practice questions\s*$/i.test(qset.title) ? qset.title : `${qset.title} | Practice Questions`
  return {
    title,
    description: qset.excerpt,
    ...ownerCanonical(questionSetOwner(note), `/practice-questions/${slug}`),
  }
}

const DIFFICULTY_BADGE: Record<string, string> = {
  beginner:     'bg-green-50 text-green-700 border-green-200',
  intermediate: 'bg-amber-50 text-amber-700 border-amber-200',
  advanced:     'bg-red-50 text-red-700 border-red-200',
}

export default async function PracticePostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const qset = siteTexts(await getPublicQuestionSetBySlug(slug), isEthioTax)
  if (!qset) notFound()
  const [questions, cases, relatedArticleData, explainerLinks] = await Promise.all([
    getPublicQuestionsBySetId(qset.id),
    getPublicCasesBySetId(qset.id),
    // The related-article link is secondary here, so a failed article lookup
    // (already logged by getArticleBySlug) just hides the link rather than
    // failing the whole question page.
    qset.article_slug ? getArticleBySlug(qset.article_slug).catch(() => null) : Promise.resolve(null),
    // The explainer links are secondary too (E4b-3): a failed read is reported and gives none.
    getPublicExplainerLinks(qset.id),
  ])
  const quizJson = siteTexts(buildQuizJson(qset.question_type, questions, cases, explainerHrefs(qset.slug, explainerLinks)), isEthioTax)
  const post = {
    title: qset.title,
    slug: qset.slug,
    excerpt: qset.excerpt,
    difficulty: qset.difficulty,
    quizJson,
    relatedArticle: relatedArticleData
      ? {
          title: relatedArticleData.title,
          slug:  relatedArticleData.slug,
          href:  resolveArticlePath(relatedArticleData),
        }
      : null,
  }

  const diffClass = DIFFICULTY_BADGE[post.difficulty ?? ''] ?? 'bg-slate-100 text-slate-600 border-slate-200'

  return (
    <div>
      {/* Hidden label: the set's name and description as shown — never its questions or answers (D350 E). */}
      <StructuredData isEthioTax={isEthioTax} data={quizSchema({
        name: post.title, description: post.excerpt || undefined,
        url: ownerCanonical(questionSetOwner(relatedArticleData), `/practice-questions/${slug}`).openGraph.url, isEthioTax,
      })} />
      {/* HERO — the PAGE STANDARD detail header (D460). */}
      <PageHeader
        kind="detail"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Practice Questions', href: '/practice-questions' }, { label: post.title }]}
        eyebrow="Practice Questions"
        title={post.title}
        intro={post.excerpt || undefined}
        facts={[...(post.difficulty ? [`${post.difficulty.charAt(0).toUpperCase()}${post.difficulty.slice(1)} level`] : []), 'A fresh random set every session', 'Free, no sign-up']}
      />

      {/* QUIZ */}
      <section className='section bg-white'>
        <div className='container-site'>
          <div className='grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-12 items-start'>
            <div>
              {post.quizJson ? (
                <QuizRenderer quizJson={post.quizJson} setSlug={post.slug} setTitle={post.title} />
              ) : (
                <div className='mt-10 pt-10 border-t border-slate-200'>
                  <div className='p-8 rounded-xl bg-slate-50 border border-slate-200 text-center'>
                    <p className='font-display text-lg text-navy-950 mb-2'>Questions coming soon</p>
                    <p className='text-sm text-slate-500'>The quiz for this post has not been loaded yet.</p>
                  </div>
                </div>
              )}
              {/* Study note link — bottom of page */}
              {post.relatedArticle && (
                <div className='mt-10 p-6 rounded-2xl border border-slate-200 bg-slate-50'>
                  <div className='flex items-start gap-4'>
                    <div className='w-10 h-10 rounded-xl bg-navy-950 flex items-center justify-center shrink-0'>
                      <svg className='w-5 h-5 text-white' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeWidth='2' d='M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253' /></svg>
                    </div>
                    <div className='flex-1'>
                      <p className='text-xs font-semibold text-slate-500 uppercase tracking-widest mb-1'>Study this topic in depth</p>
                      <p className='font-display text-navy-950 text-base font-semibold mb-1'>{post.relatedArticle.title}</p>
                      <p className='text-slate-500 text-sm mb-3'>Read the full study note to strengthen your understanding of this topic.</p>
                      <Link
                        href={post.relatedArticle.href}
                        className='inline-flex items-center gap-2 text-sm font-semibold text-navy-950 hover:text-gold-600 transition-colors'
                      >
                        Read study note
                        <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeWidth='2' d='M17 8l4 4m0 0l-4 4m4-4H3' /></svg>
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <aside className='lg:sticky lg:top-24 space-y-5'>
              {/* Details card */}
              {post.difficulty && (
                <div className='bg-slate-50 rounded-xl border border-slate-200 p-5'>
                  <p className='text-xs font-semibold text-slate-500 uppercase tracking-widest mb-4'>Details</p>
                  <dl className='space-y-3'>
                    <div className='flex justify-between text-sm'>
                      <dt className='text-slate-500'>Difficulty</dt>
                      <dd><span className={`text-xs font-medium px-2 py-0.5 rounded-md border ${diffClass}`}>{post.difficulty}</span></dd>
                    </div>
                  </dl>
                </div>
              )}
              {/* Jobs CTA — sidebar */}
              {(() => {
                const cardBg = isEthioTax ? '#1A4731' : '#0C1A3D'
                const ctaBg = '#C9982A'
                const ctaColor = isEthioTax ? '#0f2d1e' : '#0C1A3D'
                return (
                  <div className='rounded-xl overflow-hidden border border-slate-200'>
                    <div className='p-5 relative overflow-hidden' style={{ background: cardBg }}>
                      <div
                        className='absolute inset-0 opacity-10 pointer-events-none'
                        style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }}
                      />
                      <div className='relative z-10'>
                        <p className='font-display text-white text-sm mb-1 leading-snug'>
                          Find jobs in this field
                        </p>
                        <p className='text-white/70 text-xs leading-relaxed mb-3'>
                          Live accounting and finance vacancies — updated daily.
                        </p>
                        <Link
                          href='/jobs/listings'
                          className='flex items-center justify-center gap-2 w-full h-10 rounded-lg text-xs font-semibold transition-colors'
                          style={{ background: ctaBg, color: ctaColor }}
                        >
                          Browse jobs →
                        </Link>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Study note link — sidebar */}
              {post.relatedArticle && (
                <div className='bg-navy-950 rounded-xl p-5 relative overflow-hidden'>
                  <div className='absolute inset-0 opacity-10' style={{ background: 'radial-gradient(circle at 80% 20%, #C9982A 0%, transparent 60%)' }} />
                  <div className='relative z-10'>
                    <p className='font-display text-white text-sm mb-2 leading-snug'>Study this topic</p>
                    <p className='text-white/70 text-xs leading-relaxed mb-3'>Read the full study note before attempting the questions.</p>
                    <Link
                      href={post.relatedArticle.href}
                      className='flex items-center justify-center gap-2 w-full h-10 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors'
                    >
                      <svg className='w-3.5 h-3.5' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeWidth='2' d='M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253' /></svg>
                      Read study note
                    </Link>
                  </div>
                </div>
              )}
              <Link href='/practice-questions' className='flex items-center gap-2 text-sm text-navy-700 hover:text-gold-600 transition-colors font-medium'>
                <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeWidth='2' d='M7 16l-4-4m0 0l4-4m-4 4h18' /></svg>
                All practice questions
              </Link>
            </aside>
          </div>
        </div>
      </section>

      <JobsRecruitmentBanner isEthioTax={isEthioTax} />

    </div>
  )
}