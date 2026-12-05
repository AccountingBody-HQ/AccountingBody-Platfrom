// The length fix (D417): the prompt names the length to aim for and the
// ceiling the gate enforces; an answer that fails ONLY because it is too long
// may be shortened once, with the same instructions and its own answer.
import { describe, expect, it } from 'vitest'
import { blueprintFor } from './blueprints/index'
import { compilePrompt, isCompiled } from './compiler'
import { ARTICLE_BRIEF, STUDY_NOTE_BRIEF } from './fixtures/briefs'
import { documentOutput, longDocumentOutput } from './fixtures/outputs'
import { runGate } from './gate'
import { shortenPromptText, tooLongOnly } from './shorten'
import type { Brief, CompiledPrompt } from './types'
import { FAR_OVER, FAR_UNDER, aimFor, ceilingOf } from './word-limits'

function compiled(brief: Brief): CompiledPrompt {
  const c = compilePrompt(brief)
  if (!isCompiled(c)) throw new Error('not compiled')
  return c
}

describe('word limits shared by the prompt and the gate (D417)', () => {
  it('names the middle and the ceiling of a range', () => {
    expect(aimFor({ min: 950, max: 1600 })).toBe(1280)
    expect(ceilingOf({ max: 1600 })).toBe(2000)
    expect(aimFor({ min: 80, max: 150 })).toBe(120)
    expect([FAR_UNDER, FAR_OVER]).toEqual([0.8, 1.25])
  })

  it('the study note prompt names the aim and the ceiling of the whole note and the aim of every section', () => {
    const c = compiled(STUDY_NOTE_BRIEF)
    const range = blueprintFor('study-note').blueprint.totalWords
    expect(c.text).toContain(`Total: ${range.min} to ${range.max} words; aim for about ${aimFor(range)}. More than ${ceilingOf(range)} words in total is refused`)
    for (const s of blueprintFor('study-note').blueprint.sections) {
      expect(c.text).toContain(`— ${s.minWords} to ${s.maxWords} words (aim for about ${aimFor({ min: s.minWords, max: s.maxWords })}); must include:`)
    }
  })
})

describe('tooLongOnly', () => {
  const c = compiled(STUDY_NOTE_BRIEF)
  const range = blueprintFor('study-note').blueprint.totalWords

  it('is false for an answer that passes', () => {
    const card = runGate(JSON.stringify(documentOutput(c)), c)
    expect(card.ok).toBe(true)
    expect(tooLongOnly(card, c)).toBe(false)
  })

  it('is true for an answer whose only problem is that it is far too long', () => {
    const card = runGate(JSON.stringify(longDocumentOutput(c, ceilingOf(range))), c)
    expect(card.ok).toBe(false)
    expect(card.stats.words).toBeGreaterThan(ceilingOf(range))
    expect(card.findings.filter(f => f.severity === 'error').map(f => f.check)).toEqual(['words.total'])
    expect(tooLongOnly(card, c)).toBe(true)
  })

  it('is false when anything else is wrong too', () => {
    const out = longDocumentOutput(c, ceilingOf(range))
    const broken = { ...out, document: { sections: out.document.sections.slice(1) } }
    const card = runGate(JSON.stringify(broken), c)
    expect(card.ok).toBe(false)
    expect(tooLongOnly(card, c)).toBe(false)
  })

  it('is false for an answer that is far too short', () => {
    const out = documentOutput(c)
    const short = { ...out, document: { sections: out.document.sections.map(s => ({ ...s, blocks: s.blocks.filter(b => b.type !== 'paragraph') })) } }
    const card = runGate(JSON.stringify(short), c)
    expect(card.stats.words).toBeLessThan(range.min)
    expect(tooLongOnly(card, c)).toBe(false)
  })

  it('is false for an answer that cannot be read', () => {
    expect(tooLongOnly(runGate('not json', c), c)).toBe(false)
  })
})

describe('shortenPromptText', () => {
  it('gives the count, the range, the aim and the ceiling, then the original instructions and the answer', () => {
    const c = compiled(ARTICLE_BRIEF)
    const range = blueprintFor('article').blueprint.totalWords
    const text = shortenPromptText(c, '{"previous":"answer"}', 2345)
    expect(text.startsWith('YOUR TASK NOW: SHORTEN YOUR ANSWER\n')).toBe(true)
    expect(text).toContain(`Your answer below has 2345 words. It must have ${range.min} to ${range.max} words in total; aim for about ${aimFor(range)}. More than ${ceilingOf(range)} words is refused.`)
    expect(text).toContain('Keep exactly the same JSON fields, title, summary, key terms, sections and their order')
    expect(text).toContain(`THE ORIGINAL INSTRUCTIONS:\n${c.text}\n`)
    expect(text.endsWith('YOUR ANSWER TO SHORTEN:\n{"previous":"answer"}')).toBe(true)
  })
})
