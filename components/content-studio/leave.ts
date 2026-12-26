// ONE rule for "this part holds work that leaving would lose" (MH3), used by every maker of the Studio.
// Pure: no React, no browser. A maker gives its own state; the Studio and the tool row only read the answer.

export interface HeldWork {
  /** The text in the paste box. */
  answer?: string
  /** A checked result is on the page. The rule knows nothing more: each caller says `false` again when the result goes (published, posted, copied out, a new generation, a change of choice). */
  checked?: boolean
  /** A call that makes or saves something is running (never a plain lookup). */
  running?: boolean
}

/** True when leaving would lose something: a pasted answer, a checked result, or a call that is still running. */
export function holdsWork(s: HeldWork): boolean {
  return s.running === true || s.checked === true || (s.answer ?? '').trim() !== ''
}

/** True when following a link would take this page away: it opens here (no other tab, no download), on the web, at another address than this one (a jump inside the page is not leaving). */
export function leavesPage(href: string, target: string, download: boolean, here: string): boolean {
  if (download || (target !== '' && target !== '_self')) return false
  if (!/^https?:/i.test(href)) return false
  const bare = (address: string) => address.split('#')[0]
  return bare(href) !== bare(here)
}

/** Which line a change of choice leaves behind (MH4): none when no result was taken away; else whether a text in the paste box is kept. */
export type Dropped = null | 'kept' | 'gone'
export function droppedLine(hadResult: boolean, answer: string, before: Dropped = null): Dropped {
  if (!hadResult) return before
  return answer.trim() !== '' ? 'kept' : 'gone'
}

/** True when the focus should be put back on the control that was pressed: it is still on the page and usable, and nothing else has taken the focus since the question left. */
export function focusGoesBack(from: { isConnected: boolean; disabled?: boolean } | null, active: unknown, body: unknown): boolean {
  return from !== null && from !== body && from.isConnected && from.disabled !== true && (active === null || active === body)
}

/** A maker's `busy` value counts as running unless it is empty or a plain lookup ("finding"). */
export function isRunning(busy: string | null): boolean {
  return busy !== null && busy !== 'finding'
}
