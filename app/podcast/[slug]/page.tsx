// /podcast/<slug> — one episode (release C4; Accounting Body only): its player, its show notes and its transcript. Unknown or
// taken off → not found. A failed read is an error page. No device storage, nothing of a visitor is read; the sound is asked
// for at our own store only when somebody presses play.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page/PageHeader'
import { EpisodeBody, EpisodeList, OwnApp, aboutOf, dayOf } from '@/components/podcast/Podcast'
import StructuredData from '@/components/StructuredData'
import { getRequestBrand } from '@/lib/brand-server'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { PODCAST_HUB, clockOf, episodePath } from '@/lib/podcast/episode'
import { readEpisode, readEpisodes } from '@/lib/podcast/public'
import { PODCAST_WORDING as W } from '@/lib/podcast/wording'
import { breadcrumbSchema, episodeSchema } from '@/lib/structured-data'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  if ((await getRequestBrand()).isEthioTax) return {}
  const episode = (await readEpisodes()).list.find(e => e.slug === slug)
  return episode ? { title: episode.title, description: aboutOf(episode.notes).slice(0, 200), ...ownerCanonical('accountingbody', episodePath(slug)) } : {}
}

export default async function EpisodePage({ params }: Params) {
  const { slug } = await params
  if ((await getRequestBrand()).isEthioTax) notFound()
  const { episode, ok } = await readEpisode(slug)
  if (!ok) throw new Error('podcast page: the podcast read failed')
  if (!episode) notFound()
  const url = ownerUrl('accountingbody', episodePath(slug)), more = (await readEpisodes()).list.filter(e => e.slug !== slug).slice(0, 2)
  return (
    <div>
      <StructuredData isEthioTax={false} data={[episodeSchema({ title: episode.title, description: aboutOf(episode.notes), url, sound: episode.sound, seconds: episode.seconds, published: episode.publishedAt }), breadcrumbSchema([{ name: 'Home', url: ownerUrl('accountingbody', '/') }, { name: W.hub, url: ownerUrl('accountingbody', PODCAST_HUB) }, { name: episode.title, url }])]} />
      <PageHeader kind="detail" crumbs={[{ label: 'Home', href: '/' }, { label: W.hub, href: PODCAST_HUB }, { label: episode.title }]} eyebrow={W.episode} title={episode.title} facts={[W.published(dayOf(episode.publishedAt)), W.length(clockOf(episode.seconds)), ...(episode.season ? [W.season(episode.season)] : [])]} />
      <section className="section bg-surface">
        <div className="container-site max-w-4xl space-y-8">
          <EpisodeBody episode={episode} />
          <OwnApp />
          {more.length > 0 && (
            <div>
              <h2 className="section-title mb-5">{W.more}</h2>
              <EpisodeList episodes={more} under />
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
