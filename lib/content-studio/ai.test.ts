import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  clients: [] as unknown[],
  calls: [] as unknown[],
  answer: null as unknown,
  throws: null as Error | null,
  reports: [] as unknown[][],
}))

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (params: unknown) => {
        state.calls.push(params)
        if (state.throws) throw state.throws
        return state.answer
      },
    }
    constructor(options: unknown) {
      state.clients.push(options)
    }
  },
}))
vi.mock('@/lib/report-error', () => ({ reportServerError: (...args: unknown[]) => state.reports.push(args) }))

import { askAi } from './ai'

const PROMPT = 'Invented prompt text that must never be reported.'

beforeEach(() => {
  state.clients = []
  state.calls = []
  state.reports = []
  state.throws = null
  state.answer = {
    content: [{ type: 'text', text: '{"a":' }, { type: 'thinking', thinking: 'x' }, { type: 'text', text: '1}' }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 10, output_tokens: 5 },
  }
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key-not-real')
})
afterEach(() => vi.unstubAllEnvs())

describe('askAi', () => {
  it('makes one call with the fixed model and one user message holding the text', async () => {
    const answer = await askAi(PROMPT, 12000)
    expect(answer).toEqual({ ok: true, text: '{"a":1}', stopReason: 'end_turn', inputTokens: 10, outputTokens: 5 })
    expect(state.calls).toEqual([{ model: 'claude-sonnet-5-6', max_tokens: 12000, messages: [{ role: 'user', content: PROMPT }] }])
    expect(state.clients).toEqual([{ apiKey: 'test-key-not-real', timeout: 270000, maxRetries: 0 }])
  })

  it('asks the model it is given, and the writer\'s when none is named', async () => {
    await askAi(PROMPT, 16000, 'claude-opus-5-6')
    await askAi(PROMPT, 4000)
    const calls = state.calls as { model: string; max_tokens: number; messages: unknown }[]
    expect(calls.map(c => [c.model, c.max_tokens])).toEqual([['claude-opus-5-6', 16000], ['claude-sonnet-5-6', 4000]])
    expect(calls[0].messages).toEqual([{ role: 'user', content: PROMPT }])
  })

  it('makes a new client for every call', async () => {
    await askAi(PROMPT, 4000)
    await askAi(PROMPT, 4000)
    expect(state.clients).toHaveLength(2)
  })

  it('makes no call without a key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    // ML1: `noKey` says that no request was made, so a caller that counts requests does not count this one.
    expect(await askAi(PROMPT, 4000)).toEqual({ ok: false, noKey: true })
    expect(state.clients).toHaveLength(0)
    expect(state.calls).toHaveLength(0)
  })

  it('answers not ok on an error or an empty answer, and never reports the text', async () => {
    state.throws = new Error('invented timeout')
    expect(await askAi(PROMPT, 4000)).toEqual({ ok: false, why: 'timeout' })
    state.throws = null
    state.answer = { content: [{ type: 'text', text: '  ' }], stop_reason: 'end_turn', usage: {} }
    expect(await askAi(PROMPT, 4000)).toEqual({ ok: false, why: 'empty', inputTokens: null, outputTokens: null })
    // ML1: an empty answer was still paid for: its tokens come back with it, and nothing else of it.
    state.answer = { content: [{ type: 'text', text: '' }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 3 } }
    expect(await askAi(PROMPT, 4000)).toEqual({ ok: false, why: 'empty', inputTokens: 900, outputTokens: 3 })
    expect(state.reports.map(r => [r[0], r[2]])).toEqual([
      ['admin content studio AI call failed', { area: 'admin' }],
      ['admin content studio AI answer empty', { area: 'admin' }],
      ['admin content studio AI answer empty', { area: 'admin' }],
    ])
    expect(JSON.stringify(state.reports.map(r => [r[0], String(r[1]), r[2]]))).not.toContain(PROMPT)
  })

  // FINDINGS NZZZZZZZN (2): the thinking may use all the room; that answer was cut off, it is no silence.
  it('an answer cut off before its first word is a cut-off answer, with its tokens, and is no failure to report', async () => {
    state.answer = { content: [{ type: 'thinking', thinking: 'x' }], stop_reason: 'max_tokens', usage: { input_tokens: 900, output_tokens: 4000 } }
    expect(await askAi(PROMPT, 4000)).toEqual({ ok: true, text: '', stopReason: 'max_tokens', inputTokens: 900, outputTokens: 4000 })
    expect(state.reports).toEqual([])
  })

  // FINDINGS NZZZZZZZN (3)
  it('a refusal is no answer, whatever words stand before it; it was paid for, and it is reported under its own label without a word of it', async () => {
    state.answer = { content: [{ type: 'text', text: 'Half a post, then' }], stop_reason: 'refusal', usage: { input_tokens: 900, output_tokens: 7 } }
    expect(await askAi(PROMPT, 4000)).toEqual({ ok: false, why: 'refused', inputTokens: 900, outputTokens: 7 })
    expect(state.reports.map(r => [r[0], String(r[1])])).toEqual([['admin content studio AI answer refused', 'Error: refused answer']])
  })
})
