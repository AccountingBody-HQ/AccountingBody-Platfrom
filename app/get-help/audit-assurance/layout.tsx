import type { Metadata } from 'next'
import { forwardOnAccountingBody } from '@/lib/ab-forward'

export const metadata: Metadata = {
  title: 'Audit & Assurance | EthioTax',
  description: 'Ask EthioTax for an introduction to an independent, registered audit firm for a statutory audit, an ETICPA-standard audit or an assurance report.',
  alternates: { canonical: 'https://ethiotax.com/get-help/audit-assurance' },
  openGraph: {
    title: 'Audit & Assurance | EthioTax',
    description: 'Ask EthioTax for an introduction to an independent, registered audit firm for a statutory audit, an ETICPA-standard audit or an assurance report.',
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
