// Word limits shared by the prompt and the gate (length fix, D417): the
// prompt names the same middle and the same ceiling the gate enforces, so the
// writer is told exactly where the hard limit is.

/** Below this share of the minimum the gate refuses the answer. */
export const FAR_UNDER = 0.8
/** Above this share of the maximum the gate refuses the answer. */
export const FAR_OVER = 1.25

/** The middle of a range, to the nearest ten words: the length the writer aims for. */
export function aimFor(range: { min: number; max: number }): number {
  return Math.round((range.min + range.max) / 20) * 10
}

/** The most words the gate accepts for a range (more is refused). */
export function ceilingOf(range: { max: number }): number {
  return Math.floor(range.max * FAR_OVER)
}
