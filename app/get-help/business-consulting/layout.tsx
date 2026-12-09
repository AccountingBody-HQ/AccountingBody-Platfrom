import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Business Consulting | EthioTax',
  description: 'Strategic business consulting for Ethiopian entrepreneurs and businesses. EthioTax helps you plan, grow and succeed with expert guidance at every stage.',
  alternates: { canonical: 'https://ethiotax.com/get-help/business-consulting' },
  openGraph: {
    title: 'Business Consulting | EthioTax',
    description: 'Strategic business consulting for Ethiopian entrepreneurs and businesses. EthioTax helps you plan, grow and succeed with expert guidance at every stage.',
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
