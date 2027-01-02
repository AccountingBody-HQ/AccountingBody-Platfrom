'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from '@/components/QuietLink'
import { usePathname, useSearchParams } from 'next/navigation'
import type { Job, EmploymentType, SeniorityLevel, ActiveJobCountry } from '@/lib/jobs'
import type { ListingCard } from '@/app/api/jobs/direct/load'
import { buildCountryOptions, type CountryOption } from './countryOptions'
import { formatJobLocation } from './jobLocation'
import { decodeHtmlEntities } from '@/lib/html-entities'
import {
  EMPLOYMENT_TYPE_LABELS,
  SENIORITY_LABELS,
  employmentTypeLabel,
  seniorityLabel,
  formatSalary,
  formatRelativeDate,
  getCompanyInitials,
  getCompanyColor,
} from '@/lib/job-format'
import {
  parseListingsUrlState,
  buildListingsSearchString,
  buildDirectJobsParams,
  listingsViewKey,
  listingsScrollKey,
  shouldAdoptInitial,
  sortMenuValue,
  EMPTY_FILTERS,
  DEFAULT_SORT,
  DEFAULT_PAGE,
  LISTINGS_PAGE_SIZE,
  type InitialListingsPage,
  type Filters,
  type PostedWithin,
  type SortBy,
  type SortChoice,
  type ListingsUrlState,
  jobQualificationsOn,
} from './urlState'
import { Pagination, PrevNextPagination } from '@/components/Pagination'
import { useSavedJobs } from '@/app/jobs/saved/useSavedJobs'
import { stripTrailingBoardTag } from '@/lib/job-display'
import { parseTotal, summariseResults } from './resultsSummary'
import { useDialogFocus } from '@/lib/use-dialog-focus'
import { brandText } from '@/lib/et-wording'

interface DirectJobsResponse {
  jobs?: Job[]
  // null: the page of rows came back without its total (see the route).
  total?: number | null
}

const PAGE_SIZE = LISTINGS_PAGE_SIZE

// Must match Tailwind's `md` breakpoint (tailwind.config.ts screens.md).
// The mobile filter drawer's container is `md:hidden`, so at this width CSS
// hides it outright regardless of React state — the drawer must close in
// state at the same width, or its body-scroll lock can outlive it.
const TABLET_BREAKPOINT_PX = 768

// Job alerts have no backend: the email is written to localStorage and
// nothing ever sends it. Re-enable only when a paid transactional email
// plan exists AND the alerts backend is built.
const JOB_ALERTS_ENABLED = false


const SENIORITY_OPTIONS: { value: SeniorityLevel; label: string }[] = (
  Object.entries(SENIORITY_LABELS) as [SeniorityLevel, string][]
).map(([value, label]) => ({ value, label }))

// Only these three currently return any active jobs — measured 2026-09-15
// against /api/jobs/direct: permanent 2,889, contract 1,361, part_time 34,
// temporary 0, internship 0 (see tmp-audit/session14-employment-type-
// options.md). Hidden here, not removed anywhere else: EMPLOYMENT_TYPE_LABELS
// (lib/job-format.ts), the jobs table's CHECK constraint, VALID_EMPLOYMENT_TYPES
// (lib/ingestion/normalise.ts / lib/ingestion/validate.ts) and the
// employer post-a-job form all still recognise all five values, so a
// temporary/internship job still stores and displays correctly, and a URL
// carrying employment_types=temporary still parses and filters correctly
// (urlState.ts's VALID_EMPLOYMENT_TYPES is built from the untouched
// EMPLOYMENT_TYPE_LABELS, not from this list). Only this dropdown is
// narrower. Single source of truth — this feeds both the desktop sidebar
// and the mobile drawer, since both render the same <FiltersPanel/>.
const PUBLIC_EMPLOYMENT_TYPES: EmploymentType[] = ['permanent', 'contract', 'part_time']

const EMPLOYMENT_OPTIONS: { value: EmploymentType; label: string }[] =
  PUBLIC_EMPLOYMENT_TYPES.map(value => ({ value, label: EMPLOYMENT_TYPE_LABELS[value] }))

/** What decides the order of the plain list (lib/jobs.ts, DIRECT_FIRST: thirty days). */
export const DIRECT_FIRST_NOTE = 'Jobs posted here by employers come first for 30 days. The rest follow, newest first.'

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'relevance',   label: 'Most relevant' },
  { value: 'recent',      label: 'Most recent' },
  { value: 'salary_high', label: 'Salary: high to low' },
  { value: 'salary_low',  label: 'Salary: low to high' },
]

const POSTED_OPTIONS: { value: PostedWithin; label: string }[] = [
  { value: 'all', label: 'Any time' },
  { value: '24h', label: 'Last 24 hours' },
  { value: '7d',  label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
]

// ── Utilities ─────────────────────────────────────────────────────────────

function toggleInArray<T>(arr: T[], value: T): T[] {
  return arr.includes(value) ? arr.filter(v => v !== value) : [...arr, value]
}

function countActiveFilters(f: Filters): number {
  return (
    f.qualifications.length +
    f.seniority.length +
    f.employmentTypes.length +
    (f.locationCountry !== 'all' ? 1 : 0) +
    (f.remoteOnly ? 1 : 0) +
    (f.postedWithin !== 'all' ? 1 : 0) +
    (f.salaryMin.trim() ? 1 : 0) +
    (f.salaryMax.trim() ? 1 : 0)
  )
}

function isNewJob(dateStr: string | null | undefined, now: number): boolean {
  if (!dateStr) return false
  return now - new Date(dateStr).getTime() < 24 * 60 * 60 * 1000
}


// ── Icons ─────────────────────────────────────────────────────────────────

function LocationIcon({ className = 'w-3.5 h-3.5 shrink-0' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" />
      <path strokeLinecap="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  )
}

function StarIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path d="M10 1.5l2.6 5.27 5.82.85-4.21 4.1 1 5.8L10 14.9l-5.21 2.74 1-5.8-4.21-4.1 5.82-.85L10 1.5z" />
    </svg>
  )
}

function BookmarkIcon({ saved }: { saved: boolean }) {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

function BellIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
    </svg>
  )
}

function ChevronDownIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  )
}

function Spinner({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin text-gold-600`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  )
}

// ── Filter components ─────────────────────────────────────────────────────

function CheckboxRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="flex items-center gap-2.5 py-1.5 cursor-pointer group">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="w-4 h-4 rounded border-slate-300 text-gold-600 focus:ring-navy-950 focus:ring-offset-0 cursor-pointer"
      />
      <span className="text-sm text-navy-700 group-hover:text-navy-950 transition-colors">{label}</span>
    </label>
  )
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  // A named group per filter section; useId keeps ids unique when the panel renders twice (sidebar + drawer).
  const titleId = useId()
  return (
    <div role="group" aria-labelledby={titleId} className="py-4 border-b border-slate-100 last:border-b-0">
      <p id={titleId} className="font-display leading-[1.2] max-w-none text-[10px] font-bold uppercase tracking-widest mb-3 text-slate-400" style={{ letterSpacing: '0.08em' }}>{title}</p>
      {children}
    </div>
  )
}

function FiltersPanel({ filters, onChange, onClear, countryOptions, isEthioTax }: {
  filters: Filters
  onChange: (next: Filters) => void
  onClear: () => void
  countryOptions: CountryOption[]
  isEthioTax: boolean
}) {
  const remoteLabelId = useId()
  // One radio group per panel instance (sidebar and drawer), so the two never share a browser group.
  const postedName = `posted-within-${useId()}`
  return (
    <div>
      <FilterSection title="Country">
        <div className="relative">
          <select
            value={filters.locationCountry}
            onChange={e => onChange({ ...filters, locationCountry: e.target.value })}
            aria-label="Country"
            className="w-full h-10 pl-3 pr-8 rounded-lg border border-slate-200 text-sm font-medium text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950 bg-white appearance-none cursor-pointer"
          >
            {countryOptions.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400">
            <ChevronDownIcon />
          </div>
        </div>
      </FilterSection>

      <FilterSection title="Qualification">
        {jobQualificationsOn(isEthioTax).map(q => (
          <CheckboxRow
            key={q}
            label={brandText(isEthioTax, q)}
            checked={filters.qualifications.includes(q)}
            onChange={() => onChange({ ...filters, qualifications: toggleInArray(filters.qualifications, q) })}
          />
        ))}
      </FilterSection>

      <FilterSection title="Seniority">
        {SENIORITY_OPTIONS.map(opt => (
          <CheckboxRow
            key={opt.value}
            label={opt.label}
            checked={filters.seniority.includes(opt.value)}
            onChange={() => onChange({ ...filters, seniority: toggleInArray(filters.seniority, opt.value) })}
          />
        ))}
      </FilterSection>

      <FilterSection title="Employment type">
        {EMPLOYMENT_OPTIONS.map(opt => (
          <CheckboxRow
            key={opt.value}
            label={opt.label}
            checked={filters.employmentTypes.includes(opt.value)}
            onChange={() => onChange({ ...filters, employmentTypes: toggleInArray(filters.employmentTypes, opt.value) })}
          />
        ))}
      </FilterSection>

      <FilterSection title="Salary range">
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            placeholder="Min"
            aria-label="Minimum salary"
            value={filters.salaryMin}
            onChange={e => onChange({ ...filters, salaryMin: e.target.value })}
            className="w-full min-w-0 h-10 px-3 rounded-lg border border-slate-200 text-sm text-navy-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-950"
          />
          <span className="text-slate-400 text-sm shrink-0">–</span>
          <input
            type="number"
            inputMode="numeric"
            placeholder="Max"
            aria-label="Maximum salary"
            value={filters.salaryMax}
            onChange={e => onChange({ ...filters, salaryMax: e.target.value })}
            className="w-full min-w-0 h-10 px-3 rounded-lg border border-slate-200 text-sm text-navy-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-950"
          />
        </div>
        <p className="text-xs text-slate-500 mt-2 leading-relaxed">Compared in each job&apos;s own currency. Jobs that state no salary are left out.</p>
      </FilterSection>

      <FilterSection title="Remote">
        <label className="flex items-center justify-between cursor-pointer">
          <span id={remoteLabelId} className="text-sm text-slate-700">Remote only</span>
          <button
            type="button"
            role="switch"
            aria-checked={filters.remoteOnly}
            aria-labelledby={remoteLabelId}
            onClick={() => onChange({ ...filters, remoteOnly: !filters.remoteOnly })}
            className={`relative w-10 h-6 rounded-full transition-colors ${filters.remoteOnly ? 'bg-gold-500' : 'bg-slate-200'}`}
          >
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${filters.remoteOnly ? 'translate-x-4' : 'translate-x-0'}`} />
          </button>
        </label>
      </FilterSection>

      <FilterSection title="Posted">
        <div className="flex flex-col gap-1">
          {POSTED_OPTIONS.map(opt => (
            <label key={opt.value} className="flex items-center gap-2.5 py-1 cursor-pointer group">
              <input
                type="radio"
                name={postedName}
                checked={filters.postedWithin === opt.value}
                onChange={() => onChange({ ...filters, postedWithin: opt.value })}
                className="w-4 h-4 border-slate-300 text-gold-600 focus:ring-navy-950 cursor-pointer"
              />
              <span className="text-sm text-navy-700 group-hover:text-navy-950 transition-colors">{opt.label}</span>
            </label>
          ))}
        </div>
      </FilterSection>

      <div className="pt-5">
        <button
          type="button"
          onClick={onClear}
          className="w-full h-10 rounded-lg border border-slate-200 text-sm font-semibold text-navy-700 hover:bg-slate-50 transition-colors"
        >
          Clear all filters
        </button>
      </div>
    </div>
  )
}

// ── Active filter chips ───────────────────────────────────────────────────

// The keyword `search` state can carry a websearch_to_tsquery phrase
// wrapper (e.g. `"fund manager"`, arriving via /search's jobs panel link —
// see app/api/search/route.ts's jobsSearchQuery) — those quote characters
// are matching syntax, not something the user typed or should see echoed
// back at them in a chip label.
function displaySearchTerm(raw: string): string {
  return raw.replace(/^"+|"+$/g, '')
}

function ActiveFilterChips({ search, filters, sortBy, onRemoveSearch, onRemoveFilter, onRemoveSort, countryOptions, isEthioTax }: {
  search: string
  filters: Filters
  sortBy: SortChoice
  onRemoveSearch: () => void
  onRemoveFilter: (next: Filters) => void
  onRemoveSort: () => void
  countryOptions: CountryOption[]
  isEthioTax: boolean
}) {
  const chips: { label: string; onRemove: () => void }[] = []

  if (search.trim()) {
    chips.push({ label: `Search: "${displaySearchTerm(search.trim())}"`, onRemove: onRemoveSearch })
  }
  if (filters.locationCountry !== 'all') {
    const label = countryOptions.find(o => o.value === filters.locationCountry)?.label ?? filters.locationCountry
    chips.push({ label, onRemove: () => onRemoveFilter({ ...filters, locationCountry: 'all' }) })
  }
  filters.qualifications.forEach(q => chips.push({
    label: brandText(isEthioTax, q),
    onRemove: () => onRemoveFilter({ ...filters, qualifications: filters.qualifications.filter(x => x !== q) }),
  }))
  filters.seniority.forEach(s => {
    const label = SENIORITY_OPTIONS.find(o => o.value === s)?.label ?? s
    chips.push({ label, onRemove: () => onRemoveFilter({ ...filters, seniority: filters.seniority.filter(x => x !== s) }) })
  })
  filters.employmentTypes.forEach(e => {
    // employmentTypeLabel (lib/job-format.ts), not EMPLOYMENT_OPTIONS: a URL
    // can still carry a hidden value (e.g. employment_types=temporary) per
    // the URL-state contract, and the chip should show "Temporary", not the
    // raw value, even though it's no longer a selectable dropdown option.
    const label = employmentTypeLabel(e) ?? e
    chips.push({ label, onRemove: () => onRemoveFilter({ ...filters, employmentTypes: filters.employmentTypes.filter(x => x !== e) }) })
  })
  if (filters.remoteOnly) chips.push({ label: 'Remote only', onRemove: () => onRemoveFilter({ ...filters, remoteOnly: false }) })
  if (filters.postedWithin !== 'all') {
    const label = POSTED_OPTIONS.find(o => o.value === filters.postedWithin)?.label ?? filters.postedWithin
    chips.push({ label, onRemove: () => onRemoveFilter({ ...filters, postedWithin: 'all' }) })
  }
  if (filters.salaryMin.trim()) chips.push({ label: `Min salary ${filters.salaryMin}`, onRemove: () => onRemoveFilter({ ...filters, salaryMin: '' }) })
  if (filters.salaryMax.trim()) chips.push({ label: `Max salary ${filters.salaryMax}`, onRemove: () => onRemoveFilter({ ...filters, salaryMax: '' }) })
  if (sortBy !== DEFAULT_SORT) {
    const label = SORT_OPTIONS.find(o => o.value === sortBy)?.label ?? sortBy
    chips.push({ label: `Sort: ${label}`, onRemove: onRemoveSort })
  }

  if (chips.length === 0) return null

  return (
    <div className="flex flex-wrap gap-2 mb-4">
      {chips.map(chip => (
        <button
          key={chip.label}
          type="button"
          onClick={chip.onRemove}
          className="inline-flex items-center gap-1.5 h-7 pl-3 pr-2 rounded-full bg-navy-950 text-white text-xs font-semibold hover:bg-navy-800 transition-colors"
        >
          {chip.label}
          <span aria-hidden="true" className="w-4 h-4 rounded-full bg-white/20 flex items-center justify-center text-[10px]">✕</span>
        </button>
      ))}
    </div>
  )
}

// ── Job alert banner ──────────────────────────────────────────────────────

function JobAlertBanner({ search, filters, onDismiss }: {
  search: string
  filters: Filters
  onDismiss: () => void
}) {
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) return
    setLoading(true)
    // Store alert preference in localStorage — server-side alert system to be built later
    try {
      const stored = localStorage.getItem('ab_job_alerts')
      const alerts: Array<{ email: string; search: string; filters: Filters; created: string }> =
        stored ? JSON.parse(stored) as typeof alerts : []
      alerts.push({ email: email.trim(), search, filters, created: new Date().toISOString() })
      localStorage.setItem('ab_job_alerts', JSON.stringify(alerts))
    } catch {}
    setSubmitted(true)
    setLoading(false)
  }

  if (submitted) {
    return (
      <div className="flex items-center justify-between gap-4 bg-green-50 border border-green-200 rounded-2xl px-5 py-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center shrink-0">
            <BellIcon />
          </div>
          <p className="text-sm font-semibold text-green-800">Alert set! We will notify you when new matching jobs are posted.</p>
        </div>
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-green-700 hover:text-green-800 shrink-0">
          <CloseIcon />
        </button>
      </div>
    )
  }

  return (
    <div className="bg-navy-950 rounded-2xl px-5 py-4 mb-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-8 h-8 rounded-full bg-gold-500/20 flex items-center justify-center shrink-0 text-gold-500">
            <BellIcon />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white text-sm font-semibold mb-0.5">Get notified about new jobs</p>
            <p className="text-white/70 text-xs">
              {search ? `New "${search}" jobs` : 'New accounting jobs'} matching your filters
            </p>
          </div>
        </div>
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-white/70 hover:text-white/70 shrink-0 mt-0.5">
          <CloseIcon />
        </button>
      </div>
      <form onSubmit={handleSubmit} className="flex gap-2 mt-4">
        <input
          type="email"
          required
          placeholder="your@email.com"
          aria-label="Email address"
          value={email}
          onChange={e => setEmail(e.target.value)}
          className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-white/10 border border-white/20 text-white text-sm placeholder:text-white/70 focus:outline-none focus:ring-2 focus:ring-gold-400"
        />
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-4 rounded-lg bg-gold-500 text-navy-950 text-sm font-bold hover:bg-gold-400 transition-colors shrink-0 disabled:opacity-60"
        >
          {loading ? '…' : 'Set alert'}
        </button>
      </form>
    </div>
  )
}

// ── Job card ──────────────────────────────────────────────────────────────

function JobCard({ job, saved, pending, onSave, now }: {
  job: ListingCard
  saved: boolean
  pending: boolean
  onSave: (id: string) => void
  // The moment card dates are measured from; the clock when not given.
  now?: number
}) {
  const clock = now ?? Date.now()
  const salary = formatSalary(job)
  const empLabel = employmentTypeLabel(job.employment_type)
  const seniority = seniorityLabel(job.seniority_level)
  const isEmployer = job.source === 'employer'
  // Shown text only; the stored name is unchanged (lib/html-entities.ts).
  const displayTitle = decodeHtmlEntities(job.title)
  const displayCompany = decodeHtmlEntities(job.company_name)
  const initials = getCompanyInitials(displayCompany)
  const avatarColor = getCompanyColor(job.company_name)
  const dateStr = job.published_at ?? job.created_at
  const isNew = isNewJob(dateStr, clock)

  return (
    <div
      className={[
        'group relative bg-white rounded-2xl p-5 flex flex-col transition-all duration-200',
        'border border-slate-100 shadow-sm',
        isEmployer ? 'hover:shadow-lg hover:border-gold-200' : 'hover:shadow-md hover:border-slate-200',
      ].join(' ')}
    >
      {/*
        Stretched-link overlay: this is the card's ONLY navigational
        element, and the only element with an href. It's absolutely
        positioned over the whole card (z-0, below the bookmark button's
        z-10) so the entire surface — not just the title text — is the
        tap target. It carries its own accessible name via aria-label
        since the visible title text below it is now plain, unlinked
        text; a screen reader on this element hears "Job Title at
        Company", not the whole card's badges/excerpt/footer.
      */}
      <Link
        href={`/jobs/${job.slug}`}
        aria-label={`${displayTitle} at ${displayCompany}`}
        className="absolute inset-0 z-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950"
      />

      {/* Header: avatar + title + bookmark */}
      <div className="flex items-start gap-3 mb-3">
        <div className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center text-sm font-bold ${avatarColor}`}>
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-display text-lg leading-tight font-medium text-navy-950 line-clamp-2 group-hover:text-navy-700 transition-colors">
              {displayTitle}
            </h2>
            <button
              type="button"
              onClick={() => onSave(job.id)}
              disabled={pending}
              aria-pressed={saved}
              aria-busy={pending}
              aria-label={saved ? 'Remove from saved jobs' : 'Save job'}
              className={`relative z-10 shrink-0 p-1.5 rounded-lg transition-colors mt-0.5 disabled:opacity-50 disabled:cursor-not-allowed ${saved ? 'text-gold-600 bg-gold-50' : 'text-slate-500 hover:text-slate-500 hover:bg-slate-50'}`}
            >
              <BookmarkIcon saved={saved} />
            </button>
          </div>
          <p className="text-sm font-semibold text-gray-800 mt-0.5">{displayCompany}</p>
        </div>
      </div>

      {/* Location */}
      <div className="flex items-center gap-1.5 mb-2 text-xs text-slate-500">
        <LocationIcon />
        <span>
          {formatJobLocation(job.location_text, job.location_country)}
        </span>
      </div>

      {/* Badges */}
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {empLabel && (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            {empLabel}
          </span>
        )}
        {seniority && (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
            {seniority}
          </span>
        )}
        {job.location_remote && (
          <span className="inline-flex items-center rounded-full bg-teal-50 border border-teal-200 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-teal-600">
            Remote
          </span>
        )}
        {isNew && (
          <span className="inline-flex items-center rounded-full bg-green-50 border border-green-200 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-green-700">
            New
          </span>
        )}
        {isEmployer && (
          <span className="inline-flex items-center rounded-full bg-gold-50 border border-gold-200 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-gold-600">
            Posted by the employer
          </span>
        )}
        {job.is_featured && (
          <span className="inline-flex items-center gap-1 rounded-full bg-gold-50 border border-gold-200 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-gold-600">
            <StarIcon className="w-3 h-3" />Featured
          </span>
        )}
      </div>

      {/* Excerpt (hidden on mobile to keep cards compact). Always rendered
          — even when job.excerpt is empty — and flex-1, so it's the one
          block that grows to fill whatever space is left between the
          badges and the footer. Every card in a row is stretched to the
          same height by the grid's items-stretch; this is what makes the
          salary pill / "View Job" row land at the same position across a
          row regardless of how many lines the title or badges took, and
          regardless of whether this particular job has an excerpt at all —
          without it, a card with no excerpt would leave that job entirely
          to the footer's own mt-auto margin instead of a predictable,
          always-present flexible slot. */}
      <div className="hidden md:block md:flex-1">
        {job.excerpt && (
          <p className="text-sm leading-relaxed line-clamp-2 mb-3 text-slate-500">{stripTrailingBoardTag(job.excerpt)}</p>
        )}
      </div>

      {/* Footer: salary + date + CTA */}
      <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
        <div className="min-w-0">
          {salary ? (
            <span className="inline-flex items-center rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap bg-gold-50 text-gold-600 border border-gold-200">
              {salary}
            </span>
          ) : (
            <span className="text-xs text-slate-400">Salary not listed</span>
          )}
          <p className="text-[11px] text-slate-400 mt-1.5">{formatRelativeDate(dateStr, clock)}</p>
        </div>
        <span className="shrink-0 inline-flex items-center justify-center h-9 px-4 rounded-lg text-xs font-bold transition-all bg-navy-950 text-white">
          View Job →
        </span>
      </div>
    </div>
  )
}

function JobCardSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 animate-pulse">
      <div className="flex items-start gap-3 mb-3">
        <div className="w-10 h-10 rounded-xl bg-slate-200 shrink-0" />
        <div className="flex-1">
          <div className="h-4 bg-slate-200 rounded w-3/4 mb-2" />
          <div className="h-3 bg-slate-100 rounded w-1/2" />
        </div>
      </div>
      <div className="h-3 bg-slate-100 rounded w-2/3 mb-3" />
      <div className="h-3 bg-slate-100 rounded w-full mb-1.5" />
      <div className="h-3 bg-slate-100 rounded w-4/5 mb-4" />
      <div className="h-9 bg-slate-100 rounded-lg" />
    </div>
  )
}

function EmptyState({ onClear }: { onClear: () => void }) {
  return (
    <div className="text-center py-20 border border-slate-200 rounded-2xl bg-white">
      <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-5 bg-slate-50">
        <svg className="w-8 h-8" style={{ color: '#475569' }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="11" cy="11" r="8" />
          <path strokeLinecap="round" d="m21 21-4.35-4.35" />
        </svg>
      </div>
      <p className="text-navy-950 font-semibold text-lg mb-1">No jobs found</p>
      <p className="text-sm text-slate-500 mb-5">Try adjusting your filters or broadening your search terms.</p>
      <button
        type="button"
        onClick={onClear}
        className="h-11 px-6 rounded-lg border border-navy-950 text-navy-950 text-sm font-semibold hover:bg-navy-950 hover:text-white transition-colors"
      >
        Clear all filters
      </button>
    </div>
  )
}

// ── Country guide link (W4 extras, D664) ─────────────────────────────────

export type CountryGuideLink = { jobsCountry: string; slug: string; name: string }

/** The guide for the country the list is filtered to, if that country has one. */
export function countryGuideFor(guides: readonly CountryGuideLink[], locationCountry: string): CountryGuideLink | null {
  if (!locationCountry || locationCountry === 'all') return null
  return guides.find(g => g.jobsCountry === locationCountry) ?? null
}

// ── Main component ────────────────────────────────────────────────────────

export default function JobListingsClient({ isEthioTax, countryOptions: derivedCountryOptions, initial = null, countryGuides = [] }: {
  isEthioTax: boolean
  countryOptions: ActiveJobCountry[]
  // The server's first page (page.tsx) for the view named by its key, or
  // null when the server sent none; the list then loads as it always did.
  initial?: InitialListingsPage<ListingCard> | null
  // W4 extras (D664): the countries with a guide (empty on EthioTax, D652).
  countryGuides?: CountryGuideLink[]
}) {
  const platform = isEthioTax ? 'et' : 'ab'
  // Computed once per render from the server-fetched derived list (see
  // JobListingsPage) — never refetched client-side, so there is no
  // loading gap for this specific data: it's present from first paint.
  // Falls back to the hardcoded list when the derived list is empty (for
  // example missing or stale pre-counted rows) — see buildCountryOptions.
  const countryOptions = useMemo(() => buildCountryOptions(derivedCountryOptions), [derivedCountryOptions])

  const pathname = usePathname()
  const searchParams = useSearchParams()

  // Single source of truth, derived fresh from the URL on every render —
  // never mirrored into useState. navigateToState() (below) is the only
  // write path, via history.replaceState(); fetchJobs() is a pure reader of this
  // value and never writes back to the URL itself — a one-way flow with
  // nothing for the two to ping-pong through. useSearchParams() only
  // changes identity when the URL actually changes, so this useMemo only
  // recomputes then, not on every unrelated re-render (e.g. `loading`
  // flipping) — that stability is what keeps fetchJobs's own dependency
  // array (below) from re-firing when nothing about the requested view
  // has changed.
  const urlState = useMemo(() => parseListingsUrlState(searchParams), [searchParams])
  const { search: activeSearch, filters, sortBy, page } = urlState
  const countryGuide = countryGuideFor(countryGuides, filters.locationCountry)
  const viewKey = useMemo(() => listingsViewKey(platform, urlState), [platform, urlState])

  // Next's App Router follows window.history.replaceState: usePathname and
  // useSearchParams take the new URL without a server render
  // (next/dist/client/components/app-router.js), so a filter or page change
  // costs one /api/jobs/direct request only. Replace, as before: no new
  // Back entries, and the scroll position is left alone. The new view is
  // marked as already restored first, so the scroll restoration below runs
  // only when the list mounts (Back, Forward, reload, arrival), never for a
  // change made on the page: the URL changes before the page's own scroll
  // (scrollToResults) has finished, and positions saved during it must not
  // be restored when the new rows arrive.
  function navigateToState(next: ListingsUrlState) {
    restoredKeyRef.current = listingsScrollKey(pathname, next)
    window.history.replaceState(null, '', pathname + buildListingsSearchString(next))
  }

  const [showAlert, setShowAlert] = useState(false)
  const [alertDismissed, setAlertDismissed] = useState(false)

  // With the server's first page for this view, the first render (on the
  // server and in the browser) shows its cards straight away.
  const startPage = initial && initial.key === viewKey ? initial : null
  const [jobs, setJobs] = useState<ListingCard[]>(() => startPage?.jobs ?? [])
  const [total, setTotal] = useState<number | null>(() => (startPage ? startPage.total : 0))
  const [loading, setLoading] = useState(() => startPage === null)
  const [error, setError] = useState<string | null>(null)
  // Card dates are measured from the server's render time until the list
  // has mounted, so the server HTML and the first browser render match;
  // then from the clock, as before.
  const [clockNow, setClockNow] = useState<number | null>(() => (startPage ? startPage.renderedAt : null))
  useEffect(() => { setClockNow(null) }, [])
  // The `initial` object this list has already taken over (once only).
  const adoptedRef = useRef<unknown>(null)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const filterDrawerRef = useRef<HTMLDivElement>(null)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  useDialogFocus(drawerOpen, filterDrawerRef, closeDrawer)

  const { savedIds, pending: savedPending, error: savedJobsError, toggle: toggleSaved } = useSavedJobs()

  const abortRef = useRef<AbortController | null>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  // The page `total`/`jobs` actually belong to — not `page` itself, which is
  // read fresh from the URL every render and updates as soon as
  // history.replaceState() takes effect, before the fetch for it resolves. Using
  // the URL-fresh `page` to compute "Showing X-Y of Z" against a `total`
  // that still belongs to the previous fetch mixes two points in time in
  // one line; this ref keeps the count math pinned to whichever fetch
  // `total`/`jobs` last actually completed.
  const confirmedPageRef = useRef(page)

  // Lets /jobs/[slug]'s "Back to all jobs" link tell whether router.back()
  // has a listings page to land on — document.referrer can't answer that
  // for a same-tab SPA transition (see BackToListingsLink.tsx).
  useEffect(() => { try { sessionStorage.setItem('ab_visited_listings', '1') } catch {} }, [])

  // Only touches body.style.overflow while the drawer is actually open, and
  // restores whatever was there before rather than assuming '' — Navigation.tsx
  // locks body scroll the same way for its own mobile menu, and this must not
  // clobber that lock if both happen to be set at once.
  useEffect(() => {
    if (!drawerOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [drawerOpen])

  // The drawer's own container is `md:hidden`, so crossing into tablet width
  // hides it via CSS regardless of state. Without this, `drawerOpen` (and so
  // the scroll lock above) could stay true after the drawer is no longer on
  // screen or reachable. matchMedia's change event fires once on the actual
  // crossing, unlike a resize listener which fires continuously during a drag.
  useEffect(() => {
    const mql = window.matchMedia(`(min-width: ${TABLET_BREAKPOINT_PX}px)`)
    function handleChange(e: MediaQueryListEvent) {
      if (e.matches) setDrawerOpen(false)
    }
    if (mql.addEventListener) {
      mql.addEventListener('change', handleChange)
    } else {
      // Safari < 14 only exposes the deprecated addListener/removeListener pair.
      mql.addListener(handleChange)
    }
    return () => {
      if (mql.removeEventListener) {
        mql.removeEventListener('change', handleChange)
      } else {
        mql.removeListener(handleChange)
      }
    }
  }, [])

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (drawerOpen) setDrawerOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [drawerOpen])

  // Show job alert banner after 10 seconds if user has an active search.
  // No-op entirely while JOB_ALERTS_ENABLED is false — no timer is ever
  // scheduled, so there's nothing to leak or clean up.
  useEffect(() => {
    if (!JOB_ALERTS_ENABLED || alertDismissed || !activeSearch) return
    const timer = setTimeout(() => setShowAlert(true), 10000)
    return () => clearTimeout(timer)
  }, [activeSearch, alertDismissed])

  const fetchJobs = useCallback(async () => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setError(null)

    const params = buildDirectJobsParams(urlState, platform, PAGE_SIZE)

    try {
      const res = await fetch(`/api/jobs/direct?${params.toString()}`, { signal: controller.signal })
      // A non-2xx means the jobs query failed: show the error state below,
      // never "No jobs found".
      if (!res.ok) throw new Error(`jobs request failed: ${res.status}`)
      const data: DirectJobsResponse = await res.json()
      setJobs(Array.isArray(data.jobs) ? data.jobs : [])
      setTotal(parseTotal(data.total))
      confirmedPageRef.current = page
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      setError('Could not load jobs right now. Please try again.')
      setJobs([])
      setTotal(0)
      confirmedPageRef.current = page
    } finally {
      if (abortRef.current === controller) setLoading(false)
    }
  }, [platform, urlState, page])

  // Takes over the server's first page instead of fetching it — once per
  // `initial` object, for its own view, while fresh (shouldAdoptInitial).
  // A later `initial` from a real navigation (e.g. the hero search) is
  // taken over the same way. Anything else fetches exactly as before.
  useEffect(() => {
    if (initial && shouldAdoptInitial({ initial, key: viewKey, consumed: adoptedRef.current, now: Date.now() })) {
      adoptedRef.current = initial
      abortRef.current?.abort()
      confirmedPageRef.current = page
      setJobs(initial.jobs)
      setTotal(initial.total)
      setError(null)
      setLoading(false)
      return
    }
    fetchJobs()
    return () => abortRef.current?.abort()
  }, [fetchJobs, initial, viewKey, page])

  // ── Scroll restoration ──────────────────────────────────────────────
  // Content is fetched client-side after mount, so the browser's own
  // automatic restoration on Back/Forward (history.scrollRestoration =
  // 'auto', the default) will very often fire before that fetch resolves —
  // against a shorter, skeleton-only page than the one the user actually
  // scrolled on. Take manual control instead: capture scroll position
  // continuously, keyed by the full URL it belongs to, and restore it
  // once per URL after real content has rendered. Reset back to 'auto' on
  // unmount so this doesn't change scroll behaviour on the rest of the
  // site for the remainder of the session.
  useEffect(() => {
    const original = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    return () => { window.history.scrollRestoration = original }
  }, [])

  const scrollKeyRef = useRef('')
  const restoredKeyRef = useRef('')

  useEffect(() => {
    scrollKeyRef.current = listingsScrollKey(pathname, urlState)
  }, [pathname, urlState])

  useEffect(() => {
    function handleScroll() {
      try { sessionStorage.setItem(scrollKeyRef.current, String(window.scrollY)) } catch {}
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (loading) return
    const key = scrollKeyRef.current
    if (restoredKeyRef.current === key) return
    restoredKeyRef.current = key
    let saved: string | null = null
    try { saved = sessionStorage.getItem(key) } catch {}
    if (saved) window.scrollTo(0, parseInt(saved, 10))
  }, [loading])

  const activeFilterCount = countActiveFilters(filters)
  const isFirstLoad = loading && jobs.length === 0

  function scrollToResults() {
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function handleFiltersChange(next: Filters) { navigateToState({ ...urlState, filters: next, page: DEFAULT_PAGE }) }
  function handleRemoveSearch() { navigateToState({ ...urlState, search: '', page: DEFAULT_PAGE }) }
  // Clears the keyword too, not just the sidebar filters — "Clear all
  // filters" promises exactly that, and a keyword left behind after
  // clicking it is the same "can't get back to an unfiltered board" defect
  // this chip fixes, just reached by a different button.
  function handleClearFilters() { navigateToState({ ...urlState, search: '', filters: EMPTY_FILTERS, sortBy: DEFAULT_SORT, page: DEFAULT_PAGE }) }
  function handlePageChange(next: number) { navigateToState({ ...urlState, page: next }); scrollToResults() }
  // The address of a page of this view: filters kept, page 1 without `page`.
  function pageHref(n: number) { return pathname + buildListingsSearchString({ ...urlState, page: n }) }

  const displayedPage = confirmedPageRef.current
  const summary = summariseResults({ page: displayedPage, pageSize: PAGE_SIZE, rowsLength: jobs.length, total })

  return (
    <div className="min-h-screen bg-slate-50">
      {/* MOBILE FILTER TRIGGER */}
      <div className="md:hidden container-wide pt-5">
        <button type="button" onClick={() => setDrawerOpen(true)}
          className="w-full h-12 rounded-xl border-2 border-slate-200 bg-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform text-navy-950">
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="4" y1="6" x2="20" y2="6" /><line x1="8" y1="12" x2="16" y2="12" /><line x1="10" y1="18" x2="14" y2="18" />
          </svg>
          Filters
          {activeFilterCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold bg-gold-500 text-navy-950">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      <div className="container-wide pt-4 pb-12" ref={resultsRef} style={{ scrollMarginTop: '2rem' }}>
        <div className="flex gap-8 items-start">
          {/* DESKTOP SIDEBAR */}
          <aside className="hidden md:block w-[240px] lg:w-[280px] shrink-0 bg-white rounded-2xl border border-slate-100 p-5 sticky top-24">
            <FiltersPanel filters={filters} onChange={handleFiltersChange} onClear={handleClearFilters} countryOptions={countryOptions} isEthioTax={isEthioTax} />
          </aside>

          {/* MAIN CONTENT */}
          <div className="flex-1 min-w-0">
            {/* Job alert banner — gated behind JOB_ALERTS_ENABLED (see top
                of file); the effect above never sets showAlert while it's
                false, but this render-site check is a second, explicit
                guard rather than relying on that alone. */}
            {JOB_ALERTS_ENABLED && showAlert && !alertDismissed && (
              <JobAlertBanner
                search={activeSearch}
                filters={filters}
                onDismiss={() => { setShowAlert(false); setAlertDismissed(true) }}
              />
            )}

            {savedJobsError && (
              <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-4">
                {savedJobsError}
              </p>
            )}

            {countryGuide && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 bg-white border border-slate-200 rounded-xl px-4 py-3 mb-4">
                <p className="text-sm text-slate-600">
                  <span className="font-semibold text-navy-950">{countryGuide.name} country guide</span> — payroll, tax, professional help and the key facts.
                </p>
                <Link href={`/countries/${countryGuide.slug}`}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy-800 hover:text-navy-950 whitespace-nowrap shrink-0">
                  See the {countryGuide.name} guide
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
              </div>
            )}

            {error && (
              <div className="text-center py-16 border border-slate-200 rounded-2xl bg-white">
                <p className="text-navy-950 font-semibold mb-1">Something went wrong</p>
                <p className="text-sm text-slate-500 mb-4">{error}</p>
                <button type="button" onClick={() => fetchJobs()}
                  className="h-11 px-6 rounded-lg bg-navy-950 text-white text-sm font-semibold hover:bg-navy-900 transition-colors">
                  Retry
                </button>
              </div>
            )}

            {!error && isFirstLoad && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
                {Array.from({ length: 6 }).map((_, i) => <JobCardSkeleton key={i} />)}
              </div>
            )}

            {!error && !isFirstLoad && jobs.length === 0 && <EmptyState onClear={handleClearFilters} />}

            {!error && !isFirstLoad && jobs.length > 0 && (
              <div className="relative">
                {loading && (
                  <div className="absolute inset-0 flex items-start justify-center pt-12 z-10">
                    <Spinner />
                  </div>
                )}
                <div className={`transition-opacity duration-200 ${loading ? 'opacity-40 pointer-events-none' : ''}`}>
                  {/* Sort bar + active chips */}
                  <div className="mb-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-sm text-slate-500 font-medium">
                        {summary.headline}
                      </p>
                      <div className="flex items-center gap-3 flex-wrap">
                        <Link
                          href="/jobs/saved"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy-950 hover:text-navy-700 transition-colors"
                        >
                          <BookmarkIcon saved={false} />
                          Saved jobs{savedIds.size > 0 ? ` (${savedIds.size})` : ''}
                        </Link>
                        <div className="relative">
                          <select
                            value={sortMenuValue(sortBy, activeSearch)}
                            onChange={e => navigateToState({ ...urlState, sortBy: e.target.value as SortBy, page: DEFAULT_PAGE })}
                            aria-label="Sort by"
                            className="h-10 pl-3 pr-8 rounded-lg border border-slate-200 text-sm font-medium text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950 bg-white appearance-none cursor-pointer"
                          >
                            {SORT_OPTIONS.map(opt => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                          <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400">
                            <ChevronDownIcon />
                          </div>
                        </div>
                      </div>
                    </div>
                    {summary.detail !== null && (
                      <p className="text-xs text-slate-400 mt-1">
                        {summary.detail}
                      </p>
                    )}
                    {/* DJ1: why these stand first is said where they do. */}
                    {sortBy === DEFAULT_SORT && activeSearch.trim() === '' && displayedPage === 1 && jobs.some(j => j.source === 'employer') && (
                      <p className="text-xs text-slate-600 mt-1">{DIRECT_FIRST_NOTE}</p>
                    )}
                  </div>

                  <ActiveFilterChips isEthioTax={isEthioTax}
                    search={activeSearch}
                    filters={filters}
                    sortBy={sortBy}
                    onRemoveSearch={handleRemoveSearch}
                    onRemoveFilter={next => navigateToState({ ...urlState, filters: next, page: DEFAULT_PAGE })}
                    onRemoveSort={() => navigateToState({ ...urlState, sortBy: DEFAULT_SORT, page: DEFAULT_PAGE })}
                    countryOptions={countryOptions}
                  />

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
                    {jobs.map(job => (
                      <JobCard
                        key={job.id}
                        job={job}
                        saved={savedIds.has(job.id)}
                        pending={savedPending.has(job.id)}
                        onSave={toggleSaved}
                        now={clockNow ?? undefined}
                      />
                    ))}
                  </div>
                  {/* Real page links (crawlable, open in a new tab); a plain
                      click stays in the page via handlePageChange. */}
                  {summary.pager.kind === 'numbered' ? (
                    <Pagination
                      page={page}
                      totalPages={summary.pager.totalPages}
                      total={summary.pager.total}
                      navLabel="Job results pages"
                      itemLabel="job"
                      onChange={handlePageChange}
                      hrefFor={pageHref}
                    />
                  ) : (
                    <PrevNextPagination
                      page={displayedPage}
                      prevPage={summary.pager.prevPage}
                      nextPage={summary.pager.nextPage}
                      navLabel="Job results pages"
                      onChange={handlePageChange}
                      hrefFor={pageHref}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MOBILE FILTER DRAWER */}
      <div className={`fixed inset-0 z-overlay md:hidden ${drawerOpen ? '' : 'pointer-events-none'}`}>
        <div onClick={() => setDrawerOpen(false)}
          className={`absolute inset-0 bg-navy-950/40 transition-opacity duration-300 ${drawerOpen ? 'opacity-100' : 'opacity-0'}`}
        />
        <div ref={filterDrawerRef} role="dialog" aria-modal="true" aria-label="Filters" inert={!drawerOpen} className={[
          'absolute bottom-0 inset-x-0 bg-white rounded-t-2xl max-h-[85vh] overflow-y-auto',
          'transition-transform duration-300 ease-out',
          drawerOpen ? 'translate-y-0' : 'translate-y-full',
        ].join(' ')}>
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white">
            <span className="text-sm font-semibold text-navy-950">Filters</span>
            <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close filters"
              className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-slate-100 transition-colors" style={{ color: '#475569' }}>
              <CloseIcon />
            </button>
          </div>
          <div className="px-5 pb-6">
            <FiltersPanel filters={filters} onChange={handleFiltersChange} onClear={handleClearFilters} countryOptions={countryOptions} isEthioTax={isEthioTax} />
          </div>
        </div>
      </div>
    </div>
  )
}
