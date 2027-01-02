// /news/corrections — the public list of corrections (release D1b; Accounting Body only): every change made to a published
// item, the newest first. It exists from the first item on, also when that item was withdrawn. No device storage, nothing of a visitor is read.
import type { Metadata } from 'next'
import Link from '@/components/QuietLink'
import { notFound } from 'next/navigation'
import { Corrections } from '@/components/news/News'
import { PageHeader } from '@/components/page/PageHeader'
import { getRequestBrand } from '@/lib/brand-server'
import { ownerCanonical } from '@/lib/canonical'
import { NEWS_CORRECTIONS, NEWS_HUB, newsPath, readNews } from '@/lib/news-public'
import { NEWS_WORDING as W } from '@/lib/news-wording'

export const dynamic = 'force-dynamic'

/** Nothing of this section on EthioTax, where the page answers "not found". */
export async function generateMetadata(): Promise<Metadata> {
  return (await getRequestBrand()).isEthioTax ? {} : { title: `${W.correctionsTitle} | ${W.hub}`, description: W.correctionsIntro, ...ownerCanonical('accountingbody', NEWS_CORRECTIONS) }
}

export default async function NewsCorrectionsPage() {
  if ((await getRequestBrand()).isEthioTax) notFound()
  const { list, ok } = await readNews('ab')
  if (!ok) throw new Error('news corrections page: the news read failed')
  if (list.length === 0) notFound()
  const all = list.flatMap(n => [...n.corrections].reverse().map(c => ({ item: n, c }))).sort((a, b) => b.c.on.localeCompare(a.c.on))
  return (
    <div>
      <PageHeader kind="quiet" crumbs={[{ label: 'Home', href: '/' }, { label: W.hub, href: NEWS_HUB }, { label: W.correctionsTitle }]} eyebrow={W.eyebrow} title={W.correctionsTitle} intro={W.correctionsIntro} />
      <section className="section bg-surface">
        <div className="container-site max-w-3xl">
          {all.length === 0 ? <p className="text-slate-700">{W.correctionsNone}</p> : (
            <ul className="space-y-4">
              {all.map(({ item, c }, i) => (
                <li key={i} className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5">
                  <h2 className="font-display text-lg text-navy-950"><Link href={newsPath(item.slug)} className="hover:underline underline-offset-4">{item.title}</Link></h2>
                  {item.withdrawn && <p className="text-xs font-semibold text-gold-700">{W.withdrawn}</p>}
                  <div className="mt-2"><Corrections items={[c]} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
