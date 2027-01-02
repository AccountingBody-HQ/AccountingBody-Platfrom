'use client'
// SP1: a link of the site that asks for its page in advance only when a visitor comes near it: the mouse over it, the keyboard
// on it, a finger on it. The framework's own link asks for every page whose link is on the screen: 113 to 153 requests for ONE
// opened page (measured on 2 January 2027), nearly all for pages nobody then opens, out of the visitor's data and ours. The
// page behind a link that is pressed still comes at once: it was asked for while the hand was on its way.
// Every public page and part of a page takes this one (lib/quiet-link.test.ts); the team's screens keep the framework's.
import Link from 'next/link'
import { useState, type ComponentProps } from 'react'

export default function QuietLink({ prefetch, onPointerEnter, onFocus, onTouchStart, ...rest }: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false)
  return (
    <Link
      {...rest}
      // A link that says "never" (it leads off the site, or a plain press does not go through the router) keeps its word.
      prefetch={prefetch === false || !near ? false : null}
      onPointerEnter={e => { setNear(true); onPointerEnter?.(e) }}
      onFocus={e => { setNear(true); onFocus?.(e) }}
      onTouchStart={e => { setNear(true); onTouchStart?.(e) }}
    />
  )
}
