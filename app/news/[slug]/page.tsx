// /news/<slug> — one news item (release D1b; Accounting Body only). A withdrawn item keeps its address, its title and the
// reason, and is kept out of search engines. Unknown or a draft → not found. A failed read is an error page. No device
// storage, nothing of a visitor is read; sources open with rel="noopener noreferrer".
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { NewsBody, NewsList } from '@/components/news/News'
import { PageHeader } from '@/components/page/PageHeader'
import StructuredData from '@/components/StructuredData'
import { getRequestBrand } from '@/lib/brand-server'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { plannedDay } from '@/lib/course-planned-html'
import { NEWS_HUB, newsPath, readNews, readNewsItem } from '@/lib/news-public'
import { NEWS_WORDING as W } from '@/lib/news-wording'
import { breadcrumbSchema, newsArticleSchema } from '@/lib/structured-data'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  if ((await getRequestBrand()).isEthioTax) return {}
  const item = (await readNews('ab')).list.find(n => n.slug === slug)
  if (!item) return {}
  return { title: item.title, ...(item.summary ? { description: item.summary } : {}), ...ownerCanonical('accountingbody', newsPath(slug)), ...(item.withdrawn ? { robots: { index: false, follow: true } } : {}) }
}

export default async function NewsItemPage({ params }: Params) {
  const { slug } = await params
  if ((await getRequestBrand()).isEthioTax) notFound()
  const { item, ok } = await readNewsItem('ab', slug)
  if (!ok) throw new Error('news page: the news read failed')
  if (!item) notFound()
  const url = ownerUrl('accountingbody', newsPath(slug)), last = item.corrections[item.corrections.length - 1]
  const more = (await readNews('ab')).list.filter(n => !n.withdrawn && n.slug !== slug).slice(0, 2)
  return (
    <div>
      {!item.withdrawn && (
        <StructuredData isEthioTax={false} data={[
          newsArticleSchema({ title: item.title, description: item.summary, url, published: item.publishedAt, modified: last?.on || item.publishedAt }),
          breadcrumbSchema([{ name: W.hub, url: ownerUrl('accountingbody', NEWS_HUB) }, { name: item.title, url }]),
        ]} />
      )}
      <PageHeader kind="detail" crumbs={[{ label: 'Home', href: '/' }, { label: W.hub, href: NEWS_HUB }, { label: item.title }]} eyebrow={item.withdrawn ? W.withdrawn : W.kind[item.kind]} title={item.title} intro={item.summary || undefined}
        facts={[W.published(plannedDay(item.publishedOn)), ...(last && plannedDay(last.on) && !item.withdrawn ? [W.corrected(plannedDay(last.on))] : [])]} />
      <section className="section bg-surface">
        <div className="container-site max-w-4xl">
          <NewsBody item={item} />
          {more.length > 0 && (
            <div className="mt-10">
              <h2 className="section-title mb-5">{W.more}</h2>
              <NewsList items={more} under />
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
