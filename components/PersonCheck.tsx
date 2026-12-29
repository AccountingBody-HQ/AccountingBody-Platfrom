'use client'
// The person-check widget (Cloudflare Turnstile) for a public form.
//
// Renders into its own container with the api.js script that the root layout
// loads once for the whole site, and waits for that script. Every public form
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
