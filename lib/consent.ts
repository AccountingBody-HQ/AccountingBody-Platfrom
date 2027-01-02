// lib/consent.ts
// Cookie consent (CC-1, owner decision D245): the visitor's stored choice and the only code that loads
// Google Tag Manager and Google AdSense. Nothing here runs on the server; every browser access is guarded.
// The key and its two values are unchanged from the first version, so earlier choices are honoured.

export const CONSENT_KEY = 'ab_cookie_consent'
export type ConsentChoice = 'accepted' | 'declined'
export type ConsentIds = { gtmId?: string; adsenseId?: string }
export type ConsentEvent = 'change' | 'open'

type ConsentWindow = Window & { __consentReady?: boolean; __gtm_loaded?: boolean; __ads_loaded?: boolean; dataLayer?: unknown[] }

const listeners = new Set<(e: ConsentEvent) => void>()

function emit(e: ConsentEvent) {
  Array.from(listeners).forEach((fn) => fn(e))
}

/**
 * SP1: runs in the head, before anything is drawn and long before the page's own code: a visitor who has chosen already never
 * sees the notice; one who chooses before that code has come is heard too (his choice is kept and the notice goes; what follows
 * from "accepted" is done by the page's code when it comes). Our own words only: nothing of a visitor or of an address is in it.
 */
export const CONSENT_EARLY = `(function(){var k='${CONSENT_KEY}',d=document.documentElement;function on(){d.setAttribute('data-consent-known','')}try{var v=localStorage.getItem(k);if(v==='accepted'||v==='declined')on()}catch(e){}document.addEventListener('click',function(e){var b=e.target&&e.target.closest&&e.target.closest('[data-consent-choice]');if(!b||window.__consentReady)return;try{localStorage.setItem(k,b.getAttribute('data-consent-choice'));on()}catch(x){}})})()`

/** Listen for a changed choice or a request to show the choice again. Returns the unsubscribe function. */
export function subscribeConsent(fn: (e: ConsentEvent) => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** The page's own code hears the notice's buttons from now on. */
export function consentReady() {
  (window as ConsentWindow).__consentReady = true
}

// The choice made on this page, for when storage cannot keep it (blocked or full).
let pageChoice: ConsentChoice | null = null

export function readConsent(): ConsentChoice | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY)
    return v === 'accepted' || v === 'declined' ? v : pageChoice
  } catch {
    return pageChoice
  }
}

export function writeConsent(choice: ConsentChoice) {
  pageChoice = choice
  try {
    localStorage.setItem(CONSENT_KEY, choice)
  } catch {
    // Storage blocked: the choice still applies to this page.
  }
  emit('change')
}

/**
 * The AdSense client id, or '' when ads are off. The one condition for "this site can load AdSense":
 * the root layout passes it to the banner, and the cookie page lists the advertising cookies only
 * when it is set. Safe on the server (it only reads the build-time value).
 */
export function adsenseClientId(): string {
  return process.env.NEXT_PUBLIC_ADSENSE_ID ?? ''
}

/** Re-open the banner so the visitor can change the choice (footer "Cookie settings"). */
export function openConsentSettings() {
  emit('open')
}

export function loadGTM(gtmId: string): boolean {
  if (!gtmId || typeof window === 'undefined') return false
  const w = window as ConsentWindow
  if (w.__gtm_loaded) return false
  w.__gtm_loaded = true
  w.dataLayer = w.dataLayer || []
  w.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' })
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`
  document.head.appendChild(script)
  return true
}

export function loadAdSense(clientId: string): boolean {
  if (!clientId || typeof window === 'undefined') return false
  const w = window as ConsentWindow
  if (w.__ads_loaded || document.querySelector('script[src*="adsbygoogle.js"]')) return false
  w.__ads_loaded = true
  const script = document.createElement('script')
  script.async = true
  script.crossOrigin = 'anonymous'
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`
  document.head.appendChild(script)
  return true
}

/**
 * TB1: an address that a letter of ours gave to one person (to confirm, to change a profile or a listing, to leave the
 * newsletter). It opens that person's own record, so it is told to nobody: on such a page nothing outside is loaded, whatever
 * the choice. The choice is kept and counts from the next page on.
 */
export function isPersonalAddress(search: string): boolean {
  const asked = new URLSearchParams(search)
  return asked.has('token') || asked.has('edit')
}

/** WL1: whether an address a script could be told of (the page before this one) is a personal one. */
function personalUrl(address: string): boolean {
  try { return isPersonalAddress(new URL(address).search) } catch { return false }
}

/** Apply a choice to this page: only 'accepted' loads anything. */
export function applyConsent(choice: ConsentChoice | null, ids: ConsentIds) {
  if (choice !== 'accepted' || typeof window === 'undefined' || isPersonalAddress(window.location.search)) return
  // The statistics ask the browser for the page a visitor came from. When that was a personal page, they get no answer.
  if (personalUrl(document.referrer)) Object.defineProperty(document, 'referrer', { configurable: true, get: () => '' })
  document.documentElement.setAttribute('data-consent-applied', 'accepted')
  loadGTM(ids.gtmId || '')
  loadAdSense(ids.adsenseId || '')
}

/**
 * WL1: a step back or forward inside the site can reach a personal page while Google's code stands in the browser since the
 * page after it. The code would be told of the new address at that moment. This listener is there first: it holds the word back
 * and has the browser fetch the personal page anew, without that code. Called once, before anything is loaded.
 */
export function guardPersonalSteps(reload: () => void = () => window.location.reload()): () => void {
  const onStep = (e: Event) => {
    if (!thirdPartyLoaded() || !isPersonalAddress(window.location.search)) return
    e.stopImmediatePropagation()
    reload()
  }
  window.addEventListener('popstate', onStep, true)
  return () => window.removeEventListener('popstate', onStep, true)
}

/** FN1: tells Google's code that stands in this page to keep nothing more (its own consent signal), for the moments until the page can be loaded anew. */
export function denyGoogle(): void {
  if (typeof window === 'undefined') return
  const w = window as ConsentWindow
  w.dataLayer = w.dataLayer || []
  // Google reads this signal only from an arguments object, as its own snippet sends it.
  const signal = function () {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments)
  } as (...words: unknown[]) => void
  signal('consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
}

/** True when Google code was loaded into this page (it cannot be unloaded without a reload). */
export function thirdPartyLoaded(): boolean {
  if (typeof window === 'undefined') return false
  const w = window as ConsentWindow
  return !!(w.__gtm_loaded || w.__ads_loaded)
}

/**
 * How far to scroll the page down so a focused item sits `gap` px above the banner (WCAG 2.2 SC 2.4.11).
 * Never moves the item's top above `topLimit` (the bottom of the fixed header): an item taller than the
 * free area ends with its top just below the header. Returns 0 when the item is clear or nothing helps.
 */
export function focusScrollDelta(rect: { top: number; bottom: number }, bannerTop: number, topLimit: number, gap = 8): number {
  if (rect.bottom <= rect.top || rect.bottom <= bannerTop) return 0
  const room = rect.top - topLimit
  if (room <= 0) return 0
  return Math.ceil(Math.min(rect.bottom - bannerTop + gap, room))
}

/** True when the element or an ancestor is fixed or sticky: scrolling the page does not move it. */
export function isPinned(el: Element): boolean {
  for (let n: Element | null = el; n && n.nodeType === 1; n = n.parentElement) {
    const p = getComputedStyle(n).position
    if (p === 'fixed' || p === 'sticky') return true
  }
  return false
}

const GOOGLE_COOKIE = /^(_ga|_ga_.+|_gid|_gat.*|_gcl_.+|__gads|__gpi|__eoi)$/

/** Remove first-party Google analytics and ad cookies (on this host and its parent domain). */
export function clearGoogleCookies(): string[] {
  if (typeof window === 'undefined') return []
  let names: string[] = []
  try {
    names = document.cookie
      .split(';')
      .map((c) => c.split('=')[0].trim())
      .filter((n) => GOOGLE_COOKIE.test(n))
  } catch {
    return []
  }
  const host = window.location.hostname
  const parts = host.split('.')
  const domains = ['', host, parts.length > 2 ? '.' + parts.slice(-2).join('.') : '.' + host]
  for (const n of names) {
    for (const d of domains) {
      document.cookie = `${n}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d ? '; domain=' + d : ''}`
    }
  }
  return names
}
