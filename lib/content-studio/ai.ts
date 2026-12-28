// "Generate here": one request to the AI per call. The key is read and the
// client made inside the call (CLAUDE.md §5). Neither the prompt nor the
// answer is ever logged or reported.
import Anthropic from '@anthropic-ai/sdk'
import { reportServerError } from '@/lib/report-error'
import { whyOfError, type AiWhy } from '@/lib/ai-why'
import { AI_TIMEOUT_MS, STUDIO_MODEL } from './config'

/** `text` is empty only when the answer ran out of its room before its first word (`stopReason` is then `max_tokens`): every caller looks at the stop reason first. */
export type AiAnswer =
  | { ok: true; text: string; stopReason: string | null; inputTokens: number | null; outputTokens: number | null }
  // ML1: an answer that failed may still have been paid for (an empty text, or a refusal): its tokens come back, so the caller can
  // record the cost. `noKey` says that NO request was made at all; `why` is the known cause of any other failure.
  | { ok: false; noKey?: true; why?: AiWhy; inputTokens?: number | null; outputTokens?: number | null }

/** `model` is the writer's unless another is named (the quality checks name theirs: lib/content-studio/config.ts, CHECK_MODEL). */
export async function askAi(text: string, maxTokens: number, model: string = STUDIO_MODEL): Promise<AiAnswer> {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return { ok: false, noKey: true }
  try {
    const client = new Anthropic({ apiKey: key, timeout: AI_TIMEOUT_MS, maxRetries: 0 })
    const message = await client.messages.create({
      model,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: text }],
    })
    const answer = message.content.map(block => (block.type === 'text' ? block.text : '')).join('')
    // MW3: a refusal is no answer, whatever words stand before it; an answer whose thinking used all its room is a cut-off answer, not an empty one.
    const refused = message.stop_reason === 'refusal'
    if (refused || (answer.trim() === '' && message.stop_reason !== 'max_tokens')) {
      const nothing = new Error(refused ? 'refused answer' : 'empty answer')
      if (refused) reportServerError('admin content studio AI answer refused', nothing, { area: 'admin' })
      else reportServerError('admin content studio AI answer empty', nothing, { area: 'admin' })
      return { ok: false, why: refused ? 'refused' : 'empty', inputTokens: message.usage?.input_tokens ?? null, outputTokens: message.usage?.output_tokens ?? null }
    }
    return {
      ok: true,
      text: answer,
      stopReason: message.stop_reason ?? null,
      inputTokens: message.usage?.input_tokens ?? null,
      outputTokens: message.usage?.output_tokens ?? null,
    }
  } catch (error) {
    reportServerError('admin content studio AI call failed', error, { area: 'admin' })
    return { ok: false, why: whyOfError(error) }
  }
}
