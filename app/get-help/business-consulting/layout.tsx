import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Business Consulting | EthioTax',
  description: 'Ask EthioTax for an introduction to an independent business adviser for business plans, financial models and strategy, for Ethiopian entrepreneurs and businesses.',
  alternates: { canonical: 'https://ethiotax.com/get-help/business-consulting' },
  openGraph: {
    title: 'Business Consulting | EthioTax',
    description: 'Ask EthioTax for an introduction to an independent business adviser for business plans, financial models and strategy, for Ethiopian entrepreneurs and businesses.',
    url: 'https://ethiotax.com/get-help/business-consulting',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/get-help/business-consulting')
  return <>{children}</>
}
