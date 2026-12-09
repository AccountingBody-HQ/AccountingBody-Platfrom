import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Audit & Assurance | EthioTax',
  description: 'Independent audit and assurance services for Ethiopian businesses. EthioTax delivers thorough, professional audits that give you and your stakeholders confidence.',
  alternates: { canonical: 'https://ethiotax.com/get-help/audit-assurance' },
  openGraph: {
    title: 'Audit & Assurance | EthioTax',
    description: 'Independent audit and assurance services for Ethiopian businesses. EthioTax delivers thorough, professional audits that give you and your stakeholders confidence.',
    url: 'https://ethiotax.com/get-help/audit-assurance',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

// EthioTax-only page: on Accounting Body the address forwards (BL-1, D458).
export default async function Layout({ children }: { children: React.ReactNode }) {
  await forwardOnAccountingBody('/get-help/audit-assurance')
  return <>{children}</>
}
