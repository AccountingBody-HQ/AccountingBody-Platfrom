// /news — News and analysis (releases D1b, D1c; Accounting Body only). While nothing was ever published the section does not
// exist: the page answers "not found". When every item was withdrawn it says that nothing stands here, because those items
// and the list of corrections lead to it. A failed read is an error page, never "not found". No device storage,
// nothing of a visitor is read.
import type { Metadata } from 'next'
import Link from '@/components/QuietLink'
import { notFound } from 'next/navigation'
import { NewsList } from '@/components/news/News'
import { PageHeader } from '@/components/page/PageHeader'
import StructuredData from '@/components/StructuredData'
import { getRequestBrand } from '@/lib/brand-server'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { NEWS_CORRECTIONS, NEWS_HUB, newsPath, readNews } from '@/lib/news-public'
import { NEWS_WORDING as W } from '@/lib/news-wording'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'

export const dynamic = 'force-dynamic'

/** Nothing of this section on EthioTax, where the page answers "not found". */
export async function generateMetadata(): Promise<Metadata> {
  return (await getRequestBrand()).isEthioTax ? {} : { title: W.hub, description: W.intro, ...ownerCanonical('accountingbody', NEWS_HUB) }
}

export default async function NewsPage() {
  if ((await getRequestBrand()).isEthioTax) notFound()
  const { list, ok } = await readNews('ab')
  if (!ok) throw new Error('news page: the news read failed')
  if (list.length === 0) notFound()
  const items = list.filter(n => !n.withdrawn), older = items.slice(60)
  const url = ownerUrl('accountingbody', NEWS_HUB)
  return (
    <div>
      <StructuredData isEthioTax={false} data={[webPageSchema({ type: 'CollectionPage', name: W.hub, description: W.intro, url }), breadcrumbSchema([{ name: 'Home', url: ownerUrl('accountingbody', '/') }, { name: W.hub, url }])]} />
      <PageHeader kind="hub" crumbs={[{ label: 'Home', href: '/' }, { label: W.hub }]} eyebrow={W.eyebrow} title={W.hub} intro={W.intro} />
      <section className="section bg-surface">
        <div className="container-site">
          {items.length === 0 ? <p className="text-slate-700">{W.none}</p> : <NewsList items={items.slice(0, 60)} />}
          {older.length > 0 && (
            <div className="mt-10">
              <h2 className="section-title mb-4">{W.older}</h2>
              <ul className="space-y-2 text-sm">{older.map(n => <li key={n.slug}><Link href={newsPath(n.slug)} className="font-medium text-navy-950 underline underline-offset-2">{n.title}</Link></li>)}</ul>
            </div>
          )}
          <p className="text-sm text-slate-600 mt-8">{W.closing} <Link href={NEWS_CORRECTIONS} className="font-medium text-navy-950 underline underline-offset-2">{W.correctionsLink}</Link></p>
        </div>
      </section>
    </div>
  )
}
