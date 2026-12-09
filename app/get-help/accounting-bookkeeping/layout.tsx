import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Accounting & Bookkeeping | EthioTax',
  description: 'Professional accounting and bookkeeping services tailored for Ethiopian businesses and individuals. Stay compliant and in control of your finances with EthioTax.',
  alternates: { canonical: 'https://ethiotax.com/get-help/accounting-bookkeeping' },
  openGraph: {
    title: 'Accounting & Bookkeeping | EthioTax',
    description: 'Professional accounting and bookkeeping services tailored for Ethiopian businesses and individuals. Stay compliant and in control of your finances with EthioTax.',
    url: 'https://ethiotax.com/get-help/accounting-bookkeeping',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/get-help/accounting-bookkeeping')
  return <>{children}</>
}
