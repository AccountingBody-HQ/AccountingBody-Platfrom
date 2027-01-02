// /contributors — the Contributor Network (CN-1; D646, D672, D673). Who can
// join, what contributors do, what they get and how it works, with the two
// way to apply: ONE form for students, professionals and freelancers
// (/contributors/apply; A1-2). The member form is for introductions. Accounting Body only for now (the
// EthioTax version is CN-4, D653): on EthioTax the address forwards (308) to
// the home. No database read, no device storage.
import Link from '@/components/QuietLink'
import type { Metadata } from 'next'
import { permanentRedirect } from 'next/navigation'
import { ownerCanonical } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'
import { CONTRIBUTOR_PAGE } from '@/lib/student-contributor'
import { PageHeader } from '@/components/page/PageHeader'
import StructuredData from '@/components/StructuredData'
import { webPageSchema } from '@/lib/structured-data'

// The 308 on EthioTax needs a dynamic page.
export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: CONTRIBUTOR_PAGE.title,
    description: CONTRIBUTOR_PAGE.intro,
    ...ownerCanonical('accountingbody', '/contributors'),
  }
}

const MAIN_BUTTON = 'inline-flex items-center justify-center gap-2 h-11 px-6 rounded-lg text-sm font-semibold bg-navy-950 text-white hover:bg-navy-900 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2'
const SECOND_BUTTON = 'inline-flex items-center justify-center h-11 px-6 rounded-lg text-sm font-semibold border border-slate-300 text-navy-950 hover:border-navy-400 hover:text-navy-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2'

function Tick() {
  return (
    <svg className="w-4 h-4 shrink-0 mt-0.5 text-gold-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
    </svg>
  )
}

export default async function ContributorsPage() {
  const { isEthioTax } = await getRequestBrand()
  // CN-1 is Accounting Body's; the EthioTax version comes later (CN-4).
  if (isEthioTax) permanentRedirect('/')
  const p = CONTRIBUTOR_PAGE
  return (
    <div>
      <StructuredData isEthioTax={isEthioTax} data={[webPageSchema({ type: 'WebPage', name: p.title, description: p.intro, url: ownerCanonical('accountingbody', '/contributors').openGraph.url })]} />

      <PageHeader
        kind="hub"
        isEthioTax={false}
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Firms & Freelancers', href: '/firms-freelancers' }, { label: p.title }]}
        eyebrow="Join our network"
        title={p.title}
        intro={p.intro}
      />

      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-2xl mb-10">
            <span className="eyebrow mb-3 block">Who can join</span>
            <h2 className="section-title mb-4">Two ways to contribute</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {p.who.map((w, i) => (
              <div key={w.title} className="flex flex-col bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-8">
                <h3 className="font-display text-2xl text-navy-950 leading-snug mb-2">{w.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed mb-6 flex-1">{w.text}</p>
                {i === 0 ? (
                  <Link href="/contributors/apply?kind=student" className={MAIN_BUTTON}>Apply as a student</Link>
                ) : (
                  <Link href="/contributors/apply?kind=professional" className={SECOND_BUTTON}>Apply as a professional</Link>
                )}
              </div>
            ))}
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mt-6">
            Qualified, and want us to introduce customers to you? That is our professional network:{' '}
            <Link href="/firms-freelancers/join" className="font-semibold text-navy-800 hover:text-navy-950 underline">Apply to join our network</Link>.
          </p>
        </div>
      </section>

      <section className="section bg-white">
        <div className="container-site grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16">
          <div>
            <span className="eyebrow mb-3 block">What you do</span>
            <h2 className="section-title mb-6">Practical work on real rules</h2>
            <ul className="space-y-4">
              {p.tasks.map(t => (
                <li key={t} className="flex gap-3 text-slate-700 leading-relaxed"><Tick />{t}</li>
              ))}
            </ul>
          </div>
          <div>
            <span className="eyebrow mb-3 block">What you get</span>
            <h2 className="section-title mb-6">Credit, experience and support</h2>
            <ul className="space-y-4">
              {p.rewards.map(r => (
                <li key={r} className="flex gap-3 text-slate-700 leading-relaxed"><Tick />{r}</li>
              ))}
            </ul>
            <p className="text-sm text-slate-500 leading-relaxed mt-6">All our study notes, practice questions and courses stay free for everyone.</p>
          </div>
        </div>
      </section>

      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-2xl mb-10">
            <span className="eyebrow mb-3 block">How it works</span>
            <h2 className="section-title">From application to published work</h2>
          </div>
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {p.steps.map((s, i) => (
              <li key={s.title} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                <span className="w-9 h-9 rounded-full bg-navy-950 text-white text-sm font-semibold flex items-center justify-center mb-4" aria-hidden="true">{i + 1}</span>
                <h3 className="font-display text-lg text-navy-950 mb-2">{s.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-col sm:flex-row gap-3">
            <Link href="/contributors/apply?kind=student" className={MAIN_BUTTON}>Apply as a student</Link>
            <Link href="/contributors/apply?kind=professional" className={SECOND_BUTTON}>Apply as a professional</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
