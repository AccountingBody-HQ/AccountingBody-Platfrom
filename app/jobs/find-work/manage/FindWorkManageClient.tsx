'use client'
import { choicesOf } from '@/lib/choices'
import { useState, useEffect, useRef } from 'react'
import { useFocusOnShow, useFormIds } from '@/lib/form-a11y'
import PersonCheck, { type PersonCheckHandle } from '@/components/PersonCheck'
import { LINK_RETRY_HEADING, MANAGE_LINK_RETRY_TEXT, manageLinkStatus } from '@/lib/message-rules'

const employmentStatusOptions = ['Employed','Self-employed','Between roles','Student']
const roleTypeOptions = ['Permanent','Contract / Freelance','Remote only','Open to relocation']
const jurisdictionOptionsET = ['United Kingdom','Ethiopia','United States','Canada','UAE','European Union','Australia','Other']
const jurisdictionOptionsAB = ['United Kingdom','United States','Canada','Australia','European Union','UAE','Singapore','Other']
const languageOptionsET = ['English','Amharic','Afaan Oromoo','Tigrinya','Arabic','French','Spanish','Other']
const languageOptionsAB = ['English','Arabic','French','Spanish','Portuguese','Mandarin','Hindi','Other']

export default function FindWorkManageClient({ isEthioTax: isEthioTaxProp }: { isEthioTax: boolean }) {
  const isEthioTax = isEthioTaxProp
  const brand = isEthioTax ? '#1A4731' : '#0C1A3D'
  const platformName = isEthioTax ? 'EthioTax' : 'Accounting Body'

  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<'idle'|'loading'|'success'|'error'|'invalid'|'linkRetry'>('idle')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [form, setForm] = useState({
    phone: '', location_city: '', location_country: '', linkedin_url: '',
    employment_status: '', salary_expectation: '', biography: '',
  })
  const [roleTypes, setRoleTypes] = useState<string[]>([])
  const [jurisdictions, setJurisdictions] = useState<string[]>([])
  const [languages, setLanguages] = useState<string[]>([])
  const [serverSentence, setServerSentence] = useState('')
  const heading = useFocusOnShow<HTMLHeadingElement>(status === 'success' || (!loading && (status === 'invalid' || status === 'linkRetry')))
  const personCheck = useRef<PersonCheckHandle>(null)
  const ids = useFormIds()

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('token')
    if (!t) { setStatus('invalid'); setLoading(false); return }
    setToken(t)
    // The answer's status decides between "invalid link" and "try again"; a
    // body that is not JSON (for example a gateway error page) counts as empty.
    fetch('/api/recruitment/get-profile?token=' + encodeURIComponent(t) + '&type=candidate')
      .then(async r => ({ httpStatus: r.status, body: await r.json().catch(() => null) }))
      .then(({ httpStatus, body }) => {
        const data = body?.data
        const linkStatus = manageLinkStatus(httpStatus, Boolean(data))
        if (linkStatus !== 'ok') { setStatus(linkStatus === 'retry' ? 'linkRetry' : 'invalid'); setLoading(false); return }
        setReferenceNumber(data.reference_number ?? '')
        setForm({
          phone:              data.phone ?? '',
          location_city:      data.location_city ?? '',
          location_country:   data.location_country ?? '',
          linkedin_url:       data.linkedin_url ?? '',
          employment_status:  data.employment_status ?? '',
          salary_expectation: data.salary_expectation ?? '',
          biography:          data.biography ?? '',
        })
        setRoleTypes(choicesOf(data.role_types))
        setJurisdictions(choicesOf(data.jurisdictions))
        setLanguages(choicesOf(data.languages))
        setLoading(false)
      })
      .catch(() => { setStatus('linkRetry'); setLoading(false) })
  }, [])

  const toggle = (val: string, list: string[], setter: (v: string[]) => void) => {
    setter(list.includes(val) ? list.filter(x => x !== val) : [...list, val])
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    setServerSentence('')
    setStatus('loading')
    try {
      const res = await fetch('/api/recruitment/update-candidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, role_types: roleTypes, jurisdictions, languages, token, 'cf-turnstile-response': await personCheck.current?.token() ?? '' }),
      })
      // The status decides; the server's own sentence says why a change was not saved.
      if (!res.ok) {
        const answer = await res.json().catch(() => null)
        if (answer && typeof answer.error === 'string') setServerSentence(answer.error)
        throw new Error('not saved')
      }
      setStatus('success')
    } catch {
      setStatus('error')
      personCheck.current?.reset()
    }
  }

  if (loading) return (
    <div role="status" className="min-h-screen flex items-center justify-center" style={{ background: '#f8fafc' }}>
      <h1 style={{ color: brand, fontFamily: 'Georgia, serif', fontSize: 16 }}>Loading your profile...</h1>
    </div>
  )

  if (status === 'invalid') return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#f8fafc' }}>
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm max-w-md">
        <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6" style={{ background: '#fee2e2' }}>
          <svg className="w-8 h-8" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
        </div>
        <h1 ref={heading} tabIndex={-1} className="font-display text-2xl mb-3" style={{ color: '#dc2626' }}>Invalid Link</h1>
        <p className="text-slate-500">This link is invalid. Please contact us if you need help updating your profile.</p>
      </div>
    </div>
  )

  if (status === 'linkRetry') return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#f8fafc' }}>
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm max-w-md">
        <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6" style={{ background: '#fee2e2' }}>
          <svg className="w-8 h-8" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
        </div>
        <h1 ref={heading} tabIndex={-1} className="font-display text-2xl mb-3" style={{ color: '#dc2626' }}>{LINK_RETRY_HEADING}</h1>
        <p className="text-slate-500">{MANAGE_LINK_RETRY_TEXT}</p>
      </div>
    </div>
  )

  if (status === 'success') return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#f8fafc' }}>
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm max-w-md">
        <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6" style={{ background: '#f0fdf4' }}>
          <svg className="w-8 h-8" fill="none" stroke="#16a34a" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
        </div>
        <h1 ref={heading} tabIndex={-1} className="font-display text-2xl mb-3" style={{ color: brand }}>Profile Updated</h1>
        <p className="text-slate-500 text-center">Your profile has been updated successfully. We will be in touch when a suitable role becomes available.</p>
      </div>
    </div>
  )

  const btnStyle = (active: boolean) => ({
    padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer',
    border: active ? 'none' : '1px solid #e2e8f0',
    background: active ? brand : '#f8fafc',
    color: active ? '#fff' : '#475569',
  })

  return (
    <>
      <div style={{ background: brand, padding: '32px 24px 48px' }}>
        <div className="max-w-3xl mx-auto">
          <p style={{ color: 'var(--brand-gold-text, #C9982A)', fontSize: 11, fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 8 }}>
            {platformName} — Candidate Profile
          </p>
          <h1 style={{ color: '#fff', fontFamily: 'Georgia, serif', fontSize: 28, fontWeight: 700, margin: 0 }}>
            Update your profile
          </h1>
          {referenceNumber && (
            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, marginTop: 8 }}>Reference: <span translate="no">{referenceNumber}</span></p>
          )}
        </div>
      </div>

      <div style={{ background: '#f8fafc', padding: '40px 24px' }}>
        <div className="max-w-3xl mx-auto">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 mb-4">
            <p className="text-sm font-semibold mb-1" style={{ color: brand }}>What you can update</p>
            <p className="text-sm text-slate-500">You can update your contact details, location, employment status, salary expectation, role preferences, and biography. Your name, email, qualification, and professional role cannot be changed — contact us if these need to be amended.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-6">
              <h2 className="font-display text-xl" style={{ color: brand }}>Contact Details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label htmlFor={ids.id('phone')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Phone</label>
                  <input id={ids.id('phone')} autoComplete="tel" type="tel" value={form.phone} onChange={e => setForm({...form, phone: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" placeholder="Your phone number" style={{ borderColor: '#e2e8f0' }} />
                </div>
                <div>
                  <label htmlFor={ids.id('linkedin_url')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>LinkedIn URL</label>
                  <input id={ids.id('linkedin_url')} autoComplete="url" type="text" inputMode="url" value={form.linkedin_url} onChange={e => setForm({...form, linkedin_url: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" placeholder="https://linkedin.com/in/..." style={{ borderColor: '#e2e8f0' }} />
                </div>
                <div>
                  <label htmlFor={ids.id('location_city')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>City</label>
                  <input id={ids.id('location_city')} autoComplete="address-level2" type="text" value={form.location_city} onChange={e => setForm({...form, location_city: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" placeholder="Current city" style={{ borderColor: '#e2e8f0' }} />
                </div>
                <div>
                  <label htmlFor={ids.id('location_country')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Country</label>
                  <input id={ids.id('location_country')} autoComplete="country-name" type="text" value={form.location_country} onChange={e => setForm({...form, location_country: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" placeholder="Current country" style={{ borderColor: '#e2e8f0' }} />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-6">
              <h2 className="font-display text-xl" style={{ color: brand }}>Employment &amp; Availability</h2>
              <div>
                <p id={ids.id('employment_status')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Employment Status</p>
                <div role="radiogroup" aria-labelledby={ids.id('employment_status')} className="flex flex-wrap gap-2">
                  {employmentStatusOptions.map(o => (
                    <button key={o} type="button" role="radio" aria-checked={form.employment_status === o} onClick={() => setForm({...form, employment_status: o})}
                      style={btnStyle(form.employment_status === o)}>{o}</button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor={ids.id('salary_expectation')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Salary / Rate Expectation</label>
                <input id={ids.id('salary_expectation')} type="text" value={form.salary_expectation} onChange={e => setForm({...form, salary_expectation: e.target.value})}
                  className="w-full border rounded-lg px-4 py-3 text-sm" placeholder="e.g. £45,000 or £300/day" style={{ borderColor: '#e2e8f0' }} />
              </div>
              <div>
                <p id={ids.id('role_types')} className="block text-sm font-semibold mb-3" style={{ color: brand }}>Role Types Sought</p>
                <div role="group" aria-labelledby={ids.id('role_types')} className="flex flex-wrap gap-2">
                  {roleTypeOptions.map(o => (
                    <button key={o} type="button" aria-pressed={roleTypes.includes(o)} onClick={() => toggle(o, roleTypes, setRoleTypes)}
                      style={btnStyle(roleTypes.includes(o))}>{o}</button>
                  ))}
                </div>
              </div>
              <div>
                <p id={ids.id('jurisdictions')} className="block text-sm font-semibold mb-3" style={{ color: brand }}>Jurisdictions</p>
                <div role="group" aria-labelledby={ids.id('jurisdictions')} className="flex flex-wrap gap-2">
                  {(isEthioTax ? jurisdictionOptionsET : jurisdictionOptionsAB).map(o => (
                    <button key={o} type="button" aria-pressed={jurisdictions.includes(o)} onClick={() => toggle(o, jurisdictions, setJurisdictions)}
                      style={btnStyle(jurisdictions.includes(o))}>{o}</button>
                  ))}
                </div>
              </div>
              <div>
                <p id={ids.id('languages')} className="block text-sm font-semibold mb-3" style={{ color: brand }}>Languages</p>
                <div role="group" aria-labelledby={ids.id('languages')} className="flex flex-wrap gap-2">
                  {(isEthioTax ? languageOptionsET : languageOptionsAB).map(o => (
                    <button key={o} type="button" aria-pressed={languages.includes(o)} onClick={() => toggle(o, languages, setLanguages)}
                      style={btnStyle(languages.includes(o))}>{o}</button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8">
              <h2 id={ids.id('biography')} className="font-display text-xl mb-6" style={{ color: brand }}>Professional Biography</h2>
              <textarea translate="no" aria-labelledby={ids.id('biography')} value={form.biography} onChange={e => setForm({...form, biography: e.target.value})}
                rows={8} className="w-full border rounded-lg px-4 py-3 text-sm resize-none"
                placeholder="Update your professional biography..." style={{ borderColor: '#e2e8f0' }} />
            </div>

            <div className="flex justify-center">
              <PersonCheck ref={personCheck} isEthioTax={isEthioTax} />
            </div>

            {status === 'error' && <p role="alert" className="text-center text-sm font-semibold" style={{ color: '#dc2626' }}>{serverSentence || 'Something went wrong. Please try again.'}</p>}

            <button type="submit" disabled={status === 'loading'}
              className="w-full py-4 rounded-xl text-white font-bold text-base disabled:opacity-50"
              style={{ background: brand }}>
              {status === 'loading' ? 'Saving...' : 'Save changes'}
            </button>
          </form>
        </div>
      </div>
    </>
  )
}
