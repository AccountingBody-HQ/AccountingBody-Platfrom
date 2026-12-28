import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiAnswer } from './ai'
import { WORDING } from './wording'

const state = vi.hoisted(() => ({ asked: [] as unknown[][], answer: null as unknown }))
vi.mock('./ai', () => ({ askAi: async (...args: unknown[]) => { state.asked.push(args); return state.answer } }))
import { askForPost } from './social-caption'

const good = (over: Partial<Extract<AiAnswer, { ok: true }>> = {}): AiAnswer => ({ ok: true, text: '  A post.\n\n#Tax  ', stopReason: 'end_turn', inputTokens: 10, outputTokens: 5, ...over })
beforeEach(() => { state.asked = []; state.answer = good() })

describe('askForPost: the text of a social post', () => {
  it('asks once, as every other request of the Studio, with the social limit, and trims the text', async () => {
    expect(await askForPost('PROMPT')).toBe('A post.\n\n#Tax')
    expect(state.asked).toEqual([['PROMPT', 4000]])
  })
  it('a cut-off post is refused with its own sentence: it is never shown as if it were whole', async () => {
    state.answer = good({ stopReason: 'max_tokens' })
    await expect(askForPost('PROMPT')).rejects.toThrow(WORDING.aiCutOff)
  })
  it('no answer is refused with the Studio\'s sentence', async () => {
    state.answer = { ok: false }
    await expect(askForPost('PROMPT')).rejects.toThrow(WORDING.aiFailed)
  })
  it('a missing key says so: trying again would not help', async () => {
    state.answer = { ok: false, noKey: true }
    await expect(askForPost('PROMPT')).rejects.toThrow(WORDING.aiNoKey)
  })
  it('no sentence of a failed post names a button the social tab has not', () => {
    for (const text of [WORDING.aiFailed, WORDING.aiCutOff, WORDING.aiNoKey]) expect(text).not.toMatch(/Copy prompt/)
  })
  it('the route asks through it for both kinds of post, holds no client of its own and may take as long as the request may', () => {
    const file = execFileSync('git', ['ls-files', 'app/api/*/studio/post-social/route.ts'], { encoding: 'utf8' }).trim()
    const route = readFileSync(file, 'utf8')
    expect([route.split('return askForPost(prompt)').length - 1, route.includes('Anthropic'), route.includes('export const maxDuration = 300')]).toEqual([2, false, true])
  })
})
