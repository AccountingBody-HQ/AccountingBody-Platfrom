'use client'

import React, { useEffect, useState } from 'react'

export default function HowItWorksPage() {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [isEthioTax, setIsEthioTax] = useState(false)

  useEffect(() => {
    setIsEthioTax(window.location.hostname.includes('ethiotax.com'))
  }, [])

  return (
    <div className="min-h-screen bg-white">

      {/* HERO */}
      <section style={{ backgroundColor: '#1A4731' }} className="py-20">
        <div className="max-w-5xl mx-auto px-6">
          <div className="mb-4">
            <a href="/" className="text-sm" style={{ color: '#e8b030' }}>Home</a>
            <span className="text-green-200 mx-2">/</span>
            <span className="text-green-200 text-sm">How It Works</span>
          </div>
          <h1 className="font-display text-4xl md:text-5xl text-white mb-6">
            Two ways EthioTax helps you
          </h1>
          <p className="text-green-100 text-xl max-w-3xl mb-10">
            For accounting, tax, audit and advisory work, EthioTax introduces you to an independent professional, and your agreement is with them. Payroll, Employer of Record and company formation in Ethiopia are our own services, run through our own entity there.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <a href="/get-help" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm transition-opacity hover:opacity-90" style={{ backgroundColor: '#C9982A', color: '#0f2d1e' }}>
              Enquire about a service
            </a>
            <a href="/get-help" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm border-2 border-white text-white transition-colors hover:bg-white/10">
              View all services
            </a>
          </div>
        </div>
      </section>

      {/* THREE STEPS */}
      <section className="py-20 bg-white">
        <div className="max-w-5xl mx-auto px-6">
          <p className="text-sm font-semibold tracking-widest uppercase mb-3" style={{ color: '#1A4731' }}>PROFESSIONAL WORK</p>
          <h2 className="font-display text-3xl md:text-4xl text-gray-900 mb-4">Three steps to an introduction</h2>
          <p className="text-gray-600 text-lg mb-12 max-w-3xl">The introduction is free. The work is between you and the professional.</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center font-display text-2xl font-bold text-white mb-6" style={{ backgroundColor: '#1A4731' }}>
                01
              </div>
              <h3 className="font-display text-2xl text-gray-900 mb-3">Tell us what you need</h3>
              <p className="text-gray-600 text-sm leading-relaxed">By WhatsApp or the form on each service page, in English, Amharic or Afaan Oromoo. We aim to reply within one working day.</p>
            </div>
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center font-display text-2xl font-bold text-white mb-6" style={{ backgroundColor: '#1A4731' }}>
                02
              </div>
              <h3 className="font-display text-2xl text-gray-900 mb-3">We look for a match</h3>
              <p className="text-gray-600 text-sm leading-relaxed">We look in our network for an independent professional who has told us they do this work. We cannot promise that one is available. With your agreement we pass them your details, and we tell you who they are.</p>
            </div>
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl flex items-center justify-center font-display text-2xl font-bold text-white mb-6" style={{ backgroundColor: '#1A4731' }}>
                03
              </div>
              <h3 className="font-display text-2xl text-gray-900 mb-3">You agree the work with them</h3>
              <p className="text-gray-600 text-sm leading-relaxed">The professional contacts you and agrees the work and their fee with you directly, in their own engagement letter. They alone are responsible for their work and advice.</p>
            </div>
          </div>
        </div>
      </section>

      {/* WHAT YOU CAN EXPECT */}
      <section className="py-20" style={{ backgroundColor: '#f0f7f4' }}>
        <div className="max-w-5xl mx-auto px-6">
          <p className="text-sm font-semibold tracking-widest uppercase mb-3" style={{ color: '#1A4731' }}>WHAT TO EXPECT</p>
          <h2 className="font-display text-3xl md:text-4xl text-gray-900 mb-4">What you can expect from EthioTax</h2>
          <p className="text-gray-600 text-lg mb-12 max-w-3xl">The same plain rules apply to every request, whatever you ask for.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="flex gap-5 p-7 rounded-2xl bg-white border" style={{ borderColor: '#e8f0eb' }}>
              <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5" style={{ backgroundColor: '#1A4731' }}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l4 4 6-7" stroke="#C9982A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 mb-2">A free introduction</h3>
                <p className="text-gray-600 text-sm leading-relaxed">Asking us costs you nothing, and you are free to say no to any professional we introduce.</p>
              </div>
            </div>
            <div className="flex gap-5 p-7 rounded-2xl bg-white border" style={{ borderColor: '#e8f0eb' }}>
              <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5" style={{ backgroundColor: '#1A4731' }}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l4 4 6-7" stroke="#C9982A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 mb-2">A reply in one working day</h3>
                <p className="text-gray-600 text-sm leading-relaxed">That is our aim, on working days, by WhatsApp or the website form.</p>
              </div>
            </div>
            <div className="flex gap-5 p-7 rounded-2xl bg-white border" style={{ borderColor: '#e8f0eb' }}>
              <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5" style={{ backgroundColor: '#1A4731' }}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l4 4 6-7" stroke="#C9982A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 mb-2">Your agreement is with the professional</h3>
                <p className="text-gray-600 text-sm leading-relaxed">The professional alone is responsible for the work and the fee. We do not supervise or check their work.</p>
              </div>
            </div>
            <div className="flex gap-5 p-7 rounded-2xl bg-white border" style={{ borderColor: '#e8f0eb' }}>
              <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5" style={{ backgroundColor: '#1A4731' }}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l4 4 6-7" stroke="#C9982A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 mb-2">Write to us in your language</h3>
                <p className="text-gray-600 text-sm leading-relaxed">English, Amharic or Afaan Oromoo. A professional we introduce tells you which languages they work in.</p>
              </div>
            </div>
            <div className="flex gap-5 p-7 rounded-2xl bg-white border" style={{ borderColor: '#e8f0eb' }}>
              <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5" style={{ backgroundColor: '#1A4731' }}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l4 4 6-7" stroke="#C9982A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 mb-2">Commission, said openly</h3>
                <p className="text-gray-600 text-sm leading-relaxed">A professional you engage may pay us a commission for the introduction. They must tell you about it in writing before you engage them.</p>
              </div>
            </div>
            <div className="flex gap-5 p-7 rounded-2xl bg-white border" style={{ borderColor: '#e8f0eb' }}>
              <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5" style={{ backgroundColor: '#1A4731' }}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 7l4 4 6-7" stroke="#C9982A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 mb-2">Our own services, under a signed agreement</h3>
                <p className="text-gray-600 text-sm leading-relaxed">Payroll, Employer of Record and company formation in Ethiopia are delivered by us, through our own entity there. Nothing starts without a signed agreement.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WHY ETHIOTAX */}
      <section className="py-20" style={{ backgroundColor: '#1A4731' }}>
        <div className="max-w-5xl mx-auto px-6">
          <p className="text-sm font-semibold tracking-widest uppercase mb-3" style={{ color: '#e8b030' }}>WHY ETHIOTAX</p>
          <h2 className="font-display text-3xl md:text-4xl text-white mb-4">Built for the Ethiopian community</h2>
          <p className="text-green-100 text-lg mb-12 max-w-3xl">EthioTax brings knowledge on Ethiopian accounting, tax and finance, free study material, jobs and help finding a professional into one place.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white bg-opacity-10 rounded-2xl p-7">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: '#C9982A' }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 9l4 4 8-8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <h3 className="font-display text-xl text-white mb-3">Independent professionals</h3>
              <p className="text-green-100 text-sm leading-relaxed">The professionals we introduce are independent. They confirm their qualifications and registrations to us when they join and each year.</p>
            </div>
            <div className="bg-white bg-opacity-10 rounded-2xl p-7">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: '#C9982A' }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 9l4 4 8-8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <h3 className="font-display text-xl text-white mb-3">Ethiopia and the diaspora</h3>
              <p className="text-green-100 text-sm leading-relaxed">You can ask for an introduction for Ethiopian tax and accounts, and for UK, US or Canadian matters if you live abroad. Our own services are in Ethiopia.</p>
            </div>
            <div className="bg-white bg-opacity-10 rounded-2xl p-7">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: '#C9982A' }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 9l4 4 8-8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <h3 className="font-display text-xl text-white mb-3">Community understanding</h3>
              <p className="text-green-100 text-sm leading-relaxed">EthioTax is built around Ethiopian business culture, Ethiopian tax rules and the questions the diaspora asks.</p>
            </div>
            <div className="bg-white bg-opacity-10 rounded-2xl p-7">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: '#C9982A' }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M3 9l4 4 8-8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <h3 className="font-display text-xl text-white mb-3">Plain and direct</h3>
              <p className="text-green-100 text-sm leading-relaxed">No sign-up to ask. No charge for the introduction. You always know who you are dealing with and who is responsible for the work.</p>
            </div>
          </div>
        </div>
      </section>

      {/* DISCLAIMER */}
      <section className="py-12 bg-white border-t" style={{ borderColor: '#e8f0eb' }}>
        <div className="max-w-5xl mx-auto px-6">
          <p className="text-slate-500 text-xs leading-relaxed max-w-3xl">
            EthioTax introduces you to independent professionals. We do not provide accountancy, audit, tax or other professional advice or services, and we do not supervise or check the work of the professionals we introduce. Your agreement is with the professional, who alone is responsible for the work and the fee. Professionals confirm their qualifications and registrations to us when they join and each year. A professional you engage may pay us a commission for the introduction; they must tell you about it in writing before you engage them. Payroll, Employer of Record and company formation in Ethiopia are separate services that we deliver ourselves, through our own entity there, under a signed agreement.
          </p>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 border-t bg-white" style={{ borderColor: '#e8f0eb' }}>
        <div className="max-w-5xl mx-auto px-6 text-center">
          <h2 className="font-display text-3xl md:text-4xl text-gray-900 mb-4">Ready to get started?</h2>
          <p className="text-gray-600 text-lg mb-10 max-w-2xl mx-auto">Tell us what you need. We aim to reply within one working day, in English, Amharic or Afaan Oromoo.</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a href="/get-help" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm text-white transition-opacity hover:opacity-90" style={{ backgroundColor: '#1A4731' }}>
              Enquire about a service
            </a>
            <a href="/get-help" className="inline-flex items-center justify-center h-[52px] w-full sm:w-[240px] rounded-xl font-semibold text-sm border-2 transition-colors hover:bg-[#1A4731]/5" style={{ borderColor: '#1A4731', color: '#1A4731' }}>
              View all services
            </a>
          </div>
        </div>
      </section>

    </div>
  )
}
