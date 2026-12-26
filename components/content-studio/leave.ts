// ONE rule for "this part holds work that leaving would lose" (MH3), used by every maker of the Studio.
// Pure: no React, no browser. A maker gives its own state; the Studio and the tool row only read the answer.

export interface HeldWork {
  /** The text in the paste box. */
  answer?: string
  /** A result has been checked and is not yet published, posted or copied out. */
  checked?: boolean
  /** A call that makes or saves something is running (never a plain lookup). */
  running?: boolean
}

/** True when leaving would lose something: a pasted answer, a checked result, or a call that is still running. */
export function holdsWork(s: HeldWork): boolean {
  return s.running === true || s.checked === true || (s.answer ?? '').trim() !== ''
}

/** A maker's `busy` value counts as running unless it is empty or a plain lookup ("finding"). */
export function isRunning(busy: string | null): boolean {
  return busy !== null && busy !== 'finding'
}
