// LF-3 (D508, D512, D513): the home page's "Latest from …" section as a news
// front page — a lead story, a numbered "Most recent" column and three more
// stories, framed by the accountant's double rule. Text only; gold is used
// only as text (subject labels and the numbers).
//
// Honest by design: while no item of the News pages and none with the "Latest" label is
// shown (news === false), the section says "New study notes" and shows dates only,
// so study notes never pose as news. Times and dates are London time.
import Link from '@/components/QuietLink'
import { resolveArticlePath } from '@/lib/canonical'
import type { FeaturedArticle } from '@/lib/featured-articles'

const ZONE = 'Europe/London'

function dayKey(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}
// The London calendar day before `now` ("dd/mm/yyyy"), worked out from the
// date itself: a London day is 23 or 25 hours long when the clocks change.
function prevDayKey(now: Date): string {
  const [day, month, year] = dayKey(now).split('/').map(Number)
  const p = new Date(Date.UTC(year, month - 1, day - 1))
  return `${String(p.getUTCDate()).padStart(2, '0')}/${String(p.getUTCMonth() + 1).padStart(2, '0')}/${p.getUTCFullYear()}`
}
function parse(iso?: string): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

// "Saturday 12 December 2026"
export function frontToday(now: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now).replace(',', '')
}
// "11 December 2026", or '' when the date is unknown.
export function frontDate(iso?: string): string {
  const d = parse(iso)
  return d ? new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(d) : ''
}
// The short stamp in "Most recent": "08:15" for today and "Yesterday" (news
// only), otherwise "9 Dec"; '' when the date is unknown.
export function frontStamp(iso: string | undefined, now: Date, news: boolean): string {
  const d = parse(iso)
  if (!d) return ''
  if (news) {
    if (dayKey(d) === dayKey(now)) return new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
    if (dayKey(d) === prevDayKey(now)) return 'Yesterday'
  }
  return new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: 'numeric', month: 'short' }).format(d)
}

/** Where an item stands: an article at its study address, a news item at its own (D1D). */
const hrefOf = (a: FeaturedArticle): string => a.href ?? resolveArticlePath(a)
const FLY = 'font-sans text-[11px] font-bold uppercase tracking-[0.18em] text-gold-600'

function DoubleRule({ rule }: { rule: string }) {
  return <div className={`h-[7px] border-t-[3px] ${rule}`} aria-hidden="true"><div className="h-[4px]" /><div className="border-b border-gold-500" /></div>
}

export default function LatestFront({ items, news, isEthioTax, now, newsPages = false }: { items: FeaturedArticle[]; news: boolean; isEthioTax: boolean; now: Date; newsPages?: boolean }) {
  if (items.length === 0) return null
  const [lead, ...rest] = items
  const rail = rest.slice(0, 4)
  const strip = rest.slice(4, 7)
  const site = isEthioTax ? 'EthioTax' : 'Accounting Body'
  const headingId = isEthioTax ? 'home-articles-et-heading' : 'home-articles-ab-heading'
  const ink = isEthioTax ? 'text-[#1A4731]' : 'text-navy-950'
  // Home revamp (D579): a title keeps its ink on hover (the global link hover would turn it gold-brown, which blends
  // into the paper); the thick gold underline is the hover cue.
  const inkHover = isEthioTax ? 'hover:text-[#1A4731]' : 'hover:text-navy-950'
  const rule = isEthioTax ? 'border-[#1A4731]' : 'border-navy-950'
  // With an item of the News pages among them the link leads there (D1D); before, to the study notes, as it did.
  const allLabel = newsPages ? 'All news and analysis' : news ? 'All news and updates' : 'All study notes', allHref = newsPages ? '/news' : '/articles'
  // Most items are study notes even then: the button under the section keeps leading to them.
  const endLabel = newsPages ? 'All study notes' : allLabel
  const leadDate = frontDate(lead.published_at)
  const leadMeta = [leadDate, lead.read_time ? `${lead.read_time} min read` : ''].filter(Boolean).join(' · ')
  const long = lead.title.length > 70

  return (
    <section className="py-16 md:py-24" style={{ backgroundColor: '#F5F0E6' }} aria-labelledby={headingId}>
      <div className="container-site">
        <DoubleRule rule={rule} />
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 pt-6 pb-5">
          <div>
            <p className={`${FLY} mb-3`}>{news ? 'News · Updates · Insight' : 'New study notes'}</p>
            <h2 id={headingId} className={`font-display ${ink} text-[2.6rem] sm:text-5xl lg:text-[4.25rem] leading-[0.98]`} style={{ letterSpacing: '-0.022em' }}>
              Latest from {site}{isEthioTax ? null : <span className="font-sans font-normal ml-1" style={{ fontSize: '0.3em', verticalAlign: '1.45em' }}>®</span>}
            </h2>
          </div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-600 md:text-right md:pb-2">{frontToday(now)}</p>
        </div>
        <div className={`border-t ${rule}`} />

        <div className="grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-[1fr_auto]">
          {/* lead */}
          <div className="lg:col-span-8 lg:row-start-1 pt-9 lg:pr-12">
            {lead.category_title ? <p className={FLY}>{lead.category_title}</p> : null}
            <h3 className={`font-display ${ink} mt-3 leading-[1.06] ${long ? 'text-[1.9rem] md:text-[2.6rem] max-w-[24ch]' : 'text-[2.1rem] md:text-[3.25rem] max-w-[19ch]'}`} style={{ letterSpacing: '-0.018em' }}>
              <Link href={hrefOf(lead)} className={`${ink} transition-colors ${inkHover} hover:underline decoration-gold-500 decoration-[3px] underline-offset-[7px]`}>{lead.title}</Link>
            </h3>
            {lead.excerpt ? <p className="mt-5 text-[1.15rem] md:text-[1.25rem] leading-relaxed text-slate-700 max-w-[52ch] line-clamp-3">{lead.excerpt}</p> : null}
            {leadMeta ? <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.16em] text-slate-600">{leadMeta}</p> : null}
          </div>

          {/* most recent: after the lead on phones, the right-hand column on wide screens */}
          {rail.length > 0 ? (
            <div className="lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:row-span-2 pt-10 lg:pt-9 lg:pl-12 lg:border-l border-slate-300">
              <h3 className={`font-sans text-[11px] font-bold uppercase tracking-[0.2em] ${ink} pb-3 border-b-2 border-gold-500`}>{news ? 'Most recent' : 'Newest notes'}</h3>
              <ol>
                {rail.map((a, i) => {
                  const stamp = frontStamp(a.published_at, now, news)
                  return (
                    <li key={a.id} className="grid grid-cols-[2.25rem_1fr] gap-3 py-5 border-b border-slate-300">
                      <span className="font-display text-[2.1rem] leading-[0.9] text-gold-600" aria-hidden="true">{i + 1}</span>
                      <div>
                        {a.category_title ? <p className={FLY}>{a.category_title}</p> : null}
                        <h4 className={`font-display ${ink} mt-1.5 text-[1.12rem] leading-snug`}>
                          <Link href={hrefOf(a)} className={`${ink} transition-colors ${inkHover} hover:underline decoration-gold-500 decoration-2 underline-offset-4`}>{a.title}</Link>
                        </h4>
                        {stamp ? <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-600">{stamp}</p> : null}
                      </div>
                    </li>
                  )
                })}
              </ol>
              <Link href={allHref} className={`group mt-6 inline-flex items-center gap-1.5 text-sm font-semibold ${ink} border-b-2 border-gold-500 pb-0.5 transition-colors hover:text-gold-600`}>
                {allLabel} <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span>
              </Link>
            </div>
          ) : null}

          {/* three more */}
          {strip.length > 0 ? (
            <div className="lg:col-span-8 lg:row-start-2 pt-10 lg:pr-12">
              <div className="border-t border-slate-300 pt-7 grid grid-cols-1 sm:grid-cols-3 gap-y-8 sm:divide-x divide-slate-300">
                {strip.map((a, i) => {
                  const date = frontDate(a.published_at)
                  return (
                    <div key={a.id} className={i === 0 ? 'sm:pr-6' : i === 1 ? 'sm:px-6' : 'sm:pl-6'}>
                      {a.category_title ? <p className={FLY}>{a.category_title}</p> : null}
                      <h4 className={`font-display ${ink} mt-2 text-[1.3rem] leading-[1.2]`}>
                        <Link href={hrefOf(a)} className={`${ink} transition-colors ${inkHover} hover:underline decoration-gold-500 decoration-2 underline-offset-4`}>{a.title}</Link>
                      </h4>
                      {a.excerpt ? <p className="mt-2.5 text-[0.95rem] leading-relaxed text-slate-600 line-clamp-3">{a.excerpt}</p> : null}
                      {date ? <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-600">{date}</p> : null}
                    </div>
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="mt-12"><DoubleRule rule={rule} /></div>
        <div className="pt-5 flex flex-wrap items-center justify-between gap-4">
          <p className="font-sans text-[11px] font-bold uppercase tracking-[0.2em] text-slate-600">
            {news ? 'Every story, every subject — free to read' : 'Every note, every subject — free to read'}
          </p>
          <Link
            href="/articles"
            className={`group inline-flex items-center gap-2 h-11 px-6 text-sm font-semibold text-white border-b-[3px] border-gold-500 transition-colors hover:bg-gold-500 ${isEthioTax ? 'bg-[#1A4731] hover:text-[#0f2d1e]' : 'bg-navy-950 hover:text-navy-950'}`}
          >
            {endLabel} <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span>
          </Link>
        </div>
      </div>
    </section>
  )
}
