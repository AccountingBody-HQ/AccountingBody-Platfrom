import type { Metadata } from 'next'
import { headers } from 'next/headers'
import HireTalentClient from './HireTalentClient'
import { ownerCanonical } from '@/lib/canonical'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Hire Talent | Accounting & Finance Recruitment',
    description: 'Tell us your hiring need. We find vetted accounting and finance professionals for permanent and contract roles. 90-day guarantee on every placement.',
    ...ownerCanonical('accountingbody', '/jobs/hire-talent'),
  }
}

export default async function HireTalentPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> } = {}) {
  const headersList = await headers(), { brief } = (await searchParams) ?? {}
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  return <HireTalentClient isEthioTax={isEthioTax} link={typeof brief === 'string' ? brief : null} />
}
