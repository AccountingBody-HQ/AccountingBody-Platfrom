'use client'

export const dynamic = 'force-dynamic'

import { useState, useRef, useEffect } from 'react'
import { brandName, isEthioTaxBrowser } from '@/lib/brand'
import { useIsEthioTaxView } from '@/components/EthioTaxViewContext'
import PersonCheck, { type PersonCheckHandle } from '@/components/PersonCheck'
import { invalidProps, useFocusFirstInvalid, useFocusOnShow, useFormIds } from '@/lib/form-a11y'
import FormErrorSummary from '@/components/FormErrorSummary'
import PrivacyNote from '@/components/PrivacyNote'
import { networkInviteLine, networkJoinHref, readNetworkInvite } from '@/lib/network-invite'
import { CONFIRM_WORDS, confirmLinkState, type ConfirmLinkState } from '@/lib/network-confirm'
import { FORM_VERSION } from '@/lib/network-form'
import { isEmailShape } from '@/lib/email-shape'
import { MEMBERSHIP_TERMS, INTRODUCTION_TERMS, termsAddress } from '@/lib/network-terms'

declare global {
  interface Window {
    turnstile: {
      render: (container: string | HTMLElement, options: Record<string, unknown>) => string
      reset: (widgetId: string) => void
    }
  }
}

// Said under the specialisms, and beside the role or practice type as soon as one with that name is chosen (CT1).
const FINANCIAL_PLANNING_NOTE = 'Financial planning here means budgets, cash-flow forecasts and business funding plans. It does not cover investment, pension, insurance, mortgage or credit advice.'
const firmTypes = ['Accounting Firm','Audit Firm','Tax Consultancy','Bookkeeping Practice','Payroll Bureau','Financial Planning Practice','Business Advisory Practice','Other']
const independentTypes = ['Chartered Accountant','Certified Accountant','Bookkeeper','Tax Adviser','Payroll Specialist','Financial Planner','Auditor','Management Accountant','Other']
const specialismOptions = ['Tax Advice','Bookkeeping','Payroll','Financial Planning','Audit & Assurance','Business Advisory','Company Formation','VAT & Sales Tax','Self Assessment','Management Accounting','Financial Reporting','Forensic Accounting']
const qualificationOptions = ['ACCA','CIMA','ICAEW / ACA','AAT','CPA','CA','SAICA','ICAP','Other']
// A1-3 (owner decision D958): on EthioTax the Ethiopian licence and qualifications come first.
const ethiopianQualificationOptions = ['AABE licence','ETICPA CPA','ETICPA ATQ']
// EthioTax names ETICPA where Accounting Body names ICAEW, so its list leaves the ICAEW tick out (the third
// entry of the list above; a test pins that place): beside `ETICPA CPA` it would read as a second ETICPA tick.
const ethioTaxQualificationOptions = [...ethiopianQualificationOptions, ...qualificationOptions.filter((_, i) => i !== 2)]
const ETHIOPIAN_QUALIFICATIONS_NOTE = 'AABE is the Accounting and Auditing Board of Ethiopia. ETICPA is the Ethiopian Institute of Certified Public Accountants.'

// A1-2: what a member is asked to confirm (the Membership Terms, clause 4.1), in the form's own short lines.
const MEMBER_CONFIRMS = [
  'that the information you gave us is true and up to date',
  'that you hold every qualification, licence and registration your work requires in each country where you offer it',
  'that you hold professional indemnity insurance appropriate to your services',
  'that you are supervised for anti-money-laundering purposes where the law requires it',
  'that no disciplinary order restricts your right to practise',
  'whether your professional body allows you to pay a fee for introductions',
]

type ApplicantType = 'firm' | 'independent'

export default function JoinNetworkPage() {
  const [applicantType, setApplicantType] = useState<ApplicantType | null>(null)
  const [form, setForm] = useState({
    practice_name: '', contact_name: '', email: '', phone: '', website: '',
    practice_type: '', location: '', years_of_experience: '', languages: '', specialisms: '', about: '', _h: '',
    open_to_employment: '', currently_hiring: '',
  })
  const [qualifications, setQualifications] = useState<string[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [fieldErrors, setFieldErrors] = useState<{ practice_name?: boolean; practice_type?: boolean; contact_name?: boolean; email?: boolean; location?: boolean; open_to_employment?: boolean; currently_hiring?: boolean; about?: boolean }>({})
  const [errorAttempt, setErrorAttempt] = useState(0)
  // What the server said went wrong, shown as it is (the site's shared messages).
  const [errorText, setErrorText] = useState('')
  // A1-2: the city and the LinkedIn profile have boxes of their own; a payroll specialist who came from a
  // country page registers an interest and has words of their own; the e-mail link comes back with an answer.
  const [city, setCity] = useState('')
  const [cityError, setCityError] = useState(false)
  const [linkedin, setLinkedin] = useState('')
  const [payroll, setPayroll] = useState(false)
  const [linkState, setLinkState] = useState<ConfirmLinkState>('idle')
  const ids = useFormIds()
  // handleSubmit scrolls the first error into view itself, so focus moves without a second scroll.
  const [formRef, focusFirstInvalid] = useFocusFirstInvalid<HTMLFormElement>(true)
  const successHeading = useFocusOnShow<HTMLHeadingElement>(status === 'success' || linkState !== 'idle')
  const fe = (field: keyof typeof fieldErrors) => invalidProps(fieldErrors[field], ids.errId(field))
  const empRef = useRef<HTMLDivElement>(null)
  const hiringRef = useRef<HTMLDivElement>(null)
  const aboutRef = useRef<HTMLDivElement>(null)
  const practiceNameRef = useRef<HTMLDivElement>(null)
  const practiceTypeRef = useRef<HTMLDivElement>(null)
  const contactNameRef = useRef<HTMLDivElement>(null)
  const emailRef = useRef<HTMLDivElement>(null)
  const locationRef = useRef<HTMLDivElement>(null)
  const cityRef = useRef<HTMLDivElement>(null)
  const personCheck = useRef<PersonCheckHandle>(null)
  const [personCheckToken, setPersonCheckToken] = useState('')
  // Brand name for the wording (owner decision D248). The layout reads it on the server, so the HTML and the
  // browser hold the same words (EthioTax's own HTML is changed on its way; a word set later would not match).
  const isEthioTaxBrand = useIsEthioTaxView()
  // W4-1 (D643): an invitation from a country page (?interest=…&country=…) is
  // named on the form, pre-fills the location and is added to the
  // application text; read after mount.
  const [invite, setInvite] = useState<{ label: string; country: string } | null>(null)
  // CN-1 (D673, D675): the student pointer is Accounting Body's only; added after
  // mount once the browser check says so, so the first HTML never holds it.
  const [showStudentPointer, setShowStudentPointer] = useState(false)
  useEffect(() => {
    setShowStudentPointer(!isEthioTaxBrowser(document.cookie, window.location.hostname))
    // A1-2: contributors and students apply on the contributor form; an older link is sent on to it.
    const params = new URLSearchParams(window.location.search)
    const interest = params.get('interest')
    if (interest === 'contributor' || interest === 'student') {
      window.location.replace(networkJoinHref(interest, params.get('country') ?? ''))
      return
    }
    const answer = confirmLinkState(window.location.search)
    setLinkState(answer.state)
    const found = readNetworkInvite(window.location.search)
    setInvite(found)
    setPayroll(answer.payroll || (found !== null && interest === 'payroll-team'))
    if (found) setForm(prev => (prev.location ? prev : { ...prev, location: found.country }))
  }, [])
  const platformName = brandName(isEthioTaxBrand)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    // Unified validation — all fields in strict visual form order
    const errors: { practice_name?: boolean; practice_type?: boolean; contact_name?: boolean; email?: boolean; location?: boolean; open_to_employment?: boolean; currently_hiring?: boolean; about?: boolean } = {}
    if (applicantType === 'firm' && !form.practice_name.trim()) errors.practice_name = true
    if (!form.practice_type) errors.practice_type = true
    if (!form.contact_name.trim()) errors.contact_name = true
    if (!isEmailShape(form.email)) errors.email = true
    if (!form.location.trim()) errors.location = true
    if (!form.about.trim()) errors.about = true
    const noCity = !city.trim()
    setCityError(noCity)
    if (noCity || Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      setErrorAttempt(n => n + 1)
      // Scroll to first error in strict visual order
      const firstError = [
        errors.practice_name && practiceNameRef,
        errors.practice_type && practiceTypeRef,
        errors.contact_name && contactNameRef,
        errors.email && emailRef,
        errors.location && locationRef,
        noCity && cityRef,
        errors.about && aboutRef,
      ].find(Boolean) as React.RefObject<HTMLDivElement> | undefined
      if (firstError?.current) firstError.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
      focusFirstInvalid()
      return
    }
    setFieldErrors({})
    setStatus('loading')
    const token = personCheckToken
    const payload = {
      ...form,
      about: `[${applicantType === 'firm' ? 'FIRM' : 'INDEPENDENT'}] ${networkInviteLine(invite)}Qualifications: ${qualifications.join(', ')}. ${form.about}${form.open_to_employment ? ` | Open to employment: ${form.open_to_employment}` : ''}${form.currently_hiring ? ` | Currently hiring: ${form.currently_hiring}` : ''}`,
      'cf-turnstile-response': token,
    }
    try {
      const res = await fetch('/api/firms-application', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          form_version: FORM_VERSION,
          member_kind: payroll ? 'payroll' : applicantType === 'firm' ? 'firm' : 'independent',
          country: form.location,
          city,
          linkedin_url: linkedin,
          qualifications,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setErrorText(typeof json.error === 'string' ? json.error : '')
        throw new Error('application not sent')
      }
      setErrorText('')
      setStatus('success')
      personCheck.current?.reset()
    } catch (err) {
      console.error(err)
      setStatus('error')
      personCheck.current?.reset()
    }
  }

  const toggleSpecialism = (s: string) => {
    const current = form.specialisms ? form.specialisms.split(', ').filter(Boolean) : []
    const updated = current.includes(s) ? current.filter(x => x !== s) : [...current, s]
    setForm({ ...form, specialisms: updated.join(', ') })
  }

  const toggleQualification = (q: string) => {
    setQualifications(prev => prev.includes(q) ? prev.filter(x => x !== q) : [...prev, q])
  }

  return (
    <>
      <div className="min-h-screen bg-surface">

      {/* HERO */}
      <section className="relative overflow-hidden bg-navy-950 py-16 md:py-20">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[70%] opacity-20"
            style={{ background: 'radial-gradient(ellipse at center top, var(--hero-glow, #3a4f9a) 0%, transparent 70%)' }} />
          <div className="absolute inset-0 opacity-[0.03]"
            style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)', backgroundSize: '60px 60px' }} />
        </div>
        <div className="container-site relative z-10">
          <nav className="flex items-center gap-2 text-white/70 text-sm mb-8">
            <a href="/" className="text-white/70 hover:text-white transition-colors">Home</a>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
            <a href="/firms-freelancers" className="text-white/70 hover:text-white transition-colors">Firms &amp; Freelancers</a>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
            <span className="text-white/70">{payroll ? 'Register Your Interest' : 'Apply to Join'}</span>
          </nav>
          <span className="eyebrow text-gold-400 mb-4 block">{`The ${platformName} Network`}</span>
          <h1 className="font-display text-white text-4xl md:text-5xl mb-4 leading-tight" style={{ letterSpacing: '-0.02em' }}>{payroll ? 'Register Your Interest' : 'Apply to Join Our Network'}</h1>
          <p className="text-white/60 text-xl leading-relaxed max-w-2xl">
            {payroll
              ? 'Every registration is read by our team. Registering your interest is free and brings no promise of work or income.'
              : `Every application is read by our team. Joining the ${platformName} network is free, and acceptance is not guaranteed.`}
          </p>
        </div>
      </section>

      <section className="py-16 px-6">
        <div className="max-w-3xl mx-auto">

          {status === 'success' || linkState !== 'idle' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm">
              <h2 ref={successHeading} tabIndex={-1} className="font-display text-2xl text-navy-950 mb-3">
                {status === 'success' ? CONFIRM_WORDS.sent.heading
                  : linkState === 'confirmed' ? CONFIRM_WORDS.confirmed.heading
                  : linkState === 'already' ? CONFIRM_WORDS.already.heading
                  : linkState === 'invalid' ? CONFIRM_WORDS.invalid.heading
                  : 'Please Try Again'}
              </h2>
              <p className="text-slate-500 leading-relaxed max-w-md mx-auto">
                {status === 'success' ? (payroll ? CONFIRM_WORDS.sent.payroll : CONFIRM_WORDS.sent.application)
                  : linkState === 'confirmed' ? (payroll ? CONFIRM_WORDS.confirmed.payroll : CONFIRM_WORDS.confirmed.member)
                  : linkState === 'already' ? CONFIRM_WORDS.already.text
                  : linkState === 'invalid' ? (payroll ? CONFIRM_WORDS.invalid.payroll : CONFIRM_WORDS.invalid.text)
                  : 'Something went wrong on our side. Please press the button in our email again in a few minutes.'}
              </p>
              {linkState === 'invalid' && (
                <a href={payroll ? '/global-payroll' : '/firms-freelancers/join'} className="inline-block mt-6 text-sm font-medium text-navy-700 hover:text-gold-600 transition-colors">
                  {payroll ? 'Go to Global Payroll' : 'Apply to join our network'}
                </a>
              )}
            </div>
          ) : (
            <div className="space-y-6">

              {invite && (
                <p className="bg-white rounded-xl border border-gold-400 shadow-sm px-6 py-4 text-sm text-navy-950" role="status">
                  {payroll ? (
                    <>You are registering your interest: <strong className="font-semibold">payroll and Employer of Record (EOR)</strong> in {invite.country}.</>
                  ) : (
                    <>You are applying to join: <strong className="font-semibold">{invite.label}</strong>, {invite.country}.</>
                  )}
                </p>
              )}

              {/* TYPE SELECTOR */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8">
                <h2 className="font-display text-xl text-navy-950 mb-2">I am applying as</h2>
                <p className="text-sm text-slate-500 mb-6">Please select the option that best describes your professional status. The application form will adapt accordingly.</p>
                {/* CN-1 (D673): students have their own short form (Accounting Body only for now). */}
                {showStudentPointer && (
                  <p className="text-sm text-slate-600 mb-6">
                    Want to research and write with us instead?{' '}
                    <a href="/contributors/apply" className="font-semibold text-navy-800 hover:text-navy-950 underline">Apply to the Contributor Network</a>.
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setApplicantType('firm')}
                    className={`flex items-start gap-4 p-5 rounded-xl border-2 text-left transition-all ${
                      applicantType === 'firm'
                        ? 'border-navy-950 bg-navy-50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      applicantType === 'firm' ? 'bg-navy-950' : 'bg-slate-100'
                    }`}>
                      <svg className={`w-5 h-5 ${applicantType === 'firm' ? 'text-white' : 'text-slate-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeWidth="1.75" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-semibold text-navy-950 mb-1">Accounting Firm</p>
                      <p className="text-xs text-slate-500 leading-relaxed">An established practice, consultancy, or bureau applying on behalf of the organisation.</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setApplicantType('independent')}
                    className={`flex items-start gap-4 p-5 rounded-xl border-2 text-left transition-all ${
                      applicantType === 'independent'
                        ? 'border-navy-950 bg-navy-50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                      applicantType === 'independent' ? 'bg-navy-950' : 'bg-slate-100'
                    }`}>
                      <svg className={`w-5 h-5 ${applicantType === 'independent' ? 'text-white' : 'text-slate-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeWidth="1.75" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-semibold text-navy-950 mb-1">Independent Professional</p>
                      <p className="text-xs text-slate-500 leading-relaxed">A qualified individual accountant, bookkeeper, tax adviser, or finance professional applying in a personal capacity.</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* FORM — shown only after type selected */}
              {applicantType && (
                <form ref={formRef} onSubmit={handleSubmit} className="space-y-6">
                  <FormErrorSummary show={cityError || Object.values(fieldErrors).some(Boolean)} attempt={errorAttempt} />

                  {/* PRACTICE / PERSONAL DETAILS */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-6">
                    <h2 className="font-display text-xl text-navy-950">
                      {applicantType === 'firm' ? 'Firm Details' : 'Personal Details'}
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      {applicantType === 'firm' && (
                        <div ref={practiceNameRef}>
                          <label htmlFor={ids.id('practice_name')} className="block text-sm font-semibold mb-2" style={{ color: fieldErrors.practice_name ? '#88671c' : '#0C1A3D' }}>Firm Name <span aria-hidden="true">*</span></label>
                          {fieldErrors.practice_name && <p id={ids.errId('practice_name')} className="text-xs font-semibold mb-1" style={{ color: '#88671c' }}>Please enter your firm name.</p>}
                          <input id={ids.id('practice_name')} aria-required="true" autoComplete="organization" {...fe('practice_name')} type="text" value={form.practice_name} onChange={(e) => { setForm({ ...form, practice_name: e.target.value }); if (e.target.value.trim()) setFieldErrors(prev => ({ ...prev, practice_name: false })) }}
                            className="w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent" placeholder="Your firm name"
                            style={{ borderColor: fieldErrors.practice_name ? '#C9982A' : '' }} />
                        </div>
                      )}
                      <div ref={practiceTypeRef}>
                        <label htmlFor={ids.id('practice_type')} className="block text-sm font-semibold mb-2" style={{ color: fieldErrors.practice_type ? '#88671c' : '#0C1A3D' }}>{applicantType === 'firm' ? 'Practice Type' : 'Professional Role'} <span aria-hidden="true">*</span></label>
                        {fieldErrors.practice_type && <p id={ids.errId('practice_type')} className="text-xs font-semibold mb-1" style={{ color: '#88671c' }}>Please select an option.</p>}
                        <select id={ids.id('practice_type')} aria-required="true" {...fe('practice_type')} value={form.practice_type} onChange={(e) => { setForm({ ...form, practice_type: e.target.value }); if (e.target.value) setFieldErrors(prev => ({ ...prev, practice_type: false })) }}
                          className="w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent bg-white"
                          style={{ borderColor: fieldErrors.practice_type ? '#C9982A' : '' }}>
                          <option value="">Select</option>
                          {(applicantType === 'firm' ? firmTypes : independentTypes).map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                        {form.practice_type.startsWith('Financial Plan') && <p className="text-xs text-slate-500 mt-2" role="status">{FINANCIAL_PLANNING_NOTE}</p>}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div ref={contactNameRef}>
                        <label htmlFor={ids.id('contact_name')} className="block text-sm font-semibold mb-2" style={{ color: fieldErrors.contact_name ? '#88671c' : '#0C1A3D' }}>{applicantType === 'firm' ? 'Primary Contact Name' : 'Full Name'} <span aria-hidden="true">*</span></label>
                        {fieldErrors.contact_name && <p id={ids.errId('contact_name')} className="text-xs font-semibold mb-1" style={{ color: '#88671c' }}>Please enter a name.</p>}
                        <input id={ids.id('contact_name')} aria-required="true" autoComplete="name" {...fe('contact_name')} type="text" value={form.contact_name} onChange={(e) => { setForm({ ...form, contact_name: e.target.value }); if (e.target.value.trim()) setFieldErrors(prev => ({ ...prev, contact_name: false })) }}
                          className="w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent" placeholder="Full name"
                          style={{ borderColor: fieldErrors.contact_name ? '#C9982A' : '' }} />
                      </div>
                      <div ref={emailRef}>
                        <label htmlFor={ids.id('email')} className="block text-sm font-semibold mb-2" style={{ color: fieldErrors.email ? '#88671c' : '#0C1A3D' }}>Email Address <span aria-hidden="true">*</span></label>
                        {fieldErrors.email && <p id={ids.errId('email')} className="text-xs font-semibold mb-1" style={{ color: '#88671c' }}>Please enter a valid email address.</p>}
                        <input id={ids.id('email')} aria-required="true" autoComplete="email" {...fe('email')} type="email" value={form.email} onChange={(e) => { setForm({ ...form, email: e.target.value }); if (e.target.value.trim()) setFieldErrors(prev => ({ ...prev, email: false })) }}
                          className="w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent" placeholder="you@example.com"
                          style={{ borderColor: fieldErrors.email ? '#C9982A' : '' }} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div>
                        <label htmlFor={ids.id('phone')} className="block text-sm font-semibold text-navy-950 mb-2">Phone Number</label>
                        <input id={ids.id('phone')} autoComplete="tel" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}
                          className="w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent" placeholder="Optional" />
                      </div>
                      <div>
                        <label htmlFor={ids.id('website')} className="block text-sm font-semibold text-navy-950 mb-2">
                          {applicantType === 'firm' ? 'Firm Website' : 'Website'}
                        </label>
                        <input id={ids.id('website')} autoComplete="url" type="text" inputMode="url" value={form.website}
                          onChange={(e) => setForm({ ...form, website: e.target.value })}
                          className="w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent"
                          placeholder="example.com" />
                      </div>
                    </div>
                    {applicantType === 'independent' && (
                      <div>
                        <label htmlFor={ids.id('linkedin')} className="block text-sm font-semibold text-navy-950 mb-2">LinkedIn profile</label>
                        <input id={ids.id('linkedin')} type="text" inputMode="url" value={linkedin} onChange={(e) => setLinkedin(e.target.value)}
                          className="w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent"
                          placeholder="linkedin.com/in/your-name" />
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div ref={locationRef}>
                        <label htmlFor={ids.id('location')} className="block text-sm font-semibold mb-2"
                          style={{ color: fieldErrors.location ? '#88671c' : '#0C1A3D' }}>Country <span aria-hidden="true">*</span></label>
                        {fieldErrors.location && (
                          <p id={ids.errId('location')} className="text-xs font-semibold mb-1" style={{ color: '#88671c' }}>Please enter your country.</p>
                        )}
                        <input id={ids.id('location')} aria-required="true" autoComplete="country-name" {...fe('location')} type="text" value={form.location}
                          onChange={(e) => {
                            setForm({ ...form, location: e.target.value })
                            if (e.target.value.trim()) setFieldErrors(prev => ({ ...prev, location: false }))
                          }}
                          className="w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent"
                          style={{ borderColor: fieldErrors.location ? '#C9982A' : '' }} />
                      </div>
                      <div ref={cityRef}>
                        <label htmlFor={ids.id('city')} className="block text-sm font-semibold mb-2"
                          style={{ color: cityError ? '#88671c' : '#0C1A3D' }}>City <span aria-hidden="true">*</span></label>
                        {cityError && (
                          <p id={ids.errId('city')} className="text-xs font-semibold mb-1" style={{ color: '#88671c' }}>Please enter your city.</p>
                        )}
                        <input id={ids.id('city')} aria-required="true" autoComplete="address-level2" {...invalidProps(cityError, ids.errId('city'))}
                          type="text" value={city}
                          onChange={(e) => { setCity(e.target.value); if (e.target.value.trim()) setCityError(false) }}
                          className="w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent"
                          style={{ borderColor: cityError ? '#C9982A' : '' }} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div>
                        <label htmlFor={ids.id('years_of_experience')} className="block text-sm font-semibold text-navy-950 mb-2">Years of Experience</label>
                        <select id={ids.id('years_of_experience')} value={form.years_of_experience} onChange={(e) => setForm({ ...form, years_of_experience: e.target.value })}
                          className="w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent bg-white">
                          <option value="">Select</option>
                          <option value="0-2 years">0–2 years</option>
                          <option value="3-5 years">3–5 years</option>
                          <option value="6-10 years">6–10 years</option>
                          <option value="10+ years">10+ years</option>
                        </select>
                      </div>
                      {(isEthioTaxBrand || applicantType === 'independent') && (
                        <div>
                          <label htmlFor={ids.id('languages')} className="block text-sm font-semibold text-navy-950 mb-2">Languages Spoken</label>
                          <input id={ids.id('languages')} type="text" value={form.languages} onChange={(e) => setForm({ ...form, languages: e.target.value })}
                            className="w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent"
                            placeholder={isEthioTaxBrand ? "e.g. English, Amharic, Afaan Oromoo" : "e.g. English, French, Spanish"} />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* QUALIFICATIONS */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-4">
                    <h2 id={ids.id('qualifications')} className="font-display text-xl text-navy-950">Professional Qualifications</h2>
                    <p className="text-sm text-slate-500">Select all professional qualifications held by {applicantType === 'firm' ? 'your team' : 'you'}.</p>
                    {isEthioTaxBrand && <p className="text-xs text-slate-500">{ETHIOPIAN_QUALIFICATIONS_NOTE}</p>}
                    <div role="group" aria-labelledby={ids.id('qualifications')} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {(isEthioTaxBrand ? ethioTaxQualificationOptions : qualificationOptions).map((q) => (
                        <label key={q} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                          <input type="checkbox" className="accent-gold-500" checked={qualifications.includes(q)} onChange={() => toggleQualification(q)} />
                          {q}
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* SPECIALISMS */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-4">
                    <h2 id={ids.id('specialisms')} className="font-display text-xl text-navy-950">Service Specialisms</h2>
                    <p className="text-sm text-slate-500">
                      Select all service areas {applicantType === 'firm' ? 'your firm' : 'you'} can deliver.
                      {!payroll && ' We use this to choose which customer requests to offer you as introductions.'}
                    </p>
                    <div role="group" aria-labelledby={ids.id('specialisms')} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {specialismOptions.map((s) => (
                        <label key={s} className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                          <input type="checkbox" className="accent-gold-500"
                            checked={form.specialisms.split(', ').filter(Boolean).includes(s)}
                            onChange={() => toggleSpecialism(s)} />
                          {s}
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-slate-500">{FINANCIAL_PLANNING_NOTE}</p>
                  </div>

                  {/* EMPLOYMENT QUESTIONS */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-6">
                    <h2 className="font-display text-xl text-navy-950">Employment &amp; Hiring</h2>
                    <p className="text-sm text-slate-500">
                      {applicantType === 'firm'
                        ? 'This question is for our recruitment service: your answer tells us whether to contact you about hiring. It is optional.'
                        : 'These questions are for our recruitment service: your answers tell us whether to contact you about jobs or hiring. Both are optional.'}
                    </p>

                    {/* Q1 — open to employment — independent only */}
                    {applicantType === 'independent' && (
                      <div ref={empRef} className="rounded-lg p-3 -m-3 transition-all"
                        style={fieldErrors.open_to_employment ? { outline: '2px solid #C9982A', outlineOffset: '2px', borderRadius: '8px' } : {}}>
                        <p id={ids.id('open_to_employment')} className="block text-sm font-semibold mb-3"
                          style={{ color: fieldErrors.open_to_employment ? '#88671c' : '#0C1A3D' }}>
                          Are you currently open to permanent or contract employment opportunities?
                        </p>
                        <div role="radiogroup" aria-labelledby={ids.id('open_to_employment')} {...fe('open_to_employment')} className="space-y-2">
                          {[
                            { value: 'Yes — actively looking', label: 'Yes — actively looking' },
                            { value: 'Yes — open but not actively searching', label: 'Yes — open but not actively searching' },
                            { value: 'No — not currently open to employment', label: 'No — not currently open to employment' },
                          ].map(opt => (
                            <button
                              type="button"
                              key={opt.value}
                              role="radio"
                              aria-checked={form.open_to_employment === opt.value}
                              onClick={() => { setForm({ ...form, open_to_employment: form.open_to_employment === opt.value ? '' : opt.value }); setFieldErrors(prev => ({ ...prev, open_to_employment: false })) }}
                              className="flex items-center gap-3 text-sm text-left w-full px-4 py-3 rounded-lg border transition-all"
                              style={{
                                borderColor: form.open_to_employment === opt.value ? '#C9982A' : '#e2e8f0',
                                background: form.open_to_employment === opt.value ? '#fdf8ee' : '#fff',
                                color: form.open_to_employment === opt.value ? '#0C1A3D' : '#475569',
                                fontWeight: form.open_to_employment === opt.value ? 600 : 400,
                              }}>
                              <span className="w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center"
                                style={{ borderColor: form.open_to_employment === opt.value ? '#C9982A' : '#cbd5e1' }}>
                                {form.open_to_employment === opt.value && (
                                  <span className="w-2 h-2 rounded-full" style={{ background: '#C9982A' }} />
                                )}
                              </span>
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Q2 — currently hiring — both */}
                    <div ref={hiringRef} className="rounded-lg p-3 -m-3 transition-all"
                      style={fieldErrors.currently_hiring ? { outline: '2px solid #C9982A', outlineOffset: '2px', borderRadius: '8px' } : {}}>
                      <p id={ids.id('currently_hiring')} className="block text-sm font-semibold mb-3"
                        style={{ color: fieldErrors.currently_hiring ? '#88671c' : '#0C1A3D' }}>
                        {applicantType === 'firm' ? 'Is your firm currently hiring?' : 'Are you or your contacts currently hiring?'}
                      </p>
                      <div role="radiogroup" aria-labelledby={ids.id('currently_hiring')} {...fe('currently_hiring')} className="space-y-2">
                        {[
                          { value: 'Yes — actively hiring now', label: 'Yes — actively hiring now' },
                          { value: 'Possibly — within the next 6 months', label: 'Possibly — within the next 6 months' },
                          { value: 'No — not hiring at this time', label: 'No — not hiring at this time' },
                        ].map(opt => (
                          <button
                            type="button"
                            key={opt.value}
                            role="radio"
                            aria-checked={form.currently_hiring === opt.value}
                            onClick={() => { setForm({ ...form, currently_hiring: form.currently_hiring === opt.value ? '' : opt.value }); setFieldErrors(prev => ({ ...prev, currently_hiring: false })) }}
                            className="flex items-center gap-3 text-sm text-left w-full px-4 py-3 rounded-lg border transition-all"
                            style={{
                              borderColor: form.currently_hiring === opt.value ? '#C9982A' : '#e2e8f0',
                              background: form.currently_hiring === opt.value ? '#fdf8ee' : '#fff',
                              color: form.currently_hiring === opt.value ? '#0C1A3D' : '#475569',
                              fontWeight: form.currently_hiring === opt.value ? 600 : 400,
                            }}>
                            <span className="w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center"
                              style={{ borderColor: form.currently_hiring === opt.value ? '#C9982A' : '#cbd5e1' }}>
                              {form.currently_hiring === opt.value && (
                                <span className="w-2 h-2 rounded-full" style={{ background: '#C9982A' }} />
                              )}
                            </span>
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* ABOUT */}
                  <div ref={aboutRef} className="bg-white rounded-xl border shadow-sm p-8 space-y-4 transition-all"
                    style={{ borderColor: fieldErrors.about ? '#C9982A' : '#e2e8f0' }}>
                    <h2 id={ids.id('about')} className="font-display text-xl text-navy-950"
                      style={fieldErrors.about ? { color: '#88671c' } : undefined}>
                      {applicantType === 'firm' ? 'About Your Firm' : 'About You'} <span aria-hidden="true">*</span>
                    </h2>
                    <p className="text-sm text-slate-500">
                      {applicantType === 'firm'
                        ? 'Provide a brief overview of your firm — size, history, key services, and the types of clients you typically serve.'
                        : 'Provide a brief professional biography — your background, experience, areas of expertise, and the types of engagements you are looking to take on.'}
                    </p>
                    {fieldErrors.about && (
                      <p id={ids.errId('about')} className="text-xs font-semibold" style={{ color: '#88671c' }}>Please complete this field to continue.</p>
                    )}
                    <textarea aria-labelledby={ids.id('about')} aria-required="true" {...fe('about')} rows={5} value={form.about} onChange={(e) => { setForm({ ...form, about: e.target.value }); if (e.target.value.trim()) setFieldErrors(prev => ({ ...prev, about: false })) }}
                      className="w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent"
                      placeholder={applicantType === 'firm'
                        ? (isEthioTaxBrand
                          ? 'e.g. We are an accounting firm based in Addis Ababa with 12 qualified professionals specialising in audit, tax, and advisory services for businesses across Ethiopia...'
                          : 'e.g. We are a mid-sized accounting firm based in Johannesburg with 12 qualified professionals specialising in audit, tax, and advisory services for SMEs...')
                        : (isEthioTaxBrand
                          ? 'e.g. I am a licensed accountant with 8 years of experience in financial reporting and tax compliance, working with businesses in Addis Ababa and across Ethiopia...'
                          : 'e.g. I am an ACCA-qualified accountant with 8 years of experience in financial reporting and tax compliance, having worked with clients across the UK and Nigeria...')} />
                  </div>

                  {/* WHAT MEMBERS CONFIRM (A1-2; the Membership Terms, clause 4.1) */}
                  {!payroll && (
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-4">
                      <h2 className="font-display text-xl text-navy-950">What members confirm</h2>
                      <p className="text-sm text-slate-500">
                        If we accept your application, we will ask you to confirm, before your membership starts and each year:
                      </p>
                      <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700">
                        {MEMBER_CONFIRMS.map(c => <li key={c}>{c}</li>)}
                      </ul>
                      <p className="text-sm text-slate-700">
                        Membership is free. Read the{' '}
                        <a href={termsAddress(MEMBERSHIP_TERMS)} target="_blank" rel="noopener" className="font-semibold text-navy-800 hover:text-navy-950 underline">Membership Terms</a>
                        {' '}and the{' '}
                        <a href={termsAddress(INTRODUCTION_TERMS)} target="_blank" rel="noopener" className="font-semibold text-navy-800 hover:text-navy-950 underline">Introduction and Commission Terms</a>.
                      </p>
                    </div>
                  )}

                  {/* SUBMIT */}
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8">
                    <div className="bg-slate-50 rounded-lg border border-slate-200 p-4 mb-6">
                      {payroll ? (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        By registering you confirm that the information you have given is true and complete. Registering your interest brings no promise of work or income.
                      </p>
                      ) : (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        By submitting this application you confirm that the information you have given is true and complete. We may check it against public registers; our checks are for our own purposes and are not a guarantee to anyone. Submitting this form does not guarantee acceptance, and membership brings no promise of introductions, work or income.
                      </p>
                      )}
                    </div>
                    {status === 'error' && <p role="alert" className="text-red-700 text-sm mb-4">{errorText || 'Something went wrong. Please try again.'}</p>}
                    {/* Honeypot — hidden from real users, bots fill it */}
                    <input type="text" value={form._h} onChange={(e) => setForm({ ...form, _h: e.target.value })} style={{ display: 'none' }} tabIndex={-1} autoComplete="off" aria-hidden="true" />
                    {/* Turnstile invisible widget */}
                    <PersonCheck ref={personCheck} onToken={setPersonCheckToken} />
                    <button type="submit" disabled={status === 'loading'}
                      className="w-full bg-navy-950 hover:bg-navy-900 text-white font-semibold h-12 px-6 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50">
                      {status === 'loading' ? 'Submitting...' : payroll ? 'Register my interest' : 'Submit Application'}
                      {status !== 'loading' && (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                      )}
                    </button>
                    <PrivacyNote className="text-xs text-slate-500 text-center mt-4" />
                  </div>

                </form>
              )}

            </div>
          )}
        </div>
      </section>
    </div>
    </>
  )
}
