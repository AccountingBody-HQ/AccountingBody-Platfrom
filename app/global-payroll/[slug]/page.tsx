'use client'

import { useState, useRef } from 'react'
import { useIsEthioTaxView } from '@/components/EthioTaxViewContext'
import { brandName } from '@/lib/brand'
import { notFound, useParams } from 'next/navigation'
import Link from '@/components/QuietLink'
import PersonCheck, { type PersonCheckHandle } from '@/components/PersonCheck'
import PrivacyNote from '@/components/PrivacyNote'
import { useFocusOnReturn, useFormIds, useFocusOnShow } from '@/lib/form-a11y'

export const dynamic = 'force-dynamic'

const services: Record<string, {
  name: string
  tagline: string
  intro: string
  bullets: string[]
  whoFor: string
}> = {
  'entity-setup': {
    name: 'Entity Setup & Registration',
    tagline: 'Your company set up and registered in the country you are entering, by us.',
    intro: 'Expanding into a new country takes more than registering a company name. The legal structure, the directors, tax registration and banking all vary by country. Accounting Body sets up and registers your company in-country, through our own entity there, under a signed agreement. You deal with us directly. If you only need to hire in the country, ask us about Employer of Record first: you may not need a company at all.',
    bullets: [
      'Company incorporation and legal entity registration',
      'Director and shareholder records at set-up',
      'Local tax registration — corporate tax, VAT/GST, payroll tax',
      'Registered office and corporate secretarial services',
      'Business bank account guidance and setup support',
      'Company secretarial filings after set-up',
    ],
    whoFor: 'Businesses entering a new country for the first time, Employer of Record companies setting up their own local company, groups reorganising across countries, and any organisation that needs a company set up correctly in a country it does not know.',
  },
  'global-payroll-management': {
    name: 'Global Payroll Management',
    tagline: 'Payroll run by us in-country, through our own entity.',
    intro: 'Each country has its own tax rates, social contribution rules, statutory entitlements and reporting deadlines. Accounting Body runs your payroll in-country, through our own entity in the country where your people work, under a signed agreement. You deal with us directly, all over the world.',
    bullets: [
      'Monthly and weekly payroll processing',
      'Gross-to-net calculations including all local statutory deductions',
      'Payslip generation and distribution in local format',
      'Submissions to the tax authority',
      'Social contribution calculations and remittances',
      'Year-end reporting and benefits documentation',
    ],
    whoFor: 'Businesses that employ people in one country or several, and Employer of Record companies that need in-country payroll run for them.',
  },
  'eor-support': {
    name: 'Employer of Record (EOR)',
    tagline: 'Hire in a country without setting up a company there.',
    intro: 'With Employer of Record, our own entity in the country becomes the legal employer of your staff there. It signs the employment contract, pays the salary, withholds the tax, pays the employer contributions and meets the employer duties under local law. You choose the person and direct the daily work, and you pay us the employment cost and our fee under a signed agreement. We act as Employer of Record in-country, through our own entity, all over the world. Tell us the country.',
    bullets: [
      'A local employment contract, with our entity as the employer',
      'Monthly salary, tax withholding and employer contributions',
      'Payslips, leave records and statutory entitlements',
      'Starters, changes and leavers dealt with under local employment law',
      'One monthly invoice: the employment cost and our fee',
      'In-country payroll for Employer of Record companies, under their name if they wish',
    ],
    whoFor: 'Businesses that want to employ people in another country without setting up a company there, and Employer of Record companies that need an in-country employer or in-country payroll.',
  },
  'payroll-compliance': {
    name: 'Payroll Compliance & Reporting',
    tagline: 'The filings and deadlines of the payroll we run for you.',
    intro: 'Payroll compliance is an ongoing obligation that changes as the rules change and your headcount grows. Missed filings, incorrect deductions or late submissions can bring penalties and interest. For the payroll we run, Accounting Body prepares the statutory reports and submissions in-country, through our own entity, and tells you about rule changes that affect your payroll.',
    bullets: [
      'Monthly and annual payroll tax filings',
      'Social security, pension, and insurance contribution submissions',
      'Statutory reporting — new hire notifications, leavers, changes',
      'Regulatory change monitoring and compliance updates',
      'Payroll records and reports for your auditors',
      'Answers to the tax authority about the payroll we run',
    ],
    whoFor: 'Any employer whose payroll we run and who wants the filings prepared with it.',
  },
  'multi-country-payroll': {
    name: 'Multi-Country Payroll',
    tagline: 'One agreement with us for payroll in more than one country.',
    intro: 'Different currencies, pay cycles, statutory rules and authorities make payroll in two or more countries hard to keep together. Accounting Body runs it under one agreement, in each country through our own entity there, and gives you one set of reports.',
    bullets: [
      'Payroll in two or more countries under one agreement',
      'One contact at Accounting Body for all of it',
      'Multi-currency payroll processing and reconciliation',
      'Country-by-country statutory compliance and reporting',
      'One payroll report by country and entity',
      'Another country added when you need it',
    ],
    whoFor: 'Businesses that employ people in two or more countries, or plan to.',
  },
  'payroll-advisory': {
    name: 'Payroll Set-up Support',
    tagline: 'Practical help with setting up and running payroll.',
    intro: 'Employing people in a new country raises practical payroll questions: what must be registered, what the employment costs are, which pay cycle and system to use, and whether to set up a company or use Employer of Record. Accounting Body helps you set up payroll operations, from our experience of running payroll in-country, through our own entity. Tax and legal advice is not ours to give: for that we introduce you to an independent professional.',
    bullets: [
      'Employment cost estimates for a new country',
      'Payroll registrations and timetable for a new employer',
      'Payroll system selection and set-up',
      'How pay and benefits are treated in payroll',
      'Employer of Record or your own company: the cost of each',
      'Payroll process design for scaling international operations',
    ],
    whoFor: 'CFOs, Finance Directors, and HR leaders building or scaling a global workforce, EOR providers designing their delivery model, and PE-backed businesses expanding their international footprint.',
  },
}

const allServices = [
  { name: 'Entity Setup & Registration',    slug: 'entity-setup' },
  { name: 'Global Payroll Management',      slug: 'global-payroll-management' },
  { name: 'Employer of Record (EOR)', slug: 'eor-support' },
  { name: 'Payroll Compliance & Reporting', slug: 'payroll-compliance' },
  { name: 'Multi-Country Payroll',          slug: 'multi-country-payroll' },
  { name: 'Payroll Set-up Support',               slug: 'payroll-advisory' },
]

/** The texts above with the name of the site that shows them. */
const named = <T,>(service: T, name: string): T => {
  const say = (v: unknown): unknown => (typeof v === 'string' ? v.split('Accounting Body').join(name) : Array.isArray(v) ? v.map(say) : v)
  return Object.fromEntries(Object.entries(service as object).map(([k, v]) => [k, say(v)])) as T
}

export default function GlobalPayrollServicePage() {
  const params = useParams<{ slug: string }>()
  // The site's name as the server read it (the layout above gives it): the HTML and the browser hold the same words.
  const name = brandName(useIsEthioTaxView())
  const found = Object.prototype.hasOwnProperty.call(services, params.slug) ? services[params.slug] : undefined
  const service = found && named(found, name)
  if (!service) notFound()

  const [form, setForm] = useState({
    name: '', email: '', phone: '', service_type: service.name, message: '', _h: ''
  })
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const ids = useFormIds()
  const successHeading = useFocusOnShow<HTMLHeadingElement>(status === 'success')
  useFocusOnReturn(status === 'success', ids.id('message'))
  const [serverSentence, setServerSentence] = useState('')
  const personCheck = useRef<PersonCheckHandle>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setServerSentence('')
    setStatus('loading')
    try {
      const res = await fetch('/api/help-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, 'cf-turnstile-response': await personCheck.current?.token() ?? '' }),
      })
      const json = await res.json()
      if (!res.ok) {
        if (typeof json.error === 'string') setServerSentence(json.error)
        throw new Error('not sent')
      }
      setStatus('success')
      setForm({ name: '', email: '', phone: '', service_type: service.name, message: '', _h: '' })
      personCheck.current?.reset()
    } catch (err) {
      console.error(err)
      setStatus('error')
      personCheck.current?.reset()
    }
  }

  return (
    <div className="min-h-screen bg-surface">

      {/* HERO */}
      <section className="relative overflow-hidden bg-navy-950 py-16 md:py-24">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[70%] opacity-20"
            style={{ background: 'radial-gradient(ellipse at center top, #1a3a6a 0%, transparent 70%)' }} />
        </div>
        <div className="container-site relative z-10">
          <div className="max-w-3xl">
            <nav className="flex items-center gap-2 text-white/70 text-sm mb-8 flex-wrap">
              <Link href="/" className="text-white/70 hover:text-white transition-colors">Home</Link>
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              <Link href="/global-payroll" className="text-white/70 hover:text-white transition-colors">Global Payroll</Link>
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              <span className="text-white/70">{service.name}</span>
            </nav>
            <span className="eyebrow text-gold-400 mb-4 block">Global Payroll Services</span>
            <h1 className="font-display text-white text-4xl md:text-5xl mb-5 leading-tight" style={{ letterSpacing: '-0.02em' }}>
              {service.name}
            </h1>
            <p className="text-white/70 text-xl leading-relaxed max-w-2xl">
              {service.tagline}
            </p>
          </div>
        </div>
      </section>

      {/* INTRO + BULLETS */}
      <section className="section bg-white">
        <div className="container-site">
          <div className="max-w-3xl">
            <p className="text-slate-600 text-lg leading-relaxed mb-10">{service.intro}</p>
            <h2 className="font-display text-2xl text-navy-950 mb-6">What&apos;s included</h2>
            <ul className="space-y-3 mb-10">
              {service.bullets.map((b) => (
                <li key={b} className="flex items-start gap-3">
                  <svg className="w-5 h-5 text-gold-600 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-slate-600 text-base">{b}</span>
                </li>
              ))}
            </ul>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6">
              <h3 className="font-display text-lg text-navy-950 mb-2">Who is this for?</h3>
              <p className="text-slate-500 text-base leading-relaxed">{service.whoFor}</p>
            </div>
          </div>
        </div>
      </section>

      {/* FORM */}
      <section id="request-form" className="section bg-slate-50">
        <div className="container-site">
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-10">
              <span className="eyebrow mb-3 block">Submit a Brief</span>
              <h2 className="section-title mb-4">{service.name} — Submit Your Service Brief</h2>
              <p className="text-slate-500 text-lg">
                Tell us what you need below. We aim to reply within one working day. Nothing starts without a signed agreement.
              </p>
            </div>

            {status === 'success' ? (
              <div className="bg-teal-50 border border-teal-200 rounded-xl p-12 text-center">
                <div className="w-14 h-14 rounded-full bg-teal-100 flex items-center justify-center mx-auto mb-5">
                  <svg className="w-7 h-7 text-teal-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 ref={successHeading} tabIndex={-1} className="font-display text-2xl text-navy-950 mb-3">Request Received</h3>
                <p className="text-slate-600">We have received your request. We aim to reply within one working day.</p>
                <button onClick={() => setStatus('idle')}
                  className="mt-6 text-sm font-medium text-navy-700 hover:text-gold-600 transition-colors">
                  Submit another brief
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor={ids.id('name')} className="block text-sm font-semibold text-navy-950 mb-1.5">Full Name <span aria-hidden="true">*</span></label>
                    <input id={ids.id('name')} required autoComplete="name" type="text" value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent transition-all"
                      placeholder="Your full name" />
                  </div>
                  <div>
                    <label htmlFor={ids.id('email')} className="block text-sm font-semibold text-navy-950 mb-1.5">Email Address <span aria-hidden="true">*</span></label>
                    <input id={ids.id('email')} required autoComplete="email" type="email" value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent transition-all"
                      placeholder="you@example.com" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor={ids.id('phone')} className="block text-sm font-semibold text-navy-950 mb-1.5">Phone Number</label>
                    <input id={ids.id('phone')} autoComplete="tel" type="tel" value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent transition-all"
                      placeholder="Optional" />
                  </div>
                  <div>
                    <label htmlFor={ids.id('service')} className="block text-sm font-semibold text-navy-950 mb-1.5">Service Required</label>
                    <input id={ids.id('service')} type="text" readOnly value={service.name}
                      className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-navy-950 bg-slate-50 cursor-not-allowed" />
                  </div>
                </div>
                <div>
                  <label htmlFor={ids.id('message')} className="block text-sm font-semibold text-navy-950 mb-1.5">Tell us about your requirements <span aria-hidden="true">*</span></label>
                  <textarea translate="no" id={ids.id('message')} required rows={5} value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent transition-all resize-none"
                    placeholder="Please describe your situation — countries involved, employee headcount, current setup, and any relevant deadlines..." />
                </div>
                {status === 'error' && (
                  <p role="alert" className="text-red-600 text-sm">{serverSentence || 'Something went wrong. Please try again or contact us directly.'}</p>
                )}
                <PersonCheck ref={personCheck} />
                <button type="submit" disabled={status === 'loading'}
                  className="w-full h-12 rounded-lg bg-navy-950 text-white font-semibold text-sm hover:bg-navy-900 transition-colors disabled:opacity-50 shadow-sm">
                  {status === 'loading' ? 'Submitting...' : 'Submit Service Brief →'}
                </button>
                {/* Honeypot — hidden from real users, bots fill it */}
                <input type="text" value={form._h} onChange={(e) => setForm({ ...form, _h: e.target.value })} style={{ display: 'none' }} tabIndex={-1} autoComplete="off" aria-hidden="true" />
                <p className="text-xs text-slate-400 text-center">
                  Delivered by {name} through our own in-country entity, under a signed agreement. No work starts before you have signed it.
                </p>
                <PrivacyNote />
              </form>
            )}
          </div>
        </div>
      </section>

      {/* OTHER SERVICES */}
      <section className="section bg-white">
        <div className="container-site">
          <div className="text-center mb-10">
            <h2 className="font-display text-3xl text-navy-950">Other Global Payroll services</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {allServices.filter(s => s.slug !== params.slug).map(s => (
              <Link key={s.slug} href={`/global-payroll/${s.slug}`}
                className="group bg-white rounded-xl border border-slate-200 p-5 hover:border-gold-400 hover:shadow-md transition-all duration-200 flex flex-col items-center text-center gap-3">
                <div className="w-10 h-10 rounded-full bg-gold-500 flex items-center justify-center group-hover:bg-navy-950 transition-colors">
                  <svg className="w-5 h-5 text-navy-950 group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" />
                  </svg>
                </div>
                <span className="font-semibold text-sm text-navy-950 group-hover:text-navy-700 leading-tight">{s.name}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      {/* JOBS BANNER */}
      <section className="relative overflow-hidden" style={{ background: '#C9982A' }}>
        <div className="absolute inset-0 opacity-[0.06] pointer-events-none"
          style={{ backgroundImage: 'linear-gradient(rgba(0,0,0,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,0.5) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
        <div className="container-site relative z-10 py-16">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-10">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full mb-6"
                style={{ background: 'rgba(0,0,0,0.12)', border: '1px solid rgba(0,0,0,0.15)' }}>
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#0C1A3D' }} />
                <span className="text-xs font-bold uppercase tracking-widest" style={{ color: '#0C1A3D' }}>
                  {name} Recruitment
                </span>
              </div>
              <h2 className="font-display leading-[1.06] mb-4"
                style={{ fontSize: 'clamp(1.8rem, 3.5vw, 2.8rem)', letterSpacing: '-0.03em', color: '#0C1A3D' }}>
                Also need to hire accounting<br />
                <span style={{ opacity: 0.7 }}>or finance talent?</span>
              </h2>
              <p className="text-base leading-relaxed mb-6" style={{ color: 'rgba(12,26,61,0.75)' }}>
                Submit a hiring brief — we search our vetted candidate pool, manage every introduction, and guarantee every placement for 90 days.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <Link href="/jobs/hire-talent"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[56px] px-7 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 shadow-sm"
                  style={{ background: '#0C1A3D' }}>
                  Submit a hiring brief
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
                <Link href="/jobs/find-work"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[56px] px-7 rounded-xl text-sm font-semibold transition-all hover:opacity-80 border-2"
                  style={{ borderColor: '#0C1A3D', color: '#0C1A3D', background: 'transparent' }}>
                  Find work
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden shrink-0 w-full lg:w-[380px]"
              style={{ background: '#0C1A3D', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
              <div className="px-7 pt-6 pb-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-widest" style={{ color: '#C9982A' }}>Why {name}</p>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: 'rgba(201,152,42,0.15)', color: 'var(--brand-gold-text, #C9982A)', border: '1px solid rgba(201,152,42,0.3)' }}>Not a job board</span>
                </div>
              </div>
              <div className="grid grid-cols-2">
                {[
                  { value: 'Managed', label: 'End-to-end service', sub: 'We handle every step' },
                  { value: '90 Days', label: 'Replacement guarantee', sub: 'On every permanent role' },
                  { value: '100%', label: 'Vetted candidates', sub: 'Every profile reviewed' },
                  { value: 'Finance', label: 'Specialists only', sub: 'Payroll, tax, audit & more' },
                ].map((stat, i) => (
                  <div key={stat.label} className="p-5"
                    style={{ borderRight: i % 2 === 0 ? '1px solid rgba(255,255,255,0.08)' : 'none', borderBottom: i < 2 ? '1px solid rgba(255,255,255,0.08)' : 'none' }}>
                    <span className="font-display text-xl font-bold text-white block mb-1"><span translate="no">{stat.value}</span></span>
                    <span className="text-xs font-semibold block mb-0.5" style={{ color: '#C9982A' }}>{stat.label}</span>
                    <span className="text-xs text-white/70">{stat.sub}</span>
                  </div>
                ))}
              </div>
              <div className="px-7 py-4 flex items-center justify-between"
                style={{ borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(201,152,42,0.06)' }}>
                <p className="text-xs text-white/70">{name} manages every placement.</p>
                <Link href="/jobs/how-it-works" className="text-xs font-semibold ml-4 hover:opacity-80 transition-opacity" style={{ color: '#C9982A' }}>How it works →</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

    </div>
  )
}
