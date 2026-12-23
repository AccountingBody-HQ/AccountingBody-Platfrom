import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Financial Planning & Advisory | EthioTax',
  description: 'Ask EthioTax for an introduction to an independent accountant for budgets, cash flow forecasts and business funding plans. No investment, pension or insurance advice.',
  alternates: { canonical: 'https://ethiotax.com/get-help/financial-planning-advisory' },
  openGraph: {
    title: 'Financial Planning & Advisory | EthioTax',
    description: 'Ask EthioTax for an introduction to an independent accountant for budgets, cash flow forecasts and business funding plans. No investment, pension or insurance advice.',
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
