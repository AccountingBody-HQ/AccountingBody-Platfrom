import { describe, expect, it } from 'vitest'
import * as config from './config'
import { estimateUsd, formatUsd, stepInputSizes } from './cost'

describe('the settings', () => {
  it('are the agreed values', () => {
    expect(config).toMatchObject({
      STUDIO_MODEL: 'claude-sonnet-5-6',
      OUTSIDE_AI_MODEL: 'outside-ai',
      MAX_OUTPUT_TOKENS_QUESTIONS: 24000,
      MAX_OUTPUT_TOKENS_REVIEW: 8000,
      MAX_OUTPUT_TOKENS_DOCUMENT: 24000,
      MAX_OUTPUT_TOKENS_EXPLAINER: 8000,
      MAX_OUTPUT_TOKENS_SCRIPT: 20000,
      MAX_OUTPUT_TOKENS_SOCIAL: 4000,
      CHARS_PER_TOKEN_ESTIMATE: 3,
      AI_TIMEOUT_MS: 270000,
      PRICE_INPUT_USD_PER_MTOK: 2,
      PRICE_OUTPUT_USD_PER_MTOK: 10,
      PLAN_PAGE_SIZE: 10,
      MAX_ANSWER_CHARS: 300000,
      MAX_STEPS: 3,
    })
  })
})

describe('estimateUsd', () => {
  it('adds every step input and the full output allowance', () => {
    // Three characters a token (the newer model counts more tokens for the same words; never under-stated).
    // 40,000 chars = 13,334 tokens x $2 = $0.026668; 24,000 x $10 = $0.24: $0.266668, rounded up.
    expect(estimateUsd([40000], 24000)).toBe(0.27)
    // Second step: 14,667 tokens x $2 + $0.24 = $0.269334; together $0.536002, rounded up.
    expect(estimateUsd([40000, 44000], 24000)).toBe(0.54)
  })

  it('rounds up to the cent', () => {
    // 3 chars = 1 token = $0.000002; 1 output token = $0.00001.
    expect(estimateUsd([3], 1)).toBe(0.01)
    expect(estimateUsd([], 0)).toBe(0)
    // 0.30 exactly stays 0.30: 20,000 x $10 + 50,000 x $2 = 0.2 + 0.1.
    expect(estimateUsd([150000], 20000)).toBe(0.3)
  })

  it('counts part tokens as whole tokens', () => {
    expect(estimateUsd([4], 0)).toBe(0.01)
    // 15,000,000 chars = 5,000,000 tokens = $10.00 exactly; one character more is one token more.
    expect(estimateUsd([15000000], 0)).toBe(10)
    expect(estimateUsd([15000001], 0)).toBe(10.01)
  })
})

describe('stepInputSizes and formatUsd', () => {
  it('gives later steps 4,000 more characters', () => {
    expect(stepInputSizes(1000, 1)).toEqual([1000])
    expect(stepInputSizes(1000, 2)).toEqual([1000, 5000])
    expect(stepInputSizes(1000, 0)).toEqual([])
  })

  it('writes dollars with two decimals', () => {
    expect(formatUsd(0.42)).toBe('$0.42')
    expect(formatUsd(1)).toBe('$1.00')
    expect(formatUsd(0.4)).toBe('$0.40')
    expect(formatUsd(12.5)).toBe('$12.50')
  })
})
