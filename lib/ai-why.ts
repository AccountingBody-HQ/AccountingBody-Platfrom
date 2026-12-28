// Why a request to the AI brought no answer, in one true sentence. Every tool's own sentence for "no answer" begins
// with NO_ANSWER; `because` puts the known cause in its place. Pure: nothing is read, logged or reported here.

/** refused: the AI declined; empty: it ended without a word; timeout: our own limit ended the wait; busy: the provider asks to come back later; account: its key or credit; notdone: the provider answered that it did not do it; error: no answer at all came back. */
export type AiWhy = 'refused' | 'empty' | 'timeout' | 'busy' | 'account' | 'notdone' | 'error'

export const NO_ANSWER = 'The AI gave no answer that could be used, or did not answer in time.'

export const AI_WHY: Record<AiWhy, string> = {
  refused: 'The AI declined to write this, and the same request may be declined again.',
  empty: 'The AI ended its answer without writing a word.',
  timeout: 'The AI did not answer in time.',
  busy: 'The AI provider is too busy to answer just now.',
  account: 'The AI provider did not accept the platform’s key, or the credit there has run out.',
  notdone: 'The AI provider answered that it could not do this request.',
  error: 'The request to the AI failed on its way.',
}

/** The money line of every "no answer" sentence, whatever follows it up to its full stop. */
const MAY_HAVE_CHARGED = / The provider may still have charged for the request[^.]*\./

export function because(sentence: string, why?: AiWhy): string {
  const said = why ? sentence.replace(NO_ANSWER, AI_WHY[why]) : sentence
  // A provider that was too busy, or that did not take the key, wrote nothing it could charge for.
  return why === 'busy' || why === 'account' ? said.replace(MAY_HAVE_CHARGED, '') : said
}

/** The cause of a request that threw. The provider's own words are looked at, never handed on. */
export function whyOfError(error: unknown): AiWhy {
  const { status, message } = (typeof error === 'object' && error !== null ? error : {}) as { status?: unknown; message?: unknown }
  const words = typeof message === 'string' ? message : ''
  if (typeof status !== 'number') return /timed out|timeout/i.test(words) ? 'timeout' : 'error'
  if (status === 401 || status === 402 || status === 403 || /credit balance/i.test(words)) return 'account'
  if (status === 429 || status === 503 || status === 529) return 'busy'
  return status === 408 || status === 504 ? 'timeout' : 'notdone'
}

/** What the next prompt is told after an answer that ran out of room before its first word: it was not too long, it never began. */
export const CUT_BEFORE_A_WORD_PROBLEM = 'An earlier try used all its room before the first word of the answer. Begin the answer at once, without working it out in writing first, and return the whole answer.'
/** Which of the two is said to the next prompt. */
export const cutProblem = (text: string, tooLong: string): string => (text.trim() === '' ? CUT_BEFORE_A_WORD_PROBLEM : tooLong)

/** An answer whose room was used up before its first word: the course tools stop there. Asking again by itself would be a request nobody pressed for. */
export const CUT_BEFORE_A_WORD = 'The AI used all its room before its first word, so there is no answer. The request was paid for, and it was not sent again by itself. Continue to ask once more, or show the prompt and paste an outside AI’s answer.'
