// SC-3 (D678, D709): the scholarships list with its filters, shared by the hub
// (/scholarships) and the destination pages (/scholarships/destination/<region>).
// The filters are a plain GET form (no script, no device storage, nothing
// stored); the page reads them from the address and renders on the server.
// SC-5c (D745, D746): the destinations are one bar of pills at the top of both
// kinds of page ("All destinations" first, the current one marked), a result
// line with the ways back, and pages of results as plain links.
import Link from '@/components/QuietLink'
import type { Scholarship, ScholarshipRegion } from '@/lib/scholarships-rules'
import { SCHOLARSHIP_FUNDING, SCHOLARSHIP_LEVELS } from '@/lib/scholarships-rules'
import { EmptyState } from '@/components/page/EmptyState'
import { ScholarshipCard } from '@/components/scholarships/ScholarshipCard'
import {
  FUNDING_LABEL, LEVEL_LABEL, REGION_IN_SENTENCE, REGION_LABEL, SCHOLARSHIPS_HUB, countryName, hasFilters, listHref, pageOf, pagerItems,
  regionPath, type HubFilters,
} from '@/lib/scholarships-public'
import { ISO_COUNTRY_CODES } from '@/lib/scholarships-rules'

const SELECT = 'w-full h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-navy-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950'
const LABEL = 'block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5'
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2'
const PILL = `inline-flex items-center h-9 px-4 rounded-full text-sm font-medium border transition-colors ${FOCUS}`
const PILL_OFF = 'bg-white text-navy-800 border-slate-200 hover:border-navy-400 hover:text-navy-950'
const PILL_ON = 'bg-navy-950 text-white border-navy-950'
const STEP = `inline-flex items-center justify-center h-10 min-w-10 px-3 rounded-lg text-sm font-semibold border transition-colors ${FOCUS}`
const STEP_OFF = 'bg-white text-navy-950 border-slate-300 hover:border-navy-400'
const STEP_ON = 'bg-navy-950 text-white border-navy-950'
const STEP_NONE = 'bg-slate-50 text-slate-400 border-slate-200'
const BACK = `text-sm font-semibold text-navy-800 underline underline-offset-4 decoration-slate-300 hover:decoration-navy-800 ${FOCUS} rounded`

function CapIcon() {
  return (
    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 14l9-5-9-5-9 5 9 5zm0 0v6m-6-8.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5" />
    </svg>
  )
}

let countryOptions: { code: string; name: string }[] | null = null
/** Every country, by name (the "open to students from" filter). */
function allCountries(): { code: string; name: string }[] {
  countryOptions ??= Array.from(ISO_COUNTRY_CODES)
    .map(code => ({ code, name: countryName(code) }))
    .filter(c => c.name !== c.code)
    .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
  return countryOptions
}

export function ScholarshipsDirectory({
  isEthioTax, ok, all, shown, filters, today, actionPath, fixedRegion, regions, page = 1,
}: {
  isEthioTax: boolean
  /** false: the read failed (a plain message, never a broken page) */
  ok: boolean
  /** the brand's listings before the filters (for "no listing yet" vs "no match") */
  all: readonly Scholarship[]
  /** after the filters, in visitor order */
  shown: readonly Scholarship[]
  filters: HubFilters
  today: string
  actionPath: string
  /** a destination page: the destination comes from the address */
  fixedRegion?: ScholarshipRegion
  /** the destinations that have listings for this brand (the bar of pills) */
  regions: readonly ScholarshipRegion[]
  /** the page of results asked for (from the address) */
  page?: number
}) {
  if (!ok) {
    return (
      <EmptyState icon={<CapIcon />} title="Scholarships could not be loaded" text="Something went wrong on our side. Please try again in a minute."
        action={{ label: 'Try again', href: actionPath }} linksLabel="Meanwhile" links={[{ label: 'Study notes', href: '/study' }, { label: 'Practice questions', href: '/practice-questions' }]} />
    )
  }
  if (all.length === 0) {
    return (
      <EmptyState icon={<CapIcon />} title="New scholarships are on their way" text="We are checking each listing against the provider's official pages before it appears here."
        action={{ label: 'Browse study notes', href: '/study' }} linksLabel="Free to use" links={[{ label: 'Practice questions', href: '/practice-questions' }, { label: 'Mock exams', href: '/mock-exams' }]} />
    )
  }
  const filtered = hasFilters(filters)
  const r = pageOf(shown, page)
  const noun = r.total === 1 ? 'scholarship' : 'scholarships'
  const where = fixedRegion ? ` to study in ${REGION_IN_SENTENCE[fixedRegion]}` : ''
  const count = r.pages > 1 ? `Showing ${r.first}–${r.last} of ${r.total} ${noun}` : `${r.total} ${noun}`
  const pageHref = (n: number) => `${listHref(actionPath, filters, n)}#results`
  return (
    <div>
      {/* Destinations: one bar on the hub and on every destination page */}
      {regions.length > 1 && (
        <nav aria-label="Scholarships by destination" className="mb-6">
          <p className={LABEL}>Study in</p>
          <ul className="flex flex-wrap gap-2">
            <li>
              <Link href={listHref(SCHOLARSHIPS_HUB, filters)} aria-current={fixedRegion ? undefined : 'page'} className={`${PILL} ${fixedRegion ? PILL_OFF : PILL_ON}`}>All destinations</Link>
            </li>
            {regions.map(reg => (
              <li key={reg}>
                <Link href={listHref(regionPath(reg), filters)} aria-current={reg === fixedRegion ? 'page' : undefined} className={`${PILL} ${reg === fixedRegion ? PILL_ON : PILL_OFF}`}>
                  {REGION_LABEL[reg]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* Filters: a plain GET form; nothing is saved */}
      <form method="get" action={actionPath} className="bg-white border border-slate-200 rounded-2xl shadow-sm p-5 md:p-6 mb-8" aria-label="Filter scholarships">
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${isEthioTax ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4 items-end`}>
          <div>
            <label htmlFor="sch-level" className={LABEL}>Level</label>
            <select id="sch-level" name="level" defaultValue={filters.level} className={SELECT}>
              <option value="">Any level</option>
              {SCHOLARSHIP_LEVELS.filter(l => all.some(s => s.levels.includes(l))).map(l => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sch-funding" className={LABEL}>Funding</label>
            <select id="sch-funding" name="funding" defaultValue={filters.funding} className={SELECT}>
              <option value="">Any funding</option>
              {SCHOLARSHIP_FUNDING.filter(f => all.some(s => s.funding === f)).map(f => <option key={f} value={f}>{FUNDING_LABEL[f]}</option>)}
            </select>
          </div>
          {!isEthioTax && (
            <div>
              <label htmlFor="sch-from" className={LABEL}>Open to students from</label>
              <select id="sch-from" name="from" defaultValue={filters.from} className={SELECT}>
                <option value="">Any country</option>
                {allCountries().map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button type="submit" className={`h-11 px-4 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors ${FOCUS}`}>Show</button>
            <Link href={actionPath} className={`inline-flex items-center justify-center h-11 px-4 rounded-lg text-sm font-semibold border border-slate-300 text-navy-950 hover:border-navy-400 hover:text-navy-950 transition-colors ${FOCUS}`}>Clear</Link>
          </div>
        </div>
      </form>

      {/* Result line: how many, and the ways back */}
      <div id="results" className="scroll-mt-28 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 mb-5">
        <p className="text-sm text-slate-600" aria-live="polite">
          <span className="font-semibold text-navy-950">{count}</span>{where}{filtered ? ' that match your filters' : ''}
        </p>
        {(filtered || fixedRegion) && (
          <p className="flex flex-wrap gap-x-5 gap-y-1">
            {filtered && <Link href={actionPath} className={BACK}>Clear filters</Link>}
            {fixedRegion && <Link href={SCHOLARSHIPS_HUB} className={BACK}>See all destinations</Link>}
          </p>
        )}
      </div>

      {r.total === 0 ? (
        <EmptyState icon={<CapIcon />} title="No scholarships match these filters" text="Try fewer filters, or see every scholarship."
          action={{ label: 'See every scholarship', href: SCHOLARSHIPS_HUB }} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {r.items.map(s => <ScholarshipCard key={s.slug} s={s} today={today} headingLevel={2} />)}
        </div>
      )}

      {r.pages > 1 && (
        <nav aria-label="Pages of scholarships" className="mt-10 flex flex-col items-center gap-3">
          <ul className="flex flex-wrap items-center justify-center gap-2">
            <li>
              {r.page > 1
                ? <Link href={pageHref(r.page - 1)} rel="prev" className={`${STEP} ${STEP_OFF}`}>Previous</Link>
                : <span aria-disabled="true" className={`${STEP} ${STEP_NONE}`}>Previous</span>}
            </li>
            {pagerItems(r.page, r.pages).map((n, i) => (
              <li key={n === 'gap' ? `gap-${i}` : n}>
                {n === 'gap'
                  ? <span aria-hidden="true" className="px-1 text-slate-500">&hellip;</span>
                  : n === r.page
                    ? <span aria-current="page" className={`${STEP} ${STEP_ON}`}><span className="sr-only">Page </span>{n}</span>
                    : <Link href={pageHref(n)} className={`${STEP} ${STEP_OFF}`}><span className="sr-only">Page </span>{n}</Link>}
              </li>
            ))}
            <li>
              {r.page < r.pages
                ? <Link href={pageHref(r.page + 1)} rel="next" className={`${STEP} ${STEP_OFF}`}>Next</Link>
                : <span aria-disabled="true" className={`${STEP} ${STEP_NONE}`}>Next</span>}
            </li>
          </ul>
          <p className="text-sm text-slate-600">Page {r.page} of {r.pages}</p>
        </nav>
      )}

      <div className="mt-12 border-t border-slate-200 pt-6 max-w-3xl">
        <h2 className="font-display text-lg text-navy-950 mb-2">How we list scholarships</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Every listing is written in our own words from the provider&apos;s official pages and checked by our team before it appears. Rules and dates change: always confirm the details on the official page before you apply. We never charge for scholarships and never ask you to sign up.
        </p>
      </div>
    </div>
  )
}
