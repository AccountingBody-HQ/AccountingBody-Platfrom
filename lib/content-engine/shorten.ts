// The one shortening step (length fix, D417). When "Generate here" returns a
// note, guide or upgrade that fails ONLY because it is too long, the site asks
// the AI once more, with the same instructions and its own answer, to cut it
// to size. Nothing else about the answer may change.
import { blueprintFor } from './blueprints/index'
import type { CompiledPrompt, Scorecard } from './types'
import { aimFor, ceilingOf } from './word-limits'

/**
 * True when the scorecard fails only because the whole text is too long:
 * every problem is the total word count, and the count is above the range.
 * Warnings (such as a section over its own range) do not matter here.
 */
export function tooLongOnly(card: Scorecard, compiled: CompiledPrompt): boolean {
  if (card.ok || card.output === null) return false
  const errors = card.findings.filter(f => f.severity === 'error')
  if (errors.length === 0 || errors.some(f => f.check !== 'words.total')) return false
  let range: { min: number; max: number }
  try {
    range = blueprintFor(compiled.brief.contentType).blueprint.totalWords
  } catch {
    return false
  }
  return card.stats.words > range.max
}

/** The shortening prompt: the original instructions, the first answer and what to cut. */
export function shortenPromptText(compiled: CompiledPrompt, previousAnswer: string, words: number): string {
  const range = blueprintFor(compiled.brief.contentType).blueprint.totalWords
  return [
    'YOUR TASK NOW: SHORTEN YOUR ANSWER',
    `Your answer below has ${words} words. It must have ${range.min} to ${range.max} words in total; aim for about ${aimFor(range)}. More than ${ceilingOf(range)} words is refused.`,
    'Rewrite it so that every section is near the word count it aims for in the instructions. Keep exactly the same JSON fields, title, summary, key terms, sections and their order, every required block, the worked example with its figures and journal entries, and every fact. Cut repetition, extra examples and extra detail first. Add nothing new.',
    'Return only the shortened JSON object, with nothing before or after it.',
    '',
    'THE ORIGINAL INSTRUCTIONS:',
    compiled.text,
    '',
    'YOUR ANSWER TO SHORTEN:',
    previousAnswer,
  ].join('\n')
}
