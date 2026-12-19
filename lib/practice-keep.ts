// lib/practice-keep.ts — the exact words of the "Keep my results on this
// device" choice (D633), shared by the practice set and mock exam results.
// Approved with the pictures (D332).

export const KEEP_BUTTON_TEXT = 'Keep my results on this device'

/** The offer beside the button; review=true on practice sets that bring questions back. */
export function keepOfferText(review: boolean): string {
  return review
    ? 'Keep your results on this device? Your last score will show next time, and the questions you got wrong will come back for review over the next few weeks. They stay in this browser only; nothing is sent to us.'
    : 'Keep your results on this device? Your last result will show next time. It stays in this browser only; nothing is sent to us.'
}

/** After choosing on a mock exam. */
export const MOCK_KEPT_TEXT = 'Kept on this device.'
