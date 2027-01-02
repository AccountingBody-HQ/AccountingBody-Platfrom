import { headers } from 'next/headers'
import type { Metadata } from 'next'
import FreelancingPathwaysClient from './FreelancingPathwaysClient'
import { ownerCanonical } from '@/lib/canonical'
import { freelancingLinkWord } from '@/lib/freelancing-pathway'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title:       'Freelancing Pathways | Accounting & Finance',
    description: 'Explore freelancing as an accounting or finance professional. How freelancing works, what you need to start, and how to join our network of independent professionals.',
    ...ownerCanonical('accountingbody', '/freelancing-pathways'),
  }
}

export default async function FreelancingPathwaysPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> } = {}) {
  const headersList = await headers()
  const isEthioTax  = headersList.get('x-et-platform') === 'ethiotax'
  return <FreelancingPathwaysClient isEthioTax={isEthioTax} link={freelancingLinkWord(await searchParams)} />
}
