// SR-1 (D588): the browser Back button returns at once to where the visitor was, on every page — so nothing makes the
// whole page scroll smoothly (that animated the browser's own scroll restore from the top); and the call-to-action
// buttons of About EthioTax, FAQ and How it works give hover feedback.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('SR-1 Back returns to the same place', () => {
  it('the root <html> has no smooth-scroll class', () => {
    const layout = read('app/layout.tsx')
    expect(layout).toContain(`<html lang="en-GB" data-brand={isEthioTax ? 'ethiotax' : undefined} suppressHydrationWarning>`)
    const cls = ['scroll', 'smooth'].join('-') // spelled in parts, so Tailwind does not generate the utility from this file
    expect(layout).not.toContain(cls)
  })
  it('no global style sets smooth scrolling', () => {
    const css = read('app/globals.css')
    expect(css).not.toMatch(/scroll-behavior:\s*smooth\s*;/)
    expect(css).not.toContain(['scroll', 'smooth'].join('-'))
  })
})

describe('SR-1 call-to-action buttons give hover feedback', () => {
  for (const f of ['app/about-ethiotax/page.tsx', 'app/faq/page.tsx', 'app/how-it-works/page.tsx']) {
    it(f, () => {
      const s = read(f)
      const buttons = s.match(/<a href="[^"]+" className="inline-flex items-center justify-center h-\[52px\][^"]*"/g) ?? []
      expect(buttons).toHaveLength(4)
      for (const b of buttons) expect(b, b).toMatch(/ hover:(opacity-90|bg-white\/10|bg-\[#1A4731\]\/5)"$/)
      expect(s.match(/ hover:opacity-90"/g)).toHaveLength(2)
      expect(s.match(/ hover:bg-white\/10"/g)).toHaveLength(1)
      expect(s.match(/ hover:bg-\[#1A4731\]\/5"/g)).toHaveLength(1)
    })
  }
})
