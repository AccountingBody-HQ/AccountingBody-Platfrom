// app/get-help/_services-data.ts — Accounting Body's own service pages
// (/get-help/<slug>): their words, shared by the page (client) and its
// title/description (server). Moved unchanged out of _service-page-client.tsx
// so the server can read the names and taglines (BL-1, D458/D459).
import type { Metadata } from 'next'

export const services: Record<string, {
  name: string
  tagline: string
  intro: string
  bullets: string[]
  whoFor: string
  // 'deliver' = our own service (payroll); every other service is an introduction.
  model?: 'deliver'
}> = {
  'tax-advice': {
    name: 'Tax Advice',
    tagline: 'An introduction to a tax adviser for your personal or business tax.',
    intro: 'Tax is one of the most complex areas of managing a business or personal finances. Whether you are a sole trader, a company director, a landlord, or an individual with several sources of income, getting your tax right matters. Accounting Body does not give tax advice. We introduce you to an independent tax adviser, and your agreement is with them.',
    bullets: [
      'Personal and business tax return preparation and submission',
      'Tax authority correspondence and enquiry handling',
      'Tax planning to legally minimise your liability',
      'Capital gains tax advice on property and investments',
      'Corporate tax computation and filing',
      'Contractor and freelancer tax status reviews',
    ],
    whoFor: 'For self-employed individuals, company directors, landlords, investors, and anyone who wants a professional to deal with their tax affairs.',
  },
  'bookkeeping': {
    name: 'Bookkeeping',
    tagline: 'An introduction to a bookkeeper for accurate, up-to-date books.',
    intro: 'Good bookkeeping is the foundation of every healthy business. Without accurate, up-to-date financial records, you cannot make informed decisions, file your returns, or understand how your business is performing. Accounting Body does not keep books. We introduce you to an independent bookkeeper, and your agreement is with them.',
    bullets: [
      'Day-to-day transaction recording and categorisation',
      'Bank reconciliation — monthly or weekly',
      'Accounts payable and receivable management',
      'Sales tax-ready bookkeeping aligned with local compliance requirements',
      'Management reports',
      'Setup and training on cloud software such as Xero or QuickBooks',
    ],
    whoFor: 'For small business owners, sole traders and growing companies who want an independent bookkeeper to keep their records.',
  },
  'payroll': {
    model: 'deliver',
    name: 'Payroll',
    tagline: 'Payroll run by us in-country, through our own entity.',
    intro: 'Running payroll is more than just transferring salaries. Employers must calculate income tax, social contributions, statutory entitlements, and pension obligations — and submit accurate reports to the relevant authorities every single pay period. A single mistake can result in penalties, unhappy employees, or both.',
    bullets: [
      'Monthly or weekly payroll processing',
      'Statutory submissions to the tax authorities for the payroll we run',
      'Payslip generation and distribution',
      'Pension scheme setup and ongoing management',
      'Statutory pay calculations — sick pay, maternity, paternity',
      'Year-end reporting and benefits documentation',
    ],
    whoFor: 'For any employer, from a business with one employee to a company with hundreds of staff, who wants payroll run by us in-country.',
  },
  'financial-planning': {
    name: 'Financial Planning',
    tagline: 'An introduction to an accountant for clear figures behind your business decisions.',
    intro: 'Most businesses react to their finances rather than planning ahead. Financial planning changes that. An accountant can help you understand where your money is going, where it needs to go, and what it would take to get from where you are now to where you want to be. Accounting Body introduces you to an independent accountant for this work. We do not give financial advice, and we do not introduce investment, pension or insurance advisers.',
    bullets: [
      'Cash flow forecasting — 3, 6, and 12-month projections',
      'Budget preparation and variance analysis',
      'Scenario planning for growth, investment, or downturns',
      'Profitability analysis by product, service, or department',
      'Business plan financial modelling for investors or lenders',
      'KPI dashboards',
    ],
    whoFor: 'For founders, directors and business owners who want clearer figures behind their decisions.',
  },
  'audit': {
    name: 'Audit',
    tagline: 'An introduction to an independent, registered audit firm.',
    intro: 'An audit gives an independent opinion on whether your financial statements are accurate. Whether required by law or chosen voluntarily, it builds credibility with banks, investors and partners. Accounting Body does not carry out audits. We introduce you to an independent audit firm that has confirmed its registration to us, and your agreement is with that firm.',
    bullets: [
      'Statutory audits for companies that meet the legal audit threshold',
      'Voluntary audits for credibility with lenders or investors',
      'Internal audits to identify process weaknesses and risks',
      'Non-profit and charity audits',
      'Group audit coordination across multiple entities',
      'Post-audit recommendations to strengthen financial controls',
    ],
    whoFor: 'For organisations required by law to be audited, and for any business that wants an independent audit for its lenders, investors or grant bodies.',
  },
  'business-advisory': {
    name: 'Business Advisory',
    tagline: 'An introduction to a business adviser for growth, funding and planning.',
    intro: 'Running a business means constantly making decisions with incomplete information. An experienced business adviser can give you a second view from someone who has seen similar challenges before. Accounting Body does not give business advice. We introduce you to an independent business adviser, and your agreement is with them.',
    bullets: [
      'Strategic business reviews and growth planning',
      'Profitability improvement and cost reduction analysis',
      'Funding and investment readiness preparation',
      'Business restructuring and turnaround advisory',
      'Mergers, acquisitions, and exit planning',
      'Board-level financial mentoring for founders and directors',
    ],
    whoFor: 'For founders and directors who want more than compliance: an experienced adviser to think with.',
  },
  'company-formation': {
    model: 'deliver',
    name: 'Company Formation',
    tagline: 'Your company set up and registered in-country, by us.',
    intro: 'Forming a company can appear simple, but the structure, the shareholding, the governance and the duties of the directors are worth getting right from the start. Accounting Body sets up and registers your company in-country, through our own entity there, under a signed agreement. You deal with us directly. Accounts, tax returns and tax advice are not part of this service: for those we introduce you to an independent professional.',
    bullets: [
      'Company incorporation',
      'Shareholder and director records',
      'Articles of association and the first company records',
      'Tax registration with the authorities',
      'Registered address and company secretarial filings',
      'The registers a new company must keep',
    ],
    whoFor: 'For anyone starting a new business, moving from sole trader to a company, or setting up a company in another country.',
  },
  'vat': {
    name: 'VAT & Sales Tax',
    tagline: 'An introduction to a VAT and sales tax specialist.',
    intro: 'VAT, GST and sales tax are among the most error-prone areas of business finance. The rules are complex, vary by country, and the penalties for mistakes can be severe. Accounting Body does not give tax advice or file returns. We introduce you to an independent specialist, and your agreement is with them.',
    bullets: [
      'VAT, GST or sales tax registration when required',
      'Regular return preparation and submission',
      'Digital tax compliance setup and management',
      'Tax scheme selection to optimise cash flow',
      'Cross-border and international indirect tax advice',
      'Tax authority enquiry and investigation support',
    ],
    whoFor: 'Any business that is registered for indirect tax, approaching a registration threshold or trading internationally, and wants a specialist to look at it.',
  },
  'self-assessment': {
    name: 'Self Assessment',
    tagline: 'An introduction to an accountant for your personal tax return.',
    intro: 'Many people must file a personal tax return each year, including the self-employed, landlords, company directors, investors, and those with several sources of income. Missing a deadline or making an error can be costly. Accounting Body does not prepare tax returns. We introduce you to an independent accountant, and your agreement is with them.',
    bullets: [
      'Full personal tax return preparation and submission',
      'Identification of all allowable expenses and deductions',
      'Rental income, foreign income, and investment income reporting',
      'Capital gains computation and reporting',
      'Tax payment planning and cash flow advice',
      'Tax authority query and penalty appeal handling',
    ],
    whoFor: 'Sole traders, landlords, company directors, freelancers, investors, and anyone required to file a personal tax return — wherever they are in the world.',
  },
}

const SITE_NAME = 'Accounting Body'

/**
 * A service's texts as the site shows them. On EthioTax the page names the site itself, so the page the server
 * sends and the page the browser wakes up with hold the same words. The service's name is never changed: the
 * form sends it.
 */
export function serviceForSite<T extends { tagline: string; intro: string; bullets: string[]; whoFor: string }>(service: T, isEthioTax: boolean): T {
  if (!isEthioTax) return service
  const named = (text: string) => text.split(SITE_NAME).join('EthioTax')
  return { ...service, tagline: named(service.tagline), intro: named(service.intro), bullets: service.bullets.map(named), whoFor: named(service.whoFor) }
}

export const allServices = [
  { name: 'Tax Advice', slug: 'tax-advice' },
  { name: 'Bookkeeping', slug: 'bookkeeping' },
  { name: 'Payroll', slug: 'payroll' },
  { name: 'Financial Planning', slug: 'financial-planning' },
  { name: 'Audit', slug: 'audit' },
  { name: 'Business Advisory', slug: 'business-advisory' },
  { name: 'Company Formation', slug: 'company-formation' },
  { name: 'VAT & Sales Tax', slug: 'vat' },
  { name: 'Self Assessment', slug: 'self-assessment' },
]

// BL-1 (D459, wording approved by the owner 9 Dec 2026): each Accounting Body
// service page's own title and description, built from its live name and
// tagline. Accounting Body only; the EthioTax view keeps its own metadata.
export const AB_SERVICE_DESCRIPTION_TAIL = 'Our own service, under a signed agreement.'
export const AB_INTRODUCTION_DESCRIPTION_TAIL = 'Free, through Accounting Body. Your agreement is with the professional.'

export function abServiceMetadata(slug: string, url: string): Metadata | null {
  const service = Object.hasOwn(services, slug) ? services[slug] : undefined
  if (!service) return null
  const delivered = service.model === 'deliver'
  const title = delivered ? `${service.name} Services | Accounting Body` : `${service.name} — Find a Professional | Accounting Body`
  const description = `${service.tagline} ${delivered ? AB_SERVICE_DESCRIPTION_TAIL : AB_INTRODUCTION_DESCRIPTION_TAIL}`
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      siteName: 'Accounting Body',
      locale: 'en_GB',
      type: 'website',
      url,
    },
  }
}
