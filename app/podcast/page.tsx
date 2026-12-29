// /podcast — the podcast (release C4; Accounting Body only). While no episode stands the section does not exist: the page
// answers "not found". A failed read is an error page. No device storage, nothing of a visitor is read.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page/PageHeader'
import { EpisodeList, OwnApp } from '@/components/podcast/Podcast'
import StructuredData from '@/components/StructuredData'
import { getRequestBrand } from '@/lib/brand-server'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { PODCAST_FEED, PODCAST_HUB } from '@/lib/podcast/episode'
import { readEpisodes } from '@/lib/podcast/public'
import { PODCAST_WORDING as W } from '@/lib/podcast/wording'
import { breadcrumbSchema, podcastSchema } from '@/lib/structured-data'

export const dynamic = 'force-dynamic'

/** Nothing of this section on EthioTax, where the page answers "not found". */
export async function generateMetadata(): Promise<Metadata> {
  if ((await getRequestBrand()).isEthioTax) return {}
  const own = ownerCanonical('accountingbody', PODCAST_HUB)
  return { title: W.hub, description: W.intro, ...own, alternates: { ...own.alternates, types: { 'application/rss+xml': ownerUrl('accountingbody', PODCAST_FEED) } } }
}

export default async function PodcastPage() {
  if ((await getRequestBrand()).isEthioTax) notFound()
  const { list, ok } = await readEpisodes()
  if (!ok) throw new Error('podcast page: the podcast read failed')
  if (list.length === 0) notFound()
  return (
    <div>
      <StructuredData isEthioTax={false} data={[podcastSchema(), breadcrumbSchema([{ name: 'Home', url: ownerUrl('accountingbody', '/') }, { name: W.hub, url: ownerUrl('accountingbody', PODCAST_HUB) }])]} />
      <PageHeader kind="hub" crumbs={[{ label: 'Home', href: '/' }, { label: W.hub }]} eyebrow={W.eyebrow} title={W.hub} intro={W.intro} />
      <section className="section bg-surface">
        <div className="container-site max-w-4xl space-y-8">
          <EpisodeList episodes={list} />
          <OwnApp />
        </div>
      </section>
    </div>
  )
}
