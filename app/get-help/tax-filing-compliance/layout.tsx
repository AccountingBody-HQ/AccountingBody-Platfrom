import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Tax Filing & Compliance | EthioTax',
  description: 'Ask EthioTax for an introduction to an independent tax adviser for UK and international tax returns and cross-border tax questions.',
  alternates: { canonical: 'https://ethiotax.com/get-help/tax-filing-compliance' },
  openGraph: {
    title: 'Tax Filing & Compliance | EthioTax',
    description: 'Ask EthioTax for an introduction to an independent tax adviser for UK and international tax returns and cross-border tax questions.',
    url: 'https://ethiotax.com/get-help/tax-filing-compliance',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/get-help/tax-filing-compliance')
  return <>{children}</>
}
