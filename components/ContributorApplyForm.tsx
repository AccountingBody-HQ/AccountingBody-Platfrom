'use client'
// The contributor application (A1-2; owner approval D953): ONE form for a student, a professional or a
// freelancer who wants to research and write with us. It replaces the student-only form of CN-1 and sends
// to the SAME route and admin list as the member form (/api/firms-application), with the kind and the
// details in their own fields. The same protections: the person check (Turnstile) and the hidden honeypot
// field. The application is complete once the link in the first e-mail is opened and the button on its page
// is pressed (lib/network-confirm.ts).
import { isEmailShape } from '@/lib/email-shape'
import { useEffect, useRef, useState } from 'react'
import Link from '@/components/QuietLink'
import PersonCheck, { type PersonCheckHandle } from '@/components/PersonCheck'
import { invalidProps, useFocusFirstInvalid, useFocusOnShow, useFormIds } from '@/lib/form-a11y'
import FormErrorSummary from '@/components/FormErrorSummary'
import { STUDENT_TOPICS, YEARS_OF_STUDY, studentInviteCountry } from '@/lib/student-contributor'
import {
  CONTRIBUTOR_KINDS, CONTRIBUTOR_PURPOSE, CONTRIBUTOR_QUALIFICATIONS, TIME_TO_GIVE, YEARS_OF_EXPERIENCE,
  contributorApplicationText, contributorKindFrom, type ContributorKind,
} from '@/lib/contributor-form'
import { CONFIRM_WORDS, confirmLinkState, type ConfirmLinkState } from '@/lib/network-confirm'
import { FORM_VERSION } from '@/lib/network-form'

type Field = 'kind' | 'contact_name' | 'email' | 'phone' | 'country' | 'city' | 'university' | 'course' | 'about' | 'adult'
const EMPTY = {
  contact_name: '', email: '', phone: '', whatsapp: '', country: '', city: '', linkedin_url: '',
  university: '', course: '', year: '', work: '', years: '', languages: '', time: '', about: '', _h: '',
}
const INPUT = 'w-full border border-slate-200 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-navy-950 focus:border-transparent bg-white'
const ERROR_TEXT = 'text-xs font-semibold mb-1 text-gold-600'
const BOX = 'bg-white rounded-xl border border-slate-200 shadow-sm p-6 md:p-8'
const TICK_ON = 'border-navy-950 bg-navy-50 text-navy-950'
const TICK_OFF = 'border-slate-200 text-slate-700'

export default function ContributorApplyForm() {
  const [kind, setKind] = useState<ContributorKind | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [topics, setTopics] = useState<string[]>([])
  const [qualifications, setQualifications] = useState<string[]>([])
  const [adult, setAdult] = useState(false)
  const [invited, setInvited] = useState<string | null>(null)
  const [errors, setErrors] = useState<Partial<Record<Field, boolean>>>({})
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [errorText, setErrorText] = useState('')
  const [linkState, setLinkState] = useState<ConfirmLinkState>('idle')
  const personCheck = useRef<PersonCheckHandle>(null)
  const ids = useFormIds()
  const [formRef, focusFirstInvalid] = useFocusFirstInvalid<HTMLFormElement>()
  const messageHeading = useFocusOnShow<HTMLHeadingElement>(status === 'success' || linkState !== 'idle')

  // After mount: the answer of the e-mail link, the kind a link names, and the country a country page passes.
  useEffect(() => {
    setLinkState(confirmLinkState(window.location.search).state)
    setKind(prev => prev ?? contributorKindFrom(window.location.search))
    const found = studentInviteCountry(window.location.search)
    setInvited(found)
    if (found) setForm(prev => (prev.country ? prev : { ...prev, country: found }))
  }, [])

  const set = (field: keyof typeof EMPTY, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }))
    if (value.trim()) setErrors(prev => ({ ...prev, [field]: false }))
  }
  const fe = (field: Field) => invalidProps(errors[field], ids.errId(field))
  const toggle = (listed: string[], item: string) => (listed.includes(item) ? listed.filter(x => x !== item) : [...listed, item])
  const student = kind === 'student'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const found: Partial<Record<Field, boolean>> = {}
    if (!kind) found.kind = true
    if (!form.contact_name.trim()) found.contact_name = true
    if (!isEmailShape(form.email)) found.email = true
    if (!form.phone.trim()) found.phone = true
    if (!form.country.trim()) found.country = true
    if (!form.city.trim()) found.city = true
    if (student && !form.university.trim()) found.university = true
    if (student && !form.course.trim()) found.course = true
    if (!form.about.trim()) found.about = true
    if (!adult) found.adult = true
    if (!kind || Object.keys(found).length > 0) {
      setErrors(found)
      setAttempt(n => n + 1)
      focusFirstInvalid()
      return
    }
    setErrors({})
    setStatus('loading')
    const studies = [form.course.trim(), form.university.trim()].filter(Boolean).join(', ')
    const payload = {
      form_version: FORM_VERSION,
      member_kind: kind,
      contact_name: form.contact_name, email: form.email, phone: form.phone, whatsapp: form.whatsapp,
      country: form.country, city: form.city, linkedin_url: form.linkedin_url,
      practice_name: '', website: '',
      practice_type: CONTRIBUTOR_KINDS.find(k => k.value === kind)?.type ?? '',
      years_of_experience: student ? '' : form.years,
      languages: form.languages,
      qualifications: student ? [] : qualifications,
      specialisms: topics,
      current_work: student ? studies : form.work,
      availability: form.time,
      about: contributorApplicationText({
        kind, university: form.university, course: form.course, year: form.year, work: form.work,
        qualifications: student ? [] : qualifications, topics, time: form.time, about: form.about, country: invited,
      }),
      adult: true,
      _h: form._h,
      'cf-turnstile-response': await personCheck.current?.token() ?? '',
    }
    try {
      const res = await fetch('/api/firms-application', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) {
        setErrorText(typeof json.error === 'string' ? json.error : '')
        throw new Error('application not sent')
      }
      setErrorText('')
      setStatus('success')
    } catch (err) {
      console.error(err)
      setStatus('error')
    } finally {
      personCheck.current?.reset()
    }
  }

  // The message after sending, and the four answers of the e-mail link, stand where the form stands.
  const message = status === 'success'
    ? { heading: CONFIRM_WORDS.sent.heading, text: CONFIRM_WORDS.sent.application }
    : linkState === 'confirmed' ? { heading: CONFIRM_WORDS.confirmed.heading, text: CONFIRM_WORDS.confirmed.contributor }
    : linkState === 'already' ? CONFIRM_WORDS.already
    : linkState === 'invalid' ? CONFIRM_WORDS.invalid
    : linkState === 'linkRetry' ? { heading: 'Please Try Again', text: 'Something went wrong on our side. Please press the button in our email again in a few minutes.' }
    : null
  if (message) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 md:p-12 text-center shadow-sm">
        <h2 ref={messageHeading} tabIndex={-1} className="font-display text-2xl text-navy-950 mb-3">{message.heading}</h2>
        <p className="text-slate-600 leading-relaxed max-w-md mx-auto">{message.text}</p>
        {linkState === 'invalid' ? (
          <a href="/contributors/apply" className="inline-block mt-6 text-sm font-semibold text-navy-800 hover:text-navy-950">Apply to the Contributor Network</a>
        ) : (
          <Link href="/contributors" className="inline-block mt-6 text-sm font-semibold text-navy-800 hover:text-navy-950">Back to the Contributor Network</Link>
        )}
      </div>
    )
  }

  const label = (field: Field | 'whatsapp' | 'linkedin_url', text: string, required = true) => (
    <label htmlFor={ids.id(field)} className={`block text-sm font-semibold mb-2 ${errors[field as Field] ? 'text-gold-600' : 'text-navy-950'}`}>
      {text}{required && <span aria-hidden="true"> *</span>}
    </label>
  )
  const plainLabel = (id: string, text: string) => (
    <label htmlFor={ids.id(id)} className="block text-sm font-semibold mb-2 text-navy-950">{text}</label>
  )
  const err = (field: Field, text: string) => errors[field] ? <p id={ids.errId(field)} className={ERROR_TEXT}>{text}</p> : null
  const ticks = (listed: string[], options: readonly string[], onToggle: (item: string) => void) => (
    <div className="flex flex-wrap gap-2">
      {options.map(o => (
        <label key={o} className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${listed.includes(o) ? TICK_ON : TICK_OFF}`}>
          <input type="checkbox" className="accent-navy-950" checked={listed.includes(o)} onChange={() => onToggle(o)} />{o}
        </label>
      ))}
    </div>
  )

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">
      {invited && (
        <p className="bg-white rounded-xl border border-gold-400 shadow-sm px-6 py-4 text-sm text-navy-950" role="status">
          You are applying to the Contributor Network in <strong className="font-semibold">{invited}</strong>.
        </p>
      )}
      <FormErrorSummary show={Object.values(errors).some(Boolean)} attempt={attempt} />

      <div className={BOX}>
        <fieldset {...fe('kind')}>
          <legend className={`font-display text-xl mb-2 ${errors.kind ? 'text-gold-600' : 'text-navy-950'}`}>
            I am applying as <span aria-hidden="true">*</span>
          </legend>
          {err('kind', 'Please choose one.')}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
            {CONTRIBUTOR_KINDS.map(k => (
              <label key={k.value} className={`flex items-center gap-3 px-4 py-3 rounded-lg border text-sm font-semibold cursor-pointer ${kind === k.value ? TICK_ON : TICK_OFF}`}>
                <input type="radio" name="kind" className="accent-navy-950" checked={kind === k.value}
                  onChange={() => { setKind(k.value); setErrors(prev => ({ ...prev, kind: false })) }} />{k.label}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-slate-600 mt-4">
          Applying for introductions to customers, or for a firm?{' '}
          <a href="/firms-freelancers/join" className="font-semibold text-navy-800 hover:text-navy-950 underline">Use the network application</a>.
        </p>
      </div>

      <div className={`${BOX} space-y-6`}>
        <h2 className="font-display text-xl text-navy-950">About you</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>{label('contact_name', 'Full name')}{err('contact_name', 'Please enter your name.')}
            <input id={ids.id('contact_name')} aria-required="true" autoComplete="name" {...fe('contact_name')} type="text"
              value={form.contact_name} onChange={e => set('contact_name', e.target.value)} className={INPUT} /></div>
          <div>{label('email', 'Email address')}{err('email', 'Please enter a valid email address.')}
            <input id={ids.id('email')} aria-required="true" autoComplete="email" {...fe('email')} type="email"
              value={form.email} onChange={e => set('email', e.target.value)} className={INPUT} placeholder="you@example.com" /></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>{label('phone', 'Mobile number')}{err('phone', 'Please enter your mobile number.')}
            <input id={ids.id('phone')} aria-required="true" autoComplete="tel" {...fe('phone')} type="tel"
              value={form.phone} onChange={e => set('phone', e.target.value)} className={INPUT} />
            <p className="text-xs text-slate-500 mt-1">Include your country code, for example +251 91 234 5678.</p></div>
          <div>{label('whatsapp', 'WhatsApp number', false)}
            <input id={ids.id('whatsapp')} type="tel" value={form.whatsapp} onChange={e => set('whatsapp', e.target.value)} className={INPUT} />
            <p className="text-xs text-slate-500 mt-1">Only if different from your mobile number.</p></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>{label('country', 'Country')}{err('country', 'Please enter your country.')}
            <input id={ids.id('country')} aria-required="true" autoComplete="country-name" {...fe('country')} type="text"
              value={form.country} onChange={e => set('country', e.target.value)} className={INPUT} placeholder="e.g. Ethiopia, Kenya, United Kingdom" /></div>
          <div>{label('city', 'City')}{err('city', 'Please enter your city.')}
            <input id={ids.id('city')} aria-required="true" autoComplete="address-level2" {...fe('city')} type="text"
              value={form.city} onChange={e => set('city', e.target.value)} className={INPUT} /></div>
        </div>
        <div>{label('linkedin_url', 'LinkedIn profile', false)}
          <input id={ids.id('linkedin_url')} type="text" inputMode="url" value={form.linkedin_url}
            onChange={e => set('linkedin_url', e.target.value)} className={INPUT} placeholder="linkedin.com/in/your-name" /></div>
      </div>

      {kind && (
        <div className={`${BOX} space-y-6`}>
          <h2 className="font-display text-xl text-navy-950">{student ? 'Your studies' : 'Your work'}</h2>
          {student ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>{label('university', 'University or college')}{err('university', 'Please enter your university or college.')}
                <input id={ids.id('university')} aria-required="true" autoComplete="organization" {...fe('university')} type="text"
                  value={form.university} onChange={e => set('university', e.target.value)} className={INPUT} /></div>
              <div>{label('course', 'Course or qualification')}{err('course', 'Please enter what you are studying.')}
                <input id={ids.id('course')} aria-required="true" {...fe('course')} type="text" value={form.course}
                  onChange={e => set('course', e.target.value)} className={INPUT} placeholder="e.g. BSc Accounting, BA Business Studies" /></div>
            </div>
          ) : (
            <div>{plainLabel('work', 'Current employer or business')}
              <input id={ids.id('work')} type="text" autoComplete="organization" value={form.work}
                onChange={e => set('work', e.target.value)} className={INPUT} /></div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {student ? (
              <div>{plainLabel('year', 'Year of study')}
                <select id={ids.id('year')} value={form.year} onChange={e => set('year', e.target.value)} className={INPUT}>
                  <option value="">Select</option>
                  {YEARS_OF_STUDY.map(y => <option key={y} value={y}>{y}</option>)}
                </select></div>
            ) : (
              <div>{plainLabel('years', 'Years of experience')}
                <select id={ids.id('years')} value={form.years} onChange={e => set('years', e.target.value)} className={INPUT}>
                  <option value="">Select</option>
                  {YEARS_OF_EXPERIENCE.map(y => <option key={y} value={y}>{y}</option>)}
                </select></div>
            )}
            <div>{plainLabel('languages', 'Languages you write well in')}
              <input id={ids.id('languages')} type="text" value={form.languages} onChange={e => set('languages', e.target.value)}
                className={INPUT} placeholder="e.g. English, Amharic" /></div>
          </div>
          {!student && (
            <fieldset>
              <legend className="block text-sm font-semibold mb-3 text-navy-950">Qualifications you hold</legend>
              {ticks(qualifications, CONTRIBUTOR_QUALIFICATIONS, q => setQualifications(prev => toggle(prev, q)))}
            </fieldset>
          )}
        </div>
      )}

      <div className={`${BOX} space-y-6`}>
        <fieldset>
          <legend className="font-display text-xl text-navy-950 mb-4">Topics you would like to work on</legend>
          {ticks(topics, STUDENT_TOPICS, t => setTopics(prev => toggle(prev, t)))}
        </fieldset>
        <div>{plainLabel('time', 'Time you can give')}
          <select id={ids.id('time')} value={form.time} onChange={e => set('time', e.target.value)} className={INPUT}>
            <option value="">Select</option>
            {TIME_TO_GIVE.map(t => <option key={t} value={t}>{t}</option>)}
          </select></div>
      </div>

      <div className={`${BOX} space-y-4`}>
        <h2 className="font-display text-xl text-navy-950">Why you would like to contribute</h2>
        {label('about', 'Tell us a little about yourself and the topics you know', true)}{err('about', 'Please complete this field to continue.')}
        <textarea translate="no" id={ids.id('about')} aria-required="true" {...fe('about')} rows={5} value={form.about}
          onChange={e => set('about', e.target.value)} className={INPUT}
          placeholder="e.g. I have studied Ethiopian tax law and would like to help explain payroll rules for small businesses." />
      </div>

      <div className={BOX}>
        {err('adult', 'Please confirm that you are 18 or over.')}
        <label htmlFor={ids.id('adult')} className="flex items-start gap-3 text-sm text-navy-950 mb-6 cursor-pointer">
          <input id={ids.id('adult')} type="checkbox" aria-required="true" {...fe('adult')} className="mt-0.5 accent-navy-950" checked={adult}
            onChange={e => { setAdult(e.target.checked); if (e.target.checked) setErrors(prev => ({ ...prev, adult: false })) }} />
          <span>I confirm that I am 18 or over. <span aria-hidden="true">*</span></span>
        </label>
        {status === 'error' && (
          <p role="alert" className="text-red-700 text-sm mb-4">{errorText || 'Something went wrong. Please try again.'}</p>
        )}
        {/* Honeypot — hidden from real users, bots fill it */}
        <input type="text" value={form._h} onChange={e => setForm(prev => ({ ...prev, _h: e.target.value }))}
          style={{ display: 'none' }} tabIndex={-1} autoComplete="off" aria-hidden="true" />
        <PersonCheck ref={personCheck} isEthioTax={false} />
        <button type="submit" disabled={status === 'loading'}
          className="w-full bg-navy-950 hover:bg-navy-900 text-white font-semibold h-12 px-6 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-950 focus-visible:ring-offset-2">
          {status === 'loading' ? 'Sending…' : 'Send my application'}
        </button>
        <p className="text-xs text-slate-500 text-center mt-4">
          {CONTRIBUTOR_PURPOSE} See our{' '}
          <Link href="/privacy-policy" className="underline hover:text-navy-700 transition-colors">Privacy Policy</Link>.
        </p>
      </div>
    </form>
  )
}
