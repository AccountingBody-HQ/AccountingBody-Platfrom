'use client'
// The person-check widget (Cloudflare Turnstile) for a public form.
//
// Renders into its own container with Cloudflare's api.js, and waits for that script.
// SP1: the script comes with the first form that is drawn, once for the whole visit. SP2: the newsletter's small form
// stands at the foot of EVERY page, so there (`whenNear`) it comes only when somebody touches that form or moves into it
// with the keyboard or the mouse: a page that is only read makes no contact with Cloudflare. Every public form
// uses this component; none draws the widget by hand (GH2).
//
// `token()` gives the token for ONE submission. Pressed before Cloudflare has
// answered, it waits a few seconds for the answer, so nobody is refused for
// being quick; it gives '' when there is none. `reset()` drops the current token
// and asks the widget for a fresh one, because a token can be used only once.
// The widget is removed when the component unmounts.

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { personCheckSiteKey, tokenBox } from '@/lib/person-check'

declare global {
  interface Window {
    turnstile: {
      render: (container: string | HTMLElement, options: Record<string, unknown>) => string
      reset: (widgetId: string) => void
    }
  }
}

const SCRIPT_ID = 'cf-turnstile-script'
/** At most so often is the script asked for on one page (an ad blocker refuses it every time). */
const MOST_ASKS = 3
let asks = 0
let askedOn = ''
/** Asks for the script once. One that did not arrive is taken away and asked for again, five seconds later at the earliest. */
function bringScript(waited: number) {
  if (window.turnstile || document.getElementById(SCRIPT_ID) || asks >= MOST_ASKS || waited < asks * 5_000) return
  asks++
  const script = document.createElement('script')
  script.id = SCRIPT_ID
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
  script.async = true
  script.onerror = () => script.remove()
  document.head.appendChild(script)
}

/** How long the widget waits for its script. */
const SCRIPT_WAIT_MS = 120_000

export type PersonCheckHandle = { token: () => Promise<string>; reset: () => void }

type Props = {
  // The server's decision for the second site, where the screen has it.
  isEthioTax?: boolean
  // SP2: wait for somebody to come near the form before anything is asked of Cloudflare.
  whenNear?: boolean
}

/** What tells that somebody comes near a form: a finger, the mouse, the keyboard. */
const NEAR = ['pointerenter', 'pointerdown', 'focusin'] as const

function removeWidget(id: string) {
  if (!window.turnstile || !('remove' in window.turnstile)) return
  try {
    (window.turnstile as unknown as { remove: (id: string) => void }).remove(id)
  } catch (err) {
    console.warn('[turnstile] remove failed (non-fatal):', err)
  }
}

const PersonCheck = forwardRef<PersonCheckHandle, Props>(function PersonCheck({ isEthioTax, whenNear = false }, ref) {
  const container = useRef<HTMLDivElement | null>(null)
  const widgetId = useRef<string | null>(null)
  const [box] = useState(() => tokenBox())
  const isEthioTaxRef = useRef(isEthioTax)
  /** Begins the waiting for the script; asked again after it ended without one, it begins anew. */
  const begin = useRef<() => void>(() => {})

  useEffect(() => {
    isEthioTaxRef.current = isEthioTax
  })

  // Renders only when nothing is rendered yet and the script is ready.
  // Never throws: a failure is logged and left for the next attempt.
  function renderIfNeeded() {
    if (widgetId.current !== null) return
    if (!container.current || !window.turnstile) return
    try {
      widgetId.current = window.turnstile.render(container.current, {
        sitekey: personCheckSiteKey(document.cookie, isEthioTaxRef.current, {
          ethiotax: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
          ab: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY_AB,
        }),
        callback: (token: string) => box.take(token),
        'expired-callback': () => box.take(''),
        'error-callback': () => box.take(''),
      })
    } catch (err) {
      console.warn('[turnstile] render failed:', err)
    }
  }

  useImperativeHandle(ref, () => ({
    token() {
      begin.current()
      renderIfNeeded()
      return box.token()
    },
    reset() {
      if (!box.wasGiven()) return
      box.renewed()
      box.take('')
      const id = widgetId.current
      if (!id || !window.turnstile) {
        widgetId.current = null
        renderIfNeeded()
        return
      }
      try {
        window.turnstile.reset(id)
      } catch (err) {
        console.warn('[turnstile] reset failed; rendering again:', err)
        widgetId.current = null
        removeWidget(id)
        renderIfNeeded()
      }
    },
  }))

  // Waits for window.turnstile: every tenth of a second at first, every second later, for two minutes.
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    let cancelled = false, running = false

    begin.current = () => {
      if (cancelled || running || widgetId.current !== null) return
      running = true
      // A form on another page, or one drawn anew after the last refusal, may ask again; the second form of a page does not begin the count anew.
      if (askedOn !== window.location.pathname || (asks >= MOST_ASKS && !document.getElementById(SCRIPT_ID))) { asks = 0; askedOn = window.location.pathname }
      bringScript(0)
      const start = Date.now()

      const tryRender = () => {
        if (cancelled || widgetId.current !== null) return
        if (container.current && window.turnstile) {
          renderIfNeeded()
          return
        }
        const waited = Date.now() - start
        bringScript(waited)
        // All asks were refused: the waiting ends, and the next press on Send (or the next finger on the form) begins it anew.
        const refused = asks >= MOST_ASKS && waited > MOST_ASKS * 5_000 && !document.getElementById(SCRIPT_ID)
        if (waited < SCRIPT_WAIT_MS && !refused) timeoutId = setTimeout(tryRender, waited < 10_000 ? 100 : 1000)
        else running = false
      }
      tryRender()
    }

    const form = whenNear ? container.current?.closest('form') ?? null : null
    const near = () => begin.current()
    if (form) for (const sign of NEAR) form.addEventListener(sign, near)
    else begin.current()

    return () => {
      cancelled = true
      if (form) for (const sign of NEAR) form.removeEventListener(sign, near)
      if (timeoutId) clearTimeout(timeoutId)
      const id = widgetId.current
      widgetId.current = null
      if (id) removeWidget(id)
      box.take('')
    }
    // Runs once per mount; the refs above carry the latest props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div ref={container} />
})

export default PersonCheck
