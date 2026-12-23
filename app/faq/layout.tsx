import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Frequently Asked Questions',
  description: 'Answers to common questions about EthioTax: free introductions to independent accountants, tax advisers and auditors, and payroll, Employer of Record and company formation in Ethiopia.',
  alternates: { canonical: 'https://ethiotax.com/faq' },
  openGraph: {
    title: 'Frequently Asked Questions',
    description: 'Answers to common questions about EthioTax: free introductions to independent accountants, tax advisers and auditors, and payroll, Employer of Record and company formation in Ethiopia.',
    url: 'https://ethiotax.com/faq',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/faq')
  return <>{children}</>
}
