import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: { absolute: 'About EthioTax | Accounting & Tax for the Ethiopian Community' },
  description: 'EthioTax is the platform for the Ethiopian community on accounting, tax and finance: knowledge, free study material, jobs, introductions to independent professionals, and payroll, Employer of Record and company formation in Ethiopia.',
  alternates: { canonical: 'https://ethiotax.com/about-ethiotax' },
  openGraph: {
    title: { absolute: 'About EthioTax | Accounting & Tax for the Ethiopian Community' },
    description: 'EthioTax is the platform for the Ethiopian community on accounting, tax and finance: knowledge, free study material, jobs, introductions to independent professionals, and payroll, Employer of Record and company formation in Ethiopia.',
    url: 'https://ethiotax.com/about-ethiotax',
    siteName: 'EthioTax',
    locale: 'en_GB',
    type: 'website',
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
