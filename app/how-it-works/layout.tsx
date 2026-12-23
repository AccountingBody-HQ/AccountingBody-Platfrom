import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'How It Works',
  description: 'How EthioTax works: a free introduction to an independent accountant, tax adviser or auditor, and payroll, Employer of Record and company formation in Ethiopia delivered by us.',
  alternates: { canonical: 'https://ethiotax.com/how-it-works' },
  openGraph: {
    title: 'How It Works',
    description: 'How EthioTax works: a free introduction to an independent accountant, tax adviser or auditor, and payroll, Employer of Record and company formation in Ethiopia delivered by us.',
    url: 'https://ethiotax.com/how-it-works',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/how-it-works')
  return <>{children}</>
}
