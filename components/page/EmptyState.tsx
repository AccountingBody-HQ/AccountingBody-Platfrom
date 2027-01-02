// components/page/EmptyState.tsx — the PAGE STANDARD empty state (D453/D454).
// Never a bare sentence on an empty screen: an icon, a short title, one
// sentence saying what to do, ONE main next step, and 3–7 useful links (seven on the 404 page, D461).
// Server-safe and client-safe: no hooks, no browser storage.
import Link from '@/components/QuietLink'
import type { ReactNode } from 'react'

export type EmptyLink = { label: string; href: string }

export function EmptyState({
  icon,
  title,
  text,
  action,
  linksLabel,
  links,
  headingLevel = 2,
}: {
  icon: ReactNode
  title: string
  text: string
  action?: EmptyLink
  linksLabel?: string
  links?: EmptyLink[]
  headingLevel?: 1 | 2
}) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-12 md:px-12 md:py-14 text-center">
      <div className="w-14 h-14 rounded-2xl bg-navy-50 text-navy-700 flex items-center justify-center mx-auto mb-5" aria-hidden="true">
        {icon}
      </div>
      <Heading className="font-display text-2xl text-navy-950 mb-2 leading-tight">{title}</Heading>
      <p className="text-slate-600 text-base leading-relaxed max-w-md mx-auto">{text}</p>
      {action && (
        <Link
          href={action.href}
          className="inline-flex items-center gap-2 h-11 px-6 mt-6 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2"
        >
          {action.label}
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" />
          </svg>
        </Link>
      )}
      {links && links.length > 0 && (
        <div className="mt-10 pt-8 border-t border-slate-100">
          {linksLabel && <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">{linksLabel}</p>}
          <ul className="flex flex-wrap justify-center gap-2">
            {links.slice(0, 7).map(l => (
              <li key={`${l.label}|${l.href}`}>
                <Link
                  href={l.href}
                  className="inline-flex items-center h-9 px-4 rounded-full text-sm font-medium bg-slate-50 text-navy-800 border border-slate-200 hover:border-navy-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
