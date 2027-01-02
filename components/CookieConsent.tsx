// components/CookieConsent.tsx
// Cookie banner (CC-1, owner decision D245): a small, non-blocking region at the bottom of the page with
// two equal choices. SP1: it stands in the page as the server sends it, so it is seen at once (drawn after all scripts it was
// the last thing to appear on a phone); lib/consent.ts CONSENT_EARLY keeps it away from a visitor who has chosen. Google Tag
// Manager and Google AdSense load only through lib/consent.ts, and only after "Accept cookies".

'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import Link from '@/components/QuietLink'
import {
  CONSENT_KEY,
  applyConsent,
  denyGoogle,
  guardPersonalSteps,
  clearGoogleCookies,
  consentReady,
  focusScrollDelta,
  isPinned,
  readConsent,
  subscribeConsent,
  thirdPartyLoaded,
  writeConsent,
  type ConsentChoice,
} from '@/lib/consent'

type Props = { gtmId: string; adsenseId: string; isEthioTax: boolean }
type Mode = 'first' | 'settings' | null

export default function CookieConsent({ gtmId, adsenseId, isEthioTax }: Props) {
  const [mode, setMode] = useState<Mode>('first')
  const [current, setCurrent] = useState<ConsentChoice | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLParagraphElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const typed = useRef(false), cleanDue = useRef(false)
  const pathname = usePathname()
  const brand = isEthioTax ? 'EthioTax' : 'Accounting Body'

  useEffect(() => {
    const stored = readConsent()
    setCurrent(stored)
    if (stored) { applyConsent(stored, { gtmId, adsenseId }); setMode(null) }
    // SP2: a rejection pressed before this code had come leaves nothing of an earlier acceptance behind.
    if (stored === 'declined') clearGoogleCookies()
    consentReady()
    // SP2: a choice made in another window, or while this page was kept for the back button, counts here too: what was
    // rejected stops (a page that has loaded it can only stop it by starting clean), and the notice does not ask twice.
    const elsewhere = () => {
      const now = readConsent()
      if (now === null) return
      setCurrent(now)
      setMode((m) => (m === 'first' ? null : m))
      if (now !== 'declined') return
      clearGoogleCookies()
      if (!thirdPartyLoaded()) return
      // FN1: a form that somebody is filling in here is not thrown away: Google's code is told to stop, and the page starts clean at the next step.
      if (typed.current) { cleanDue.current = true; denyGoogle() } else window.location.reload()
    }
    const onInput = () => { typed.current = true }
    document.addEventListener('input', onInput, true)
    const onStorage = (e: StorageEvent) => { if (e.key === CONSENT_KEY) elsewhere() }
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) elsewhere() }
    window.addEventListener('storage', onStorage)
    const unguard = guardPersonalSteps()
    window.addEventListener('pageshow', onShow)
    const leave = subscribeConsent((e) => {
      if (e !== 'open') return
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setCurrent(readConsent())
      setMode('settings')
    })
    return () => { leave(); unguard(); document.removeEventListener('input', onInput, true); window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', onShow) }
  }, [gtmId, adsenseId])

  // FN1: on another page nothing typed is lost any more.
  useEffect(() => {
    typed.current = false
    if (cleanDue.current) window.location.reload()
  }, [pathname])

  // While the banner shows, keep its height free at the bottom of the page (app/globals.css).
  useEffect(() => {
    const el = ref.current
    // A visitor who has chosen already: the first drawing (the same as the server's) makes no room for a notice he does not see.
    if (!mode || !el || (mode === 'first' && readConsent())) return
    const root = document.documentElement
    const set = () => root.style.setProperty('--consent-height', `${el.getBoundingClientRect().height}px`)
    set()
    root.setAttribute('data-consent-open', '')
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      root.removeAttribute('data-consent-open')
      root.style.removeProperty('--consent-height')
    }
  }, [mode])

  // Opened from "Cookie settings" (a user action): move focus to the banner title. Never on page load.
  // SP1: after the effect above, which makes the notice visible on a page whose visitor had chosen already: what is not shown takes no focus.
  useEffect(() => {
    if (mode === 'settings') titleRef.current?.focus()
  }, [mode])

  // While the banner shows, an item reached with the keyboard must not be left behind it (WCAG 2.2 SC 2.4.11).
  // After the browser's own focus scroll has started, move the page just enough to show the item above the
  // banner. Items in the banner, mouse focus and items in fixed or sticky layers are left alone.
  useEffect(() => {
    const banner = ref.current
    if (!mode || !banner) return
    let raf = 0
    const check = (el: HTMLElement, again: boolean) => {
      if (!el.isConnected || document.activeElement !== el) return
      const topLimit = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
      const delta = focusScrollDelta(el.getBoundingClientRect(), banner.getBoundingClientRect().top, topLimit)
      if (delta > 0) window.scrollBy({ top: delta, behavior: 'instant' })
      else if (again) raf = requestAnimationFrame(() => check(el, false))
    }
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target
      if (!(el instanceof HTMLElement) || banner.contains(el)) return
      let keyboard = true
      try {
        keyboard = el.matches(':focus-visible')
      } catch {
        // Older browsers without :focus-visible: treat as keyboard focus.
      }
      if (!keyboard || isPinned(el)) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => check(el, true))
    }
    document.addEventListener('focusin', onFocusIn)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [mode])

  function moveFocusOut() {
    if (!ref.current?.contains(document.activeElement)) return
    const back = mode === 'settings' ? returnTo.current : null
    const target = back && back.isConnected ? back : document.getElementById('main-content')
    target?.focus({ preventScroll: true })
  }

  function choose(choice: ConsentChoice) {
    writeConsent(choice)
    setCurrent(choice)
    if (choice === 'accepted') {
      applyConsent('accepted', { gtmId, adsenseId })
    } else {
      clearGoogleCookies()
      // Code already loaded in this page cannot be unloaded: start a clean page without it.
      // SM1: unless a form is half written here: then the code is told to stop, and the clean page comes with the next one.
      if (thirdPartyLoaded()) {
        if (!typed.current) { window.location.reload(); return }
        cleanDue.current = true
        denyGoogle()
      }
    }
    moveFocusOut()
    setMode(null)
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    // Escape closes the banner only when it was re-opened from settings (a choice is already stored).
    if (e.key !== 'Escape' || mode !== 'settings') return
    e.preventDefault()
    moveFocusOut()
    setMode(null)
  }

  if (!mode) return null

  const buttonClass = `w-full min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors ${
    isEthioTax ? 'bg-[#1A4731] hover:bg-[#0f2d1e]' : 'bg-navy-950 hover:bg-navy-800'
  }`

  return (
    <div
      ref={ref}
      id="cookie-banner"
      role="region"
      aria-labelledby="cookie-banner-title"
      onKeyDown={onKeyDown}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white shadow-[0_-6px_20px_-4px_rgba(12,26,61,0.15)]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="container-wide py-4 lg:flex lg:items-center lg:gap-8">
        <div className="lg:flex-1">
          <p id="cookie-banner-title" ref={titleRef} tabIndex={-1} className="text-sm font-semibold text-navy-950">
            Cookies on {brand}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-slate-700">
            We use what is needed to run this site, a security check on forms, cookie-free visit counting and, only if you choose, your practice results on this device.{' '}
            {adsenseId
              ? 'If you accept, we also use analytics and advertising cookies to understand how the site is used and to show ads.'
              : 'If you accept, we also use analytics cookies to understand how the site is used.'}{' '}
            <Link
              href="/cookie-policy"
              className="font-medium text-navy-950 underline underline-offset-2 hover:text-navy-700"
            >
              Read our cookie policy
            </Link>
          </p>
          {mode === 'settings' && current && (
            <p className="mt-1 text-sm text-slate-700">
              Your current choice: {current === 'accepted' ? 'accepted' : 'rejected'}.
            </p>
          )}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:mt-0 lg:w-[30rem] lg:shrink-0">
          <button type="button" data-consent-choice="accepted" onClick={() => choose('accepted')} className={buttonClass}>Accept cookies</button>
          <button type="button" data-consent-choice="declined" onClick={() => choose('declined')} className={buttonClass}>Reject non-essential cookies</button>
        </div>
      </div>
    </div>
  )
}
