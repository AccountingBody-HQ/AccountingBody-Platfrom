'use client'
import { useState, useRef } from 'react'
import { useFormIds, useFocusOnShow } from '@/lib/form-a11y'
import Script from 'next/script'
import PrivacyNote from '@/components/PrivacyNote'
import IntroductionConsent from '@/components/IntroductionConsent'
import { consentFields } from '@/lib/consent-rules'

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
  { title: 'Audits of Ethiopian Entities', desc: 'Ask for an auditor who is qualified to audit Ethiopian entities, for regulators, lenders and investors in Ethiopia.' },
  { title: 'UK Statutory Audits', desc: 'A UK statutory audit can only be signed by a registered auditor. We introduce you only to firms that have confirmed their audit registration to us, and you can check it yourself on the public Register of Statutory Auditors.' },
  { title: 'Work Across Borders', desc: 'If your organisation works in Ethiopia and abroad, tell us which countries matter. We look for a firm that has told us it does that work. We cannot promise that one is available.' },
  { title: 'Independent of Us', desc: 'The audit firm is independent of EthioTax and of you. We do not review, check or approve its work. The audit opinion belongs to the auditor alone.' },
]

const processSteps = [
  { step: '01', title: 'Tell Us What You Need', desc: 'Complete the enquiry form below. Tell us what type of audit or assurance you need and why.' },
  { step: '02', title: 'We Look for a Match', desc: 'We aim to reply within one working day, and we look in our network for a registered audit firm that does this work.' },
  { step: '03', title: 'We Tell You Who They Are', desc: 'You agree on the form that we may pass your details and request to the firm we select. We tell you who they are. You can withdraw your request at any time before we pass your details on.' },
  { step: '04', title: 'You Agree the Audit', desc: 'The firm agrees the scope and its fee with you directly, in its own engagement letter. Your agreement is with the firm.' },
  { step: '05', title: 'The Firm Does the Audit', desc: 'The firm alone is responsible for its work and its report. If you are unhappy with it, raise it with the firm, and tell us as well.' },
]

const otherServices = [
  { name: 'Tax Filing & Compliance', href: '/get-help/tax-filing-compliance' },
  { name: 'Accounting & Bookkeeping', href: '/get-help/accounting-bookkeeping' },
  { name: 'Business Consulting', href: '/get-help/business-consulting' },
  { name: 'Payroll Services', href: '/get-help/payroll-services' },
  { name: 'Company Formation', href: '/get-help/company-formation' },
  { name: 'Financial Planning', href: '/get-help/financial-planning-advisory' },
]

export default function AuditAssurancePage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', country: '', language: '', message: '', _h: '' })
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const ids = useFormIds()
  const successHeading = useFocusOnShow<HTMLHeadingElement>(status === 'success')
  const turnstileWidgetId = useRef<string | null>(null)
  // The two confirmations asked before an introduction.
  const [consentRead, setConsentRead] = useState(false)
  const [consentShare, setConsentShare] = useState(false)
  const [consentMissing, setConsentMissing] = useState(false)
  const consentMissingLine = useRef<HTMLParagraphElement>(null)
  const [serverSentence, setServerSentence] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (form._h) return
    if (!(consentRead && consentShare)) {
      setConsentMissing(true)
      requestAnimationFrame(() => consentMissingLine.current?.focus())
      return
    }
    setConsentMissing(false)
    setServerSentence('')
    setStatus('loading')
    try {
      const res = await fetch('/api/help-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, ...consentFields(consentRead, consentShare), 'cf-turnstile-response': (document.querySelector('[name="cf-turnstile-response"]') as HTMLInputElement)?.value ?? '', service_type: 'Audit & Assurance' }),
      })
      if (res.ok) {
        setStatus('success')
        setConsentRead(false)
        setConsentShare(false)
        if (turnstileWidgetId.current) window.turnstile?.reset(turnstileWidgetId.current)
      } else {
        const answer = await res.json().catch(() => null)
        if (answer && typeof answer.error === 'string') setServerSentence(answer.error)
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
            <a href="/get-help" className="text-green-200 hover:text-white transition-colors">Get Help</a>
            <span className="text-green-200 mx-1">›</span>
            <span className="text-white/70">Audit & Assurance</span>
          </nav>
          <div className="max-w-3xl">
            <h1 className="font-display text-4xl md:text-5xl text-white mb-6">
              Audit & Assurance
            </h1>
            <p className="text-green-100 text-xl leading-relaxed mb-4 max-w-2xl">
              Introductions to independent, registered audit firms for statutory audit, ETICPA-standard audit, internal controls reviews and assurance reports for lenders, investors and grant bodies.
            </p>
            <p className="text-green-200 text-sm leading-relaxed mb-10 max-w-2xl">
              Whether you need a statutory audit in the UK, an ETICPA-standard audit in Ethiopia, or an assurance report for an international lender, tell us and we will look for an independent firm to introduce you to.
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
              { value: 'Free', label: 'Introduction' },
              { value: 'Direct', label: 'Your Agreement' },
              { value: 'Confirmed', label: 'By the professional' },
              { value: '1 day', label: 'Our Aim to Reply' },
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
              <p className="text-[#1A4731] text-[11px] font-bold uppercase tracking-[0.12em] mb-3">What You Can Ask For</p>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-gray-900 tracking-tight mb-6">
                Audit and assurance work you can ask about
              </h2>
              <p className="text-gray-500 text-lg leading-relaxed mb-8">
                Audit and assurance need independence, technical skill and the right authorisation. EthioTax does not carry out audits. We introduce you to an independent firm, whether you need a UK statutory audit, an ETICPA-standard audit of an Ethiopian entity, or an assurance report for an investor or lender.
              </p>
              <ul className="space-y-3">
                {[
                  'Statutory audit for UK companies meeting the audit threshold (registered auditors only)',
                  'ETICPA-standard audit for Ethiopian companies and NGOs',
                  'Voluntary audit for companies below the statutory threshold seeking investor confidence',
                  'Internal audit — controls review, risk assessment and process improvement',
                  'Assurance reports for lenders, investors and grant bodies',
                  'Due diligence for business acquisitions — financial and operational',
                  'Grant audit and reporting for NGOs and charitable organisations',
                  'Compliance audit for regulatory submissions',
                  'Agreed-upon procedures engagements',
                  'Financial statement review engagements',
                  'Group audits for businesses with Ethiopian and international operations',
                  'Pre-audit preparation and financial statement review',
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
                    'UK companies that meet the statutory audit threshold and require an FRC-compliant audit',
                    'Ethiopian companies required to have an ETICPA-standard audit',
                    'NGOs and charities requiring grant audit and donor reporting',
                    'Businesses seeking investment and needing audited financial statements',
                    'Companies undergoing acquisition where due diligence is required',
                    'Organisations requiring an internal controls review or risk assessment',
                    'Any business that wants independent assurance on its financial statements',
                  ].map(w => (
                    <li key={w} className="flex items-start gap-3">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C9982A] shrink-0 mt-2" />
                      <span className="text-gray-600 text-sm leading-relaxed">{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="bg-[#1A4731] rounded-2xl p-8">
                <h3 className="font-display text-xl font-bold text-white mb-2">Not sure what you need?</h3>
                <p className="text-white/65 text-sm leading-relaxed mb-5">Tell us your situation and we will look for a firm that can tell you what you need. No obligation, and the introduction is free.</p>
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
            <p className="text-[#1A4731] text-[11px] font-bold uppercase tracking-[0.12em] mb-3">Good to Know</p>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-gray-900 tracking-tight">
              What to know before you ask for an audit introduction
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
              Five steps from enquiry to audit
            </h2>
            <p className="text-white/70 text-lg max-w-md mx-auto">The introduction is free. The audit is between you and the firm.</p>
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
                Enquire about Audit & Assurance
              </h2>
              <p className="text-gray-500 text-lg">
                Send your enquiry. We aim to reply within one working day.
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
                  Thank you. We aim to reply within one working day. For urgent matters, the WhatsApp button is available at the bottom right of this page.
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
                    placeholder="Please describe what type of audit or assurance you need, your organisation type, country and any specific requirements or deadlines..." />
                </div>
                <IntroductionConsent ref={consentMissingLine} isEthioTax read={consentRead} share={consentShare}
                  onRead={setConsentRead} onShare={setConsentShare} missing={consentMissing} />
                {status === 'error' && (
                  <p role="alert" className="text-red-600 text-sm">{serverSentence || 'Something went wrong. Please try again or use WhatsApp to reach us directly.'}</p>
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
                  We aim to reply within one working day.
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
            EthioTax introduces you to independent professionals. We do not provide accountancy, audit, tax or other professional advice or services, and we do not supervise or check the work of the professionals we introduce. Your agreement is with the professional, who alone is responsible for the work and the fee. Professionals confirm their qualifications and registrations to us when they join and each year. A professional you engage may pay us a commission for the introduction; they must tell you about it in writing before you engage them. Payroll, Employer of Record and company formation in Ethiopia are separate services that we deliver ourselves, through our own entity there, under a signed agreement.
          </p>
        </div>
      </section>
      {/* OTHER SERVICES */}
      <section className="py-16 bg-white">
        <div className="container-site">
          <div className="text-center mb-10">
            <h2 className="font-display text-2xl md:text-3xl font-bold text-gray-900">Other help you can ask for</h2>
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
