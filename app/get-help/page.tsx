import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { canonicalMetadata } from '@/lib/canonical'
import { getRequestBrand } from '@/lib/brand-server'

// Moved here from ./layout.tsx: that layout also wraps /get-help/[slug], so a
// canonical/openGraph.url defined at the layout level was being applied,
// unchanged, to every dynamic slug under it too — not just this index page.
// Title/description/openGraph sub-fields are carried over verbatim; only
// alternates.canonical and openGraph.url are corrected.
// BL-1 (D458/D459): Accounting Body's own title and description; the
// EthioTax view keeps its wording below unchanged.
const AB_GET_HELP_TITLE = 'Find an Accountant, Tax Adviser or Auditor | Accounting Body'
const AB_GET_HELP_DESCRIPTION = "Ask Accounting Body for a free introduction to an independent accountant, tax adviser, auditor or business adviser. Payroll, Employer of Record and company set-up are delivered by us."

export async function generateMetadata(): Promise<Metadata> {
  const { alternates, openGraph } = await canonicalMetadata('/get-help')
  const { isEthioTax } = await getRequestBrand()
  if (!isEthioTax) {
    return {
      title: { absolute: AB_GET_HELP_TITLE },
      description: AB_GET_HELP_DESCRIPTION,
      alternates,
      openGraph: {
        title: AB_GET_HELP_TITLE,
        description: AB_GET_HELP_DESCRIPTION,
        siteName: 'Accounting Body',
        locale: 'en_GB',
        type: 'website',
        url: openGraph.url,
      },
    }
  }
  return {
    title: { absolute: 'Get Help | EthioTax' },
    description: 'Ask EthioTax for a free introduction to an independent accountant, tax adviser, auditor or business adviser for the Ethiopian community. Payroll, Employer of Record and company formation in Ethiopia are delivered by us.',
    alternates,
    openGraph: {
      title: { absolute: 'Get Help | EthioTax' },
      description: 'Ask EthioTax for a free introduction to an independent accountant, tax adviser, auditor or business adviser for the Ethiopian community. Payroll, Employer of Record and company formation in Ethiopia are delivered by us.',
      siteName: 'EthioTax',
      locale: 'en_GB',
      type: 'website',
      url: openGraph.url,
    },
  }
}

const etServices = [
  {
    category: 'Accounting & Bookkeeping',
    href: '/get-help/accounting-bookkeeping',
    description: 'An introduction to an accountant or bookkeeper for your books, annual accounts and management reports.',
    bullets: ['Monthly & quarterly bookkeeping', 'Annual accounts preparation', 'Xero, QuickBooks & Sage setup', 'ETICPA-standard Ethiopian accounts'],
  },
  {
    category: 'Tax Filing & Compliance',
    href: '/get-help/tax-filing-compliance',
    description: 'An introduction to a tax adviser for UK, US, Canadian or Ethiopian tax returns.',
    bullets: ['UK Self Assessment & corporation tax', 'US Federal returns, FBAR & FATCA', 'Ethiopian income & business tax', 'Cross-border tax planning & relief'],
  },
  {
    category: 'Business Consulting',
    href: '/get-help/business-consulting',
    description: 'An introduction to a business adviser for business plans, strategy and setting up or investing in a business in Ethiopia.',
    bullets: ['Business plan & financial modelling', 'Diaspora investment in Ethiopia', 'Market entry & exit planning', 'Business performance & valuation'],
  },
  {
    category: 'Payroll Services',
    href: '/get-help/payroll-services',
    description: 'Delivered by us in Ethiopia, through our own entity there: payroll, and Employer of Record if you have no company in Ethiopia.',
    bullets: ['Monthly payroll for staff in Ethiopia', 'Income tax & pension declarations', 'Payslips & payroll reports', 'Employer of Record in Ethiopia'],
  },
  {
    category: 'Company Formation',
    href: '/get-help/company-formation',
    description: 'Company set-up and registration in Ethiopia, done by us through our own entity there.',
    bullets: ['Business registration in Ethiopia', 'Trade licence & sector permits', 'Tax registration (TIN & VAT)', 'Company secretarial filings'],
  },
  {
    category: 'Audit & Assurance',
    href: '/get-help/audit-assurance',
    description: 'An introduction to an independent, registered audit firm for a statutory audit, an ETICPA-standard audit or an assurance report.',
    bullets: ['Statutory audit — registered auditors only', 'ETICPA-standard audit for Ethiopian entities', 'Internal audit & controls review', 'Due diligence for acquisitions'],
  },
  {
    category: 'Financial Planning',
    href: '/get-help/financial-planning-advisory',
    description: 'An introduction to an accountant for budgets, cash flow forecasts and business funding plans.',
    bullets: ['Personal and household budgets', 'Cash flow forecasts', 'Figures for a lender or investor', 'No investment, pension or insurance advice'],
  },
]

const etProcess = [
  { step: '01', title: 'Tell Us What You Need', desc: 'By WhatsApp or the form on each service page, in English, Amharic or Afaan Oromoo. We aim to reply within one working day.' },
  { step: '02', title: 'We Look for a Match', desc: 'We look in our network for an independent professional who has told us they do this work. We cannot promise that one is available.' },
  { step: '03', title: 'You Agree to Be Introduced', desc: 'With your agreement we pass your name, contact details and request to the professional, and we tell you who they are.' },
  { step: '04', title: 'You Agree the Work', desc: 'The professional contacts you and agrees the work and their fee with you directly, in their own engagement letter. Your agreement is with them.' },
  { step: '05', title: 'They Do the Work', desc: 'They alone are responsible for their work and advice. If you are unhappy with it, raise it with them, and tell us as well.' },
]

function ServiceIcon({ category }: { category: string }) {
  const style = { width: 28, height: 28 }
  if (category === 'Accounting & Bookkeeping') return (
    <svg {...style} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4" y="2" width="14" height="24" rx="2" stroke="#C9982A" strokeWidth="1.8"/>
      <rect x="4" y="2" width="4" height="24" fill="#C9982A" fillOpacity="0.2" rx="1"/>
      <path d="M10 8h6M10 13h6M10 18h4" stroke="white" strokeWidth="1.7" strokeLinecap="round"/>
      <path d="M22 8v12M20 8h4M20 20h4" stroke="#C9982A" strokeWidth="1.6" strokeLinecap="round"/>
    </svg>
  )
  if (category === 'Tax Filing & Compliance') return (
    <svg {...style} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M6 3h16v22l-2.5-1.8-2.5 1.8-2.5-1.8-2.5 1.8-2.5-1.8-2.5 1.8V3z" stroke="#C9982A" strokeWidth="1.8" strokeLinejoin="round"/>
      <path d="M10 10h8M10 14h8M10 18h5" stroke="white" strokeWidth="1.7" strokeLinecap="round"/>
      <path d="M10 7h3" stroke="#C9982A" strokeWidth="1.4" strokeLinecap="round"/>
    </svg>
  )
  if (category === 'Business Consulting') return (
    <svg {...style} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="17" width="5" height="8" rx="1" fill="#C9982A" fillOpacity="0.35" stroke="#C9982A" strokeWidth="1.5"/>
      <rect x="11" y="12" width="5" height="13" rx="1" fill="#C9982A" fillOpacity="0.55" stroke="#C9982A" strokeWidth="1.5"/>
      <rect x="19" y="5" width="5" height="20" rx="1" fill="#C9982A" stroke="#C9982A" strokeWidth="1.5"/>
      <path d="M3 24h22" stroke="white" strokeWidth="1.7" strokeLinecap="round"/>
      <path d="M5 15l7-7 4 4 7-9" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
  if (category === 'Payroll Services') return (
    <svg {...style} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="8" width="24" height="14" rx="2.5" stroke="#C9982A" strokeWidth="1.8"/>
      <path d="M2 13h24" stroke="#C9982A" strokeWidth="1.6"/>
      <rect x="6" y="17" width="8" height="3" rx="1.5" fill="#C9982A"/>
      <circle cx="21" cy="18.5" r="2" fill="white" fillOpacity="0.3"/>
      <circle cx="24" cy="18.5" r="2" fill="white" fillOpacity="0.6"/>
    </svg>
  )
  if (category === 'Company Formation') return (
    <svg {...style} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="10" width="15" height="17" rx="1.5" stroke="#C9982A" strokeWidth="1.8"/>
      <path d="M17 14h9v13H17" stroke="#C9982A" strokeWidth="1.8" strokeLinejoin="round"/>
      <path d="M6 14h4M6 18h4M6 22h4" stroke="white" strokeWidth="1.6" strokeLinecap="round"/>
      <path d="M20 18h4M20 22h4" stroke="#C9982A" strokeWidth="1.4" strokeLinecap="round"/>
      <path d="M8 27v-5h3v5" stroke="#C9982A" strokeWidth="1.5" strokeLinejoin="round"/>
    </svg>
  )
  if (category === 'Audit & Assurance') return (
    <svg {...style} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="3" width="22" height="22" rx="3.5" stroke="#C9982A" strokeWidth="1.8"/>
      <path d="M8 14l5 5 8-9" stroke="#C9982A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M3 10h4M3 18h4" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  )
  return (
    <svg {...style} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M3 24h22" stroke="#C9982A" strokeWidth="1.8" strokeLinecap="round"/>
      <path d="M5 20l7-9 5 5 7-11" stroke="#C9982A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="5" cy="20" r="2" fill="white"/>
      <circle cx="12" cy="11" r="2" fill="white"/>
      <circle cx="17" cy="16" r="2" fill="white"/>
      <circle cx="24" cy="5" r="2.5" fill="#C9982A"/>
    </svg>
  )
}

export default async function GetHelpPage() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'

  if (isEthioTax) {
    return (
      <div className="min-h-screen bg-[#F7F8F4]">

        {/* HERO */}
        <section className="py-20 bg-[#1A4731]">
          <div className="max-w-5xl mx-auto px-6">
            <div className="max-w-3xl">
              <nav className="flex items-center gap-2 text-sm mb-6">
                <a href="/" style={{ color: '#e8b030' }}>Home</a>
                <span className="text-green-200 mx-1">›</span>
                <span className="text-green-200">Get Help</span>
              </nav>
              <h1 className="font-display text-white text-4xl md:text-5xl mb-6">
                Find the right professional,<br />through EthioTax
              </h1>
              <p className="text-green-100 text-xl max-w-3xl mb-4">
                Tell us what you need. We introduce you to an independent accountant, tax adviser, auditor or business adviser. The introduction is free, and your agreement is with the professional.
              </p>
              <p className="text-green-100 text-xl max-w-3xl mb-10">
                <strong className="font-semibold text-white">Payroll, Employer of Record and Company Formation</strong> are our own services: we run them in Ethiopia, through our own entity there.{' '}
                <a href="/get-help/payroll-services" className="text-white underline underline-offset-4 decoration-[#C9982A] hover:text-[#C9982A] whitespace-nowrap">See Payroll Services →</a>
              </p>
              <div className="flex flex-col sm:flex-row items-stretch gap-3">
                <a href="/wa" target="_blank" rel="noopener noreferrer"
                  className="sm:flex-1 inline-flex items-center justify-center gap-2 h-13 px-7 text-sm font-bold rounded-xl hover:opacity-90 transition-opacity"
                  style={{ backgroundColor: '#C9982A', color: '#0f2d1e' }}>
                  Talk to us on WhatsApp
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </a>
                <a href="#services"
                  className="sm:flex-1 inline-flex items-center justify-center h-13 px-7 text-sm font-semibold rounded-xl transition-all hover:opacity-90 whitespace-nowrap"
                  style={{ border: '2px solid #C9982A', color: '#e8b030', background: 'transparent' }}>
                  View all services
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </a>
                <a href="/jobs"
                  className="sm:flex-1 inline-flex items-center justify-center gap-2 h-13 px-7 text-sm font-semibold rounded-xl hover:opacity-80 transition-all border-2 border-white/40 text-white whitespace-nowrap">
                  Find work or hire talent
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* TRUST BAR */}
        <section className="bg-white border-b border-[#e8f0eb] py-8">
          <div className="container-site">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { value: 'Free', label: 'Introduction', sub: 'No charge to you' },
                { value: 'Direct', label: 'Your Agreement', sub: 'With the professional' },
                { value: 'Confirmed', label: 'Registrations', sub: 'By each professional, to us' },
                { value: '1 day', label: 'Our Reply', sub: 'Our aim, on working days' },
              ].map(stat => (
                <div key={stat.value} className="text-center py-4 px-2">
                  <p className="font-display text-[28px] font-extrabold text-[#1A4731] mb-1"><span translate="no"><span translate="no">{stat.value}</span></span></p>
                  <p className="text-[#1A4731] text-[13px] font-semibold mb-0.5">{stat.label}</p>
                  <p className="text-slate-500 text-[12px]">{stat.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section id="services" className="py-20 md:py-24">
          <div className="container-site">
            <div className="max-w-2xl mb-14">
              <p className="text-[#1A4731] text-[11px] font-bold uppercase tracking-[0.12em] mb-3">What You Can Ask For</p>
              <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-gray-900 mb-4">
                Professional help for the Ethiopian community
              </h2>
              <p className="text-gray-500 text-lg leading-relaxed">
                For accounting, tax, audit and advisory work we introduce you to an independent professional, and your agreement is with them. Payroll, Employer of Record and company formation are delivered by us. You can write to us in English, Amharic or Afaan Oromoo.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Talent Placement card — first, matches service card style */}
              <a href="/jobs"
                className="group flex flex-col bg-white rounded-2xl p-6 md:p-8 hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 no-underline"
                style={{ border: '1px solid #e2e8f0', borderLeft: '4px solid #1A4731' }}>
                <div className="flex items-start gap-5 mb-5">
                  <div className="w-[52px] h-[52px] rounded-xl bg-[#1A4731] flex items-center justify-center shrink-0">
                    <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
                      <path d="M14 4a5 5 0 1 1 0 10A5 5 0 0 1 14 4z" stroke="#C9982A" strokeWidth="1.8"/>
                      <path d="M4 24c0-5.523 4.477-10 10-10s10 4.477 10 10" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
                      <path d="M19 14l3 3-3 3" stroke="#C9982A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </div>
                  <div>
                    <h3 className="font-display text-[17px] font-bold text-gray-900 mb-1.5">Talent Placement</h3>
                    <p className="text-gray-500 text-sm leading-relaxed">We place Ethiopian finance professionals in permanent and contract roles globally. ACCA, CIMA, ETICPA and CPA credentials recognised.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-6 pl-[72px]">
                  {['Fully managed placement', 'No direct employer contact', '90-day replacement guarantee', 'Global diaspora coverage'].map(b => (
                    <div key={b} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C9982A] shrink-0 mt-[7px]" />
                      <span className="text-gray-600 text-[13px] leading-snug">{b}</span>
                    </div>
                  ))}
                </div>
                <div className="pl-[72px] flex items-center justify-between pt-4 border-t border-gray-100">
                  <span className="text-gold-600 text-[13px] font-bold">Find out more →</span>
                  <span className="text-slate-500 text-[12px]">Not a job board</span>
                </div>
              </a>
              {etServices.map((s) => (
                <a key={s.category} href={s.href}
                  className="group flex flex-col bg-white rounded-2xl p-6 md:p-8 hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 no-underline" style={{border: "1px solid #e2e8f0", borderLeft: "4px solid #1A4731"}}>
                  <div className="flex items-start gap-5 mb-5">
                    <div className="w-[52px] h-[52px] rounded-xl bg-[#1A4731] flex items-center justify-center shrink-0">
                      <ServiceIcon category={s.category} />
                    </div>
                    <div>
                      <h3 className="font-display text-[17px] font-bold text-gray-900 mb-1.5">{s.category}</h3>
                      <p className="text-gray-500 text-sm leading-relaxed">{s.description}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-6 pl-[72px]">
                    {s.bullets.map(b => (
                      <div key={b} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#C9982A] shrink-0 mt-[7px]" />
                        <span className="text-gray-600 text-[13px] leading-snug">{b}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pl-[72px] flex items-center justify-between pt-4 border-t border-gray-100">
                    <span className="text-gold-600 text-[13px] font-bold">Find out more →</span>
                    <span className="text-slate-500 text-[12px]">Free to ask</span>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* PROCESS */}
        <section className="bg-[#1A4731] py-20 md:py-24">
          <div className="container-site">
            <div className="text-center mb-14">
              <p className="text-gold-400 text-[11px] font-bold uppercase tracking-[0.12em] mb-4">How It Works</p>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-white tracking-tight mb-4">
                Five steps to an introduction
              </h2>
              <p className="text-white/70 text-lg max-w-md mx-auto">
                The introduction is free. The work is between you and the professional.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-8 max-w-5xl mx-auto">
              {etProcess.map((item) => (
                <div key={item.step} className="flex flex-col items-center text-center">
                  <div className="w-[52px] h-[52px] rounded-full bg-[#C9982A] flex items-center justify-center text-[#163d2a] font-extrabold text-base mb-4 shrink-0">
                    {item.step}
                  </div>
                  <h3 className="font-display text-white text-[15px] font-bold mb-2">{item.title}</h3>
                  <p className="text-white/70 text-[12px] leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* DISCLAIMER */}
        <section className="py-12 bg-white border-t" style={{ borderColor: '#e8f0eb' }}>
          <div className="max-w-5xl mx-auto px-6">
            <p className="text-slate-500 text-xs leading-relaxed max-w-3xl">
              EthioTax introduces you to independent professionals. We do not provide accountancy, audit, tax or other professional advice or services, and we do not supervise or check the work of the professionals we introduce. Your agreement is with the professional, who alone is responsible for the work and the fee. Professionals confirm their qualifications and registrations to us when they join and each year. A professional you engage may pay us a commission for the introduction; they must tell you about it in writing before you engage them. Payroll, Employer of Record and company formation in Ethiopia are separate services that we deliver ourselves, through our own entity there, under a signed agreement.
            </p>
          </div>
        </section>

        {/* CTA */}
        <section className="bg-white border-t border-[#e8f0eb] py-20">
          <div className="container-site">
            <div className="max-w-lg mx-auto text-center">
              <h2 className="font-display text-3xl md:text-4xl font-bold text-[#1A4731] tracking-tight mb-4">
                Ready to get started?
              </h2>
              <p className="text-gray-500 text-lg leading-relaxed mb-10">
                Contact EthioTax today. We aim to reply within one working day, in English, Amharic or Afaan Oromoo.
              </p>
              <div className="flex flex-col sm:flex-row justify-center gap-3">
                <a href="/wa" target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center justify-center h-[52px] w-full sm:w-[220px] bg-[#1A4731] text-white text-sm font-bold rounded-xl hover:opacity-90 transition-opacity">
                  Talk to us on WhatsApp
                </a>
                <a href="/contact"
                  className="inline-flex items-center justify-center h-[52px] w-full sm:w-[220px] border-2 border-[#1A4731] text-[#1A4731] text-sm font-semibold rounded-xl hover:bg-[#f0f7f4] transition-colors">
                  Send us a message
                </a>
              </div>
            </div>
          </div>
        </section>

      </div>
    )
  }

  return (
    <div className="bg-surface">
      <section className="relative overflow-hidden bg-navy-950 py-20 md:py-28">
        <div className="container-site relative z-10">
          <div className="max-w-3xl">
            <span className="eyebrow text-gold-400 mb-5 block">Accounting Body — Get Help</span>
            <h1 className="font-display text-white text-4xl md:text-5xl lg:text-6xl mb-6 leading-tight" style={{ letterSpacing: '-0.02em' }}>
              Find the right professional,<br />through Accounting Body
            </h1>
            <p className="text-white/60 text-xl leading-relaxed mb-4 max-w-2xl">
              Tell us what you need. We introduce you to an independent accountant, tax adviser, auditor or business adviser in our network. The introduction is free, and your agreement is with the professional.
            </p>
            <p className="text-white/60 text-xl leading-relaxed mb-10 max-w-2xl">
              <strong className="font-semibold text-white">Global Payroll, Employer of Record and Company Set-up</strong> are our own services, all over the world: you deal with us directly, and we run them in-country, through our own entity.{' '}
              <a href="/global-payroll" className="text-white underline underline-offset-4 decoration-gold-400 hover:text-gold-400 whitespace-nowrap">See Global Payroll →</a>
            </p>
            <div className="flex flex-col sm:grid sm:grid-cols-2 gap-3">
              <a href="#services"
                className="inline-flex items-center justify-center gap-2 h-13 px-7 text-sm font-semibold rounded-lg transition-all shadow-gold"
                style={{ backgroundColor: '#C9982A', color: '#0C1A3D' }}>
                View all services
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </a>
              <a href="/jobs/listings"
                className="inline-flex items-center justify-center gap-2 h-13 px-7 text-sm font-semibold rounded-lg transition-all hover:opacity-90 whitespace-nowrap"
                style={{ border: '2px solid #C9982A', color: '#C9982A', background: 'transparent' }}>
                Browse jobs
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </a>
              <a href="/jobs/hire-talent"
                className="inline-flex items-center justify-center gap-2 h-13 px-7 text-sm font-semibold rounded-lg transition-all hover:opacity-80 border-2 border-white/40 text-white whitespace-nowrap">
                Submit a hiring brief
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </a>
              <a href="/jobs/find-work"
                className="inline-flex items-center justify-center gap-2 h-13 px-7 text-sm font-semibold rounded-lg transition-all hover:opacity-80 border-2 border-white/40 text-white whitespace-nowrap">
                Register as a Candidate
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
              </a>
            </div>
          </div>
        </div>
      </section>
      <section id="services" className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-2xl mb-12">
            <span className="eyebrow mb-3 block">What You Can Ask For</span>
            <h2 className="section-title mb-4">Introductions to independent professionals</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { name: 'Tax Advice', slug: 'tax-advice', desc: 'An introduction to a tax adviser for personal and company tax planning and returns.' },
              { name: 'Bookkeeping', slug: 'bookkeeping', desc: 'An introduction to a bookkeeper to keep your financial records accurate and up to date.' },
              { name: 'Payroll', slug: 'payroll', desc: 'Delivered by us in-country, through our own entity: payroll processing, statutory submissions, payslips and pension compliance, and Employer of Record.' },
              { name: 'Financial Planning', slug: 'financial-planning', desc: 'An introduction to an accountant for cash flow forecasts, budgets and financial plans for your business.' },
              { name: 'Audit', slug: 'audit', desc: 'An introduction to an independent, registered audit firm for a statutory or voluntary audit.' },
              { name: 'Business Advisory', slug: 'business-advisory', desc: 'An introduction to a business adviser for growth planning and performance improvement.' },
              { name: 'Company Formation', slug: 'company-formation', desc: 'Your company set up and registered in-country, by us.' },
              { name: 'VAT & Sales Tax', slug: 'vat', desc: 'An introduction to a VAT specialist for registration and returns.' },
              { name: 'Self Assessment', slug: 'self-assessment', desc: 'An introduction to an accountant for your Self Assessment tax return.' },
            ].map((s) => (
              <a key={s.name} href={'/get-help/' + s.slug}
                className="group bg-white rounded-xl border border-slate-200 p-6 hover:border-gold-400 hover:shadow-lg transition-all duration-200 block">
                <h3 className="font-display text-lg text-navy-950 mb-2">{s.name}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{s.desc}</p>
              </a>
            ))}
          </div>
          <p className="text-xs text-slate-500 leading-relaxed max-w-3xl mt-8">
            Accounting Body introduces you to independent professionals. We do not provide accountancy, audit, tax or other professional advice or services, and we do not supervise or check the work of the professionals we introduce. Your agreement is with the professional, who alone is responsible for the work and the fee. Professionals confirm their qualifications and registrations to us when they join and each year. A professional you engage may pay us a commission for the introduction; they must tell you about it in writing before you engage them. Payroll, Employer of Record and company set-up are separate services that we deliver ourselves, in-country, through our own entity, under a signed agreement.
          </p>
        </div>
      </section>
      {/* JOBS BANNER */}
      <section className="relative overflow-hidden" style={{ background: '#C9982A' }}>
        <div className="absolute inset-0 opacity-[0.06] pointer-events-none"
          style={{ backgroundImage: 'linear-gradient(rgba(0,0,0,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,0.5) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
        <div className="container-site relative z-10 py-16 md:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full mb-7"
                style={{ background: 'rgba(0,0,0,0.12)', border: '1px solid rgba(0,0,0,0.15)' }}>
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#0C1A3D' }} />
                <span className="text-xs font-bold uppercase tracking-widest" style={{ color: '#0C1A3D' }}>
                  Accounting Body Recruitment
                </span>
              </div>
              <h2 className="font-display leading-[1.06] mb-6"
                style={{ fontSize: 'clamp(2rem, 4vw, 3rem)', letterSpacing: '-0.03em', color: '#0C1A3D' }}>
                Looking to hire<br />
                <span style={{ opacity: 0.7 }}>accounting & finance</span><br />
                talent?
              </h2>
              <p className="text-base leading-relaxed mb-8 max-w-lg" style={{ color: 'rgba(12,26,61,0.9)' }}>
                Accounting Body places vetted accounting and finance professionals in permanent and contract roles. Submit a hiring brief — we search our candidate pool, manage every introduction, and guarantee every placement for 90 days.
              </p>
              <div className="flex flex-col gap-3 mb-10">
                {['Accounting and finance professionals', 'Every candidate personally reviewed before activation', '90-day replacement guarantee on every permanent placement'].map(point => (
                  <div key={point} className="flex items-center gap-3">
                    <div className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: '#0C1A3D' }}>
                      <svg className="w-2.5 h-2.5" fill="none" stroke="#C9982A" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <span className="text-sm font-medium" style={{ color: 'rgba(12,26,61,0.85)' }}>{point}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <a href="/jobs/hire-talent"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-7 rounded-xl min-h-[56px] text-sm font-semibold text-white transition-all hover:opacity-90 shadow-sm"
                  style={{ background: '#0C1A3D' }}>
                  Submit a hiring brief
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </a>
                <a href="/jobs/how-it-works"
                  className="flex-1 inline-flex items-center justify-center gap-2 px-7 rounded-xl min-h-[56px] text-sm font-semibold transition-all hover:opacity-80 border-2"
                  style={{ borderColor: '#0C1A3D', color: '#0C1A3D', background: 'transparent' }}>
                  How it works
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </a>
              </div>
            </div>
            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden" style={{ background: '#0C1A3D', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
                <div className="px-8 pt-7 pb-5 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-widest" style={{ color: '#C9982A' }}>Why Accounting Body</p>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: 'rgba(201,152,42,0.15)', color: '#C9982A', border: '1px solid rgba(201,152,42,0.3)' }}>Not a job board</span>
                  </div>
                </div>
                <div className="grid grid-cols-2">
                  {[
                    { value: 'Managed', label: 'End-to-end service', sub: 'We handle every step' },
                    { value: '90 Days', label: 'Replacement guarantee', sub: 'On every permanent role' },
                    { value: '100%', label: 'Vetted candidates', sub: 'Every profile reviewed' },
                    { value: 'Finance', label: 'Specialists only', sub: 'Accounting, tax, audit, payroll' },
                  ].map((stat, i) => (
                    <div key={stat.label} className="p-6"
                      style={{ borderRight: i % 2 === 0 ? '1px solid rgba(255,255,255,0.08)' : 'none', borderBottom: i < 2 ? '1px solid rgba(255,255,255,0.08)' : 'none' }}>
                      <span className="font-display text-2xl font-bold text-white block mb-1"><span translate="no">{stat.value}</span></span>
                      <span className="text-xs font-semibold block mb-0.5" style={{ color: '#C9982A' }}>{stat.label}</span>
                      <span className="text-xs text-white/70">{stat.sub}</span>
                    </div>
                  ))}
                </div>
                <div className="px-8 py-5 flex items-center justify-between" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(201,152,42,0.06)' }}>
                  <p className="text-xs text-white/70 leading-relaxed">Candidates and employers never interact directly. <span className="text-white/60 font-medium">Accounting Body manages every placement.</span></p>
                  <a href="/jobs/how-it-works" className="text-xs font-semibold whitespace-nowrap ml-4 hover:opacity-80 transition-opacity" style={{ color: '#C9982A' }}>How it works →</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
