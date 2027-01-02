// H-batch (D516, D526, D528): every qualification the home page names comes
// from the admin list — the same rule as the menu, footer and study hub
// (lib/qualification-links.ts): the list's order; Accounting Body shows every
// shown qualification; EthioTax shows ETICPA first, then the list without
// ICAEW. Server-safe; no hooks.
import Link from '@/components/QuietLink'
import { ETICPA_QUALIFICATION } from '@/lib/qualification-links'
import { hubExamBodyText, studyStyle, type StudyStyle } from '@/lib/study-styles'
import type { Subject } from '@/lib/subjects-rules'
import { SUBJECTS_WORDING } from '@/lib/subjects-wording'

export type HomeRow = Pick<Subject, 'slug' | 'name' | 'description' | 'fullName' | 'pathway' | 'market' | 'colour'>

export interface HomeQualification {
  slug:        string
  name:        string
  fullName:    string
  /** The pathway card's line and bullets. */
  description: string
  highlights:  string[]
  /** '' for EthioTax's own ETICPA (not in the admin list). */
  market:      Subject['market']
  style:       StudyStyle
}

const ETICPA_STYLE: StudyStyle = { accent: 'bg-[#1A4731]', badgeBg: 'bg-[#f0f7f4]', badgeText: 'text-[#1A4731]' }

/** The qualifications a home page shows, in the list's order. */
export function homeQualifications(isEthioTax: boolean, rows: readonly HomeRow[]): HomeQualification[] {
  const list = rows
    .filter(r => !(isEthioTax && r.slug === 'icaew'))
    .map(r => {
      const hub = hubExamBodyText(r.slug, r.description)
      return {
        slug: r.slug, name: r.name, fullName: r.fullName || r.description, market: r.market,
        description: hub.description,
        highlights: hub.highlights.length > 0 ? hub.highlights : r.pathway.filter(s => s.trim() !== ''),
        style: studyStyle(r.slug, r.colour),
      }
    })
  if (!isEthioTax) return list
  return [{
    slug: ETICPA_QUALIFICATION.slug, name: ETICPA_QUALIFICATION.name, fullName: ETICPA_QUALIFICATION.fullName, market: '',
    description: ETICPA_QUALIFICATION.description,
    highlights: ['CPA Professional', 'ATQ Foundation', 'ATQ Advanced', 'Ethiopian Taxation'],
    style: ETICPA_STYLE,
  }, ...list]
}

/** The markets shown, in order of first appearance; one group when only one market (or EthioTax). */
export function byMarket(quals: readonly HomeQualification[]): { market: Subject['market']; label: string; quals: HomeQualification[] }[] {
  const groups: { market: Subject['market']; label: string; quals: HomeQualification[] }[] = []
  for (const q of quals) {
    let g = groups.find(x => x.market === q.market)
    if (!g) { g = { market: q.market, label: q.market ? SUBJECTS_WORDING.markets[q.market] : '', quals: [] }; groups.push(g) }
    g.quals.push(q)
  }
  return groups
}

// Equal pills in balanced rows of at most five: 6 → 3 + 3, 10 → 5 + 5, 11 → 4 + 4 + 3, 12 → 4 + 4 + 4 (LE-1).
const COLS = ['grid-cols-1', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5'] as const
export function pillColumns(n: number): string {
  const rows = Math.max(1, Math.ceil(n / 5))
  const c = Math.ceil(n / rows)
  return COLS[Math.min(Math.max(c, 1), 5)]
}

/** The hero card's qualification pills: equal, clickable, each opening that qualification's practice questions
 * (EthioTax home) or, with to="study", that qualification's study home /study/<slug> (Accounting Body home, D579). */
export function QualificationPills({ quals, to = 'practice' }: { quals: readonly HomeQualification[]; to?: 'practice' | 'study' }) {
  return (
    <ul className={`grid ${pillColumns(quals.length)} gap-2`}>
      {quals.map(q => (
        <li key={q.slug}>
          <Link
            href={to === 'study' ? `/study/${q.slug}` : `/practice-questions?qualification=${q.slug}`}
            className={`flex items-center justify-center h-11 rounded-xl text-[11px] sm:text-xs font-bold tracking-wide ${q.style.badgeBg} ${q.style.badgeText} ring-1 ring-white/10 transition-all hover:-translate-y-0.5 hover:ring-2 hover:ring-gold-500 focus-visible:ring-2 focus-visible:ring-gold-500`}
            translate="no"
            aria-label={to === 'study' ? `${q.name}: study notes and practice questions` : `${q.name} practice questions`}
          >
            {q.name}
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** The question-bank card's rows, grouped by market when there is more than one. */
export function QuestionBankRows({ quals, linkClass }: { quals: readonly HomeQualification[]; linkClass: string }) {
  const groups = byMarket(quals)
  const showLabels = groups.length > 1 && groups.every(g => g.label)
  return (
    <div>
      {groups.map(g => (
        <div key={g.market || 'all'}>
          {showLabels ? (
            <p className="px-7 pt-4 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-600">{g.label}</p>
          ) : null}
          <ul className="divide-y divide-slate-100">
            {g.quals.map(q => (
              <li key={q.slug}>
                <Link href={`/practice-questions?qualification=${q.slug}`} className="group flex items-center gap-4 px-7 py-3.5 hover:bg-slate-50 transition-colors">
                  <span className={`w-[4.5rem] text-center text-xs font-bold px-2 py-1 rounded shrink-0 ${q.style.badgeBg} ${q.style.badgeText}`} translate="no">{q.name}</span>
                  <span className="flex-1 text-sm text-slate-600 leading-snug">{q.fullName}</span>
                  <span className={`text-sm font-semibold ${linkClass} transition-transform group-hover:translate-x-1`} aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

const MARKET_LINE: Partial<Record<Exclude<Subject['market'], ''>, string>> = {
  'uk-international': 'IFRS and UK professional qualifications',
  us: 'US GAAP and the US professional pathway',
}

function PathwayCard({ q }: { q: HomeQualification }) {
  return (
    <Link
      href={`/study/${q.slug}`}
      className="group flex flex-col h-full bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-200"
    >
      <div className={`h-1.5 brand-accent-bar ${q.style.accent}`} />
      <div className="p-6 flex flex-col flex-1">
        <div className="flex items-start justify-between mb-4">
          <span className={`text-xs font-bold px-2.5 py-1 rounded-md ${q.style.badgeBg} ${q.style.badgeText}`} translate="no">{q.name}</span>
        </div>
        <p className="text-xs text-slate-500 mb-4 leading-relaxed">{q.description}</p>
        <ul className="space-y-1.5 mb-5 flex-1">
          {q.highlights.map(h => (
            <li key={h} className="flex items-center gap-2 text-xs text-slate-600">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${q.style.accent}`} />
              {h}
            </li>
          ))}
        </ul>
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${q.style.badgeText}`}>
          <span>Browse <span translate="no">{q.name}</span> notes</span>
          <svg className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
          </svg>
        </span>
      </div>
    </Link>
  )
}

// Up to four cards a row; with five, 3 + 2 on tablets and one row on wide screens.
const FLAT = ['lg:grid-cols-1', 'lg:grid-cols-1', 'lg:grid-cols-2', 'lg:grid-cols-3', 'lg:grid-cols-4', 'lg:grid-cols-5'] as const

/**
 * The Qualification Pathways cards. Accounting Body with more than one market:
 * one panel per market side by side (the UK panel two cards wide, a smaller
 * market one card wide), so the two jurisdictions read at a glance. Otherwise
 * (one market, or EthioTax) one row of equal cards.
 */
export function PathwayGroups({ quals, grouped }: { quals: readonly HomeQualification[]; grouped: boolean }) {
  const groups = byMarket(quals)
  if (!grouped || groups.length < 2 || !groups.every(g => g.label)) {
    return (
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${FLAT[Math.min(quals.length, 5)]} gap-5 mb-8`}>
        {quals.map(q => <PathwayCard key={q.slug} q={q} />)}
      </div>
    )
  }
  const span = (n: number) => (n >= 3 ? 2 : 1)
  const total = groups.reduce((t, g) => t + span(g.quals.length), 0)
  return (
    <div className="mb-8">
      <div className={`grid grid-cols-1 ${total === 3 ? 'lg:grid-cols-3' : total === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-8 lg:gap-6`}>
        {groups.map(g => {
          const wide = span(g.quals.length) === 2
          return (
            <section key={g.market} className={`flex flex-col ${wide ? 'lg:col-span-2' : ''}`} aria-label={g.label}>
              <div className="mb-4 pb-3 border-b-2 border-navy-950 flex items-baseline justify-between gap-3">
                <h3 className="font-sans text-[11px] font-bold uppercase tracking-[0.18em] text-navy-950 whitespace-nowrap">{g.label}</h3>
                {g.market && MARKET_LINE[g.market] ? <p className="text-xs text-slate-600 text-right">{MARKET_LINE[g.market]}</p> : null}
              </div>
              <div className={`grid grid-cols-1 sm:grid-cols-2 ${wide ? 'lg:grid-cols-2' : 'lg:grid-cols-1'} gap-5 flex-1`}>
                {g.quals.map(q => <PathwayCard key={q.slug} q={q} />)}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
