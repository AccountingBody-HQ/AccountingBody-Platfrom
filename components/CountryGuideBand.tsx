// components/CountryGuideBand.tsx — a slim band that points to the Country
// Guide (W4 extras, D661, D664). Accounting Body only (D652, D653): the
// pages that show it leave it out on EthioTax. No data read, no storage.
import Link from '@/components/QuietLink'

export const COUNTRY_GUIDE_BUTTON = 'Explore the country guides'

export function CountryGuideBand({ title, text }: { title: string; text: string }) {
  return (
    <section className="section-sm bg-slate-50">
      <div className="container-site">
        <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6 bg-white border border-slate-200 rounded-2xl shadow-sm px-6 py-5">
          <div className="w-11 h-11 rounded-xl bg-navy-50 text-navy-700 flex items-center justify-center shrink-0" aria-hidden="true">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18" /></svg>
          </div>
          <div className="flex-1 min-w-0">
            <span className="eyebrow mb-1 block">Country Guide</span>
            <h2 className="font-display text-xl text-navy-950 leading-snug">{title}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{text}</p>
          </div>
          <Link href="/countries"
            className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 hover:text-white transition-colors shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">
            {COUNTRY_GUIDE_BUTTON}
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
          </Link>
        </div>
      </div>
    </section>
  )
}
