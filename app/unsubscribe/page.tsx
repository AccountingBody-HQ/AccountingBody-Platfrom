// app/unsubscribe/page.tsx
// PRIV-1: leave the newsletter. With a link from one of our e-mails the page
// only checks the link's signature on the server; it reads and writes no
// database row when it is opened. The change happens only when the visitor
// presses the button (POST /api/unsubscribe).
import type { Metadata } from 'next'
import { choicesUrl, verifyUnsubscribeToken } from '@/lib/newsletter-tokens'
import { getRequestBrand } from '@/lib/brand-server'
import UnsubscribeForms, { type UnsubscribeMode } from './UnsubscribeForms'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

export const metadata: Metadata = {
  title: 'Unsubscribe',
  robots: { index: false, follow: false },
}

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { token } = await searchParams
  const raw = typeof token === 'string' ? token : ''
  const claim = raw ? await verifyUnsubscribeToken(raw) : null
  const mode: UnsubscribeMode = !raw ? 'request' : claim ? 'link' : 'bad-link'
  // MK1: who holds the link to leave may also stay and choose; only the address inside this site is taken from the link.
  const own = claim ? new URL(await choicesUrl(claim.id, claim.platform)) : null
  const choices = own ? own.pathname + own.search : ''
  const { isEthioTax } = await getRequestBrand()
  return <UnsubscribeForms mode={mode} token={mode === 'link' ? raw : ''} isEthioTax={isEthioTax} choices={choices} />
}
