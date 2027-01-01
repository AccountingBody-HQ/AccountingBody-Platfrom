import type { Metadata } from 'next'
import { headers } from 'next/headers'
import PostAJobClient from './PostAJobClient'
import { ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { brandText } from '@/lib/et-wording'
import { PageHeader } from '@/components/page/PageHeader'

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getRequestBrand()
  return {
    title: `Post a Job | ${brand.compactName} — Accounting & Finance Recruitment`,
    description: brandText(brand.isEthioTax, `Post your accounting or finance job vacancy on ${brand.compactName} for free. Reach thousands of qualified ACCA, CIMA, ICAEW and AAT professionals. Every listing is reviewed, usually within 24 hours.`),
    ...ownerCanonical('accountingbody', '/jobs/post-a-job'),
  }
}

export default async function PostAJobPage() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  return (
    <div className="min-h-screen bg-surface">
      {/* The PAGE STANDARD detail header (D460); free posting (D306, W2-1). */}
      <PageHeader
        kind="detail"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Jobs', href: '/jobs' }, { label: 'Post a Job' }]}
        eyebrow={`${isEthioTax ? 'EthioTax' : 'Accounting Body'} Recruitment`}
        title={isEthioTax ? 'Post a Job on EthioTax' : 'Post a Job'}
        intro={isEthioTax
          ? 'Reach the Ethiopian accounting and finance community worldwide. Posting is free.'
          : 'Reach thousands of qualified accounting and finance professionals. Posting is free.'}
        facts={['Free to post', 'Reviewed within 24 hours', 'Live for 60 days', 'First in the jobs list for 30 days']}
      />
      <PostAJobClient isEthioTax={isEthioTax} />
    </div>
  )
}
