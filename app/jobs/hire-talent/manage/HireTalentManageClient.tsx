'use client'
import { useState, useEffect, useRef } from 'react'
import { useFocusOnShow, useFormIds } from '@/lib/form-a11y'
import PersonCheck, { type PersonCheckHandle } from '@/components/PersonCheck'
import { LINK_RETRY_HEADING, MANAGE_LINK_RETRY_TEXT, manageLinkStatus } from '@/lib/message-rules'

const jurisdictionOptionsAB = ['United Kingdom','United States','Canada','Australia','European Union','UAE','Singapore','Other']
const jurisdictionOptionsET = ['United Kingdom','Ethiopia','United States','Canada','UAE','European Union','Australia','Other']

export default function HireTalentManageClient({ isEthioTax: isEthioTaxProp }: { isEthioTax: boolean }) {
  const isEthioTax = isEthioTaxProp
  const brand = isEthioTax ? '#1A4731' : '#0C1A3D'
  const platformName = isEthioTax ? 'EthioTax' : 'Accounting Body'

  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<'idle'|'loading'|'success'|'error'|'invalid'|'linkRetry'>('idle')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [lockedFields, setLockedFields] = useState({ company_name: '', role_title: '', contract_type: '' })
  const [form, setForm] = useState({
    contact_phone: '', salary_budget: '', start_date: '',
    jurisdiction: '', role_description: '', must_haves: '', nice_to_haves: '',
  })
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
    fetch('/api/recruitment/get-profile?token=' + encodeURIComponent(t) + '&type=employer')
      .then(async r => ({ httpStatus: r.status, body: await r.json().catch(() => null) }))
      .then(({ httpStatus, body }) => {
        const data = body?.data
        const linkStatus = manageLinkStatus(httpStatus, Boolean(data))
        if (linkStatus !== 'ok') { setStatus(linkStatus === 'retry' ? 'linkRetry' : 'invalid'); setLoading(false); return }
        setReferenceNumber(data.reference_number ?? '')
        setLockedFields({
          company_name:  data.company_name ?? '',
          role_title:    data.role_title ?? '',
          contract_type: data.contract_type ?? '',
        })
        setForm({
          contact_phone:    data.contact_phone ?? '',
          salary_budget:    data.salary_budget ?? '',
          start_date:       data.start_date ?? '',
          jurisdiction:     data.jurisdiction ?? '',
          role_description: data.role_description ?? '',
          must_haves:       data.must_haves ?? '',
          nice_to_haves:    data.nice_to_haves ?? '',
        })
        setLoading(false)
      })
      .catch(() => { setStatus('linkRetry'); setLoading(false) })
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    setServerSentence('')
    setStatus('loading')
    try {
      const res = await fetch('/api/recruitment/update-employer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, token, 'cf-turnstile-response': await personCheck.current?.token() ?? '' }),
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
      <h1 style={{ color: brand, fontFamily: 'Georgia, serif', fontSize: 16 }}>Loading your brief...</h1>
    </div>
  )

  if (status === 'invalid') return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#f8fafc' }}>
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-sm max-w-md">
        <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-6" style={{ background: '#fee2e2' }}>
          <svg className="w-8 h-8" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
        </div>
        <h1 ref={heading} tabIndex={-1} className="font-display text-2xl mb-3" style={{ color: '#dc2626' }}>Invalid Link</h1>
        <p className="text-slate-500">This link is invalid or your brief is no longer open for updates. Please contact us if you need help.</p>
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
        <h1 ref={heading} tabIndex={-1} className="font-display text-2xl mb-3" style={{ color: brand }}>Brief Updated</h1>
        <p className="text-slate-500 text-center">Your hiring brief has been updated successfully. We will be in touch shortly.</p>
      </div>
    </div>
  )

  return (
    <>
      <div style={{ background: brand, padding: '32px 24px 48px' }}>
        <div className="max-w-3xl mx-auto">
          <p style={{ color: 'var(--brand-gold-text, #C9982A)', fontSize: 11, fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 8 }}>
            {platformName} — Employer Brief
          </p>
          <h1 style={{ color: '#fff', fontFamily: 'Georgia, serif', fontSize: 28, fontWeight: 700, margin: 0 }}>
            Update your hiring brief
          </h1>
          {referenceNumber && (
            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 14, marginTop: 8 }}>Reference: <span translate="no">{referenceNumber}</span></p>
          )}
        </div>
      </div>

      <div style={{ background: '#f8fafc', padding: '40px 24px' }}>
        <div className="max-w-3xl mx-auto">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 mb-6">
            <p className="text-sm font-semibold mb-3" style={{ color: brand }}>Brief summary — locked fields</p>
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div><p className="text-slate-400 text-xs mb-1">Company</p><p className="font-semibold text-slate-700">{lockedFields.company_name}</p></div>
              <div><p className="text-slate-400 text-xs mb-1">Role</p><p className="font-semibold text-slate-700">{lockedFields.role_title}</p></div>
              <div><p className="text-slate-400 text-xs mb-1">Type</p><p className="font-semibold text-slate-700">{lockedFields.contract_type}</p></div>
            </div>
            <p className="text-xs text-slate-400 mt-3">Company name, role title, and contract type cannot be changed. Contact us if these need to be amended.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-6">
              <h2 className="font-display text-xl" style={{ color: brand }}>Contact &amp; Timeline</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label htmlFor={ids.id('contact_phone')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Contact Phone</label>
                  <input id={ids.id('contact_phone')} autoComplete="tel" type="tel" value={form.contact_phone} onChange={e => setForm({...form, contact_phone: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" style={{ borderColor: '#e2e8f0' }} placeholder="Phone number" />
                </div>
                <div>
                  <label htmlFor={ids.id('salary_budget')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Salary / Day Rate Budget</label>
                  <input id={ids.id('salary_budget')} type="text" value={form.salary_budget} onChange={e => setForm({...form, salary_budget: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" style={{ borderColor: '#e2e8f0' }} placeholder="e.g. £50,000 or £350/day" />
                </div>
                <div>
                  <label htmlFor={ids.id('start_date')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Target Start Date</label>
                  <input id={ids.id('start_date')} type="text" value={form.start_date} onChange={e => setForm({...form, start_date: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" style={{ borderColor: '#e2e8f0' }} placeholder="e.g. ASAP or January 2027" />
                </div>
                <div>
                  <label htmlFor={ids.id('jurisdiction')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Jurisdiction</label>
                  <select id={ids.id('jurisdiction')} value={form.jurisdiction} onChange={e => setForm({...form, jurisdiction: e.target.value})}
                    className="w-full border rounded-lg px-4 py-3 text-sm" style={{ borderColor: '#e2e8f0' }}>
                    <option value="">Select jurisdiction</option>
                    {(isEthioTax ? jurisdictionOptionsET : jurisdictionOptionsAB).map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 space-y-6">
              <h2 className="font-display text-xl" style={{ color: brand }}>Role Details</h2>
              <div>
                <label htmlFor={ids.id('role_description')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Role Description</label>
                <textarea translate="no" id={ids.id('role_description')} value={form.role_description} onChange={e => setForm({...form, role_description: e.target.value})}
                  rows={6} className="w-full border rounded-lg px-4 py-3 text-sm resize-none" style={{ borderColor: '#e2e8f0' }}
                  placeholder="Describe the role, responsibilities, and what success looks like." />
              </div>
              <div>
                <label htmlFor={ids.id('must_haves')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Must-Haves</label>
                <textarea translate="no" id={ids.id('must_haves')} value={form.must_haves} onChange={e => setForm({...form, must_haves: e.target.value})}
                  rows={3} className="w-full border rounded-lg px-4 py-3 text-sm resize-none" style={{ borderColor: '#e2e8f0' }}
                  placeholder="Non-negotiable requirements." />
              </div>
              <div>
                <label htmlFor={ids.id('nice_to_haves')} className="block text-sm font-semibold mb-2" style={{ color: brand }}>Nice-to-Haves</label>
                <textarea translate="no" id={ids.id('nice_to_haves')} value={form.nice_to_haves} onChange={e => setForm({...form, nice_to_haves: e.target.value})}
                  rows={3} className="w-full border rounded-lg px-4 py-3 text-sm resize-none" style={{ borderColor: '#e2e8f0' }}
                  placeholder="Desirable but not essential." />
              </div>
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
