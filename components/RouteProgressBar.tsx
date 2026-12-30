'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { takeSessionFlag } from '@/lib/session-flag'

export default function RouteProgressBar() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [visible, setVisible] = useState(false)
  const [width, setWidth] = useState(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const started = useRef(false)
  const touchStart = useRef<{x: number, y: number} | null>(null)
  const safetyTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const clearAll = useCallback(() => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }, [])

  const completeBar = useCallback(() => {
    started.current = false
    clearAll()
    if (safetyTimeoutRef.current) {
      clearTimeout(safetyTimeoutRef.current)
      safetyTimeoutRef.current = undefined
    }
    setWidth(100)
    const hide = setTimeout(() => setVisible(false), 400)
    timers.current = [hide]
  }, [clearAll])

  const startBar = useCallback(() => {
    if (started.current) return
    started.current = true
    clearAll()
    setWidth(0)
    setVisible(true)
    const t1 = setTimeout(() => setWidth(40), 0)
    const t2 = setTimeout(() => setWidth(70), 300)
    const t3 = setTimeout(() => setWidth(85), 800)
    timers.current = [t1, t2, t3]
    // General safety net: if pathname/searchParams never change (e.g. a
    // target="_blank" link slips through, or navigation otherwise stalls),
    // force the bar to complete instead of sitting stuck indefinitely.
    if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current)
    safetyTimeoutRef.current = setTimeout(() => {
      if (started.current) completeBar()
    }, 8000)
  }, [clearAll, completeBar])

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a')
      if (!target) return
      const href = target.getAttribute('href')
      if (!href || href.startsWith('http') || href.startsWith('mailto') || href.startsWith('#')) return
      if (href === window.location.pathname + window.location.search) return
      if (target.target === '_blank') return
      startBar()
    }

    const onTouchStart = (e: TouchEvent) => {
      touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchStart.current) return
      const dx = Math.abs(e.changedTouches[0].clientX - touchStart.current.x)
      const dy = Math.abs(e.changedTouches[0].clientY - touchStart.current.y)
      touchStart.current = null
      // Only treat as a tap if finger barely moved
      if (dx > 10 || dy > 10) return
      const target = (e.target as HTMLElement).closest('a')
      if (!target) return
      const href = target.getAttribute('href')
      if (!href || href.startsWith('http') || href.startsWith('mailto') || href.startsWith('#')) return
      if (href === window.location.pathname + window.location.search) return
      if (target.target === '_blank') return
      startBar()
    }

    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('touchstart', onTouchStart, { passive: true })
    document.addEventListener('touchend', onTouchEnd)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchend', onTouchEnd)
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current)
    }
  }, [startBar])

  useEffect(() => {
    completeBar()
  }, [pathname, searchParams, completeBar])

  // ET language switch: resume bar after reload, hold until Google Translate finishes
  useEffect(() => {
    // A browser that blocks storage gives no flag (lib/session-flag.ts).
    if (!takeSessionFlag("et-lang-reload")) return
    started.current = false
    startBar()
    const interval = setInterval(() => {
      const translated =
        document.body.classList.contains("translated-ltr") ||
        document.body.classList.contains("translated-rtl") ||
        Boolean(document.querySelector(".goog-te-banner-frame"))
      if (translated) {
        clearInterval(interval)
        completeBar()
      }
    }, 200)
    const safety = setTimeout(() => {
      clearInterval(interval)
      completeBar()
    }, 5000)
    return () => {
      clearInterval(interval)
      clearTimeout(safety)
    }
  }, [completeBar, startBar])

  if (!visible) return null

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: `${width}%`,
        height: '3px',
        backgroundColor: '#C9982A',
        transition: width === 100 ? 'width 0.15s ease, opacity 0.3s ease' : 'width 0.4s ease',
        opacity: width === 100 ? 0 : 1,
        zIndex: 9999,
        pointerEvents: 'none',
      }}
    />
  )
}
