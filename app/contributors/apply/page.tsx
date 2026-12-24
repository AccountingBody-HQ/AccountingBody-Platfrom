// /contributors/apply — the contributor application (CN-1; D646, D672, D673;
// A1-2: one form for a student, a professional or a freelancer). Accounting Body only for now (CN-4 later): on EthioTax the
// address forwards (308) to the home. The form itself is a client component;
// it sends to the same application route as the professional join form.
import type { Metadata } from 'next'
import { permanentRedirect } from 'next/navigation'
import { ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { PageHeader } from '@/components/page/PageHeader'
import ContributorApplyForm from '@/components/ContributorApplyForm'

// The 308 on EthioTax needs a dynamic page.
export const dynamic = 'force-dynamic'

const TITLE = 'Apply to the Contributor Network'
const INTRO = 'Help us research and explain tax, payroll, accounting and employment rules in your country. We read every application and reply by email.'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: TITLE,
    description: INTRO,
    ...ownerCanonical('accountingbody', '/contributors/apply'),
  }
}

export default async function StudentApplyPage() {
  const { isEthioTax } = await getRequestBrand()
  if (isEthioTax) permanentRedirect('/')
  return (
    <div>
      <PageHeader
        kind="hub"
        isEthioTax={false}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Contributor Network', href: '/contributors' }, { label: 'Apply' }]}
        eyebrow="Contributor Network"
        title={TITLE}
        intro={INTRO}
      />
      <section className="section bg-slate-50">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <ContributorApplyForm />
        </div>
      </section>
    </div>
  )
}
