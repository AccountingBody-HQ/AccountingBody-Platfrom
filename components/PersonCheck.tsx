'use client'
// The person-check widget (Cloudflare Turnstile) for a public form.
//
// Renders into its own container with Cloudflare's api.js, and waits for that script.
// SP1: the script comes with the first form that is drawn, once for the whole visit, and
// not with every page: a page that is only read makes no contact with Cloudflare. Every public form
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
}

function removeWidget(id: string) {
  if (!window.turnstile || !('remove' in window.turnstile)) return
  try {
    (window.turnstile as unknown as { remove: (id: string) => void }).remove(id)
  } catch (err) {
    console.warn('[turnstile] remove failed (non-fatal):', err)
  }
}

const PersonCheck = forwardRef<PersonCheckHandle, Props>(function PersonCheck({ isEthioTax }, ref) {
  const container = useRef<HTMLDivElement | null>(null)
  const widgetId = useRef<string | null>(null)
  const [box] = useState(() => tokenBox())
  const isEthioTaxRef = useRef(isEthioTax)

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
    // A form on another page, or one drawn anew after the last refusal, may ask again; the second form of a page does not begin the count anew.
    if (askedOn !== window.location.pathname || (asks >= MOST_ASKS && !document.getElementById(SCRIPT_ID))) { asks = 0; askedOn = window.location.pathname }
    bringScript(0)
    const start = Date.now()
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    let cancelled = false

    const tryRender = () => {
      if (cancelled || widgetId.current !== null) return
      if (container.current && window.turnstile) {
        renderIfNeeded()
        return
      }
      const waited = Date.now() - start
      bringScript(waited)
      if (waited < SCRIPT_WAIT_MS) timeoutId = setTimeout(tryRender, waited < 10_000 ? 100 : 1000)
    }
    tryRender()

    return () => {
      cancelled = true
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
