'use client'
import { useEffect, useReducer } from 'react'

// A page that has arrived is shown (PA5). Next 15.5 carries a React that sometimes loses the sign that a new page is ready: the
// answer is there, and the old page stays until something else changes (react/react 37830, vercel/next.js 98305; repaired in Next 16
// only). Any small change anywhere wakes it, so this part, which shows nothing, changes itself just after every page answer.
// The site is built by Next 16 since N16B; this part was kept on purpose then, and is taken out only after the press-all walk has
// measured that no move is lost without it.
// It reads only the addresses of this page's own requests, keeps nothing and sends nothing.
export const WAKE_AFTER_MS = [30, 300, 1500]
export const isPageAnswer = (address: string): boolean => /[?&]_rsc=/.test(address)

/** Calls `wake` after every page answer. Gives back what stops it. */
export function afterPageAnswers(wake: () => void): (() => void) | undefined {
  if (typeof PerformanceObserver === 'undefined') return
  let timers: ReturnType<typeof setTimeout>[] = []
  const seen = new PerformanceObserver(list => {
    if (!list.getEntries().some(e => isPageAnswer(e.name))) return
    timers.forEach(clearTimeout)
    timers = WAKE_AFTER_MS.map(ms => setTimeout(wake, ms))
  })
  seen.observe({ type: 'resource' })
  return () => { seen.disconnect(); timers.forEach(clearTimeout) }
}

export default function NavigationWatch() {
  const [, wake] = useReducer((n: number) => n + 1, 0)
  useEffect(() => afterPageAnswers(wake), [])
  return null
}
