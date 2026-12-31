'use client'
// FR2: the outer frame is drawn once, when a page is loaded. A link that leaves the team's area without a new load (the
// links of the "Page not found" page) would show a public page in the team's frame: no menu, no footer, no cookie
// question, and a form there could not be sent. So the first move out of the area loads the page anew, in its own frame.
// The area is known by where this frame was first drawn: no address stands in this file.
import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

/** The first part of an address, without the ending of the sign-in page: the same for the area and its sign-in. */
export const areaOf = (pathname: string): string => (pathname.split('/')[1] ?? '').replace(/-login$/, '')

export default function TeamFrameWatch() {
  const pathname = usePathname(), home = useRef<string | null>(null)
  useEffect(() => {
    if (home.current === null) { home.current = areaOf(pathname); return }
    if (areaOf(pathname) !== home.current) window.location.reload()
  }, [pathname])
  return null
}
