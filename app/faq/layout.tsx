import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Frequently Asked Questions',
  description: 'Got questions about EthioTax? Find answers to the most common questions about our accounting, tax and business consulting services for the Ethiopian community.',
  alternates: { canonical: 'https://ethiotax.com/faq' },
  openGraph: {
    title: 'Frequently Asked Questions',
    description: 'Got questions about EthioTax? Find answers to the most common questions about our accounting, tax and business consulting services for the Ethiopian community.',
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
