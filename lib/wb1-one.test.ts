// lib/wb1-one.test.ts — the first wording release, batch 1 (D868, D869).
// Professional work is INTRODUCTION ONLY; payroll is delivered by the company.
// These tests keep the expressions the operating rules ban off the Get Help
// hub and the Audit and Financial Planning pages. Lines about recruitment and
// payroll are separate services with their own wording and are not judged here.
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { services, abServiceMetadata } from '@/app/get-help/_services-data'

const BANNED = /we deliver|what we deliver|delivers\b|we manage|manages\b|managed\b|oversee|we handle|handled\b|our clients|on your behalf|end[- ]to[- ]end|guaranteed? standard|quality[- ]check|quality checked|fixed-fee|response guarantee|you deal with us|free quote|within 24 hours|72 hours|frc registered/i
const OTHER_SERVICE = /placement|hiring|candidate|recruit|every step|job board|payroll|^\s*(\/\/|\{\/\*)/i
const PAGES = [
  'app/get-help/page.tsx',
  'app/get-help/audit-assurance/page.tsx',
  'app/get-help/audit-assurance/layout.tsx',
  'app/get-help/financial-planning-advisory/page.tsx',
  'app/get-help/financial-planning-advisory/layout.tsx',
]
const REGULATED = /retirement|pension entitlement|property investment|insurance and protection|portfolio|inheritance|remittance/i

describe('batch 1 wording: we introduce, we do not deliver professional work', () => {
  it.each(PAGES)('%s holds no banned expression outside recruitment and payroll lines', (file) => {
    const hits = readFileSync(file, 'utf8').split('\n')
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => BANNED.test(line) && !OTHER_SERVICE.test(line))
      .map(({ line, n }) => `${n}: ${line.trim().slice(0, 80)}`)
    expect(hits).toEqual([])
  })

  it('every page states the model in its own words', () => {
    for (const file of PAGES.filter((f) => f.endsWith('page.tsx'))) {
      const text = readFileSync(file, 'utf8')
      expect(text).toContain('introduces you to independent professionals')
      expect(text).toContain('may pay us a commission for the introduction')
    }
  })

  it('the EthioTax financial planning page offers no regulated financial advice', () => {
    const lines = readFileSync('app/get-help/financial-planning-advisory/page.tsx', 'utf8').split('\n')
      .filter((line) => REGULATED.test(line))
    expect(lines).toEqual([])
    expect(readFileSync('app/get-help/financial-planning-advisory/page.tsx', 'utf8'))
      .toContain('We do not introduce investment, pension or insurance advisers.')
  })

  it('payroll is the only delivered service in the Accounting Body list', () => {
    const delivered = Object.entries(services).filter(([, s]) => s.model === 'deliver').map(([slug]) => slug)
    expect(delivered).toEqual(['payroll'])
    expect(abServiceMetadata('payroll', 'u')?.title).toEqual({ absolute: 'Payroll Services | Accounting Body' })
    expect(abServiceMetadata('audit', 'u')?.title).toEqual({ absolute: `Audit ${String.fromCharCode(8212)} Find a Professional | Accounting Body` })
  })

  it.each(['audit', 'financial-planning'])('the Accounting Body %s entry holds no banned expression', (slug) => {
    const s = services[slug]
    const text = [s.tagline, s.intro, ...s.bullets, s.whoFor].join('\n')
    expect(text).not.toMatch(BANNED)
    expect(text).toContain('Accounting Body')
  })
})
