// /podcast/feed.xml — the podcast's feed (release C4; Accounting Body only): what Spotify, YouTube and podcast apps read.
// While no episode stands there is no feed. A failed read is an error, never an empty show: an app would take every episode off.
import { getRequestBrand } from '@/lib/brand-server'
import { feedOf } from '@/lib/podcast/feed'
import { readEpisodes } from '@/lib/podcast/public'

export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  if ((await getRequestBrand()).isEthioTax) return new Response('Not found', { status: 404 })
  const { list, ok } = await readEpisodes()
  if (!ok) return new Response('The feed could not be read. Please try again later.', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '600' } })
  if (list.length === 0) return new Response('Not found', { status: 404 })
  return new Response(feedOf(list), { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=600' } })
}
