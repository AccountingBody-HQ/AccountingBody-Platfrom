// /firms-freelancers/membership-terms — a document a member of the network accepts, word for word (A1-2; D953).
import type { Metadata } from 'next'
import { canonicalMetadata } from '@/lib/canonical'
import NetworkTermsPage from '@/components/NetworkTermsPage'
import { MEMBERSHIP_TERMS, termsAddress } from '@/lib/network-terms'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: MEMBERSHIP_TERMS.title,
    description: `${MEMBERSHIP_TERMS.title}. Version ${MEMBERSHIP_TERMS.version}, ${MEMBERSHIP_TERMS.date}.`,
    ...(await canonicalMetadata(termsAddress(MEMBERSHIP_TERMS))),
  }
}

export default function Page() {
  return <NetworkTermsPage doc={MEMBERSHIP_TERMS} />
}
