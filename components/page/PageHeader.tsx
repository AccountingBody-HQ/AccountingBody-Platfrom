// components/page/PageHeader.tsx — the PAGE STANDARD header (D453/D454).
// One header, three kinds, the same paddings on every page:
//   hub    — section front doors (study, jobs, practice …): eyebrow, title
//            with an optional gold second line, one-line intro, up to two
//            buttons.
//   detail — one item (a note, a job, a subject): breadcrumb, eyebrow,
//            title, a short facts row.
//   quiet  — legal and utility pages (saved jobs, 404, policies): eyebrow,
//            title, one line (a date or a short note).
// `children` (optional): a tool that belongs in the band under the header
// text, such as the jobs search box (W2-2); full container width.
// Colours stay exactly as today (D453): navy band on Accounting Body, the
// EthioTax green on EthioTax, gold accents, white title. Server-safe and
// client-safe: no hooks, no browser storage.
// `brandFromCss` (W3-1): for a page that must not read the request brand
// (/study/<subject>, D318), the band takes the navy class that the EthioTax
// <html> already turns green (app/globals.css, ET-3) — the same two colours.
import Link from '@/components/QuietLink'
import type { ReactNode } from 'react'

export type PageHeaderKind = 'hub' | 'detail' | 'quiet'
export type Crumb = { label: string; href?: string }
export type HeaderAction = { label: string; href: string }

const PAD: Record<PageHeaderKind, string> = {
  hub: 'pt-14 pb-14 md:pt-20 md:pb-20',
  detail: 'pt-10 pb-12 md:pt-12 md:pb-14',
  quiet: 'pt-10 pb-10 md:pt-14 md:pb-12',
}
const TITLE: Record<PageHeaderKind, string> = {
  hub: 'text-[clamp(2.25rem,5vw,3.5rem)]',
  detail: 'text-[clamp(1.875rem,4vw,2.75rem)]',
  quiet: 'text-[clamp(1.875rem,4vw,2.5rem)]',
}

export function PageHeader({
  kind,
  isEthioTax = false,
  crumbs,
  eyebrow,
  title,
  accent,
  intro,
  actions,
  facts,
  titleTag = 'h1',
  brandFromCss = false,
  children,
}: {
  kind: PageHeaderKind
  isEthioTax?: boolean
  crumbs?: Crumb[]
  eyebrow?: string
  title: string
  /** hub only: a second title line in gold */
  accent?: string
  /** one line under the title (hub: the intro; quiet: a date or note) */
  intro?: ReactNode
  /** hub only: at most two, always the same width (owner, 10 Dec: symmetry); the first is the gold main button */
  actions?: HeaderAction[]
  /** detail only: short facts shown as a row of chips */
  facts?: string[]
  /** 'p' only where the page body already holds the page's one h1 (a mock exam's own card). */
  titleTag?: 'h1' | 'p'
  /** the band colour from the page's brand class instead of isEthioTax (no request brand read) */
  brandFromCss?: boolean
  /** a tool shown in the band under the header text (e.g. a search box) */
  children?: ReactNode
}) {
  const Title = titleTag
  const band = isEthioTax ? '#1A4731' : '#0C1A3D'
  return (
    <section className={`relative overflow-hidden ${PAD[kind]}${brandFromCss ? ' bg-navy-950' : ''}`} style={brandFromCss ? undefined : { background: band }}>
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div
          className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[70%] opacity-20"
          style={{ background: 'radial-gradient(ellipse at center top, rgba(201,152,42,0.3) 0%, transparent 70%)' }}
        />
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)', backgroundSize: '60px 60px' }}
        />
      </div>
      <div className="container-site relative z-10">
        {crumbs && crumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-6 md:mb-8">
            <ol className="flex flex-wrap items-center gap-2 text-sm text-white/70">
              {crumbs.map((c, i) => (
                <li key={`${c.label}-${i}`} className="flex items-center gap-2">
                  {i > 0 && (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                    </svg>
                  )}
                  {c.href ? (
                    <Link href={c.href} className="text-white/70 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400">
                      {c.label}
                    </Link>
                  ) : (
                    <span aria-current="page">{c.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className="max-w-3xl">
          {eyebrow && <span className="eyebrow text-gold-400 mb-3 block">{eyebrow}</span>}
          <Title className={`font-display text-white leading-[1.1] mb-3 ${TITLE[kind]}`} style={{ letterSpacing: '-0.02em' }}>
            {title}
            {kind === 'hub' && accent && <span className="block text-gold-400">{accent}</span>}
          </Title>
          {intro && (
            <p className={kind === 'quiet' ? 'text-white/75 text-sm leading-relaxed' : 'text-white/75 text-lg leading-relaxed max-w-2xl'}>
              {intro}
            </p>
          )}
          {kind === 'detail' && facts && facts.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Key facts">
              {facts.map(f => (
                <li key={f} className="text-xs font-medium text-white/85 bg-white/10 border border-white/15 rounded-full px-3 py-1">
                  {f}
                </li>
              ))}
            </ul>
          )}
          {kind === 'hub' && actions && actions.length > 0 && (
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:max-w-md">
              {actions.slice(0, 2).map((a, i) => (
                <Link
                  key={a.href}
                  href={a.href}
                  className={'justify-center ' + (
                    i === 0
                      ? 'inline-flex items-center h-11 px-6 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950'
                      : 'inline-flex items-center h-11 px-6 rounded-lg text-sm font-semibold border border-white/40 text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400'
                  )}
                >
                  {a.label}
                </Link>
              ))}
            </div>
          )}
        </div>
        {children && <div className="mt-8">{children}</div>}
      </div>
    </section>
  )
}
