import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isExplainerHref } from './QuizRenderer'

// E4b-3 (D401): after submitting, a question with a published explainer shows
// "Read the full explanation →" (a new tab, so the results stay). Only an
// explainer address of this site is linked.
describe('the quiz link to a question explainer (E4b-3)', () => {
  it('accepts only an explainer page address of this site', () => {
    expect(isExplainerHref('/practice-questions/accruals-practice-questions/explained/how-to-record-an-accrual')).toBe(true)
    for (const bad of [undefined, '', 'https://evil.example/practice-questions/a/explained/b', '//evil.example/x', '/practice-questions/a/explained/', '/practice-questions/a/explained/B', '/practice-questions/a/b/explained/c', 'javascript:alert(1)', 42]) {
      expect([bad, isExplainerHref(bad)]).toEqual([bad, false])
    }
  })

  it('the link shows only after submitting, opens a new tab safely, and tells screen readers its question and the new tab', () => {
    const src = readFileSync('components/QuizRenderer.tsx', 'utf8')
    const at = src.indexOf('Read the full explanation')
    expect(at).toBeGreaterThan(-1)
    const block = src.slice(src.lastIndexOf('{submitted && isExplainerHref(q.explainer_href) && (', at), at + 200)
    expect(block).toContain('{submitted && isExplainerHref(q.explainer_href) && (')
    expect(block).toContain('target="_blank" rel="noopener"')
    expect(block).toContain('<span aria-hidden="true">→</span><span className="sr-only"> of question {index + 1} (opens in a new tab)</span>')
    expect(src.split('Read the full explanation').length).toBe(2)
  })
})
