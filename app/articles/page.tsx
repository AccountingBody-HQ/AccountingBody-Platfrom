import type { Metadata } from 'next'
import Link from '@/components/QuietLink'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { getLatestForSite, getPublishedArticlesForSite, type ArticleSummary } from '@/lib/articles-list'
import { ownerCanonical, resolveArticlePath } from '@/lib/canonical'
import { studyCategoryName } from '@/lib/study-category-name'
import { PageHeader } from '@/components/page/PageHeader'
import { EmptyState } from '@/components/page/EmptyState'
import { reportServerError } from '@/lib/report-error'
import { ArticlesPagination } from './ArticlesPagination'
import { articlesPageHref, parseArticlesPage } from './pageUrl'
import { siteTexts } from '@/lib/et-wording'

export const dynamic = 'force-dynamic'

type ArticlesSearchParams = { page?: string | string[] }

async function readSite(): Promise<{ isEthioTax: boolean; siteCode: 'ab' | 'et' }> {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  return { isEthioTax, siteCode: isEthioTax ? 'et' : 'ab' }
}

// Each page of the list has its own canonical (page 1 is /articles itself).
export async function generateMetadata({ searchParams }: { searchParams?: Promise<ArticlesSearchParams> }): Promise<Metadata> {
  const page = parseArticlesPage((await searchParams)?.page)
  if (page > 1) {
    const { siteCode } = await readSite()
    if (!(await getPublishedArticlesForSite(siteCode, page))) notFound()
  }
  return { ...ownerCanonical('accountingbody', articlesPageHref(page)) }
}

export default async function ArticlesPage({ searchParams }: { searchParams?: Promise<ArticlesSearchParams> }) {
  const { isEthioTax, siteCode } = await readSite()
  const page = parseArticlesPage((await searchParams)?.page)
  const list = siteTexts(await getPublishedArticlesForSite(siteCode, page), isEthioTax)
  if (!list) notFound()
  const { articles, total, totalPages } = list
  const countLine = `${total.toLocaleString('en-GB')} study notes${totalPages > 1 ? ` · Page ${page} of ${totalPages}` : ''}`

  const site = isEthioTax ? 'EthioTax' : 'Accounting Body'
  // LF-1 (D499): items labelled "Latest" lead page 1. A failed read shows the
  // list without them (the page must keep working); it is reported, not thrown.
  let latest: ArticleSummary[] = []
  if (page === 1) {
    try { latest = siteTexts(await getLatestForSite(siteCode), isEthioTax) } catch (error) { reportServerError('articles page latest read failed', error, { area: 'public' }) }
  }

  return (
    <div>
      {/* HERO — PageHeader hub (PAGE STANDARD, W3-3): the same notes as /study, in one list, newest first (D491 call A). */}
      <PageHeader
        kind="hub"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Articles' }]}
        eyebrow="Articles"
        title={`Latest from ${site}`}
        intro={latest.length > 0
          ? 'News, updates and insights on business, accounting and finance, then every study note, newest first.'
          : `Every ${site} study note in one list, newest first. To browse by qualification or subject, go to Study notes.`}
        actions={isEthioTax
          ? [{ label: 'Browse ETICPA modules', href: '/study/eticpa' }, { label: 'Browse by subject', href: '/study#subjects' }]
          : [{ label: 'Browse by qualification', href: '/study#qualifications' }, { label: 'Browse by subject', href: '/study#subjects' }]}
      />

      <section className="section bg-slate-50">
        <div className="container-site">
          {latest.length > 0 && (
            <div className="mb-12">
              <h2 className="font-display text-2xl text-navy-950 mb-5">Latest news and updates</h2>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {latest.map(item => {
                  const when = item.published_at
                    ? new Date(item.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
                    : null
                  const subject = item.category ? studyCategoryName(item.category, item) : null
                  return (
                    <li key={item.id} className="bg-white rounded-xl border border-slate-200 p-5 hover:border-navy-300 transition-colors">
                      {when && <p className="text-xs font-semibold text-gold-600 mb-1.5">{when}</p>}
                      <Link href={resolveArticlePath(item)} className="font-display text-lg text-navy-950 leading-snug hover:text-navy-700">{item.title}</Link>
                      {item.excerpt && <p className="text-sm text-slate-600 mt-1.5 line-clamp-2">{item.excerpt}</p>}
                      {subject && <p className="text-xs text-slate-500 mt-2">Also in Study notes · {subject}</p>}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {latest.length > 0 && <h2 className="font-display text-2xl text-navy-950 mb-2">All study notes, newest first</h2>}
          <p className="text-sm text-slate-600 mb-6">{countLine}</p>

          {articles.length === 0 ? (
            <EmptyState
              icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M12 6.25v13m0-13C10.83 5.48 9.25 5 7.5 5S4.17 5.48 3 6.25v13C4.17 18.48 5.75 18 7.5 18s3.33.48 4.5 1.25m0-13C13.17 5.48 14.75 5 16.5 5c1.75 0 3.33.48 4.5 1.25v13C19.83 18.48 18.25 18 16.5 18c-1.75 0-3.33.48-4.5 1.25" /></svg>}
              title="Study notes coming soon"
              text="Browse by qualification or subject in the meantime."
              action={{ label: 'Study notes', href: isEthioTax ? '/study/eticpa' : '/study' }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
              {articles.map(article => {
                const href = resolveArticlePath(article)
                const posted = article.published_at
                  ? new Date(article.published_at).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
                  : null
                const subject = article.category ? studyCategoryName(article.category, article) : null
                const meta = [subject, posted].filter(Boolean).join(' · ')
                return (
                  <div key={article.id} className="group flex items-start justify-between gap-4 px-5 py-4 hover:bg-slate-50 transition-colors">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${isEthioTax ? 'bg-[#C9982A]' : 'bg-navy-950'}`} />
                      <div className="min-w-0">
                        <Link href={href}>
                          <h2 className="text-sm font-semibold text-navy-950 leading-snug group-hover:text-navy-700 transition-colors">{article.title}</h2>
                        </Link>
                        {article.excerpt && <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{article.excerpt}</p>}
                        {meta && <p className="text-xs text-slate-500 mt-1">{meta}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <svg className="w-4 h-4 text-slate-500 group-hover:text-navy-400 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
          <ArticlesPagination page={page} totalPages={totalPages} total={total} />
        </div>
      </section>
    </div>
  )
}
