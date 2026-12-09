import type { Metadata } from 'next'
import { headers } from 'next/headers'
import ServicePageClient from '../_service-page-client'
import { canonicalMetadata } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { abServiceMetadata } from '../_services-data'

// Accounting Body's service pages carry their own title and description
// (BL-1, D459). The EthioTax view, and any unknown slug, keep only the
// canonical/og:url as before.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const base = await canonicalMetadata(`/get-help/${slug}`)
  const { isEthioTax } = await getRequestBrand()
  if (!isEthioTax) {
    const own = abServiceMetadata(slug, base.openGraph.url)
    if (own) return own
  }
  return { ...base }
}

export default async function GetHelpSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  return <ServicePageClient params={{ slug }} isEthioTax={isEthioTax} />
}
