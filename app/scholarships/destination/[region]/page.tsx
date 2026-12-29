// /scholarships/destination/<region> — the directory for one destination
// (SC-3; D678, D691, D709). Global content: canonical accountingbody.com on
// both hosts (D272). An unknown region → 404. A region with no listing for the
// brand forwards to the directory (temporary: listings arrive later; never an
// empty page, D679). A failed read shows a plain message, never a forward.
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { PageHeader } from '@/components/page/PageHeader'
import { ScholarshipsDirectory } from '@/components/scholarships/ScholarshipsDirectory'
import StructuredData from '@/components/StructuredData'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'
import { SCHOLARSHIP_REGIONS } from '@/lib/scholarships-rules'
import {
  REGION_IN_SENTENCE, REGION_LABEL, SCHOLARSHIPS_HUB, applyHubFilters, byRegion, forBrand, isRegion, londonToday, parseHubFilters,
  parsePage, readPublishedScholarships, regionPath, sortForVisitors,
} from '@/lib/scholarships-public'
import { siteTexts } from '@/lib/et-wording'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ region: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

const intro = (where: string) => `Scholarships and funded places to study in ${where}, written from official sources only. Free to use, with no sign-up.`

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { region } = await params
  if (!isRegion(region)) return {}
  return {
    title: `Scholarships to Study in ${REGION_IN_SENTENCE[region]}`,
    description: intro(REGION_IN_SENTENCE[region]),
    ...ownerCanonical('accountingbody', regionPath(region)),
  }
}

export default async function DestinationPage({ params, searchParams }: Props) {
  const { region } = await params
  if (!isRegion(region)) notFound()
  const { isEthioTax } = await getRequestBrand()
  const sp = await searchParams
  const { list, ok } = siteTexts(await readPublishedScholarships(), isEthioTax)
  const today = londonToday()
  const brandList = forBrand(list, isEthioTax)
  const all = sortForVisitors(byRegion(brandList, region), today)
  // The destination bar (SC-5c): every destination that has a listing for this brand.
  const regions = SCHOLARSHIP_REGIONS.filter(r => byRegion(brandList, r).length > 0)
  if (ok && all.length === 0) redirect(SCHOLARSHIPS_HUB)
  // The destination is fixed by the address.
  const filters = { ...parseHubFilters(sp, isEthioTax), destination: '' as const }
  const shown = applyHubFilters(all, filters)
  const where = REGION_IN_SENTENCE[region]
  const pageUrl = ownerUrl('accountingbody', regionPath(region))
  const title = `Scholarships to study in ${where}`

  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[
        webPageSchema({ type: 'CollectionPage', name: title, description: intro(where), url: pageUrl }),
        breadcrumbSchema([
          { name: 'Scholarships', url: ownerUrl('accountingbody', SCHOLARSHIPS_HUB) },
          { name: REGION_LABEL[region], url: pageUrl },
        ]),
      ]} />
      <PageHeader
        kind="hub"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Scholarships', href: SCHOLARSHIPS_HUB }, { label: REGION_LABEL[region] }]}
        eyebrow="Scholarships by destination"
        title={title}
        intro={intro(where)}
      />
      <section className="section bg-surface">
        <div className="container-site">
          <ScholarshipsDirectory isEthioTax={isEthioTax} ok={ok} all={all} shown={shown} filters={filters} today={today}
            actionPath={regionPath(region)} fixedRegion={region} regions={regions} page={parsePage(sp)} />
        </div>
      </section>
    </div>
  )
}
