// The text of a social post: one request, asked the way every request of the Studio is asked (its time limit, no
// repeat, its text blocks joined). A cut-off post is refused: it would read as if it were whole. A sentence that says how
// the post was written is left out.
import { because } from '@/lib/ai-why'
import { withoutMadeWithAi } from '@/lib/content-engine/packs/made-with-ai'
import { askAi } from './ai'
import { MAX_OUTPUT_TOKENS_SOCIAL } from './config'
import { WORDING } from './wording'

/** Why there is no text, in the Studio's words. */
export class NoPost extends Error {}

export async function askForPost(prompt: string): Promise<string> {
  const answer = await askAi(prompt, MAX_OUTPUT_TOKENS_SOCIAL)
  if (!answer.ok) throw new NoPost(answer.noKey ? WORDING.aiNoKey : because(WORDING.aiFailed, answer.why))
  if (answer.stopReason === 'max_tokens') throw new NoPost(WORDING.aiCutOff)
  return withoutMadeWithAi(answer.text.trim())
}
