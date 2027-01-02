'use client'

export const dynamic = 'force-dynamic'

import { useState, useRef } from 'react'
import { notFound } from 'next/navigation'
import Link from '@/components/QuietLink'
import PersonCheck, { type PersonCheckHandle } from '@/components/PersonCheck'
import { useFocusOnReturn, useFormIds, useFocusOnShow } from '@/lib/form-a11y'
import PrivacyNote from '@/components/PrivacyNote'
import IntroductionConsent from '@/components/IntroductionConsent'
import { consentFields } from '@/lib/consent-rules'
import { services, allServices, serviceForSite } from './_services-data'

export default function ServicePageClient({ params, isEthioTax = false }: { params: { slug: string }, isEthioTax?: boolean }) {
  const listed = Object.prototype.hasOwnProperty.call(services, params.slug) ? services[params.slug] : undefined
  if (!listed) notFound()
  const service = serviceForSite(listed, isEthioTax)
  const delivered = service.model === 'deliver'

  const [form, setForm] = useState({
    name: '', email: '', phone: '', service_type: service.name, message: '', _h: ''
  })
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const ids = useFormIds()
  const successHeading = useFocusOnShow<HTMLHeadingElement>(status === 'success')
  useFocusOnReturn(status === 'success', ids.id('message'))
  const personCheck = useRef<PersonCheckHandle>(null)
  // The two confirmations asked before an introduction (not asked for our own services).
  const [consentRead, setConsentRead] = useState(false)
  const [consentShare, setConsentShare] = useState(false)
  const [consentMissing, setConsentMissing] = useState(false)
  const consentMissingLine = useRef<HTMLParagraphElement>(null)
  const [serverSentence, setServerSentence] = useState('')

  const brandColor = isEthioTax ? '#0f2d1e' : '#0C1A3D'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!delivered && !(consentRead && consentShare)) {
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
        body: JSON.stringify({ ...form, ...(delivered ? {} : consentFields(consentRead, consentShare)), 'cf-turnstile-response': await personCheck.current?.token() ?? '' }),
      })
      const json = await res.json()
      if (!res.ok) {
        if (typeof json.error === 'string') setServerSentence(json.error)
        throw new Error('help request refused')
      }
      setStatus('success')
      setConsentRead(false)
      setConsentShare(false)
      setForm({ name: '', email: '', phone: '', service_type: service.name, message: '', _h: '' })
      personCheck.current?.reset()
    } catch (err) {
      console.error(err)
      setStatus('error')
      personCheck.current?.reset()
    }
  }

  return (
    <div className="bg-surface">

      {/* HERO */}
      <section className="relative overflow-hidden bg-navy-950 py-16 md:py-24">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[120%] h-[70%] opacity-20"
            style={{ background: 'radial-gradient(ellipse at center top, var(--hero-glow, #3a4f9a) 0%, transparent 70%)' }} />
        </div>
        <div className="container-site relative z-10">
          <div className="max-w-3xl">
            <nav className="flex items-center gap-2 text-white/70 text-sm mb-8 flex-wrap">
              <Link href="/" className="text-white/70 hover:text-white transition-colors">Home</Link>
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              <Link href="/get-help" className="text-white/70 hover:text-white transition-colors">Get Help</Link>
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              <span className="text-white/70">{service.name}</span>
            </nav>
            <span className="eyebrow text-gold-400 mb-4 block">{delivered ? 'Our Own Service' : 'Introduction to a Professional'}</span>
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
            <h2 className="font-display text-2xl text-navy-950 mb-6">{delivered ? <>What&apos;s included</> : 'What you can ask for'}</h2>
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
              <span className="eyebrow mb-3 block">{delivered ? 'Submit a Brief' : 'Ask for an Introduction'}</span>
              <h2 className="section-title mb-4">{service.name} — {delivered ? 'Submit Your Service Brief' : 'Tell Us What You Need'}</h2>
              <p className="text-slate-500 text-lg">
                {delivered
                  ? 'Tell us what you need below. We aim to reply within one working day. Nothing starts without a signed agreement.'
                  : 'Tell us what you need below. We aim to reply within one working day, and we will look for an independent professional to introduce you to.'}
              </p>
            </div>

            {status === 'success' ? (
              <div className="bg-teal-50 border border-teal-200 rounded-xl p-12 text-center">
                <div className="w-14 h-14 rounded-full bg-teal-100 flex items-center justify-center mx-auto mb-5">
                  <svg className="w-7 h-7 text-teal-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 ref={successHeading} tabIndex={-1} className="font-display text-2xl text-navy-950 mb-3">{delivered ? 'Brief Received' : 'Request Received'}</h3>
                <p className="text-slate-600">{delivered ? 'We have received your brief. We aim to reply within one working day.' : 'We have received your request. We aim to reply within one working day.'}</p>
                <button onClick={() => setStatus('idle')}
                  className="mt-6 text-sm font-medium text-navy-700 hover:text-gold-600 transition-colors">
                  {delivered ? 'Submit another brief' : 'Send another request'}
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
                  <label htmlFor={ids.id('message')} className="block text-sm font-semibold text-navy-950 mb-1.5">Tell us more about what you need <span aria-hidden="true">*</span></label>
                  <textarea translate="no" id={ids.id('message')} required rows={5} value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-navy-950 focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent transition-all resize-none"
                    placeholder={delivered ? 'Please describe your situation, the scope of work required, and any relevant deadlines or countries...' : 'Please describe your situation, what you need help with, and any relevant deadlines or countries...'} />
                </div>
                {!delivered && (
                  <IntroductionConsent ref={consentMissingLine} isEthioTax={isEthioTax} read={consentRead} share={consentShare}
                    onRead={setConsentRead} onShare={setConsentShare} missing={consentMissing} />
                )}
                {status === 'error' && (
                  <p role="alert" className="text-red-600 text-sm">{serverSentence || 'Something went wrong. Please try again or contact us directly.'}</p>
                )}
                <PersonCheck ref={personCheck} isEthioTax={isEthioTax} />
                <button type="submit" disabled={status === 'loading'}
                  className="w-full h-12 rounded-lg bg-navy-950 text-white font-semibold text-sm hover:bg-navy-900 transition-colors disabled:opacity-50 shadow-sm">
                  {status === 'loading' ? 'Submitting...' : delivered ? 'Submit Service Brief →' : 'Send My Request →'}
                </button>
                {/* Honeypot — hidden from real users, bots fill it */}
                <input type="text" value={form._h} onChange={(e) => setForm({ ...form, _h: e.target.value })} style={{ display: 'none' }} tabIndex={-1} autoComplete="off" aria-hidden="true" />
                {delivered && (
                  <p className="text-xs text-slate-400 text-center">
                    Delivered by {isEthioTax ? 'EthioTax' : 'Accounting Body'} through our own in-country entity, under a signed agreement. No work starts before you have signed it.
                  </p>
                )}
                <PrivacyNote />
              </form>
            )}
          </div>
        </div>
      </section>

      {/* OTHER SERVICES */}
      <section className="section bg-slate-50">
        <div className="container-site">
          <div className="text-center mb-10">
            <span className="eyebrow mb-3 block">Get Help</span>
            <h2 className="font-display text-3xl text-navy-950">Other help you can ask for</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {allServices.filter(s => s.slug !== params.slug).map(s => (
              <Link key={s.slug} href={`/get-help/${s.slug}`}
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
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: brandColor }} />
                <span className="text-xs font-bold uppercase tracking-widest" style={{ color: brandColor }}>
                  {isEthioTax ? 'EthioTax Recruitment' : 'Accounting Body Recruitment'}
                </span>
              </div>
              <h2 className="font-display leading-[1.06] mb-4"
                style={{ fontSize: 'clamp(1.8rem, 3.5vw, 2.8rem)', letterSpacing: '-0.03em', color: brandColor }}>
                {isEthioTax ? (
                  <>Also need to hire Ethiopian<br /><span style={{ opacity: 0.7 }}>finance talent?</span></>
                ) : (
                  <>Also need to hire accounting<br /><span style={{ opacity: 0.7 }}>or finance talent?</span></>
                )}
              </h2>
              <p className="text-base leading-relaxed mb-6" style={{ color: isEthioTax ? 'rgba(15,45,30,0.75)' : 'rgba(12,26,61,0.75)' }}>
                {isEthioTax
                  ? 'Submit a hiring brief — we search our vetted pool of Ethiopian finance professionals, manage every introduction, and guarantee every placement for 90 days.'
                  : 'Submit a hiring brief — we search our vetted candidate pool, manage every introduction, and guarantee every placement for 90 days.'}
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <Link href="/jobs/hire-talent"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[56px] px-7 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 shadow-sm"
                  style={{ background: brandColor }}>
                  Submit a hiring brief
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
                <Link href="/jobs/find-work"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[56px] px-7 rounded-xl text-sm font-semibold transition-all hover:opacity-80 border-2"
                  style={{ borderColor: brandColor, color: brandColor, background: 'transparent' }}>
                  Find work
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M17 8l4 4m0 0l-4 4m4-4H3" /></svg>
                </Link>
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden shrink-0 w-full lg:w-[380px]"
              style={{ background: brandColor, boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
              <div className="px-7 pt-6 pb-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-widest" style={{ color: '#C9982A' }}>{isEthioTax ? 'Why EthioTax' : 'Why Accounting Body'}</p>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: 'rgba(201,152,42,0.15)', color: 'var(--brand-gold-text, #C9982A)', border: '1px solid rgba(201,152,42,0.3)' }}>Not a job board</span>
                </div>
              </div>
              <div className="grid grid-cols-2">
                {[
                  { value: 'Managed', label: 'End-to-end service', sub: 'We handle every step' },
                  { value: '90 Days', label: 'Replacement guarantee', sub: 'On every permanent role' },
                  { value: '100%', label: 'Vetted candidates', sub: 'Every profile reviewed' },
                  isEthioTax
                    ? { value: 'Global', label: 'Diaspora coverage', sub: 'UK · USA · Canada · UAE' }
                    : { value: 'Finance', label: 'Specialists only', sub: 'Accounting, tax, audit & more' },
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
                <p className="text-xs text-white/70">{isEthioTax ? 'EthioTax manages every placement.' : 'Accounting Body manages every placement.'}</p>
                <Link href="/jobs/how-it-works" className="text-xs font-semibold ml-4 hover:opacity-80 transition-opacity" style={{ color: '#C9982A' }}>How it works →</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
