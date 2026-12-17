'use client'
import { useState, useRef } from 'react'
import { useFormIds, useFocusOnShow } from '@/lib/form-a11y'
import Script from 'next/script'
import PrivacyNote from '@/components/PrivacyNote'

const countries = [
  'Afghanistan','Albania','Algeria','Andorra','Angola','Antigua and Barbuda','Argentina','Armenia','Australia','Austria','Azerbaijan',
  'Bahamas','Bahrain','Bangladesh','Barbados','Belarus','Belgium','Belize','Benin','Bhutan','Bolivia','Bosnia and Herzegovina','Botswana','Brazil','Brunei','Bulgaria','Burkina Faso','Burundi',
  'Cabo Verde','Cambodia','Cameroon','Canada','Central African Republic','Chad','Chile','China','Colombia','Comoros','Congo','Costa Rica','Croatia','Cuba','Cyprus','Czech Republic',
  'Denmark','Djibouti','Dominica','Dominican Republic',
  'Ecuador','Egypt','El Salvador','Equatorial Guinea','Eritrea','Estonia','Eswatini','Ethiopia',
  'Fiji','Finland','France','Gabon','Gambia','Georgia','Germany','Ghana','Greece','Grenada','Guatemala','Guinea','Guinea-Bissau','Guyana',
  'Haiti','Honduras','Hungary','Iceland','India','Indonesia','Iran','Iraq','Ireland','Israel','Italy',
  'Jamaica','Japan','Jordan','Kazakhstan','Kenya','Kiribati','Kuwait','Kyrgyzstan',
  'Laos','Latvia','Lebanon','Lesotho','Liberia','Libya','Liechtenstein','Lithuania','Luxembourg',
  'Madagascar','Malawi','Malaysia','Maldives','Mali','Malta','Marshall Islands','Mauritania','Mauritius','Mexico','Micronesia','Moldova','Monaco','Mongolia','Montenegro','Morocco','Mozambique','Myanmar',
  'Namibia','Nauru','Nepal','Netherlands','New Zealand','Nicaragua','Niger','Nigeria','North Korea','North Macedonia','Norway',
  'Oman','Pakistan','Palau','Palestine','Panama','Papua New Guinea','Paraguay','Peru','Philippines','Poland','Portugal',
  'Qatar','Romania','Russia','Rwanda',
  'Saint Kitts and Nevis','Saint Lucia','Saint Vincent and the Grenadines','Samoa','San Marino','Sao Tome and Principe','Saudi Arabia','Senegal','Serbia','Seychelles','Sierra Leone','Singapore','Slovakia','Slovenia','Solomon Islands','Somalia','South Africa','South Korea','South Sudan','Spain','Sri Lanka','Sudan','Suriname','Sweden','Switzerland','Syria',
  'Taiwan','Tajikistan','Tanzania','Thailand','Timor-Leste','Togo','Tonga','Trinidad and Tobago','Tunisia','Turkey','Turkmenistan','Tuvalu',
  'Uganda','Ukraine','United Arab Emirates','United Kingdom','United States','Uruguay','Uzbekistan',
  'Vanuatu','Vatican City','Venezuela','Vietnam','Yemen','Zambia','Zimbabwe'
]

const whyEthioTax = [
  { title: 'Diaspora Financial Complexity', desc: 'Ethiopian diaspora professionals often have assets, income and obligations across multiple countries. Our advisors understand this complexity and plan across your full financial picture.' },
  { title: 'UK and Ethiopian Property Expertise', desc: 'Our team manages advisors who specialise in property investment structuring — both in the UK and in Ethiopia — helping you invest correctly and tax-efficiently.' },
  { title: 'Retirement Planning Across Borders', desc: 'Planning for retirement when you have worked and saved in multiple countries requires specialist knowledge. EthioTax manages specialists who understand cross-border pension and retirement planning.' },
  { title: 'Holistic, Integrated Advice', desc: 'Financial planning, tax and accounting are interconnected. EthioTax manages across all three — ensuring your financial plan is consistent with your tax position and your business accounts.' },
]

const processSteps = [
  { step: '01', title: 'Submit Your Brief', desc: 'Complete the enquiry form below. Tell us your financial situation and what you are trying to achieve.' },
  { step: '02', title: 'We Review & Qualify', desc: 'EthioTax reviews your brief within 24 hours and confirms the right advisor for your situation.' },
  { step: '03', title: 'Fixed-Fee Proposal', desc: 'We send a clear, fixed-fee proposal within 72 hours. No surprises.' },
  { step: '04', title: 'EthioTax Manages Delivery', desc: 'We manage the financial planning specialist and oversee every stage of the engagement.' },
  { step: '05', title: 'Plan Delivered & Reviewed', desc: 'You receive your financial plan. We follow up to answer questions and support implementation.' },
]

const otherServices = [
  { name: 'Tax Filing & Compliance', href: '/get-help/tax-filing-compliance' },
  { name: 'Accounting & Bookkeeping', href: '/get-help/accounting-bookkeeping' },
  { name: 'Business Consulting', href: '/get-help/business-consulting' },
  { name: 'Payroll Services', href: '/get-help/payroll-services' },
  { name: 'Company Formation', href: '/get-help/company-formation' },
  { name: 'Audit & Assurance', href: '/get-help/audit-assurance' },
]

export default function FinancialPlanningPage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', country: '', language: '', message: '', _h: '' })
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const ids = useFormIds()
  const successHeading = useFocusOnShow<HTMLHeadingElement>(status === 'success')
  const turnstileWidgetId = useRef<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (form._h) return
    setStatus('loading')
    try {
      const res = await fetch('/api/help-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, 'cf-turnstile-response': (document.querySelector('[name="cf-turnstile-response"]') as HTMLInputElement)?.value ?? '', service_type: 'Financial Planning & Advisory' }),
      })
      if (res.ok) {
        setStatus('success')
        if (turnstileWidgetId.current) window.turnstile?.reset(turnstileWidgetId.current)
      } else {
        setStatus('error')
        if (turnstileWidgetId.current) window.turnstile?.reset(turnstileWidgetId.current)
      }
    } catch {
      setStatus('error')
      if (turnstileWidgetId.current) window.turnstile?.reset(turnstileWidgetId.current)
    }
  }


  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js"
        strategy="afterInteractive"
      />
      <div className="min-h-screen bg-[#F7F8F4]">

      {/* HERO */}
      <section className="bg-[#1A4731] py-20 md:py-28 relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[70%] opacity-20"
            style={{ background: 'radial-gradient(ellipse at center top, #2d6a4f 0%, transparent 70%)' }} />
          <div className="absolute inset-0 opacity-[0.03]"
            style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)', backgroundSize: '60px 60px' }} />
        </div>
        <div className="max-w-5xl mx-auto px-6 relative z-10">
          <nav className="flex items-center gap-2 text-sm mb-6">
            <a href="/" style={{ color: '#e8b030' }}>Home</a>
            <span className="text-green-200 mx-1">›</span>
            <a href="/get-help" className="text-green-200 hover:text-white transition-colors">Services</a>
            <span className="text-green-200 mx-1">›</span>
            <span className="text-white/70">Financial Planning & Advisory</span>
          </nav>
          <div className="max-w-3xl">
            <h1 className="font-display text-4xl md:text-5xl text-white mb-6">
              Financial Planning & Advisory
            </h1>
            <p className="text-green-100 text-xl leading-relaxed mb-4 max-w-2xl">
              Personal financial planning, retirement planning, property investment structuring and business finance advisory — managed by EthioTax for the Ethiopian community worldwide.
            </p>
            <p className="text-green-200 text-sm leading-relaxed mb-10 max-w-2xl">
              Whether you are planning for retirement, investing in property in the UK or Ethiopia, or seeking funding for your business, EthioTax manages the right qualified advisor for your situation.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <a href="#enquire"
                className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] font-semibold text-sm rounded-xl" style={{ backgroundColor: '#C9982A', color: '#0f2d1e' }}>
                Enquire about this service
              </a>
              <a href="/get-help"
                className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] border-2 border-white text-white font-semibold text-sm rounded-xl">
                View all services
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* TRUST BAR */}
      <section className="bg-white border-b border-[#e8f0eb] py-6">
        <div className="container-site">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { value: '24hr', label: 'Response Guarantee' },
              { value: '72hr', label: 'Fixed-Fee Proposal' },
              { value: '100%', label: 'Quality Checked' },
              { value: 'Global', label: 'Diaspora Coverage' },
            ].map(s => (
              <div key={s.value} className="text-center py-4">
                <p className="font-display text-2xl font-extrabold text-[#1A4731] mb-1">{s.value}</p>
                <p className="text-[#1A4731] text-xs font-semibold">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* WHAT WE DELIVER */}
      <section className="py-20 bg-white">
        <div className="container-site">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-start">
            <div>
              <p className="text-[#1A4731] text-[11px] font-bold uppercase tracking-[0.12em] mb-3">What We Deliver</p>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-gray-900 tracking-tight mb-6">
                Financial planning and advisory across your full financial picture
              </h2>
              <p className="text-gray-500 text-lg leading-relaxed mb-8">
                The finances of Ethiopian diaspora professionals are often complex — income in one country, savings in another, property in a third, and obligations back in Ethiopia. Making good financial decisions requires an advisor who understands this complexity. EthioTax manages qualified financial planners and advisors who see your full picture and help you plan with confidence.
              </p>
              <ul className="space-y-3">
                {[
                  'Personal financial planning — savings, investments and financial goal setting',
                  'Retirement planning for diaspora professionals with multi-country pension entitlements',
                  'UK property investment — structuring, financing and tax-efficient ownership',
                  'Ethiopian property investment — structuring, legal navigation and repatriation planning',
                  'Business finance advisory — funding options, lender preparation and capital structuring',
                  'Cash flow planning and personal budget management',
                  'Insurance and protection planning — life, income and critical illness',
                  'Education funding planning for diaspora families',
                  'Inheritance planning and estate structuring across jurisdictions',
                  'Investment portfolio review and asset allocation advice',
                  'Remittance planning — optimising regular transfers to Ethiopia',
                  'Financial health check — comprehensive review of your current position',
                ].map(b => (
                  <li key={b} className="flex items-start gap-3">
                    <span className="w-5 h-5 rounded-full bg-[#f0f7f4] flex items-center justify-center shrink-0 mt-0.5">
                      <svg className="w-3 h-3" fill="none" stroke="#1A4731" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="3" d="M5 13l4 4L19 7"/></svg>
                    </span>
                    <span className="text-gray-600 text-[15px] leading-relaxed">{b}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-5">
              <div className="bg-[#f0f7f4] rounded-2xl p-8 border border-[#d1e8db]">
                <h3 className="font-display text-xl font-bold text-[#1A4731] mb-4">Who is this for?</h3>
                <ul className="space-y-3">
                  {[
                    'Ethiopian diaspora professionals who want a clear financial plan and roadmap',
                    'Individuals approaching retirement with pension entitlements in multiple countries',
                    'Diaspora Ethiopians investing in property in the UK or Ethiopia',
                    'Business owners seeking funding or wanting to optimise their business finances',
                    'Families planning for education costs and long-term financial security',
                    'Anyone who wants to understand their full financial position and plan for the future',
                    'Individuals who regularly send remittances to Ethiopia and want to optimise how they do it',
                  ].map(w => (
                    <li key={w} className="flex items-start gap-3">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C9982A] shrink-0 mt-2" />
                      <span className="text-gray-600 text-sm leading-relaxed">{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bg-[#1A4731] rounded-2xl p-8">
                <h3 className="font-display text-xl font-bold text-white mb-2">Not sure where to start?</h3>
                <p className="text-white/65 text-sm leading-relaxed mb-5">Tell us your situation and we will advise on the right financial planning support — no obligation, no cost.</p>
                <a href="#enquire"
                  className="inline-flex items-center justify-center h-[44px] w-full font-semibold text-sm rounded-xl" style={{ backgroundColor: '#C9982A', color: '#0f2d1e' }}>
                  Submit a free enquiry
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WHY ETHIOTAX */}
      <section className="py-20 bg-[#F7F8F4]">
        <div className="container-site">
          <div className="max-w-2xl mb-12">
            <p className="text-[#1A4731] text-[11px] font-bold uppercase tracking-[0.12em] mb-3">Why EthioTax</p>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-gray-900 tracking-tight">
              Why the Ethiopian community chooses EthioTax for financial planning
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {whyEthioTax.map(w => (
              <div key={w.title} className="bg-white rounded-2xl p-8 border-l-4 border-[#1A4731]">
                <h3 className="font-display text-lg font-bold text-[#1A4731] mb-3">{w.title}</h3>
                <p className="text-gray-500 text-[15px] leading-relaxed">{w.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PROCESS */}
      <section className="py-20 bg-[#1A4731]">
        <div className="container-site">
          <div className="text-center mb-14">
            <p className="text-gold-400 text-[11px] font-bold uppercase tracking-[0.12em] mb-4">How It Works</p>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-white tracking-tight mb-4">
              Five steps from enquiry to financial clarity
            </h2>
            <p className="text-white/70 text-lg max-w-md mx-auto">EthioTax manages every stage. You deal with us — we handle the rest.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-8 max-w-5xl mx-auto">
            {processSteps.map(item => (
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

      {/* ENQUIRY FORM */}
      <section id="enquire" className="py-20 bg-white">
        <div className="container-site">
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-10">
              <p className="text-[#1A4731] text-[11px] font-bold uppercase tracking-[0.12em] mb-3">Get Started</p>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-gray-900 tracking-tight mb-4">
                Enquire about Financial Planning & Advisory
              </h2>
              <p className="text-gray-500 text-lg">
                Submit your enquiry and EthioTax will respond within 24 hours with confirmation and next steps.
              </p>
            </div>

            {status === 'success' ? (
              <div className="bg-[#f0f7f4] border border-[#d1e8db] rounded-2xl p-12 text-center">
                <div className="w-16 h-16 rounded-full bg-[#1A4731] flex items-center justify-center mx-auto mb-6">
                  <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7"/>
                  </svg>
                </div>
                <h3 ref={successHeading} tabIndex={-1} className="font-display text-2xl font-bold text-[#1A4731] mb-3">Enquiry Received</h3>
                <p className="text-gray-600 text-base leading-relaxed mb-6">
                  Thank you. EthioTax will review your enquiry and respond within 24 hours. For urgent matters, the WhatsApp button is available at the bottom right of this page.
                </p>
                <button onClick={() => setStatus('idle')}
                  className="text-sm font-semibold text-[#1A4731] hover:text-gold-600 transition-colors">
                  Submit another enquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-[#e8f0eb] shadow-sm p-8 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor={ids.id('name')} className="block text-sm font-semibold text-gray-800 mb-1.5">Full Name <span aria-hidden="true">*</span></label>
                    <input id={ids.id('name')} required autoComplete="name" type="text" value={form.name}
                      onChange={e => setForm({ ...form, name: e.target.value })}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1A4731] focus:border-transparent transition-all"
                      placeholder="Your full name" />
                  </div>
                  <div>
                    <label htmlFor={ids.id('email')} className="block text-sm font-semibold text-gray-800 mb-1.5">Email Address <span aria-hidden="true">*</span></label>
                    <input id={ids.id('email')} required autoComplete="email" type="email" value={form.email}
                      onChange={e => setForm({ ...form, email: e.target.value })}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1A4731] focus:border-transparent transition-all"
                      placeholder="you@example.com" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor={ids.id('phone')} className="block text-sm font-semibold text-gray-800 mb-1.5">Phone Number</label>
                    <input id={ids.id('phone')} autoComplete="tel" type="tel" value={form.phone}
                      onChange={e => setForm({ ...form, phone: e.target.value })}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1A4731] focus:border-transparent transition-all"
                      placeholder="Optional — include country code" />
                  </div>
                  <div>
                    <label htmlFor={ids.id('country')} className="block text-sm font-semibold text-gray-800 mb-1.5">Country <span aria-hidden="true">*</span></label>
                    <select id={ids.id('country')} required aria-required="true" autoComplete="country-name" value={form.country}
                      onChange={e => setForm({ ...form, country: e.target.value })}
                      className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1A4731] focus:border-transparent transition-all bg-white">
                      <option value="">Select your country</option>
                      {countries.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor={ids.id('language')} className="block text-sm font-semibold text-gray-800 mb-1.5">Preferred Language</label>
                  <select id={ids.id('language')} value={form.language}
                    onChange={e => setForm({ ...form, language: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1A4731] focus:border-transparent transition-all bg-white">
                    <option value="">No preference</option>
                    <option value="English">English</option>
                    <option value="Amharic">Amharic — &#4768;&#4635;&#4653;&#4763;</option>
                    <option value="Afaan Oromoo">Afaan Oromoo</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={ids.id('message')} className="block text-sm font-semibold text-gray-800 mb-1.5">Tell us about your situation <span aria-hidden="true">*</span></label>
                  <textarea id={ids.id('message')} required rows={5} value={form.message}
                    onChange={e => setForm({ ...form, message: e.target.value })}
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1A4731] focus:border-transparent transition-all resize-none"
                    placeholder="Please describe your financial situation, what you are trying to achieve, and any specific areas where you need advice..." />
                </div>
                {status === 'error' && (
                  <p role="alert" className="text-red-600 text-sm">Something went wrong. Please try again or use WhatsApp to reach us directly.</p>
                )}
                <button type="submit" disabled={status === 'loading'}
                  className="w-full h-[52px] rounded-xl bg-[#1A4731] text-white font-bold text-sm hover:opacity-90 transition-opacity disabled:opacity-50">
                  {status === 'loading' ? 'Submitting...' : 'Submit Enquiry →'}
                </button>
                {/* Turnstile invisible widget */}
                <div
                  ref={(el) => {
                    if (el && window.turnstile && !turnstileWidgetId.current) {
                      turnstileWidgetId.current = window.turnstile.render(el, {
                        sitekey: (typeof document !== 'undefined' && document.cookie.includes('x-et-platform=ethiotax')) ? (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '') : (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY_AB ?? ''),
                      })
                    }
                  }}
                />
                <input type="text" value={form._h} onChange={e => setForm({ ...form, _h: e.target.value })} style={{ display: 'none' }} tabIndex={-1} autoComplete="off" aria-hidden="true" />
                <p className="text-xs text-slate-500 text-center">
                  EthioTax will review your enquiry and respond within 24 hours. No work commences without your approval of scope and fee.
                </p>
                <PrivacyNote />
              </form>
            )}
          </div>
        </div>
      </section>

      {/* DISCLAIMER */}
      <section className="py-12 bg-white">
        <div className="max-w-5xl mx-auto px-6">
          <p className="text-slate-500 text-xs leading-relaxed max-w-3xl mx-auto text-center">
            All professional work, filings and regulatory submissions are prepared and carried out by qualified specialists. EthioTax manages your engagement and maintains service standards throughout.
          </p>
        </div>
      </section>
      {/* OTHER SERVICES */}
      <section className="py-16 bg-white">
        <div className="container-site">
          <div className="text-center mb-10">
            <h2 className="font-display text-2xl md:text-3xl font-bold text-gray-900">Other services EthioTax delivers</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {otherServices.map(s => (
              <a key={s.name} href={s.href}
                className="group bg-white rounded-xl border border-[#e8f0eb] p-5 hover:border-[#1A4731] hover:shadow-md transition-all duration-200 flex flex-col items-center text-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#f0f7f4] flex items-center justify-center group-hover:bg-[#1A4731] transition-colors">
                  <svg className="w-4 h-4 text-[#1A4731] group-hover:text-white transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7"/>
                  </svg>
                </div>
                <span className="font-semibold text-xs text-gray-700 group-hover:text-[#1A4731] leading-tight">{s.name}</span>
              </a>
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
                style={{ background: 'rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.15)' }}>
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#0f2d1e' }} />
                <span className="text-xs font-bold uppercase tracking-widest" style={{ color: '#0f2d1e' }}>
                  EthioTax Recruitment
                </span>
              </div>
              <h2 className="font-display leading-[1.06] mb-4"
                style={{ fontSize: 'clamp(1.8rem, 3.5vw, 2.8rem)', letterSpacing: '-0.03em', color: '#0f2d1e' }}>
                Also need to hire Ethiopian<br />
                <span style={{ opacity: 0.7 }}>finance talent?</span>
              </h2>
              <p className="text-base leading-relaxed mb-6" style={{ color: 'rgba(15,45,30,0.9)' }}>
                Submit a hiring brief — we search our vetted pool of Ethiopian finance professionals, manage every introduction, and guarantee every placement for 90 days.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <a href="/jobs/hire-talent"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[56px] px-7 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 shadow-sm"
                  style={{ background: '#0f2d1e' }}>
                  Submit a hiring brief
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </a>
                <a href="/jobs/find-work"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[56px] px-7 rounded-xl text-sm font-semibold transition-all hover:opacity-80 border-2"
                  style={{ borderColor: '#0f2d1e', color: '#0f2d1e', background: 'transparent' }}>
                  Find work
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </a>
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden shrink-0 w-full lg:w-[380px]"
              style={{ background: '#0f2d1e', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
              <div className="px-7 pt-6 pb-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-widest" style={{ color: '#C9982A' }}>Why EthioTax</p>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: 'rgba(201,152,42,0.15)', color: '#e8b030', border: '1px solid rgba(201,152,42,0.3)' }}>Not a job board</span>
                </div>
              </div>
              <div className="grid grid-cols-2">
                {[
                  { value: 'Managed', label: 'End-to-end placement', sub: 'We handle every step' },
                  { value: '90 Days', label: 'Replacement guarantee', sub: 'On every permanent role' },
                  { value: '100%', label: 'Vetted candidates', sub: 'Every profile reviewed' },
                  { value: 'Global', label: 'Diaspora coverage', sub: 'UK · USA · Canada · UAE' },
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
                <p className="text-xs text-white/70">EthioTax manages every placement.</p>
                <a href="/jobs/how-it-works" className="text-xs font-semibold ml-4 hover:opacity-80 transition-opacity" style={{ color: '#C9982A' }}>How it works →</a>
              </div>
            </div>
          </div>
        </div>
      </section>
      </div>
    </>
  )
}
