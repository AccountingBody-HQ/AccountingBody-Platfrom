// /get-help/introduction-terms — the customer's Introduction Terms, word for word (the consent release): the
// document a customer confirms having read before asking to be introduced to a professional. Both sites.
// A fixed folder, so it is served before /get-help/[slug].
import type { Metadata } from 'next'
import { canonicalMetadata } from '@/lib/canonical'
import NetworkTermsPage from '@/components/NetworkTermsPage'
import { CUSTOMER_INTRODUCTION_TERMS, termsAddress } from '@/lib/network-terms'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: CUSTOMER_INTRODUCTION_TERMS.title,
    description: `${CUSTOMER_INTRODUCTION_TERMS.title}. Version ${CUSTOMER_INTRODUCTION_TERMS.version}, ${CUSTOMER_INTRODUCTION_TERMS.date}.`,
    ...(await canonicalMetadata(termsAddress(CUSTOMER_INTRODUCTION_TERMS))),
  }
}

export default function Page() {
  return <NetworkTermsPage doc={CUSTOMER_INTRODUCTION_TERMS} />
}
