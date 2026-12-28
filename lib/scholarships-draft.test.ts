import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ calls: [] as { messages: unknown[] }[], answers: [] as { text: string; stop: string }[] }))
vi.mock('@/lib/report-error', () => ({ reportServerError: () => {} }))
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (params: { messages: unknown[] }) => {
        state.calls.push({ messages: [...params.messages] })
        const a = state.answers.shift() ?? { text: '', stop: 'end_turn' }
        return { content: [{ type: 'thinking', thinking: 'x', signature: 's' }, { type: 'text', text: a.text }], stop_reason: a.stop }
      },
    }
  },
}))
import { askDraft } from './scholarships-draft'

beforeEach(() => { state.calls = []; state.answers = []; vi.stubEnv('ANTHROPIC_API_KEY', 'test') })

describe('askDraft', () => {
  it('a paused turn is continued with the assistant\'s own content, thinking and all, and the texts are joined', async () => {
    state.answers = [{ text: '{"a":', stop: 'pause_turn' }, { text: '1}', stop: 'end_turn' }]
    expect(await askDraft('https://example.org/award', '2026-12-28')).toEqual({ ok: true, text: '{"a":1}' })
    expect(state.calls).toHaveLength(2)
    expect(state.calls[1].messages[1]).toEqual({ role: 'assistant', content: [{ type: 'thinking', thinking: 'x', signature: 's' }, { type: 'text', text: '{"a":' }] })
  })
  it('a cut-off answer is no draft, and says that it was cut off', async () => {
    state.answers = [{ text: '{"title": "Half', stop: 'max_tokens' }]
    expect(await askDraft('https://example.org/award', '2026-12-28')).toEqual({ ok: false, cut: true })
  })
  it('an answer still paused after the last continue is no whole answer either', async () => {
    state.answers = Array.from({ length: 3 }, () => ({ text: 'x', stop: 'pause_turn' }))
    expect(await askDraft('https://example.org/award', '2026-12-28')).toEqual({ ok: false, cut: true })
    expect(state.calls).toHaveLength(3)
  })
  it('a refused answer is no draft, whatever words stand before it', async () => {
    state.answers = [{ text: '{"title": "Whole"}', stop: 'refusal' }]
    expect(await askDraft('https://example.org/award', '2026-12-28')).toEqual({ ok: false })
    expect(state.calls).toHaveLength(1)
  })
  it('an empty answer is no draft', async () => {
    state.answers = [{ text: ' ', stop: 'end_turn' }]
    expect(await askDraft('https://example.org/award', '2026-12-28')).toEqual({ ok: false })
  })
})
