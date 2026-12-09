import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Payroll Services | EthioTax',
  description: 'Reliable payroll services for Ethiopian businesses. EthioTax manages your payroll accurately and on time so you can focus on running your business.',
  alternates: { canonical: 'https://ethiotax.com/get-help/payroll-services' },
  openGraph: {
    title: 'Payroll Services | EthioTax',
    description: 'Reliable payroll services for Ethiopian businesses. EthioTax manages your payroll accurately and on time so you can focus on running your business.',
    url: 'https://ethiotax.com/get-help/payroll-services',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/get-help/payroll-services')
  return <>{children}</>
}
