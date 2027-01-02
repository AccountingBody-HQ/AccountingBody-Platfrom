// /countries — the Country Guide hub (Wave 4, W4-1; D336, D630, D639, D652).
// An Accounting Body feature: it lists Accounting Body's countries
// (lib/countries.ts shownCountries). EthioTax, already the one-country
// platform, has no Country Guide: there the address forwards (308) to the
// EthioTax home. No database read, no device storage.
import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { ownerCanonical } from '@/lib/canonical'
import { permanentRedirect } from 'next/navigation'
import { getRequestBrand } from '@/lib/brand-server'
import { countryPreviewFacts, shownCountries } from '@/lib/countries'
import { PageHeader } from '@/components/page/PageHeader'
import StructuredData from '@/components/StructuredData'
import { itemListSchema, webPageSchema } from '@/lib/structured-data'

// The 308 on EthioTax needs a dynamic page.
export const dynamic = 'force-dynamic'

const HUB_INTRO = 'Jobs, payroll, tax, accounting and business help for each country, with the key facts and their sources.'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Country Guide',
    description: HUB_INTRO,
    ...ownerCanonical('accountingbody', '/countries'),
  }
}

export default async function CountriesPage() {
  const { isEthioTax } = await getRequestBrand()
  // D652: no Country Guide on EthioTax.
  if (isEthioTax) permanentRedirect('/')
  const countries = shownCountries()
  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[
        webPageSchema({ type: 'CollectionPage', name: 'Country Guide', description: HUB_INTRO, url: ownerCanonical('accountingbody', '/countries').openGraph.url }),
        itemListSchema(countries.map(c => ({ name: c.name, url: ownerCanonical(c.owner, `/countries/${c.slug}`).openGraph.url }))),
      ]} />

      <PageHeader
        kind="hub"
        isEthioTax={false}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Country Guide' }]}
        eyebrow="Countries"
        title="Country Guide"
        intro={HUB_INTRO}
      />

      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-2xl mb-10">
            <span className="eyebrow mb-3 block">Country guides</span>
            <h2 className="section-title mb-4">Choose a country</h2>
            <p className="text-slate-500 text-lg leading-relaxed">Each guide brings together jobs, payroll and professional services for the country, the key facts with their sources, and free study.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {countries.map(c => (
              <Link key={c.slug} href={`/countries/${c.slug}`}
                className="group flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8 hover:shadow-lg hover:-translate-y-0.5 hover:border-gold-400 transition-all duration-200">
                <span className="eyebrow mb-2 block">Country guide</span>
                <h3 className="font-display text-2xl text-navy-950 leading-snug mb-2">{c.name}</h3>
                <p className="text-sm text-slate-600 leading-relaxed mb-5">{c.intro}</p>
                <dl className="border-t border-slate-200 divide-y divide-slate-200 mb-6 flex-1">
                  {countryPreviewFacts(c).map(f => (
                    <div key={f.label} className="grid grid-cols-[7rem_1fr] gap-4 py-3">
                      <dt className="text-xs font-semibold uppercase tracking-wider text-gold-700 pt-0.5">{f.label}</dt>
                      <dd className="text-sm text-slate-700 leading-relaxed">{f.summary}</dd>
                    </div>
                  ))}
                </dl>
                <span className="flex items-center gap-1.5 text-sm font-semibold text-navy-800 group-hover:gap-2.5 transition-all">
                  Open the guide
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </span>
              </Link>
            ))}
            <div className="md:col-span-2 xl:col-span-3 flex flex-col justify-center rounded-2xl border border-dashed border-slate-300 p-6 md:p-8">
              <span className="eyebrow mb-2 block">Coming next</span>
              <p className="font-display text-xl text-navy-950 leading-snug mb-2">More countries will follow</p>
              <p className="text-sm text-slate-600 leading-relaxed">Each new guide is written from official sources, to the same standard as the ones here.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
