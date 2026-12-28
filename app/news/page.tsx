// /news — News and analysis (release D1b; Accounting Body only). While nothing is published the section does not exist: the
// page answers "not found" and nothing leads to it. A failed read is an error page, never "not found". No device storage,
// no personal data.
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { NewsList } from '@/components/news/News'
import { PageHeader } from '@/components/page/PageHeader'
import StructuredData from '@/components/StructuredData'
import { getRequestBrand } from '@/lib/brand-server'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { NEWS_CORRECTIONS, NEWS_HUB, readNews } from '@/lib/news-public'
import { NEWS_WORDING as W } from '@/lib/news-wording'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: W.hub, description: W.intro, ...ownerCanonical('accountingbody', NEWS_HUB) }

export default async function NewsPage() {
  if ((await getRequestBrand()).isEthioTax) notFound()
  const { list, ok } = await readNews('ab')
  if (!ok) throw new Error('news page: the news read failed')
  const items = list.filter(n => !n.withdrawn)
  if (items.length === 0) notFound()
  const url = ownerUrl('accountingbody', NEWS_HUB)
  return (
    <div>
      <StructuredData data={[webPageSchema({ type: 'CollectionPage', name: W.hub, description: W.intro, url }), breadcrumbSchema([{ name: 'Home', url: ownerUrl('accountingbody', '/') }, { name: W.hub, url }])]} />
      <PageHeader kind="hub" crumbs={[{ label: 'Home', href: '/' }, { label: W.hub }]} eyebrow={W.eyebrow} title={W.hub} intro={W.intro} />
      <section className="section bg-surface">
        <div className="container-site">
          <NewsList items={items.slice(0, 60)} />
          <p className="text-sm text-slate-600 mt-8">{W.closing} <Link href={NEWS_CORRECTIONS} className="font-medium text-navy-950 underline underline-offset-2">{W.correctionsLink}</Link></p>
        </div>
      </section>
    </div>
  )
}
