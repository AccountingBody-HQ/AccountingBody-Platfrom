// components/layout/Footer.tsx
// AccountingBody Design System — Footer
// Complete footer with link columns, email signup, legal, social, stats bar

'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { formatJobCountLabel, formatCountLabel } from '@/lib/job-format'
import { safeUserFacingErrorMessage } from '@/lib/turnstile-error'
import { openConsentSettings } from '@/lib/consent'
import { brandName } from '@/lib/brand'

// ── Types ─────────────────────────────────────────────────────────────────────

interface FooterLink {
  label:    string
  href:     string
  badge?:   string
  external?: boolean
  new?:     boolean
  abbr?: string
}

interface FooterColumn {
  title: string
  links: FooterLink[]
}

// ── Footer data ───────────────────────────────────────────────────────────────

const footerColumns: FooterColumn[] = [
  {
    title: 'Study',
    links: [
      { label: 'ACCA Study Hub',           href: '/study/acca',    badge: 'Popular', abbr: 'ACCA' },
      { label: 'CIMA Study Hub',            href: '/study/cima', abbr: 'CIMA' },
      { label: 'AAT Study Hub',             href: '/study/aat', abbr: 'AAT' },
      { label: 'ICAEW / ACA',               href: '/study/icaew', abbr: 'ICAEW / ACA' },
      { label: 'All Qualifications',        href: '/study' },
      { label: 'Study Planner',             href: '/study', new: true },
      { label: 'Free Courses',              href: '/courses', new: true },
    ],
  },
  {
    title: 'Practice',
    links: [
      { label: 'MCQ Question Banks',        href: '/practice-questions', abbr: 'MCQ' },
      { label: 'Mock Exams',                href: '/mock-exams' },
      { label: 'All Practice',              href: '/practice-questions' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Accounting Glossary',       href: '/glossary' },
      { label: 'Accounting Dictionary',     href: '/dictionary' },
      { label: 'Ask a Question',            href: '/get-help' },
      { label: 'Exam Tips',                 href: '/study' },
      { label: 'Blog & Articles',           href: '/articles' },
      { label: 'Free Calculators',          href: '/calculators' },
    ],
  },

  {
    title: 'Company',
    links: [
      { label: 'About Us',                  href: '/about' },
      { label: 'Contact',                   href: '/contact' },
      { label: 'Advertise',                 href: '/contact' },
    ],
  },
]

const socialLinks = [
  {
    label: 'LinkedIn',
    href:  '/contact',
    icon: (
      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
      </svg>
    ),
  },
  {
    label: 'X (Twitter)',
    href:  '/contact',
    icon: (
      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.259 5.63 5.905-5.63zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"/>
      </svg>
    ),
  },
  {
    label: 'YouTube',
    href:  '/contact',
    icon: (
      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
      </svg>
    ),
  },
  {
    label: 'Facebook',
    href:  '/contact',
    icon: (
      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
      </svg>
    ),
  },
]

const legalLinks = [
  { label: 'Privacy Policy',    href: '/privacy-policy' },
  { label: 'Terms of Service',  href: '/terms' },
  { label: 'Cookie Policy',     href: '/cookie-policy' },
  { label: 'Unsubscribe',       href: '/unsubscribe' },
  { label: 'Disclaimer',        href: '/disclaimer' },
  { label: 'Accessibility',     href: '/accessibility' },
]

// P4c deleted the Articles/Practice-Questions tiles and "Since 2018"
// outright — they were fabricated, and at the time no cheap per-host count
// existed for either. P5 restored Articles/Practice Questions with real
// counts (see getCachedPublishedArticleCount / getCachedPublishedQuestionCount
// in lib/db.ts, wired in via app/layout.tsx), following exactly the same
// request-deduped pattern as the pre-existing Jobs count, but P4c's call on
// "Since 2018" was wrong: the operator has since confirmed 2018 is the
// company's real founding year, so it's a true claim, not a fabricated
// one — P7 restores it, in its original wording and position. "Free To
// Start" is the one tile that was never a count and never needed fixing.
const FREE_TO_START_STAT = { value: 'Free', label: 'To Start' }
const SINCE_2018_STAT = { value: 'Since 2018', label: 'Trusted Platform' }

// ── Email Signup Widget ───────────────────────────────────────────────────────
function EmailSignup({ isEthioTax }: { isEthioTax: boolean }) {
  const [email,  setEmail]  = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [alreadySent, setAlreadySent] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const turnstileContainer = React.useRef<HTMLDivElement | null>(null)
  const turnstileWidgetId = React.useRef<string | null>(null)
  const turnstileToken = React.useRef<string>('')
  const siteKey = isEthioTax
    ? (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '')
    : (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY_AB ?? '')

  // Renders into the container only if no widget id is currently tracked —
  // re-armable (see the status-keyed effect below), not just run once for
  // the component's whole lifetime. Never throws: a render() failure
  // (window.turnstile not ready yet, or a genuine Cloudflare error) is
  // logged and left for the next opportunity to retry — never surfaced to
  // the visitor.
  function renderWidgetIfNeeded() {
    if (turnstileWidgetId.current !== null) return
    if (!turnstileContainer.current || !window.turnstile || !siteKey) return
    try {
      turnstileWidgetId.current = window.turnstile.render(turnstileContainer.current, {
        sitekey: siteKey,
        callback: (token: string) => { turnstileToken.current = token },
        'expired-callback': () => { turnstileToken.current = '' },
        'error-callback': () => { turnstileToken.current = '' },
      })
    } catch (err) {
      console.warn('[turnstile] render failed:', err)
    }
  }

  // A submit that succeeds swaps the form out for a "confirm your email"
  // view — the widget is being thrown away, not reused, so there is
  // nothing to reset in place. Best-effort remove(), then clear the id.
  function discardWidget() {
    const id = turnstileWidgetId.current
    turnstileWidgetId.current = null
    if (id && window.turnstile && 'remove' in window.turnstile) {
      try {
        (window.turnstile as unknown as { remove: (id: string) => void }).remove(id)
      } catch (err) {
        console.warn('[turnstile] remove failed (non-fatal):', err)
      }
    }
  }

  // A submit that fails keeps the same form (and container) mounted —
  // reset it in place for a fresh token. If reset() itself throws (the
  // exact "Nothing to reset found for provided container" failure this
  // fixes — e.g. a stale id left over from an earlier discard), fall back
  // to rendering a brand-new widget into the still-mounted container
  // immediately.
  function resetWidgetInPlace() {
    const id = turnstileWidgetId.current
    if (!id || !window.turnstile) {
      turnstileWidgetId.current = null
      renderWidgetIfNeeded()
      return
    }
    try {
      window.turnstile.reset(id)
    } catch (err) {
      console.warn('[turnstile] reset failed; re-rendering:', err)
      turnstileWidgetId.current = null
      renderWidgetIfNeeded()
    }
  }

  // Retries on a short interval only until window.turnstile becomes
  // available, giving up after ~10s. Runs once per mount; true unmount is
  // the only time the widget is actually removed here.
  //
  // Footer also lives in the root layout and persists across client-side
  // navigations — unlike every other Turnstile call site, which each live
  // on a page that fully unmounts — so removing the widget on unmount is
  // kept here to avoid leaking a registration for the life of the session.
  React.useEffect(() => {
    let attempts = 0
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    let cancelled = false

    const tryRender = () => {
      if (cancelled) return
      if (turnstileWidgetId.current !== null) return
      if (turnstileContainer.current && window.turnstile && siteKey) {
        renderWidgetIfNeeded()
        return
      }
      attempts += 1
      if (attempts < 100) timeoutId = setTimeout(tryRender, 100)
    }
    tryRender()

    return () => {
      cancelled = true
      if (timeoutId) clearTimeout(timeoutId)
      if (turnstileWidgetId.current && window.turnstile && 'remove' in window.turnstile) {
        try {
          (window.turnstile as unknown as { remove: (id: string) => void }).remove(turnstileWidgetId.current)
        } catch (err) {
          console.warn('[turnstile] remove on unmount failed:', err)
        }
      }
      turnstileWidgetId.current = null
    }
  }, [siteKey])

  // Re-arms rendering whenever status changes — a no-op unless the widget
  // id was cleared (by discardWidget/resetWidgetInPlace above) AND the
  // container is currently mounted with nothing rendered into it yet.
  React.useEffect(() => {
    renderWidgetIfNeeded()
  }, [status])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !email.includes('@')) return
    setStatus('loading')
    try {
      const res = await fetch('/api/subscribe', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ email, _h: honeypot, 'cf-turnstile-response': turnstileToken.current, source: 'footer' }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong. Please try again.')
      setAlreadySent(Boolean(data.alreadySent))
      setStatus('success')
      setEmail('')
      turnstileToken.current = ''
      discardWidget()
    } catch (err) {
      setStatus('error')
      setErrorMsg(safeUserFacingErrorMessage(err instanceof Error ? err.message : undefined))
      // Previously missing here: without a reset, a failed token is never
      // replaced, so a retry after a failure could never succeed until the
      // visitor reloaded the page.
      turnstileToken.current = ''
      resetWidgetInPlace()
    }
  }

  
  return (
    <div>
      <p className="text-xs font-semibold text-white/70 uppercase tracking-widest mb-3">
        Stay Updated
      </p>
      <h2 className="font-display text-white text-lg mb-1.5">
        {isEthioTax ? 'Tax updates, exam tips & job alerts' : 'Jobs, placements & exam tips'}
      </h2>
      <p className="text-sm text-white/60 mb-4 leading-relaxed">
        {isEthioTax
          ? 'Ethiopian tax deadlines, ETICPA news, new practice question releases and finance job alerts. No spam, unsubscribe any time.'
          : 'New accounting and finance job alerts, managed placement updates, and weekly exam tips. No spam, unsubscribe any time.'}
      </p>

      {status === 'success' ? (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-teal-500/20 border border-teal-500/30">
          <svg className={`w-4 h-4 ${isEthioTax ? 'text-teal-300' : 'text-teal-400'} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-sm text-teal-300 font-medium">
            {alreadySent
              ? "We already sent you a confirmation link. Check your inbox and your spam folder. If it hasn't arrived, try again in an hour."
              : 'Check your inbox to confirm'}
          </span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2" noValidate>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              aria-label="Email address"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com"
              className={`w-full h-14 px-4 rounded-lg text-base bg-white/10 border ${isEthioTax ? 'border-white/50' : 'border-white/40'} text-white placeholder:text-white/70 focus:outline-none focus:ring-2 focus:ring-gold-500 focus:border-transparent transition-all`} style={{ fontSize: "16px", WebkitAppearance: "none" }}
              required
              autoComplete="email"
            />
            {/* Honeypot — hidden from real users, bots fill it */}
            <input type="text" value={honeypot} onChange={e => setHoneypot(e.target.value)} style={{ display: 'none' }} tabIndex={-1} autoComplete="off" aria-hidden="true"
              disabled={status === 'loading'}
            />
            <button
              type="submit"
              disabled={status === 'loading' || !email}
              className="h-14 px-4 rounded-lg text-sm font-semibold bg-gold-500 text-navy-950 hover:bg-gold-400 disabled:opacity-50 transition-colors shadow-gold whitespace-nowrap w-full sm:w-auto"
            >
              {status === 'loading' ? (
                <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                </svg>
              ) : 'Subscribe'}
            </button>
          </div>
          <div ref={turnstileContainer} />
          {status === 'error' && (
            <p role="alert" className={`text-xs ${isEthioTax ? 'text-red-300' : 'text-red-400'}`}>{errorMsg || 'Something went wrong. Please try again.'}</p>
          )}
          <p className="text-xs text-white/70">
            See how we use your details in our{' '}
            <Link href="/privacy-policy" className={isEthioTax ? 'text-gold-400 underline hover:decoration-2' : 'text-[#C9982A] underline hover:text-[#e0b84e]'}>Privacy Policy</Link>.
          </p>
        </form>
      )}
    </div>
  )
}

// ── External link icon ────────────────────────────────────────────────────────
function ExtIcon() {
  return (
    <svg className="w-3 h-3 inline-block ml-0.5 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
  )
}

// ── Main Footer ───────────────────────────────────────────────────────────────
export function Footer({
  isEthioTax = false,
  jobCount = 0,
  articleCount = 0,
  questionCount = 0,
}: {
  isEthioTax?: boolean
  jobCount?: number
  articleCount?: number
  questionCount?: number
}) {

  // formatJobCountLabel/formatCountLabel return null for a zero or failed
  // count — a bare "0" must never render as a stat. Jobs falls back to
  // non-numeric copy, same as before; Articles and Practice Questions fall
  // back to being OMITTED entirely (see activeStats below) rather than
  // showing a placeholder word for a count that failed or is genuinely
  // zero on a host — a missing tile is honest, "Live" for an article count
  // would not be.
  const jobCountLabel = formatJobCountLabel(jobCount)
  const jobsStat = {
    value: jobCountLabel ?? 'Live',
    label: 'Jobs',
    sub: isEthioTax ? 'Accounting & finance roles for the diaspora' : 'Live accounting & finance roles',
  }
  const articleCountLabel = formatCountLabel(articleCount)
  // Individual questions (their own table, counted through the parent
  // set — see getPublishedQuestionCount in lib/db.ts), not question sets.
  // The tile is labelled "Practice Questions" and claims individual
  // questions, so it must count individual questions — P7 caught this
  // showing the (much smaller) set count instead.
  const questionCountLabel = formatCountLabel(questionCount)
  const activeStats = [
    jobsStat,
    ...(articleCountLabel ? [{ value: articleCountLabel, label: 'Articles' }] : []),
    ...(questionCountLabel ? [{ value: questionCountLabel, label: 'Practice Questions' }] : []),
    SINCE_2018_STAT,
    FREE_TO_START_STAT,
  ]

  const jobsColumn: FooterColumn = {
    title: 'Jobs',
    links: isEthioTax ? [
      { label: 'Browse Jobs',               href: '/jobs/listings' },
      { label: 'Saved jobs',                href: '/jobs/saved' },
      { label: 'Register as a Candidate',   href: '/jobs/find-work' },
      { label: 'Hire Talent',               href: '/jobs/hire-talent' },
      { label: 'Ethiopian Professionals',   href: '/jobs/ethiopian-professionals' },
    ] : [
      { label: 'Browse Jobs',               href: '/jobs/listings' },
      { label: 'Saved jobs',                href: '/jobs/saved' },
      { label: 'Managed Recruitment',       href: '/jobs' },
      { label: 'Register as a Candidate',   href: '/jobs/find-work' },
      { label: 'Hire Talent',               href: '/jobs/hire-talent' },
    ],
  }

  const studyColumn: FooterColumn = {
    title: isEthioTax ? 'Study & Practice' : 'Study',
    links: isEthioTax ? [
      { label: 'All Qualifications',        href: '/study' },
      { label: 'ETICPA / CPA',              href: '/study/eticpa',  badge: 'Popular', abbr: 'ETICPA / CPA' },
      { label: 'ACCA Study Hub',            href: '/study/acca', abbr: 'ACCA' },
      { label: 'Practice Questions',        href: '/practice-questions' },
    ] : [
      { label: 'All Qualifications',        href: '/study' },
      { label: 'ACCA Study Hub',            href: '/study/acca', abbr: 'ACCA' },
      { label: 'CIMA Study Hub',            href: '/study/cima', abbr: 'CIMA' },
      { label: 'AAT Study Hub',             href: '/study/aat', abbr: 'AAT' },
      { label: 'ICAEW / ACA',               href: '/study/icaew', abbr: 'ICAEW / ACA' },
    ],
  }

  const companyColumn: FooterColumn = isEthioTax ? {
    title: 'About EthioTax',
    links: [
      { label: 'About EthioTax', href: '/about-ethiotax' },
      { label: 'How It Works',   href: '/how-it-works' },
      { label: 'FAQ',            href: '/faq' },
      { label: 'Contact',        href: '/contact' },
    ],
  } : footerColumns[footerColumns.length - 1]

    const professionalsColumn: FooterColumn = isEthioTax ? {
    title: 'Professional Services',
    links: [
      { label: 'Get a Free Quote',          href: '/get-help' },
      { label: 'Tax & Compliance',          href: '/get-help/tax-filing-compliance' },
      { label: 'Accounting & Bookkeeping',  href: '/get-help/accounting-bookkeeping' },
      { label: 'Business Consulting',       href: '/get-help/business-consulting' },
    ],
  } : {
    title: 'Professionals',
    links: [
      { label: 'Find an Accountant',        href: '/firms-freelancers' },
      { label: 'List Your Firm',            href: '/firms-freelancers/join' },
      { label: 'CPD Resources',             href: '/study', abbr: 'CPD' },
    ],
  }

  const practiceQuestionsColumn: FooterColumn = {
    title: 'Practice Questions',
    links: [
      { label: 'Practice Questions',        href: '/practice-questions' },
      { label: 'Mock Exams',                href: '/mock-exams' },
      { label: 'Accounting Dictionary',     href: '/dictionary' },
      { label: 'Accounting Glossary',       href: '/glossary' },
    ],
  }

  const servicesColumn: FooterColumn = {
    title: 'Services',
    links: [
      { label: 'Get Help',                  href: '/get-help' },
      { label: 'Firms & Freelancers',       href: '/firms-freelancers' },
      { label: 'Global Payroll',            href: '/global-payroll' },
      { label: 'About Us',                  href: '/about' },
      { label: 'Contact',                   href: '/contact' },
    ],
  }

  return (
    <footer className={isEthioTax ? 'bg-[#1A4731] text-white' : 'bg-navy-950 text-white'} aria-label="Site footer">

      {/* ── Stats bar ──────────────────────────────────────────────────────── */}
      {/* P7 centred this (flex+justify-center) reasoning that a fixed grid
          looked sparse whenever a tile was omitted — reverted in P8: reviewed
          live, centring left dead space either side and made "Since 2018"
          wrap onto two lines, breaking the row's rhythm. Back to the
          original left-aligned grid; whitespace-nowrap on the value below
          stops that specific wrap regardless of alignment. */}
      <div className="border-b border-white/10">
        <div className="container-wide py-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
            {activeStats.map(stat => (
              <div key={stat.label} className="flex flex-col items-start">
                <span className="font-display text-2xl text-white leading-none mb-1 whitespace-nowrap">
                  {stat.value}
                </span>
                <span className="text-xs text-white/70 font-medium">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Main footer body ──────────────────────────────────────────────── */}
      <div className="container-wide py-14">
        <div className="grid grid-cols-1 lg:grid-cols-7 gap-10 lg:gap-8">

          {/* ── Brand column ────────────────────────────────────────────── */}
          <div className="lg:col-span-2 space-y-6">
            {/* Logo */}
            <Link href="/" id="et-footer-logo" className="inline-flex items-center gap-2 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 rounded">
              {isEthioTax ? (
                <svg width="32" height="32" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
                  <path d="M16 2L4 8v8c0 7 5.4 13.5 12 15.5C22.6 29.5 28 23 28 16V8L16 2z" fill="#C9982A"/>
                  <path d="M16 7l-2.5 5-5.5.8 4 3.9-.95 5.5L16 19.5l4.95 2.7-.95-5.5 4-3.9-5.5-.8z" fill="#1A4731"/>
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                  <rect x="0"  y="0"  width="9" height="20" fill="#ffffff"/>
                  <rect x="11" y="0"  width="9" height="9"  fill="#ffffff"/>
                  <rect x="11" y="11" width="9" height="9"  fill="#ffffff"/>
                </svg>
              )}
              <span className="font-sans font-semibold" style={{ color: '#ffffff', fontSize: '21px', lineHeight: '24px' }}>{isEthioTax ? <>EthioTax<sup style={{ fontSize: '20px', verticalAlign: 'top', position: 'relative', top: '4px' }}>®</sup></> : <>Accounting Body<sup style={{ fontSize: '20px', verticalAlign: 'top', position: 'relative', top: '4px' }}>®</sup></>}</span>
            </Link>

            <p className="text-sm text-white/70 leading-relaxed max-w-xs">
              {isEthioTax
                ? (jobCountLabel
                    ? `Expert accounting and tax services, ETICPA and ACCA exam practice, and ${jobCountLabel} accounting and finance jobs — built for the Ethiopian community worldwide.`
                    : 'Expert accounting and tax services, ETICPA and ACCA exam practice, and live accounting and finance roles — built for the Ethiopian community worldwide.')
                : (jobCountLabel
                    ? `The dedicated platform for accounting and finance professionals. ${jobCountLabel} live jobs, managed placement service, and exam-standard practice questions — all in one place.`
                    : 'The dedicated platform for accounting and finance professionals. Live accounting and finance roles, managed placement service, and exam-standard practice questions — all in one place.')}
            </p>

            {/* Email signup */}
            <EmailSignup isEthioTax={isEthioTax} />

            {/* Social links */}
            <div>
              <p className="text-xs font-semibold text-white/70 uppercase tracking-widest mb-3">
                Follow Us
              </p>
              <div className="flex items-center gap-1.5">
                {socialLinks.map(social => (
                  <Link
                    key={social.label}
                    href={social.href}
                    aria-label={social.label}
                    className="w-8 h-8 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-all duration-150"
                  >
                    {social.icon}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {/* ── Link columns ────────────────────────────────────────────── */}
          <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-8">
            {(isEthioTax ? [jobsColumn, professionalsColumn, studyColumn, companyColumn] : [jobsColumn, practiceQuestionsColumn, studyColumn, servicesColumn]).map(column => (
              <div key={column.title}>
                <h3 className="text-xs font-semibold text-white/70 uppercase tracking-widest mb-4">
                  {column.title}
                </h3>
                <ul className="space-y-2.5">
                  {column.links.map(link => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        target={link.external ? '_blank' : undefined}
                        rel={link.external ? 'noopener noreferrer' : undefined}
                        className="flex items-center gap-1.5 text-sm text-white/60 hover:text-white transition-colors duration-150"
                      >
                        {link.abbr
                          ? (<span className="whitespace-nowrap"><span translate="no">{link.abbr}</span>{link.label.slice(link.abbr.length)}</span>)
                          : link.label}
                        {link.external && <ExtIcon />}
                        {link.badge && (
                          <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full bg-teal-500/20 ${isEthioTax ? 'text-teal-300' : 'text-teal-400'} border border-teal-500/30`}>
                            {link.badge}
                          </span>
                        )}
                        {link.new && (
                          <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full bg-gold-500/20 ${isEthioTax ? 'text-gold-300' : 'text-gold-400'} border border-gold-500/30`}>
                            New
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

        </div>
      </div>

      {/* ── Legal bar ─────────────────────────────────────────────────────── */}
      <div className="border-t border-white/10">
        <div className="container-wide py-5">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="space-y-1 pr-14 lg:pr-0">
              <p className="text-xs text-white/70">
                {isEthioTax ? `© ${new Date().getFullYear()} EthioTax. All rights reserved.` : (
                  <>
                    © {new Date().getFullYear()} Accounting Body Ltd. All rights reserved.{' '}
                    Registered in England &amp; Wales.
                  </>
                )}
              </p>
              <p className="text-xs text-white/70">
                {`${brandName(isEthioTax)} — jobs, placement and practice for accounting and finance professionals.`}
              </p>
            </div>
            <nav className="footer-legal-nav flex flex-wrap items-center gap-x-4 gap-y-1.5 shrink-0" aria-label="Legal navigation">
              {legalLinks.map(link => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`text-xs transition-colors ${isEthioTax ? "text-green-100/70 hover:text-green-100" : "text-white/70 hover:text-white/70"}`}
                >
                  {link.label}
                </Link>
              ))}
              <button
                type="button"
                onClick={openConsentSettings}
                className={`text-xs transition-colors ${isEthioTax ? "text-green-100/70 hover:text-green-100" : "text-white/70 hover:text-white/70"}`}
              >
                Cookie settings
              </button>
            </nav>
          </div>
        </div>
      </div>

    </footer>
  )
}

export default Footer
