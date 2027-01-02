// components/eticpa/HeaderButtons.tsx — the two header buttons of the ETICPA
// pages (W3-6), in the PageHeader band: the same width (owner, 10 Dec), the
// first gold, the second outlined; the same classes as PageHeader's own hub
// buttons. `external` opens the ETICPA website in a new tab.
import Link from '@/components/QuietLink'

export type EticpaButton = { label: string; href: string; srOnly?: string; external?: boolean }

const MAIN = 'inline-flex items-center justify-center h-11 px-6 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950'
const SECOND = 'inline-flex items-center justify-center h-11 px-6 rounded-lg text-sm font-semibold border border-white/40 text-white hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-400'

export function EticpaHeaderButtons({ buttons }: { buttons: EticpaButton[] }) {
  if (buttons.length === 0) return null
  return (
    <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:max-w-md">
      {buttons.slice(0, 2).map((b, i) => {
        const cls = i === 0 ? MAIN : SECOND
        const inner = <>{b.label}{b.srOnly && <span className="sr-only">{`: ${b.srOnly}`}</span>}</>
        return b.external
          ? <a key={b.href} href={b.href} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>
          : <Link key={b.href} href={b.href} className={cls}>{inner}</Link>
      })}
    </div>
  )
}
