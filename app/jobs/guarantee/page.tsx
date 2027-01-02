import Link from '@/components/QuietLink'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import { ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { PageHeader } from '@/components/page/PageHeader'

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getRequestBrand()
  return {
    title: `Our Guarantee | ${name} Recruitment`,
    description: 'Every permanent placement carries a 90-day replacement guarantee. If it does not work out, we conduct a replacement search at no additional cost.',
    ...ownerCanonical('accountingbody', '/jobs/guarantee'),
  }
}

export default async function GuaranteePage() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const brand = isEthioTax ? '#1A4731' : '#0C1A3D'
  const platformName = isEthioTax ? 'EthioTax' : 'Accounting Body'

  return (
    <div className="min-h-screen bg-surface">

      {/* HERO — PAGE STANDARD detail header (D453/D454) */}
      <PageHeader
        kind="detail"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Jobs', href: '/jobs' }, { label: 'Our Guarantee' }]}
        eyebrow={`${platformName} Recruitment`}
        title="90-day replacement guarantee"
        intro="Every permanent placement we make carries a 90-day replacement guarantee. If it does not work out, we conduct a replacement search at no additional cost."
        facts={['90 days from the start date', 'All permanent placements', 'No additional fee']}
      />

      {/* CONTENT */}
      <section className="section-sm">
        <div className="container-site max-w-3xl space-y-6">

          {/* What it covers */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8">
            <h2 className="font-display text-xl text-navy-950 mb-4">What the guarantee covers</h2>
            <ul className="space-y-3">
              {[
                `If the placed candidate resigns or is dismissed within 90 days of their start date, we will conduct a replacement search at no additional fee.`,
                `The guarantee applies to all permanent placements made by ${platformName}.`,
                'The replacement search will be conducted within a reasonable timeframe and to the same brief as the original search.',
                'The guarantee is void if the role, responsibilities, or terms of employment change materially after placement.',
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-slate-600 text-sm leading-relaxed">
                  <svg className="w-5 h-5 text-gold-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* What it does not cover */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8">
            <h2 className="font-display text-xl text-navy-950 mb-4">What the guarantee does not cover</h2>
            <ul className="space-y-3">
              {[
                'Contract and freelance placements — the guarantee applies to permanent roles only.',
                'Situations where the employer has materially changed the role after the candidate started.',
                'Redundancy situations not related to candidate performance or suitability.',
                'Cases where the employer has not notified us within the 90-day period.',
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-3 text-slate-500 text-sm leading-relaxed">
                  <svg className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* How to claim */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8">
            <h2 className="font-display text-xl text-navy-950 mb-3">How to claim the guarantee</h2>
            <p className="text-slate-500 leading-relaxed mb-4">
              If a placement does not work out within the guarantee period, use our{' '}
              <Link href="/contact" className="text-navy-700 underline hover:text-gold-600">contact form</Link>{' '}
              to send us the placement details. We will respond within 2 working days and initiate the replacement search process.
            </p>
            <p className="text-xs text-slate-500">Full terms and conditions are provided in the Fee Agreement Letter issued before each placement search begins.</p>
          </div>

          {/* CTA */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8">
            <h2 className="font-display text-xl text-navy-950 mb-2">Ready to hire?</h2>
            <p className="text-slate-500 mb-6">Submit a hiring brief and we will search our vetted candidate pool for the right match.</p>
            <div className="flex flex-col sm:flex-row gap-4">
              <Link href="/jobs/hire-talent"
                className="flex-1 text-center font-semibold h-11 flex items-center justify-center px-6 rounded-lg text-white transition-colors hover:opacity-90"
                style={{ background: brand }}>
                Submit a Hiring Brief
              </Link>
              <Link href="/jobs/find-work"
                className="flex-1 text-center font-semibold h-11 flex items-center justify-center px-6 rounded-lg transition-colors hover:opacity-80 border-2"
                style={{ background: '#fff', color: brand, borderColor: brand }}>
                Register as a Candidate
              </Link>
            </div>
          </div>

        </div>
      </section>
    </div>
  )
}
