// The figure of a chart, read from the text that stands on the screen (C6): "£4.2 million" is 4,200,000 pounds, "12.5%" is 12.5 per
// cent. The chart is drawn from this value, so that its shape can never say something else than its label. Pure.
export interface Figure { value: number; unit: string }

/** What stands behind a number and makes it larger: ONE table for the charts and for the comparison with the texts (film-facts.ts). */
export const NUMBER_TIMES: Readonly<Record<string, number>> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, b: 1e9, billion: 1e9, tn: 1e12, trillion: 1e12 }
const CURRENCY = '£|\\$|€|US\\$|(?:AU|A|CA|C|HK|NZ|S)\\$|ETB|Br|GBP|USD|EUR|birr'
const SHAPE = new RegExp(`^(${CURRENCY})?\\s?((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]+)?)\\s?(?:(k|thousand|mn|m|million|bn|b|billion|tn|trillion)\\b)?\\s?(%|per cent|percent|percentage points|points|x|times|[a-z]{2,20}(?: [a-z]{2,20})?)?$`, 'i')

/** The value and the unit of a figure, or null when the text is not one figure and nothing else. */
export function figureOf(text: unknown): Figure | null {
  const m = typeof text === 'string' ? SHAPE.exec(text.trim()) : null
  if (!m) return null
  const value = Number(m[2].replace(/,/g, '')) * (m[3] ? NUMBER_TIMES[m[3].toLowerCase()] : 1)
  if (!Number.isFinite(value)) return null
  const word = (m[4] ?? '').toLowerCase().replace(/^per ?cent$/, '%').replace(/^times$/, 'x')
  return { value, unit: `${(m[1] ?? '').toUpperCase()}|${word.replace(/s$/, '')}` }
}

/** The figures of a chart: every one readable, of one unit, at least one above zero; else what is wrong, in words. */
export function chartOf(texts: readonly unknown[]): { ok: true; values: number[] } | { ok: false; at: number; why: string } {
  const read = texts.map(figureOf), bad = read.findIndex(f => f === null)
  if (bad >= 0 && /^\s*(?:[-\u2212\u2013(]|minus\b)/i.test(String(texts[bad]))) return { ok: false, at: bad, why: 'is a figure below zero (a loss, for example), and a chart cannot show it; show it as one large figure instead (key_figure)' }
  if (bad >= 0) return { ok: false, at: bad, why: 'is not one figure and nothing else (like "£4.2 million", "12.5%" or "640")' }
  const all = read as Figure[], odd = all.findIndex(f => f.unit !== all[0].unit)
  if (odd >= 0) return { ok: false, at: odd, why: 'has another unit than the first one; a chart shows one kind of figure' }
  if (!all.some(f => f.value > 0)) return { ok: false, at: 0, why: 'is zero, like all the others; there is nothing to draw' }
  return { ok: true, values: all.map(f => f.value) }
}
