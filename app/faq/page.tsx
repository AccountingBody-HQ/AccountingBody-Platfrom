'use client'

import React, { useEffect, useState } from 'react'

export default function FAQPage() {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [isEthioTax, setIsEthioTax] = useState(false)
  const [openIndex, setOpenIndex] = useState<number | null>(null)

  useEffect(() => {
    setIsEthioTax(window.location.hostname.includes('ethiotax.com'))
  }, [])

  const toggle = (i: number) => setOpenIndex(openIndex === i ? null : i)

  return (
    <div className="min-h-screen bg-white">

      {/* HERO */}
      <section style={{ backgroundColor: '#1A4731' }} className="py-20">
        <div className="max-w-5xl mx-auto px-6">
          <div className="mb-4">
            <a href="/" className="text-sm" style={{ color: '#e8b030' }}>Home</a>
            <span className="text-green-200 mx-2">/</span>
            <span className="text-green-200 text-sm">FAQ</span>
          </div>
          <h1 className="font-display text-4xl md:text-5xl text-white mb-6">
            Frequently asked questions
          </h1>
          <p className="text-green-100 text-xl max-w-3xl mb-10">
            How EthioTax works, in plain answers. If your question is not answered here, contact us. We aim to reply within one working day.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <a href="/get-help" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm transition-opacity hover:opacity-90" style={{ backgroundColor: '#C9982A', color: '#0f2d1e' }}>
              Enquire about a service
            </a>
            <a href="/wa" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm border-2 border-white text-white transition-colors hover:bg-white/10">
              Ask us on WhatsApp
            </a>
          </div>
        </div>
      </section>

      {/* FAQ SECTIONS */}
      <section className="py-20 bg-white">
        <div className="max-w-4xl mx-auto px-6">
          <p className="text-sm font-semibold tracking-widest uppercase mb-6 mt-12" style={{ color: '#1A4731' }}>About EthioTax</p>
          <div className="space-y-3 mb-4">
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(0)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>What is EthioTax?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 0 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 0 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 0 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 0 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">EthioTax is a platform for the Ethiopian community: knowledge on Ethiopian accounting, tax and finance, free study material, jobs, and help finding a professional. For accounting, tax, audit and advisory work we introduce you to an independent professional. Payroll, Employer of Record and company formation in Ethiopia are our own services.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(1)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>Who is EthioTax for?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 1 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 1 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 1 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 1 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">EthioTax is for people and businesses in Ethiopia, and for Ethiopians abroad whose tax, business or family finances touch Ethiopia.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(2)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>What languages do you work in?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 2 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 2 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 2 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 2 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">You can write to us in English, Amharic or Afaan Oromoo. A professional we introduce tells you which languages they work in.</p>
                </div>
              )}
            </div>
          </div>
          <p className="text-sm font-semibold tracking-widest uppercase mb-6 mt-12" style={{ color: '#1A4731' }}>What You Can Ask For</p>
          <div className="space-y-3 mb-4">
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(3)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>What can I ask EthioTax for?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 3 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 3 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 3 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 3 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">An introduction to an independent professional for accounting and bookkeeping, tax, audit and assurance, business consulting or financial planning. And three services that we deliver ourselves in Ethiopia, through our own entity there: payroll, Employer of Record and company formation.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(4)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>Can you help with tax in more than one country?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 4 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 4 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 4 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 4 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">We do not give tax advice. We can introduce you to an independent tax adviser who works on cross-border matters, for example for an Ethiopian living in the UK with income or assets in Ethiopia. We cannot promise that one is available.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(5)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>Can you help with tax filings in Ethiopia?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 5 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 5 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 5 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 5 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">We can introduce you to an independent tax professional in Ethiopia. EthioTax does not prepare or file tax returns. The declarations that belong to a payroll we run for you are part of our payroll service.</p>
                </div>
              )}
            </div>
          </div>
          <p className="text-sm font-semibold tracking-widest uppercase mb-6 mt-12" style={{ color: '#1A4731' }}>Fees and Commission</p>
          <div className="space-y-3 mb-4">
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(6)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>How much does EthioTax charge?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 6 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 6 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 6 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 6 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">The introduction is free. The professional agrees their fee with you directly, in their own engagement letter. For payroll, Employer of Record and company formation, our fee is set out in an agreement you sign before any work starts.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(7)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>Does EthioTax earn anything from an introduction?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 7 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 7 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 7 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 7 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">A professional you engage may pay us a commission for the introduction. They must tell you about it in writing before you engage them. You pay us nothing for the introduction.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(8)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>How quickly will I hear from you?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 8 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 8 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 8 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 8 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">We aim to reply within one working day. How soon a professional can start is for them to agree with you.</p>
                </div>
              )}
            </div>
          </div>
          <p className="text-sm font-semibold tracking-widest uppercase mb-6 mt-12" style={{ color: '#1A4731' }}>Working With Us</p>
          <div className="space-y-3 mb-4">
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(9)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>How do I get started?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 9 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 9 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 9 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 9 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">Use the form on the service page, or WhatsApp, and tell us what you need. We aim to reply within one working day.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(10)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>What happens after I submit an enquiry?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 10 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 10 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 10 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 10 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">For professional work, we look in our network for an independent professional who has told us they do this work. With your agreement we pass them your name, contact details and request, and we tell you who they are. They contact you and agree the work with you. For our own services, we reply and send you our agreement.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(11)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>Is my information kept confidential?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 11 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 11 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 11 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 11 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">We pass your details to a professional only with your agreement. How we use personal information is set out in our Privacy Policy.</p>
                </div>
              )}
            </div>
            <div className="border rounded-2xl overflow-hidden" style={{ borderColor: '#e8f0eb' }}>
              <button
                onClick={() => toggle(12)}
                className="w-full text-left px-7 py-5 flex items-center justify-between gap-4 font-semibold text-gray-900 hover:bg-gray-50 transition-colors"
              >
                <span>What if I am unhappy with the work?</span>
                <span className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: openIndex === 12 ? '#1A4731' : '#f0f7f4' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ transform: openIndex === 12 ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                    <path d="M2 4l4 4 4-4" stroke={openIndex === 12 ? 'white' : '#1A4731'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </span>
              </button>
              {openIndex === 12 && (
                <div className="px-7 pb-5">
                  <p className="text-gray-500 text-sm leading-relaxed">For work by a professional we introduced: they alone are responsible for their work and advice. Raise it with them, and tell us as well. For payroll, Employer of Record or company formation: tell us, and we will deal with it under our agreement with you.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* DISCLAIMER */}
      <section className="py-12 bg-white border-t" style={{ borderColor: '#e8f0eb' }}>
        <div className="max-w-4xl mx-auto px-6">
          <p className="text-slate-500 text-xs leading-relaxed max-w-3xl">
            EthioTax introduces you to independent professionals. We do not provide accountancy, audit, tax or other professional advice or services, and we do not supervise or check the work of the professionals we introduce. Your agreement is with the professional, who alone is responsible for the work and the fee. Professionals confirm their qualifications and registrations to us when they join and each year. A professional you engage may pay us a commission for the introduction; they must tell you about it in writing before you engage them. Payroll, Employer of Record and company formation in Ethiopia are separate services that we deliver ourselves, through our own entity there, under a signed agreement.
          </p>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 border-t bg-white" style={{ borderColor: '#e8f0eb' }}>
        <div className="max-w-4xl mx-auto px-6 text-center">
          <h2 className="font-display text-3xl md:text-4xl text-gray-900 mb-4">Still have a question?</h2>
          <p className="text-gray-500 text-lg mb-10 max-w-2xl mx-auto">Contact us. We aim to reply within one working day, in English, Amharic or Afaan Oromoo.</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a href="/get-help" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm text-white transition-opacity hover:opacity-90" style={{ backgroundColor: '#1A4731' }}>
              Enquire about a service
            </a>
            <a href="/wa" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm border-2 transition-colors hover:bg-[#1A4731]/5" style={{ borderColor: '#1A4731', color: '#1A4731' }}>
              Ask us on WhatsApp
            </a>
          </div>
        </div>
      </section>

    </div>
  )
}
