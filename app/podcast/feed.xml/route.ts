// /podcast/feed.xml — the way to the podcast's feed (release C4; P1Z: the feed itself stands in our store, where the protection
// against bots of this site does not turn podcast apps away; Accounting Body only). Before the first episode there is none.
import { getRequestBrand } from '@/lib/brand-server'
import { FEED_URL } from '@/lib/podcast/episode'
import { fetchEver } from '@/lib/podcast/public'

export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  if ((await getRequestBrand()).isEthioTax) return new Response('Not found', { status: 404 })
  const ever = await fetchEver().catch(() => null)
  if (ever === null) return new Response('The feed could not be read. Please try again later.', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '600' } })
  return ever ? new Response(null, { status: 307, headers: { Location: FEED_URL, 'Cache-Control': 'no-store' } }) : new Response('Not found', { status: 404 })
}
