import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Accounting & Bookkeeping | EthioTax',
  description: 'Ask EthioTax for an introduction to an independent accountant or bookkeeper for your books, annual accounts and management reports.',
  alternates: { canonical: 'https://ethiotax.com/get-help/accounting-bookkeeping' },
  openGraph: {
    title: 'Accounting & Bookkeeping | EthioTax',
    description: 'Ask EthioTax for an introduction to an independent accountant or bookkeeper for your books, annual accounts and management reports.',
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
