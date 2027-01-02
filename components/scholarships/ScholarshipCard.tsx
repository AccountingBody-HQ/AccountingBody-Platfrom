// SC-3 (D678, D709): one scholarship as a card (hub, destination pages, country
// pages). Server-safe: no hooks, no browser storage.
import Link from '@/components/QuietLink'
import type { Scholarship } from '@/lib/scholarships-rules'
import { FUNDING_LABEL, KIND_LABEL, LEVEL_LABEL, REGION_LABEL, datesLine, listingPath } from '@/lib/scholarships-public'

function ArrowIcon() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg className="w-4 h-4 mt-0.5 shrink-0 text-gold-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M8 7V3m8 4V3M4 11h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z" />
    </svg>
  )
}

export function ScholarshipCard({ s, today, headingLevel = 3 }: { s: Scholarship; today: string; headingLevel?: 2 | 3 | 4 }) {
  const Heading = headingLevel === 2 ? 'h2' : headingLevel === 4 ? 'h4' : 'h3'
  const dates = datesLine(s, today)
  return (
    <Link href={listingPath(s.slug)}
      className="group flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm p-6 hover:border-gold-400 hover:shadow-lg transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-700 mb-2">
        {REGION_LABEL[s.destinationRegion]}{s.kind === 'funded_programme' ? ` · ${KIND_LABEL[s.kind]}` : ''}
      </p>
      <Heading className="font-display text-lg text-navy-950 leading-snug mb-1">{s.title}</Heading>
      <p className="text-[13px] text-slate-500 leading-snug mb-4 line-clamp-2">{s.provider}</p>
      <ul className="flex flex-wrap gap-1.5 mb-4" aria-label="Key facts">
        <li className="text-xs font-semibold px-2.5 py-1 rounded-full bg-gold-50 text-gold-800 border border-gold-200">{FUNDING_LABEL[s.funding]}</li>
        {s.levels.map(l => (
          <li key={l} className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-50 text-slate-700 border border-slate-200">{LEVEL_LABEL[l]}</li>
        ))}
      </ul>
      <div className="flex-1 mb-5">
        {dates
          ? (
            <p className={`flex items-start gap-2 text-sm font-medium ${dates.closed ? 'text-slate-500' : 'text-navy-900'}`}>
              <CalendarIcon />
              <span>{dates.text}</span>
            </p>
          )
          : s.deadlineNote && <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">{s.deadlineNote}</p>}
      </div>
      <span className="flex items-center gap-1.5 text-sm font-semibold text-navy-800 group-hover:gap-2.5 transition-all">
        View scholarship <ArrowIcon />
      </span>
    </Link>
  )
}
