// /firms-freelancers/introduction-terms — a document a member of the network accepts, word for word (A1-2; D953).
import type { Metadata } from 'next'
import { canonicalMetadata } from '@/lib/canonical'
import NetworkTermsPage from '@/components/NetworkTermsPage'
import { INTRODUCTION_TERMS, termsAddress } from '@/lib/network-terms'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: INTRODUCTION_TERMS.title,
    description: `${INTRODUCTION_TERMS.title}. Version ${INTRODUCTION_TERMS.version}, ${INTRODUCTION_TERMS.date}.`,
    ...(await canonicalMetadata(termsAddress(INTRODUCTION_TERMS))),
  }
}

export default function Page() {
  return <NetworkTermsPage doc={INTRODUCTION_TERMS} />
}
