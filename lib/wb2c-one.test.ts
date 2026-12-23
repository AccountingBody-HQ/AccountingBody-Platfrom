// WB-2c (owner rules D881, D882, D884; the follow-up round after WB-2b): the site-wide lines, the Contact page, the
// menus and the home page no longer describe a firm that does professional work, and every Global Payroll form name
// is one of the company's own services on the admin side.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { OWN_SERVICES, isOwnService } from '@/lib/network-match'

const read = (f: string) => readFileSync(f, 'utf8')

describe('WB-2c own services on the admin side', () => {
  it('the list holds the request names of every own-service form', () => {
    expect([...OWN_SERVICES]).toEqual(['Payroll', 'Payroll Services', 'Company Formation', 'Entity Setup & Registration', 'Payroll Set-up Support', 'Payroll Advisory', 'Global Payroll Management', 'Multi-Country Payroll', 'Payroll Compliance & Reporting', 'Employer of Record (EOR)'])
  })
  it('every name a Global Payroll form sends is an own service', () => {
    const src = read('app/global-payroll/[slug]/page.tsx')
    const names = Array.from(src.matchAll(/^\s+name: '([^']+)',$/gm)).map((m) => m[1])
    expect(names).toHaveLength(6)
    for (const n of names) expect(isOwnService(n), n).toBe(true)
  })
  it.each(['Bookkeeping', 'Tax Advice', 'Audit & Assurance', 'Accounting & Bookkeeping', 'Self Assessment', 'VAT'])('%s is still an introduction, not an own service', (n) => {
    expect(isOwnService(n)).toBe(false)
  })
})

describe('WB-2c site-wide lines', () => {
  it('the site descriptions and titles do not describe a firm', () => {
    const layout = read('app/layout.tsx')
    expect(layout).not.toContain('Professional accounting services')
    expect(layout).not.toContain('Business Consulting')
    expect(layout).toContain('and introductions to independent accountants and tax advisers.`')
    expect(layout.split("'EthioTax — Accounting, Tax & Finance for the Ethiopian Community'")).toHaveLength(4)
    for (const f of ['app/opengraph-image.tsx', 'app/ethiotax-og/opengraph-image.tsx']) {
      const og = read(f)
      for (const old of ['Professional Services', 'Expert Network', 'Business Consulting']) expect(og, f + ' ' + old).not.toContain(old)
      expect(og, f).toContain('Get Help · Study · Jobs')
    }
  })
  it('the Contact page and its form do not say professional services', () => {
    for (const f of ['app/contact/page.tsx', 'app/contact/ContactForm.tsx']) expect(read(f).toLowerCase(), f).not.toContain('professional services')
    expect(read('app/contact/page.tsx')).not.toContain('we reply within')
    expect(read('app/contact/ContactForm.tsx')).toContain("'Get Help Enquiry',")
  })
})

describe('WB-2c menus', () => {
  const nav = read('components/layout/Navigation.tsx')
  it('the Accounting Body Get Help menu keeps introductions and own services apart', () => {
    const a = nav.indexOf("title: 'Find a Professional',"); const b = nav.indexOf("title: 'Our Own Services',"); const c = nav.indexOf('cta: {', b)
    expect(a).toBeGreaterThan(0); expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b)
    const intro = nav.slice(a, b); const own = nav.slice(b, c)
    expect(Array.from(intro.matchAll(/href: '([^']+)'/g)).map((m) => m[1])).toEqual(['/get-help/tax-advice', '/get-help/bookkeeping', '/get-help/financial-planning', '/get-help/audit', '/get-help/business-advisory', '/get-help/vat', '/get-help/self-assessment'])
    expect(Array.from(own.matchAll(/href: '([^']+)'/g)).map((m) => m[1])).toEqual(['/get-help/payroll', '/get-help/company-formation'])
    expect(nav).not.toContain("title: 'More Services',\n        links: [\n          { label: 'Business Advisory'")
  })
  it('no menu line promises a result or a standard for a professional', () => {
    for (const old of ['we will find the right professional', 'Get Matched to an Expert', 'filed accurately', 'Register your limited company correctly']) expect(nav, old).not.toContain(old)
    const et = read('components/layout/nav-data.ts')
    for (const old of ['Accurate books', 'ETICPA-standard', 'Canadian and Ethiopian tax returns']) expect(et, old).not.toContain(old)
    expect(Array.from(et.matchAll(/description: 'Introductions to /g))).toHaveLength(5)
  })
})

describe('WB-2c the country pages (owner: option B, D903)', () => {
  it('the two own-service cards do not name the country', () => {
    const cp = read('app/countries/[slug]/page.tsx')
    expect(cp).toContain("text: 'Hire without setting up a company: we are the legal employer, in-country, through our own entity.'")
    expect(cp).toContain("text: 'Register and set up a company when you are ready for your own presence.'")
    expect(cp).not.toContain('Hire in ${where}')
    expect(cp).not.toContain('set up a company in ${where}')
  })
})

describe('WB-2c the EthioTax home page', () => {
  const home = read('app/page.tsx')
  it('the own-service card does not ask for an introduction', () => {
    expect(home).toContain("{'own' in service && service.own ? 'Ask about this service →' : 'Ask for an introduction →'}") // WB-3: a flag on the card, not its title
    expect(home.split('Ask for an introduction →')).toHaveLength(3) // the card ternary and the Accounting Body row's own button
    expect(home).toContain('Get help →')
  })
  it('the phone strip and the fact strip use the new words', () => {
    expect(home).not.toContain('Services · Study · Jobs</span>')
    expect(home.split('Get Help · Study · Jobs')).toHaveLength(3)
    expect(home).toContain("label: 'Registration Check', sublabel: 'Each professional confirms theirs to us'")
  })
})
