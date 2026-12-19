'use client'

// The student contributor application (CN-1; D646, D672, D673). A short form
// for students, sent to the SAME route and admin queue as the professional
// join form (/api/firms-application), tagged [STUDENT] (lib/student-contributor.ts).
// The same protections as that form: the person check (Turnstile) and the
// hidden honeypot field; the privacy note under the button.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import PersonCheck, { type PersonCheckHandle } from '@/components/PersonCheck'
import { invalidProps, useFocusFirstInvalid, useFocusOnShow, useFormIds } from '@/lib/form-a11y'
import FormErrorSummary from '@/components/FormErrorSummary'
import PrivacyNote from '@/components/PrivacyNote'
import { STUDENT_TOPICS, STUDENT_TYPE, YEARS_OF_STUDY, studentApplicationText, studentInviteCountry } from '@/lib/student-contributor'

type Field = 'contact_name' | 'email' | 'location' | 'university' | 'course' | 'about' | 'adult'
const EMPTY = { contact_name: '', email: '', location: '', university: '', course: '', year: '', languages: '', about: '', _h: '' }
const INPUT = 'w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent bg-white'
const ERROR_TEXT = 'text-xs font-semibold mb-1 text-gold-600'

export default function StudentApplyForm() {
  const [form, setForm] = useState(EMPTY)
  const [topics, setTopics] = useState<string[]>([])
  const [adult, setAdult] = useState(false)
  const [country, setCountry] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<Field, boolean>>>({})
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [token, setToken] = useState('')
  const personCheck = useRef<PersonCheckHandle>(null)
  const ids = useFormIds()
  const [formRef, focusFirstInvalid] = useFocusFirstInvalid<HTMLFormElement>()
  const successHeading = useFocusOnShow<HTMLHeadingElement>(status === 'success')

  // A country page passes ?country=<slug>: name it and pre-fill the country (after mount).
  useEffect(() => {
    const found = studentInviteCountry(window.location.search)
    setCountry(found)
    if (found) setForm(prev => (prev.location ? prev : { ...prev, location: found }))
  }, [])

  const set = (field: keyof typeof EMPTY, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }))
    if (value.trim()) setErrors(prev => ({ ...prev, [field]: false }))
  }
  const fe = (field: Field) => invalidProps(errors[field], ids.errId(field))
  const toggleTopic = (t: string) => setTopics(prev => (prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const found: Partial<Record<Field, boolean>> = {}
    if (!form.contact_name.trim()) found.contact_name = true
    if (!form.email.trim()) found.email = true
    if (!form.location.trim()) found.location = true
    if (!form.university.trim()) found.university = true
    if (!form.course.trim()) found.course = true
    if (!form.about.trim()) found.about = true
    if (!adult) found.adult = true
    if (Object.keys(found).length > 0) {
      setErrors(found)
      setAttempt(n => n + 1)
      focusFirstInvalid()
      return
    }
    setErrors({})
    setStatus('loading')
    const payload = {
      contact_name: form.contact_name, email: form.email, location: form.location, languages: form.languages,
      practice_name: '', phone: '', website: '', years_of_experience: '', practice_type: STUDENT_TYPE,
      specialisms: topics.join(', '),
      about: studentApplicationText({ university: form.university, course: form.course, year: form.year, topics, about: form.about, country }),
      _h: form._h,
      'cf-turnstile-response': token,
    }
    try {
      const res = await fetch('/api/firms-application', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? 'Something went wrong')
      setStatus('success')
    } catch (err) {
      console.error(err)
      setStatus('error')
    } finally {
      personCheck.current?.reset()
    }
  }

  if (status === 'success') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 md:p-12 text-center shadow-sm">
        <h2 ref={successHeading} tabIndex={-1} className="font-display text-2xl text-navy-950 mb-3">Application received</h2>
        <p className="text-slate-600 leading-relaxed max-w-md mx-auto">Thank you for applying to the Contributor Network. We read every application and will reply by email.</p>
        <Link href="/contributors" className="inline-block mt-6 text-sm font-semibold text-navy-800 hover:text-navy-950">Back to the Contributor Network</Link>
      </div>
    )
  }

  const label = (field: Field, text: string, required = true) => (
    <label htmlFor={ids.id(field)} className={`block text-sm font-semibold mb-2 ${errors[field] ? 'text-gold-600' : 'text-navy-950'}`}>
      {text}{required && <span aria-hidden="true"> *</span>}
    </label>
  )
  const err = (field: Field, text: string) => errors[field] ? <p id={ids.errId(field)} className={ERROR_TEXT}>{text}</p> : null

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">
      {country && (
        <p className="bg-white rounded-xl border border-gold-400 shadow-sm px-6 py-4 text-sm text-navy-950" role="status">
          You are applying to join: <strong className="font-semibold">Student contributors</strong>, {country}.
        </p>
      )}
      <FormErrorSummary show={Object.values(errors).some(Boolean)} attempt={attempt} />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-6">
        <h2 className="font-display text-xl text-navy-950">About you</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>{label('contact_name', 'Full name')}{err('contact_name', 'Please enter your name.')}
            <input id={ids.id('contact_name')} aria-required="true" autoComplete="name" {...fe('contact_name')} type="text" value={form.contact_name} onChange={e => set('contact_name', e.target.value)} className={INPUT} /></div>
          <div>{label('email', 'Email address')}{err('email', 'Please enter a valid email address.')}
            <input id={ids.id('email')} aria-required="true" autoComplete="email" {...fe('email')} type="email" value={form.email} onChange={e => set('email', e.target.value)} className={INPUT} placeholder="you@example.com" /></div>
        </div>
        <div>{label('location', 'Country')}{err('location', 'Please enter your country.')}
          <input id={ids.id('location')} aria-required="true" autoComplete="country-name" {...fe('location')} type="text" value={form.location} onChange={e => set('location', e.target.value)} className={INPUT} placeholder="e.g. Ethiopia, Kenya, United Kingdom" /></div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-6">
        <h2 className="font-display text-xl text-navy-950">Your studies</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>{label('university', 'University or college')}{err('university', 'Please enter your university or college.')}
            <input id={ids.id('university')} aria-required="true" autoComplete="organization" {...fe('university')} type="text" value={form.university} onChange={e => set('university', e.target.value)} className={INPUT} /></div>
          <div>{label('course', 'Course or qualification')}{err('course', 'Please enter what you are studying.')}
            <input id={ids.id('course')} aria-required="true" {...fe('course')} type="text" value={form.course} onChange={e => set('course', e.target.value)} className={INPUT} placeholder="e.g. BSc Accounting, BA Business Studies" /></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div><label htmlFor={ids.id('year')} className="block text-sm font-semibold mb-2 text-navy-950">Year of study</label>
            <select id={ids.id('year')} value={form.year} onChange={e => set('year', e.target.value)} className={INPUT}>
              <option value="">Select</option>
              {YEARS_OF_STUDY.map(y => <option key={y} value={y}>{y}</option>)}
            </select></div>
          <div><label htmlFor={ids.id('languages')} className="block text-sm font-semibold mb-2 text-navy-950">Languages you write well in</label>
            <input id={ids.id('languages')} type="text" value={form.languages} onChange={e => set('languages', e.target.value)} className={INPUT} placeholder="e.g. English, Amharic" /></div>
        </div>
        <fieldset>
          <legend className="block text-sm font-semibold mb-3 text-navy-950">Topics you would like to work on</legend>
          <div className="flex flex-wrap gap-2">
            {STUDENT_TOPICS.map(t => (
              <label key={t} className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${topics.includes(t) ? 'border-navy-950 bg-navy-50 text-navy-950' : 'border-slate-200 text-slate-700'}`}>
                <input type="checkbox" className="accent-navy-950" checked={topics.includes(t)} onChange={() => toggleTopic(t)} />{t}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 md:p-8 space-y-4">
        <h2 className="font-display text-xl text-navy-950">Why you would like to contribute</h2>
        {label('about', 'Tell us a little about yourself and the topics you know', true)}{err('about', 'Please complete this field to continue.')}
        <textarea id={ids.id('about')} aria-required="true" {...fe('about')} rows={5} value={form.about} onChange={e => set('about', e.target.value)} className={INPUT}
          placeholder="e.g. I am a second-year accounting student in Addis Ababa. I have studied Ethiopian tax law and would like to help explain payroll rules for small businesses." />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 md:p-8">
        {err('adult', 'Please confirm that you are 18 or over.')}
        <label htmlFor={ids.id('adult')} className="flex items-start gap-3 text-sm text-navy-950 mb-6 cursor-pointer">
          <input id={ids.id('adult')} type="checkbox" aria-required="true" {...fe('adult')} className="mt-0.5 accent-navy-950" checked={adult}
            onChange={e => { setAdult(e.target.checked); if (e.target.checked) setErrors(prev => ({ ...prev, adult: false })) }} />
          <span>I confirm that I am 18 or over. <span aria-hidden="true">*</span></span>
        </label>
        {status === 'error' && <p role="alert" className="text-red-700 text-sm mb-4">Something went wrong. Please try again.</p>}
        {/* Honeypot — hidden from real users, bots fill it */}
        <input type="text" value={form._h} onChange={e => setForm(prev => ({ ...prev, _h: e.target.value }))} style={{ display: 'none' }} tabIndex={-1} autoComplete="off" aria-hidden="true" />
        <PersonCheck ref={personCheck} onToken={setToken} isEthioTax={false} />
        <button type="submit" disabled={status === 'loading'}
          className="w-full bg-navy-950 hover:bg-navy-900 text-white font-semibold h-12 px-6 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">
          {status === 'loading' ? 'Sending…' : 'Send my application'}
        </button>
        <PrivacyNote className="text-xs text-slate-500 text-center mt-4" />
      </div>
    </form>
  )
}
