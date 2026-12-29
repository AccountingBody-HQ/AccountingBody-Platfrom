import type { Metadata } from 'next'
import { canonicalMetadata } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { EthioTaxViewProvider } from '@/components/EthioTaxViewContext'

// page.tsx here is 'use client' and cannot export generateMetadata itself —
// this layout supplies canonical/og:url for that page and tells it which site it is shown on. No nested routes exist under
// this segment, so this layout's metadata governs this one page only.
export async function generateMetadata(): Promise<Metadata> {
  return { ...(await canonicalMetadata('/firms-freelancers/join')) }
}

// The request's view (EthioTax or Accounting Body) for the words of the page, so the HTML and the browser hold the same ones.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { isEthioTax } = await getRequestBrand()
  return <EthioTaxViewProvider isEthioTax={isEthioTax}>{children}</EthioTaxViewProvider>
}
