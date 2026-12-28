// The "up to" cost shown next to "Generate here": every step's input (three
// characters counted as a token) plus the full output allowance, rounded up to the cent.
import { CHARS_PER_TOKEN_ESTIMATE, CHECK_PRICE_INPUT_USD_PER_MTOK, CHECK_PRICE_OUTPUT_USD_PER_MTOK, PRICE_INPUT_USD_PER_MTOK, PRICE_OUTPUT_USD_PER_MTOK } from './config'

/** What a model costs, in US dollars a million tokens in and out. */
export interface ModelPrices { input: number; output: number }
export const WRITER_PRICES: ModelPrices = { input: PRICE_INPUT_USD_PER_MTOK, output: PRICE_OUTPUT_USD_PER_MTOK }
/** The checking model's own (release B4): a check is never costed at the writer's rate, nor a lesson at the checker's. */
export const CHECK_PRICES: ModelPrices = { input: CHECK_PRICE_INPUT_USD_PER_MTOK, output: CHECK_PRICE_OUTPUT_USD_PER_MTOK }

/** Room in a later step's prompt for the list of earlier questions. */
export const LATER_STEP_EXTRA_CHARS = 4000

export function estimateUsd(stepInputChars: number[], maxOutputTokens: number, prices: ModelPrices = WRITER_PRICES): number {
  // In millionths of a dollar: whole numbers, so no rounding drift.
  let micro = 0
  for (const chars of stepInputChars) {
    micro += Math.ceil(Math.max(0, chars) / CHARS_PER_TOKEN_ESTIMATE) * prices.input + maxOutputTokens * prices.output
  }
  return Math.ceil(micro / 10000) / 100
}

/** The input sizes of the steps of a set whose first prompt has this many characters. */
export function stepInputSizes(firstChars: number, steps: number): number[] {
  return Array.from({ length: Math.max(0, steps) }, (_, i) => (i === 0 ? firstChars : firstChars + LATER_STEP_EXTRA_CHARS))
}

export function formatUsd(x: number): string {
  return `$${x.toFixed(2)}`
}
