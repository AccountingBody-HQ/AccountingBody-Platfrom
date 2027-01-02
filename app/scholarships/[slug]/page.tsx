// /scholarships/<slug> — one scholarship (SC-3; D678, D686, D691, D709).
// Global content: its canonical is accountingbody.com on both hosts (D272).
// On EthioTax a listing that is not open to Ethiopian students forwards to the
// EthioTax directory (a temporary forward: a listing's eligibility can change).
// Not published or unknown → 404. A failed read is an error page, never a 404.
// SC-5c: a corrected address part forwards for good to the listing's address now.
// No device storage, no personal data; official links open with rel="noopener".
import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import { ownerCanonical, ownerUrl } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { PageHeader } from '@/components/page/PageHeader'
import { ScholarshipCard } from '@/components/scholarships/ScholarshipCard'
import StructuredData from '@/components/StructuredData'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'
import type { Scholarship } from '@/lib/scholarships-rules'
import {
  ETHIOPIA, FIELD_LABEL, FUNDING_LABEL, KIND_LABEL, LEVEL_LABEL, REGION_IN_SENTENCE, REGION_LABEL, SCHOLARSHIPS_HUB,
  byRegion, countryName, datesLine, factChips, forBrand, isOpenTo, listingPath, londonToday, longDate, movedListing, readPublishedScholarships,
  regionPath, sortForVisitors,
} from '@/lib/scholarships-public'
import { siteTexts } from '@/lib/et-wording'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }

async function findListing(slug: string): Promise<Scholarship | null> {
  const { list, ok } = await readPublishedScholarships()
  // A failed read must not answer "not found" (search engines would drop the page).
  if (!ok) throw new Error('scholarship page: the scholarships read failed')
  return list.find(s => s.slug === slug) ?? null
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const { list } = await readPublishedScholarships()
  const s = list.find(x => x.slug === slug)
  if (!s) return {}
  return {
    title: `${s.title} | Scholarships`,
    description: s.summary.slice(0, 300),
    ...ownerCanonical('accountingbody', listingPath(s.slug)),
  }
}

/** The text as paragraphs (blank lines split them). */
function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map((p, i) => (
        <p key={i} className="text-slate-700 text-[15.5px] leading-relaxed mb-3 last:mb-0">{p}</p>
      ))}
    </>
  )
}

function ExternalIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 01-1 1H6a1 1 0 01-1-1V8a1 1 0 011-1h4" />
    </svg>
  )
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 md:p-8">
      <h2 id={id} className="font-display text-xl text-navy-950 mb-4">{title}</h2>
      {children}
    </section>
  )
}

/** The day the facts were last checked: the listing's check time (London date), else the newest source date. */
function checkedOn(s: Scholarship): string | null {
  if (s.lastCheckedAt) {
    const d = new Date(s.lastCheckedAt)
    if (!Number.isNaN(d.getTime())) return londonToday(d)
  }
  const dates = s.sources.map(x => x.readOn).filter(Boolean).sort()
  return dates.length > 0 ? dates[dates.length - 1] : null
}

const MAIN = 'inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 hover:text-navy-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2'
const SECOND = 'inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg text-sm font-semibold border border-slate-300 text-navy-950 hover:border-navy-400 hover:text-navy-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2'

export default async function ScholarshipPage({ params }: Params) {
  const { slug } = await params
  const { isEthioTax } = await getRequestBrand()
  const s = siteTexts(await findListing(slug), isEthioTax)
  if (!s) {
    // SC-5c: an address part that was corrected (the read worked, or findListing would have thrown).
    const moved = movedListing(slug, (await readPublishedScholarships()).list)
    if (moved) permanentRedirect(listingPath(moved))
    notFound()
  }
  // D686: EthioTax shows only listings open to Ethiopian students.
  if (isEthioTax && !isOpenTo(s, ETHIOPIA)) redirect(SCHOLARSHIPS_HUB)

  const today = londonToday()
  const dates = datesLine(s, today)
  const checked = checkedOn(s)
  const pageUrl = ownerUrl('accountingbody', listingPath(s.slug))
  const { list } = siteTexts(await readPublishedScholarships(), isEthioTax)
  const more = sortForVisitors(byRegion(forBrand(list, isEthioTax), s.destinationRegion).filter(x => x.slug !== s.slug), today).slice(0, 3)
  const eligibleNames = s.eligibleCountries.map(countryName).sort((a, b) => a.localeCompare(b, 'en-GB'))
  const destinations = s.destinationCountries.map(countryName).sort((a, b) => a.localeCompare(b, 'en-GB'))
  const facts: { label: string; value: string }[] = [
    { label: 'Provider', value: s.provider },
    { label: s.destinationCountries.length > 1 ? 'Study in (countries)' : 'Study in', value: destinations.length > 6 ? `${REGION_LABEL[s.destinationRegion]} (${destinations.length} countries)` : destinations.join(', ') },
    { label: 'Level', value: s.levels.map(l => LEVEL_LABEL[l]).join(', ') },
    { label: 'Funding', value: FUNDING_LABEL[s.funding] },
    { label: 'Subjects', value: s.fields.map(f => FIELD_LABEL[f]).join(', ') },
    { label: 'Type', value: KIND_LABEL[s.kind] },
  ]

  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[
        webPageSchema({ type: 'WebPage', name: s.title, description: s.summary, url: pageUrl }),
        breadcrumbSchema([
          { name: 'Scholarships', url: ownerUrl('accountingbody', SCHOLARSHIPS_HUB) },
          { name: REGION_LABEL[s.destinationRegion], url: ownerUrl('accountingbody', regionPath(s.destinationRegion)) },
          { name: s.title, url: pageUrl },
        ]),
      ]} />
      <PageHeader
        kind="detail"
        isEthioTax={isEthioTax}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Scholarships', href: SCHOLARSHIPS_HUB }, { label: REGION_LABEL[s.destinationRegion], href: regionPath(s.destinationRegion) }, { label: s.title }]}
        eyebrow={KIND_LABEL[s.kind]}
        title={s.title}
        intro={s.summary}
        facts={factChips(s)}
      />

      <section className="section bg-surface">
        <div className="container-site grid grid-cols-1 lg:grid-cols-[1fr_22rem] gap-6 lg:gap-8 items-start">
          <div className="space-y-6 min-w-0">
            {dates?.closed && (
              <div role="note" className="flex items-start gap-3 bg-slate-100 border border-slate-200 rounded-2xl px-5 py-4">
                <span className="mt-0.5 w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" aria-hidden="true" />
                <p className="text-sm text-slate-700"><strong className="font-semibold text-navy-950">{dates.text}.</strong> This page stays so you can prepare for the next round.</p>
              </div>
            )}

            {s.benefits && <Block id="pays" title="What it pays for"><Paragraphs text={s.benefits} /></Block>}

            <Block id="who" title="Who can apply">
              {s.eligibility && <Paragraphs text={s.eligibility} />}
              <div className="mt-4 pt-4 border-t border-slate-100 text-[15px] text-slate-700 leading-relaxed">
                {s.eligibleAll
                  ? <p><strong className="font-semibold text-navy-950">Open to students from every country.</strong></p>
                  : eligibleNames.length > 0
                    ? (
                      <details className="group">
                        <summary className="cursor-pointer font-semibold text-navy-900 hover:text-navy-950 list-none [&::-webkit-details-marker]:hidden">
                          <span className="underline underline-offset-2">Open to citizens of {eligibleNames.length} {eligibleNames.length === 1 ? 'country' : 'countries'}</span>
                          <span className="ml-1 text-slate-500 font-normal group-open:hidden">(show the list)</span>
                        </summary>
                        <p className="mt-3 text-sm text-slate-600 leading-relaxed">{eligibleNames.join(', ')}</p>
                      </details>
                    )
                    : null}
                {s.eligibilityNote && <p className="mt-2 text-sm text-slate-600">{s.eligibilityNote}</p>}
              </div>
            </Block>

            {s.howToApply && <Block id="how" title="How to apply"><Paragraphs text={s.howToApply} /></Block>}

            <Block id="dates" title="Dates">
              {dates && <p className={`font-semibold mb-2 ${dates.closed ? 'text-slate-600' : 'text-navy-950'}`}>{dates.text}</p>}
              {s.deadlineNote && <Paragraphs text={s.deadlineNote} />}
              {!dates && !s.deadlineNote && <p className="text-slate-700">See the official page for this round&apos;s dates.</p>}
            </Block>

            <section aria-labelledby="sources" className="px-1">
              <h2 id="sources" className="font-display text-lg text-navy-950 mb-2">Sources</h2>
              <p className="text-sm text-slate-600 mb-3">
                Information from the provider&apos;s official pages{checked ? `, checked ${longDate(checked)}` : ''}. Rules and dates can change: check the official page before you apply.
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-sm text-slate-600 marker:text-slate-500">
                {s.sources.map(src => (
                  <li key={src.url}>
                    <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-navy-700 underline underline-offset-2 hover:text-navy-950 break-words">{src.label}</a>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <aside className="lg:sticky lg:top-24 bg-white border border-slate-200 rounded-2xl shadow-sm p-6" aria-label="At a glance">
            <dl className="space-y-3 mb-6">
              {facts.map(f => (
                <div key={f.label}>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-gold-700">{f.label}</dt>
                  <dd className="text-sm text-slate-800 leading-snug">{f.value}</dd>
                </div>
              ))}
              {dates && (
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-gold-700">Dates</dt>
                  <dd className={`text-sm leading-snug ${dates.closed ? 'text-slate-500' : 'text-slate-800'}`}>{dates.text}</dd>
                </div>
              )}
            </dl>
            {/* D467: the two buttons are the same width. */}
            <div className="grid grid-cols-1 gap-3">
              <a href={s.officialUrl} target="_blank" rel="noopener noreferrer" className={MAIN}>Official page <ExternalIcon /></a>
              {s.applyUrl && s.applyUrl !== s.officialUrl && (
                <a href={s.applyUrl} target="_blank" rel="noopener noreferrer" className={SECOND}>Application page <ExternalIcon /></a>
              )}
            </div>
            <p className="mt-4 text-xs text-slate-500 leading-relaxed">Applications are made on the provider&apos;s own site. We never charge and never ask you to sign up.</p>
          </aside>
        </div>
      </section>

      {more.length > 0 && (
        <section className="section bg-white border-t border-slate-100">
          <div className="container-site">
            <h2 className="section-title mb-6">More scholarships to study in {REGION_IN_SENTENCE[s.destinationRegion]}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {more.map(x => <ScholarshipCard key={x.slug} s={x} today={today} />)}
            </div>
            <Link href={regionPath(s.destinationRegion)} className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-navy-800 hover:text-navy-950 hover:gap-2.5 transition-all">
              See all scholarships to study in {REGION_IN_SENTENCE[s.destinationRegion]} →
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
