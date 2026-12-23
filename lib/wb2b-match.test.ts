// lib/wb2b-match.test.ts — batch 2b of the wording release (D882, D884, D888 F, D892 to D896).
// (1) Requests for the company's own services (payroll, company formation) are
// delivered by the company: the admin suggests no network member for them.
// (2) The pages that describe the company, and the two home pages, keep the
// expressions the operating rules ban off: professional work is introduction only.
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { MATCH_WORDS, OWN_SERVICES, isOwnService, specialismsFor } from '@/lib/network-match'

describe('own services suggest no member', () => {
  it.each(['Payroll', 'Payroll Services', 'Company Formation', ' Payroll '])('%s is an own service', (name) => {
    expect(isOwnService(name)).toBe(true)
  })
  it('the list of own services starts with the three request names, with the admin line (the full list: lib/wb2c-one.test.ts)', () => {
    expect(OWN_SERVICES.slice(0, 3)).toEqual(['Payroll', 'Payroll Services', 'Company Formation'])
    expect(MATCH_WORDS.own).toBe('Our own service: delivered by the company. No member is suggested.')
  })
  it.each(['Bookkeeping', 'Tax Advice', 'Tax Filing & Compliance', 'Audit', '', null, 7, undefined])('%s is not an own service', (v) => {
    expect(isOwnService(v)).toBe(false)
  })
  it('the members table itself is unchanged', () => {
    expect(specialismsFor('Payroll')).toEqual(['Payroll'])
  })
})

const BANNED = /we deliver accounting|managed professional services|fully managed service|managed services platform|services firm|our team of specialists|we manage|manages\b|we handle|handled\b|our clients|on your behalf|end[- ]to[- ]end|guaranteed? standard|quality[- ]check|quality checked|quality assurance|fixed-fee|fixed fee|response guarantee|proposal guarantee|you deal with us|free quote|within 24 hours|72 hours|verified accounting professionals|vetted/i
const ABOUT_US = [
  'app/how-it-works/page.tsx', 'app/how-it-works/layout.tsx', 'app/faq/page.tsx', 'app/faq/layout.tsx',
  'app/about-ethiotax/page.tsx', 'app/about-ethiotax/layout.tsx', 'app/about/page.tsx',
]

describe('batch 2b wording: the pages that describe the company', () => {
  it.each(ABOUT_US)('%s holds no banned expression', (file) => {
    const hits = readFileSync(file, 'utf8').split('\n')
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => BANNED.test(line))
      .map(({ line, n }) => `${n}: ${line.trim().slice(0, 80)}`)
    expect(hits).toEqual([])
  })
  it.each(['app/how-it-works/page.tsx', 'app/faq/page.tsx', 'app/about-ethiotax/page.tsx'])('%s states the model in its small print', (file) => {
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('EthioTax introduces you to independent professionals. We do not provide accountancy, audit, tax or other professional advice or services')
    expect(text).toContain('Payroll, Employer of Record and company formation in Ethiopia are separate services that we deliver ourselves, through our own entity there, under a signed agreement.')
    expect(text).not.toContain('All professional work, filings and regulatory submissions are prepared')
  })
  it('the EthioTax FAQ says the company files no tax return and gives no tax advice', () => {
    const faq = readFileSync('app/faq/page.tsx', 'utf8')
    expect(faq).toContain('EthioTax does not prepare or file tax returns.')
    expect(faq).toContain('We do not give tax advice.')
    expect(faq).not.toContain('Ministry of Revenues')
  })
})

describe('batch 2b wording: the home pages and the site-wide lines', () => {
  // code comments are not page text
  const home = readFileSync('app/page.tsx', 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\{\/\*)/.test(line)).join('\n')
  it.each(['A managed service', 'free quote', 'Quality Checked', 'Client Stories', 'What our clients say', 'Any jurisdiction', 'any country', 'Verified Professionals Only', 'Every Deliverable Reviewed', 'Response Guarantee', 'Fixed-Fee Proposal', 'Expert services.', 'Get expert help', 'Professional Services', 'UK PAYE', 'one firm, every border'])('the home page no longer says "%s"', (old) => {
    expect(home).not.toContain(old)
  })
  it('the home pages say we introduce, and name our own services', () => {
    expect(home).toContain('We introduce you to an independent accountant, tax adviser, auditor or business adviser. The introduction is free, and your agreement is with the professional.')
    expect(home).toContain('Payroll, Employer of Record and company set-up, all over the world. You deal with us directly, and we run them in-country, through our own entity.')
    expect(home).toContain('Delivered by us in Ethiopia, through our own entity there: payroll, Employer of Record and company formation.')
  })
  it('menus, footer and descriptions carry no old promise', () => {
    for (const file of ['components/layout/nav-data.ts', 'components/layout/Footer.tsx', 'app/layout.tsx', 'lib/llms-txt.ts', 'app/contact/page.tsx']) {
      const text = readFileSync(file, 'utf8')
      for (const old of ['within 24 hours', 'Free Quote', 'fully managed service', 'Managed professional services', 'Expert accounting and tax services', 'Professional accounting, tax and business consulting services', 'submit a service brief for tax']) {
        expect(text.toLowerCase(), `${file}: ${old}`).not.toContain(old.toLowerCase())
      }
    }
    const nav = readFileSync('components/layout/Navigation.tsx', 'utf8')
    expect(nav).not.toContain('vetted expert')
    expect(nav).not.toContain('Payroll Advisory')
    expect(nav).toContain("label: 'Payroll Set-up Support',            href: '/global-payroll/payroll-advisory'")
  })
  it('the small print names all three own services wherever it stands', () => {
    for (const file of ['app/get-help/page.tsx', 'app/get-help/tax-filing-compliance/page.tsx', 'app/get-help/audit-assurance/page.tsx']) {
      expect(readFileSync(file, 'utf8')).not.toContain('under our own payroll terms')
    }
    expect(readFileSync('app/get-help/page.tsx', 'utf8')).toContain('Payroll, Employer of Record and company set-up are separate services that we deliver ourselves, in-country, through our own entity, under a signed agreement.')
  })
})
