// /scholarships — the scholarships directory (SC-3; D678, D686, D691, D709).
// Both brands from this one file (brand from the request): Accounting Body lists
// every published scholarship; EthioTax lists those open to Ethiopian students
// and is an EthioTax page in its own right (its canonical is ethiotax.com,
// D394). Filters are plain GET values read on the server. No device storage,
// no sign-up, no personal data.
import type { Metadata } from 'next'
import { permanentRedirect } from 'next/navigation'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { PageHeader } from '@/components/page/PageHeader'
import { ScholarshipsDirectory } from '@/components/scholarships/ScholarshipsDirectory'
import StructuredData from '@/components/StructuredData'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'
import { SCHOLARSHIP_REGIONS } from '@/lib/scholarships-rules'
import {
  SCHOLARSHIPS_HUB, applyHubFilters, byRegion, forBrand, listHref, londonToday, parseHubFilters, parsePage, readPublishedScholarships,
  regionPath, sortForVisitors,
} from '@/lib/scholarships-public'
import { siteTexts } from '@/lib/et-wording'

export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const AB_INTRO = 'Funded places to study abroad, written from official sources only. Free to use, with no sign-up.'
const ET_INTRO = 'Scholarships open to Ethiopian students, written from official sources only. Free to use, with no sign-up.'

export async function generateMetadata(): Promise<Metadata> {
  const { isEthioTax } = await getRequestBrand()
  const { list, ok } = await readPublishedScholarships()
  const empty = !ok || forBrand(list, isEthioTax).length === 0
  return {
    title: isEthioTax ? 'Scholarships for Ethiopian Students' : 'Scholarships',
    description: isEthioTax ? ET_INTRO : AB_INTRO,
    ...ownerCanonical(isEthioTax ? 'ethiotax' : 'accountingbody', SCHOLARSHIPS_HUB),
    // A directory with nothing to show is kept out of search results until it has listings.
    ...(empty ? { robots: { index: false, follow: true } } : {}),
  }
}

export default async function ScholarshipsPage({ searchParams }: Props) {
  const { isEthioTax } = await getRequestBrand()
  const sp = await searchParams
  const filters = parseHubFilters(sp, isEthioTax)
  // SC-5c: a destination is chosen with the pills, and its list lives at its own
  // address. An older ?destination= link goes there, keeping the other filters.
  if (filters.destination) permanentRedirect(listHref(regionPath(filters.destination), filters))
  const { list, ok } = siteTexts(await readPublishedScholarships(), isEthioTax)
  const today = londonToday()
  const all = sortForVisitors(forBrand(list, isEthioTax), today)
  const shown = applyHubFilters(all, filters)
  const regions = SCHOLARSHIP_REGIONS.filter(r => byRegion(all, r).length > 0)
  const pageUrl = ownerCanonical(isEthioTax ? 'ethiotax' : 'accountingbody', SCHOLARSHIPS_HUB).openGraph.url
  const title = isEthioTax ? 'Scholarships for Ethiopian Students' : 'Scholarships'

  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[
        webPageSchema({ type: 'CollectionPage', name: title, description: isEthioTax ? ET_INTRO : AB_INTRO, url: pageUrl }),
        breadcrumbSchema([
          { name: 'Home', url: ownerUrl(isEthioTax ? 'ethiotax' : 'accountingbody', '/') },
          { name: title, url: pageUrl },
        ]),
      ]} />
      <PageHeader
        kind="hub"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Study', href: '/study' }, { label: 'Scholarships' }]}
        eyebrow="Study abroad"
        title={title}
        intro={isEthioTax ? ET_INTRO : AB_INTRO}
      />
      <section className="section bg-surface">
        <div className="container-site">
          <ScholarshipsDirectory isEthioTax={isEthioTax} ok={ok} all={all} shown={shown} filters={filters} today={today}
            actionPath={SCHOLARSHIPS_HUB} regions={regions} page={parsePage(sp)} />
        </div>
      </section>
    </div>
  )
}
