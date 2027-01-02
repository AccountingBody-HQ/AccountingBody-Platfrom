// /countries/<slug> — one country guide (Wave 4, W4-1; D336, D630, D639–D641).
// One template for every country, the same sections and depth (D336), wider
// than accounting (D643): jobs, payroll and employment (EOR), professional
// services, the invitation to join the local network, key facts with their
// sources, the local qualification route, the international qualifications
// (STEP 1, D678, D683), study resources, and the sources list. The facts
// live in lib/countries.ts (written once, each with its source; D335, D336).
// Brands (D652, D653): the Country Guide is global and Accounting Body's,
// Ethiopia included. On EthioTax (already the Ethiopia platform) every
// /countries address forwards (308) to the EthioTax home. A researched
// country that is not shown forwards to /countries. No device storage.
import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { COUNTRY_JOBS_SHOWN, countryInSentence, countryJobsHref, countrySources, findCountry, findShownCountry, type LocalRoute } from '@/lib/countries'
import { getShownExamBodies } from '@/lib/study-subjects'
import { joinNames } from '@/lib/qualification-links'
import { studyStyle } from '@/lib/study-styles'
import { loadFirstListingsPage, parseDirectJobsQuery } from '@/app/api/jobs/direct/load'
import { LISTINGS_PAGE_SIZE } from '@/app/jobs/listings/urlState'
import { formatJobLocation } from '@/app/jobs/listings/jobLocation'
import { formatSalary } from '@/lib/job-format'
import { decodeHtmlEntities } from '@/lib/html-entities'
import { PageHeader } from '@/components/page/PageHeader'
import { NETWORK_INVITATIONS, networkJoinHref } from '@/lib/network-invite'
import StructuredData from '@/components/StructuredData'
import { breadcrumbSchema, webPageSchema } from '@/lib/structured-data'
import { ScholarshipCard } from '@/components/scholarships/ScholarshipCard'
import { SCHOLARSHIPS_HUB, londonToday, openTo, readPublishedScholarships, sortForVisitors, studyIn } from '@/lib/scholarships-public'

// The 308s (EthioTax; an unshown country) need a dynamic page.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const country = findShownCountry(slug)
  if (!country) return {}
  return {
    title: `${country.name} Country Guide`,
    description: country.intro,
    ...ownerCanonical(country.owner, `/countries/${country.slug}`),
  }
}

type QualificationCard = { slug: string; name: string; fullName: string; line: string; accent: string; badgeBg: string; badgeText: string }

/** The international qualifications (D678, D683): every shown qualification of the admin list, whatever its market, on every country page (D525: one switch in admin adds it everywhere). ETICPA is Ethiopia's local route, not in this list (its study pages are EthioTax's, D653). */
async function qualificationCards(): Promise<QualificationCard[]> {
  const rows = await getShownExamBodies()
  return rows
    // The line under the full name: the qualification's stages (from the admin list), else its description.
    .map(b => ({ slug: b.slug, name: b.name, fullName: b.fullName, line: b.pathway.length > 0 ? b.pathway.join(' · ') : b.description, ...studyStyle(b.slug, b.colour) }))
}

/** The header links (D643, D644): at most four, one equal-width row, in the page's order. */
const JOBS_LINK = { label: 'Jobs', href: '#jobs' }
const PAYROLL_LINK = { label: 'Payroll & services', href: '#payroll' }
const NETWORK_LINK = { label: 'Join our network', href: '#network' }
const STUDY_LINK = { label: 'Study', href: '#study' }

function ArrowIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
    </svg>
  )
}

function SectionHead({ id, eyebrow, title, intro, light = false }: { id: string; eyebrow: string; title: string; intro?: string; light?: boolean }) {
  return (
    <div className="mb-8 max-w-2xl">
      <span className={`eyebrow mb-2 block${light ? ' text-gold-400' : ''}`}>{eyebrow}</span>
      <h2 id={id} className={`section-title scroll-mt-24 mb-3${light ? ' text-white' : ''}`}>{title}</h2>
      {intro && <p className={`text-base leading-relaxed ${light ? 'text-white/75' : 'text-slate-600'}`}>{intro}</p>}
    </div>
  )
}

type LinkCard = { title: string; text: string; href: string }

function ExternalIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 01-1 1H6a1 1 0 01-1-1V8a1 1 0 011-1h4" />
    </svg>
  )
}

/** The local qualification route cards (D678, D683): body badge, title, one line, the labelled details, the official site and the sources. */
function LocalRouteCards({ routes, studyShown }: { routes: LocalRoute[]; studyShown: ReadonlySet<string> }) {
  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 gap-5 ${routes.length % 3 === 0 ? 'lg:grid-cols-3' : ''}`}>
      {routes.map(r => (
        <article key={`${r.body} ${r.title}`} className="flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <span className="self-start text-xs font-bold px-2.5 py-1 rounded-md mb-3 bg-navy-950 text-white" translate="no">{r.body}</span>
          <h3 className="font-display text-lg text-navy-950 leading-snug mb-2">{r.title}</h3>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">{r.text}</p>
          <dl className="space-y-3 border-t border-slate-100 pt-4 mb-5 flex-1">
            {r.details.map(d => (
              <div key={d.label}>
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-gold-700">{d.label}</dt>
                <dd className="text-sm text-slate-700 leading-relaxed">{d.text}</dd>
              </div>
            ))}
          </dl>
          {/* D685: a qualification with a study home here links to it from this card (and is not repeated in International). */}
          {r.studySlug && studyShown.has(r.studySlug) && (
            <Link href={`/study/${r.studySlug}`}
              className="group self-start inline-flex items-center gap-1.5 text-sm font-semibold text-navy-950 hover:gap-2.5 transition-all mb-2">
              <span>Open the <span translate="no">{r.body}</span> home</span> <ArrowIcon />
            </Link>
          )}
          <a href={r.officialUrl} target="_blank" rel="noopener noreferrer"
            className="self-start inline-flex items-center gap-1.5 text-sm font-semibold text-navy-800 hover:text-navy-950 underline-offset-2 hover:underline">
            Official site <ExternalIcon />
          </a>
          <p className="mt-3 text-[12.5px] text-slate-500 leading-relaxed">
            Source:{' '}
            {r.sources.map((s, i) => (
              <span key={s.url}>
                {i > 0 && ' · '}
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-navy-700 underline underline-offset-2 hover:text-navy-950">{s.label}</a>
              </span>
            ))}
          </p>
        </article>
      ))}
    </div>
  )
}

function LinkCards({ cards, cols }: { cards: LinkCard[]; cols: 3 | 4 }) {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-5 ${cols === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
      {cards.map(l => (
        <Link key={l.href} href={l.href}
          className="group flex flex-col p-6 rounded-2xl border border-slate-200 bg-white shadow-sm hover:border-gold-400 hover:shadow-lg transition-all duration-200">
          <h3 className="font-display text-lg text-navy-950 mb-2 leading-snug">{l.title}</h3>
          <p className="text-sm text-slate-600 leading-relaxed flex-1 mb-4">{l.text}</p>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-navy-800 group-hover:gap-2.5 transition-all">Open <ArrowIcon /></span>
        </Link>
      ))}
    </div>
  )
}

/** SC-3: the section's one line, saying only what the lists below hold. */
function scholarshipsIntro(where: string, study: boolean, open: boolean): string {
  const what = study && open ? `Funded places to study in ${where}, and those open to students from ${where}.` : study ? `Funded places to study in ${where}.` : open ? `Scholarships open to students from ${where}.` : 'Funded places to study abroad.'
  return `${what} Official sources only, checked by our team; free, with no sign-up.`
}

/** SC-3: at most this many scholarship cards per list on a country page. */
const COUNTRY_SCHOLARSHIPS_SHOWN = 6

const SECOND_BUTTON = 'inline-flex items-center justify-center h-11 px-6 rounded-lg text-sm font-semibold border border-slate-300 text-navy-950 hover:border-navy-400 hover:text-navy-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2'
const MAIN_BUTTON = 'inline-flex items-center justify-center gap-2 h-11 px-6 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2'

export default async function CountryPage({ params }: Params) {
  const { slug } = await params
  const { isEthioTax } = await getRequestBrand()
  // D652: no Country Guide on EthioTax.
  if (isEthioTax) permanentRedirect('/')
  if (!findCountry(slug)) notFound()
  const country = findShownCountry(slug)
  // A researched country that is not shown forwards to the hub.
  if (!country) permanentRedirect('/countries')

  const platform = 'ab'
  const where = countryInSentence(country)
  // The jobs: the same bounded, cached first page as /jobs/listings for this
  // country (shared cache entry); never fails the page (null → no list).
  const jobsQuery = new URLSearchParams({ platform, location_country: country.jobsCountry, limit: String(LISTINGS_PAGE_SIZE), offset: '0' })
  const [allCards, loadedJobs, scholarships] = await Promise.all([
    qualificationCards(),
    loadFirstListingsPage(parseDirectJobsQuery(jobsQuery)),
    readPublishedScholarships(),
  ])
  // D685: one place per page — a shown qualification that is one of the country's own bodies sits in the local route only.
  const studyShown = new Set(allCards.map(c => c.slug))
  const localSlugs = new Set(country.localRoute.routes.map(r => r.studySlug).filter((x): x is string => Boolean(x) && studyShown.has(x as string)))
  const cards = allCards.filter(c => !localSlugs.has(c.slug))
  const localNames = allCards.filter(c => localSlugs.has(c.slug)).map(c => c.name)
  const jobs = (loadedJobs?.jobs ?? []).slice(0, COUNTRY_JOBS_SHOWN)
  const jobsTotal = loadedJobs?.total ?? null
  const jobsHref = countryJobsHref(country)
  const sources = countrySources(country)
  // SC-3 (D679, D709 (4)): scholarships to study here, and those open to students from here (never this country's own awards).
  const today = londonToday()
  const studyHere = sortForVisitors(studyIn(scholarships.list, country.code), today)
  const openHere = sortForVisitors(openTo(scholarships.list, country.code), today)

  // Payroll and employment (D643): the existing /global-payroll service pages; the quote is the payroll help page.
  const payrollCards: LinkCard[] = [
    { title: 'Employer of Record (EOR)', text: 'Hire without setting up a company: we are the legal employer, in-country, through our own entity.', href: '/global-payroll/eor-support' },
    { title: 'Payroll management', text: 'Payroll run by us in-country, with the statutory filings of the payroll we run.', href: '/global-payroll/global-payroll-management' },
    { title: 'Entity set-up', text: 'Register and set up a company when you are ready for your own presence.', href: '/global-payroll/entity-setup' },
  ]
  const payrollQuoteHref = '/get-help/payroll'
  // Professional services: Accounting Body's service pages, and Get Help.
  const serviceCards: LinkCard[] = [
    { title: 'Tax advice', text: 'An introduction to an independent tax adviser.', href: '/get-help/tax-advice' },
    { title: 'Bookkeeping', text: 'An introduction to an independent bookkeeper.', href: '/get-help/bookkeeping' },
    { title: 'Business advisory', text: 'An introduction to an independent business adviser.', href: '/get-help/business-advisory' },
    { title: 'Find an accountant', text: 'An introduction to an independent accountant.', href: '/get-help' },
  ]
  const studyCards: LinkCard[] = [
    { title: 'All study notes', text: 'Every qualification and subject, from first principles to exam level.', href: '/study' },
    { title: 'Practice questions', text: 'Short sets of questions on each topic, shuffled every time.', href: '/practice-questions' },
    { title: 'Mock exams', text: 'Full timed mock exams, marked as you finish.', href: '/mock-exams' },
  ]

  const pagePath = `/countries/${country.slug}`
  const pageUrl = ownerCanonical(country.owner, pagePath).openGraph.url
  const band = 'bg-navy-950'

  // D644/D645: jobs always lead; with none, one slim line takes the list's place (no large empty box).
  const hasJobs = jobs.length > 0
  const heroLinks = [JOBS_LINK, PAYROLL_LINK, NETWORK_LINK, STUDY_LINK]
  const jobsSection = (
    <section className="section bg-white">
      <div className="container-site">
        <SectionHead id="jobs" eyebrow="Jobs" title={`Jobs in ${where}`} intro="The newest accounting, finance, tax and payroll roles, updated through the day." />
          <div className="rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-200 shadow-sm">
            {jobs.map(job => {
              const salary = formatSalary(job)
              return (
                <Link key={job.id} href={`/jobs/${job.slug}`}
                  className="flex items-center justify-between gap-4 bg-white px-[18px] py-[14px] min-h-[64px] hover:bg-slate-50 transition-colors max-[520px]:flex-col max-[520px]:items-start max-[520px]:gap-[5px] max-[520px]:min-h-0">
                  <div className="min-w-0 flex-1 max-[520px]:self-stretch">
                    <p className="text-[15.5px] font-medium text-navy-950 truncate">{decodeHtmlEntities(job.title)}</p>
                    <p className="text-[13.5px] text-slate-500 truncate">{decodeHtmlEntities(job.company_name)} · {formatJobLocation(job.location_text, job.location_country)}</p>
                  </div>
                  <p className={`text-[14px] font-medium whitespace-nowrap shrink-0 tabular-nums min-w-[90px] text-right max-[520px]:min-w-0 max-[520px]:text-left ${salary ? 'text-gold-700' : 'text-slate-500'}`}>
                    {salary ?? 'Salary not listed'}
                  </p>
                </Link>
              )
            })}
          </div>
          <div className="mt-5 flex flex-col sm:flex-row gap-3">
            <Link href={jobsHref} className={MAIN_BUTTON}>
              {jobsTotal !== null && jobsTotal > 0 ? `See all ${jobsTotal.toLocaleString('en-GB')} jobs in ${where}` : `See all jobs in ${where}`}
              <ArrowIcon />
            </Link>
            <Link href="/jobs/post-a-job" className={SECOND_BUTTON}>
              Hiring? Post a job for free
            </Link>
          </div>
        </div>
      </section>
  )
  const jobsStrip = (
    <section className="section-sm bg-white">
      <div className="container-site">
        <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6 bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5">
          <div className="w-11 h-11 rounded-xl bg-navy-50 text-navy-700 flex items-center justify-center shrink-0" aria-hidden="true">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M20 7H4a1 1 0 00-1 1v10a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1zM16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" /></svg>
          </div>
          <div className="flex-1 min-w-0">
            <h2 id="jobs" className="font-display text-xl text-navy-950 leading-snug scroll-mt-24">No jobs listed in {where} right now</h2>
            <p className="text-sm text-slate-600">New roles arrive every day.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <Link href="/jobs/listings" className={MAIN_BUTTON}>Browse all jobs <ArrowIcon /></Link>
            <Link href="/jobs/post-a-job" className={SECOND_BUTTON}>Post a job for free</Link>
          </div>
        </div>
      </div>
    </section>
  )

  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[
        webPageSchema({ type: 'WebPage', name: `${country.name} Country Guide`, description: country.intro, url: pageUrl }),
        breadcrumbSchema([
          { name: 'Country Guide', url: ownerCanonical(country.owner, '/countries').openGraph.url },
          { name: country.name, url: pageUrl },
        ]),
      ]} />

      <PageHeader
        kind="hub"
        isEthioTax={false}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Country Guide', href: '/countries' }, { label: country.name }]}
        eyebrow="Country guide"
        title={country.name}
        intro={country.intro}
      >
        {/* D643–D645: four equal links in the page's order, Jobs first (gold); phone: two pairs (D467 symmetry). */}
        <nav aria-label={`In the ${country.name} guide`} className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl">
          {heroLinks.map((l, i) => (
            <a key={l.href} href={l.href}
              className={i === 0
                ? 'inline-flex items-center justify-center h-11 px-4 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 hover:text-navy-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950'
                : 'inline-flex items-center justify-center h-11 px-4 rounded-lg text-sm font-semibold border border-white/40 text-white hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400'}>
              {l.label}
            </a>
          ))}
        </nav>
      </PageHeader>

      {hasJobs ? jobsSection : jobsStrip}

      {/* PAYROLL AND EMPLOYMENT — EOR and payroll (D643) */}
      <section className="section bg-slate-50 border-t border-slate-100">
        <div className="container-site">
          <SectionHead id="payroll" eyebrow="Our own services" title="Payroll, Employer of Record and company set-up" intro="Employ staff, run payroll or set up your own company. We deliver these services ourselves, in-country, through our own entity." />
          <LinkCards cards={payrollCards} cols={3} />
          <Link href={payrollQuoteHref} className={`${MAIN_BUTTON} mt-6`}>Ask for a payroll quote <ArrowIcon /></Link>
        </div>
      </section>

      {/* PROFESSIONAL SERVICES */}
      <section className="section bg-white">
        <div className="container-site">
          <SectionHead id="services" eyebrow="Services" title="Find a professional" intro={`Need an accountant, tax adviser or business adviser in ${where}? Ask us for a free introduction to an independent professional.`} />
          <LinkCards cards={serviceCards} cols={4} />
        </div>
      </section>

      {/* JOIN THE LOCAL NETWORK — visually distinct (D643); the network runs behind the scenes */}
      <section className={`section ${band} relative overflow-hidden`}>
        <div className="absolute inset-0 pointer-events-none opacity-20" aria-hidden="true"
          style={{ background: 'radial-gradient(ellipse at 20% 0%, rgba(201,152,42,0.45) 0%, transparent 60%)' }} />
        <div className="container-site relative z-10">
          <SectionHead light id="network" eyebrow="Freelancing and local network" title={`Work with us in ${where}`} intro={`We are building a network of independent professionals in ${where}. Join it to be introduced to customers, to work with us on payroll, or to share your expertise.`} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {NETWORK_INVITATIONS.map(n => (
              <div key={n.key} className="flex flex-col rounded-2xl bg-white/[0.06] border border-white/15 p-6 md:p-7">
                <h3 className="font-display text-xl text-white leading-snug mb-2">{n.label}</h3>
                <p className="text-sm text-white/75 leading-relaxed flex-1 mb-6">{n.text}</p>
                <Link href={networkJoinHref(n.key, country.slug)}
                  className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 hover:text-navy-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950">
                  {n.action} <ArrowIcon />
                </Link>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-white/70">Every application is reviewed by our team. Joining is free. We do not promise work or income.</p>
        </div>
      </section>

      {/* KEY FACTS — evergreen only, each with its source (D336) */}
      <section className="section bg-white">
        <div className="container-site">
          <SectionHead id="key-facts" eyebrow="At a glance" title="Key facts" intro={`The bodies and standards behind accounting, audit and financial reporting in ${where}.`} />
          <dl className="bg-white border border-slate-200 rounded-2xl shadow-sm divide-y divide-slate-200">
            {country.facts.map(f => (
              <div key={f.label} className="grid grid-cols-1 md:grid-cols-[14rem_1fr] gap-2 md:gap-8 p-6 md:p-8">
                <dt className="text-xs font-semibold uppercase tracking-wider text-gold-700">{f.label}</dt>
                <dd>
                  <p className="text-slate-700 text-[15.5px] leading-relaxed">{f.text}</p>
                  <p className="mt-2 text-[13px] text-slate-500">
                    Source:{' '}
                    {f.sources.map((s, i) => (
                      <span key={s.url}>
                        {i > 0 && ' · '}
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-navy-700 underline underline-offset-2 hover:text-navy-950">{s.label}</a>
                      </span>
                    ))}
                  </p>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[13px] text-slate-500">Rules can change: check the source before you rely on a fact.</p>
        </div>
      </section>

      {/* LOCAL QUALIFICATION ROUTE — the country's own bodies, official sources only (D678, D683); the header's Study link lands here */}
      <section className="section bg-slate-50 border-t border-slate-100">
        <div className="container-site">
          <SectionHead id="study" eyebrow="Qualifications" title="Local qualification route" intro={country.localRoute.intro} />
          <LocalRouteCards routes={country.localRoute.routes} studyShown={studyShown} />
          <p className="mt-4 text-[13px] text-slate-500">Requirements can change: check the official site before you apply.</p>
        </div>
      </section>

      {/* INTERNATIONAL QUALIFICATIONS — every shown qualification of the admin list (D525, D678) */}
      {cards.length > 0 && (
        <section className="section bg-white">
          <div className="container-site">
            <SectionHead id="international-qualifications" eyebrow="International" title="International qualifications" intro={`Recognised around the world and open to candidates in many countries. Free study notes, practice questions and mock exams for each, with no sign-up.${localNames.length > 0 ? ` ${joinNames(localNames)} ${localNames.length > 1 ? 'are' : 'is'} in the local route above.` : ''}`} />
            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-5 ${cards.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
              {cards.map(q => (
                <Link key={q.slug} href={`/study/${q.slug}`}
                  className="group flex flex-col bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200">
                  <div className={`h-1.5 brand-accent-bar ${q.accent}`} />
                  <div className="p-6 flex flex-col flex-1">
                    <span className={`self-start text-xs font-bold px-2.5 py-1 rounded-md mb-3 ${q.badgeBg} ${q.badgeText}`} translate="no">{q.name}</span>
                    {q.fullName && <p className="font-display text-lg text-navy-950 leading-snug mb-2">{q.fullName}</p>}
                    <p className="text-sm text-slate-600 leading-relaxed flex-1 mb-4">{q.line}</p>
                    <span className={`flex items-center gap-1.5 text-sm font-semibold ${q.badgeText} group-hover:gap-2.5 transition-all`}>
                      <span>Open the <span translate="no">{q.name}</span> home</span>
                      <ArrowIcon />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* SCHOLARSHIPS — every country page (D679); with none, one line to the directory (never an empty block) */}
      <section className="section bg-slate-50 border-t border-slate-100">
        <div className="container-site">
          <SectionHead id="scholarships" eyebrow="Study abroad" title="Scholarships" intro={scholarshipsIntro(where, studyHere.length > 0, openHere.length > 0)} />
          {studyHere.length === 0 && openHere.length === 0 ? (
            <p className="text-[15px] text-slate-700">
              {scholarships.ok ? <>No scholarship is listed for {where} yet.</> : <>The scholarships could not be loaded just now.</>}{' '}
              <Link href={SCHOLARSHIPS_HUB} className="font-semibold text-navy-800 underline underline-offset-2 hover:text-navy-950">See every scholarship →</Link>
            </p>
          ) : (
            <div className="space-y-10">
              {studyHere.length > 0 && (
                <div>
                  <h3 className="font-display text-xl text-navy-950 mb-4">Study in {where}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {studyHere.slice(0, COUNTRY_SCHOLARSHIPS_SHOWN).map(s => <ScholarshipCard key={s.slug} s={s} today={today} headingLevel={4} />)}
                  </div>
                </div>
              )}
              {openHere.length > 0 && (
                <div>
                  <h3 className="font-display text-xl text-navy-950 mb-4">Open to students from {where}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {openHere.slice(0, COUNTRY_SCHOLARSHIPS_SHOWN).map(s => <ScholarshipCard key={s.slug} s={s} today={today} headingLevel={4} />)}
                  </div>
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-3">
                <Link href={SCHOLARSHIPS_HUB} className={MAIN_BUTTON}>See every scholarship <ArrowIcon /></Link>
                {openHere.length > COUNTRY_SCHOLARSHIPS_SHOWN && (
                  <Link href={`${SCHOLARSHIPS_HUB}?from=${country.code}`} className={SECOND_BUTTON}>
                    All open to students from {where}
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* STUDY RESOURCES — links into the existing pages (SC-3: white now, so the bands still alternate) */}
      <section className="section bg-white border-t border-slate-100">
        <div className="container-site">
          <SectionHead id="study-resources" eyebrow="Study" title={`Study for ${where}`} intro="Free, with no sign-up. Practice questions are shuffled every time you start." />
          <LinkCards cards={studyCards} cols={3} />
        </div>
      </section>

      {/* SOURCES — each once, in the order the facts name them */}
      <section className="section-sm bg-white border-t border-slate-100">
        <div className="container-site">
          <h2 id="sources" className="font-display text-xl text-navy-950 mb-4 scroll-mt-24">Sources</h2>
          <ol className="list-decimal list-inside space-y-2 text-[14px] text-slate-600 marker:text-slate-500">
            {sources.map(s => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-navy-700 underline underline-offset-2 hover:text-navy-950 break-words">{s.label}</a>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}
