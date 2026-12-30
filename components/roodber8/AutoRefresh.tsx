'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// The page reads itself again every two minutes while somebody looks at it, and at once when they come back to it after
// that time. A tab nobody sees asks for nothing (PA1: a forgotten one read every message 2,880 times a day).
export default function AutoRefresh({ intervalMs = 120000 }: { intervalMs?: number }) {
  const router = useRouter()
  useEffect(() => {
    let last = Date.now()
    const look = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < intervalMs) return
      last = Date.now()
      router.refresh()
    }
    const timer = setInterval(look, Math.min(intervalMs, 15000))
    document.addEventListener('visibilitychange', look)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look) }
  }, [intervalMs, router])
  return null
}
