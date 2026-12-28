// The text of a social post: one request, asked the way every request of the Studio is asked (its time limit, no
// repeat, its text blocks joined). A cut-off post is refused: it would read as if it were whole.
import { because } from '@/lib/ai-why'
import { askAi } from './ai'
import { MAX_OUTPUT_TOKENS_SOCIAL } from './config'
import { WORDING } from './wording'

export async function askForPost(prompt: string): Promise<string> {
  const answer = await askAi(prompt, MAX_OUTPUT_TOKENS_SOCIAL)
  if (!answer.ok) throw new Error(answer.noKey ? WORDING.aiNoKey : because(WORDING.aiFailed, answer.why))
  if (answer.stopReason === 'max_tokens') throw new Error(WORDING.aiCutOff)
  return answer.text.trim()
}
