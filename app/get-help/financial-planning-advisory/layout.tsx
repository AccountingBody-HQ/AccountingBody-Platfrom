import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Financial Planning & Advisory | EthioTax',
  description: 'Personal and business financial planning for the Ethiopian community. EthioTax helps you build a secure financial future with expert advisory services.',
  alternates: { canonical: 'https://ethiotax.com/get-help/financial-planning-advisory' },
  openGraph: {
    title: 'Financial Planning & Advisory | EthioTax',
    description: 'Personal and business financial planning for the Ethiopian community. EthioTax helps you build a secure financial future with expert advisory services.',
    url: 'https://ethiotax.com/get-help/financial-planning-advisory',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/get-help/financial-planning-advisory')
  return <>{children}</>
}
