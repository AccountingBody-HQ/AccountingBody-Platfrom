import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Payroll and Employer of Record in Ethiopia | EthioTax',
  description: 'Payroll and Employer of Record in Ethiopia, run by EthioTax through our own entity there: income tax withholding, pension contributions, payslips and declarations.',
  alternates: { canonical: 'https://ethiotax.com/get-help/payroll-services' },
  openGraph: {
    title: 'Payroll and Employer of Record in Ethiopia | EthioTax',
    description: 'Payroll and Employer of Record in Ethiopia, run by EthioTax through our own entity there: income tax withholding, pension contributions, payslips and declarations.',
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
