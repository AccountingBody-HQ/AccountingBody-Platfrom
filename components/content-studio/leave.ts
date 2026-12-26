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

/** True when following a link would take this page away: it opens here (no other tab, no download; `_top` and `_parent` replace this page too), on the web, at another address than this one (a jump inside the page is not leaving). */
export function leavesPage(href: string, target: string, download: boolean, here: string): boolean {
  if (download || !['', '_self', '_top', '_parent'].includes(target)) return false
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

/** The line after a change of choice as it stands when the page is drawn (ML1): the 'kept' sentence only while the paste box still holds a text. */
export function droppedNow(dropped: Dropped, answer: string): Dropped {
  return dropped === null ? null : answer.trim() !== '' ? 'kept' : 'gone'
}

/** The words of a question that is not the page's usual one. */
export type AskWords = { text: string; go: string; /** The keeping button's own label. */ stay?: string; /** The "go" button deletes something for good. */ danger?: boolean; /** The id of the place that takes the focus after a CONFIRMED act, when the pressed control is off or gone. */ after?: string }
/** How a part asks the page's ONE question: what to do on "go", the pressed control, and its own words if it has any. */
export type Ask = (run: () => void, from?: HTMLElement | null, words?: AskWords) => void

/** True when the result on the page was MADE BY THE AI HERE (paid for, in no box): a press that would throw it away asks first (ML1; the MH4 report's first line). */
export function madeHere(checked: { door: string } | null): boolean {
  return checked !== null && checked.door === 'generate'
}

/** True when a result the AI made here was made for OTHER choices than the ones now chosen: it stays on the page and cannot be published until the choices are put back or a new one is made. */
export function isStale(checked: { door: string } | null, madeFor: string, now: string): boolean {
  return madeHere(checked) && madeFor !== now
}

/** True when the focus should be put back on the control that was pressed: it is still on the page and usable, and nothing else has taken the focus since the question left. */
export function focusGoesBack(from: { isConnected: boolean; disabled?: boolean } | null, active: unknown, body: unknown): boolean {
  return from !== null && from !== body && from.isConnected && from.disabled !== true && (active === null || active === body)
}

/** A maker's `busy` value counts as running unless it is empty or a plain lookup ("finding"). */
export function isRunning(busy: string | null): boolean {
  return busy !== null && busy !== 'finding'
}
