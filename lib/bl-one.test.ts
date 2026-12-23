import { beforeEach, describe, expect, it, vi } from 'vitest'

// BL-1 (D458/D459): brand leak A5-26. On Accounting Body the EthioTax-only
// addresses forward permanently to Accounting Body's own nearest page; on
// EthioTax they render as before. Accounting Body's /get-help hub and its
// nine service pages carry Accounting Body's own title and description.

const PERMANENT = vi.hoisted(() => new Error('NEXT_PERMANENT_REDIRECT'))
const NOT_FOUND = vi.hoisted(() => new Error('NEXT_NOT_FOUND'))
const brand = vi.hoisted(() => ({ ethiotax: false }))
vi.mock('next/navigation', () => ({
  permanentRedirect: vi.fn(() => { throw PERMANENT }),
  notFound: vi.fn(() => { throw NOT_FOUND }),
}))
vi.mock('next/headers', () => ({
  headers: async () => ({
    get: (name: string) => (name === 'x-et-platform' && brand.ethiotax ? 'ethiotax' : null),
  }),
}))
vi.mock('@/lib/canonical', () => {
  const site = () => (brand.ethiotax ? 'https://ethiotax.com' : 'https://accountingbody.com')
  return {
    canonicalMetadata: async (path: string) => ({ alternates: { canonical: `${site()}${path}` }, openGraph: { url: `${site()}${path}` } }),
    ownerCanonical: (_owner: string, path: string) => ({ alternates: { canonical: `https://ethiotax.com${path}` }, openGraph: { url: `https://ethiotax.com${path}` } }),
  }
})

import { permanentRedirect } from 'next/navigation'
import { AB_FORWARDS, forwardOnAccountingBody, type EthioTaxOnlyPath } from './ab-forward'
import { services, allServices, abServiceMetadata, AB_SERVICE_DESCRIPTION_TAIL, AB_INTRODUCTION_DESCRIPTION_TAIL } from '@/app/get-help/_services-data'

type LayoutFn = (props: { children: React.ReactNode }) => Promise<unknown>
const LAYOUTS: Record<string, () => Promise<LayoutFn>> = {
  '/faq': async () => (await import('@/app/faq/layout')).default as LayoutFn,
  '/how-it-works': async () => (await import('@/app/how-it-works/layout')).default as LayoutFn,
  '/get-help/accounting-bookkeeping': async () => (await import('@/app/get-help/accounting-bookkeeping/layout')).default as LayoutFn,
  '/get-help/tax-filing-compliance': async () => (await import('@/app/get-help/tax-filing-compliance/layout')).default as LayoutFn,
  '/get-help/business-consulting': async () => (await import('@/app/get-help/business-consulting/layout')).default as LayoutFn,
  '/get-help/payroll-services': async () => (await import('@/app/get-help/payroll-services/layout')).default as LayoutFn,
  '/get-help/audit-assurance': async () => (await import('@/app/get-help/audit-assurance/layout')).default as LayoutFn,
  '/get-help/financial-planning-advisory': async () => (await import('@/app/get-help/financial-planning-advisory/layout')).default as LayoutFn,
}

const redirect = vi.mocked(permanentRedirect)
beforeEach(async () => {
  brand.ethiotax = false
  redirect.mockClear()
  vi.stubGlobal('React', await vi.importActual<typeof import('react')>('react'))
})

describe('the forward map (D458)', () => {
  it('holds exactly the nine approved forwards', () => {
    expect(AB_FORWARDS).toEqual({
      '/faq': '/about',
      '/how-it-works': '/get-help',
      '/about-ethiotax': '/about',
      '/get-help/accounting-bookkeeping': '/get-help/bookkeeping',
      '/get-help/tax-filing-compliance': '/get-help/tax-advice',
      '/get-help/business-consulting': '/get-help/business-advisory',
      '/get-help/payroll-services': '/get-help/payroll',
      '/get-help/audit-assurance': '/get-help/audit',
      '/get-help/financial-planning-advisory': '/get-help/financial-planning',
    })
  })

  it('sends every service forward to a live Accounting Body service page', () => {
    for (const [from, to] of Object.entries(AB_FORWARDS)) {
      if (!from.startsWith('/get-help/')) continue
      expect(Object.keys(services)).toContain(to.replace('/get-help/', ''))
    }
  })

  it.each(Object.keys(AB_FORWARDS) as EthioTaxOnlyPath[])('%s forwards on Accounting Body and not on EthioTax', async (path) => {
    await expect(forwardOnAccountingBody(path)).rejects.toBe(PERMANENT)
    expect(redirect).toHaveBeenCalledWith(AB_FORWARDS[path])
    redirect.mockClear()
    brand.ethiotax = true
    await expect(forwardOnAccountingBody(path)).resolves.toBeUndefined()
    expect(redirect).not.toHaveBeenCalled()
  })
})

describe('the EthioTax-only pages', () => {
  it.each(Object.keys(LAYOUTS))('%s: layout forwards on Accounting Body, renders its page on EthioTax', async (path) => {
    const Layout = await LAYOUTS[path]()
    await expect(Layout({ children: 'page' })).rejects.toBe(PERMANENT)
    expect(redirect).toHaveBeenCalledWith(AB_FORWARDS[path as EthioTaxOnlyPath])
    redirect.mockClear()
    brand.ethiotax = true
    const out = (await Layout({ children: 'page' })) as { props: { children: unknown } }
    expect(out.props.children).toBe('page')
    expect(redirect).not.toHaveBeenCalled()
  })

  it('/about-ethiotax forwards to /about on Accounting Body (no more empty page) and renders on EthioTax', async () => {
    const Page = (await import('@/app/about-ethiotax/page')).default
    await expect(Page()).rejects.toBe(PERMANENT)
    expect(redirect).toHaveBeenCalledWith('/about')
    redirect.mockClear()
    brand.ethiotax = true
    expect(await Page()).not.toBeNull()
    expect(redirect).not.toHaveBeenCalled()
  })

  it('leaves the EthioTax wording of these pages unchanged', async () => {
    const faq = await import('@/app/faq/layout')
    expect(faq.metadata.alternates?.canonical).toBe('https://ethiotax.com/faq')
    const tax = await import('@/app/get-help/tax-filing-compliance/layout')
    expect(tax.metadata.alternates?.canonical).toBe('https://ethiotax.com/get-help/tax-filing-compliance')
  })
})

describe('Accounting Body titles and descriptions (D459)', () => {
  const EXPECTED: Record<string, string> = {
    'tax-advice': 'Tax Advice — Find a Professional | Accounting Body',
    bookkeeping: 'Bookkeeping — Find a Professional | Accounting Body',
    payroll: 'Payroll Services | Accounting Body',
    'financial-planning': 'Financial Planning — Find a Professional | Accounting Body',
    audit: 'Audit — Find a Professional | Accounting Body',
    'business-advisory': 'Business Advisory — Find a Professional | Accounting Body',
    'company-formation': 'Company Formation — Find a Professional | Accounting Body',
    vat: 'VAT & Sales Tax — Find a Professional | Accounting Body',
    'self-assessment': 'Self Assessment — Find a Professional | Accounting Body',
  }

  it('keeps the nine services and the side list in step', () => {
    expect(Object.keys(services)).toEqual(Object.keys(EXPECTED))
    expect(allServices.map((s) => s.slug)).toEqual(Object.keys(EXPECTED))
  })

  it('uses the approved description tail', () => {
    expect(AB_SERVICE_DESCRIPTION_TAIL).toBe("Managed by Accounting Body's network of verified specialists.")
    expect(abServiceMetadata('bookkeeping', 'https://accountingbody.com/get-help/bookkeeping')?.description)
      .toBe('Accurate books, real-time visibility, and no surprises at year end. A free introduction through Accounting Body. Your agreement is with the professional.')
    expect(AB_INTRODUCTION_DESCRIPTION_TAIL).toBe('A free introduction through Accounting Body. Your agreement is with the professional.')
    expect(abServiceMetadata('payroll', 'https://accountingbody.com/get-help/payroll')?.description)
      .toBe(`${services.payroll.tagline} ${AB_SERVICE_DESCRIPTION_TAIL}`)
    expect(abServiceMetadata('nope', 'u')).toBeNull()
  })

  it.each(Object.entries(EXPECTED))('/get-help/%s has its own title on Accounting Body only', async (slug, title) => {
    const { generateMetadata } = await import('@/app/get-help/[slug]/page')
    const meta = await generateMetadata({ params: Promise.resolve({ slug }) })
    expect(meta.title).toEqual({ absolute: title })
    expect(meta.description).toBe(`${services[slug].tagline} ${slug === 'payroll' ? AB_SERVICE_DESCRIPTION_TAIL : AB_INTRODUCTION_DESCRIPTION_TAIL}`)
    expect(meta.alternates?.canonical).toBe(`https://accountingbody.com/get-help/${slug}`)
    expect(meta.openGraph).toMatchObject({ title, siteName: 'Accounting Body', url: `https://accountingbody.com/get-help/${slug}` })
    brand.ethiotax = true
    const et = await generateMetadata({ params: Promise.resolve({ slug }) })
    expect(et.title).toBeUndefined()
    expect(et.description).toBeUndefined()
  })

  it('an unknown slug keeps only its canonical address', async () => {
    const { generateMetadata } = await import('@/app/get-help/[slug]/page')
    const meta = await generateMetadata({ params: Promise.resolve({ slug: 'unknown' }) })
    expect(meta.title).toBeUndefined()
    expect(meta.alternates?.canonical).toBe('https://accountingbody.com/get-help/unknown')
  })

  it('company formation: Accounting Body title on AB, EthioTax wording kept on EthioTax', async () => {
    const { generateMetadata } = await import('@/app/get-help/company-formation/page')
    const ab = await generateMetadata()
    expect(ab.title).toEqual({ absolute: 'Company Formation — Find a Professional | Accounting Body' })
    expect(JSON.stringify(ab)).not.toContain('EthioTax')
    brand.ethiotax = true
    const et = await generateMetadata()
    expect(et.title).toBe('Company Formation | EthioTax')
    expect(et.alternates?.canonical).toBe('https://ethiotax.com/get-help/company-formation')
  })

  it('/get-help hub: Accounting Body wording on AB, EthioTax wording kept on EthioTax', async () => {
    const { generateMetadata } = await import('@/app/get-help/page')
    const ab = await generateMetadata()
    expect(ab.title).toEqual({ absolute: 'Find an Accountant, Tax Adviser or Auditor | Accounting Body' })
    expect(ab.description).toBe('Ask Accounting Body for a free introduction to an independent accountant, tax adviser, auditor or business adviser. Payroll is delivered by us.')
    expect(ab.openGraph).toMatchObject({ siteName: 'Accounting Body', url: 'https://accountingbody.com/get-help' })
    expect(JSON.stringify(ab)).not.toContain('EthioTax')
    brand.ethiotax = true
    const et = await generateMetadata()
    expect(et.title).toEqual({ absolute: 'Get Help | EthioTax Professional Services' })
    expect(et.openGraph).toMatchObject({ siteName: 'EthioTax', url: 'https://ethiotax.com/get-help' })
  })
})
