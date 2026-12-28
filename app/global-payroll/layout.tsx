import type { Metadata } from 'next'
import { canonicalMetadata } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { EthioTaxViewProvider } from '@/components/EthioTaxViewContext'

// page.tsx here is 'use client' and cannot export generateMetadata itself —
// this layout exists solely to supply canonical/og:url for that page. It
// changes nothing about how the page renders. This layout also wraps
// app/global-payroll/[slug]/**, but that segment has its own layout.tsx
// defining its own `alternates`, which — per Next's metadata resolution
// (resolve-metadata.js: each segment's `alternates` fully replaces, never
// merges with, the parent's) — takes over for every /global-payroll/[slug]
// page. This layout's canonical only actually applies to /global-payroll
// itself.
export async function generateMetadata(): Promise<Metadata> {
  return { description: 'Payroll, Employer of Record and company set-up by Accounting Body, run in-country through our own entity. You deal with us directly.', ...(await canonicalMetadata('/global-payroll')) }
}

// The request's view (EthioTax or Accounting Body) for the words of the page, so the HTML and the browser hold the same ones.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { isEthioTax } = await getRequestBrand()
  return <EthioTaxViewProvider isEthioTax={isEthioTax}>{children}</EthioTaxViewProvider>
}
